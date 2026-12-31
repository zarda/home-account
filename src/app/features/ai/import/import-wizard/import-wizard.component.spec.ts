import { ComponentFixture, TestBed, fakeAsync, flushMicrotasks, tick } from '@angular/core/testing';
import { BehaviorSubject, Subject, of, EMPTY } from 'rxjs';
import { ChangeDetectionStrategy, Component, DestroyRef, EnvironmentInjector, ErrorHandler, NO_ERRORS_SCHEMA, OnInit, WritableSignal, computed, createEnvironmentInjector, inject, signal } from '@angular/core';
import { ActivatedRoute, Navigation, NavigationEnd, NavigationStart, ParamMap, Router, convertToParamMap, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatStepper } from '@angular/material/stepper';
import { FocusMonitor, LiveAnnouncer } from '@angular/cdk/a11y';
import { provideNativeDateAdapter } from '@angular/material/core';
import { By } from '@angular/platform-browser';

import { ImportWizardComponent, LOST_SHARE_WAIT_MS } from './import-wizard.component';
import { FitTextDirective } from '../../../../shared/directives/fit-text.directive';
import { FitTextRegistry } from '../../../../shared/directives/fit-text.registry';
import { FileDropzoneComponent } from '../file-dropzone/file-dropzone.component';
import { withEveryCardShown } from '../transaction-preview-table/transaction-preview-table.testing';
import { AIImportService, AI_QUEUED_OFFLINE, IMPORT_NOT_STARTED, IMPORT_READBACK_FAILED } from '../../../../core/services/ai-import.service';
import { DuplicateDetectionService } from '../../../../core/services/duplicate-detection.service';
import { CategoryService } from '../../../../core/services/category.service';
import { AIStrategyService } from '../../../../core/services/ai-strategy.service';
import { TranslationService } from '../../../../core/services/translation.service';
import { AnnouncerService } from '../../../../core/services/announcer.service';
import { Category, CategorizedImportTransaction, DuplicateCheck, ImportHistory, ImportResult, ProcessingStep } from '../../../../models';
import { NotificationService } from '../../../../core/services/notification.service';
import { AnalyticsService } from '../../../../core/services/analytics.service';
import { ConsumedShares, ShareIntakeService } from '../../../../core/services/share-intake.service';
import { ReceiptAttempt, ReceiptAttemptService } from '../../../../core/services/receipt-attempt.service';
import { CurrencyService } from '../../../../core/services/currency.service';
import { AuthService } from '../../../../core/services/auth.service';
import { AppLockService } from '../../../../core/services/app-lock.service';
import { NativeShareService } from '../../../../core/services/native-share.service';
import { OfflineQueueProcessorService } from '../../../../core/services/offline-queue-processor.service';
import { ShareStashStore } from '../../../../core/services/share-stash.store';
import { TransactionFormComponent } from '../../../transactions/transaction-form/transaction-form.component';
import {
  BUSY_CONTROL_TIMEOUT_MS,
  expectBusyArcRecorded,
  expectBusyControl,
  AUDIT_SCHEMES,
  MockAuthService,
  channels,
  expectEachContrastScored,
  expectHeadingsInOrder,
  expectIndicatorInEveryPalette,
  type ContrastPart,
  expectOneRule,
  expectPainted,
  inPalette,
  PALETTES,
  paintedBackground,
  paintedColor,
  ratio,
  readIndicator,
  rulesUnder,
  runAxe,
  settleAnimations,
  standOnThePage,
  summarizeViolations,
  textLines,
  tokenValue,
  underRule,
  withInlineStyle,
  withScheme,
  withTheme,
  provideNoMotion,
  catalogTranslator,
  accessibleName,
  computedAs,
  headingOutline,
  holdsShownWords,
  createTranslationStub,
  echoKey,
  echoTranslation,
  type TranslationStub,
  type Translator,
  expectStandsAtShellEdge,
} from '../../../../core/services/testing';
import { ThemeService } from '../../../../core/services/theme.service';
import { blankImportRow, closeSentence, joinSentences, splitImportRow } from '../../../../core/utils/import-review.utils';
import { LOST_SHARE_STORAGE_KEY, noteLostShare } from '../../../../core/utils/lost-share.utils';
import { AIErrorInfo, AI_QUEUE_WRITE_FAILED, AI_QUEUE_WRITE_PARTIAL } from '../../../../core/utils/ai-error.utils';
import { ClientShutDownError } from '../../../../core/utils/firebase-error.utils';

function attemptStub() {
  const handle = jasmine.createSpyObj<ReceiptAttempt>('ReceiptAttempt', ['succeeded', 'failed', 'queued']);
  const service = jasmine.createSpyObj<ReceiptAttemptService>('ReceiptAttemptService', ['begin']);
  service.begin.and.returnValue(handle);
  return { service, handle };
}

describe('ImportWizardComponent', () => {
  let component: ImportWizardComponent;
  let fixture: ComponentFixture<ImportWizardComponent>;
  /**
   * Its tagVocabulary resolves rather than answering bare: the wizard calls
   * `.then` on it without awaiting, and a bare spy's undefined has none.
   */
  let mockImportService: jasmine.SpyObj<AIImportService>;
  let notifications: jasmine.SpyObj<NotificationService>;
  /** The Auto-sync switch, as the strategy service's preferences carry it. */
  let autoSync: WritableSignal<boolean>;
  let strategy: Pick<AIStrategyService, 'preferences'>;
  let mockCategoryService: jasmine.SpyObj<CategoryService>;
  let mockTranslationService: jasmine.SpyObj<TranslationService>;
  let mockSnackBar: jasmine.SpyObj<MatSnackBar>;
  let mockAnnouncer: jasmine.SpyObj<AnnouncerService>;
  /**
   * Its navigate resolves rather than answering bare: every exit after a
   * confirm leaves without awaiting the navigation and catches a failed one,
   * and a bare spy's undefined has no `.catch`.
   */
  let mockRouter: jasmine.SpyObj<Router>;
  /**
   * Its checkDuplicates resolves to no checks rather than answering bare, an
   * undefined the wizard reads as a failed re-check and says so. No checks
   * apply to no row and return before the within-batch pass, so a case that
   * needs the pass answers one check per row, as the service does.
   */
  let mockDuplicateService: jasmine.SpyObj<DuplicateDetectionService>;
  let mockShareIntake: jasmine.SpyObj<ShareIntakeService>;
  let attempts: ReturnType<typeof attemptStub>;
  let analytics: jasmine.SpyObj<AnalyticsService>;
  let params$: BehaviorSubject<ParamMap>;
  /**
   * Its stream and its snapshot read the one `params$` subject, as the
   * router's own two do, so a case moves the URL with `params$.next` and never
   * swaps either.
   */
  let routeStub: { queryParamMap: BehaviorSubject<ParamMap>; snapshot: { readonly queryParamMap: ParamMap } };

  const mockCategories: Category[] = [
    {
      id: 'food',
      name: 'Food',
      icon: 'restaurant',
      color: '#FF5722',
      type: 'expense',
      isActive: true,
      isDefault: true,
      userId: 'user1',
      order: 0
    }
  ];

  const mockTransactions: CategorizedImportTransaction[] = [
    {
      id: 'txn1',
      description: 'Coffee',
      amount: 5,
      currency: 'USD',
      date: new Date(),
      type: 'expense',
      suggestedCategoryId: 'food',
      categoryConfidence: 0.9,
      isDuplicate: false,
      selected: true
    },
    {
      id: 'txn2',
      description: 'Salary',
      amount: 3000,
      currency: 'USD',
      date: new Date(),
      type: 'income',
      suggestedCategoryId: 'salary',
      categoryConfidence: 0.95,
      isDuplicate: false,
      selected: true
    }
  ];

  const mockImportResult: ImportResult = {
    source: 'csv',
    fileType: 'generic_csv',
    fileName: 'test.csv',
    fileSize: 1024,
    transactions: mockTransactions,
    confidence: 0.9,
    warnings: [],
    duplicates: []
  };

  /** The share stash holds its answer until the case gives it; returns the answer. */
  function holdConsumeAll(): (consumed: ConsumedShares) => void {
    let answer!: (consumed: ConsumedShares) => void;
    mockShareIntake.consumeAll.and.returnValue(new Promise<ConsumedShares>(resolve => { answer = resolve; }));
    return answer;
  }

  /** A plain visit takes one turn at the share source, and holds Process until it has answered. */
  const plainVisitSettled = () => new Promise<void>(resolve => setTimeout(resolve));

  const photo = (name: string) => new File(['x'], name, { type: 'image/png' });

  beforeEach(async () => {
    autoSync = signal(true);
    strategy = { preferences: computed(() => ({ autoSync: autoSync() })) };
    mockImportService = jasmine.createSpyObj('AIImportService', ['importFromFile', 'importFromMultipleImages', 'importFromStatementImages', 'confirmImport', 'parseAIError', 'tagVocabulary', 'baseCurrency'], {
      isProcessing: signal(false),
      processingStep: signal(null),
      processingProgress: signal(0),
      processingRow: signal(null)
    });
    mockImportService.importFromFile.and.returnValue(Promise.resolve(mockImportResult));
    mockImportService.importFromMultipleImages.and.returnValue(Promise.resolve({
      ...mockImportResult, source: 'image' as const, fileType: 'receipt_image' as const
    }));
    mockImportService.importFromStatementImages.and.returnValue(Promise.resolve({
      ...mockImportResult, source: 'image' as const, fileType: 'screenshot' as const
    }));
    mockImportService.tagVocabulary.and.resolveTo([]);
    mockImportService.baseCurrency.and.returnValue('USD');
    mockImportService.parseAIError.and.callFake((error: unknown) => ({
      message: error instanceof Error ? error.message : String(error),
      type: 'unknown',
      retryable: true
    }));
    mockImportService.confirmImport.and.returnValue(Promise.resolve({
      id: 'history1',
      userId: 'user1',
      importedAt: { seconds: Date.now() / 1000 } as never,
      source: 'csv',
      fileType: 'generic_csv',
      fileName: 'test.csv',
      fileSize: 1024,
      transactionCount: 2,
      successCount: 2,
      skippedCount: 0,
      errorCount: 0,
      totalIncome: 3000,
      totalExpenses: 5,
      duplicatesSkipped: 0,
      status: 'completed' as const
    }));

    mockCategoryService = jasmine.createSpyObj('CategoryService', ['loadCategories'], {
      categories: signal(mockCategories)
    });
    mockCategoryService.loadCategories.and.returnValue(of([]));

    mockTranslationService = jasmine.createSpyObj('TranslationService', ['t']);
    notifications = jasmine.createSpyObj('NotificationService', ['success', 'error', 'info']);
    mockTranslationService.t.and.callFake(echoKey);

    mockSnackBar = jasmine.createSpyObj('MatSnackBar', ['open']);
    mockAnnouncer = jasmine.createSpyObj('AnnouncerService', ['announce']);
    mockRouter = jasmine.createSpyObj('Router', ['navigate'], {
      events: EMPTY,
      currentNavigation: signal(null),
      lastSuccessfulNavigation: signal(null)
    });
    mockRouter.navigate.and.resolveTo(true);
    mockDuplicateService = jasmine.createSpyObj('DuplicateDetectionService', [
      'findWithinBatchDuplicates',
      'checkDuplicates',
    ]);
    mockDuplicateService.findWithinBatchDuplicates.and.returnValue([]);
    mockDuplicateService.checkDuplicates.and.resolveTo([]);

    mockShareIntake = jasmine.createSpyObj('ShareIntakeService', ['consumeAll', 'holdPending', 'openIfPending', 'takeExpired', 'sayLostShareLater', 'sayExpiredLater']);
    mockShareIntake.consumeAll.and.resolveTo({ accepted: [], refused: [], expired: 0 });
    mockShareIntake.holdPending.and.resolveTo(1);
    mockShareIntake.openIfPending.and.resolveTo();
    mockShareIntake.takeExpired.and.returnValue(0);
    attempts = attemptStub();
    analytics = jasmine.createSpyObj<AnalyticsService>('AnalyticsService', ['trackReceiptConfirm']);
    params$ = new BehaviorSubject(convertToParamMap({}));
    routeStub = { queryParamMap: params$, snapshot: { get queryParamMap() { return params$.value; } } };

    await TestBed.configureTestingModule({
      imports: [ImportWizardComponent],
      providers: [
        { provide: NotificationService, useValue: notifications },
        { provide: AIImportService, useValue: mockImportService },
        { provide: AIStrategyService, useValue: strategy },
        { provide: CategoryService, useValue: mockCategoryService },
        { provide: TranslationService, useValue: mockTranslationService },
        { provide: MatSnackBar, useValue: mockSnackBar },
        { provide: AnnouncerService, useValue: mockAnnouncer },
        { provide: Router, useValue: mockRouter },
        { provide: DuplicateDetectionService, useValue: mockDuplicateService },
        { provide: ShareIntakeService, useValue: mockShareIntake },
        { provide: ReceiptAttemptService, useValue: attempts.service },
        { provide: AnalyticsService, useValue: analytics },
        { provide: ActivatedRoute, useValue: routeStub },
        { provide: CurrencyService, useValue: { formatCurrency: (a: number, c: string) => `${c} ${a}` } },
        provideNoMotion()
      ],
      schemas: [NO_ERRORS_SCHEMA]
    })
      .overrideComponent(ImportWizardComponent, {
        set: {
          template: '<div></div>',
          providers: []
        }
      })
      .compileComponents();

    fixture = TestBed.createComponent(ImportWizardComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await plainVisitSettled();
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  describe('initialization', () => {
    it('should have no selected files initially', () => {
      expect(component.selectedFiles().length).toBe(0);
    });

    it('should have no extracted transactions initially', () => {
      expect(component.extractedTransactions().length).toBe(0);
    });

    it('should not be importing initially', () => {
      expect(component.isImporting()).toBeFalse();
    });

    it('should have accepted file types', () => {
      expect(component.acceptedFileTypes).toBe('.csv,.pdf,.png,.jpg,.jpeg,.webp,.json');
    });

    it("takes the write's progress from the service's own signals", () => {
      expect(component.processingRow).toBe(mockImportService.processingRow);
      expect(component.processingProgress).toBe(mockImportService.processingProgress);
    });
  });

  describe('processingStepText', () => {
    const resolve = (step: ProcessingStep | null): string => {
      mockImportService.processingStep.set(step);
      return component.processingStepText();
    };

    it('says nothing while no door is open', () => {
      expect(resolve(null)).toBe('');
    });

    it('reads each step off the catalogs', () => {
      expect(resolve({ name: 'reading' })).toBe('import.readingFile');
      expect(resolve({ name: 'extracting' })).toBe('import.extractingData');
      expect(resolve({ name: 'categorizing' })).toBe('import.categorizingTransactions');
      expect(resolve({ name: 'duplicates' })).toBe('import.checkingDuplicates');
    });

    it('hands the image counter to its line as parameters', () => {
      expect(resolve({ name: 'readingImage', done: 1, total: 2 })).toBe('import.readingImageOf');
      expect(mockTranslationService.t)
        .toHaveBeenCalledWith('import.readingImageOf', { done: 1, total: 2 });
    });
  });

  describe('share intake', () => {
    function arriveWith(params: Record<string, string>): void {
      fixture.destroy();
      params$.next(convertToParamMap(params));
      fixture = TestBed.createComponent(ImportWizardComponent);
      component = fixture.componentInstance;
      fixture.detectChanges();
    }

    it('consumes shared files when arriving from a share, selecting them straight where no upload area renders', fakeAsync(() => {
      const shared = [photo('shared.png')];
      mockShareIntake.consumeAll.and.resolveTo({ accepted: shared, refused: [], expired: 0 });

      arriveWith({ source: 'share' });
      tick();

      expect(mockShareIntake.consumeAll).toHaveBeenCalled();
      expect(component.selectedFiles()).toEqual(shared);
    }));

    it('drains the stash once on a plain visit', fakeAsync(() => {
      const waiting = photo('waiting.png');
      mockShareIntake.consumeAll.calls.reset();
      mockShareIntake.consumeAll.and.resolveTo({ accepted: [waiting], refused: [], expired: 0 });

      arriveWith({});
      tick();
      fixture.detectChanges();
      tick();

      expect(mockShareIntake.consumeAll).toHaveBeenCalledTimes(1);
      expect(component.selectedFiles()).toEqual([waiting]);
      expect(mockRouter.navigate).withContext('no flag to strip').not.toHaveBeenCalled();
    }));

    it('says nothing on a plain visit whose stash cannot be read, since nobody is known to have shared', fakeAsync(() => {
      mockShareIntake.consumeAll.and.rejectWith(new Error('stash unavailable'));

      arriveWith({});
      tick();

      expect(notifications.error).not.toHaveBeenCalled();
      expect(notifications.info).not.toHaveBeenCalled();
    }));

    it('takes a plain visit\'s drain and a share\'s one at a time, so no file is read by both', fakeAsync(() => {
      const container = [photo('shared.png')];
      let reading = 0;
      let most = 0;
      mockShareIntake.consumeAll.calls.reset();
      mockShareIntake.consumeAll.and.callFake(async () => {
        reading += 1;
        most = Math.max(most, reading);
        const accepted = [...container];
        await new Promise(resolve => setTimeout(resolve, 10));
        container.length = 0;
        reading -= 1;
        return { accepted, refused: [], expired: 0 };
      });

      arriveWith({});
      const select = spyOn(component, 'onFilesSelected').and.callThrough();
      params$.next(convertToParamMap({ source: 'share' }));
      tick(30);

      expect(mockShareIntake.consumeAll).toHaveBeenCalledTimes(2);
      expect(most).withContext('drains reading at once').toBe(1);
      expect(select.calls.allArgs().map(([files]) => files.map(f => f.name))).toEqual([['shared.png']]);
    }));

    const expectFlagsStripped = () =>
      expect(mockRouter.navigate).toHaveBeenCalledOnceWith([], {
        relativeTo: routeStub as unknown as ActivatedRoute,
        queryParams: { source: null, error: null },
        queryParamsHandling: 'merge',
        replaceUrl: true
      });

    it('takes the share flag off the URL once it is read', fakeAsync(() => {
      arriveWith({ source: 'share' });
      tick();

      expectFlagsStripped();
      expect(notifications.error).not.toHaveBeenCalled();
    }));

    it('says the share was lost when the worker could not keep it', fakeAsync(() => {
      arriveWith({ source: 'share', error: '1' });
      tick();

      expect(notifications.error).toHaveBeenCalledOnceWith('import.shareLost');
      expectFlagsStripped();
      expect(mockShareIntake.consumeAll).toHaveBeenCalled();
    }));

    for (const locale of ['en', 'ja', 'tc'] as const) {
      it(`says once that a share waited past its window, naming no file, in ${locale}, and nothing at the next visit`, fakeAsync(() => {
        const t = catalogTranslator(locale, { strict: true });
        mockTranslationService.t.and.callFake(catalogTranslator(locale));
        mockShareIntake.consumeAll.and.resolveTo({ accepted: [], refused: [], expired: 2 });

        arriveWith({ source: 'share' });
        tick();
        mockShareIntake.consumeAll.and.resolveTo({ accepted: [], refused: [], expired: 0 });
        arriveWith({});
        tick();

        expect(notifications.info).toHaveBeenCalledOnceWith(t('import.shareExpired', { count: 2 }), { durationMs: 5000 });
        expect(notifications.error).not.toHaveBeenCalled();
      }));
    }

    it('says a share expired on a plain visit too, and beside a file it takes', fakeAsync(() => {
      const waiting = photo('waiting.png');
      mockShareIntake.consumeAll.and.resolveTo({ accepted: [waiting], refused: [], expired: 1 });

      arriveWith({});
      tick();

      expect(notifications.info.calls.allArgs().map(([message]) => message)).toEqual(['import.shareExpired']);
      expect(component.selectedFiles()).toEqual([waiting]);
    }));

    it('joins the expired share to the lost one it would otherwise take off the screen', fakeAsync(() => {
      mockShareIntake.consumeAll.and.resolveTo({ accepted: [], refused: [], expired: 1 });

      arriveWith({ source: 'share', error: '1' });
      tick();

      expect(notifications.info).not.toHaveBeenCalled();
      expect(notifications.error).withContext('one notice, so one announcement').toHaveBeenCalledTimes(1);
      expect(notifications.error.calls.mostRecent().args[0]).toMatch(/^import\.shareLost.*import\.shareExpired\.$/);
    }));

    it('gives the joined notice the time its four sentences take to read', fakeAsync(() => {
      mockTranslationService.t.and.callFake(catalogTranslator('en'));
      mockShareIntake.consumeAll.and.resolveTo({ accepted: [], refused: [], expired: 1 });

      arriveWith({ source: 'share', error: '1' });
      tick();

      expect(notifications.error.calls.mostRecent().args[1]).toEqual({ durationMs: 11000 });
    }));

    describe('a lost share noted before the sign-in or the lock', () => {
      beforeEach(() => sessionStorage.setItem(LOST_SHARE_STORAGE_KEY, '1'));
      afterEach(() => sessionStorage.removeItem(LOST_SHARE_STORAGE_KEY));

      for (const { arrival, params } of [
        { arrival: 'a plain visit', params: {} },
        { arrival: 'an earlier share', params: { source: 'share' } },
        { arrival: 'its own remembered address', params: { source: 'share', error: '1' } }
      ]) {
        it(`is said by the wizard that is the first page, on ${arrival}, in one notice with the expired share its drain finds`, fakeAsync(() => {
          mockShareIntake.consumeAll.and.resolveTo({ accepted: [], refused: [], expired: 1 });

          arriveWith(params as Record<string, string>);
          tick();

          expect(notifications.info).not.toHaveBeenCalled();
          expect(notifications.error).toHaveBeenCalledTimes(1);
          expect(notifications.error.calls.mostRecent().args[0]).toMatch(/^import\.shareLost.*import\.shareExpired\.$/);
          expect(sessionStorage.getItem(LOST_SHARE_STORAGE_KEY)).toBeNull();
        }));
      }

      it('is said on a plain visit whose stash cannot be read', fakeAsync(() => {
        mockShareIntake.consumeAll.and.rejectWith(new Error('stash unavailable'));

        arriveWith({});
        tick();

        expect(notifications.error).toHaveBeenCalledOnceWith('import.shareLost');
      }));
    });

    describe('with the note of a lost share really written', () => {
      const noted = () => sessionStorage.getItem(LOST_SHARE_STORAGE_KEY);

      beforeEach(() => {
        sessionStorage.removeItem(LOST_SHARE_STORAGE_KEY);
        mockShareIntake.sayLostShareLater.and.callFake(() => noteLostShare('user1'));
      });
      afterEach(() => sessionStorage.removeItem(LOST_SHARE_STORAGE_KEY));

      it('leaves a lost share and an expired one to the next page where the wizard closed before the stash answered', fakeAsync(() => {
        const answer = holdConsumeAll();
        arriveWith({ source: 'share', error: '1' });

        fixture.destroy();
        answer({ accepted: [], refused: [], expired: 1 });
        tick();

        expect(notifications.error).not.toHaveBeenCalled();
        expect(notifications.info).not.toHaveBeenCalled();
        expect(noted()).withContext('the note, for the next page').not.toBeNull();
        expect(mockShareIntake.sayExpiredLater).toHaveBeenCalledOnceWith(1);
      }));

      for (const { visit, params, left } of [
        { visit: 'a share', params: { source: 'share' }, left: true },
        { visit: 'a plain visit', params: {}, left: false }
      ]) {
        it(`leaves ${left ? 'a lost share' : 'nothing'} to the next page where the stash refuses ${visit} after the wizard closed`, fakeAsync(() => {
          let refuse: () => void = () => undefined;
          mockShareIntake.consumeAll.and.returnValue(new Promise((_resolve, reject) => {
            refuse = () => reject(new Error('stash unavailable'));
          }));
          arriveWith(params as Record<string, string>);

          fixture.destroy();
          refuse();
          tick();

          expect(notifications.error).not.toHaveBeenCalled();
          expect(noted() !== null).toBe(left);
        }));
      }

      it('notes a lost share as it arrives, for a reload, and says it alone where the stash does not answer in time', fakeAsync(() => {
        const answer = holdConsumeAll();
        arriveWith({ source: 'share', error: '1' });
        tick(LOST_SHARE_WAIT_MS - 1);
        expect(noted()).withContext('the note, while the stash is awaited').not.toBeNull();
        expect(notifications.error).not.toHaveBeenCalled();

        tick(1);
        expect(notifications.error).toHaveBeenCalledOnceWith('import.shareLost');
        expect(noted()).withContext('once said').toBeNull();

        answer({ accepted: [], refused: [], expired: 1 });
        tick();
        expect(notifications.error).toHaveBeenCalledTimes(1);
        expect(notifications.info.calls.allArgs().map(([message]) => message)).toEqual(['import.shareExpired']);
      }));

      it('says a lost share that arrives behind a plain visit whose stash never answers', fakeAsync(() => {
        holdConsumeAll();
        arriveWith({});
        tick(2 * LOST_SHARE_WAIT_MS);
        expect(notifications.error).not.toHaveBeenCalled();

        params$.next(convertToParamMap({ source: 'share', error: '1' }));
        tick(LOST_SHARE_WAIT_MS);

        expect(notifications.error).toHaveBeenCalledOnceWith('import.shareLost');
      }));

      it('says a lost share noted before a plain visit whose stash never answers', fakeAsync(() => {
        noteLostShare('user1');
        holdConsumeAll();
        arriveWith({});
        tick(LOST_SHARE_WAIT_MS);

        expect(notifications.error).toHaveBeenCalledOnceWith('import.shareLost');
      }));

      it('says a lost share where a review holds the wizard and the stash never answers its count', fakeAsync(() => {
        arriveWith({});
        tick();
        component.extractedTransactions.set(mockTransactions);
        mockShareIntake.holdPending.and.returnValue(new Promise<number>(() => undefined));
        params$.next(convertToParamMap({ source: 'share', error: '1' }));
        tick(LOST_SHARE_WAIT_MS);

        expect(notifications.error).toHaveBeenCalledOnceWith('import.shareLost');
      }));

      it('says it once where the stash answers in time', fakeAsync(() => {
        arriveWith({ source: 'share', error: '1' });
        tick(2 * LOST_SHARE_WAIT_MS);

        expect(notifications.error).toHaveBeenCalledOnceWith('import.shareLost');
        expect(noted()).toBeNull();
      }));
    });

    it('leaves the URL alone on a plain visit', () => {
      expect(mockRouter.navigate).not.toHaveBeenCalled();
      expect(notifications.error).not.toHaveBeenCalled();
    });

    it('says the share was lost when the stash cannot be read', fakeAsync(() => {
      mockShareIntake.consumeAll.and.rejectWith(new Error('stash unavailable'));

      arriveWith({ source: 'share' });
      tick();

      expect(notifications.error).toHaveBeenCalledOnceWith('import.shareLost');
      expect(component.selectedFiles()).toEqual([]);
      expectFlagsStripped();
    }));

    it('says it once when the worker and the stash both failed', fakeAsync(() => {
      mockShareIntake.consumeAll.and.rejectWith(new Error('stash unavailable'));

      arriveWith({ source: 'share', error: '1' });
      tick();

      expect(notifications.error).toHaveBeenCalledOnceWith('import.shareLost');
    }));

    it('drains a share made while the wizard is already open', fakeAsync(() => {
      const shared = photo('shared.png');
      mockShareIntake.consumeAll.calls.reset();
      mockShareIntake.consumeAll.and.resolveTo({ accepted: [shared], refused: [], expired: 0 });

      params$.next(convertToParamMap({ source: 'share' }));
      tick();

      expect(mockShareIntake.consumeAll).toHaveBeenCalled();
      expect(component.selectedFiles().length).withContext('the selection').toBe(1);
      expect(component.selectedFiles()[0]).withContext('the selected file').toBe(shared);
    }));

    it('drains one share at a time', fakeAsync(() => {
      mockShareIntake.consumeAll.calls.reset();
      const answer = holdConsumeAll();

      arriveWith({ source: 'share' });
      params$.next(convertToParamMap({}));
      params$.next(convertToParamMap({ source: 'share' }));

      expect(mockShareIntake.consumeAll).withContext('while the first drain waits').toHaveBeenCalledTimes(1);

      answer({ accepted: [], refused: [], expired: 0 });
      tick();

      expect(mockShareIntake.consumeAll).withContext('once the first drain answered').toHaveBeenCalledTimes(2);
    }));

    it('drains the next share after one whose drain threw', fakeAsync(() => {
      mockShareIntake.consumeAll.calls.reset();
      const reported = spyOn(TestBed.inject(ErrorHandler), 'handleError');
      const failure = new Error('select failed');
      const select = spyOn(component, 'onFilesSelected').and.throwError(failure);
      const shared = photo('shared.png');
      mockShareIntake.consumeAll.and.resolveTo({ accepted: [shared], refused: [], expired: 0 });

      params$.next(convertToParamMap({ source: 'share' }));
      flushMicrotasks();
      select.and.callThrough();
      params$.next(convertToParamMap({}));
      params$.next(convertToParamMap({ source: 'share' }));
      flushMicrotasks();

      expect(reported).withContext('the failure, reported').toHaveBeenCalledOnceWith(failure);
      expect(mockShareIntake.consumeAll).withContext('the next share, drained').toHaveBeenCalledTimes(2);
      expect(component.selectedFiles()[0]).withContext('the next share\'s file').toBe(shared);
    }));

    it('ignores the params the strip leaves behind', fakeAsync(() => {
      mockShareIntake.consumeAll.calls.reset();
      arriveWith({ source: 'share' });
      params$.next(convertToParamMap({}));
      tick();

      expect(mockShareIntake.consumeAll).toHaveBeenCalledTimes(1);
    }));
  });

  describe('shared images with a generic mime type', () => {
    const octetImage = (name = 'photo.jpg') =>
      new File(['x'], name, { type: 'application/octet-stream' });

    it('treats an octet-stream jpg as an image', () => {
      component.onFilesSelected([octetImage()]);

      expect(component.hasImageFiles()).toBeTrue();
      expect(component.imagePreviewUrls().length).toBe(1);
    });

    it('routes octet-stream images through the multi-image import', async () => {
      component.onFilesSelected([octetImage('a.jpg'), octetImage('b.jpg')]);

      await component.processFiles();

      expect(mockImportService.importFromMultipleImages).toHaveBeenCalled();
      expect(mockImportService.importFromFile).not.toHaveBeenCalled();
    });

    it('opens one attempt over the shared images and settles it from their own result', async () => {
      component.onFilesSelected([octetImage()]);
      await component.processFiles();

      expect(attempts.service.begin).toHaveBeenCalledTimes(1);
      const [door, kind] = attempts.service.begin.calls.mostRecent().args;
      expect(door).toBe('wizard');
      expect(kind).toBe('receipt_image');
      expect(attempts.handle.succeeded).toHaveBeenCalled();

      attempts.service.begin.calls.reset();
      attempts.handle.succeeded.calls.reset();
      const failure = new Error('extraction failed');
      mockImportService.importFromMultipleImages.and.rejectWith(failure);
      component.onFilesSelected([octetImage()]);
      await component.processFiles();

      expect(attempts.handle.failed).toHaveBeenCalledWith(failure);
      expect(attempts.handle.succeeded).not.toHaveBeenCalled();
    });

    it('reports nothing_extracted from the image result even when a CSV in the batch yielded rows', async () => {
      mockImportService.importFromMultipleImages.and.resolveTo({
        ...mockImportResult, source: 'image', fileType: 'receipt_image', transactions: [],
      });
      component.onFilesSelected([octetImage(), new File(['a,b'], 'rows.csv', { type: 'text/csv' })]);
      await component.processFiles();

      expect(attempts.handle.failed).toHaveBeenCalledWith('nothing_extracted');
      expect(component.extractedTransactions().length).toBe(2);
    });

    it('opens no attempt for statement screenshots', async () => {
      component.imageKind.set('statement');
      component.onFilesSelected([octetImage()]);
      await component.processFiles();

      expect(mockImportService.importFromStatementImages).toHaveBeenCalled();
      expect(attempts.service.begin).not.toHaveBeenCalled();
    });

    it('settles the one handle from the catch path when a later file throws', async () => {
      mockImportService.importFromFile.and.rejectWith(new Error('bad csv'));
      component.onFilesSelected([octetImage(), new File(['a,b'], 'rows.csv', { type: 'text/csv' })]);
      await component.processFiles();

      expect(attempts.service.begin).toHaveBeenCalledTimes(1);
      expect(attempts.handle.succeeded).toHaveBeenCalledTimes(1);
    });
  });

  describe('uploadComplete', () => {
    it('should return false when no files selected', () => {
      expect(component.uploadComplete()).toBeFalse();
    });

    it('should return true when files are selected', () => {
      const file = new File([''], 'test.csv', { type: 'text/csv' });
      component.selectedFiles.set([file]);

      expect(component.uploadComplete()).toBeTrue();
    });
  });

  describe('processingComplete', () => {
    it('should return false when still processing', () => {
      expect(component.processingComplete()).toBeFalse();
    });

    it('should return true when not processing and has transactions', () => {
      component.extractedTransactions.set(mockTransactions);

      expect(component.processingComplete()).toBeTrue();
    });
  });

  describe('reviewComplete', () => {
    it('should return false when no transactions selected', () => {
      expect(component.reviewComplete()).toBeFalse();
    });

    it('should return true when transactions are selected', () => {
      component.extractedTransactions.set(mockTransactions);

      expect(component.reviewComplete()).toBeTrue();
    });
  });

  describe('onReviewContinue', () => {
    function stubTable(): jasmine.SpyObj<{ revealFirstBlocking(): boolean }> {
      const table = jasmine.createSpyObj('TransactionPreviewTableComponent', ['revealFirstBlocking']);
      component.table = (() => table) as unknown as typeof component.table;
      return table;
    }

    function stubStepper(): jasmine.SpyObj<{ next(): void }> {
      const stepper = jasmine.createSpyObj('MatStepper', ['next']);
      component.stepper = stepper as unknown as MatStepper;
      return stepper;
    }

    it('reveals instead of advancing on a held review step', () => {
      const table = stubTable();
      const stepper = stubStepper();

      component.onReviewContinue();

      expect(table.revealFirstBlocking).toHaveBeenCalled();
      expect(stepper.next).not.toHaveBeenCalled();
    });

    it('neither advances nor throws when rows exist but none are selected', () => {
      const table = stubTable();
      table.revealFirstBlocking.and.returnValue(false);
      const stepper = stubStepper();
      component.extractedTransactions.set(mockTransactions.map(t => ({ ...t, selected: false })));

      expect(() => component.onReviewContinue()).not.toThrow();

      expect(stepper.next).not.toHaveBeenCalled();
    });

    it('advances on a clear step', () => {
      const table = stubTable();
      const stepper = stubStepper();
      component.extractedTransactions.set(mockTransactions);

      component.onReviewContinue();

      expect(stepper.next).toHaveBeenCalled();
      expect(table.revealFirstBlocking).not.toHaveBeenCalled();
    });
  });

  describe('the date question', () => {
    const yesterday = () => {
      const day = new Date();
      day.setDate(day.getDate() - 1);
      return day;
    };
    const png = (name = 'r.png') => new File([''], name, { type: 'image/png' });
    const csv = () => new File(['a,b'], 'rows.csv', { type: 'text/csv' });
    const receiptRows = (): CategorizedImportTransaction[] => [
      { ...mockTransactions[0], id: 'photo1', date: yesterday() },
      { ...mockTransactions[1], id: 'photo2', date: yesterday() },
    ];
    const receiptResult = (): ImportResult => ({
      ...mockImportResult, source: 'image', fileType: 'receipt_image', transactions: receiptRows(),
    });
    const statementResult = (): ImportResult => ({
      ...mockImportResult, source: 'image', fileType: 'screenshot', transactions: receiptRows(),
    });

    it('holds every handed-over row on the camera hand-off', fakeAsync(() => {
      history.replaceState({ importResult: receiptResult(), fromCamera: true }, '');
      try {
        const cameraFixture = TestBed.createComponent(ImportWizardComponent);
        cameraFixture.detectChanges();
        tick();

        expect(cameraFixture.componentInstance.receiptRowIds()).toEqual(new Set(['photo1', 'photo2']));
      } finally {
        history.replaceState({}, '');
      }
    }));

    it('holds the image batch\'s rows for the receipt kind', async () => {
      mockImportService.importFromMultipleImages.and.resolveTo(receiptResult());
      component.onFilesSelected([png()]);

      await component.processFiles();

      expect(component.receiptRowIds()).toEqual(new Set(['photo1', 'photo2']));
    });

    it('holds nothing for the statement kind, even after a receipt batch ran', async () => {
      mockImportService.importFromMultipleImages.and.resolveTo(receiptResult());
      mockImportService.importFromStatementImages.and.resolveTo(statementResult());
      component.onFilesSelected([png()]);
      await component.processFiles();
      expect(component.receiptRowIds().size).withContext('the receipt batch first').toBe(2);

      component.imageKind.set('statement');
      component.onFilesSelected([png('stmt.png')]);
      await component.processFiles();

      expect(component.receiptRowIds()).toEqual(new Set());
    });

    it('holds nothing for a CSV', async () => {
      mockImportService.importFromFile.and.resolveTo({ ...mockImportResult, transactions: receiptRows() });
      component.onFilesSelected([csv()]);

      await component.processFiles();

      expect(component.receiptRowIds()).toEqual(new Set());
    });

    it('holds only the photo\'s rows when a receipt photo and a CSV share one batch', async () => {
      mockImportService.importFromMultipleImages.and.resolveTo({
        ...receiptResult(), transactions: [{ ...mockTransactions[0], id: 'photo1', date: yesterday() }],
      });
      mockImportService.importFromFile.and.resolveTo({
        ...mockImportResult, transactions: [{ ...mockTransactions[1], id: 'csv1', date: yesterday() }],
      });
      component.onFilesSelected([png(), csv()]);

      await component.processFiles();

      expect(component.extractedTransactions().map(t => t.id)).toEqual(['photo1', 'csv1']);
      expect(component.receiptRowIds()).toEqual(new Set(['photo1']));
      expect(component.unansweredDates()).toBe(1);
    });

    it('counts only selected, unanswered rows inside the set', () => {
      component.extractedTransactions.set([
        { ...mockTransactions[0], id: 'asked', date: yesterday() },
        { ...mockTransactions[0], id: 'assumed', dateAssumed: true },
        { ...mockTransactions[0], id: 'unselected', date: yesterday(), selected: false },
        { ...mockTransactions[0], id: 'answered', date: yesterday(), dateReviewed: true },
        { ...mockTransactions[0], id: 'today' },
        { ...mockTransactions[0], id: 'outside', date: yesterday() },
      ]);
      component.receiptRowIds.set(new Set(['asked', 'assumed', 'unselected', 'answered', 'today']));

      expect(component.unansweredDates()).toBe(2);
    });

    it('holds the review step until every question is answered', () => {
      const rows = [{ ...mockTransactions[0], id: 'asked', date: yesterday() }];
      component.extractedTransactions.set(rows);
      component.selectedTransactionIds.set(new Set(['asked']));
      component.receiptRowIds.set(new Set(['asked']));

      expect(component.unansweredDates()).toBe(1);
      expect(component.reviewComplete()).toBeFalse();

      component.onTransactionsUpdated(rows.map(t => ({ ...t, dateReviewed: true as const })));

      expect(component.unansweredDates()).toBe(0);
      expect(component.reviewComplete()).toBeTrue();
    });

    it('never gates a statement batch, whatever its rows are dated', async () => {
      mockImportService.importFromStatementImages.and.resolveTo(statementResult());
      component.imageKind.set('statement');
      component.onFilesSelected([png('stmt.png')]);

      await component.processFiles();

      expect(component.selectedCount()).toBe(2);
      expect(component.unansweredDates()).toBe(0);
      expect(component.reviewComplete()).toBeTrue();
    });

    it('keeps the set through a partial import, so a failed receipt row is still asked', fakeAsync(() => {
      component.selectedFiles.set([png()]);
      component.extractedTransactions.set([
        { ...mockTransactions[0], id: 'saved', date: yesterday(), dateReviewed: true },
        { ...mockTransactions[0], id: 'failed', date: yesterday(), dateReviewed: true },
        {
          ...mockTransactions[0], id: 'deselected', date: yesterday(), dateReviewed: true,
          selected: false,
        },
      ]);
      component.receiptRowIds.set(new Set(['saved', 'failed', 'deselected']));
      mockImportService.confirmImport.and.returnValue(Promise.resolve({
        id: 'history1', userId: 'user1', importedAt: { seconds: 0 } as never,
        source: 'image' as const, fileType: 'receipt_image' as const,
        fileName: 'r.png', fileSize: 10,
        transactionCount: 2, successCount: 1, skippedCount: 0, errorCount: 1,
        totalIncome: 0, totalExpenses: 5, duplicatesSkipped: 0,
        status: 'partial' as const,
        errors: [{ transactionId: 'failed', message: 'INVALID_TRANSACTION_AMOUNT', originalValue: 'Coffee' }],
      }));

      component.confirmImport();
      tick();

      expect(component.extractedTransactions().map(t => t.id)).toEqual(['failed', 'deselected']);
      expect(component.receiptRowIds())
        .withContext('the saved row leaves the set; the failed row and the deselected one, never submitted, stay named')
        .toEqual(new Set(['failed', 'deselected']));
      expect(component.unansweredDates()).withContext('already answered, so not asked again').toBe(0);
      component.onTransactionsUpdated([{ ...mockTransactions[0], id: 'failed', date: yesterday() }]);
      expect(component.unansweredDates()).toBe(1);
    }));
  });

  describe('the rows still to fill in', () => {
    const blank = (overrides: Partial<CategorizedImportTransaction> = {}): CategorizedImportTransaction => ({
      ...mockTransactions[0], id: 'manual_1', description: '', amount: 0, ...overrides,
    });

    it('counts a selected row with no amount, and one with no description', () => {
      component.extractedTransactions.set([
        blank({ id: 'nothing' }),
        blank({ id: 'no-amount', description: 'Bread' }),
        blank({ id: 'no-description', amount: 4 }),
        blank({ id: 'whitespace', description: '   ', amount: 4 }),
        { ...mockTransactions[0], id: 'filled' },
      ]);

      expect(component.unfilledRows()).toBe(4);
    });

    it('ignores a row the reviewer left out', () => {
      component.extractedTransactions.set([blank({ id: 'left-out', selected: false })]);

      expect(component.unfilledRows()).toBe(0);
    });

    it('holds the review step until the row the reviewer added is filled in', () => {
      component.extractedTransactions.set([blank()]);
      component.selectedTransactionIds.set(new Set(['manual_1']));

      expect(component.unfilledRows()).toBe(1);
      expect(component.reviewComplete()).toBeFalse();

      component.onTransactionsUpdated([blank({ description: 'Bread', amount: 4 })]);

      expect(component.unfilledRows()).toBe(0);
      expect(component.reviewComplete()).toBeTrue();
    });

    it('reads the base currency once, for the card to denominate a blank row in', () => {
      expect(component.baseCurrency).toBe('USD');
      expect(mockImportService.baseCurrency).toHaveBeenCalledTimes(1);
    });
  });

  describe('selectedCount', () => {
    it('should count selected transactions', () => {
      component.extractedTransactions.set(mockTransactions);

      expect(component.selectedCount()).toBe(2);
    });
  });

  describe('the confirm step\'s totals', () => {
    const row = (overrides: Partial<CategorizedImportTransaction>): CategorizedImportTransaction => ({
      ...mockTransactions[0], ...overrides,
    });

    it('gives one formatted line per currency the batch is in, first-seen order', () => {
      component.extractedTransactions.set([
        row({ id: 'usd', currency: 'USD', amount: 4.13 }),
        row({ id: 'jpy', currency: 'JPY', amount: 179 }),
        row({ id: 'usd-2', currency: 'USD', amount: 0.4 }),
      ]);

      expect(component.expenseLines()).toEqual(['-\u2060USD 4.53', '-\u2060JPY 179']);
    });

    it('gives one zero line in the base currency for a side nothing is on', () => {
      component.extractedTransactions.set([
        row({ id: 'jpy', currency: 'JPY', amount: 179 }),
        row({ id: 'usd', currency: 'USD', amount: 4.13 }),
      ]);

      expect(component.incomeLines()).toEqual(['USD 0']);
    });

    it('counts a row the reviewer left out for nothing', () => {
      component.extractedTransactions.set([
        row({ id: 'jpy', currency: 'JPY', amount: 179 }),
        row({ id: 'left-out', currency: 'USD', amount: 4.13, selected: false }),
      ]);

      expect(component.expenseLines()).toEqual(['-\u2060JPY 179']);
      expect(component.incomeLines()).toEqual(['USD 0']);
    });

    it('signs an expense-only batch\'s expense with a joiner after its minus, and leaves its income a bare zero', () => {
      component.extractedTransactions.set([row({ id: 'lunch', currency: 'USD', amount: 52.5, type: 'expense' })]);

      expect(component.expenseLines()).toEqual(['-\u2060USD 52.5']);
      expect(component.incomeLines()).toEqual(['USD 0']);
    });

    it('signs an income-only batch\'s income with a joiner after its plus, and leaves its expense a bare zero', () => {
      component.extractedTransactions.set([row({ id: 'pay', currency: 'USD', amount: 3000, type: 'income' })]);

      expect(component.incomeLines()).toEqual(['+\u2060USD 3000']);
      expect(component.expenseLines()).toEqual(['USD 0']);
    });

    it('signs every line of a side that is in more than one currency', () => {
      component.extractedTransactions.set([
        row({ id: 'usd', currency: 'USD', amount: 40, type: 'income' }),
        row({ id: 'jpy', currency: 'JPY', amount: 500, type: 'income' }),
        row({ id: 'twd', currency: 'TWD', amount: 215, type: 'expense' }),
        row({ id: 'eur', currency: 'EUR', amount: 9.9, type: 'expense' }),
      ]);

      expect(component.incomeLines()).toEqual(['+\u2060USD 40', '+\u2060JPY 500']);
      expect(component.expenseLines()).toEqual(['-\u2060TWD 215', '-\u2060EUR 9.9']);
    });
  });

  describe('onFilesSelected', () => {
    it('should set selected files', () => {
      const files = [new File([''], 'test.csv', { type: 'text/csv' })];

      component.onFilesSelected(files);

      expect(component.selectedFiles()).toEqual(files);
    });

    it('should reset extracted transactions', () => {
      component.extractedTransactions.set(mockTransactions);

      component.onFilesSelected([]);

      expect(component.extractedTransactions().length).toBe(0);
    });

    it('resets the receipt-row set with the rows', () => {
      component.receiptRowIds.set(new Set(['txn1']));

      component.onFilesSelected([new File([''], 'a.csv', { type: 'text/csv' })]);

      expect(component.receiptRowIds()).toEqual(new Set());
    });

    it('should reset processing error', () => {
      component.processingError.set('Some error');

      component.onFilesSelected([]);

      expect(component.processingError()).toBeNull();
    });
  });

  describe('image previews', () => {
    const image = (name: string) => new File([''], name, { type: 'image/jpeg' });

    it('mints a preview only for the image files', () => {
      component.onFilesSelected([image('a.jpg'), new File([''], 'b.csv', { type: 'text/csv' })]);

      expect(component.imagePreviewUrls().map(p => p.name)).toEqual(['a.jpg']);
    });

    it('revokes the previous batch when files are re-picked', () => {
      component.onFilesSelected([image('a.jpg'), image('b.jpg')]);
      const first = component.imagePreviewUrls().map(p => p.url);
      const revoke = spyOn(URL, 'revokeObjectURL');

      component.onFilesSelected([image('c.jpg')]);

      expect(revoke.calls.allArgs().flat()).toEqual(first);
      expect(component.imagePreviewUrls().length).toBe(1);
    });

    it('revokes what is on screen when the wizard is destroyed', () => {
      component.onFilesSelected([image('a.jpg')]);
      const shown = component.imagePreviewUrls().map(p => p.url);
      const revoke = spyOn(URL, 'revokeObjectURL');

      component.ngOnDestroy();

      expect(revoke.calls.allArgs().flat()).toEqual(shown);
    });
  });

  describe('processFiles', () => {
    it('should call importFromFile for each file', fakeAsync(() => {
      const file = new File([''], 'test.csv', { type: 'text/csv' });
      component.selectedFiles.set([file]);

      component.processFiles();
      tick();

      expect(mockImportService.importFromFile).toHaveBeenCalledWith(file);
    }));

    it('should set extracted transactions from result', fakeAsync(() => {
      const file = new File([''], 'test.csv', { type: 'text/csv' });
      component.selectedFiles.set([file]);

      component.processFiles();
      tick();

      expect(component.extractedTransactions().length).toBe(2);
    }));

    it('should auto-select non-duplicate transactions', fakeAsync(() => {
      const file = new File([''], 'test.csv', { type: 'text/csv' });
      component.selectedFiles.set([file]);

      component.processFiles();
      tick();

      expect(component.selectedTransactionIds().size).toBe(2);
    }));

    it('should set processing error on failure', fakeAsync(() => {
      mockImportService.importFromFile.and.returnValue(Promise.reject(new Error('Test error')));
      const file = new File([''], 'test.csv', { type: 'text/csv' });
      component.selectedFiles.set([file]);

      component.processFiles();
      tick();

      expect(component.processingError()).toBe('Test error');
    }));

    it('raises the notice when the image batch reports a cut-off answer', fakeAsync(() => {
      mockImportService.importFromMultipleImages.and.returnValue(Promise.resolve({
        ...mockImportResult,
        source: 'image' as const,
        fileType: 'receipt_image' as const,
        warnings: [{ type: 'parse_error' as const, message: 'ran out of room' }],
      }));
      component.selectedFiles.set([new File([''], 'r.png', { type: 'image/png' })]);

      component.processFiles();
      tick();

      expect(component.answerIncomplete()).toBeTrue();
      expect(component.extractedTransactions().length).toBe(2);
    }));

    it('keeps the cut-off notice on the photos\' rows when a later file fails', fakeAsync(() => {
      mockImportService.importFromMultipleImages.and.returnValue(Promise.resolve({
        ...mockImportResult,
        source: 'image' as const,
        fileType: 'receipt_image' as const,
        warnings: [{ type: 'parse_error' as const, message: 'ran out of room' }],
      }));
      mockImportService.importFromFile.and.returnValue(Promise.reject(new Error('bad csv')));
      component.selectedFiles.set([
        new File([''], 'r.png', { type: 'image/png' }),
        new File([''], 'ledger.csv', { type: 'text/csv' })
      ]);

      component.processFiles();
      tick();

      expect(component.processingError()).toBe('bad csv');
      expect(component.extractedTransactions().length).toBe(2);
      expect(component.answerIncomplete()).toBeTrue();
    }));

    it('reports a queued capture as kept rather than as a failure', fakeAsync(() => {
      mockImportService.importFromMultipleImages.and.returnValue(
        Promise.reject(new Error(AI_QUEUED_OFFLINE))
      );
      component.selectedFiles.set([new File([''], 'r.png', { type: 'image/png' })]);

      component.processFiles();
      tick();

      expect(component.queuedOfflineCount())
        .withContext('the queued count, which keeps the empty card down')
        .toBe(1);
      expect(component.processingError())
        .withContext('no error card: the template is the stub, so the signal it branches on is read')
        .toBeNull();
      expect(component.processingErrorKey()).toBeNull();
    }));

    it('leaves no step looking like the work is still coming after a queued capture', fakeAsync(() => {
      mockImportService.importFromMultipleImages.and.returnValue(
        Promise.reject(new Error(AI_QUEUED_OFFLINE))
      );
      component.selectedFiles.set([new File([''], 'r.png', { type: 'image/png' })]);

      component.processFiles();
      tick();

      expect(component.processingFinishedEmpty()).toBeFalse();
      expect(component.processingComplete()).toBeFalse();
      expect(attempts.handle.failed).toHaveBeenCalled();
    }));

    it('takes the queued photos out of the picker so the step cannot store them twice', fakeAsync(() => {
      mockImportService.importFromMultipleImages.and.returnValue(
        Promise.reject(new Error(AI_QUEUED_OFFLINE))
      );
      const csv = new File([''], 'ledger.csv', { type: 'text/csv' });
      component.selectedFiles.set([new File([''], 'r.png', { type: 'image/png' }), csv]);

      component.processFiles();
      tick();

      expect(component.selectedFiles()).toEqual([csv]);
    }));

    it('still imports the files that needed no reader when the photos are queued', fakeAsync(() => {
      mockImportService.importFromMultipleImages.and.returnValue(
        Promise.reject(new Error(AI_QUEUED_OFFLINE))
      );
      component.selectedFiles.set([
        new File([''], 'r.png', { type: 'image/png' }),
        new File([''], 'ledger.csv', { type: 'text/csv' })
      ]);

      component.processFiles();
      tick();

      expect(mockImportService.importFromFile).toHaveBeenCalled();
      expect(component.extractedTransactions().length).toBe(mockTransactions.length);
      expect(component.queuedOfflineCount()).toBe(1);
      expect(component.processingError()).toBeNull();
    }));

    it('reports a failure elsewhere in the batch even when the photos were stored', fakeAsync(() => {
      mockImportService.importFromMultipleImages.and.returnValue(
        Promise.reject(new Error(AI_QUEUED_OFFLINE))
      );
      mockImportService.importFromFile.and.returnValue(Promise.reject(new Error('bad csv')));
      component.selectedFiles.set([
        new File([''], 'r.png', { type: 'image/png' }),
        new File([''], 'ledger.csv', { type: 'text/csv' })
      ]);

      component.processFiles();
      tick();

      expect(component.processingError()).toBe('bad csv');
      expect(component.queuedOfflineCount()).toBe(1);
      expect(component.processingComplete()).toBeFalse();
    }));

    it('takes the photos out of the picker when only part of the capture was stored', fakeAsync(() => {
      mockImportService.parseAIError.and.returnValue({
        message: 'Only part of the capture could be stored for later.',
        messageKey: 'import.errorQueueWritePartial',
        type: 'unknown',
        retryable: false
      });
      mockImportService.importFromMultipleImages.and.returnValue(
        Promise.reject(new Error(AI_QUEUE_WRITE_PARTIAL))
      );
      const csv = new File([''], 'ledger.csv', { type: 'text/csv' });
      component.onFilesSelected([new File([''], 'r.png', { type: 'image/png' }), csv]);

      component.processFiles();
      tick();

      expect(component.selectedFiles()).toEqual([csv]);
      expect(component.imagePreviewUrls()).toEqual([]);
      expect(component.processingErrorKey())
        .withContext('not the camera dialog\'s wording, which asks for the retry this card must not offer')
        .toBe('import.errorQueueWritePartial');
      expect(component.processingErrorRetryable()).toBeFalse();
      expect(component.queuedOfflineCount()).toBe(0);
    }));

    it('leaves the photos selected when the queue kept none of them', fakeAsync(() => {
      mockImportService.parseAIError.and.returnValue({
        message: 'The capture could not be stored for later.',
        messageKey: 'import.errorQueueWrite',
        type: 'unknown',
        retryable: false
      });
      mockImportService.importFromMultipleImages.and.returnValue(
        Promise.reject(new Error(AI_QUEUE_WRITE_FAILED))
      );
      const photo = new File([''], 'r.png', { type: 'image/png' });
      component.onFilesSelected([photo]);

      component.processFiles();
      tick();

      expect(component.selectedFiles()).toEqual([photo]);
      expect(component.processingErrorKey()).toBe('import.errorQueueWrite');
      expect(component.queuedOfflineCount()).toBe(0);
    }));

    it('drops the queued notice when the next batch is processed', fakeAsync(() => {
      component.queuedOfflineCount.set(1);
      component.selectedFiles.set([new File([''], 'r.png', { type: 'image/png' })]);

      component.processFiles();
      tick();

      expect(component.queuedOfflineCount()).toBe(0);
    }));

    it('leaves the notice down for an ordinary import', fakeAsync(() => {
      component.selectedFiles.set([new File([''], 'r.png', { type: 'image/png' })]);

      component.processFiles();
      tick();

      expect(component.answerIncomplete()).toBeFalse();
    }));

    it('clears a raised notice when the next batch is processed', fakeAsync(() => {
      component.answerIncomplete.set(true);
      component.selectedFiles.set([new File([''], 'r.png', { type: 'image/png' })]);

      component.processFiles();
      tick();

      expect(component.answerIncomplete()).toBeFalse();
    }));
  });

  describe('the tag vocabulary', () => {
    it('fills from the service once a batch\'s rows land', fakeAsync(() => {
      mockImportService.tagVocabulary.and.resolveTo(['coffee', 'work']);
      component.selectedFiles.set([new File([''], 'test.csv', { type: 'text/csv' })]);

      component.processFiles();
      tick();

      expect(mockImportService.tagVocabulary).toHaveBeenCalledWith(component.extractedTransactions());
      expect(component.tagVocabulary()).toEqual(['coffee', 'work']);
    }));

    it('fills on the camera hand-off too', fakeAsync(() => {
      mockImportService.tagVocabulary.and.resolveTo(['coffee']);
      history.replaceState({ importResult: mockImportResult, fromCamera: true }, '');
      try {
        const cameraFixture = TestBed.createComponent(ImportWizardComponent);
        cameraFixture.detectChanges();
        tick();

        expect(cameraFixture.componentInstance.tagVocabulary()).toEqual(['coffee']);
      } finally {
        history.replaceState({}, '');
      }
    }));
  });

  describe('the error card for a missing provider', () => {
    it('titles and marks it as nothing set up, not as a key that was refused', () => {
      component.processingErrorType.set('no_provider');

      expect(component.getErrorIcon()).toBe('key_off');
      expect(component.getErrorTitle()).toBe('import.errorTitleNoProvider');
    });

    it('keeps the key title and mark for a key the provider refused', () => {
      component.processingErrorType.set('auth');

      expect(component.getErrorIcon()).toBe('vpn_key_off');
      expect(component.getErrorTitle()).toBe('import.errorTitleAuth');
    });

    it('says it in every catalog: a title, and a hint that names no key as invalid', () => {
      for (const locale of ['en', 'ja', 'tc'] as const) {
        const t = catalogTranslator(locale, { strict: true });
        const title = t('import.errorTitleNoProvider');
        const hint = t('import.errorHintNoProvider');

        expect(title).withContext(`${locale} title`).not.toBe(t('import.errorTitleAuth'));
        expect(hint).withContext(`${locale} hint`).not.toBe(t('import.errorHintAuth'));
        expect(hint).withContext(`${locale} hint names the newest provider`).toContain('OpenRouter');
      }
      expect(catalogTranslator('en', { strict: true })('import.errorTitleNoProvider')).toBe('No AI Provider Set Up');
    });
  });

  describe('the cut-off answer notice', () => {
    it('titles the error card for an answer nobody could read', () => {
      component.processingErrorType.set('incomplete');

      expect(component.getErrorIcon()).toBe('content_cut');
      expect(component.getErrorTitle()).toBe('import.errorTitleIncomplete');
    });
  });

  describe('onTransactionsUpdated', () => {
    it('should update extracted transactions', () => {
      component.onTransactionsUpdated(mockTransactions);

      expect(component.extractedTransactions()).toEqual(mockTransactions);
    });
  });

  describe('onSelectionChanged', () => {
    it('should update selected transaction ids', () => {
      const ids = new Set(['txn1', 'txn2']);

      component.onSelectionChanged(ids);

      expect(component.selectedTransactionIds()).toEqual(ids);
    });
  });

  describe('excludeAllDuplicates', () => {
    it('should deselect all duplicate transactions', () => {
      const transactions: CategorizedImportTransaction[] = [
        { ...mockTransactions[0], isDuplicate: true, selected: true },
        { ...mockTransactions[1], isDuplicate: false, selected: true }
      ];
      component.extractedTransactions.set(transactions);

      component.excludeAllDuplicates();

      const updated = component.extractedTransactions();
      expect(updated.find(t => t.isDuplicate)?.selected).toBeFalse();
      expect(updated.find(t => !t.isDuplicate)?.selected).toBeTrue();
    });
  });

  describe('includeAllDuplicates', () => {
    it('should select the duplicates', () => {
      const transactions: CategorizedImportTransaction[] = [
        { ...mockTransactions[0], isDuplicate: true, selected: false },
        { ...mockTransactions[1], isDuplicate: false, selected: true }
      ];
      component.extractedTransactions.set(transactions);

      component.includeAllDuplicates();

      const updated = component.extractedTransactions();
      expect(updated.find(t => t.isDuplicate)?.selected).toBeTrue();
    });

    it('should leave a manually deselected non-duplicate alone', () => {
      const transactions: CategorizedImportTransaction[] = [
        { ...mockTransactions[0], isDuplicate: true, selected: false },
        { ...mockTransactions[1], isDuplicate: false, selected: false }
      ];
      component.extractedTransactions.set(transactions);

      component.includeAllDuplicates();

      const updated = component.extractedTransactions();
      expect(updated.find(t => t.isDuplicate)?.selected).toBeTrue();
      expect(updated.find(t => !t.isDuplicate)?.selected).toBeFalse();
    });
  });

  describe('batch provenance', () => {
    it('records receipt photos as an image import, sized by the whole batch', async () => {
      const imgA = new File(['aa'], 'a.png', { type: 'image/png' });
      const imgB = new File(['bbb'], 'b.png', { type: 'image/png' });
      component.selectedFiles.set([imgA, imgB]);

      await component.processFiles();
      await component.confirmImport();

      const args = mockImportService.confirmImport.calls.mostRecent().args;
      expect(args[1]).toBe('a.png');
      expect(args[2]).toBe(imgA.size + imgB.size);
      expect(args[3]).toBe('image');
      expect(args[4]).toBe('receipt_image');
    });

    it('records the count of an upload made of images alone, two or more, and none for one image or a mixed batch', async () => {
      const imgA = new File(['aa'], 'a.png', { type: 'image/png' });
      const imgB = new File(['bbb'], 'b.png', { type: 'image/png' });
      const csv = new File(['bbbb'], 'rows.csv', { type: 'text/csv' });
      const countOf = async (files: File[]): Promise<unknown> => {
        component.selectedFiles.set(files);
        await component.processFiles();
        await component.confirmImport();
        return mockImportService.confirmImport.calls.mostRecent().args[7];
      };

      expect(await countOf([imgA, imgB])).withContext('two images through the upload door').toBe(2);
      expect(mockImportService.confirmImport.calls.mostRecent().args[1]).toBe('a.png');
      expect(await countOf([imgA])).withContext('one image').toBeUndefined();
      expect(await countOf([imgA, imgB, csv])).withContext('two images beside a CSV').toBeUndefined();
    });

    it('records statement photos as a screenshot import', async () => {
      component.imageKind.set('statement');
      component.selectedFiles.set([new File(['x'], 'stmt.png', { type: 'image/png' })]);

      await component.processFiles();
      await component.confirmImport();

      const args = mockImportService.confirmImport.calls.mostRecent().args;
      expect(mockImportService.importFromStatementImages).toHaveBeenCalled();
      expect(args[3]).toBe('image');
      expect(args[4]).toBe('screenshot');
    });

    it('records a PDF as a bank PDF import', async () => {
      mockImportService.importFromFile.and.returnValue(Promise.resolve({
        ...mockImportResult, source: 'pdf' as const, fileType: 'bank_pdf' as const
      }));
      component.selectedFiles.set([new File(['x'], 'statement.pdf', { type: 'application/pdf' })]);

      await component.processFiles();
      await component.confirmImport();

      const args = mockImportService.confirmImport.calls.mostRecent().args;
      expect(args[3]).toBe('pdf');
      expect(args[4]).toBe('bank_pdf');
    });

    it('labels a mixed batch by its dominant kind, counted in rows', async () => {
      mockImportService.importFromMultipleImages.and.returnValue(Promise.resolve({
        ...mockImportResult, source: 'image' as const, fileType: 'receipt_image' as const,
        transactions: [mockTransactions[0]]
      }));
      const img = new File(['aa'], 'r.png', { type: 'image/png' });
      const csv = new File(['bbbb'], 'rows.csv', { type: 'text/csv' });
      component.selectedFiles.set([img, csv]);

      await component.processFiles();
      await component.confirmImport();

      const args = mockImportService.confirmImport.calls.mostRecent().args;
      expect(args[3]).toBe('csv');
      expect(args[4]).toBe('generic_csv');
      expect(args[2]).toBe(img.size + csv.size);
    });

    it('records a camera batch by what the capture handed over', async () => {
      history.replaceState({
        importResult: {
          ...mockImportResult,
          source: 'image', fileType: 'receipt_image',
          fileName: 'first.jpg', imageCount: 3, fileSize: 999
        },
        fromCamera: true
      }, '');
      try {
        const cameraFixture = TestBed.createComponent(ImportWizardComponent);
        cameraFixture.detectChanges();
        const cameraComponent = cameraFixture.componentInstance;
        cameraComponent.extractedTransactions.set(mockTransactions);

        await cameraComponent.confirmImport();

        const args = mockImportService.confirmImport.calls.mostRecent().args;
        expect(args[1]).withContext('the first photo, with no English count').toBe('first.jpg');
        expect(args[7]).withContext('the count the capture handed over').toBe(3);
        expect(args[2]).toBe(999);
        expect(args[3]).toBe('image');
        expect(args[4]).toBe('receipt_image');
      } finally {
        history.replaceState({}, '');
      }
    });

    it('records the door the state named, not always the camera', async () => {
      history.replaceState({
        importResult: {
          ...mockImportResult,
          source: 'image', fileType: 'receipt_image',
          diagnostics: { engine: 'cloud', provider: 'gemini', durationMs: 500 },
        },
        fromCamera: true,
        door: 'form',
      }, '');
      try {
        const formFixture = TestBed.createComponent(ImportWizardComponent);
        formFixture.detectChanges();
        const formComponent = formFixture.componentInstance;
        formComponent.extractedTransactions.set(mockTransactions);

        await formComponent.confirmImport();

        expect(mockImportService.confirmImport.calls.mostRecent().args[6]).toEqual({
          door: 'form', engine: 'cloud', provider: 'gemini', durationMs: 500,
        });
      } finally {
        history.replaceState({}, '');
      }
    });

    it('defaults an unlabelled camera-style state to the camera door', async () => {
      history.replaceState({
        importResult: {
          ...mockImportResult,
          source: 'image', fileType: 'receipt_image',
          diagnostics: { engine: 'cloud', provider: 'gemini', durationMs: 500 },
        },
        fromCamera: true,
      }, '');
      try {
        const cameraFixture = TestBed.createComponent(ImportWizardComponent);
        cameraFixture.detectChanges();
        const cameraComponent = cameraFixture.componentInstance;
        cameraComponent.extractedTransactions.set(mockTransactions);

        await cameraComponent.confirmImport();

        expect(mockImportService.confirmImport.calls.mostRecent().args[6]?.door).toBe('camera');
      } finally {
        history.replaceState({}, '');
      }
    });
  });

  describe('the receipt confirm event', () => {
    const cameraState = () => ({
      importResult: {
        ...mockImportResult,
        source: 'image', fileType: 'receipt_image',
        fileName: '3 images', fileSize: 999
      },
      fromCamera: true
    });
    const formState = () => ({
      importResult: {
        ...mockImportResult,
        source: 'image', fileType: 'receipt_image',
        diagnostics: { engine: 'cloud', provider: 'gemini', durationMs: 500 },
      },
      fromCamera: true,
      door: 'form',
    });
    /** The record the confirm read back, carrying the type counts it kept. */
    const recordKeeping = (counts: Pick<ImportHistory, 'typesFlagged' | 'typesFlipped'>): ImportHistory => ({
      id: 'history1', userId: 'user1', importedAt: { seconds: 0 } as never,
      source: 'image', fileType: 'receipt_image',
      fileName: '3 images', fileSize: 999, transactionCount: 2, successCount: 2,
      skippedCount: 0, errorCount: 0, totalIncome: 3000, totalExpenses: 5,
      duplicatesSkipped: 0, status: 'completed', ...counts
    });
    /** Opens the wizard a hand-off lands on and confirms its rows. */
    const confirmHandedOver = async (state: object): Promise<void> => {
      history.replaceState(state, '');
      try {
        const handOff = TestBed.createComponent(ImportWizardComponent);
        handOff.detectChanges();
        handOff.componentInstance.extractedTransactions.set(mockTransactions);
        await handOff.componentInstance.confirmImport();
      } finally {
        history.replaceState({}, '');
      }
    };

    it('reports a camera receipt\'s confirm by the counts its record kept', async () => {
      mockImportService.confirmImport.and.resolveTo(recordKeeping({ typesFlagged: 3, typesFlipped: 1 }));

      await confirmHandedOver(cameraState());

      expect(analytics.trackReceiptConfirm).toHaveBeenCalledOnceWith({
        path: 'camera', engine: 'none', type_flagged: 'several', type_flipped: 'one',
      });
    });

    it('reports none and none for a receipt confirm nobody flagged', async () => {
      mockImportService.confirmImport.and.resolveTo(recordKeeping({}));

      await confirmHandedOver(cameraState());

      expect(analytics.trackReceiptConfirm).toHaveBeenCalledOnceWith({
        path: 'camera', engine: 'none', type_flagged: 'none', type_flipped: 'none',
      });
    });

    it('reports the form\'s door for its multi-receipt review', async () => {
      mockImportService.confirmImport.and.resolveTo(recordKeeping({ typesFlagged: 1 }));

      await confirmHandedOver(formState());

      expect(analytics.trackReceiptConfirm).toHaveBeenCalledOnceWith({
        path: 'form', engine: 'cloud', type_flagged: 'one', type_flipped: 'none',
      });
    });

    it('sends nothing for a batch that held no receipt', async () => {
      component.selectedFiles.set([new File(['a,b'], 'rows.csv', { type: 'text/csv' })]);
      await component.processFiles();
      await component.confirmImport();
      expect(mockImportService.confirmImport).withContext('the csv batch confirmed').toHaveBeenCalledTimes(1);
      expect(analytics.trackReceiptConfirm).withContext('a csv batch').not.toHaveBeenCalled();

      const statement = TestBed.createComponent(ImportWizardComponent).componentInstance;
      statement.imageKind.set('statement');
      statement.selectedFiles.set([new File(['x'], 'stmt.png', { type: 'image/png' })]);
      await statement.processFiles();
      await statement.confirmImport();
      expect(mockImportService.confirmImport.calls.mostRecent().args[3])
        .withContext('the statement batch confirmed as an image import').toBe('image');
      expect(analytics.trackReceiptConfirm).withContext('a statement-image batch').not.toHaveBeenCalled();
    });

    it('sends nothing when the confirm is refused', async () => {
      mockImportService.confirmImport.and.rejectWith(new Error(IMPORT_NOT_STARTED));

      await confirmHandedOver(cameraState());

      expect(mockImportService.confirmImport).withContext('the refused confirm ran').toHaveBeenCalled();
      expect(analytics.trackReceiptConfirm).not.toHaveBeenCalled();
    });

    it('keeps a landed import\'s success when the event throws', async () => {
      mockImportService.confirmImport.and.resolveTo(recordKeeping({ typesFlagged: 2, typesFlipped: 2 }));
      analytics.trackReceiptConfirm.and.throwError(new Error('analytics down'));

      await confirmHandedOver(cameraState());

      expect(notifications.success).toHaveBeenCalledOnceWith('import.importComplete', { durationMs: 3000 });
      expect(notifications.error).not.toHaveBeenCalled();
      expect(mockRouter.navigate).toHaveBeenCalledWith(
        ['/transactions'],
        jasmine.objectContaining({ replaceUrl: true, queryParams: { showAll: 'true' } })
      );
    });
  });

  describe('confirmImport', () => {
    beforeEach(() => {
      const file = new File([''], 'test.csv', { type: 'text/csv' });
      component.selectedFiles.set([file]);
      component.extractedTransactions.set(mockTransactions);
    });

    it('should call confirmImport on service', fakeAsync(() => {
      component.confirmImport();
      tick();

      expect(mockImportService.confirmImport).toHaveBeenCalled();
      expect(notifications.success).toHaveBeenCalledWith('import.importComplete', { durationMs: 3000 });
    }));

    it('should navigate to transactions page on success, replacing the review in history', fakeAsync(() => {
      component.confirmImport();
      tick();

      expect(mockRouter.navigate).toHaveBeenCalledWith(
        ['/transactions'],
        jasmine.objectContaining({ replaceUrl: true, queryParams: { showAll: 'true' } })
      );
    }));

    it('does not navigate to transactions once the wizard is destroyed', fakeAsync(() => {
      fixture.destroy();

      component.confirmImport();
      tick();

      expect(notifications.success)
        .withContext('the success branch ran, so the missing navigation is the destroyed-wizard guard\'s doing')
        .toHaveBeenCalledWith('import.importComplete', { durationMs: 3000 });
      expect(mockRouter.navigate).not.toHaveBeenCalled();
    }));

    it('hands the batch\'s image files to the service, and only those', fakeAsync(() => {
      const csv = new File([''], 'test.csv', { type: 'text/csv' });
      const imgA = new File(['a'], 'a.png', { type: 'image/png' });
      const imgB = new File(['b'], 'b.png', { type: 'image/png' });
      component.selectedFiles.set([imgA, csv, imgB]);
      component.confirmImport();
      tick();

      expect(mockImportService.confirmImport.calls.mostRecent().args[5]).toEqual([imgA, imgB]);
    }));

    it('hands the reviewed rows to confirm, currency edits included', fakeAsync(() => {
      component.onTransactionsUpdated([{ ...mockTransactions[0], currency: 'JPY', selected: true }]);
      component.confirmImport();
      tick();
      const args = mockImportService.confirmImport.calls.mostRecent().args;
      expect(args[0][0].currency).toBe('JPY');
    }));

    it('hands the camera batch\'s own files to the service', fakeAsync(() => {
      const img = new File(['x'], 'shot.jpg', { type: 'image/jpeg' });
      history.replaceState({
        importResult: { ...mockImportResult, sourceFiles: [img] },
        fromCamera: true
      }, '');
      try {
        const cameraFixture = TestBed.createComponent(ImportWizardComponent);
        cameraFixture.detectChanges();
        const cameraComponent = cameraFixture.componentInstance;
        cameraComponent.extractedTransactions.set(mockTransactions);

        cameraComponent.confirmImport();
        tick();

        expect(mockImportService.confirmImport.calls.mostRecent().args[5]).toEqual([img]);
      } finally {
        history.replaceState({}, '');
      }
    }));

    it('raises a success notice, up for the default time, when every row saved and no photo went missing', fakeAsync(() => {
      component.confirmImport();
      tick();

      expect(notifications.success).toHaveBeenCalledOnceWith('import.importComplete', { durationMs: 3000 });
      expect(notifications.info).not.toHaveBeenCalled();
      expect(notifications.error).not.toHaveBeenCalled();
    }));

    it('says when photos were skipped for the image quota, in the round\'s one notice, info-toned', fakeAsync(() => {
      mockImportService.confirmImport.and.returnValue(Promise.resolve({
        id: 'history1', userId: 'user1', importedAt: { seconds: 0 } as never,
        source: 'image' as const, fileType: 'receipt_image' as const,
        fileName: 'r.png', fileSize: 10, transactionCount: 2, successCount: 2,
        skippedCount: 0, errorCount: 0, totalIncome: 0, totalExpenses: 5,
        duplicatesSkipped: 0, status: 'completed' as const, receiptsSkipped: 2
      }));

      component.confirmImport();
      tick();

      expect(notifications.info).toHaveBeenCalledOnceWith(
        closeSentence(echoKey, joinSentences(echoKey, 'import.importComplete', 'import.importPhotosSkipped')),
        { durationMs: 5000 }
      );
      expect(mockTranslationService.t).toHaveBeenCalledWith('import.importPhotosSkipped', { count: 2 });
      expect(notifications.success).not.toHaveBeenCalled();
      expect(notifications.error).not.toHaveBeenCalled();
      expect(mockRouter.navigate).toHaveBeenCalled();
    }));

    const ja = catalogTranslator('ja');

    it('ends the last of a notice\'s sentences with a stop where its string has none', fakeAsync(() => {
      mockTranslationService.t.and.callFake(catalogTranslator('en'));
      mockImportService.confirmImport.and.returnValue(Promise.resolve({
        id: 'history1', userId: 'user1', importedAt: { seconds: 0 } as never,
        source: 'image' as const, fileType: 'receipt_image' as const,
        fileName: 'r.png', fileSize: 10, transactionCount: 2, successCount: 2,
        skippedCount: 0, errorCount: 0, totalIncome: 0, totalExpenses: 5,
        duplicatesSkipped: 0, status: 'completed' as const, receiptsSkipped: 2
      }));

      component.confirmImport();
      tick();

      expect(notifications.info).toHaveBeenCalledOnceWith(
        'Successfully imported 2 transactions. The transactions were saved, but 2 receipt photos were not attached — image storage limit reached.',
        { durationMs: 5000 },
      );
    }));

    it('raises a two-part notice in ja as one snackbar joined by 。', fakeAsync(() => {
      mockTranslationService.t.and.callFake(ja);
      mockImportService.confirmImport.and.returnValue(Promise.resolve({
        id: 'history1', userId: 'user1', importedAt: { seconds: 0 } as never,
        source: 'image' as const, fileType: 'receipt_image' as const,
        fileName: 'r.png', fileSize: 10, transactionCount: 2, successCount: 2,
        skippedCount: 0, errorCount: 0, totalIncome: 0, totalExpenses: 5,
        duplicatesSkipped: 0, status: 'completed' as const, receiptsSkipped: 2
      }));

      component.confirmImport();
      tick();

      expect(notifications.info).toHaveBeenCalledOnceWith(
        `${ja('import.importComplete', { count: 2 })}。${ja('import.importPhotosSkipped', { count: 2 })}。`,
        { durationMs: 5000 }
      );
      expect(notifications.info.calls.mostRecent().args[0]).not.toContain('. ');
    }));

    it('says when photos could not be uploaded, info-toned, without calling the import partial', fakeAsync(() => {
      mockImportService.confirmImport.and.returnValue(Promise.resolve({
        id: 'history1', userId: 'user1', importedAt: { seconds: 0 } as never,
        source: 'image' as const, fileType: 'receipt_image' as const,
        fileName: 'r.png', fileSize: 10, transactionCount: 1, successCount: 1,
        skippedCount: 0, errorCount: 0, totalIncome: 0, totalExpenses: 10503,
        duplicatesSkipped: 0, status: 'completed' as const, receiptsFailed: 1
      }));

      component.confirmImport();
      tick();

      expect(notifications.info).toHaveBeenCalledOnceWith(
        closeSentence(echoKey, joinSentences(echoKey, 'import.importComplete', 'import.importPhotosFailed')),
        { durationMs: 5000 }
      );
      expect(mockTranslationService.t).toHaveBeenCalledWith('import.importPhotosFailed', { count: 1 });
      expect(mockTranslationService.t).not.toHaveBeenCalledWith('import.importPhotosSkipped', jasmine.anything());
      expect(notifications.success).not.toHaveBeenCalled();
      expect(notifications.error).not.toHaveBeenCalled();
    }));

    const enPhotosFailed =
      'The transactions were saved, but 1 receipt photo could not be uploaded. You can attach it from the transaction.';
    const rounds: [string, Translator, string][] = [
      [
        'en',
        (key: string) => (key === 'import.importPhotosFailed' ? enPhotosFailed : echoKey(key)),
        joinSentences(echoKey, 'import.importComplete', enPhotosFailed),
      ],
      ['ja', ja, `${ja('import.importComplete', { count: 1 })}。${ja('import.importPhotosFailed', { count: 1 })}`],
    ];
    for (const [locale, translate, notice] of rounds) {
      it(`gives the notice time for every sentence a part carries, not one a part (${locale})`, fakeAsync(() => {
        mockTranslationService.t.and.callFake(translate);
        mockImportService.confirmImport.and.returnValue(Promise.resolve({
          id: 'history1', userId: 'user1', importedAt: { seconds: 0 } as never,
          source: 'image' as const, fileType: 'receipt_image' as const,
          fileName: 'r.png', fileSize: 10, transactionCount: 1, successCount: 1,
          skippedCount: 0, errorCount: 0, totalIncome: 0, totalExpenses: 10503,
          duplicatesSkipped: 0, status: 'completed' as const, receiptsFailed: 1
        }));

        component.confirmImport();
        tick();

        expect(notifications.info).toHaveBeenCalledOnceWith(notice, { durationMs: 7000 });
      }));
    }

    it('carries the set-aside and photo sentences in the partial import\'s one error notice', fakeAsync(() => {
      component.extractedTransactions.set([
        { ...mockTransactions[0], id: 'a' },
        { ...mockTransactions[0], id: 'b' },
        { ...mockTransactions[0], id: 'c', importAttempts: 1 },
      ]);
      mockImportService.confirmImport.and.returnValue(Promise.resolve({
        id: 'history1', userId: 'user1', importedAt: { seconds: 0 } as never,
        source: 'image' as const, fileType: 'receipt_image' as const,
        fileName: 'r.png', fileSize: 10, transactionCount: 2, successCount: 2,
        skippedCount: 0, errorCount: 1, totalIncome: 0, totalExpenses: 5,
        duplicatesSkipped: 0, status: 'partial' as const, receiptsSkipped: 1, receiptsFailed: 1,
        errors: [{ transactionId: 'c', message: 'INVALID_TRANSACTION_AMOUNT', originalValue: 'Coffee' }],
      }));

      component.confirmImport();
      tick();

      expect(notifications.error).toHaveBeenCalledOnceWith(
        closeSentence(echoKey, joinSentences(
          echoKey,
          joinSentences(
            echoKey,
            joinSentences(echoKey, 'import.importPartial', 'import.importPartialSetAside'),
            'import.importPhotosSkipped'
          ),
          'import.importPhotosFailed'
        )),
        { durationMs: 11000 }
      );
      expect(notifications.info).not.toHaveBeenCalled();
      expect(notifications.success).not.toHaveBeenCalled();
      expect(mockRouter.navigate).not.toHaveBeenCalled();
    }));

    it('should set isImporting to false after completion', fakeAsync(() => {
      component.confirmImport();
      tick();

      expect(component.isImporting()).toBeFalse();
    }));

    describe('when the confirm is refused', () => {
      const rulesRefusal = (): Error =>
        Object.assign(new Error('Missing or insufficient permissions.'), { code: 'permission-denied' });
      const lookups = (wanted: string) =>
        mockTranslationService.t.calls.allArgs().filter(([key]) => key === wanted);
      const importFailedLookups = () => lookups('import.importFailed');

      beforeEach(() => {
        component.selectedTransactionIds.set(new Set(['txn1', 'txn2']));
      });

      describe('after its record opened', () => {
        const cases: [string, () => Error, string][] = [
          ['by its code, a rules refusal', rulesRefusal, 'import.wholeFailedConnection'],
          ['by its message, any other failure', () => new Error('Import failed'), 'import.wholeFailedUnknown'],
        ];

        for (const [label, refusal, key] of cases) {
          it(`reads ${label} through the whole-import key, never the thrown text`, async () => {
            mockImportService.confirmImport.and.rejectWith(refusal());

            await component.confirmImport();

            expect(notifications.error).toHaveBeenCalledOnceWith(key, { durationMs: 5000 });
            expect(importFailedLookups()).toEqual([]);
            expect(component.isImporting()).toBeFalse();
          });
        }

        it('drops the submitted rows before it leaves, so a second confirm has nothing to write', async () => {
          mockImportService.confirmImport.and.rejectWith(rulesRefusal());
          let seen: { count: number; mirror: number } | undefined;
          mockRouter.navigate.and.callFake(() => {
            seen = { count: component.selectedCount(), mirror: component.selectedTransactionIds().size };
            return Promise.resolve(true);
          });

          await component.confirmImport();

          expect(seen)
            .withContext('read inside the navigation, so a drop after it would leave the rows up while the route loads')
            .toEqual({ count: 0, mirror: 0 });
          expect(mockRouter.navigate).toHaveBeenCalledOnceWith(
            ['/import/history'],
            jasmine.objectContaining({ replaceUrl: true })
          );
        });

        it('drops only the submitted rows, with their checks and receipt marks', async () => {
          const row = (id: string, selected: boolean, isDuplicate = false): CategorizedImportTransaction => ({
            ...mockTransactions[0], id, selected, isDuplicate,
          });
          const check = (transactionId: string): DuplicateCheck => ({
            transactionId, isDuplicate: true, matchType: 'exact', existingTransactionId: `stored-${transactionId}`, confidence: 1,
          });
          component.extractedTransactions.set([row('a', true), row('dup', false, true), row('b', true)]);
          component.selectedTransactionIds.set(new Set(['a', 'b']));
          component.receiptRowIds.set(new Set(['a', 'dup']));
          component.duplicateChecks.set([check('a'), check('dup')]);
          mockImportService.confirmImport.and.rejectWith(rulesRefusal());

          await component.confirmImport();

          expect(component.extractedTransactions()).toEqual([row('dup', false, true)]);
          expect(component.duplicateChecks()).toEqual([check('dup')]);
          expect([...component.receiptRowIds()]).toEqual(['dup']);
          expect(component.selectedTransactionIds().size).toBe(0);
          expect(mockRouter.navigate).toHaveBeenCalledTimes(1);
        });

        it('does not move the stepper: there is no review left to return to', async () => {
          const stepper = { selectedIndex: 3 };
          component.stepper = stepper as unknown as MatStepper;
          mockImportService.confirmImport.and.rejectWith(rulesRefusal());

          await component.confirmImport();
          fixture.detectChanges();
          TestBed.tick();

          expect(notifications.error).toHaveBeenCalledTimes(1);
          expect(stepper.selectedIndex).toBe(3);
        });

        it('does not leave for Import History once the wizard is destroyed', async () => {
          mockImportService.confirmImport.and.rejectWith(rulesRefusal());
          fixture.destroy();

          await component.confirmImport();

          expect(notifications.error)
            .withContext('the refusal\'s branch ran, so the missing navigation is the destroyed-wizard guard\'s doing')
            .toHaveBeenCalledOnceWith('import.wholeFailedConnection', { durationMs: 5000 });
          expect(component.selectedCount()).toBe(0);
          expect(mockRouter.navigate).not.toHaveBeenCalled();
        });

        it('resolves, with the rows already dropped, when the navigation fails to load', async () => {
          const logged = spyOn(console, 'error');
          mockImportService.confirmImport.and.rejectWith(rulesRefusal());
          mockRouter.navigate.and.rejectWith(new Error('chunk load'));

          await expectAsync(component.confirmImport()).toBeResolved();
          await new Promise<void>(resolve => setTimeout(resolve));

          expect(notifications.error).toHaveBeenCalledOnceWith('import.wholeFailedConnection', { durationMs: 5000 });
          expect(component.selectedCount()).toBe(0);
          expect(mockRouter.navigate).toHaveBeenCalledTimes(1);
          expect(logged).not.toHaveBeenCalled();
        });
      });

      describe('before its record opened', () => {
        beforeEach(() => {
          mockImportService.confirmImport.and.rejectWith(
            new Error(IMPORT_NOT_STARTED, { cause: rulesRefusal() })
          );
        });

        it('says to reload, not to check the connection, when a shut-down client refused it (#675)', async () => {
          mockImportService.confirmImport.and.rejectWith(
            new Error(IMPORT_NOT_STARTED, { cause: new ClientShutDownError() })
          );

          await component.confirmImport();

          expect(notifications.error.calls.allArgs()).toEqual([['insights.clientGoneTitle', { durationMs: 5000 }]]);
        });

        it('says nothing was saved, in a sentence with no slot for the thrown text', async () => {
          await component.confirmImport();

          expect(importFailedLookups()).toEqual([['import.importFailed', undefined]]);
          expect(notifications.error).toHaveBeenCalledTimes(1);
          expect(notifications.error.calls.mostRecent().args[0]).toBe('import.importFailed');
          expect(notifications.error.calls.mostRecent().args[1]).toEqual({ durationMs: 5000 });
          expect(component.isImporting()).toBeFalse();
        });

        it('keeps the rows, the selection and the page: nothing landed, so the reviewer retries', async () => {
          await component.confirmImport();

          expect(notifications.error).toHaveBeenCalledTimes(1);
          expect(mockRouter.navigate).not.toHaveBeenCalled();
          expect(component.selectedCount()).toBe(2);
          expect(component.selectedTransactionIds().size).toBe(2);
          expect(component.extractedTransactions().map(t => t.id)).toEqual(['txn1', 'txn2']);
        });
      });

      it('still reads a failed read-back as saved, in neither failure voice', async () => {
        mockImportService.confirmImport.and.rejectWith(new Error(IMPORT_READBACK_FAILED));

        await component.confirmImport();

        expect(notifications.info).toHaveBeenCalledOnceWith('import.importSavedHistoryUnavailable');
        expect(notifications.error).not.toHaveBeenCalled();
        expect(importFailedLookups()).toEqual([]);
        expect(lookups('import.wholeFailedConnection')).toEqual([]);
        expect(lookups('import.wholeFailedUnknown')).toEqual([]);
        expect(mockRouter.navigate).toHaveBeenCalledOnceWith(
          ['/transactions'],
          jasmine.objectContaining({ replaceUrl: true, queryParams: { showAll: 'true' } })
        );
      });
    });

    describe('when it leaves for the transaction list', () => {
      const exits: { label: string; arrange: () => void; tone: 'success' | 'info'; notice: unknown[] }[] = [
        {
          label: 'a success',
          arrange: () => undefined,
          tone: 'success',
          notice: ['import.importComplete', { durationMs: 3000 }],
        },
        {
          label: 'a failed read-back',
          arrange: () => mockImportService.confirmImport.and.rejectWith(new Error(IMPORT_READBACK_FAILED)),
          tone: 'info',
          notice: ['import.importSavedHistoryUnavailable'],
        },
      ];

      beforeEach(() => {
        component.selectedTransactionIds.set(new Set(['txn1', 'txn2']));
      });

      for (const { label, arrange, tone, notice } of exits) {
        it(`drops the submitted rows before it leaves after ${label}`, async () => {
          arrange();
          let seen: { count: number; mirror: number } | undefined;
          mockRouter.navigate.and.callFake(() => {
            seen = { count: component.selectedCount(), mirror: component.selectedTransactionIds().size };
            return Promise.resolve(true);
          });

          await component.confirmImport();

          expect(seen)
            .withContext('read inside the navigation, so a drop after it would leave the rows up while the route loads')
            .toEqual({ count: 0, mirror: 0 });
          expect(mockRouter.navigate).toHaveBeenCalledOnceWith(
            ['/transactions'],
            jasmine.objectContaining({ replaceUrl: true, queryParams: { showAll: 'true' } })
          );
        });

        it(`resolves after ${label} with its own notice alone when the navigation fails to load`, async () => {
          const logged = spyOn(console, 'error');
          arrange();
          mockRouter.navigate.and.rejectWith(new Error('chunk load'));

          await expectAsync(component.confirmImport()).toBeResolved();
          await new Promise<void>(resolve => setTimeout(resolve));

          expect(notifications[tone].calls.allArgs() as unknown[]).toEqual([notice]);
          for (const other of (['success', 'info', 'error'] as const).filter(t => t !== tone)) {
            expect(notifications[other]).withContext(other).not.toHaveBeenCalled();
          }
          expect(mockTranslationService.t).not.toHaveBeenCalledWith('common.error');
          expect(component.selectedCount()).toBe(0);
          expect(mockRouter.navigate).toHaveBeenCalledTimes(1);
          expect(logged).not.toHaveBeenCalled();
        });
      }
    });

    describe('a review handed over in history', () => {
      const img = new File(['x'], 'shot.jpg', { type: 'image/jpeg' });
      const handedReview = { ...mockImportResult, sourceFiles: [img] };
      const kept = {
        fromCamera: true,
        door: 'camera',
        multiImage: false,
        navigationId: 7,
        'ɵrouterPageId': 3,
      };
      const rulesRefusal = (): Error =>
        Object.assign(new Error('Missing or insufficient permissions.'), { code: 'permission-denied' });
      const partial = () => Promise.resolve({
        id: 'history1', userId: 'user1', importedAt: { seconds: 0 } as never,
        source: 'image' as const, fileType: 'receipt_image' as const,
        fileName: 'shot.jpg', fileSize: 1, transactionCount: 1, successCount: 1,
        skippedCount: 0, errorCount: 1, totalIncome: 0, totalExpenses: 5,
        duplicatesSkipped: 0, status: 'partial' as const,
        errors: [{ transactionId: 'txn2', message: 'INVALID_TRANSACTION_AMOUNT', originalValue: 'Salary' }],
      });

      let handedFixture: ComponentFixture<ImportWizardComponent>;

      /** A wizard opened on the handed-over review, its rows landed. */
      function openHandedOver(): ImportWizardComponent {
        history.replaceState({ importResult: handedReview, ...kept }, '');
        handedFixture = TestBed.createComponent(ImportWizardComponent);
        handedFixture.detectChanges();
        tick();
        const handed = handedFixture.componentInstance;
        expect(handed.selectedCount()).withContext('the handed-over rows, ticked').toBe(2);
        return handed;
      }

      const outcomes: {
        label: string;
        write: () => Promise<unknown>;
        landed: (handed: ImportWizardComponent) => void;
        /** The entry once the write has ended. */
        afterwards: Record<string, unknown>;
      }[] = [
        {
          label: 'a success',
          write: () => Promise.resolve({
            id: 'history1', userId: 'user1', importedAt: { seconds: 0 } as never,
            source: 'image' as const, fileType: 'receipt_image' as const,
            fileName: 'shot.jpg', fileSize: 1, transactionCount: 2, successCount: 2,
            skippedCount: 0, errorCount: 0, totalIncome: 3000, totalExpenses: 5,
            duplicatesSkipped: 0, status: 'completed' as const,
          }),
          landed: () => {
            expect(notifications.success).toHaveBeenCalledTimes(1);
            expect(mockRouter.navigate).toHaveBeenCalledOnceWith(['/transactions'], jasmine.anything());
          },
          afterwards: kept,
        },
        {
          label: 'a partial import',
          write: partial,
          landed: handed => {
            expect(notifications.error).toHaveBeenCalledTimes(1);
            expect(mockRouter.navigate).not.toHaveBeenCalled();
            expect(handed.extractedTransactions().map(t => t.id)).toEqual(['txn2']);
          },
          afterwards: kept,
        },
        {
          label: 'a refused completion',
          write: () => Promise.reject(rulesRefusal()),
          landed: () => {
            expect(notifications.error).toHaveBeenCalledOnceWith('import.wholeFailedConnection', { durationMs: 5000 });
            expect(mockRouter.navigate).toHaveBeenCalledOnceWith(['/import/history'], jasmine.anything());
          },
          afterwards: kept,
        },
        {
          label: 'a write that never started',
          write: () => Promise.reject(new Error(IMPORT_NOT_STARTED, { cause: rulesRefusal() })),
          landed: handed => {
            expect(notifications.error).toHaveBeenCalledTimes(1);
            expect(mockRouter.navigate).not.toHaveBeenCalled();
            expect(handed.selectedCount()).toBe(2);
          },
          afterwards: { ...kept, importResult: handedReview },
        },
      ];

      for (const { label, write, landed, afterwards } of outcomes) {
        it(`takes the rows out of the history entry before the write, keeping its other keys, on ${label}`, fakeAsync(() => {
          try {
            const handed = openHandedOver();
            let atWrite: unknown;
            mockImportService.confirmImport.and.callFake(() => {
              atWrite = history.state;
              return write() as never;
            });

            handed.confirmImport();
            tick();

            landed(handed);
            expect(atWrite).withContext('during the write').toEqual(kept);
            expect(history.state).withContext('afterwards').toEqual(afterwards);
          } finally {
            history.replaceState({}, '');
          }
        }));
      }

      it('retries a write that never started with the photos it holds in memory', fakeAsync(() => {
        try {
          const handed = openHandedOver();
          mockImportService.confirmImport.and.rejectWith(new Error(IMPORT_NOT_STARTED, { cause: rulesRefusal() }));
          handed.confirmImport();
          tick();
          expect(history.state).withContext('put back after the first press').toEqual({ ...kept, importResult: handedReview });

          let atRetry: unknown;
          mockImportService.confirmImport.calls.reset();
          mockImportService.confirmImport.and.callFake(() => {
            atRetry = history.state;
            return Promise.reject(new Error(IMPORT_NOT_STARTED, { cause: rulesRefusal() }));
          });
          handed.confirmImport();
          tick();

          const [rows, , , , , photos] = mockImportService.confirmImport.calls.mostRecent().args;
          expect(rows.map(t => t.id)).toEqual(['txn1', 'txn2']);
          expect(photos).toEqual([img]);
          expect(atRetry).withContext('consumed again for the retry').toEqual(kept);
        } finally {
          history.replaceState({}, '');
        }
      }));

      it('puts nothing back after a write that never started, once an earlier round reached the record', fakeAsync(() => {
        try {
          const handed = openHandedOver();
          mockImportService.confirmImport.and.callFake(() => partial() as never);
          handed.confirmImport();
          tick();
          expect(handed.extractedTransactions().map(t => t.id)).toEqual(['txn2']);

          mockImportService.confirmImport.and.rejectWith(new Error(IMPORT_NOT_STARTED, { cause: rulesRefusal() }));
          handed.confirmImport();
          tick();

          expect(notifications.error).toHaveBeenCalledWith('import.importFailed', { durationMs: 5000 });
          expect(history.state).toEqual(kept);
        } finally {
          history.replaceState({}, '');
        }
      }));

      it('puts nothing back into the entry a reader left for during a write that never started', fakeAsync(() => {
        try {
          const handed = openHandedOver();
          const elsewhere = { navigationId: 6, 'ɵrouterPageId': 2 };
          mockImportService.confirmImport.and.callFake(() => {
            history.replaceState(elsewhere, '');
            handedFixture.destroy();
            return Promise.reject(new Error(IMPORT_NOT_STARTED, { cause: rulesRefusal() }));
          });

          handed.confirmImport();
          tick();

          expect(notifications.error).toHaveBeenCalledOnceWith('import.importFailed', { durationMs: 5000 });
          expect(history.state).toEqual(elsewhere);
        } finally {
          history.replaceState({}, '');
        }
      }));

      const refusedWrites: { label: string; write: () => Promise<unknown>; landed: () => void }[] = [
        {
          label: 'a success',
          write: () => Promise.resolve({
            id: 'history1', userId: 'user1', importedAt: { seconds: 0 } as never,
            source: 'image' as const, fileType: 'receipt_image' as const,
            fileName: 'shot.jpg', fileSize: 1, transactionCount: 2, successCount: 2,
            skippedCount: 0, errorCount: 0, totalIncome: 3000, totalExpenses: 5,
            duplicatesSkipped: 0, status: 'completed' as const,
          }),
          landed: () => {
            expect(notifications.success).toHaveBeenCalledTimes(1);
            expect(mockRouter.navigate).toHaveBeenCalledOnceWith(['/transactions'], jasmine.anything());
          },
        },
        {
          label: 'a write that never started',
          write: () => Promise.reject(new Error(IMPORT_NOT_STARTED, { cause: rulesRefusal() })),
          landed: () => {
            expect(notifications.error).toHaveBeenCalledOnceWith('import.importFailed', { durationMs: 5000 });
            expect(mockRouter.navigate).not.toHaveBeenCalled();
          },
        },
      ];

      for (const { label, write, landed } of refusedWrites) {
        it(`imports and unseals when the browser refuses the history write, on ${label}`, fakeAsync(() => {
          const handed = openHandedOver();
          const replaced = spyOn(history, 'replaceState')
            .and.throwError(new DOMException('too many calls', 'SecurityError'));
          const logged = spyOn(console, 'error');
          try {
            mockImportService.confirmImport.and.callFake(() => write() as never);
            let settled = 'pending';
            handed.confirmImport().then(() => (settled = 'resolved'), () => (settled = 'rejected'));
            tick();

            expect(settled).toBe('resolved');
            expect(mockImportService.confirmImport).toHaveBeenCalledTimes(1);
            expect(handed.isImporting()).toBeFalse();
            landed();
            expect(logged).not.toHaveBeenCalled();
            expect((history.state as { importResult?: unknown }).importResult).toBeDefined();
          } finally {
            replaced.and.callThrough();
            history.replaceState({}, '');
          }
        }));
      }

      it('leaves history alone for a review it read itself (pin)', async () => {
        history.replaceState({ navigationId: 4 }, '');
        const replaced = spyOn(history, 'replaceState').and.callThrough();
        try {
          await component.confirmImport();

          expect(notifications.success).toHaveBeenCalledTimes(1);
          expect(replaced).not.toHaveBeenCalled();
          expect(history.state).toEqual({ navigationId: 4 });
        } finally {
          history.replaceState({}, '');
        }
      });
    });

    it('keeps the failed rows selected and the deselected ones as they were after a partial import', fakeAsync(() => {
      const row = (id: string, selected: boolean, isDuplicate = false): CategorizedImportTransaction => ({
        ...mockTransactions[0], id, selected, isDuplicate,
      });
      component.extractedTransactions.set([
        row('a', true), row('dup', false, true), row('b', true), row('c', true),
      ]);
      component.duplicateChecks.set([
        { transactionId: 'dup', isDuplicate: true, matchType: 'exact', existingTransactionId: 'stored-1', confidence: 1 },
      ]);
      mockImportService.confirmImport.and.returnValue(Promise.resolve({
        id: 'history1', userId: 'user1', importedAt: { seconds: 0 } as never,
        source: 'csv' as const, fileType: 'generic_csv' as const,
        fileName: 'test.csv', fileSize: 1024,
        transactionCount: 3, successCount: 2, skippedCount: 1, errorCount: 1,
        totalIncome: 0, totalExpenses: 10, duplicatesSkipped: 1,
        status: 'partial' as const,
        errors: [{ transactionId: 'b', message: 'INVALID_TRANSACTION_AMOUNT', originalValue: 'Coffee' }],
      }));

      component.confirmImport();
      tick();

      expect(mockRouter.navigate).not.toHaveBeenCalled();
      expect(notifications.error).toHaveBeenCalledOnceWith('import.importPartial', { durationMs: 5000 });
      expect(notifications.success).not.toHaveBeenCalled();
      expect(component.extractedTransactions().map(t => t.id)).toEqual(['dup', 'b']);
      expect(component.extractedTransactions()[0].selected).toBeFalse();
      expect(component.extractedTransactions()[0].isDuplicate).toBeTrue();
      expect(component.extractedTransactions()[1].selected).toBeTrue();
      expect(component.extractedTransactions()[1].isDuplicate).toBeFalse();
      expect(component.selectedTransactionIds()).toEqual(new Set(['b']));
      expect(component.duplicateChecks()).toEqual([
        { transactionId: 'dup', isDuplicate: true, matchType: 'exact', existingTransactionId: 'stored-1', confidence: 1 },
      ]);
      expect(component.isImporting()).toBeFalse();
    }));

    it('keeps a row the reviewer deselected, still deselected and out of the selected set', fakeAsync(() => {
      const row = (id: string, selected: boolean, isDuplicate = false): CategorizedImportTransaction => ({
        ...mockTransactions[0], id, selected, isDuplicate,
      });
      component.extractedTransactions.set([row('a', true), row('keep', false), row('b', true)]);
      mockImportService.confirmImport.and.returnValue(Promise.resolve({
        id: 'history1', userId: 'user1', importedAt: { seconds: 0 } as never,
        source: 'csv' as const, fileType: 'generic_csv' as const,
        fileName: 'test.csv', fileSize: 1024,
        transactionCount: 3, successCount: 2, skippedCount: 0, errorCount: 1,
        totalIncome: 0, totalExpenses: 10, duplicatesSkipped: 0,
        status: 'partial' as const,
        errors: [{ transactionId: 'b', message: 'INVALID_TRANSACTION_AMOUNT', originalValue: 'Coffee' }],
      }));

      component.confirmImport();
      tick();

      expect(component.extractedTransactions().map(t => [t.id, t.selected])).toEqual([
        ['keep', false], ['b', true],
      ]);
      expect(component.selectedTransactionIds()).toEqual(new Set(['b']));
    }));

    it('a re-offered row carries its reason', fakeAsync(() => {
      component.extractedTransactions.set([{ ...mockTransactions[0], id: 'a' }]);
      mockImportService.confirmImport.and.returnValue(Promise.resolve({
        id: 'history1', userId: 'user1', importedAt: { seconds: 0 } as never,
        source: 'csv' as const, fileType: 'generic_csv' as const,
        fileName: 'test.csv', fileSize: 1024,
        transactionCount: 1, successCount: 0, skippedCount: 0, errorCount: 1,
        totalIncome: 0, totalExpenses: 0, duplicatesSkipped: 0,
        status: 'partial' as const,
        errors: [{ transactionId: 'a', message: 'INVALID_TRANSACTION_AMOUNT', originalValue: 'Coffee' }],
      }));

      component.confirmImport();
      tick();

      const row = component.extractedTransactions().find(t => t.id === 'a')!;
      expect(row.importFailure).toBe('import.rowFailedAmount');
      expect(row.importAttempts).toBe(1);
      expect(row.selected).toBeTrue();
      expect(notifications.error).toHaveBeenCalledOnceWith('import.importPartial', { durationMs: 5000 });
      expect(mockTranslationService.t)
        .not.toHaveBeenCalledWith('import.importPartialSetAside', jasmine.anything());
    }));

    it('a row that fails twice comes back deselected and is counted in the notice', fakeAsync(() => {
      component.extractedTransactions.set([{ ...mockTransactions[0], id: 'a', description: 'Coffee' }]);
      const refusal = {
        id: 'history1', userId: 'user1', importedAt: { seconds: 0 } as never,
        source: 'csv' as const, fileType: 'generic_csv' as const,
        fileName: 'test.csv', fileSize: 1024,
        transactionCount: 1, successCount: 0, skippedCount: 0, errorCount: 1,
        totalIncome: 0, totalExpenses: 0, duplicatesSkipped: 0,
        status: 'partial' as const,
        errors: [{
          transactionId: 'a',
          code: 'permission-denied', message: 'Missing or insufficient permissions.',
          originalValue: 'Coffee',
        }],
      };

      mockImportService.confirmImport.and.returnValue(Promise.resolve(refusal));
      component.confirmImport();
      tick();

      expect(component.extractedTransactions()[0].importAttempts).toBe(1);
      expect(component.extractedTransactions()[0].selected).toBeTrue();

      notifications.error.calls.reset();
      mockImportService.confirmImport.and.returnValue(Promise.resolve(refusal));
      component.confirmImport();
      tick();

      const row = component.extractedTransactions()[0];
      expect(row.selected)
        .withContext('re-offering the same refusal forever is a loop with no way out')
        .toBeFalse();
      expect(row.importAttempts).toBe(2);
      expect(row.importFailure).toBe('import.rowFailedConnection');
      expect(notifications.error).toHaveBeenCalledOnceWith(
        closeSentence(echoKey, joinSentences(echoKey, 'import.importPartial', 'import.importPartialSetAside')),
        { durationMs: 7000 }
      );
      expect(mockTranslationService.t)
        .toHaveBeenCalledWith('import.importPartialSetAside', { count: 1 });
    }));

    it('counts every set-aside row in one notice, not one per row', fakeAsync(() => {
      component.extractedTransactions.set([
        { ...mockTransactions[0], id: 'a', description: 'Coffee', importAttempts: 1 },
        { ...mockTransactions[0], id: 'b', description: 'Lunch', importAttempts: 1 },
      ]);
      mockImportService.confirmImport.and.returnValue(Promise.resolve({
        id: 'history1', userId: 'user1', importedAt: { seconds: 0 } as never,
        source: 'csv' as const, fileType: 'generic_csv' as const,
        fileName: 'test.csv', fileSize: 1024,
        transactionCount: 2, successCount: 0, skippedCount: 0, errorCount: 2,
        totalIncome: 0, totalExpenses: 0, duplicatesSkipped: 0,
        status: 'partial' as const,
        errors: [
          { transactionId: 'a', code: 'permission-denied', message: 'Missing or insufficient permissions.', originalValue: 'Coffee' },
          { transactionId: 'b', code: 'unavailable', message: 'The service is currently unavailable.', originalValue: 'Lunch' },
        ],
      }));

      component.confirmImport();
      tick();

      expect(component.extractedTransactions().every(t => !t.selected)).toBeTrue();
      expect(notifications.error).toHaveBeenCalledOnceWith(
        closeSentence(echoKey, joinSentences(echoKey, 'import.importPartial', 'import.importPartialSetAside')),
        { durationMs: 7000 }
      );
      expect(mockTranslationService.t)
        .toHaveBeenCalledWith('import.importPartialSetAside', { count: 2 });
    }));

    it('treats a failed read-back as saved: info toast, still navigates', fakeAsync(() => {
      mockImportService.confirmImport.and.returnValue(
        Promise.reject(new Error(IMPORT_READBACK_FAILED)));

      component.confirmImport();
      tick();

      expect(notifications.info).toHaveBeenCalledWith('import.importSavedHistoryUnavailable');
      expect(notifications.error).not.toHaveBeenCalled();
      expect(mockRouter.navigate).toHaveBeenCalledWith(
        ['/transactions'],
        jasmine.objectContaining({ replaceUrl: true, queryParams: { showAll: 'true' } })
      );
      expect(component.isImporting()).toBeFalse();
    }));

    it('does not continue to transactions from a destroyed wizard after a failed read-back', fakeAsync(() => {
      mockImportService.confirmImport.and.returnValue(
        Promise.reject(new Error(IMPORT_READBACK_FAILED)));
      fixture.destroy();

      component.confirmImport();
      tick();

      expect(notifications.info).toHaveBeenCalledWith('import.importSavedHistoryUnavailable');
      expect(notifications.error).not.toHaveBeenCalled();
      expect(mockRouter.navigate).not.toHaveBeenCalled();
    }));

    it('passes the image batch provenance to the confirm step', async () => {
      const diagnostics = { engine: 'cloud' as const, provider: 'gemini' as const, durationMs: 2000 };
      mockImportService.importFromMultipleImages.and.resolveTo({
        ...mockImportResult, source: 'image', fileType: 'receipt_image', diagnostics,
      });
      component.onFilesSelected([new File(['x'], 'r.jpg', { type: 'image/jpeg' })]);
      await component.processFiles();
      await component.confirmImport();

      expect(mockImportService.confirmImport.calls.mostRecent().args[6]).toEqual({
        door: 'wizard', engine: 'cloud', provider: 'gemini', durationMs: 2000,
      });
    });

    it('passes no provenance for a CSV-only batch', async () => {
      component.onFilesSelected([new File(['a,b'], 'rows.csv', { type: 'text/csv' })]);
      await component.processFiles();
      await component.confirmImport();

      expect(mockImportService.confirmImport.calls.mostRecent().args[6]).toBeUndefined();
    });
  });

  describe('a scan handed to the wizard already open', () => {
    interface HandOffExtras {
      door?: 'camera' | 'form';
      multiImage?: boolean;
    }
    let events$: Subject<unknown>;
    let lastNavigation: WritableSignal<{ id: number; trigger: Navigation['trigger']; extras: { state?: unknown } } | null>;
    let currentNavigation: WritableSignal<{ id: number } | null>;
    let wizardFixture: ComponentFixture<ImportWizardComponent>;
    let wizard: ImportWizardComponent;
    let stepper: { selectedIndex: number };
    let navigationId: number;
    /**
     * The history entry, held in memory for this describe. Chrome drops a
     * `replaceState` past the 200th in ten seconds without a word, and the
     * cases here, each writing the entry two to four times, took the file
     * past that: whichever cases ran last then built their wizard on another
     * case's entry. The wizard reads `history.state` and writes through
     * `history.replaceState`, so the two are stood in together, a write
     * cloned as the browser clones one. The browser's own entry is the one
     * read and written under 'a review handed over in history'.
     */
    let heldEntry: unknown;

    const pointRouter = (name: 'events' | 'currentNavigation' | 'lastSuccessfulNavigation', value: unknown): void => {
      (Object.getOwnPropertyDescriptor(mockRouter, name)!.get as jasmine.Spy).and.returnValue(value);
    };
    const receiptRow = (
      id: string,
      description: string,
      rest: Partial<CategorizedImportTransaction> = {}
    ): CategorizedImportTransaction => ({
      id, description, amount: 10, currency: 'USD', date: new Date('2026-07-01T12:00:00'), type: 'expense',
      suggestedCategoryId: 'food', categoryConfidence: 0.9, isDuplicate: false, selected: true,
      imageMetadata: { imageIndex: 0, imageId: 'image_0', confidenceScore: 0.9, receiptId: 0 },
      ...rest,
    });
    const scan = (rows: CategorizedImportTransaction[], rest: Partial<ImportResult> = {}): ImportResult => ({
      source: 'image', fileType: 'receipt_image', fileName: 'scan.png', fileSize: 100,
      transactions: rows, confidence: 0.9, warnings: [], duplicates: [],
      sourceFiles: [photo(`${rows[0]?.id ?? 'empty'}.png`)],
      multiImageMetadata: { totalImages: 1 },
      ...rest,
    });
    const stateOf = (importResult: ImportResult, extras: HandOffExtras = {}) =>
      ({ importResult, fromCamera: true, door: 'camera', multiImage: false, ...extras });
    const settle = async (): Promise<void> => {
      await new Promise(resolve => setTimeout(resolve));
      wizardFixture.detectChanges();
    };
    /** Builds the wizard on the entry's state, on step `at`, and waits for a first hand-off to reach the step. */
    const open = async (state: object = {}, at = 0): Promise<void> => {
      history.replaceState(state, '');
      wizardFixture = TestBed.createComponent(ImportWizardComponent);
      wizard = wizardFixture.componentInstance;
      wizardFixture.detectChanges();
      stepper = { selectedIndex: at };
      wizard.stepper = stepper as unknown as MatStepper;
      await settle();
    };
    /**
     * A door's navigation to the page already shown ends, carrying
     * `importResult` as the camera carries one. A navigation the app began to
     * the URL already shown replaces the entry's state with its own, the
     * router's id beside it, before it ends; so the entry here holds the
     * arrived result alone by the time the wizard hears of it, and whatever
     * the entry held before is gone from it.
     */
    const handOver = (
      importResult: ImportResult,
      extras: HandOffExtras = {},
      trigger: Navigation['trigger'] = 'imperative'
    ): void => {
      navigationId += 1;
      if (trigger === 'imperative') {
        heldEntry = structuredClone({ ...stateOf(importResult, extras), navigationId });
      }
      lastNavigation.set({ id: navigationId, trigger, extras: { state: stateOf(importResult, extras) } });
      events$.next(new NavigationEnd(navigationId, '/import/file', '/import/file'));
      wizardFixture.detectChanges();
    };
    const ids = () => wizard.extractedTransactions().map(t => t.id);
    const rowOf = (id: string) => wizard.extractedTransactions().find(t => t.id === id)!;
    const joinedNotices = () =>
      notifications.info.calls.allArgs().filter(([message]) => `${message}`.startsWith('import.scanJoined'));
    const keptForReload = () => (history.state as { importResult?: ImportResult }).importResult;
    const twin = (transactionId: string, of: string): DuplicateCheck =>
      ({ transactionId, isDuplicate: true, matchType: 'within_batch', existingTransactionId: of, confidence: 0.9 });
    function deferred<T>() {
      let resolve!: (value: T) => void;
      let reject!: (reason?: unknown) => void;
      const promise = new Promise<T>((res, rej) => {
        resolve = res;
        reject = rej;
      });
      return { promise, resolve, reject };
    }
    const completed = (rest: Partial<ImportHistory> = {}): ImportHistory => ({
      id: 'history1', userId: 'user1', importedAt: { seconds: 0 } as never,
      source: 'image', fileType: 'receipt_image', fileName: 'scan.png', fileSize: 100,
      transactionCount: 2, successCount: 2, skippedCount: 0, errorCount: 0,
      totalIncome: 0, totalExpenses: 20, duplicatesSkipped: 0, status: 'completed', ...rest,
    });

    beforeEach(() => {
      events$ = new Subject<unknown>();
      lastNavigation = signal(null);
      currentNavigation = signal(null);
      navigationId = 1;
      heldEntry = {};
      spyOn(history, 'replaceState').and.callFake((state: unknown) => {
        heldEntry = structuredClone(state);
      });
      spyOnProperty(history, 'state', 'get').and.callFake(() => heldEntry);
      pointRouter('events', events$);
      pointRouter('lastSuccessfulNavigation', lastNavigation);
      pointRouter('currentNavigation', currentNavigation);
      mockTranslationService.t.and.callFake(echoTranslation);
    });

    afterEach(() => {
      history.replaceState({}, '');
    });

    it("stands both results' rows on the review step, the held ones first, and ticks the new ones that are no duplicate", async () => {
      await open(stateOf(scan([receiptRow('h1', 'Harbour Supplies')])));
      expect(ids()).toEqual(['h1']);

      handOver(scan(
        [receiptRow('a1', 'Sakura Mart'), receiptRow('a2', 'Sakura Mart again', { isDuplicate: true, selected: false })],
        { duplicates: [{ transactionId: 'a2', isDuplicate: true, matchType: 'exact', existingTransactionId: 'doc-9', confidence: 1 }] }
      ));

      expect(ids()).toEqual(['h1', 'a1', 'a2']);
      expect([...wizard.selectedTransactionIds()].sort()).toEqual(['a1', 'h1']);
      expect(rowOf('a2').isDuplicate).toBeTrue();
      expect(wizard.duplicateChecks().map(c => c.transactionId)).toEqual(['a2']);
      expect([...wizard.receiptRowIds()].sort()).withContext('every row is a receipt row').toEqual(['a1', 'a2', 'h1']);
      expect(stepper.selectedIndex).toBe(2);
      expect(mockImportService.tagVocabulary.calls.mostRecent().args[0].map(t => t.id)).toEqual(['h1', 'a1', 'a2']);
    });

    it('keeps an edit and an untick already made on a held row', async () => {
      await open(stateOf(scan([receiptRow('h1', 'Harbour Supplies'), receiptRow('h2', 'Harbour Extras')])));
      wizard.onTransactionsUpdated(wizard.extractedTransactions().map(t =>
        t.id === 'h1' ? { ...t, notes: 'typed on the card' } : { ...t, selected: false }
      ));
      wizard.onSelectionChanged(new Set(['h1']));
      const [editedBefore, untickedBefore] = wizard.extractedTransactions();

      handOver(scan([receiptRow('a1', 'Sakura Mart')]));

      expect(wizard.extractedTransactions()[0]).withContext('the edited row, as the object it was').toBe(editedBefore);
      expect(wizard.extractedTransactions()[1]).toBe(untickedBefore);
      expect(rowOf('h1').notes).toBe('typed on the card');
      expect(rowOf('h2').selected).toBeFalse();
      expect([...wizard.selectedTransactionIds()].sort()).toEqual(['a1', 'h1']);
    });

    it('flags a new row that repeats one already held, by the within-batch pass, and leaves it unticked', async () => {
      await open(stateOf(scan([receiptRow('h1', 'Harbour Supplies')])));
      mockDuplicateService.findWithinBatchDuplicates.and.callFake(rows =>
        rows.some(t => t.id === 'a1') ? [twin('a1', 'h1')] : []
      );

      handOver(scan(
        [receiptRow('a1', 'Harbour Supplies'), receiptRow('a2', 'Sakura Mart')],
        { duplicates: [twin('a2', 'a1')] }
      ));

      const [passRows, passChecks] = mockDuplicateService.findWithinBatchDuplicates.calls.mostRecent().args;
      expect(passRows.map(t => t.id)).withContext('the pass reads every row').toEqual(['h1', 'a1', 'a2']);
      expect(passChecks).withContext("an arrived within-batch verdict is the pass's to make again").toEqual([]);
      expect(rowOf('a1')).toEqual(jasmine.objectContaining({ isDuplicate: true, selected: false, duplicateOf: undefined }));
      expect(rowOf('a2').isDuplicate).toBeFalse();
      expect(wizard.duplicateChecks()).toEqual([twin('a1', 'h1')]);
      expect([...wizard.selectedTransactionIds()].sort()).toEqual(['a2', 'h1']);
      expect(rowOf('h1').selected).toBeTrue();
    });

    it('leaves a verdict the reviewer overruled overruled', async () => {
      await open(stateOf(scan(
        [receiptRow('h1', 'Harbour Supplies'), receiptRow('h2', 'Harbour Supplies', { isDuplicate: true, selected: false })],
        { duplicates: [twin('h2', 'h1')] }
      )));
      wizard.onTransactionsUpdated(wizard.extractedTransactions().map(t =>
        t.id === 'h2' ? { ...t, isDuplicate: false, selected: true } : t
      ));
      wizard.onSelectionChanged(new Set(['h1', 'h2']));
      mockDuplicateService.findWithinBatchDuplicates.and.returnValue([twin('h2', 'h1'), twin('a1', 'h1')]);

      handOver(scan([receiptRow('a1', 'Harbour Supplies')]));

      expect(rowOf('h2')).toEqual(jasmine.objectContaining({ isDuplicate: false, selected: true }));
      expect(rowOf('a1').isDuplicate).toBeTrue();
      expect([...wizard.selectedTransactionIds()].sort()).toEqual(['h1', 'h2']);
    });

    it('re-keys a new row whose id a held row carries, so each row answers for itself', async () => {
      await open(stateOf(scan([receiptRow('import_1', 'Harbour Supplies')])));

      handOver(scan([receiptRow('import_1', 'Sakura Mart')]));

      expect(new Set(ids()).size).toBe(2);
      expect(wizard.extractedTransactions().map(t => t.description)).toEqual(['Harbour Supplies', 'Sakura Mart']);
      expect(wizard.selectedTransactionIds().size).toBe(2);
    });

    it("points each new row at its own photo, past the held one's", async () => {
      await open(stateOf(scan([receiptRow('h1', 'Harbour Supplies')])));

      handOver(scan([receiptRow('a1', 'Sakura Mart')]));

      expect(wizard.extractedTransactions().map(t => t.imageMetadata?.imageIndex)).toEqual([0, 1]);
      expect(wizard.extractedTransactions().map(t => t.imageMetadata?.receiptId)).toEqual([0, 1]);
      expect(wizard.receiptsDetectedCount()).toBe(2);
    });

    const said: Record<'en' | 'ja' | 'tc', { one: string; two: string }> = {
      en: {
        one: 'Added 1 row from the new scan to this review',
        two: 'Added 2 rows from the new scan to this review',
      },
      ja: {
        one: '新しいスキャンの1件を確認中の一覧に追加しました',
        two: '新しいスキャンの2件を確認中の一覧に追加しました',
      },
      tc: {
        one: '已將新掃描的 1 筆加入此次檢閱',
        two: '已將新掃描的 2 筆加入此次檢閱',
      },
    };
    for (const locale of ['en', 'ja', 'tc'] as const) {
      it(`says once how many rows joined, in ${locale}`, async () => {
        mockTranslationService.t.and.callFake(catalogTranslator(locale, { strict: true }));
        await open(stateOf(scan([receiptRow('h1', 'Harbour Supplies')])));

        handOver(scan([receiptRow('a1', 'Sakura Mart'), receiptRow('a2', 'Sakura Extras')]));

        expect(notifications.info).toHaveBeenCalledOnceWith(said[locale].two);

        notifications.info.calls.reset();
        handOver(scan([receiptRow('b1', 'Third Stop')]));

        expect(notifications.info).toHaveBeenCalledOnceWith(said[locale].one);
        expect(notifications.success).not.toHaveBeenCalled();
        expect(notifications.error).not.toHaveBeenCalled();
      });
    }

    it('puts the joined result in the history entry, so a reload restores both scans', async () => {
      const first = scan([receiptRow('h1', 'Harbour Supplies')]);
      const second = scan([receiptRow('a1', 'Sakura Mart')], { fileSize: 40 });
      await open({ ...stateOf(first), navigationId: 4 });

      handOver(second);

      const kept = keptForReload();
      expect(kept?.transactions.map(t => t.id)).toEqual(['h1', 'a1']);
      expect(kept?.transactions.map(t => t.imageMetadata?.imageIndex)).toEqual([0, 1]);
      expect(kept?.sourceFiles?.map(f => f.name)).toEqual(['h1.png', 'a1.png']);
      expect(kept?.fileName).toBe('h1.png');
      expect(kept?.imageCount).toBe(2);
      expect(kept?.fileSize).toBe(140);
      expect(kept?.multiImageMetadata).toEqual({ totalImages: 2 });
      expect(history.state).toEqual(jasmine.objectContaining({
        navigationId, fromCamera: true, door: 'camera', multiImage: true,
      }));
    });

    it('a reload of the joined entry opens on both scans', async () => {
      await open(stateOf(scan([receiptRow('h1', 'Harbour Supplies')])));
      handOver(scan([receiptRow('a1', 'Sakura Mart')]));
      const entry = history.state as object;
      wizardFixture.destroy();
      notifications.info.calls.reset();

      await open(entry);

      expect(ids()).toEqual(['h1', 'a1']);
      expect(wizard.sourceImagesCount()).toBe(2);
      expect(notifications.info).not.toHaveBeenCalled();
    });

    for (const at of [0, 1, 3]) {
      it(`moves to the review step from step ${at + 1}, once the next render has run`, async () => {
        await open(stateOf(scan([receiptRow('h1', 'Harbour Supplies')])));
        stepper.selectedIndex = at;

        navigationId += 1;
        lastNavigation.set({ id: navigationId, trigger: 'imperative', extras: { state: stateOf(scan([receiptRow('a1', 'Sakura Mart')])) } });
        events$.next(new NavigationEnd(navigationId, '/import/file', '/import/file'));

        expect(stepper.selectedIndex)
          .withContext('not in the same task: a step unlocked by this hand-off takes the move only after a render')
          .toBe(at);

        wizardFixture.detectChanges();

        expect(stepper.selectedIndex).toBe(2);
      });
    }

    it('joins nothing when the same navigation is seen twice', async () => {
      await open(stateOf(scan([receiptRow('h1', 'Harbour Supplies')])));
      handOver(scan([receiptRow('a1', 'Sakura Mart')]));

      events$.next(new NavigationEnd(navigationId, '/import/file', '/import/file'));
      wizardFixture.detectChanges();

      expect(ids()).toEqual(['h1', 'a1']);
      expect(joinedNotices().length).toBe(1);
    });

    it('joins nothing for the navigation that built the wizard, whose review the history entry already gave it', async () => {
      const first = scan([receiptRow('h1', 'Harbour Supplies')]);
      currentNavigation.set({ id: 7 });
      lastNavigation.set({ id: 7, trigger: 'imperative', extras: { state: stateOf(first) } });
      history.replaceState(stateOf(first), '');
      wizardFixture = TestBed.createComponent(ImportWizardComponent);
      wizard = wizardFixture.componentInstance;
      wizardFixture.detectChanges();
      currentNavigation.set(null);

      events$.next(new NavigationEnd(7, '/import/file', '/import/file'));
      await settle();

      expect(ids()).toEqual(['h1']);
      expect(notifications.info).not.toHaveBeenCalled();
    });

    it('leaves the review alone when a navigation that carries no review ends', async () => {
      await open(stateOf(scan([receiptRow('h1', 'Harbour Supplies')])));

      navigationId += 1;
      lastNavigation.set({ id: navigationId, trigger: 'imperative', extras: {} });
      events$.next(new NavigationEnd(navigationId, '/import/file?source=share', '/import/file'));
      navigationId += 1;
      lastNavigation.set({ id: navigationId, trigger: 'imperative', extras: { state: { importResult: scan([receiptRow('x', 'Not handed over')]) } } });
      events$.next(new NavigationEnd(navigationId, '/import/file', '/import/file'));
      wizardFixture.detectChanges();

      expect(ids()).toEqual(['h1']);
      expect(notifications.info).not.toHaveBeenCalled();
    });

    for (const trigger of ['popstate', 'hashchange'] as const) {
      it(`takes no result from a navigation the browser began (${trigger}) into the review it holds, then or after a confirm`, async () => {
        await open(stateOf(scan([receiptRow('h1', 'Harbour Supplies')])));
        const entry = keptForReload();

        handOver(scan([receiptRow('a1', 'Sakura Mart')]), { door: 'form' }, trigger);

        expect(ids()).toEqual(['h1']);
        expect(joinedNotices().length).toBe(0);
        expect(keptForReload()).withContext('the history entry, as it stood').toEqual(entry);

        mockImportService.confirmImport.and.rejectWith(new Error(IMPORT_NOT_STARTED));
        await wizard.confirmImport();
        wizardFixture.detectChanges();

        expect(ids()).withContext('after a confirm ended and took whatever waited').toEqual(['h1']);
        expect(joinedNotices().length).toBe(0);
      });

      it(`queues no result from a navigation the browser began (${trigger}) while a run reads, and joins none once it ends`, async () => {
        await open({}, 0);
        const reading = deferred<ImportResult>();
        mockImportService.importFromFile.and.returnValue(reading.promise);
        wizard.onFilesSelected([new File(['a,b'], 'rows.csv', { type: 'text/csv' })]);
        const run = wizard.processFiles();

        handOver(scan([receiptRow('a1', 'Sakura Mart')]), {}, trigger);
        reading.resolve({ ...mockImportResult, transactions: [{ ...mockTransactions[0] }] });
        await run;
        wizardFixture.detectChanges();

        expect(ids()).withContext('the run rows alone').toEqual(['txn1']);
        expect(wizard.fromCamera).toBeFalse();
        expect(joinedNotices().length).toBe(0);
        expect(keptForReload()).toBeUndefined();
      });
    }

    it('takes the result of a navigation the app began (imperative), once', async () => {
      await open(stateOf(scan([receiptRow('h1', 'Harbour Supplies')])));

      handOver(scan([receiptRow('a1', 'Sakura Mart')]), {}, 'imperative');
      events$.next(new NavigationEnd(navigationId, '/import/file', '/import/file'));
      wizardFixture.detectChanges();

      expect(ids()).toEqual(['h1', 'a1']);
      expect(joinedNotices().length).toBe(1);
    });

    it('stops listening once the wizard is destroyed', async () => {
      await open(stateOf(scan([receiptRow('h1', 'Harbour Supplies')])));
      expect(events$.observed).withContext('precondition: listening').toBeTrue();
      wizardFixture.destroy();
      expect(events$.observed).withContext('still listening').toBeFalse();

      navigationId += 1;
      lastNavigation.set({ id: navigationId, trigger: 'imperative', extras: { state: stateOf(scan([receiptRow('a1', 'Sakura Mart')])) } });
      events$.next(new NavigationEnd(navigationId, '/import/file', '/import/file'));

      expect(ids()).toEqual(['h1']);
      expect(notifications.info).not.toHaveBeenCalled();
    });

    it('takes a result handed to a wizard that holds no rows as a first hand-off, with no notice', async () => {
      await open({}, 0);
      expect(wizard.fromCamera).toBeFalse();
      const arrived = scan(
        [receiptRow('a1', 'Sakura Mart'), receiptRow('a2', 'Sakura again', { isDuplicate: true, selected: false })],
        {
          warnings: [{ type: 'parse_error', message: 'cut' }],
          duplicates: [{ transactionId: 'a2', isDuplicate: true, matchType: 'exact', existingTransactionId: 'doc-1', confidence: 1 }],
          multiImageMetadata: { totalImages: 2 },
          diagnostics: { engine: 'cloud', provider: 'gemini', durationMs: 500 },
        }
      );

      handOver(arrived, { door: 'form' });

      expect(wizard.fromCamera).toBeTrue();
      expect(wizard.extractedTransactions()).toEqual(arrived.transactions);
      expect(wizard.duplicateChecks()).toEqual(arrived.duplicates);
      expect([...wizard.selectedTransactionIds()]).toEqual(['a1']);
      expect([...wizard.receiptRowIds()].sort()).toEqual(['a1', 'a2']);
      expect(wizard.answerIncomplete()).toBeTrue();
      expect(wizard.sourceImagesCount()).toBe(2);
      expect(stepper.selectedIndex).toBe(2);
      expect(notifications.info).not.toHaveBeenCalled();

      await wizard.confirmImport();

      const args = mockImportService.confirmImport.calls.mostRecent().args;
      expect(args[1]).toBe('scan.png');
      expect(args[5]).toEqual(arrived.sourceFiles);
      expect(args[6]).toEqual({ door: 'form', engine: 'cloud', provider: 'gemini', durationMs: 500 });
    });

    it('joins a result handed over during a run when the run ends', async () => {
      await open({}, 1);
      const read = deferred<ImportResult>();
      mockImportService.importFromFile.and.returnValue(read.promise);
      wizard.selectedFiles.set([new File(['a,b'], 'rows.csv', { type: 'text/csv' })]);
      const run = wizard.processFiles();

      handOver(scan([receiptRow('a1', 'Sakura Mart')]));

      expect(ids()).withContext('while the run reads').toEqual([]);
      expect(notifications.info).not.toHaveBeenCalled();

      read.resolve({ ...mockImportResult, transactions: mockTransactions.map(t => ({ ...t })) });
      await run;
      wizardFixture.detectChanges();

      expect(ids()).toEqual(['txn1', 'txn2', 'a1']);
      expect(joinedNotices().length).toBe(1);
      expect([...wizard.selectedTransactionIds()].sort()).toEqual(['a1', 'txn1', 'txn2']);
      expect(stepper.selectedIndex).toBe(2);
    });

    it('takes a result handed over during a run that read nothing as a first hand-off when the run ends', async () => {
      await open({}, 1);
      const read = deferred<ImportResult>();
      mockImportService.importFromFile.and.returnValue(read.promise);
      wizard.selectedFiles.set([new File(['a,b'], 'rows.csv', { type: 'text/csv' })]);
      const run = wizard.processFiles();
      handOver(scan([receiptRow('a1', 'Sakura Mart')]));

      read.resolve({ ...mockImportResult, transactions: [] });
      await run;
      wizardFixture.detectChanges();

      expect(ids()).toEqual(['a1']);
      expect(notifications.info).not.toHaveBeenCalled();
      expect(stepper.selectedIndex).toBe(2);
    });

    it('joins a result handed over during a confirm that never started when it ends, and a reload restores both', async () => {
      await open(stateOf(scan([receiptRow('h1', 'Harbour Supplies')])));
      const write = deferred<ImportHistory>();
      mockImportService.confirmImport.and.returnValue(write.promise);
      const confirm = wizard.confirmImport();

      handOver(scan([receiptRow('a1', 'Sakura Mart')]));

      expect(ids()).withContext('while the confirm writes').toEqual(['h1']);
      expect(joinedNotices().length).toBe(0);

      write.reject(new Error(IMPORT_NOT_STARTED));
      await confirm;
      wizardFixture.detectChanges();

      expect(ids()).toEqual(['h1', 'a1']);
      expect(joinedNotices().length).toBe(1);
      expect(keptForReload()?.transactions.map(t => t.id)).toEqual(['h1', 'a1']);
      expect(stepper.selectedIndex).toBe(2);
    });

    it('stays for a result handed over during a confirm that wrote every row, and opens it as a review of its own', async () => {
      await open(stateOf(scan([receiptRow('h1', 'Harbour Supplies')])));
      const write = deferred<ImportHistory>();
      mockImportService.confirmImport.and.returnValue(write.promise);
      const confirm = wizard.confirmImport();
      const arrived = scan([receiptRow('a1', 'Sakura Mart')]);
      handOver(arrived);

      write.resolve(completed({ successCount: 1, transactionCount: 1 }));
      await confirm;
      wizardFixture.detectChanges();

      expect(mockRouter.navigate).withContext('the wizard does not leave a scan unseen').not.toHaveBeenCalled();
      expect(ids()).toEqual(['a1']);
      expect(joinedNotices().length).toBe(0);
      expect(stepper.selectedIndex).toBe(2);

      mockImportService.confirmImport.and.resolveTo(completed({ successCount: 1, transactionCount: 1 }));
      await wizard.confirmImport();

      const args = mockImportService.confirmImport.calls.mostRecent().args;
      expect(args[0].map(t => t.id)).toEqual(['a1']);
      expect(args[5]).toEqual(arrived.sourceFiles);
      expect(mockRouter.navigate).toHaveBeenCalledWith(['/transactions'], jasmine.any(Object));
    });

    it('after a partial import, puts the arrived result alone in the history entry, as its door handed it over', async () => {
      await open(stateOf(scan([receiptRow('import_1', 'Harbour Supplies'), receiptRow('import_2', 'Harbour Extras')])));
      mockImportService.confirmImport.and.resolveTo(completed({
        successCount: 1, errorCount: 1, status: 'partial',
        errors: [{ message: 'refused', transactionId: 'import_2' }],
      }));
      await wizard.confirmImport();
      wizardFixture.detectChanges();
      expect(ids()).withContext('the failed row is re-offered').toEqual(['import_2']);
      expect(keptForReload()).withContext('consumed before the write').toBeUndefined();
      const arrived = scan([receiptRow('import_2', 'Sakura Mart')]);

      handOver(arrived, { door: 'form' });

      expect(wizard.extractedTransactions().map(t => t.description)).toEqual(['Harbour Extras', 'Sakura Mart']);
      expect(new Set(ids()).size).toBe(2);
      expect(joinedNotices().length).toBe(1);
      const kept = keptForReload();
      expect(kept?.transactions.map(t => t.id)).withContext('the id its door gave it').toEqual(['import_2']);
      expect(kept?.transactions.map(t => t.description)).toEqual(['Sakura Mart']);
      expect(kept?.transactions[0].imageMetadata?.imageIndex).toBe(0);
      expect(kept?.sourceFiles?.map(f => f.name)).toEqual(['import_2.png']);
      expect(history.state).toEqual(jasmine.objectContaining({ fromCamera: true, door: 'form', multiImage: false }));
    });

    it("confirms both scans' rows and photos as one batch, under the first scan's door and diagnostics", async () => {
      const first = scan([receiptRow('h1', 'Harbour Supplies')], {
        fileName: 'first.png', fileSize: 300,
        diagnostics: { engine: 'native', provider: null, durationMs: 120 },
      });
      const second = scan([receiptRow('a1', 'Sakura Mart'), receiptRow('a2', 'Sakura Extras')], {
        fileName: 'second.png', fileSize: 45,
        diagnostics: { engine: 'cloud', provider: 'gemini', durationMs: 900 },
      });
      await open(stateOf(first, { door: 'form' }));
      handOver(second, { door: 'camera' });
      mockImportService.confirmImport.and.resolveTo(completed({ successCount: 3, transactionCount: 3 }));

      await wizard.confirmImport();

      const args = mockImportService.confirmImport.calls.mostRecent().args;
      expect(args[0].map(t => t.id)).toEqual(['h1', 'a1', 'a2']);
      expect(args[1]).toBe('h1.png');
      expect(args[7]).withContext('both photos, counted').toBe(2);
      expect(args[2]).toBe(345);
      expect(args[3]).toBe('image');
      expect(args[4]).toBe('receipt_image');
      expect(args[5]).toEqual([...first.sourceFiles!, ...second.sourceFiles!]);
      expect(args[6]).toEqual({ door: 'form', engine: 'native', durationMs: 120 });
      expect(analytics.trackReceiptConfirm).toHaveBeenCalledTimes(1);
    });

    it("counts the arrived rows as a batch of their own, so the record's kind follows the rows", async () => {
      await open({}, 1);
      mockImportService.importFromFile.and.resolveTo({
        ...mockImportResult, transactions: [{ ...mockTransactions[0] }],
      });
      wizard.selectedFiles.set([new File(['a,b'], 'rows.csv', { type: 'text/csv' })]);
      await wizard.processFiles();

      handOver(scan([receiptRow('a1', 'Sakura Mart'), receiptRow('a2', 'Sakura Extras')]));
      expect([...wizard.receiptRowIds()].sort()).withContext('a CSV row owes no date answer').toEqual(['a1', 'a2']);
      await wizard.confirmImport();

      const args = mockImportService.confirmImport.calls.mostRecent().args;
      expect(args[3]).toBe('image');
      expect(args[4]).toBe('receipt_image');
      expect(args[1]).withContext('one photo among the files: the held name stays').toBe('rows.csv');
      expect(args[5]?.map(f => f.name)).toEqual(['a1.png']);
    });

    it('keeps the photos and rows a wizard read itself, and confirms them with the scan under its own door', async () => {
      const ownA = new File(['aa'], 'own-a.png', { type: 'image/png' });
      const ownB = new File(['bbb'], 'own-b.png', { type: 'image/png' });
      const ownDiagnostics = { engine: 'cloud' as const, provider: 'openai' as const, durationMs: 700 };
      mockImportService.importFromMultipleImages.and.resolveTo({
        ...mockImportResult, source: 'image', fileType: 'receipt_image',
        transactions: [
          receiptRow('o1', 'Own first', { imageMetadata: { imageIndex: 0, imageId: 'image_0', confidenceScore: 0.9, receiptId: 0 } }),
          receiptRow('o2', 'Own second', { imageMetadata: { imageIndex: 1, imageId: 'image_1', confidenceScore: 0.9, receiptId: 1 } }),
        ],
        warnings: [{ type: 'parse_error', message: 'cut' }],
        diagnostics: ownDiagnostics,
      });
      await open({}, 1);
      wizard.selectedFiles.set([ownA, ownB]);
      await wizard.processFiles();
      expect(wizard.fromCamera).toBeFalse();
      const arrived = scan([receiptRow('a1', 'Sakura Mart')], {
        fileSize: 40, diagnostics: { engine: 'native', provider: null, durationMs: 90 },
      });

      handOver(arrived);

      expect(ids()).toEqual(['o1', 'o2', 'a1']);
      expect(wizard.extractedTransactions().map(t => t.imageMetadata?.imageIndex)).toEqual([0, 1, 2]);
      expect(wizard.extractedTransactions().map(t => t.imageMetadata?.receiptId)).toEqual([0, 1, 2]);
      expect(wizard.selectedFiles()).withContext("the wizard's own selection").toEqual([ownA, ownB]);
      expect(wizard.answerIncomplete()).withContext("the held run's notice stands").toBeTrue();
      expect(wizard.sourceImagesCount()).toBe(3);
      expect(wizard.fromCamera).toBeTrue();
      expect(joinedNotices().length).toBe(1);
      expect(keptForReload()?.transactions.map(t => t.id))
        .withContext("a reload restores the scan alone, as it never restored the wizard's own rows")
        .toEqual(['a1']);
      expect(history.state).toEqual(jasmine.objectContaining({ door: 'camera', multiImage: false }));

      mockImportService.confirmImport.and.resolveTo(completed({ successCount: 3, transactionCount: 3 }));
      await wizard.confirmImport();

      const args = mockImportService.confirmImport.calls.mostRecent().args;
      expect(args[0].map(t => t.id)).toEqual(['o1', 'o2', 'a1']);
      expect(args[1]).toBe('own-a.png');
      expect(args[7]).withContext("the wizard's two photos and the one that arrived").toBe(3);
      expect(args[2]).toBe(ownA.size + ownB.size + 40);
      expect(args[5]).toEqual([ownA, ownB, ...arrived.sourceFiles!]);
      expect(args[6]).toEqual({ door: 'wizard', ...ownDiagnostics });
    });

    it('holds a result handed over while a share is still draining, and shows it once the drain has ended', async () => {
      await open({}, 0);
      const answer = holdConsumeAll();
      params$.next(convertToParamMap({ source: 'share' }));
      expect(wizard.shareDraining()).withContext('precondition: the drain waits').toBeTrue();
      const shared = photo('shared.png');

      handOver(scan([receiptRow('a1', 'Sakura Mart')]));

      expect(ids()).withContext('while the drain waits').toEqual([]);
      expect(wizard.fromCamera).withContext('while the drain waits').toBeFalse();

      answer({ accepted: [shared], refused: [], expired: 0 });
      await settle();

      expect(wizard.shareDraining()).toBeFalse();
      expect(ids()).withContext('once the drain ended').toEqual(['a1']);
      expect([...wizard.selectedTransactionIds()]).toEqual(['a1']);
      expect(wizard.fromCamera).toBeTrue();
      expect(wizard.selectedFiles()).withContext('the shared file stays selected on the upload step').toEqual([shared]);
      expect(stepper.selectedIndex).toBe(2);
      expect(notifications.info).not.toHaveBeenCalled();
    });

    it('puts the arrived result alone in the history entry when the held rows are ones the wizard read itself', async () => {
      await open({ navigationId: 4 }, 1);
      mockImportService.importFromFile.and.resolveTo({
        ...mockImportResult, transactions: [{ ...mockTransactions[0] }],
      });
      wizard.selectedFiles.set([new File(['a,b'], 'rows.csv', { type: 'text/csv' })]);
      await wizard.processFiles();
      const arrived = scan([receiptRow('a1', 'Sakura Mart')], { fileSize: 40 });

      handOver(arrived, { door: 'form' });

      expect(ids()).withContext('the review holds both').toEqual(['txn1', 'a1']);
      expect(joinedNotices().length).toBe(1);
      const kept = keptForReload();
      expect(kept?.transactions.map(t => t.id)).withContext('a reload offers no CSV row as a receipt row').toEqual(['a1']);
      expect(kept?.fileName).toBe('scan.png');
      expect(kept?.fileSize).toBe(40);
      expect(kept?.sourceFiles?.map(f => f.name)).toEqual(['a1.png']);
      expect(history.state).toEqual(jasmine.objectContaining({
        navigationId, fromCamera: true, door: 'form', multiImage: false,
      }));

      handOver(scan([receiptRow('b1', 'Third Stop')]));

      expect(ids()).toEqual(['txn1', 'a1', 'b1']);
      expect(keptForReload()?.transactions.map(t => t.id))
        .withContext('a later scan over the same review joins the one kept, and still no CSV row')
        .toEqual(['a1', 'b1']);
      expect(history.state).toEqual(jasmine.objectContaining({ door: 'form', multiImage: true }));
    });

    describe('an import that never started, over rows the wizard read itself and a scan that joined them', () => {
      const readCsvThenJoin = async (): Promise<void> => {
        await open({ navigationId: 4 }, 1);
        mockImportService.importFromFile.and.resolveTo({
          ...mockImportResult, transactions: [{ ...mockTransactions[0] }],
        });
        wizard.selectedFiles.set([new File(['a,b'], 'rows.csv', { type: 'text/csv' })]);
        await wizard.processFiles();
        handOver(scan([receiptRow('a1', 'Sakura Mart')], { fileSize: 40 }), { door: 'form' });
      };
      const neverStarts = async (): Promise<void> => {
        mockImportService.confirmImport.and.rejectWith(new Error(IMPORT_NOT_STARTED));
        await wizard.confirmImport();
        wizardFixture.detectChanges();
      };

      it('gives the history entry back the scan alone, under the door that handed it over', async () => {
        await readCsvThenJoin();

        await neverStarts();

        const kept = keptForReload();
        expect(kept?.transactions.map(t => t.id)).withContext('no CSV row goes back as a receipt row').toEqual(['a1']);
        expect(kept?.fileName).toBe('scan.png');
        expect(kept?.fileSize).toBe(40);
        expect(kept?.sourceFiles?.map(f => f.name)).toEqual(['a1.png']);
        expect(history.state).toEqual(jasmine.objectContaining({ fromCamera: true, door: 'form', multiImage: false }));
      });

      it('keeps the whole review on the step, and a second Import writes every row with the scan\'s photo', async () => {
        await readCsvThenJoin();
        await neverStarts();

        expect(ids()).toEqual(['txn1', 'a1']);

        mockImportService.confirmImport.and.resolveTo(completed());
        await wizard.confirmImport();

        const args = mockImportService.confirmImport.calls.mostRecent().args;
        expect(args[0].map(t => t.id)).toEqual(['txn1', 'a1']);
        expect(args[5]?.map(f => f.name)).toEqual(['a1.png']);
      });

      it('a reload of that entry opens on the scan\'s rows only', async () => {
        await readCsvThenJoin();
        await neverStarts();
        const entry = history.state as object;
        wizardFixture.destroy();
        notifications.info.calls.reset();

        await open(entry);

        expect(ids()).toEqual(['a1']);
        expect(wizard.sourceImagesCount()).toBe(1);
        expect(notifications.info).not.toHaveBeenCalled();
      });
    });

    describe('scans that arrive where the history entry may not hold the whole review', () => {
      const readCsv = async (): Promise<void> => {
        await open({ navigationId: 4 }, 1);
        mockImportService.importFromFile.and.resolveTo({
          ...mockImportResult, transactions: [{ ...mockTransactions[0] }],
        });
        wizard.selectedFiles.set([new File(['a,b'], 'rows.csv', { type: 'text/csv' })]);
        await wizard.processFiles();
      };
      const keptIds = () => keptForReload()?.transactions.map(t => t.id);

      it('keeps two scans joined in turn over a CSV together, under the first one\'s door, and a third with them', async () => {
        await readCsv();
        handOver(scan([receiptRow('a1', 'Sakura Mart')], { fileSize: 40 }), { door: 'form' });

        handOver(scan([receiptRow('b1', 'Third Stop')], { fileSize: 60 }));

        expect(ids()).toEqual(['txn1', 'a1', 'b1']);
        const kept = keptForReload();
        expect(kept?.transactions.map(t => t.id)).withContext('both scans, and no CSV row').toEqual(['a1', 'b1']);
        expect(kept?.transactions.map(t => t.imageMetadata?.imageIndex)).toEqual([0, 1]);
        expect(kept?.sourceFiles?.map(f => f.name)).toEqual(['a1.png', 'b1.png']);
        expect(kept?.fileName).toBe('a1.png');
        expect(kept?.imageCount).toBe(2);
        expect(kept?.fileSize).toBe(100);
        expect(history.state).toEqual(jasmine.objectContaining({ fromCamera: true, door: 'form', multiImage: true }));

        handOver(scan([receiptRow('c1', 'Fourth Stop')]));

        expect(keptIds()).toEqual(['a1', 'b1', 'c1']);
        expect(history.state).toEqual(jasmine.objectContaining({ door: 'form', multiImage: true }));
      });

      it('a reload of that entry opens on the scans\' rows, as one review and with no notice', async () => {
        await readCsv();
        handOver(scan([receiptRow('a1', 'Sakura Mart')]), { door: 'form' });
        handOver(scan([receiptRow('b1', 'Third Stop')]));
        const entry = history.state as object;
        wizardFixture.destroy();
        notifications.info.calls.reset();

        await open(entry);

        expect(ids()).toEqual(['a1', 'b1']);
        expect(wizard.sourceImagesCount()).toBe(2);
        expect(notifications.info).not.toHaveBeenCalled();
      });

      it('keeps two scans joined in turn after a partial import together, and no row of the round that reached the record', async () => {
        await open(stateOf(scan([receiptRow('import_1', 'Harbour Supplies'), receiptRow('import_2', 'Harbour Extras')])));
        mockImportService.confirmImport.and.resolveTo(completed({
          successCount: 1, errorCount: 1, status: 'partial',
          errors: [{ message: 'refused', transactionId: 'import_2' }],
        }));
        await wizard.confirmImport();
        wizardFixture.detectChanges();

        handOver(scan([receiptRow('x1', 'Sakura Mart')]), { door: 'form' });
        handOver(scan([receiptRow('y1', 'Third Stop')]));

        expect(wizard.extractedTransactions().map(t => t.description)).toEqual(['Harbour Extras', 'Sakura Mart', 'Third Stop']);
        expect(keptForReload()?.transactions.map(t => t.description)).toEqual(['Sakura Mart', 'Third Stop']);
        expect(history.state).toEqual(jasmine.objectContaining({ fromCamera: true, door: 'form', multiImage: true }));
      });

      it('joins a scan handed over with no warnings to the one kept, without a throw', async () => {
        await readCsv();
        const bare = (id: string): ImportResult => {
          const result = scan([receiptRow(id, id)]);
          delete (result as Partial<ImportResult>).warnings;
          return result;
        };

        handOver(bare('a1'));
        handOver(bare('b1'));

        expect(keptIds()).toEqual(['a1', 'b1']);
      });

      it('flags and unticks, in what it keeps, a receipt scanned twice over a CSV', async () => {
        await readCsv();
        handOver(scan([receiptRow('a1', 'Sakura Mart')]));
        mockDuplicateService.findWithinBatchDuplicates.and.callFake(rows =>
          rows.some(row => row.id === 'b1') && rows.every(row => row.id !== 'txn1') ? [twin('b1', 'a1')] : []
        );

        handOver(scan([receiptRow('b1', 'Sakura Mart')]));

        const kept = keptForReload();
        expect(kept?.transactions.map(t => [t.id, t.isDuplicate, t.selected])).toEqual([
          ['a1', false, true],
          ['b1', true, false],
        ]);
        expect(kept?.duplicates).toContain(jasmine.objectContaining({ transactionId: 'b1', matchType: 'within_batch' }));
      });

      it('starts over once the wizard reads files of its own again: the next scan goes in alone', async () => {
        await readCsv();
        handOver(scan([receiptRow('a1', 'Sakura Mart')]));
        wizard.selectedFiles.set([new File(['a,b'], 'more.csv', { type: 'text/csv' })]);
        await wizard.processFiles();

        handOver(scan([receiptRow('b1', 'Third Stop')]));

        expect(keptIds()).toEqual(['b1']);
        expect(history.state).toEqual(jasmine.objectContaining({ door: 'camera', multiImage: false }));
      });

      it('puts both scans back after an Import that never started', async () => {
        await readCsv();
        handOver(scan([receiptRow('a1', 'Sakura Mart')]), { door: 'form' });
        handOver(scan([receiptRow('b1', 'Third Stop')]));
        mockImportService.confirmImport.and.rejectWith(new Error(IMPORT_NOT_STARTED));

        await wizard.confirmImport();

        expect(keptIds()).toEqual(['a1', 'b1']);
        expect(history.state).toEqual(jasmine.objectContaining({ door: 'form', multiImage: true }));
      });
    });

    it('puts a first hand-off back on the second Import that never starts, when the browser refused the first putting back', async () => {
      await open(stateOf(scan([receiptRow('h1', 'Harbour Supplies')])));
      const writes = history.replaceState as jasmine.Spy;
      const writeEntry = (state: unknown): void => {
        heldEntry = structuredClone(state);
      };
      mockImportService.confirmImport.and.callFake(() => {
        writes.and.throwError(new DOMException('too many calls', 'SecurityError'));
        return Promise.reject(new Error(IMPORT_NOT_STARTED));
      });
      await wizard.confirmImport();
      writes.and.callFake(writeEntry);
      expect(keptForReload()).withContext('the first putting back was refused').toBeUndefined();

      mockImportService.confirmImport.and.rejectWith(new Error(IMPORT_NOT_STARTED));
      await wizard.confirmImport();

      expect(keptForReload()?.transactions.map(t => t.id)).toEqual(['h1']);
    });

    it("shows the warnings of both results, and counts both results' photos", async () => {
      await open(stateOf(scan([receiptRow('h1', 'Harbour Supplies')], {
        warnings: [{ type: 'pages_truncated', read: 3, total: 9 }],
      })));
      expect(wizard.answerIncomplete()).toBeFalse();
      expect(wizard.hasMultiImageData()).toBeFalse();

      handOver(scan([receiptRow('a1', 'Sakura Mart')], {
        warnings: [{ type: 'parse_error', message: 'cut' }],
        sourceFiles: [photo('a.png'), photo('b.png')],
        multiImageMetadata: { totalImages: 2 },
      }));

      expect(wizard.answerIncomplete()).toBeTrue();
      expect(wizard.pagesTruncated()).toEqual(jasmine.objectContaining({ read: 3, total: 9 }));
      expect(wizard.multiImageMetadata()).toEqual({ totalImages: 3 });
      expect(wizard.hasMultiImageData()).toBeTrue();
      expect(wizard.isMultiImage).toBeTrue();
    });

    describe('once the wizard reads files of its own after a hand-off', () => {
      const csv = () => new File(['a,b'], 'rows.csv', { type: 'text/csv' });
      const csvResult = (): ImportResult => ({ ...mockImportResult, transactions: [{ ...mockTransactions[0] }] });
      const handed = (rest: Partial<ImportResult> = {}) => scan([receiptRow('h1', 'Harbour Supplies')], rest);

      it("confirms them under their own name, size, photos, diagnostics and door, not the hand-off's", async () => {
        await open(stateOf(
          handed({ fileName: 'handed.png', fileSize: 999, diagnostics: { engine: 'native', provider: null, durationMs: 120 } }),
          { door: 'form' }
        ));
        const own = new File(['abc'], 'own.png', { type: 'image/png' });
        const ownDiagnostics = { engine: 'cloud' as const, provider: 'openai' as const, durationMs: 700 };
        mockImportService.importFromMultipleImages.and.resolveTo({
          ...mockImportResult, source: 'image', fileType: 'receipt_image',
          transactions: [receiptRow('o1', 'Own row')],
          diagnostics: ownDiagnostics,
        });

        wizard.onFilesSelected([own]);
        await wizard.processFiles();
        mockImportService.confirmImport.and.resolveTo(completed({ successCount: 1, transactionCount: 1 }));
        await wizard.confirmImport();

        expect(wizard.fromCamera).withContext('no hand-off is held any more').toBeFalse();
        const args = mockImportService.confirmImport.calls.mostRecent().args;
        expect(args[0].map(t => t.id)).toEqual(['o1']);
        expect(args[1]).withContext('name').toBe('own.png');
        expect(args[2]).withContext('size').toBe(own.size);
        expect(args[5]?.map(f => f.name)).withContext('source photos').toEqual(['own.png']);
        expect(args[6]).withContext('door and diagnostics').toEqual({ door: 'wizard', ...ownDiagnostics });
      });

      it("takes the handed-over review out of the history entry as the run starts, and leaves the entry's other keys", async () => {
        await open(stateOf(handed(), { door: 'form' }));
        expect(keptForReload()).withContext('precondition: the entry holds the review').toBeDefined();
        const reading = deferred<ImportResult>();
        mockImportService.importFromFile.and.returnValue(reading.promise);

        wizard.onFilesSelected([csv()]);
        const run = wizard.processFiles();

        expect(keptForReload()).withContext('while the run reads').toBeUndefined();
        expect(history.state).toEqual(jasmine.objectContaining({ fromCamera: true, door: 'form', multiImage: false }));

        reading.resolve(csvResult());
        await run;

        expect(keptForReload()).withContext('after the run').toBeUndefined();
      });

      it("stops counting the hand-off's photos on the processed-images card", async () => {
        await open(stateOf(
          handed({ sourceFiles: [photo('a.png'), photo('b.png'), photo('c.png')], multiImageMetadata: { totalImages: 3 } }),
          { multiImage: true }
        ));
        expect(wizard.hasMultiImageData()).withContext('precondition: the hand-off shows the card').toBeTrue();
        expect(wizard.sourceImagesCount()).withContext("precondition: the hand-off's count").toBe(3);
        mockImportService.importFromFile.and.resolveTo(csvResult());

        wizard.onFilesSelected([csv()]);
        await wizard.processFiles();

        expect(wizard.hasMultiImageData()).withContext('the card').toBeFalse();
        expect(wizard.sourceImagesCount()).toBe(0);
        expect(wizard.multiImageMetadata()).toBeNull();
        expect(wizard.isMultiImage).toBeFalse();
      });

      it('puts no handed-over review back in the history entry when the run fails', async () => {
        await open(stateOf(handed()));
        mockImportService.importFromFile.and.rejectWith(new Error('the reader failed'));

        wizard.onFilesSelected([csv()]);
        await wizard.processFiles();

        expect(wizard.processingError()).withContext('precondition: the run failed').not.toBeNull();
        expect(ids()).toEqual([]);
        expect(keptForReload()).toBeUndefined();
        expect(wizard.fromCamera).toBeFalse();
      });

      it('joins a hand-off that arrives during the run once it ends, and writes that one alone to the history entry', async () => {
        await open(stateOf(handed()));
        const reading = deferred<ImportResult>();
        mockImportService.importFromFile.and.returnValue(reading.promise);
        wizard.onFilesSelected([csv()]);
        const run = wizard.processFiles();
        const arrived = scan([receiptRow('a1', 'Sakura Mart')], { fileSize: 40 });

        handOver(arrived, { door: 'form' });

        expect(ids()).withContext('while the run reads').toEqual([]);
        expect(joinedNotices().length).withContext('while the run reads').toBe(0);

        reading.resolve(csvResult());
        await run;
        wizardFixture.detectChanges();

        expect(ids()).withContext('the run rows, then the arrived ones').toEqual(['txn1', 'a1']);
        expect(joinedNotices().length).toBe(1);
        expect(wizard.fromCamera).toBeTrue();
        const kept = keptForReload();
        expect(kept?.transactions.map(t => t.id)).withContext('the arrived result alone').toEqual(['a1']);
        expect(kept?.fileName).toBe('scan.png');
        expect(kept?.fileSize).toBe(40);
        expect(history.state).toEqual(jasmine.objectContaining({ fromCamera: true, door: 'form', multiImage: false }));
      });

      it('leaves nothing of the review the run took out of the entry to answer for: after a run that failed, a first hand-off and a scan that joins it are both kept for a reload', async () => {
        await open(stateOf(handed()));
        mockImportService.importFromFile.and.rejectWith(new Error('the reader failed'));
        wizard.onFilesSelected([csv()]);
        await wizard.processFiles();
        expect(ids()).withContext('precondition: the failed run left no rows').toEqual([]);

        handOver(scan([receiptRow('a1', 'Sakura Mart')]));
        handOver(scan([receiptRow('b1', 'Third Stop')]));

        expect(ids()).toEqual(['a1', 'b1']);
        expect(joinedNotices().length).toBe(1);
        expect(keptForReload()?.transactions.map(t => t.id)).withContext('both scans').toEqual(['a1', 'b1']);
      });

      it('leaves nothing of a partial import of the hand-off to answer for: after a run that failed, a first hand-off and a scan that joins it are both kept for a reload', async () => {
        await open(stateOf(scan([receiptRow('import_1', 'Harbour Supplies'), receiptRow('import_2', 'Harbour Extras')])));
        mockImportService.confirmImport.and.resolveTo(completed({
          successCount: 1, errorCount: 1, status: 'partial',
          errors: [{ message: 'refused', transactionId: 'import_2' }],
        }));
        await wizard.confirmImport();
        wizardFixture.detectChanges();
        expect(ids()).withContext('precondition: the failed row is re-offered').toEqual(['import_2']);
        mockImportService.importFromFile.and.rejectWith(new Error('the reader failed'));
        wizard.onFilesSelected([csv()]);
        await wizard.processFiles();
        expect(ids()).withContext('precondition: the failed run left no rows').toEqual([]);

        handOver(scan([receiptRow('a1', 'Sakura Mart')]));
        handOver(scan([receiptRow('b1', 'Third Stop')]));

        expect(ids()).toEqual(['a1', 'b1']);
        expect(keptForReload()?.transactions.map(t => t.id)).withContext('both scans').toEqual(['a1', 'b1']);
      });
    });

    describe("the shell's scroller, when a hand-off opens the review step", () => {
      let scroller: HTMLElement;

      beforeEach(() => {
        scroller = document.createElement('div');
        scroller.className = 'main-container';
        scroller.style.cssText = 'height: 100px; overflow: auto;';
        const tall = document.createElement('div');
        tall.style.height = '1000px';
        scroller.appendChild(tall);
        document.body.prepend(scroller);
        scroller.scrollTop = 300;
        expect(document.querySelector('.main-container')).withContext('the scroller the wizard finds').toBe(scroller);
        expect(scroller.scrollTop).withContext('scrolled before the hand-off').toBe(300);
      });

      afterEach(() => {
        scroller.remove();
      });

      it('starts at its top for a first hand-off', async () => {
        await open(stateOf(scan([receiptRow('h1', 'Harbour Supplies')])));

        expect(stepper.selectedIndex).toBe(2);
        expect(scroller.scrollTop).toBe(0);
      });

      it('starts at its top for a joined hand-off, once the step has moved', async () => {
        await open(stateOf(scan([receiptRow('h1', 'Harbour Supplies')])));
        scroller.scrollTop = 300;
        stepper.selectedIndex = 3;

        navigationId += 1;
        lastNavigation.set({ id: navigationId, trigger: 'imperative', extras: { state: stateOf(scan([receiptRow('a1', 'Sakura Mart')])) } });
        events$.next(new NavigationEnd(navigationId, '/import/file', '/import/file'));

        expect(scroller.scrollTop).withContext('with the step, not before it').toBe(300);

        wizardFixture.detectChanges();

        expect(stepper.selectedIndex).toBe(2);
        expect(scroller.scrollTop).toBe(0);
      });

      it('starts at its top for a hand-off to a wizard that held no rows', async () => {
        await open({}, 0);
        scroller.scrollTop = 300;

        handOver(scan([receiptRow('a1', 'Sakura Mart')]));

        expect(stepper.selectedIndex).toBe(2);
        expect(scroller.scrollTop).toBe(0);
      });

      it('stays where it is when a navigation that carries no review ends', async () => {
        await open(stateOf(scan([receiptRow('h1', 'Harbour Supplies')])));
        scroller.scrollTop = 300;

        navigationId += 1;
        lastNavigation.set({ id: navigationId, trigger: 'imperative', extras: {} });
        events$.next(new NavigationEnd(navigationId, '/import/file', '/import/file'));
        wizardFixture.detectChanges();

        expect(scroller.scrollTop).toBe(300);
      });

      it('stays where it is when a partial import puts the failed rows back on the review step', async () => {
        await open(stateOf(scan([receiptRow('h1', 'Harbour Supplies'), receiptRow('h2', 'Harbour Extras')])));
        scroller.scrollTop = 300;
        stepper.selectedIndex = 3;
        mockImportService.confirmImport.and.resolveTo(completed({
          successCount: 1, errorCount: 1, status: 'partial',
          errors: [{ message: 'refused', transactionId: 'h2' }],
        }));

        await wizard.confirmImport();
        wizardFixture.detectChanges();

        expect(stepper.selectedIndex).toBe(2);
        expect(scroller.scrollTop).toBe(300);
      });
    });

    it('holds a result handed over before the first review reached the step, and joins it once it has', async () => {
      history.replaceState(stateOf(scan([receiptRow('h1', 'Harbour Supplies')])), '');
      wizardFixture = TestBed.createComponent(ImportWizardComponent);
      wizard = wizardFixture.componentInstance;
      wizardFixture.detectChanges();
      stepper = { selectedIndex: 0 };
      wizard.stepper = stepper as unknown as MatStepper;

      handOver(scan([receiptRow('a1', 'Sakura Mart')]));
      expect(ids()).toEqual([]);

      await settle();

      expect(ids()).toEqual(['h1', 'a1']);
      expect(joinedNotices().length).toBe(1);
    });
  });

  describe('the return to review after a partial import', () => {
    function stubStepper(at: number): { selectedIndex: number } {
      const stepper = { selectedIndex: at };
      component.stepper = stepper as unknown as MatStepper;
      return stepper;
    }

    it('unlocks the steps before it moves back onto Review', () => {
      const stepper = stubStepper(3);
      component.isImporting.set(true);

      component['returnToReview']();

      expect(component.isImporting()).toBeFalse();
      expect(stepper.selectedIndex)
        .withContext('still on Confirm in the same task, read with no await between, which would let the render hook run first')
        .toBe(3);

      fixture.detectChanges();

      expect(stepper.selectedIndex).toBe(2);
    });

    it('leaves the stepper alone once the wizard is destroyed', () => {
      const stepper = stubStepper(3);
      component.isImporting.set(true);
      fixture.destroy();

      expect(() => component['returnToReview']()).not.toThrow();
      expect(stepper.selectedIndex).toBe(3);
    });
  });

  describe('goBack', () => {
    it('should navigate to transactions', () => {
      component.goBack();

      expect(mockRouter.navigate).toHaveBeenCalledWith(['/transactions']);
    });
  });

  describe('duplicatesSkipped', () => {
    it('should count unselected duplicates', () => {
      const transactions: CategorizedImportTransaction[] = [
        { ...mockTransactions[0], isDuplicate: true, selected: false },
        { ...mockTransactions[1], isDuplicate: true, selected: true },
        { ...mockTransactions[0], id: 'txn3', isDuplicate: false, selected: true }
      ];
      component.extractedTransactions.set(transactions);

      expect(component.duplicatesSkipped()).toBe(1);
    });
  });

  describe('mergedItemsCount', () => {
    it('counts one merged item after a merged row is split in two', () => {
      const merged: CategorizedImportTransaction = {
        ...mockTransactions[0],
        imageMetadata: {
          imageIndex: 0, imageId: 'image_0', confidenceScore: 0.9,
          receiptId: 1, wasMerged: true, mergedFromImages: [0, 1],
        },
      };
      const [kept, part] = splitImportRow(merged, 2, 'split_1')!;

      component.extractedTransactions.set([kept, part]);

      expect(component.mergedItemsCount()).toBe(1);
    });
  });

  describe('in-batch duplicates', () => {
    it('flags and deselects a row that repeats another in the same import', async () => {
      mockDuplicateService.findWithinBatchDuplicates.and.returnValue([
        { transactionId: 'txn2', isDuplicate: true, matchType: 'within_batch',
          existingTransactionId: 'txn1', confidence: 0.9 },
      ]);

      component.selectedFiles.set([new File([''], 'a.csv', { type: 'text/csv' })]);
      await component.processFiles();

      const repeated = component.extractedTransactions().find(t => t.id === 'txn2');
      expect(repeated?.isDuplicate).toBeTrue();
      expect(repeated?.selected).toBeFalse();
      expect(component.selectedTransactionIds().has('txn2')).toBeFalse();
    });

    it('leaves the first occurrence selected', async () => {
      mockDuplicateService.findWithinBatchDuplicates.and.returnValue([
        { transactionId: 'txn2', isDuplicate: true, matchType: 'within_batch',
          existingTransactionId: 'txn1', confidence: 0.9 },
      ]);

      component.selectedFiles.set([new File([''], 'a.csv', { type: 'text/csv' })]);
      await component.processFiles();

      const first = component.extractedTransactions().find(t => t.id === 'txn1');
      expect(first?.isDuplicate).toBeFalse();
      expect(component.selectedTransactionIds().has('txn1')).toBeTrue();
    });

    it('surfaces the repeat in the duplicate panel so it can be recovered', async () => {
      mockDuplicateService.findWithinBatchDuplicates.and.returnValue([
        { transactionId: 'txn2', isDuplicate: true, matchType: 'within_batch',
          existingTransactionId: 'txn1', confidence: 0.9 },
      ]);

      component.selectedFiles.set([new File([''], 'a.csv', { type: 'text/csv' })]);
      await component.processFiles();

      expect(component.duplicateInfos().some(i => i.check.matchType === 'within_batch')).toBeTrue();

      component.includeAllDuplicates();
      expect(component.extractedTransactions().find(t => t.id === 'txn2')?.selected).toBeTrue();
    });

    it('runs the pass over every file\'s rows at once', async () => {
      component.selectedFiles.set([
        new File([''], 'a.csv', { type: 'text/csv' }),
        new File([''], 'b.csv', { type: 'text/csv' }),
      ]);
      await component.processFiles();

      expect(mockDuplicateService.findWithinBatchDuplicates)
        .withContext('one pass over both files\' rows, since a per-file pass never sees a duplicate that spans them')
        .toHaveBeenCalledTimes(1);
      const rows = mockDuplicateService.findWithinBatchDuplicates.calls.mostRecent().args[0];
      expect(rows.length).toBe(4);
    });
  });

  describe('re-checking a corrected row', () => {
    const yesterday = () => {
      const day = new Date();
      day.setDate(day.getDate() - 1);
      return day;
    };
    const fresh = (): CategorizedImportTransaction[] => mockTransactions.map(t => ({ ...t }));
    const stored = (transactionId: string, isDuplicate: boolean): DuplicateCheck =>
      isDuplicate
        ? { transactionId, isDuplicate: true, matchType: 'exact', existingTransactionId: 'stored-1', confidence: 1 }
        : { transactionId, isDuplicate: false, matchType: 'none', confidence: 0 };
    const twin = (transactionId: string, of: string): DuplicateCheck =>
      ({ transactionId, isDuplicate: true, matchType: 'within_batch', existingTransactionId: of, confidence: 0.9 });
    const populate = (rows: CategorizedImportTransaction[], checks: DuplicateCheck[] = []) => {
      component.extractedTransactions.set(rows);
      component.duplicateChecks.set(checks);
      component.selectedTransactionIds.set(new Set(rows.filter(t => t.selected).map(t => t.id)));
    };
    const edit = (id: string, changes: Partial<CategorizedImportTransaction>): CategorizedImportTransaction[] => {
      const next = component.extractedTransactions().map(t => (t.id === id ? { ...t, ...changes } : t));
      component.onTransactionsUpdated(next);
      return next;
    };
    const row = (id: string) => component.extractedTransactions().find(t => t.id === id)!;
    const checkedIds = (call: number) =>
      mockDuplicateService.checkDuplicates.calls.argsFor(call)[0].map(t => t.id);
    /**
     * A promise the case settles by hand, so the in-flight re-checks can be
     * answered out of order: the only way a per-row stamp is told from a single
     * token for the call.
     */
    function deferred<T>() {
      let resolve!: (value: T) => void;
      let reject!: (reason?: unknown) => void;
      const promise = new Promise<T>((res, rej) => {
        resolve = res;
        reject = rej;
      });
      return { promise, resolve, reject };
    }

    it('does not check a first population', fakeAsync(() => {
      component.onTransactionsUpdated(fresh());
      flushMicrotasks();

      expect(mockDuplicateService.checkDuplicates).not.toHaveBeenCalled();
      expect(mockDuplicateService.findWithinBatchDuplicates).not.toHaveBeenCalled();
    }));

    it('checks a filled row that appears beside the rows already here', fakeAsync(() => {
      populate(fresh());
      const part: CategorizedImportTransaction = {
        id: 'txn3', description: 'Part', amount: 3, currency: 'USD', date: new Date(),
        type: 'expense', suggestedCategoryId: 'food', categoryConfidence: 0,
        isDuplicate: false, selected: true,
      };

      component.onTransactionsUpdated([...component.extractedTransactions(), part]);
      flushMicrotasks();

      expect(mockDuplicateService.checkDuplicates).toHaveBeenCalledTimes(1);
      expect(checkedIds(0)).toEqual(['txn3']);
    }));

    it('does not check a blank row that appears', fakeAsync(() => {
      populate(fresh());
      const blank = blankImportRow('txn3', row('txn2'), 'USD');

      component.onTransactionsUpdated([...component.extractedTransactions(), blank]);
      flushMicrotasks();

      expect(mockDuplicateService.checkDuplicates).not.toHaveBeenCalled();
    }));

    it('reads an Invalid Date as unchanged, so a currency edit elsewhere checks nothing', fakeAsync(() => {
      const rows = fresh();
      rows[0] = { ...rows[0], date: new Date('not a date') };
      populate(rows);

      edit('txn2', { currency: 'JPY' });
      flushMicrotasks();

      expect(mockDuplicateService.checkDuplicates).not.toHaveBeenCalled();
    }));

    it('checks exactly the changed row when its date changes', fakeAsync(() => {
      populate(fresh());
      const day = yesterday();

      edit('txn1', { date: day });
      flushMicrotasks();

      expect(mockDuplicateService.checkDuplicates).toHaveBeenCalledTimes(1);
      expect(checkedIds(0)).toEqual(['txn1']);
      expect(mockDuplicateService.checkDuplicates.calls.argsFor(0)[0][0].date)
        .withContext('the row as it is now, not as it was')
        .toBe(day);
    }));

    it('checks the row when its amount, type or description changes', fakeAsync(() => {
      populate(fresh());
      const edits: Partial<CategorizedImportTransaction>[] = [
        { amount: 6 }, { type: 'income' }, { description: 'Tea' },
      ];

      for (const changes of edits) {
        mockDuplicateService.checkDuplicates.calls.reset();
        edit('txn1', changes);
        flushMicrotasks();
        expect(mockDuplicateService.checkDuplicates).withContext(JSON.stringify(changes)).toHaveBeenCalledTimes(1);
        expect(checkedIds(0)).withContext(JSON.stringify(changes)).toEqual(['txn1']);
      }
    }));

    it('checks nothing for a currency, notes, category, date answer or selection change', fakeAsync(() => {
      populate(fresh());
      const edits: Partial<CategorizedImportTransaction>[] = [
        { currency: 'JPY' }, { notes: 'lunch' }, { suggestedCategoryId: 'salary' },
        { dateReviewed: true }, { selected: false },
      ];

      for (const changes of edits) {
        edit('txn1', changes);
        flushMicrotasks();
        expect(mockDuplicateService.checkDuplicates).withContext(JSON.stringify(changes)).not.toHaveBeenCalled();
      }
    }));

    it('flags and deselects a row whose fresh verdict is duplicate, and shows it in the panel', fakeAsync(() => {
      populate(fresh());
      mockDuplicateService.checkDuplicates.and.resolveTo([stored('txn1', true)]);

      const emitted = edit('txn1', { date: yesterday() });
      flushMicrotasks();

      expect(row('txn1').isDuplicate).toBeTrue();
      expect(row('txn1').duplicateOf).toBe('stored-1');
      expect(row('txn1').selected).toBeFalse();
      expect(component.selectedTransactionIds().has('txn1')).toBeFalse();
      expect(component.selectedTransactionIds().has('txn2')).toBeTrue();
      expect(row('txn2')).withContext('the other row is not touched').toBe(emitted[1]);
      expect(component.duplicateInfos().map(i => [i.transaction.id, i.check.matchType])).toEqual([['txn1', 'exact']]);
      expect(component.duplicatesSkipped()).toBe(1);
    }));

    it('clears the flag and re-selects a row whose fresh verdict is none', fakeAsync(() => {
      const rows = fresh();
      rows[0] = { ...rows[0], isDuplicate: true, duplicateOf: 'stored-1', selected: false };
      populate(rows, [stored('txn1', true)]);
      mockDuplicateService.checkDuplicates.and.resolveTo([stored('txn1', false)]);

      edit('txn1', { date: yesterday() });
      flushMicrotasks();

      expect(row('txn1').isDuplicate).toBeFalse();
      expect(row('txn1').duplicateOf).toBeUndefined();
      expect(row('txn1').selected).toBeTrue();
      expect(component.selectedTransactionIds().has('txn1')).toBeTrue();
      expect(component.duplicateInfos()).toEqual([]);
      expect(component.duplicateChecks().find(c => c.transactionId === 'txn1')?.isDuplicate).toBeFalse();
    }));

    it('leaves a manual deselection alone when the verdict is unchanged', fakeAsync(() => {
      const rows = fresh();
      rows[0] = { ...rows[0], selected: false };
      populate(rows);
      mockDuplicateService.checkDuplicates.and.resolveTo([stored('txn1', false)]);

      const emitted = edit('txn1', { amount: 6 });
      flushMicrotasks();

      expect(row('txn1')).withContext('the row itself, not a rewrite of it').toBe(emitted[0]);
      expect(row('txn1').selected).toBeFalse();
      expect(component.selectedTransactionIds().has('txn1')).toBeFalse();
    }));

    it('leaves an included duplicate alone when the verdict is unchanged', fakeAsync(() => {
      const rows = fresh();
      rows[0] = { ...rows[0], isDuplicate: true, duplicateOf: 'stored-1', selected: true };
      populate(rows, [stored('txn1', true)]);
      mockDuplicateService.checkDuplicates.and.resolveTo([stored('txn1', true)]);

      const emitted = edit('txn1', { description: 'Coffee beans' });
      flushMicrotasks();

      expect(row('txn1')).toBe(emitted[0]);
      expect(row('txn1').selected).toBeTrue();
      expect(component.selectedTransactionIds().has('txn1')).toBeTrue();
    }));

    it('shows the second verdict when two edits of the same row resolve out of order', fakeAsync(() => {
      populate(fresh());
      const first = deferred<DuplicateCheck[]>();
      const second = deferred<DuplicateCheck[]>();
      mockDuplicateService.checkDuplicates.and.returnValues(first.promise, second.promise);

      edit('txn1', { date: yesterday() });
      edit('txn1', { amount: 7 });
      second.resolve([stored('txn1', false)]);
      flushMicrotasks();
      expect(row('txn1').isDuplicate).toBeFalse();

      first.resolve([stored('txn1', true)]);
      flushMicrotasks();

      expect(row('txn1').isDuplicate).toBeFalse();
      expect(row('txn1').selected).toBeTrue();
      expect(component.selectedTransactionIds().has('txn1')).toBeTrue();
    }));

    it('keeps both verdicts when edits of different rows resolve out of order', fakeAsync(() => {
      populate(fresh());
      const first = deferred<DuplicateCheck[]>();
      const second = deferred<DuplicateCheck[]>();
      mockDuplicateService.checkDuplicates.and.returnValues(first.promise, second.promise);

      edit('txn1', { date: yesterday() });
      edit('txn2', { date: yesterday() });
      second.resolve([stored('txn2', true)]);
      flushMicrotasks();
      expect(row('txn2').isDuplicate).toBeTrue();

      first.resolve([stored('txn1', true)]);
      flushMicrotasks();

      expect(row('txn1').isDuplicate).withContext('the earlier answer still applies to its own row').toBeTrue();
      expect(row('txn1').selected).toBeFalse();
      expect(row('txn2').isDuplicate).withContext('the later answer survives the earlier one').toBeTrue();
      expect(component.selectedTransactionIds()).toEqual(new Set());
    }));

    it('counts a re-check as in flight until its answer lands, however it lands', fakeAsync(() => {
      populate(fresh());
      const first = deferred<DuplicateCheck[]>();
      mockDuplicateService.checkDuplicates.and.returnValue(first.promise);
      expect(component.rechecksInFlight()).toBe(0);

      edit('txn1', { date: yesterday() });
      expect(component.rechecksInFlight()).toBe(1);
      flushMicrotasks();
      expect(component.rechecksInFlight()).withContext('still waiting on the read').toBe(1);

      first.resolve([stored('txn1', false)]);
      flushMicrotasks();
      expect(component.rechecksInFlight()).toBe(0);

      const second = deferred<DuplicateCheck[]>();
      mockDuplicateService.checkDuplicates.and.returnValue(second.promise);
      edit('txn1', { amount: 6 });
      expect(component.rechecksInFlight()).toBe(1);

      second.reject(new Error('offline'));
      flushMicrotasks();
      expect(component.rechecksInFlight()).withContext('a failed read is not in flight either').toBe(0);
    }));

    it('never counts below zero when a stale answer is discarded', fakeAsync(() => {
      populate(fresh());
      const first = deferred<DuplicateCheck[]>();
      const second = deferred<DuplicateCheck[]>();
      mockDuplicateService.checkDuplicates.and.returnValues(first.promise, second.promise);

      edit('txn1', { date: yesterday() });
      edit('txn1', { amount: 7 });
      expect(component.rechecksInFlight()).toBe(2);

      second.resolve([stored('txn1', false)]);
      flushMicrotasks();
      expect(component.rechecksInFlight()).toBe(1);

      first.resolve([stored('txn1', true)]);
      flushMicrotasks();
      expect(component.rechecksInFlight()).toBe(0);
    }));

    it('keeps the standing verdict, and says so, when the check rejects or answers with no array', fakeAsync(() => {
      const rows = fresh();
      rows[0] = { ...rows[0], isDuplicate: true, duplicateOf: 'stored-1', selected: false };
      const checks = [stored('txn1', true)];
      populate(rows, checks);

      mockDuplicateService.checkDuplicates.and.rejectWith(new Error('offline'));
      edit('txn1', { date: yesterday() });
      flushMicrotasks();

      expect(row('txn1').isDuplicate).toBeTrue();
      expect(row('txn1').selected).toBeFalse();
      expect(component.duplicateChecks()).toBe(checks);
      expect(notifications.info).toHaveBeenCalledTimes(1);
      expect(notifications.info).toHaveBeenCalledWith('import.recheckFailed');

      mockDuplicateService.checkDuplicates.and.resolveTo(undefined as unknown as DuplicateCheck[]);
      edit('txn1', { amount: 6 });
      flushMicrotasks();

      expect(row('txn1').isDuplicate).toBeTrue();
      expect(row('txn1').selected).toBeFalse();
      expect(component.duplicateChecks()).toBe(checks);
      expect(mockDuplicateService.findWithinBatchDuplicates).not.toHaveBeenCalled();
      expect(notifications.info).toHaveBeenCalledTimes(2);
      expect(notifications.info.calls.mostRecent().args).toEqual(['import.recheckFailed']);
      expect(notifications.error).not.toHaveBeenCalled();
    }));

    it('says nothing for a failed answer a later edit of the same row superseded', fakeAsync(() => {
      populate(fresh());
      const first = deferred<DuplicateCheck[]>();
      const second = deferred<DuplicateCheck[]>();
      mockDuplicateService.checkDuplicates.and.returnValues(first.promise, second.promise);

      edit('txn1', { date: yesterday() });
      edit('txn1', { amount: 7 });
      second.resolve([stored('txn1', true)]);
      flushMicrotasks();
      first.reject(new Error('offline'));
      flushMicrotasks();

      expect(notifications.info).not.toHaveBeenCalled();
      expect(row('txn1').isDuplicate).withContext('the answer that stands is the later call\'s').toBeTrue();
    }));

    it('flags a within-batch twin a date edit creates, and leaves the earlier row alone', fakeAsync(() => {
      populate(fresh());
      mockDuplicateService.checkDuplicates.and.resolveTo([stored('txn2', false)]);
      mockDuplicateService.findWithinBatchDuplicates.and.returnValue([twin('txn2', 'txn1')]);

      const emitted = edit('txn2', { date: yesterday() });
      flushMicrotasks();

      expect(row('txn2').isDuplicate).toBeTrue();
      expect(row('txn2').duplicateOf)
        .withContext('a batch row id is not a document; processFiles leaves it unset too')
        .toBeUndefined();
      expect(row('txn2').selected).toBeFalse();
      expect(row('txn1')).toBe(emitted[0]);
      expect(component.selectedTransactionIds()).toEqual(new Set(['txn1']));
      const args = mockDuplicateService.findWithinBatchDuplicates.calls.mostRecent().args;
      expect(args[0]).withContext('the rows as emitted, which the handler stores as they are').toBe(emitted);
      expect(args[0].map(t => t.id)).toEqual(['txn1', 'txn2']);
      expect(component.duplicateInfos().map(i => i.check.matchType)).toEqual(['within_batch']);
    }));

    it('drops a within-batch verdict that dissolves when the other row is edited', fakeAsync(() => {
      const rows = fresh();
      rows[1] = { ...rows[1], isDuplicate: true, selected: false };
      populate(rows, [stored('txn1', false), stored('txn2', false), twin('txn2', 'txn1')]);
      mockDuplicateService.checkDuplicates.and.resolveTo([stored('txn1', false)]);
      mockDuplicateService.findWithinBatchDuplicates.and.returnValue([]);

      edit('txn1', { date: yesterday() });
      flushMicrotasks();

      expect(row('txn2').isDuplicate).toBeFalse();
      expect(row('txn2').duplicateOf).toBeUndefined();
      expect(row('txn2').selected).toBeTrue();
      expect(component.selectedTransactionIds().has('txn2')).toBeTrue();
      expect(component.duplicateChecks().some(c => c.matchType === 'within_batch')).toBeFalse();
      const args = mockDuplicateService.findWithinBatchDuplicates.calls.mostRecent().args;
      expect(args[1]?.some(c => c.matchType === 'within_batch'))
        .withContext('the pass is handed the stored verdicts only')
        .toBeFalse();
      expect(component.duplicateInfos()).toEqual([]);
    }));

    it('keeps an overruled within-batch row clear when a different row is edited', fakeAsync(() => {
      const rows = fresh();
      rows[1] = { ...rows[1], isDuplicate: true, selected: false };
      populate(rows, [twin('txn2', 'txn1')]);
      mockDuplicateService.findWithinBatchDuplicates.and.returnValue([twin('txn2', 'txn1')]);
      expect(component.duplicateInfos().length).toBe(1);
      expect(component.duplicatesSkipped()).toBe(1);

      edit('txn2', { isDuplicate: false, duplicateOf: undefined, selected: true });
      flushMicrotasks();

      expect(mockDuplicateService.checkDuplicates).withContext('an overrule is not an edit').not.toHaveBeenCalled();
      expect(component.duplicateInfos()).toEqual([]);
      expect(component.duplicatesSkipped()).toBe(0);
      expect(component.duplicateChecks().find(c => c.transactionId === 'txn2'))
        .toEqual({ transactionId: 'txn2', isDuplicate: false, matchType: 'none', confidence: 0 });

      mockDuplicateService.checkDuplicates.and.resolveTo([stored('txn1', false)]);
      edit('txn1', { description: 'Espresso' });
      flushMicrotasks();

      expect(mockDuplicateService.checkDuplicates).toHaveBeenCalledTimes(1);
      expect(checkedIds(0)).toEqual(['txn1']);
      expect(row('txn2').isDuplicate).toBeFalse();
      expect(row('txn2').selected).toBeTrue();
      expect(component.duplicateChecks().some(c => c.matchType === 'within_batch')).toBeFalse();
      expect(component.duplicateInfos()).toEqual([]);
    }));

    it('re-checks an overruled row when it is edited itself', fakeAsync(() => {
      const rows = fresh();
      rows[1] = { ...rows[1], isDuplicate: true, selected: false };
      populate(rows, [twin('txn2', 'txn1')]);
      mockDuplicateService.findWithinBatchDuplicates.and.returnValue([twin('txn2', 'txn1')]);
      edit('txn2', { isDuplicate: false, duplicateOf: undefined, selected: true });
      flushMicrotasks();

      mockDuplicateService.checkDuplicates.and.resolveTo([stored('txn2', false)]);
      edit('txn2', { amount: 3001 });
      flushMicrotasks();

      expect(mockDuplicateService.checkDuplicates).toHaveBeenCalledTimes(1);
      expect(checkedIds(0)).toEqual(['txn2']);
      expect(row('txn2').isDuplicate).toBeTrue();
      expect(row('txn2').selected).toBeFalse();
      expect(component.duplicateInfos().map(i => i.transaction.id)).toEqual(['txn2']);
    }));

    it('takes an overrule off the panel and the skipped count', fakeAsync(() => {
      const rows = fresh();
      rows[0] = { ...rows[0], isDuplicate: true, duplicateOf: 'stored-1', selected: false };
      populate(rows, [stored('txn1', true)]);
      expect(component.duplicateInfos().length).toBe(1);
      expect(component.duplicatesSkipped()).toBe(1);

      edit('txn1', { isDuplicate: false, duplicateOf: undefined, selected: true });
      flushMicrotasks();

      expect(component.duplicateInfos()).toEqual([]);
      expect(component.duplicatesSkipped()).toBe(0);
      expect(mockDuplicateService.checkDuplicates).not.toHaveBeenCalled();
    }));

    it('hands the reconciled rows to confirmImport', fakeAsync(() => {
      populate(fresh());
      mockDuplicateService.checkDuplicates.and.resolveTo([stored('txn1', true)]);
      edit('txn1', { date: yesterday() });
      flushMicrotasks();

      component.confirmImport();
      tick();

      const submitted = mockImportService.confirmImport.calls.mostRecent().args[0];
      expect(submitted.find(t => t.id === 'txn1')?.isDuplicate).toBeTrue();
      expect(submitted.find(t => t.id === 'txn1')?.selected).toBeFalse();
      expect(submitted.find(t => t.id === 'txn2')?.selected).toBeTrue();
    }));

    it('leaves a re-pick\'s checks alone when an earlier re-check answers late', fakeAsync(() => {
      populate(fresh(), [stored('txn1', false), stored('txn2', false)]);
      const late = deferred<DuplicateCheck[]>();
      mockDuplicateService.checkDuplicates.and.returnValue(late.promise);
      edit('txn1', { date: yesterday() });

      mockImportService.importFromFile.and.resolveTo({
        ...mockImportResult, duplicates: [stored('txn1', false), stored('txn2', false)],
      });
      component.selectedFiles.set([new File([''], 'again.csv', { type: 'text/csv' })]);
      component.processFiles();
      tick();
      const checks = component.duplicateChecks();
      const rows = component.extractedTransactions();
      expect(checks.length).withContext('the new batch\'s checks, not piled on the old').toBe(2);

      late.resolve([stored('txn1', true)]);
      flushMicrotasks();

      expect(component.duplicateChecks()).toBe(checks);
      expect(component.extractedTransactions()).toBe(rows);
      expect(row('txn1').isDuplicate).toBeFalse();
      expect(component.selectedTransactionIds().has('txn1')).toBeTrue();
      expect(notifications.info).not.toHaveBeenCalled();
    }));

    it('forgets an overrule with the batch it belonged to', fakeAsync(() => {
      const rows = fresh();
      rows[1] = { ...rows[1], isDuplicate: true, selected: false };
      populate(rows, [twin('txn2', 'txn1')]);
      mockDuplicateService.findWithinBatchDuplicates.and.returnValue([twin('txn2', 'txn1')]);
      edit('txn2', { isDuplicate: false, duplicateOf: undefined, selected: true });
      flushMicrotasks();

      component.selectedFiles.set([new File([''], 'again.csv', { type: 'text/csv' })]);
      component.processFiles();
      tick();
      expect(row('txn2').isDuplicate).withContext('flagged afresh by the batch pass').toBeTrue();

      mockDuplicateService.checkDuplicates.and.resolveTo([stored('txn1', false)]);
      edit('txn1', { description: 'Espresso' });
      flushMicrotasks();

      expect(row('txn2').isDuplicate).toBeTrue();
      expect(row('txn2').selected).toBeFalse();
      expect(component.duplicateChecks().some(c => c.matchType === 'within_batch')).toBeTrue();
    }));

    it('rewrites nothing for an answer every later edit superseded', fakeAsync(() => {
      populate(fresh());
      const first = deferred<DuplicateCheck[]>();
      const second = deferred<DuplicateCheck[]>();
      mockDuplicateService.checkDuplicates.and.returnValues(first.promise, second.promise);

      edit('txn1', { date: yesterday() });
      edit('txn1', { amount: 7 });
      second.resolve([stored('txn1', false)]);
      flushMicrotasks();
      const checks = component.duplicateChecks();
      const rows = component.extractedTransactions();
      expect(mockDuplicateService.findWithinBatchDuplicates).toHaveBeenCalledTimes(1);

      first.resolve([stored('txn1', true)]);
      flushMicrotasks();

      expect(component.duplicateChecks()).toBe(checks);
      expect(component.extractedTransactions()).toBe(rows);
      expect(mockDuplicateService.findWithinBatchDuplicates).toHaveBeenCalledTimes(1);
    }));

    it('forgets the verdict and the overrule of a row that left the batch', fakeAsync(() => {
      const rows = fresh();
      rows[1] = { ...rows[1], isDuplicate: true, duplicateOf: 'stored-1', selected: false };
      populate(rows, [stored('txn2', true)]);

      edit('txn2', { isDuplicate: false, duplicateOf: undefined, selected: true });
      flushMicrotasks();
      expect(component.duplicateChecks().find(c => c.transactionId === 'txn2'))
        .withContext('the overrule\'s own rewrite')
        .toEqual({ transactionId: 'txn2', isDuplicate: false, matchType: 'none', confidence: 0 });

      component.receiptRowIds.set(new Set(['txn1', 'txn2']));
      component.onTransactionsUpdated(component.extractedTransactions().filter(t => t.id !== 'txn2'));
      flushMicrotasks();

      expect(component.duplicateChecks().find(c => c.transactionId === 'txn2'))
        .withContext('no verdict left to keep for a row that left the batch')
        .toBeUndefined();
      expect(component.receiptRowIds())
        .withContext('the departed row\'s id leaves the set too')
        .toEqual(new Set(['txn1']));

      mockDuplicateService.checkDuplicates.and.resolveTo([stored('txn1', false)]);
      edit('txn1', { description: 'Espresso' });
      flushMicrotasks();

      expect(checkedIds(0)).withContext('the gone row is not re-checked').toEqual(['txn1']);
      expect(component.duplicateChecks().find(c => c.transactionId === 'txn2'))
        .withContext('the storedOnly fold does not carry it back in')
        .toBeUndefined();
    }));

    it('leaves the set alone when no receipt row left', fakeAsync(() => {
      const rows = fresh();
      populate(rows);
      component.receiptRowIds.set(new Set(['txn1', 'txn2']));
      const before = component.receiptRowIds();

      component.onTransactionsUpdated(component.extractedTransactions());
      flushMicrotasks();

      expect(component.receiptRowIds()).toBe(before);
    }));

    it('re-checks a within-batch twin when its partner leaves, and drops its stale verdict', fakeAsync(() => {
      const rows = fresh();
      rows[1] = { ...rows[1], isDuplicate: true, selected: false };
      populate(rows, [twin('txn2', 'txn1')]);
      mockDuplicateService.checkDuplicates.and.resolveTo([stored('txn2', false)]);
      mockDuplicateService.findWithinBatchDuplicates.and.returnValue([]);

      component.onTransactionsUpdated(component.extractedTransactions().filter(t => t.id !== 'txn1'));
      flushMicrotasks();

      expect(mockDuplicateService.checkDuplicates).withContext('the survivor is re-checked').toHaveBeenCalledTimes(1);
      expect(checkedIds(0)).toEqual(['txn2']);
      expect(row('txn2').isDuplicate).withContext('nothing left to repeat').toBeFalse();
      expect(row('txn2').selected).toBeTrue();
      expect(component.duplicateChecks().find(c => c.transactionId === 'txn2'))
        .withContext('the stale within_batch verdict does not stand')
        .toEqual({ transactionId: 'txn2', isDuplicate: false, matchType: 'none', confidence: 0 });
    }));

    it('re-checks the row a merge changed and nothing else', fakeAsync(() => {
      populate(fresh());
      mockDuplicateService.checkDuplicates.and.resolveTo([stored('txn2', false)]);

      const merged = { ...row('txn2'), amount: row('txn1').amount + row('txn2').amount };
      component.onTransactionsUpdated([merged]);
      flushMicrotasks();

      expect(mockDuplicateService.checkDuplicates).toHaveBeenCalledTimes(1);
      expect(checkedIds(0)).toEqual(['txn2']);
    }));

    it('drops a re-check reply for a row that left the batch while it was in flight', fakeAsync(() => {
      populate(fresh());
      const pending = deferred<DuplicateCheck[]>();
      mockDuplicateService.checkDuplicates.and.returnValue(pending.promise);
      edit('txn2', { amount: 99 });
      component.onTransactionsUpdated(component.extractedTransactions().filter(t => t.id !== 'txn2'));
      pending.resolve([stored('txn2', true)]);
      flushMicrotasks();

      expect(component.duplicateChecks().find(c => c.transactionId === 'txn2')).toBeUndefined();
      expect(component.rechecksInFlight()).toBe(0);
    }));

    it('announces how many verdicts a re-check flips', fakeAsync(() => {
      populate(fresh());
      mockDuplicateService.checkDuplicates.and.resolveTo([stored('txn1', true)]);
      mockDuplicateService.findWithinBatchDuplicates.and.returnValue([
        { transactionId: 'txn2', isDuplicate: true, matchType: 'within_batch', existingTransactionId: 'txn1', confidence: 0.9 },
      ]);

      edit('txn1', { date: yesterday() });
      flushMicrotasks();

      expect(row('txn1').isDuplicate).toBeTrue();
      expect(row('txn2').isDuplicate).toBeTrue();
      expect(mockAnnouncer.announce).toHaveBeenCalledOnceWith('import.announceVerdictsChanged');
      expect(mockTranslationService.t).toHaveBeenCalledWith('import.announceVerdictsChanged', { count: 2 });
    }));

    it('says nothing when a re-check flips no verdict', fakeAsync(() => {
      populate(fresh());
      mockDuplicateService.checkDuplicates.and.resolveTo([stored('txn1', false)]);

      edit('txn1', { date: yesterday() });
      flushMicrotasks();

      expect(row('txn1').isDuplicate).toBeFalse();
      expect(mockAnnouncer.announce).not.toHaveBeenCalled();
    }));
  });

  describe('View pressed on a notice over a review that holds a share, over a real router', () => {
    let router: Router;
    let harness: RouterTestingHarness;
    let waiting: number;
    /** What the page of transactions opened a form on, and what lets its read of the row answer. */
    let opened: string[];
    let answerRow: () => void;

    /** The page of transactions as far as `?tx=` goes: it takes the parameter off its address, reads the row, and opens it where it still stands. */
    @Component({ selector: 'app-linked-row-stub', template: '', changeDetection: ChangeDetectionStrategy.OnPush })
    class LinkedRowPage implements OnInit {
      private route = inject(ActivatedRoute);
      private pageRouter = inject(Router);
      private destroyRef = inject(DestroyRef);

      async ngOnInit(): Promise<void> {
        const tx = this.route.snapshot.queryParamMap.get('tx');
        if (!tx) return;
        void this.pageRouter.navigate([], {
          relativeTo: this.route,
          queryParams: { tx: null, action: null },
          queryParamsHandling: 'merge',
          replaceUrl: true
        });
        await new Promise<void>(resolve => { answerRow = resolve; });
        if (!this.destroyRef.destroyed) opened.push(tx);
      }
    }

    @Component({ selector: 'app-other-page-stub', template: '', changeDetection: ChangeDetectionStrategy.OnPush })
    class OtherPage {}

    const settle = async (): Promise<void> => {
      for (let i = 0; i < 5; i += 1) {
        harness.detectChanges();
        await new Promise(resolve => setTimeout(resolve));
      }
    };
    const wizardShown = (): ImportWizardComponent | null => {
      const shown: unknown = harness.routeDebugElement?.componentInstance;
      return shown instanceof ImportWizardComponent ? shown : null;
    };

    beforeEach(async () => {
      waiting = 0;
      opened = [];
      answerRow = () => undefined;
      const stash = jasmine.createSpyObj<ShareStashStore>('ShareStashStore', [
        'count', 'consume', 'clearAll', 'holdClaimWindow', 'releaseClaimWindow', 'takeExpired'
      ]);
      stash.count.and.callFake(async () => waiting);
      stash.takeExpired.and.returnValue(0);
      stash.consume.and.callFake(async () => {
        const taken = waiting;
        waiting = 0;
        return Array.from({ length: taken }, (_, index) => ({
          id: `share-${index}`, name: 'shared.png', type: 'image/png', blob: new Blob(['x']), receivedAt: Date.now()
        }));
      });
      TestBed.resetTestingModule();
      await TestBed.configureTestingModule({
        imports: [ImportWizardComponent],
        providers: [
          { provide: NotificationService, useValue: notifications },
          { provide: AIImportService, useValue: mockImportService },
          { provide: AIStrategyService, useValue: strategy },
          { provide: CategoryService, useValue: mockCategoryService },
          { provide: TranslationService, useValue: mockTranslationService },
          { provide: MatSnackBar, useValue: mockSnackBar },
          { provide: AnnouncerService, useValue: mockAnnouncer },
          { provide: DuplicateDetectionService, useValue: mockDuplicateService },
          { provide: ReceiptAttemptService, useValue: attempts.service },
          { provide: AnalyticsService, useValue: analytics },
          { provide: CurrencyService, useValue: { formatCurrency: (a: number, c: string) => `${c} ${a}` } },
          { provide: AuthService, useValue: { userId: signal('user1') } },
          { provide: AppLockService, useValue: { isLocked: signal(false) } },
          { provide: ShareStashStore, useValue: stash },
          { provide: NativeShareService, useValue: jasmine.createSpyObj('NativeShareService', ['addListener']) },
          provideRouter([
            { path: 'import/file', component: ImportWizardComponent },
            { path: 'transactions', component: LinkedRowPage },
            { path: 'dashboard', component: OtherPage }
          ]),
          provideNoMotion()
        ],
        schemas: [NO_ERRORS_SCHEMA]
      })
        .overrideComponent(ImportWizardComponent, { set: { template: '<div></div>', providers: [] } })
        .compileComponents();
      router = TestBed.inject(Router);
      harness = await RouterTestingHarness.create();
      await harness.navigateByUrl('/import/file');
      await settle();
      wizardShown()?.extractedTransactions.set(mockTransactions);
      waiting = 1;
      await harness.navigateByUrl('/import/file?source=share');
      await settle();
      expect(notifications.info.calls.allArgs().map(([message]) => message))
        .withContext('precondition: the share waits')
        .toEqual(['import.shareWaiting']);
    });

    const views: [string, (id: string) => void][] = [
      ["a drain's notice", id => {
        const drain = { router, authService: { userId: () => 'user1' } } as unknown as OfflineQueueProcessorService;
        OfflineQueueProcessorService.prototype['openRow'].call(drain, id, 'user1');
      }],
      ['the notice of a saved transaction', id => {
        let press: () => void = () => undefined;
        const form = {
          router,
          data: { mode: 'add' },
          translationService: mockTranslationService,
          notifications: { withAction: () => ({ onAction: (action: () => void) => { press = action; } }) }
        } as unknown as TransactionFormComponent;
        TransactionFormComponent.prototype['saySaved'].call(form, 'Coffee', id);
        press();
      }]
    ];

    for (const [notice, view] of views) {
      it(`opens the row of ${notice}, and the wizard on the share once the reader leaves that page`, async () => {
        view('row-1');
        await settle();
        expect(router.url).withContext('while the row is read').toBe('/transactions');
        answerRow();
        await settle();

        expect(opened).toEqual(['row-1']);
        expect(router.url).withContext('over the open row').toBe('/transactions');
        expect(waiting).withContext('the share, still at its source').toBe(1);

        await router.navigateByUrl('/transactions?type=expense');
        await settle();
        expect(router.url).withContext('a filter set on the same page').toBe('/transactions?type=expense');

        await router.navigateByUrl('/dashboard');
        await settle();

        expect(router.url).toBe('/import/file');
        expect(wizardShown()?.selectedFiles().map(file => file.name)).toEqual(['shared.png']);
        expect(waiting).toBe(0);
      });
    }

    it('opens the wizard on the share at once where the reader left for the transactions and no row of them', async () => {
      await router.navigateByUrl('/transactions');
      await settle();

      expect(router.url).toBe('/import/file');
      expect(wizardShown()?.selectedFiles().map(file => file.name)).toEqual(['shared.png']);
    });
  });

  describe('the processing step as the user sees it', () => {
    /**
     * The wizard on its real template, so its providers are wider than the
     * outer suite's: the review card builds its whole currency picker in a
     * field initializer, and its currency memory reaches AuthService.
     */
    let realFixture: ComponentFixture<ImportWizardComponent>;

    beforeEach(async () => {
      TestBed.resetTestingModule();
      await TestBed.configureTestingModule({
        imports: [ImportWizardComponent],
        providers: [
          { provide: NotificationService, useValue: notifications },
          { provide: AIImportService, useValue: mockImportService },
          { provide: AIStrategyService, useValue: strategy },
          { provide: CategoryService, useValue: mockCategoryService },
          { provide: TranslationService, useValue: createTranslationStub({ t: mockTranslationService.t }) },
          { provide: MatSnackBar, useValue: mockSnackBar },
          { provide: AnnouncerService, useValue: mockAnnouncer },
          { provide: Router, useValue: mockRouter },
          { provide: DuplicateDetectionService, useValue: mockDuplicateService },
          { provide: ShareIntakeService, useValue: mockShareIntake },
          { provide: ReceiptAttemptService, useValue: attempts.service },
          { provide: AnalyticsService, useValue: analytics },
          { provide: ActivatedRoute, useValue: routeStub },
          {
            provide: CurrencyService,
            useValue: {
              formatCurrency: (a: number, c: string) => `${c} ${a}`,
              getSupportedCurrencies: () => [{ code: 'USD', nameKey: 'currencies.usd', symbol: '$' }],
              getCurrencyInfo: (code: string) => ({ code, nameKey: `currencies.${code.toLowerCase()}`, symbol: code }),
              getExchangeRate: () => 1,
              ensureRatesLoaded: () => Promise.resolve()
            }
          },
          { provide: AuthService, useValue: new MockAuthService() },
          provideNoMotion(),
          provideNativeDateAdapter()
        ],
        schemas: [NO_ERRORS_SCHEMA]
      }).compileComponents();

      realFixture = TestBed.createComponent(ImportWizardComponent);
      realFixture.detectChanges();
      await plainVisitSettled();
      realFixture.detectChanges();
    });

    it('stands at the shell\'s left edge, pads nothing inline and caps its width at none', () => {
      expectStandsAtShellEdge(realFixture, '.import-wizard', 'none');
    });

    for (const scale of ['1', '1.15', '1.3'] as const) {
      it(`keeps Import at its 44 px while it imports, at scale ${scale}`, () => {
        const face = "Verdana, 'DejaVu Sans', sans-serif";
        const host = realFixture.nativeElement as HTMLElement;
        document.documentElement.style.setProperty('--app-font-scale', scale);
        try {
          host.style.fontFamily = face;
          for (const token of ['--mat-sys-body-large-font', '--mat-sys-body-small-font', '--mat-sys-label-large-font']) {
            host.style.setProperty(token, face);
          }
          realFixture.componentInstance.isImporting.set(true);
          realFixture.detectChanges();

          const button = host.querySelector('.import-button') as HTMLElement | null;
          expect(button?.querySelector('mat-spinner')).withContext('the spinner').toBeTruthy();
          if (!button) return;
          expect(textLines(button.querySelector('.mdc-button__label') as HTMLElement)).withContext('label lines').toBe(1);
          expect(button.getBoundingClientRect().height).withContext('Import, px').toBe(44);
        } finally {
          document.documentElement.style.removeProperty('--app-font-scale');
        }
      });
    }

    it('says Import is busy while it imports, its spinner taking no focus', async () => {
      const importButton = () => (realFixture.nativeElement as HTMLElement).querySelector('.import-button');
      const stepper = realFixture.componentInstance.stepper;
      stepper.linear = false;
      stepper.selectedIndex = 3;
      realFixture.detectChanges();
      expect(importButton()?.getAttribute('aria-busy')).withContext('at rest').not.toBe('true');

      realFixture.componentInstance.isImporting.set(true);
      realFixture.detectChanges();

      await expectBusyControl(importButton(), 'import.confirmImport', 'the Import button');
    }, BUSY_CONTROL_TIMEOUT_MS);

    it("draws Import's arc on the disabled fill at the contrast recorded for it", () => {
      const stepper = realFixture.componentInstance.stepper;
      stepper.linear = false;
      stepper.selectedIndex = 3;
      realFixture.componentInstance.isImporting.set(true);
      realFixture.detectChanges();

      expectBusyArcRecorded(
        TestBed.inject(ThemeService),
        (realFixture.nativeElement as HTMLElement).querySelector('.import-button') as HTMLButtonElement,
        () => realFixture.detectChanges(),
        'the Import button',
        { light: 4.68, dark: 8.31 }
      );
    });

    it("leaves the shell's scroller where it is when a reader changes step", () => {
      const scroller = document.createElement('div');
      scroller.className = 'main-container';
      scroller.style.cssText = 'height: 100px; overflow: auto;';
      const tall = document.createElement('div');
      tall.style.height = '1000px';
      scroller.appendChild(tall);
      document.body.prepend(scroller);
      try {
        scroller.scrollTop = 300;
        expect(document.querySelector('.main-container')).withContext('the scroller the wizard would find').toBe(scroller);
        const stepper = realFixture.componentInstance.stepper;
        stepper.linear = false;

        for (const step of [2, 3, 1, 2]) {
          stepper.selectedIndex = step;
          realFixture.detectChanges();

          expect(stepper.selectedIndex).toBe(step);
          expect(scroller.scrollTop).withContext(`on step ${step + 1}`).toBe(300);
        }

        const headers = (realFixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>('mat-step-header');
        headers[0].click();
        realFixture.detectChanges();

        expect(stepper.selectedIndex).withContext('a press on a step header').toBe(0);
        expect(scroller.scrollTop).toBe(300);
      } finally {
        scroller.remove();
      }
    });

    it('moves to the processing step on Process after a hand-off, and is a linear stepper again from that render', async () => {
      history.replaceState({
        importResult: { ...mockImportResult, source: 'image', fileType: 'receipt_image' },
        fromCamera: true,
      }, '');
      try {
        const handedFixture = TestBed.createComponent(ImportWizardComponent);
        handedFixture.detectChanges();
        await new Promise(resolve => setTimeout(resolve));
        handedFixture.detectChanges();
        const handed = handedFixture.componentInstance;
        expect(handed.stepper.selectedIndex).withContext('precondition: the hand-off stands on the review step').toBe(2);
        expect(handed.stepper.linear).withContext('precondition: a hand-off unlocks the steps').toBeFalse();
        handed.stepper.selectedIndex = 0;
        handed.onFilesSelected([new File(['a,b'], 'rows.csv', { type: 'text/csv' })]);
        handedFixture.detectChanges();
        const process = (handedFixture.nativeElement as HTMLElement)
          .querySelector<HTMLButtonElement>('.upload-step .step-actions .action-button');
        expect(process?.disabled).withContext('Process, enabled').toBeFalse();

        process?.click();
        handedFixture.detectChanges();

        expect(handed.stepper.selectedIndex).withContext('the processing step').toBe(1);
        expect(handed.stepper.linear).withContext('linear, as a wizard with no hand-off is').toBeTrue();
        await handedFixture.whenStable();
        handedFixture.destroy();
      } finally {
        history.replaceState({}, '');
      }
    });

    describe('its title', () => {
      const host = () => realFixture.nativeElement as HTMLElement;
      const said = (key: string): string => mockTranslationService.t(key);

      it("is the page header's h1, in the size, weight and colour every page's title has", () => {
        const title = host().querySelector<HTMLElement>('app-page-header h1.page-title');
        expect(title).withContext('the page header title').not.toBeNull();
        expect(host().querySelectorAll('h1').length).withContext('one h1 on the page').toBe(1);
        if (!title) return;
        const style = getComputedStyle(title);
        expect(style.fontSize).withContext('size').toBe(computedAs('var(--text-2xl)', 'font-size'));
        expect(style.fontWeight).withContext('weight').toBe('700');
        expect(style.color).withContext('colour').toBe(computedAs('var(--text-primary)'));
        expect(title.textContent?.trim()).toBe(said('import.title'));
        expect(headingOutline(host())[0]).withContext('the first heading').toBe(`h1 ${said('import.title')}`);
      });

      it('puts the back button in the header ahead of the title, at the wizard\'s start edge, named as before', () => {
        const back = host().querySelector<HTMLButtonElement>('app-page-header button[header-leading]');
        const title = host().querySelector<HTMLElement>('app-page-header h1');
        const wizard = host().querySelector<HTMLElement>('.import-wizard');
        expect(back && title && wizard).withContext('the back button, the title and the wizard').toBeTruthy();
        if (!back || !title || !wizard) return;
        expect(accessibleName(back)).toBe(said('import.backToTransactions'));
        expect(back.getBoundingClientRect().left).toBeCloseTo(wizard.getBoundingClientRect().left, 0);
        expect(back.getBoundingClientRect().right).toBeLessThanOrEqual(title.getBoundingClientRect().left);
      });

      it("sets the subtitle under the title, at the title's start edge", () => {
        const title = host().querySelector<HTMLElement>('app-page-header h1');
        const subtitle = host().querySelector<HTMLElement>('app-page-header .page-subtitle');
        expect(subtitle?.textContent?.trim()).toBe(said('import.smartImportDescription'));
        if (!title || !subtitle) return;
        expect(subtitle.getBoundingClientRect().top).toBeGreaterThanOrEqual(title.getBoundingClientRect().bottom - 0.5);
        expect(subtitle.getBoundingClientRect().left).toBeCloseTo(title.getBoundingClientRect().left, 0);
      });
    });

    it('seals the header back arrow while the import is written', () => {
      const back = () =>
        (realFixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('app-page-header button[header-leading]');
      expect(back()).withContext('the header back arrow').not.toBeNull();
      expect(back()!.disabled).withContext('nothing being written').toBeFalse();

      realFixture.componentInstance.isImporting.set(true);
      realFixture.detectChanges();

      expect(back()!.disabled).toBeTrue();
    });

    describe('the header Back and a step\'s Back, in the words a reader sees', () => {
      const host = () => realFixture.nativeElement as HTMLElement;
      const shownBy = (control: Element): string =>
        control.querySelector('.mdc-button__label')?.textContent?.replace(/\s+/g, ' ').trim() ?? '';

      /** The wizard in `locale`'s words, on the review step, the stepper free to jump to it as the camera's hand-off has it. */
      function reviewIn(locale: 'en' | 'ja' | 'tc'): void {
        const translations = TestBed.inject(TranslationService) as unknown as TranslationStub;
        mockTranslationService.t.and.callFake(catalogTranslator(locale));
        translations.currentLocale.set(locale);
        translations.translationsVersion.update(version => version + 1);
        const stepper = realFixture.componentInstance.stepper;
        stepper.linear = false;
        stepper.selectedIndex = 2;
        realFixture.detectChanges();
      }

      for (const locale of ['en', 'ja', 'tc'] as const) {
        it(`names the header Back by where it goes and a step's Back by the words it shows, the two apart, in ${locale}`, () => {
          reviewIn(locale);
          const header = host().querySelector<HTMLButtonElement>('app-page-header button[header-leading]');
          const step = host().querySelector<HTMLButtonElement>('.review-step .step-actions button:not(.action-button)');
          expect(header && step).withContext("the header Back and the review step's Back").toBeTruthy();
          if (!header || !step) return;
          expect(realFixture.componentInstance.stepper.selectedIndex).withContext('the review step is shown').toBe(2);
          const headerName = accessibleName(header);
          const stepName = accessibleName(step);
          const shown = shownBy(step);
          expect(shown).withContext("the step's Back shows the catalog's word").toBe(catalogTranslator(locale)('common.back'));
          expect(holdsShownWords(stepName, shown, locale)).withContext(`"${stepName}" holds "${shown}" whole`).toBeTrue();
          expect(headerName).withContext("the header Back reads apart from the step's, both on screen at once").not.toBe(stepName);
          expect(headerName)
            .withContext('the header Back, which leaves for the transactions page, says where it goes')
            .toBe(catalogTranslator(locale, { strict: true })('import.backToTransactions'));
        });
      }
    });

    describe('what a screen reader hears of a step it has moved past', () => {
      const firstStepHidden = (state: 'edit' | 'done') =>
        (realFixture.nativeElement as HTMLElement)
          .querySelector('mat-step-header')
          ?.querySelector(`.mat-step-icon-state-${state} .cdk-visually-hidden`)
          ?.textContent?.trim();

      beforeEach(() => {
        realFixture.componentInstance.onFilesSelected([new File([''], 'january.csv', { type: 'text/csv' })]);
        realFixture.detectChanges();
        realFixture.componentInstance.stepper.next();
        realFixture.detectChanges();
      });

      it('says the finished upload step is editable, in the language of the catalog', () => {
        expect(realFixture.componentInstance.stepper.selectedIndex).withContext('the selected step').toBe(1);
        expect(firstStepHidden('edit')).toBe('stepper.editable');
      });

      it('says it is completed once the import is being written and the steps are sealed', () => {
        realFixture.componentInstance.isImporting.set(true);
        realFixture.detectChanges();

        expect(firstStepHidden('edit')).withContext('the edit state, gone').toBeUndefined();
        expect(firstStepHidden('done')).toBe('stepper.completed');
      });
    });

    describe('the step headers under the phone rule', () => {
      const el = () => realFixture.nativeElement as HTMLElement;
      const headers = () => Array.from(el().querySelectorAll<HTMLElement>('.modern-stepper .mat-step-header'));
      const labels = () => Array.from(el().querySelectorAll<HTMLElement>('.modern-stepper .mat-step-label'));
      const widths = (nodes: HTMLElement[]) => nodes.map(node => node.getBoundingClientRect().width);

      /** The rules under the 599.98px query that style the step labels. */
      const phoneLabelRules = () =>
        rulesUnder(
          'max-width: 599.98px',
          selector => selector.includes('.modern-stepper') && /\.mat-step-label(?![\w-])/.test(selector)
        );

      /** Runs `fn` with the phone rule's declarations on every step label. */
      const underPhoneRule = (fn: () => unknown) =>
        underRule(phoneLabelRules()[0], labels(), 'the phone rule for the step labels', fn);

      it('finds the phone rule for the step labels, so the cases below read something', () => {
        expectOneRule(phoneLabelRules());
        expect(labels().length).withContext('a label per step').toBe(4);
      });

      it("shows the labels at Karma's own width", () => {
        expect(matchMedia('(max-width: 599.98px)').matches).withContext('the window is wider than a phone').toBeFalse();
        for (const [i, label] of labels().entries()) {
          expect(label.getBoundingClientRect().width).withContext(`step ${i + 1}'s label, px`).toBeGreaterThan(1);
        }
      });

      it("takes the labels out of the headers' room under it, leaving the numbered circles", async () => {
        let bare: number[] = [];
        await withInlineStyle(labels(), 'display: none', () => (bare = widths(headers())));
        expect(bare.length).withContext('a header per step').toBe(4);

        await underPhoneRule(() => {
          expect(widths(headers())).withContext('each header, px, against the same header with no label').toEqual(bare);
          for (const [i, label] of labels().entries()) {
            expect(label.getBoundingClientRect().width).withContext(`step ${i + 1}'s label, px`).toBeLessThanOrEqual(1);
          }
        });
      });

      for (const scheme of AUDIT_SCHEMES) {
        it(`keeps every step header named under it, in the ${scheme} scheme`, async () => {
          const tabs = el().querySelector<HTMLElement>('.mat-horizontal-stepper-header-container');
          expect(tabs).withContext('the tab list').not.toBeNull();

          await underPhoneRule(() =>
            withScheme(TestBed.inject(ThemeService), scheme, async () => {
              realFixture.detectChanges();
              expect(summarizeViolations(await runAxe(tabs!))).toEqual([]);
            })
          );
        });
      }
    });

    it("stands the stepper at the wizard's edges, the page's gutter being the shell's alone", () => {
      const el = realFixture.nativeElement as HTMLElement;
      const wizard = el.querySelector<HTMLElement>('.import-wizard');
      const stepper = el.querySelector<HTMLElement>('.modern-stepper');
      expect(wizard && stepper).withContext('the wizard and its stepper').toBeTruthy();
      if (!wizard || !stepper) return;

      const outer = wizard.getBoundingClientRect();
      const inner = stepper.getBoundingClientRect();
      expect(inner.left).withContext("the stepper's start edge, px, against the wizard's").toBeCloseTo(outer.left, 1);
      expect(inner.width).withContext("the stepper's width, px, against the wizard's").toBeCloseTo(outer.width, 1);
    });

    describe('the step header Continue focuses', () => {
      const el = () => realFixture.nativeElement as HTMLElement;

      /**
       * Presses Continue on the processing step's success card, focused first
       * as a click focuses it, and returns the Review step's header: with
       * focus inside the stepper, CDK's key manager hands focus to the header
       * of the step it moves to, with 'program' as the origin.
       */
      function continueToReview(): HTMLElement | null {
        const real = realFixture.componentInstance;
        real.stepper.linear = false;
        real.stepper.selectedIndex = 1;
        real.extractedTransactions.set([{ ...mockTransactions[0] }]);
        realFixture.detectChanges();
        const next = el().querySelector<HTMLButtonElement>('.processing-step .success-card .action-button');
        expect(next).withContext("Continue on the processing step's success card").not.toBeNull();
        next?.focus();
        next?.click();
        realFixture.detectChanges();
        expect(real.stepper.selectedIndex).withContext('the Review step, selected').toBe(2);
        const header = el().querySelectorAll<HTMLElement>('.modern-stepper .mat-step-header')[2] ?? null;
        expect(header).withContext("the Review step's header").not.toBeNull();
        expect(document.activeElement).withContext('focus, on the Review step header').toBe(header);
        return header;
      }

      beforeEach(() => standOnThePage(el()));

      afterEach(() => {
        (document.activeElement as HTMLElement | null)?.blur();
        realFixture.detectChanges();
      });

      it('lays no focus fill on the step header Continue focuses, in every palette', () => {
        const header = continueToReview();
        if (!header) return;
        const under = header.parentElement as HTMLElement;
        const expectNoFill = (how: string) => {
          for (const { name, classes } of PALETTES) {
            inPalette(classes, () => {
              settleAnimations(document);
              const at = `${name}, ${how}`;
              expect(getComputedStyle(header).backgroundColor)
                .withContext(`${at}: the header's own fill`)
                .toBe('rgba(0, 0, 0, 0)');
              expect(paintedBackground(header))
                .withContext(`${at}: the header as painted, against the header row it stands in`)
                .toEqual(paintedBackground(under));
            });
          }
        };

        expect(header.classList).withContext("focused by the stepper's key manager, the origin 'program'").toContain('cdk-program-focused');
        expectNoFill('focused by Continue');

        TestBed.inject(FocusMonitor).focusVia(header, 'keyboard');
        realFixture.detectChanges();
        expect(header.classList).withContext('focused by the keyboard').toContain('cdk-keyboard-focused');
        expectNoFill('focused by the keyboard');
      });

      it("shows the focus indicator of the step header Continue focuses inside the header, which clips its overflow and cuts none of it off, in every palette", () => {
        const header = continueToReview();
        const indicator = header?.querySelector<HTMLElement>(':scope > .mat-step-header-ripple.mat-focus-indicator') ?? null;
        expect(indicator).withContext("the header's focus indicator").not.toBeNull();
        if (!header || !indicator) return;
        TestBed.inject(FocusMonitor).focusVia(header, 'keyboard');
        realFixture.detectChanges();
        expect(header.classList).withContext('focused by the keyboard').toContain('cdk-keyboard-focused');
        expect(getComputedStyle(header).overflow).withContext("the header clips its overflow, by Material's own rule").toBe('hidden');

        const parts = { indicator, layer: header, layerPart: '' } as const;
        expect(readIndicator(header, parts).margin)
          .withContext("the indicator's margin: it lies on its element's own box")
          .toBe('0px');
        const line = indicator.getBoundingClientRect();
        const box = header.getBoundingClientRect();
        const left = box.left + header.clientLeft;
        const top = box.top + header.clientTop;
        const inFrom = {
          left: line.left - left,
          top: line.top - top,
          right: left + header.clientWidth - line.right,
          bottom: top + header.clientHeight - line.bottom,
        };
        for (const [side, gap] of Object.entries(inFrom)) {
          expect(gap)
            .withContext(`the indicator's ${side} edge in from the ${side} of the header's padding box, px`)
            .toBeGreaterThanOrEqual(-0.5);
        }
        expectIndicatorInEveryPalette(header, 'the Review step header, focused by the keyboard', { parts });
      });
    });

    it('puts a same-batch failure on the error card, with the stored photos named in it', fakeAsync(() => {
      mockImportService.importFromMultipleImages.and.returnValue(
        Promise.reject(new Error(AI_QUEUED_OFFLINE))
      );
      mockImportService.importFromFile.and.returnValue(Promise.reject(new Error('bad csv')));
      const real = realFixture.componentInstance;
      real.onFilesSelected([
        new File([''], 'r.png', { type: 'image/png' }),
        new File([''], 'ledger.csv', { type: 'text/csv' })
      ]);
      realFixture.detectChanges();

      real.processFiles();
      real.stepper.next();
      tick();
      realFixture.detectChanges();

      const card: HTMLElement | null = realFixture.nativeElement.querySelector('.error-card');
      expect(card).withContext('the error card, not the queued one').not.toBeNull();
      expect(card!.querySelector('.error-title')).not.toBeNull();
      expect(card!.textContent).toContain('import.queuedForLater');
      expect(realFixture.nativeElement.textContent).not.toContain('common.done');
    }));

    it('names the file that failed on the card that offers the rows that landed', fakeAsync(() => {
      mockImportService.importFromFile.and.returnValues(
        Promise.resolve(mockImportResult),
        Promise.reject(new Error('bad csv'))
      );
      const real = realFixture.componentInstance;
      real.onFilesSelected([
        new File([''], 'january.csv', { type: 'text/csv' }),
        new File([''], 'february.csv', { type: 'text/csv' })
      ]);
      realFixture.detectChanges();

      real.processFiles();
      real.stepper.next();
      tick();
      realFixture.detectChanges();

      const card: HTMLElement | null = realFixture.nativeElement.querySelector('.success-card');
      expect(card).withContext('the rows are offered').not.toBeNull();
      expect(card!.textContent).toContain('bad csv');
    }));

    describe('what is said of photos queued for later, by the Auto-sync switch', () => {
      const WAIT = 'import.waitsForSyncNow';
      /** A 320 px screen less the main container's 8 px scrollbar and the layout's 16 px gutter a side. */
      const PAGE_WIDTH_PX = 320 - 8 - 2 * 16;
      const image = () => new File([''], 'r.png', { type: 'image/png' });
      const ledger = () => new File([''], 'ledger.csv', { type: 'text/csv' });

      function run(...files: File[]): void {
        const real = realFixture.componentInstance;
        real.onFilesSelected(files);
        realFixture.detectChanges();
        real.processFiles();
        real.stepper.next();
        tick();
        realFixture.detectChanges();
      }

      const text = (selector: string) =>
        (realFixture.nativeElement as HTMLElement).querySelector(selector)?.textContent?.trim();

      /** Each card that says photos are queued: how a run comes to it, and where its line stands. */
      const cards: [string, string, () => void][] = [
        ['the card of a run that only queued', '.error-card.error-network .error-message', () => run(image())],
        ['the card that offers the rows of another file', '.success-card .multi-image-info span', () => run(image(), ledger())],
        ["another file's error card", '.error-card .multi-image-info span', () => {
          mockImportService.importFromFile.and.rejectWith(new Error('bad csv'));
          run(image(), ledger());
        }],
      ];
      for (const [card, line, reach] of cards) {
        it(`follows it with the wait for Sync Now only while the switch is off, on ${card}`, fakeAsync(() => {
          mockImportService.importFromMultipleImages.and.rejectWith(new Error(AI_QUEUED_OFFLINE));
          reach();
          expect(text(line)).withContext('on').toBe('import.queuedForLater');

          autoSync.set(false);
          realFixture.detectChanges();
          expect(text(line)).withContext('off').toBe(`import.queuedForLater. ${WAIT}`);
        }));
      }

      for (const locale of ['en', 'ja', 'tc'] as const) {
        for (const [card, line, reach] of cards) {
          it(`wraps the two sentences inside ${card} on a 320px phone at the largest text size, in ${locale}`, fakeAsync(() => {
            autoSync.set(false);
            mockTranslationService.t.and.callFake(catalogTranslator(locale));
            mockImportService.importFromMultipleImages.and.rejectWith(new Error(AI_QUEUED_OFFLINE));
            const host = realFixture.nativeElement as HTMLElement;
            host.style.display = 'block';
            host.style.width = `${PAGE_WIDTH_PX}px`;
            host.style.fontFamily = "Verdana, 'DejaVu Sans', sans-serif";
            document.documentElement.style.setProperty('--app-font-scale', '1.3');
            try {
              reach();

              const words = host.querySelector(line) as HTMLElement;
              const box = words.closest('.multi-image-info, .error-card') as HTMLElement;
              expect(words.textContent).toContain(catalogTranslator(locale, { strict: true })(WAIT));
              expect(textLines(words)).withContext('lines').toBeGreaterThan(1);
              const edges = box.getBoundingClientRect();
              const range = document.createRange();
              range.selectNodeContents(words);
              const text = range.getBoundingClientRect();
              expect(edges.width).withContext('the box in the page, px').toBeLessThanOrEqual(PAGE_WIDTH_PX);
              expect(text.left).withContext("the text's start inside the box, px").toBeGreaterThanOrEqual(edges.left);
              expect(text.right).withContext("the text's end inside the box, px").toBeLessThanOrEqual(edges.right);
            } finally {
              document.documentElement.style.removeProperty('--app-font-scale');
            }
          }));
        }
      }

      for (const key of ['import.errorQueuedOffline', 'import.errorQueueWritePartial']) {
        it(`follows ${key} with the wait for Sync Now only while the switch is off`, fakeAsync(() => {
          mockImportService.parseAIError.and.returnValue({ message: 'x', messageKey: key, type: 'unknown', retryable: false });
          mockImportService.importFromMultipleImages.and.rejectWith(new Error(AI_QUEUE_WRITE_PARTIAL));
          run(image());
          expect(text('.error-card .error-message')).withContext('on').toBe(key);

          autoSync.set(false);
          realFixture.detectChanges();
          expect(text('.error-card .error-message')).withContext('off').toBe(`${key}. ${WAIT}`);
        }));
      }

      it('leaves a failure that queued nothing as it is while the switch is off', fakeAsync(() => {
        autoSync.set(false);
        mockImportService.parseAIError.and.returnValue({
          message: 'x', messageKey: 'import.errorQueueWrite', type: 'unknown', retryable: false,
        });
        mockImportService.importFromMultipleImages.and.rejectWith(new Error(AI_QUEUE_WRITE_FAILED));
        run(image());

        expect(text('.error-card .error-message')).toBe('import.errorQueueWrite');
      }));
    });

    describe('while the photos are still being queued for later', () => {
      const stepBody = () =>
        (realFixture.nativeElement as HTMLElement).querySelector<HTMLElement>('.processing-step');

      /** Photos picked, Process pressed: what the button's click handler does. */
      const processOnePhoto = () => {
        const real = realFixture.componentInstance;
        real.onFilesSelected([new File([''], 'r.png', { type: 'image/png' })]);
        realFixture.detectChanges();
        real.processFiles();
        real.stepper.next();
        realFixture.detectChanges();
      };

      it('shows no empty result while the photos are still being queued for later', fakeAsync(() => {
        let refuse!: (reason: unknown) => void;
        mockImportService.importFromMultipleImages.and.returnValue(
          new Promise<ImportResult>((_, reject) => { refuse = reject; })
        );

        processOnePhoto();

        expect(stepBody()).withContext('the processing step').not.toBeNull();
        expect(mockImportService.isProcessing())
          .withContext('the service, which the queue write leaves lowered')
          .toBeFalse();
        expect(stepBody()!.textContent).not.toContain('import.noTransactionsFound');
        expect(stepBody()!.querySelector('.processing-card'))
          .withContext('the processing card')
          .not.toBeNull();

        refuse(new Error(AI_QUEUED_OFFLINE));
        tick();
        realFixture.detectChanges();

        expect(stepBody()!.textContent).toContain('import.queuedForLater');
        expect(stepBody()!.textContent).not.toContain('import.noTransactionsFound');
        expect(stepBody()!.querySelector('.processing-card'))
          .withContext('the processing card, once the queue write has settled')
          .toBeNull();
      }));

      it('shows the empty result once a run that found nothing has finished', fakeAsync(() => {
        mockImportService.importFromMultipleImages.and.returnValue(
          Promise.resolve({
            ...mockImportResult,
            source: 'image' as const,
            fileType: 'receipt_image' as const,
            transactions: []
          })
        );

        processOnePhoto();
        tick();
        realFixture.detectChanges();

        expect(stepBody()!.textContent).toContain('import.noTransactionsFound');
        expect(stepBody()!.querySelector('.processing-card'))
          .withContext('the processing card, once the run has ended')
          .toBeNull();
      }));

      it('disables Process while its own run is still writing photos to the queue', () => {
        const real = realFixture.componentInstance;
        real.onFilesSelected([new File([''], 'r.png', { type: 'image/png' })]);
        real.runInFlight.set(true);
        realFixture.detectChanges();

        const process = Array.from(
          (realFixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>('.step-actions button')
        ).find(b => b.textContent?.includes('import.processWithAI'));
        expect(process).withContext('the Process button').toBeDefined();
        expect(mockImportService.isProcessing())
          .withContext('the service, which the queue write leaves lowered')
          .toBeFalse();
        expect(process!.disabled).withContext('Process, mid-write').toBeTrue();
      });

      it('starts no second run when called again while its own run is still writing photos to the queue', fakeAsync(() => {
        let refuse!: (reason: unknown) => void;
        mockImportService.importFromMultipleImages.and.returnValue(
          new Promise<ImportResult>((_, reject) => { refuse = reject; })
        );

        processOnePhoto();
        tick();
        realFixture.componentInstance.processFiles();
        tick();

        expect(mockImportService.importFromMultipleImages).toHaveBeenCalledTimes(1);

        refuse(new Error(AI_QUEUED_OFFLINE));
        tick();
        realFixture.detectChanges();

        expect(stepBody()!.textContent).toContain('import.queuedForLater');
      }));
    });

    const zone = () =>
      realFixture.debugElement.query(By.directive(FileDropzoneComponent)).componentInstance as FileDropzoneComponent;
    const uploadStep = () =>
      (realFixture.nativeElement as HTMLElement).querySelector<HTMLElement>('.upload-step');
    const names = (files: readonly File[]) => files.map(f => f.name);
    const rowNames = () =>
      Array.from((realFixture.nativeElement as HTMLElement).querySelectorAll('app-file-dropzone .file-name'))
        .map(n => n.textContent?.trim());
    const csv = () => new File(['a,b'], 'ledger.csv', { type: 'text/csv' });

    /** A real drop on the zone, the way the browser delivers one. */
    function drop(...files: File[]): void {
      const transfer = new DataTransfer();
      files.forEach(f => transfer.items.add(f));
      (realFixture.nativeElement as HTMLElement)
        .querySelector('app-file-dropzone .dropzone')!
        .dispatchEvent(new DragEvent('drop', { dataTransfer: transfer, bubbles: true }));
      realFixture.detectChanges();
    }

    describe('the dropzone, once the photos are queued for later', () => {
      /** Process pressed, the run settled, and Back to the upload step. */
      function processAndGoBack(): void {
        const real = realFixture.componentInstance;
        real.processFiles();
        real.stepper.next();
        tick();
        realFixture.detectChanges();
        real.stepper.previous();
        realFixture.detectChanges();
      }

      for (const sentinel of [AI_QUEUED_OFFLINE, AI_QUEUE_WRITE_PARTIAL]) {
        it(`keeps only the CSV on the zone after ${sentinel}, so the next photo joins it alone`, fakeAsync(() => {
          mockImportService.importFromMultipleImages.and.returnValue(Promise.reject(new Error(sentinel)));
          const real = realFixture.componentInstance;
          drop(photo('queued.png'), csv());
          expect(names(real.selectedFiles())).withContext('the wizard, before Process').toEqual(['queued.png', 'ledger.csv']);

          processAndGoBack();

          expect(names(zone().selectedFiles())).withContext('the zone\'s list').toEqual(['ledger.csv']);
          expect(rowNames()).withContext('the zone\'s rows on screen').toEqual(['ledger.csv']);

          drop(photo('next.png'));

          expect(names(real.selectedFiles())).withContext('the wizard, after the next add').toEqual(['next.png', 'ledger.csv']);
        }));
      }

      it('keeps a photo added while the queue write is still running on both lists', fakeAsync(() => {
        let refuse!: (reason: unknown) => void;
        mockImportService.importFromMultipleImages.and.returnValue(
          new Promise<ImportResult>((_, reject) => { refuse = reject; })
        );
        const real = realFixture.componentInstance;
        drop(photo('queued.png'), csv());

        real.processFiles();
        drop(photo('mid-run.png'));
        refuse(new Error(AI_QUEUED_OFFLINE));
        tick();
        realFixture.detectChanges();

        expect(names(real.selectedFiles())).withContext('the wizard').toEqual(['mid-run.png', 'ledger.csv']);
        expect(names(zone().selectedFiles())).withContext('the zone\'s list').toEqual(['mid-run.png', 'ledger.csv']);
        expect(rowNames()).withContext('the zone\'s rows on screen').toEqual(['mid-run.png', 'ledger.csv']);
        expect(real.imagePreviewUrls().map(p => p.name)).withContext('the wizard\'s preview tiles').toEqual(['mid-run.png']);
      }));

      it('keeps the previews of a mid-run photo named like the queued one', fakeAsync(() => {
        let refuse!: (reason: unknown) => void;
        mockImportService.importFromMultipleImages.and.returnValue(
          new Promise<ImportResult>((_, reject) => { refuse = reject; })
        );
        const real = realFixture.componentInstance;
        const queued = photo('image.jpg');
        const midRun = photo('image.jpg');
        drop(queued, csv());

        real.processFiles();
        drop(midRun);
        const revoke = spyOn(URL, 'revokeObjectURL');
        refuse(new Error(AI_QUEUED_OFFLINE));
        tick();
        realFixture.detectChanges();

        const photos = real.selectedFiles().filter(f => f.name === 'image.jpg');
        expect(photos.length).withContext('the wizard\'s photos').toBe(1);
        expect(photos[0]).withContext('the wizard\'s photo').toBe(midRun);
        const tiles = real.imagePreviewUrls();
        expect(tiles.map(p => p.name)).withContext('the wizard\'s preview tiles').toEqual(['image.jpg']);
        const revoked = revoke.calls.allArgs().flat();
        expect(revoked).withContext('the surviving tile\'s url, revoked').not.toContain(tiles[0]?.url);
        expect(zone().getFilePreview(midRun)).withContext('the zone\'s preview of the mid-run photo').not.toBe('');
        expect(revoked).withContext('the zone\'s preview of the mid-run photo, revoked').not.toContain(zone().getFilePreview(midRun));
      }));

      it('mints no previews for a mid-run photo once the wizard is destroyed before the queue write settles', fakeAsync(() => {
        let refuse!: (reason: unknown) => void;
        mockImportService.importFromMultipleImages.and.returnValue(
          new Promise<ImportResult>((_, reject) => { refuse = reject; })
        );
        const real = realFixture.componentInstance;
        drop(photo('queued.png'));

        real.processFiles();
        drop(photo('mid-run.png'));
        realFixture.destroy();
        const mint = spyOn(URL, 'createObjectURL').and.callThrough();
        refuse(new Error(AI_QUEUED_OFFLINE));
        tick();

        expect(real.queuedOfflineCount()).withContext('the queue catch, which ran').toBe(1);
        expect(mint).withContext('blob urls minted after the destroy').not.toHaveBeenCalled();
        expect(real.imagePreviewUrls()).withContext('the wizard\'s preview tiles').toEqual([]);
      }));

      it('leaves the zone\'s list alone when the photos are read', fakeAsync(() => {
        const real = realFixture.componentInstance;
        drop(photo('receipt.png'), csv());

        processAndGoBack();

        expect(real.extractedTransactions().length).withContext('rows read').toBeGreaterThan(0);
        expect(names(zone().selectedFiles())).toEqual(['receipt.png', 'ledger.csv']);
        expect(names(real.selectedFiles())).toEqual(['receipt.png', 'ledger.csv']);
      }));
    });

    it('sends the photos in badge order once a photo is moved, a CSV picked between them', fakeAsync(() => {
      const real = realFixture.componentInstance;
      const host = realFixture.nativeElement as HTMLElement;
      drop(photo('a.png'), csv(), photo('b.png'));

      expect(host.querySelectorAll('app-file-dropzone .file-item')[1]?.querySelector('.move-menu-btn'))
        .withContext('b\'s menu button, which offers Move up')
        .toBeTruthy();
      zone().moveFileUp(zone().selectedFiles()[1]);
      realFixture.detectChanges();

      expect(rowNames()).withContext('the zone\'s rows').toEqual(['b.png', 'a.png', 'ledger.csv']);
      expect(names(real.selectedFiles())).withContext('the wizard').toEqual(['b.png', 'a.png', 'ledger.csv']);

      uploadStep()?.querySelector<HTMLButtonElement>('.step-actions button')?.click();
      tick();
      realFixture.detectChanges();

      expect(mockImportService.importFromMultipleImages).toHaveBeenCalledTimes(1);
      const sent = mockImportService.importFromMultipleImages.calls.mostRecent()?.args[0] ?? [];
      expect(names(sent)).withContext('the photos Process sends, in order').toEqual(['b.png', 'a.png']);
    }));

    it('reads the photos, then each other file, in the order each kind was picked, though the zone lists the photos above the CSVs picked before and between them', fakeAsync(() => {
      drop(new File(['a,b'], 'ledger-1.csv', { type: 'text/csv' }), photo('a.png'));
      drop(new File(['a,b'], 'ledger-2.csv', { type: 'text/csv' }), photo('b.png'));
      expect(rowNames()).withContext('the zone\'s rows, from a pick of ledger-1 and a, then one of ledger-2 and b')
        .toEqual(['a.png', 'b.png', 'ledger-1.csv', 'ledger-2.csv']);

      uploadStep()?.querySelector<HTMLButtonElement>('.step-actions button')?.click();
      tick();
      realFixture.detectChanges();

      expect(mockImportService.importFromMultipleImages.calls.allArgs().map(([files]) => names(files)))
        .withContext('the photos Process reads, one batch in the order they were picked')
        .toEqual([['a.png', 'b.png']]);
      expect(mockImportService.importFromFile.calls.allArgs().map(([file]) => file.name))
        .withContext('the other files Process reads, one at a time in the order they were picked')
        .toEqual(['ledger-1.csv', 'ledger-2.csv']);
      expect(mockImportService.importFromMultipleImages)
        .withContext('the photos, read before any other file')
        .toHaveBeenCalledBefore(mockImportService.importFromFile);
    }));

    it('names the history record of a CSV picked before a photo after the photo, the first file listed, while its kind still follows the CSV\'s rows', fakeAsync(() => {
      mockImportService.importFromMultipleImages.and.resolveTo({
        ...mockImportResult, source: 'image' as const, fileType: 'receipt_image' as const,
        transactions: [mockTransactions[0]]
      });
      drop(csv(), photo('r.png'));
      expect(rowNames()).withContext('the zone\'s rows, from a pick of ledger.csv and then r.png').toEqual(['r.png', 'ledger.csv']);

      uploadStep()?.querySelector<HTMLButtonElement>('.step-actions button')?.click();
      tick();
      realFixture.detectChanges();
      realFixture.componentInstance.confirmImport();
      tick();

      expect(mockImportService.confirmImport).withContext('the batch confirmed').toHaveBeenCalledTimes(1);
      const args = mockImportService.confirmImport.calls.mostRecent()?.args;
      expect(args?.[1])
        .withContext('the record\'s name, taken from the first file listed, and the zone lists the photos above the CSV picked before them')
        .toBe('r.png');
      expect([args?.[3], args?.[4]])
        .withContext('the record\'s kind, from the CSV\'s two rows against the photo\'s one')
        .toEqual(['csv', 'generic_csv']);
    }));

    describe('a shared file, on the zone', () => {
      const el = () => realFixture.nativeElement as HTMLElement;
      const banner = () => el().querySelector('app-file-dropzone .error-banner');
      const processButton = () => el().querySelector<HTMLButtonElement>('.upload-step .step-actions button');

      /** The wizard made afresh over these params, as a load from a share is. */
      function openOn(params: Record<string, string>): void {
        realFixture.destroy();
        params$.next(convertToParamMap(params));
        realFixture = TestBed.createComponent(ImportWizardComponent);
        realFixture.detectChanges();
        tick();
        realFixture.detectChanges();
      }

      /** A load from a share, the stash answering `consumed`. */
      function arrive(consumed: ConsumedShares, error?: string): void {
        mockShareIntake.consumeAll.and.resolveTo(consumed);
        openOn(error ? { source: 'share', error } : { source: 'share' });
      }

      /**
       * A share made while the wizard is up. The router emits only on a
       * change, so the URL first reads what the strip leaves.
       */
      function shareWhileOpen(consumed: ConsumedShares, error?: string): void {
        mockShareIntake.consumeAll.calls.reset();
        mockShareIntake.consumeAll.and.resolveTo(consumed);
        params$.next(convertToParamMap({}));
        params$.next(convertToParamMap(error ? { source: 'share', error } : { source: 'share' }));
        tick();
        realFixture.detectChanges();
      }

      /** A load from a share whose stash has not answered yet; returns the answer. */
      function heldShare(): (consumed: ConsumedShares) => void {
        const answer = holdConsumeAll();
        openOn({ source: 'share' });
        return answer;
      }

      it('lists a shared file on the zone, its thumbnail with it, and selects that same file', fakeAsync(() => {
        arrive({ accepted: [photo('shared.png')], refused: [], expired: 0 });
        const real = realFixture.componentInstance;

        expect(rowNames()).withContext('the zone\'s rows on screen').toEqual(['shared.png']);
        const thumbnail = el().querySelector<HTMLImageElement>('app-file-dropzone .file-thumbnail img');
        expect(thumbnail).withContext('the row\'s thumbnail').not.toBeNull();
        expect(thumbnail?.src).withContext('the thumbnail\'s source').toMatch(/^blob:/);
        expect(real.selectedFiles().length).withContext('the wizard\'s selection').toBe(1);
        expect(real.selectedFiles()[0]).withContext('the wizard\'s file, the zone\'s').toBe(zone().selectedFiles()[0]);
        expect(processButton()?.disabled).withContext('Process').toBeFalse();
      }));

      it('gives two shared photos of one name a thumbnail each, on the zone and in the wizard', fakeAsync(() => {
        arrive({ accepted: [photo('image.jpg'), photo('image.jpg')], refused: [], expired: 0 });
        const sources = (selector: string) =>
          Array.from(el().querySelectorAll<HTMLImageElement>(selector)).map(img => img.getAttribute('src') ?? '');
        const thumbnails = sources('app-file-dropzone .file-thumbnail img');
        const tiles = sources('.image-previews .preview-item img');

        expect(rowNames()).withContext('the zone\'s rows on screen').toEqual(['image.jpg', 'image.jpg']);
        expect(thumbnails.length).withContext('the zone\'s thumbnails').toBe(2);
        expect(thumbnails.filter(src => src.startsWith('blob:')).length).withContext('the zone\'s blob thumbnails').toBe(2);
        expect(thumbnails[1]).withContext('the zone\'s second thumbnail').not.toBe(thumbnails[0]);
        expect(tiles.length).withContext('the wizard\'s tiles').toBe(2);
        expect(tiles.filter(src => src.startsWith('blob:')).length).withContext('the wizard\'s blob tiles').toBe(2);
        expect(tiles[1]).withContext('the wizard\'s second tile').not.toBe(tiles[0]);
      }));

      it("gives a preview tile's picture no name of its own, the file's name standing as text beside it", fakeAsync(() => {
        arrive({ accepted: [photo('shared.png')], refused: [], expired: 0 });
        const tile = el().querySelector<HTMLElement>('.image-previews .preview-item');

        expect(tile?.querySelector('img')?.getAttribute('alt')).withContext('the picture, decorative').toBe('');
        expect(tile?.querySelector('.preview-name')?.textContent?.trim()).withContext('the name, said once').toBe('shared.png');
      }));

      it('keeps a shared file through the next pick, and when that pick is removed', fakeAsync(() => {
        arrive({ accepted: [photo('shared.png')], refused: [], expired: 0 });
        const real = realFixture.componentInstance;

        drop(csv());

        expect(names(real.selectedFiles())).withContext('the wizard, after the next pick').toEqual(['shared.png', 'ledger.csv']);

        const remove = el().querySelectorAll<HTMLElement>('.file-item .remove-btn')[1];
        expect(remove).withContext('the second row\'s remove button').toBeDefined();
        remove?.click();
        realFixture.detectChanges();

        expect(names(real.selectedFiles())).withContext('the wizard, once that pick is removed').toEqual(['shared.png']);
        expect(rowNames()).withContext('the zone\'s rows on screen').toEqual(['shared.png']);
      }));

      it('keeps a file picked before the stash answered, beside the shared one', fakeAsync(() => {
        const answer = heldShare();
        const real = realFixture.componentInstance;
        drop(csv());

        answer({ accepted: [photo('shared.png')], refused: [], expired: 0 });
        tick();
        realFixture.detectChanges();

        expect(names(real.selectedFiles())).withContext('the wizard').toEqual(['shared.png', 'ledger.csv']);
        expect(rowNames()).withContext('the zone\'s rows on screen').toEqual(['shared.png', 'ledger.csv']);
      }));

      it('names a share the gate refused in the zone\'s alert, and selects nothing for it', fakeAsync(() => {
        arrive({ accepted: [], refused: [{ file: new File([], 'empty.pdf', { type: 'application/pdf' }), reason: 'empty' }], expired: 0 });
        const real = realFixture.componentInstance;

        expect(banner()).withContext('the zone\'s banner').not.toBeNull();
        expect(banner()?.getAttribute('role')).withContext('the banner\'s role').toBe('alert');
        expect(banner()?.textContent).withContext('the zone\'s banner').toContain('import.fileEmpty');
        expect(mockTranslationService.t).toHaveBeenCalledWith('import.fileEmpty', { name: 'empty.pdf' });
        expect(real.selectedFiles()).withContext('the wizard\'s selection').toEqual([]);
        expect(processButton()?.disabled).withContext('Process').toBeTrue();
        expect(notifications.error).not.toHaveBeenCalled();
      }));

      it('says a lost share in the snackbar and a refused one in the zone, each once', fakeAsync(() => {
        const large = new File(['x'], 'statement.pdf', { type: 'application/pdf' });
        arrive({ accepted: [], refused: [{ file: large, reason: 'tooLarge' }], expired: 0 }, '1');

        expect(notifications.error).toHaveBeenCalledOnceWith('import.shareLost');
        const named = (banner()?.textContent ?? '').split('import.fileTooLarge').length - 1;
        expect(named).withContext('the refusal, in the zone\'s banner').toBe(1);
      }));

      it('adopts a share made while the wizard is open onto the same zone', fakeAsync(() => {
        arrive({ accepted: [photo('shared.png')], refused: [], expired: 0 });
        const real = realFixture.componentInstance;

        shareWhileOpen({ accepted: [photo('second.png')], refused: [], expired: 0 });

        expect(rowNames()).withContext('the zone\'s rows on screen').toEqual(['shared.png', 'second.png']);
        expect(names(real.selectedFiles())).withContext('the wizard\'s selection').toEqual(['shared.png', 'second.png']);
      }));

      it('leaves a share pending while the review holds rows', fakeAsync(() => {
        const real = realFixture.componentInstance;
        drop(csv());
        real.extractedTransactions.set(mockTransactions);
        realFixture.detectChanges();

        shareWhileOpen({ accepted: [photo('shared.png')], refused: [], expired: 0 });

        expect(mockShareIntake.consumeAll).not.toHaveBeenCalled();
        expect(real.extractedTransactions()).withContext('the rows').toEqual(mockTransactions);
        expect(rowNames()).withContext('the zone\'s rows on screen').toEqual(['ledger.csv']);
      }));

      it('leaves a share pending while an import is being written', fakeAsync(() => {
        realFixture.componentInstance.isImporting.set(true);
        realFixture.detectChanges();

        shareWhileOpen({ accepted: [photo('shared.png')], refused: [], expired: 0 });

        expect(mockShareIntake.consumeAll).not.toHaveBeenCalled();
      }));

      it('leaves a share pending while a run is under way', fakeAsync(() => {
        mockImportService.isProcessing.set(true);
        realFixture.detectChanges();

        shareWhileOpen({ accepted: [photo('shared.png')], refused: [], expired: 0 });

        expect(mockShareIntake.consumeAll).not.toHaveBeenCalled();
      }));

      it('leaves a share pending while a run has started and no reader runs yet', fakeAsync(() => {
        realFixture.componentInstance.runInFlight.set(true);
        realFixture.detectChanges();

        shareWhileOpen({ accepted: [photo('shared.png')], refused: [], expired: 0 });

        expect(mockImportService.isProcessing()).withContext('the service, still lowered').toBeFalse();
        expect(mockShareIntake.consumeAll).not.toHaveBeenCalled();
      }));

      describe('deferred while the wizard is busy', () => {
        const LOST = 'import.shareLost';
        const WAITING = 'import.shareWaiting';
        const shared = () => ({ accepted: [photo('shared.png')], refused: [], expired: 0 });
        const said = () => notifications.info.calls.allArgs().map(([message]) => message);

        /** A CSV picked, and its rows on a review. */
        function holdReview(): ImportWizardComponent {
          const real = realFixture.componentInstance;
          drop(csv());
          real.extractedTransactions.set(mockTransactions);
          realFixture.detectChanges();
          tick();
          return real;
        }

        /** Whatever the change of state asked for is asked, answered and drawn. */
        function settleDrain(): void {
          realFixture.detectChanges();
          tick();
          realFixture.detectChanges();
        }

        for (const locale of ['en', 'ja', 'tc'] as const) {
          it(`says once that the share waits, in ${locale}, however often the app sends the same share again`, fakeAsync(() => {
            const t = catalogTranslator(locale, { strict: true });
            mockTranslationService.t.and.callFake(catalogTranslator(locale));
            holdReview();

            shareWhileOpen(shared());
            shareWhileOpen(shared());
            shareWhileOpen(shared());

            expect(said()).toEqual([t(WAITING, { count: 1 })]);
            expect(notifications.error).not.toHaveBeenCalled();
          }));
        }

        for (const [locale, one, three] of [
          ['en',
            'A shared file is waiting. It will be added after this import.',
            '3 shared files are waiting. They will be added after this import.'],
          ['ja',
            '共有されたファイルが1件待っています。このインポートが終わると追加されます。',
            '共有されたファイルが3件待っています。このインポートが終わると追加されます。'],
          ['tc',
            '有 1 個分享的檔案正在等候。此次匯入結束後就會加入。',
            '有 3 個分享的檔案正在等候。此次匯入結束後就會加入。'],
        ] as const) {
          it(`says how many shares wait, one and then three, in ${locale}`, fakeAsync(() => {
            mockTranslationService.t.and.callFake(catalogTranslator(locale));
            holdReview();

            shareWhileOpen(shared());
            mockShareIntake.holdPending.and.resolveTo(3);
            shareWhileOpen(shared());

            expect(said()).toEqual([one, three]);
          }));
        }

        it('gives the notice the time its second sentence takes to read', fakeAsync(() => {
          mockTranslationService.t.and.callFake(catalogTranslator('en'));
          holdReview();

          shareWhileOpen(shared());

          expect(notifications.info.calls.mostRecent().args[1]).toEqual({ durationMs: 5000 });
        }));

        it('says it again for a further share', fakeAsync(() => {
          holdReview();
          shareWhileOpen(shared());
          mockShareIntake.holdPending.and.resolveTo(2);

          shareWhileOpen(shared());
          shareWhileOpen(shared());

          expect(said()).toEqual([WAITING, WAITING]);
        }));

        it('says nothing of waiting where nothing waits', fakeAsync(() => {
          mockShareIntake.holdPending.and.resolveTo(0);
          const real = holdReview();

          shareWhileOpen(shared());

          expect(said()).toEqual([]);
          real.onFilesSelected([csv()]);
          settleDrain();
          expect(mockShareIntake.consumeAll).withContext('nothing was deferred, so nothing is drained').not.toHaveBeenCalled();
        }));

        it('says a lost share alone where nothing waits, and both where an earlier one does', fakeAsync(() => {
          mockShareIntake.holdPending.and.resolveTo(0);
          holdReview();

          shareWhileOpen(shared(), '1');

          expect(notifications.error).toHaveBeenCalledOnceWith(LOST);
          expect(said()).toEqual([]);

          notifications.error.calls.reset();
          mockShareIntake.holdPending.and.resolveTo(1);
          shareWhileOpen(shared(), '1');

          expect(notifications.error).withContext('so the lost sentence is announced once').toHaveBeenCalledTimes(1);
          expect(notifications.error.calls.mostRecent().args[0])
            .withContext('one notice, since a second would take the first off the screen')
            .toMatch(/^import\.shareLost.*import\.shareWaiting\.$/);
          expect(said()).toEqual([]);
        }));

        it('has a screen reader hear a lost share beside an earlier one that waits once, both sentences together', fakeAsync(() => {
          const live = jasmine.createSpyObj<LiveAnnouncer>('LiveAnnouncer', ['announce']);
          live.announce.and.resolveTo();
          const spoken = createEnvironmentInjector(
            [NotificationService, AnnouncerService, { provide: LiveAnnouncer, useValue: live }],
            TestBed.inject(EnvironmentInjector)
          );
          const real = spoken.get(NotificationService);
          notifications.error.and.callFake((message, options) => real.error(message, options));
          notifications.info.and.callFake((message, options) => real.info(message, options));
          holdReview();

          shareWhileOpen(shared(), '1');
          tick(2 * LOST_SHARE_WAIT_MS);

          expect(live.announce).toHaveBeenCalledTimes(1);
          expect(live.announce.calls.mostRecent().args[0]).toMatch(/^import\.shareLost.*import\.shareWaiting\.$/);
          expect(live.announce.calls.mostRecent().args[1]).toBe('assertive');
          spoken.destroy();
        }));

        it('says a lost share and an expired one in one notice where only expired ones waited', fakeAsync(() => {
          mockShareIntake.holdPending.and.resolveTo(0);
          mockShareIntake.takeExpired.and.returnValues(1, 0);
          holdReview();

          shareWhileOpen(shared(), '1');

          expect(said()).toEqual([]);
          expect(notifications.error).toHaveBeenCalledTimes(1);
          expect(notifications.error.calls.mostRecent().args[0]).toMatch(/^import\.shareLost.*import\.shareExpired\.$/);
        }));

        it('says an expired share alone where only expired ones waited', fakeAsync(() => {
          mockShareIntake.holdPending.and.resolveTo(0);
          mockShareIntake.takeExpired.and.returnValues(1, 0);
          holdReview();

          shareWhileOpen(shared());

          expect(said()).toEqual(['import.shareExpired']);
          expect(notifications.error).not.toHaveBeenCalled();
        }));

        it('says in one notice that a share waits and that an earlier one expired', fakeAsync(() => {
          mockShareIntake.takeExpired.and.returnValues(1, 0);
          holdReview();

          shareWhileOpen(shared());
          shareWhileOpen(shared());

          expect(said().length).toBe(1);
          expect(said()[0]).toMatch(/^import\.shareWaiting.*import\.shareExpired\.$/);
          expect(notifications.error).not.toHaveBeenCalled();
        }));

        it('says how many wait and how many expired, each by its own count, and the expired alone the same way', fakeAsync(() => {
          mockTranslationService.t.and.callFake(catalogTranslator('en'));
          mockShareIntake.takeExpired.and.returnValues(2, 3);
          holdReview();

          shareWhileOpen(shared());
          mockShareIntake.holdPending.and.resolveTo(0);
          shareWhileOpen(shared());

          expect(said()).toEqual([
            "A shared file is waiting. It will be added after this import. 2 shared files waited too long and weren't taken. Share them again to import them.",
            "3 shared files waited too long and weren't taken. Share them again to import them."
          ]);
        }));

        it('says how many a drain found expired', fakeAsync(() => {
          mockTranslationService.t.and.callFake(catalogTranslator('en'));

          shareWhileOpen({ accepted: [], refused: [], expired: 4 });

          expect(said()).toEqual(["4 shared files waited too long and weren't taken. Share them again to import them."]);
        }));

        it('says a lost share, one that waits and one that expired together, as one notice', fakeAsync(() => {
          mockShareIntake.takeExpired.and.returnValues(1, 0);
          holdReview();

          shareWhileOpen(shared(), '1');

          expect(said()).toEqual([]);
          expect(notifications.error).toHaveBeenCalledTimes(1);
          expect(notifications.error.calls.mostRecent().args[0])
            .toMatch(/^import\.shareLost.*import\.shareWaiting.*import\.shareExpired\.$/);
        }));

        it('says an expired share alone where the one that waits was said before', fakeAsync(() => {
          holdReview();
          shareWhileOpen(shared());
          mockShareIntake.takeExpired.and.returnValues(1, 0);

          shareWhileOpen(shared());

          expect(said()).toEqual([WAITING, 'import.shareExpired']);
        }));

        it('says a lost share where the stash cannot be counted', fakeAsync(() => {
          mockShareIntake.holdPending.and.rejectWith(new Error('stash unavailable'));
          holdReview();

          shareWhileOpen(shared(), '1');

          expect(notifications.error).toHaveBeenCalledOnceWith(LOST);
        }));

        it('calls nothing lost on a plain visit held off by an earlier run, where the stash cannot be opened', fakeAsync(() => {
          mockShareIntake.holdPending.and.rejectWith(new Error('stash unavailable'));
          mockShareIntake.consumeAll.calls.reset();
          mockShareIntake.consumeAll.and.rejectWith(new Error('stash unavailable'));
          mockImportService.isProcessing.set(true);
          openOn({});
          expect(mockShareIntake.holdPending).toHaveBeenCalledTimes(1);

          mockImportService.isProcessing.set(false);
          settleDrain();

          expect(notifications.error).not.toHaveBeenCalled();
          expect(mockShareIntake.consumeAll).not.toHaveBeenCalled();
        }));

        it('says nothing of waiting where the stash cannot be counted, and still drains once free', fakeAsync(() => {
          mockShareIntake.holdPending.and.rejectWith(new Error('stash unavailable'));
          const real = holdReview();

          shareWhileOpen(shared());
          expect(said()).toEqual([]);
          expect(notifications.error).not.toHaveBeenCalled();

          real.onFilesSelected([csv()]);
          settleDrain();
          expect(mockShareIntake.consumeAll).toHaveBeenCalledTimes(1);
        }));

        it('adds the share beside the files of a re-pick, in one drain', fakeAsync(() => {
          holdReview();
          shareWhileOpen(shared());
          expect(mockShareIntake.consumeAll).withContext('while the review holds').not.toHaveBeenCalled();

          drop(photo('next.png'));
          settleDrain();

          expect(mockShareIntake.consumeAll).toHaveBeenCalledTimes(1);
          expect([...rowNames()].sort()).toEqual(['ledger.csv', 'next.png', 'shared.png']);
          expect(names(realFixture.componentInstance.selectedFiles()).sort()).toEqual(['ledger.csv', 'next.png', 'shared.png']);
        }));

        it('waits out the card of a run that failed, and is taken once the reader is back at the upload step', fakeAsync(() => {
          const real = realFixture.componentInstance;
          let refuse!: (reason: unknown) => void;
          mockImportService.importFromFile.and.returnValue(new Promise<ImportResult>((_, reject) => { refuse = reject; }));
          drop(csv());
          real.processFiles();
          real.stepper.next();
          settleDrain();
          shareWhileOpen(shared());
          expect(said()).toEqual([WAITING]);

          refuse(new Error('bad csv'));
          settleDrain();

          expect(real.stepper.selectedIndex).withContext('the step, once the run failed').toBe(1);
          expect(el().querySelector('.error-card')).withContext('the error card').not.toBeNull();
          expect(mockShareIntake.consumeAll).withContext('while the error card stands').not.toHaveBeenCalled();

          real.stepper.selectedIndex = 0;
          settleDrain();

          expect(mockShareIntake.consumeAll).toHaveBeenCalledTimes(1);
          expect(rowNames()).toEqual(['shared.png', 'ledger.csv']);
        }));

        it('is taken as a run ends with no rows where the reader is already back at the upload step', fakeAsync(() => {
          const real = realFixture.componentInstance;
          real.runInFlight.set(true);
          settleDrain();
          shareWhileOpen(shared());

          real.runInFlight.set(false);
          settleDrain();

          expect(mockShareIntake.consumeAll).toHaveBeenCalledTimes(1);
          expect(rowNames()).toEqual(['shared.png']);
        }));

        it('says the share was lost when a drain it was promised cannot read it, and asks no more', fakeAsync(() => {
          const real = holdReview();
          shareWhileOpen(shared());
          mockShareIntake.consumeAll.and.rejectWith(new Error('stash unavailable'));

          real.onFilesSelected([csv()]);
          settleDrain();
          real.stepper.selectedIndex = 0;
          settleDrain();

          expect(notifications.error).toHaveBeenCalledOnceWith(LOST);
          expect(mockShareIntake.consumeAll).toHaveBeenCalledTimes(1);
        }));

        describe('as the wizard closes', () => {
          let events$: Subject<unknown>;
          const ended = () => new NavigationEnd(2, '/transactions', '/transactions');

          beforeEach(() => {
            events$ = new Subject<unknown>();
            (Object.getOwnPropertyDescriptor(mockRouter, 'events')!.get as jasmine.Spy).and.returnValue(events$);
          });

          it('opens a fresh wizard on the share once the navigation that closed this one has ended, and once only', fakeAsync(() => {
            holdReview();
            shareWhileOpen(shared());

            realFixture.destroy();
            expect(mockShareIntake.openIfPending).withContext('while the navigation runs').not.toHaveBeenCalled();
            events$.next(new NavigationStart(2, '/transactions'));
            expect(mockShareIntake.openIfPending).withContext('before it ends').not.toHaveBeenCalled();

            events$.next(ended());
            events$.next(ended());

            expect(mockShareIntake.openIfPending).toHaveBeenCalledTimes(1);
          }));

          it('opens one after a refused import sent the reader to the history', fakeAsync(() => {
            const real = holdReview();
            shareWhileOpen(shared());
            real.stepper.selectedIndex = 1;
            real.selectedTransactionIds.set(new Set(mockTransactions.map(t => t.id)));
            mockImportService.confirmImport.and.rejectWith(new Error('refused'));

            void real.confirmImport();
            tick();
            expect(mockRouter.navigate).toHaveBeenCalledWith(['/import/history'], { replaceUrl: true });
            realFixture.destroy();
            events$.next(new NavigationEnd(2, '/import/history', '/import/history'));

            expect(mockShareIntake.openIfPending).toHaveBeenCalledTimes(1);
          }));

          it('opens none where no share was deferred, or the one deferred was taken since', fakeAsync(() => {
            const real = holdReview();
            shareWhileOpen(shared());
            real.onFilesSelected([csv()]);
            settleDrain();

            realFixture.destroy();
            events$.next(ended());

            expect(mockShareIntake.openIfPending).not.toHaveBeenCalled();
          }));

          it('opens one for a share still being counted as the wizard closes, and says nothing over the next page', fakeAsync(() => {
            holdReview();
            let count!: (waiting: number) => void;
            mockShareIntake.holdPending.and.returnValue(new Promise<number>(resolve => { count = resolve; }));
            shareWhileOpen(shared());

            realFixture.destroy();
            count(1);
            tick();
            events$.next(ended());

            expect(said()).toEqual([]);
            expect(mockShareIntake.openIfPending).toHaveBeenCalledTimes(1);
          }));
        });
      });

      it('drains nothing on a plain visit that opens on a handed-over review, and defers a share that arrives with one', fakeAsync(() => {
        const state = history.state as unknown;
        const review = {
          importResult: { ...mockImportResult, transactions: mockTransactions },
          fromCamera: true
        };
        try {
          history.replaceState(review, '');
          mockShareIntake.consumeAll.calls.reset();
          openOn({});
          expect(mockShareIntake.consumeAll).withContext('a plain visit').not.toHaveBeenCalled();
          expect(mockShareIntake.holdPending).withContext('a plain visit').not.toHaveBeenCalled();

          history.replaceState(review, '');
          openOn({ source: 'share' });
          expect(mockShareIntake.consumeAll).withContext('a share').not.toHaveBeenCalled();
          expect(notifications.info.calls.allArgs().map(([message]) => message)).toEqual(['import.shareWaiting']);
          expect(realFixture.componentInstance.extractedTransactions()).toEqual(mockTransactions);
        } finally {
          history.replaceState(state, '');
        }
      }));

      it('says a noted lost share over a handed-over review, though a plain visit there drains nothing', fakeAsync(() => {
        const state = history.state as unknown;
        sessionStorage.setItem(LOST_SHARE_STORAGE_KEY, '1');
        mockShareIntake.holdPending.and.resolveTo(0);
        mockShareIntake.consumeAll.calls.reset();
        try {
          history.replaceState({
            importResult: { ...mockImportResult, transactions: mockTransactions },
            fromCamera: true
          }, '');
          openOn({});

          expect(notifications.error).toHaveBeenCalledOnceWith('import.shareLost');
          expect(mockShareIntake.consumeAll).not.toHaveBeenCalled();
        } finally {
          sessionStorage.removeItem(LOST_SHARE_STORAGE_KEY);
          history.replaceState(state, '');
        }
      }));

      describe('once a run has settled on a card of its own', () => {
        const current = () => el().querySelector<HTMLElement>('.mat-horizontal-stepper-content:not([inert])');

        /** A CSV picked, Process pressed, and the run settled. */
        function settle(): void {
          const real = realFixture.componentInstance;
          drop(csv());
          real.processFiles();
          real.stepper.next();
          tick();
          realFixture.detectChanges();
        }

        it('returns to the upload step for a share made over the error card, its file on screen', fakeAsync(() => {
          mockImportService.importFromFile.and.returnValue(Promise.reject(new Error('bad csv')));
          settle();
          expect(current()?.querySelector('.error-card')).withContext('the error card, before the share').not.toBeNull();

          shareWhileOpen({ accepted: [photo('shared.png')], refused: [], expired: 0 });

          expect(realFixture.componentInstance.stepper.selectedIndex).withContext('the selected step').toBe(0);
          expect(current()?.querySelector('.upload-step')).withContext('the step on screen').not.toBeNull();
          expect(rowNames()).withContext('the zone\'s rows').toEqual(['shared.png', 'ledger.csv']);
          expect(current()?.textContent).not.toContain('import.noTransactionsFound');
        }));

        it('returns to the upload step for a share made over the queued card, so its Done is not on screen', fakeAsync(() => {
          mockImportService.importFromMultipleImages.and.returnValue(Promise.reject(new Error(AI_QUEUED_OFFLINE)));
          const real = realFixture.componentInstance;
          real.onFilesSelected([new File([''], 'r.png', { type: 'image/png' })]);
          realFixture.detectChanges();
          real.processFiles();
          real.stepper.next();
          tick();
          realFixture.detectChanges();
          expect(current()?.textContent).withContext('the queued card, before the share').toContain('common.done');

          shareWhileOpen({ accepted: [photo('shared.png')], refused: [], expired: 0 });

          expect(real.stepper.selectedIndex).withContext('the selected step').toBe(0);
          expect(current()?.querySelector('.upload-step')).withContext('the step on screen').not.toBeNull();
          expect(rowNames()).withContext('the zone\'s rows').toContain('shared.png');
          expect(current()?.textContent).not.toContain('common.done');
        }));

        it('returns to the upload step for a share the gate refused, its reason on screen', fakeAsync(() => {
          mockImportService.importFromFile.and.returnValue(Promise.reject(new Error('bad csv')));
          settle();

          shareWhileOpen({ accepted: [], refused: [{ file: new File([], 'empty.pdf', { type: 'application/pdf' }), reason: 'empty' }], expired: 0 });

          expect(realFixture.componentInstance.stepper.selectedIndex).withContext('the selected step').toBe(0);
          expect(current()?.querySelector('app-file-dropzone .error-banner')?.textContent)
            .withContext('the zone\'s banner, on screen')
            .toContain('import.fileEmpty');
        }));

        it('holds Try again while a share made over the error card is read, and leaves the card standing', fakeAsync(() => {
          mockImportService.importFromFile.and.returnValue(Promise.reject(new Error('bad csv')));
          settle();
          const real = realFixture.componentInstance;
          const tryAgain = () => current()?.querySelector<HTMLButtonElement>('.error-card .error-actions button');
          expect(tryAgain()?.disabled).withContext('Try again, before the share').toBeFalse();

          const answer = holdConsumeAll();
          params$.next(convertToParamMap({}));
          params$.next(convertToParamMap({ source: 'share' }));
          tick();
          realFixture.detectChanges();

          expect(tryAgain()?.disabled).withContext('Try again, while the stash is read').toBeTrue();
          real.retryProcessing();
          tick();
          realFixture.detectChanges();
          expect(current()?.querySelector('.error-card')).withContext('the error card, after a press then').not.toBeNull();
          expect(current()?.textContent).not.toContain('import.noTransactionsFound');
          expect(mockImportService.importFromFile).withContext('reads started').toHaveBeenCalledTimes(1);

          answer({ accepted: [], refused: [], expired: 0 });
          tick();
          realFixture.detectChanges();

          expect(current()?.querySelector('.error-card')).withContext('the error card, once an empty stash answered').not.toBeNull();
          expect(tryAgain()?.disabled).withContext('Try again, once the stash answered').toBeFalse();
        }));
      });

      it('holds Process while a share made with the wizard open is read, and starts no run then', fakeAsync(() => {
        const real = realFixture.componentInstance;
        drop(csv());
        expect(processButton()?.disabled).withContext('Process, before the share').toBeFalse();
        const answer = holdConsumeAll();
        params$.next(convertToParamMap({}));
        params$.next(convertToParamMap({ source: 'share' }));
        tick();
        realFixture.detectChanges();

        expect(processButton()?.disabled).withContext('Process, while the stash is read').toBeTrue();
        real.processFiles();
        tick();
        expect(mockImportService.importFromFile).withContext('a read started then').not.toHaveBeenCalled();
        expect(real.runInFlight()).withContext('a run started then').toBeFalse();

        answer({ accepted: [photo('shared.png')], refused: [], expired: 0 });
        tick();
        realFixture.detectChanges();

        expect(rowNames()).withContext('the zone\'s rows').toEqual(['shared.png', 'ledger.csv']);
        expect(processButton()?.disabled).withContext('Process, once the stash answered').toBeFalse();
      }));

      it('leaves the zone\'s alert alone when the stash held nothing', fakeAsync(() => {
        const answer = heldShare();
        drop(new File(['x'], 'notes.txt', { type: 'text/plain' }));

        answer({ accepted: [], refused: [], expired: 0 });
        tick();
        realFixture.detectChanges();

        expect(banner()?.textContent).withContext('the zone\'s banner').toContain('import.fileTypeUnsupported');
      }));

      it('mints no previews for a share that answers after the wizard is gone', fakeAsync(() => {
        const answer = heldShare();
        const kept = zone();
        realFixture.destroy();
        const mint = spyOn(URL, 'createObjectURL').and.callThrough();

        answer({ accepted: [photo('shared.png')], refused: [], expired: 0 });
        tick();

        expect(mint).withContext('blob urls minted after the destroy').not.toHaveBeenCalled();
        expect(kept.selectedFiles()).withContext('the kept zone\'s list').toEqual([]);
      }));
    });

    describe('the notices above the review rows', () => {
      const el = () => realFixture.nativeElement as HTMLElement;
      const photo = () => new File([''], 'r.png', { type: 'image/png' });
      const pdf = (name: string) => new File([''], name, { type: 'application/pdf' });
      /** The fixture's rows under ids of their own, as a second file's rows would be. */
      const rowsOf = (file: string) => mockTransactions.map(t => ({ ...t, id: `${file}-${t.id}` }));
      const cutOffPhotos = (): ImportResult => ({
        ...mockImportResult,
        source: 'image',
        fileType: 'receipt_image',
        transactions: rowsOf('r.png'),
        warnings: [{ type: 'parse_error', message: 'ran out of room' }],
      });
      const partReadPdf = (file: string, read: number, total: number): ImportResult => ({
        ...mockImportResult,
        source: 'pdf',
        fileType: 'bank_pdf',
        fileName: file,
        transactions: rowsOf(file),
        warnings: [{ type: 'pages_truncated', read, total }],
      });

      beforeEach(() => {
        mockTranslationService.t.and.callFake(echoTranslation);
      });

      function processBatch(files: File[]): void {
        const real = realFixture.componentInstance;
        real.onFilesSelected(files);
        realFixture.detectChanges();
        real.processFiles();
        tick();
        realFixture.detectChanges();
      }

      it('keeps the cut-off notice when a CSV in the same batch reports nothing', fakeAsync(() => {
        mockImportService.importFromMultipleImages.and.resolveTo(cutOffPhotos());

        processBatch([photo(), new File([''], 'ledger.csv', { type: 'text/csv' })]);

        expect(el().querySelector('.incomplete-notice')).withContext('the photos\' cut-off answer').not.toBeNull();
        expect(el().querySelector('.truncated-notice')).toBeNull();
      }));

      it('names the first PDF read only in part by its figures, and how many more were', fakeAsync(() => {
        mockImportService.importFromFile.and.returnValues(
          Promise.resolve(partReadPdf('march.pdf', 15, 40)),
          Promise.resolve(partReadPdf('april.pdf', 15, 22))
        );

        processBatch([pdf('march.pdf'), pdf('april.pdf')]);

        const notice = el().querySelector('.truncated-notice');
        expect(notice).not.toBeNull();
        expect(notice!.getAttribute('role')).toBe('status');
        expect(notice!.textContent).toContain('import.pdfPagesTruncated:{"read":15,"total":40}');
        expect(notice!.textContent).toContain('import.pdfPagesTruncatedMore:{"others":1}');
        expect(el().querySelector('.incomplete-notice')).withContext('nothing was cut off mid-answer').toBeNull();
      }));

      it('takes both notices down when the next batch is read whole', fakeAsync(() => {
        mockImportService.importFromMultipleImages.and.resolveTo(cutOffPhotos());
        mockImportService.importFromFile.and.resolveTo(partReadPdf('march.pdf', 15, 40));
        processBatch([photo(), pdf('march.pdf')]);
        expect(el().querySelector('.incomplete-notice')).withContext('first batch, cut off').not.toBeNull();
        expect(el().querySelector('.truncated-notice')).withContext('first batch, read in part').not.toBeNull();

        mockImportService.importFromMultipleImages.and.resolveTo({
          ...mockImportResult, source: 'image', fileType: 'receipt_image', transactions: rowsOf('r.png')
        });
        mockImportService.importFromFile.and.resolveTo(mockImportResult);
        realFixture.componentInstance.processFiles();
        tick();
        realFixture.detectChanges();

        expect(el().querySelector('.incomplete-notice')).withContext('second batch, whole').toBeNull();
        expect(el().querySelector('.truncated-notice')).withContext('second batch, whole').toBeNull();
      }));

      it('raises the cut-off notice for a handed-over result that carries one', fakeAsync(() => {
        history.replaceState({ importResult: cutOffPhotos(), fromCamera: true }, '');
        try {
          const handed = TestBed.createComponent(ImportWizardComponent);
          handed.detectChanges();
          tick();
          handed.detectChanges();

          expect((handed.nativeElement as HTMLElement).querySelector('.incomplete-notice')).not.toBeNull();
        } finally {
          history.replaceState({}, '');
        }
      }));
    });

    describe('the empty upload step, under the axe sweep', () => {
      beforeEach(() => {
        standOnThePage(realFixture.nativeElement as HTMLElement);
      });

      for (const scheme of AUDIT_SCHEMES) {
        it(`finds nothing on the step in the ${scheme} scheme`, async () => {
          const step = uploadStep();
          expect(step).withContext('the upload step').toBeTruthy();
          expect(step?.querySelector('app-file-dropzone .dropzone-content'))
            .withContext('the empty zone is on the swept step')
            .toBeTruthy();
          expect(step?.querySelector('app-file-dropzone .browse-btn')).withContext('Browse is on it').toBeTruthy();
          expect(step?.querySelectorAll('app-file-dropzone .file-item').length).withContext('nothing picked').toBe(0);
          if (!step) return;

          await withScheme(TestBed.inject(ThemeService), scheme, async () => {
            realFixture.detectChanges();
            expect(summarizeViolations(await runAxe(step))).toEqual([]);
          });
        });

        it(`scores the empty zone's title, hint, file types and Browse for contrast in the ${scheme} scheme`, async () => {
          const step = uploadStep();
          expect(step).withContext('the upload step').toBeTruthy();
          if (!step) return;

          await withScheme(TestBed.inject(ThemeService), scheme, async () => {
            realFixture.detectChanges();
            const types = [...step.querySelectorAll<HTMLElement>('app-file-dropzone .file-type')];
            expect(types.length).withContext('the four file types').toBe(4);
            const held = types.map(type => [...type.querySelectorAll<HTMLElement>(':scope > *')]);
            for (const [i, elements] of held.entries()) {
              expect(elements.length).withContext(`.file-type ${i + 1}'s glyph, hidden`).toBeGreaterThan(0);
            }
            await withInlineStyle(held.flat(), 'visibility: hidden', async () => {
              await expectEachContrastScored(types.map((type, i) => [type, `.file-type ${i + 1}`] as const));
            });
            await expectEachContrastScored(['.title', '.hint', '.browse-btn .mdc-button__label'].flatMap(part => {
              const node = step.querySelector(`app-file-dropzone ${part}`);
              expect(node).withContext(part).toBeTruthy();
              return node ? [[node, part] as const] : [];
            }));
          });
        });

        it(`keeps the zone's title one level under the page's heading in the ${scheme} scheme`, async () => {
          expect(uploadStep()?.querySelector('app-file-dropzone .title')).withContext('the zone\'s title').toBeTruthy();

          await withScheme(TestBed.inject(ThemeService), scheme, async () => {
            realFixture.detectChanges();
            await expectHeadingsInOrder(realFixture.nativeElement as HTMLElement, 'the wizard');
          });
        });
      }
    });

    describe('the upload step with photos picked, under the axe sweep', () => {
      /** What holds the words of each part of the step, apart from any glyph beside them. */
      const PICKED_PARTS = [
        '.image-kind-label',
        '.image-kind-hint',
        'app-file-dropzone .multi-image-hint span',
        'app-file-dropzone .file-item .image-number',
        'app-file-dropzone .file-item .file-name',
        'app-file-dropzone .file-item .file-size',
        'app-file-dropzone .file-item .file-type-label',
        'app-file-dropzone .add-more-btn .mdc-button__label',
        'app-file-dropzone .error-banner .error-message',
        '.image-previews h2',
        '.step-actions .action-button .mdc-button__label',
      ] as const;

      beforeEach(() => {
        standOnThePage(realFixture.nativeElement as HTMLElement);
        drop(photo('a.png'), photo('b.png'), new File(['x'], 'run.exe', { type: 'application/x-msdownload' }));
      });

      it('names the receipt-or-statement chips by the question above them', () => {
        const listbox = uploadStep()?.querySelector('mat-chip-listbox');
        expect(listbox).withContext('the question shows for photos').not.toBeNull();
        const id = listbox?.getAttribute('aria-labelledby') ?? '';
        expect(document.getElementById(id)?.textContent?.trim())
          .withContext(`what aria-labelledby="${id}" points at`)
          .toBe('import.imageKindQuestion');
      });

      it('reads each receipt-or-statement chip\'s label at AA and the checkmark at 3:1 in the four palettes, in both states', async () => {
        await Promise.resolve();
        realFixture.detectChanges();
        const listbox = uploadStep()?.querySelector('mat-chip-listbox');
        const chips = [...(listbox?.querySelectorAll<HTMLElement>('mat-chip-option') ?? [])];
        const label = (chip: HTMLElement) => chip.querySelector('.mdc-evolution-chip__text-label');
        expect(chips.map(chip => label(chip)?.textContent?.trim()))
          .withContext('the two chips, receipt first')
          .toEqual(['import.imageKindReceipt', 'import.imageKindStatement']);
        const [receipt, statement] = chips;
        if (!listbox || !receipt || !statement) return;

        const measure = (picked: HTMLElement, other: HTMLElement, state: string) => {
          expect(picked.classList).withContext(`${state}: the picked chip is selected`).toContain('mdc-evolution-chip--selected');
          expect(other.classList).withContext(`${state}: the other is not`).not.toContain('mdc-evolution-chip--selected');
          const [pickedLabel, otherLabel] = [label(picked), label(other)];
          const overlay = picked.querySelector('.mat-mdc-chip-focus-overlay');
          expect(pickedLabel).withContext(`${state}: the selected chip's label`).not.toBeNull();
          expect(otherLabel).withContext(`${state}: the other chip's label`).not.toBeNull();
          expect(overlay).withContext(`${state}: the selected chip's focus overlay`).not.toBeNull();
          if (!pickedLabel || !otherLabel || !overlay) return;
          for (const { name, classes } of PALETTES) {
            inPalette(classes, () => {
              const where = `${name}, ${state}`;
              expect(getComputedStyle(overlay).opacity)
                .withContext(`${where}: nothing lies over the selected chip's fill`)
                .toBe('0');
              expect(paintedBackground(pickedLabel))
                .withContext(`${where}: the selected chip's label stands on the chip's fill`)
                .toEqual(channels(tokenValue('--mat-sys-secondary-container', 'background-color')).rgb);
              expect(paintedBackground(otherLabel))
                .withContext(`${where}: the other chip's label stands on the page`)
                .toEqual(paintedBackground(listbox));
              expectPainted(pickedLabel, '--mat-sys-on-secondary-container', `${where}: the selected chip's label`);
              expectPainted(otherLabel, '--mat-sys-on-surface-variant', `${where}: the other chip's label`);
              expectPainted(
                picked.querySelector('.mdc-evolution-chip__checkmark'),
                '--mat-sys-on-secondary-container',
                `${where}: the selected chip's checkmark`,
                3
              );
            });
          }
        };

        measure(receipt, statement, 'receipt picked');

        statement.querySelector<HTMLElement>('.mdc-evolution-chip__action--primary')?.click();
        realFixture.detectChanges();
        expect(realFixture.componentInstance.imageKind()).withContext('the click picked statement').toBe('statement');
        (document.activeElement as HTMLElement | null)?.blur();
        realFixture.detectChanges();
        expect(statement.classList).withContext('focus has left the picked chip').not.toContain('cdk-focused');
        measure(statement, receipt, 'statement picked');
      });

      it('reads a focused receipt-or-statement chip\'s label at AA with its state layer over the fill, picked or not, in the four palettes', async () => {
        await Promise.resolve();
        realFixture.detectChanges();
        const listbox = uploadStep()?.querySelector('mat-chip-listbox');
        const chips = [...(listbox?.querySelectorAll<HTMLElement>('mat-chip-option') ?? [])];
        const label = (chip: HTMLElement) => chip.querySelector<HTMLElement>('.mdc-evolution-chip__text-label');
        expect(chips.map(chip => label(chip)?.textContent?.trim()))
          .withContext('the two chips, receipt first')
          .toEqual(['import.imageKindReceipt', 'import.imageKindStatement']);
        const [receipt, statement] = chips;
        if (!receipt || !statement) return;

        const readFocused = async (chip: HTMLElement, picked: boolean, state: string) => {
          const action = chip.querySelector<HTMLElement>('.mdc-evolution-chip__action--primary');
          const chipLabel = label(chip);
          const layer = chip.querySelector('.mat-mdc-chip-focus-overlay');
          expect(action).withContext(`${state}: the chip's primary action`).not.toBeNull();
          expect(chipLabel).withContext(`${state}: the chip's label`).not.toBeNull();
          expect(layer).withContext(`${state}: the chip's focus state layer`).not.toBeNull();
          if (!action || !chipLabel || !layer) return;
          action.focus();
          realFixture.detectChanges();
          settleAnimations(document);
          expect(chip.classList).withContext(`${state}: the chip holds focus`).toContain('cdk-focused');
          expect(chip.classList.contains('mdc-evolution-chip--selected'))
            .withContext(`${state}: the chip is ${picked ? '' : 'not '}picked`)
            .toBe(picked);
          for (const { name, classes } of PALETTES) {
            await inPalette(classes, async () => {
              const where = `${name}, ${state}`;
              settleAnimations(document);
              const painted = getComputedStyle(layer);
              expect(painted.opacity)
                .withContext(`${where}: the state layer at Material's --mat-sys-focus-state-layer-opacity`)
                .toBe('0.12');
              const { rgb: [r, g, b], alpha } = channels(painted.backgroundColor);
              const over = `background-color: rgb(${r} ${g} ${b} / ${alpha * Number(painted.opacity)})`;
              await withInlineStyle([chipLabel], over, () => {
                expectPainted(
                  chipLabel,
                  picked ? '--mat-sys-on-secondary-container' : '--mat-sys-on-surface-variant',
                  `${where}: the label with the state layer over ${picked ? 'the chip\'s fill' : 'the page'}`
                );
              });
            });
          }
        };

        const held = document.activeElement;
        try {
          await readFocused(receipt, true, 'receipt picked, receipt focused');
          await readFocused(statement, false, 'receipt picked, statement focused');
          statement.querySelector<HTMLElement>('.mdc-evolution-chip__action--primary')?.click();
          realFixture.detectChanges();
          expect(realFixture.componentInstance.imageKind()).withContext('the click picked statement').toBe('statement');
          await readFocused(statement, true, 'statement picked, statement focused');
          await readFocused(receipt, false, 'statement picked, receipt focused');
        } finally {
          (document.activeElement as HTMLElement | null)?.blur();
          if (held instanceof HTMLElement && held !== document.body) held.focus();
          realFixture.detectChanges();
        }
      });

      it("shows a focused receipt-or-statement chip's focus indicator, picked or not, in its own text colour, 3:1 on what it is drawn over and cut off by nothing, in the four palettes", async () => {
        await Promise.resolve();
        realFixture.detectChanges();
        const chips = [...(uploadStep()?.querySelectorAll<HTMLElement>('mat-chip-listbox mat-chip-option') ?? [])];
        expect(chips.length).withContext('the receipt and the statement chip').toBe(2);
        const held = document.activeElement;
        try {
          for (const chip of chips) {
            const action = chip.querySelector<HTMLElement>('.mdc-evolution-chip__action--primary');
            const indicator = chip.querySelector('.mat-mdc-chip-primary-focus-indicator');
            const layer = chip.querySelector('.mat-mdc-chip-focus-overlay');
            const name = chip.querySelector('.mdc-evolution-chip__text-label')?.textContent?.trim() ?? '';
            const state = `${name}, ${chip.classList.contains('mdc-evolution-chip--selected') ? 'picked' : 'not picked'}`;
            expect(action).withContext(`${state}: the chip's primary action`).not.toBeNull();
            expect(indicator).withContext(`${state}: the chip's focus indicator`).not.toBeNull();
            expect(layer).withContext(`${state}: the chip's focus state layer`).not.toBeNull();
            if (!action || !indicator || !layer) continue;
            TestBed.inject(FocusMonitor).focusVia(action, 'keyboard');
            realFixture.detectChanges();
            expect(chip.classList).withContext(`${state}: focused by the keyboard`).toContain('cdk-keyboard-focused');
            expectIndicatorInEveryPalette(chip, state, { parts: { indicator, layer, layerPart: '' } });
          }
          expect(chips.map(chip => chip.classList.contains('mdc-evolution-chip--selected')))
            .withContext('receipt picked, statement not')
            .toEqual([true, false]);
        } finally {
          (document.activeElement as HTMLElement | null)?.blur();
          if (held instanceof HTMLElement && held !== document.body) held.focus();
          realFixture.detectChanges();
        }
      });

      for (const scheme of AUDIT_SCHEMES) {
        it(`finds nothing on the step in the ${scheme} scheme`, async () => {
          const step = uploadStep();
          expect(step?.querySelector('mat-chip-listbox')).withContext('the question is on the swept step').not.toBeNull();
          expect(step?.querySelectorAll('app-file-dropzone .file-item').length).withContext('both photos listed').toBe(2);
          expect(step?.querySelector('app-file-dropzone .error-banner')).withContext('the refusal stands').not.toBeNull();

          await withScheme(TestBed.inject(ThemeService), scheme, async () => {
            realFixture.detectChanges();
            expect(summarizeViolations(await runAxe(step!))).toEqual([]);
          });
        });

        it(`scores the words of the question, its hint, each row, Add more, the refusal, the previews' heading and Process for contrast in the ${scheme} scheme`, async () => {
          const step = uploadStep();
          expect(step).withContext('the upload step').toBeTruthy();
          if (!step) return;

          await withScheme(TestBed.inject(ThemeService), scheme, async () => {
            realFixture.detectChanges();
            await expectEachContrastScored(PICKED_PARTS.flatMap(part => {
              const nodes = [...step.querySelectorAll(part)];
              expect(nodes.length).withContext(`${part} is on the step`).toBeGreaterThan(0);
              return nodes.map((node, i) => [node, `${part} ${i + 1}`] as const);
            }));
          });
        });

        it(`scores the receipt-or-statement chips' labels for contrast with their focus-indicator spans hidden in the ${scheme} scheme`, async () => {
          await Promise.resolve();
          realFixture.detectChanges();
          const chips = [...(uploadStep()?.querySelectorAll<HTMLElement>('mat-chip-listbox mat-chip-option') ?? [])];
          const labels = chips.map(chip => chip.querySelector('.mdc-evolution-chip__text-label'));
          const spans = labels.map(label => label?.querySelector<HTMLElement>(':scope > .mat-mdc-chip-primary-focus-indicator') ?? null);
          expect(labels.map(label => label?.textContent?.trim()))
            .withContext('the two chips, receipt first')
            .toEqual(['import.imageKindReceipt', 'import.imageKindStatement']);
          expect(spans.map(span => span !== null))
            .withContext('each label holds the focus-indicator span axe finds over its words')
            .toEqual([true, true]);
          const targets = labels.map(label => label?.querySelector<HTMLElement>(':scope > .mat-mdc-chip-touch-target') ?? null);
          expect(targets.map(target => target !== null))
            .withContext('each label holds the 48px touch-target span Material 22.2 stands over its words')
            .toEqual([true, true]);
          const parts = labels.flatMap((label, i) => (label ? [[label, `chip ${i + 1}'s label`] as const] : []));
          const hidden = [...spans, ...targets].filter((span): span is HTMLElement => span !== null);

          await withScheme(TestBed.inject(ThemeService), scheme, async () => {
            realFixture.detectChanges();
            await withInlineStyle(hidden, 'display: none', () => expectEachContrastScored(parts));
          });
        });

        it(`keeps the previews' heading one level under the page's heading in the ${scheme} scheme`, async () => {
          expect(uploadStep()?.querySelector('.image-previews')).withContext('the previews stand').not.toBeNull();
          expect(uploadStep()?.querySelector('app-file-dropzone .title')).withContext('the zone\'s title is gone').toBeNull();

          await withScheme(TestBed.inject(ThemeService), scheme, async () => {
            realFixture.detectChanges();
            await expectHeadingsInOrder(realFixture.nativeElement as HTMLElement, 'the wizard');
          });
        });
      }
    });

    describe('a second press on the receipt-or-statement chip already picked', () => {
      const chips = () => [...(uploadStep()?.querySelectorAll<HTMLElement>('mat-chip-listbox mat-chip-option') ?? [])];
      const action = (chip: HTMLElement) => chip.querySelector<HTMLElement>('.mdc-evolution-chip__action--primary');

      /**
       * A key on the focused chip as the browser sends it. Material reads the
       * legacy keyCode, which a constructed event leaves at 0, and takes the
       * key itself (preventDefault), so no click follows.
       */
      function keyOn(target: HTMLElement, key: 'Enter' | ' ', keyCode: number): void {
        target.focus();
        const keydown = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
        Object.defineProperty(keydown, 'keyCode', { get: () => keyCode });
        target.dispatchEvent(keydown);
        expect(keydown.defaultPrevented).withContext(`the chip took ${key === ' ' ? 'Space' : key} itself`).toBeTrue();
      }

      const PRESSES: readonly (readonly [string, (target: HTMLElement) => void])[] = [
        ['a click', target => target.click()],
        ['Space', target => keyOn(target, ' ', 32)],
        ['Enter', target => keyOn(target, 'Enter', 13)],
      ];

      /** Photos dropped, and the listbox's value on its chips, which it writes a microtask after they render. */
      async function photosPicked(): Promise<void> {
        drop(photo('a.png'));
        await Promise.resolve();
        realFixture.detectChanges();
      }

      for (const [kind, index, hint] of [
        ['receipt', 0, 'import.imageKindReceiptHint'],
        ['statement', 1, 'import.imageKindStatementHint'],
      ] as const) {
        for (const [how, pressOn] of PRESSES) {
          it(`keeps ${kind} picked when ${how} lands on it again`, async () => {
            await photosPicked();
            const options = chips();
            expect(options.length).withContext('the two chips, receipt first').toBe(2);
            const [picked, other] = [options[index], options[1 - index]];
            const [pickedAction, otherAction] = [picked && action(picked), other && action(other)];
            expect(pickedAction && otherAction).withContext('each chip\'s option').toBeTruthy();
            if (!pickedAction || !otherAction) return;
            if (kind === 'statement') {
              pickedAction.click();
              realFixture.detectChanges();
            }

            const expectPicked = (when: string) => {
              expect(picked.classList).withContext(`${when}: the chip's fill and checkmark`).toContain('mdc-evolution-chip--selected');
              expect(pickedAction.getAttribute('aria-selected')).withContext(`${when}: picked, as heard`).toBe('true');
              expect(otherAction.getAttribute('aria-selected')).withContext(`${when}: the other chip`).toBe('false');
              expect(realFixture.componentInstance.imageKind()).withContext(`${when}: what the photos are read as`).toBe(kind);
              expect(uploadStep()?.querySelector('.image-kind-hint')?.textContent?.trim()).withContext(`${when}: the hint`).toBe(hint);
            };
            expectPicked('before the press');

            pressOn(pickedAction);
            realFixture.detectChanges();
            await Promise.resolve();
            realFixture.detectChanges();

            expectPicked(`after ${how}`);
          });
        }
      }
    });

    describe('what the import can do, over the steps', () => {
      const FEATURES = [
        'import.featureReceipts',
        'import.featureBankStatements',
        'import.featureAutoCategory',
        'import.featureDuplicateDetection',
      ] as const;
      const host = () => realFixture.nativeElement as HTMLElement;
      const list = () => host().querySelector<HTMLElement>('.features-list');
      const items = () => [...(list()?.querySelectorAll<HTMLElement>(':scope > li') ?? [])];
      const words = (item: HTMLElement) => item.querySelector<HTMLElement>(':scope > span');

      it('lists them as words, with nothing about them that a chip has', () => {
        expect(host().querySelectorAll('.mat-mdc-chip').length).withContext('no chip on the empty step').toBe(0);
        expect(list()?.tagName).withContext('a list').toBe('UL');
        expect(list()?.getAttribute('role')).withContext('a list to VoiceOver as well').toBe('list');
        expect(items().map(item => words(item)?.textContent?.trim())).withContext('the words, in order').toEqual([...FEATURES]);
        for (const [i, node] of [list(), ...items()].entries()) {
          if (!node) continue;
          const where = i === 0 ? 'the list' : `item ${i}`;
          const style = getComputedStyle(node);
          expect(style.backgroundColor).withContext(`${where}: no fill`).toBe('rgba(0, 0, 0, 0)');
          expect([style.borderTopWidth, style.borderRightWidth, style.borderBottomWidth, style.borderLeftWidth])
            .withContext(`${where}: no outline`)
            .toEqual(['0px', '0px', '0px', '0px']);
          expect(style.cursor).withContext(`${where}: no pointer`).toBe('auto');
        }
        for (const [i, item] of items().entries()) {
          expect(item.querySelector('mat-icon')?.getAttribute('aria-hidden')).withContext(`item ${i + 1}'s glyph`).toBe('true');
        }
      });

      it('paints the words in --text-muted at AA on the page, in the four palettes', () => {
        standOnThePage(host());
        expect(items().length).withContext('the four items').toBe(FEATURES.length);
        for (const { name, classes } of PALETTES) {
          inPalette(classes, () => {
            for (const [i, item] of items().entries()) {
              expectPainted(words(item), '--text-muted', `${name}: feature ${i + 1}`);
            }
          });
        }
      });

      const FIRST_SCREEN = 568 - 64 - 16 - 64;
      const ZONE_PADDING = 40;
      for (const locale of ['en', 'ja', 'tc'] as const) {
        it(`starts the upload area on a 320 x 568 phone's first screen, in ${locale}`, () => {
          const face = "Verdana, 'DejaVu Sans', sans-serif";
          host().style.cssText = `display: block; width: 288px; font-family: ${face}`;
          for (const token of ['--mat-sys-body-large-font', '--mat-sys-body-medium-font', '--mat-sys-label-large-font']) {
            host().style.setProperty(token, face);
          }
          const translations = TestBed.inject(TranslationService) as unknown as TranslationStub;
          mockTranslationService.t.and.callFake(catalogTranslator(locale));
          translations.currentLocale.set(locale);
          translations.translationsVersion.update(version => version + 1);
          realFixture.detectChanges();

          const wizard = host().querySelector('.import-wizard');
          const zone = host().querySelector('app-file-dropzone .dropzone');
          expect(wizard && zone).withContext('the wizard and its upload area').toBeTruthy();
          if (!wizard || !zone) return;
          expect(wizard.querySelector('h1')?.textContent?.trim())
            .withContext('the words are the catalog\'s')
            .toBe(catalogTranslator(locale)('import.title'));
          const top = zone.getBoundingClientRect().top - wizard.getBoundingClientRect().top;
          expect(top + ZONE_PADDING)
            .withContext(`the upload area's top, ${top}px under the wizard's, and its padding, against the first screen`)
            .toBeLessThanOrEqual(FIRST_SCREEN);
        });
      }
    });

    it('draws the zone\'s title and the previews\' heading as they were drawn as h3s', () => {
      const drawn = (heading: Element | null | undefined) => {
        expect(heading).withContext('the heading').toBeTruthy();
        if (!heading) return undefined;
        const style = getComputedStyle(heading);
        return {
          fontSize: style.fontSize,
          fontWeight: style.fontWeight,
          lineHeight: style.lineHeight,
          margin: [style.marginTop, style.marginRight, style.marginBottom, style.marginLeft].join(' '),
        };
      };

      expect(drawn(uploadStep()?.querySelector('app-file-dropzone .title')))
        .withContext('the zone\'s title')
        .toEqual({ fontSize: '18px', fontWeight: '600', lineHeight: '27px', margin: '0px 0px 0px 0px' });

      drop(photo('a.png'), photo('b.png'));

      expect(drawn(uploadStep()?.querySelector('.image-previews h2')))
        .withContext('the previews\' heading')
        .toEqual({ fontSize: '14px', fontWeight: '500', lineHeight: '21px', margin: '0px 0px 12px 0px' });
    });

    describe('the review step\'s body, under the axe sweep', () => {
      /** Each notice and hint, and the paragraphs it holds its words in. */
      const NOTICES_AND_HINTS = [
        ['.incomplete-notice', '.incomplete-notice p'],
        ['.truncated-notice', '.truncated-notice p'],
        ['.dates-hint', '.dates-hint'],
        ['.rows-hint', '.rows-hint'],
      ] as const;

      /**
       * What else holds words on the step, apart from any glyph beside them:
       * the header, the duplicate warning's title and Back's label. Continue
       * is held disabled here (a date and a row are owed), so axe, as WCAG
       * 1.4.3 does, leaves its contrast out.
       */
      const OTHER_WORDS = [
        '.review-header h2',
        '.review-header p',
        'app-duplicate-warning mat-panel-title span',
        '.step-actions button:not(.action-button) .mdc-button__label',
      ] as const;

      /**
       * The review step with both notices, the warning and both hints on it,
       * selected. Material hides a step that is not selected, and the linear
       * stepper refuses a move past an incomplete step without a word, so the
       * signals are rendered before the move and the move is checked.
       */
      function landReviewStep(): HTMLElement | null {
        standOnThePage(realFixture.nativeElement as HTMLElement);
        const real = realFixture.componentInstance;
        real.selectedFiles.set([photo('r.png')]);
        real.receiptRowIds.set(new Set(['dated']));
        real.extractedTransactions.set([
          { ...mockTransactions[0], id: 'dated', dateAssumed: true },
          { ...mockTransactions[0], id: 'unfilled', description: '' },
          { ...mockTransactions[1], id: 'skipped', isDuplicate: true, selected: false },
        ]);
        real.duplicateChecks.set([{
          transactionId: 'skipped', isDuplicate: true, matchType: 'exact', existingTransactionId: 'stored-skipped', confidence: 1,
        }]);
        real.answerIncomplete.set(true);
        real.pagesTruncated.set({ read: 15, total: 40, others: 1 });
        realFixture.detectChanges();
        real.stepper.selectedIndex = 2;
        realFixture.detectChanges();
        expect(real.stepper.selectedIndex).withContext('the review step is selected').toBe(2);

        const step = (realFixture.nativeElement as HTMLElement).querySelector<HTMLElement>('.review-step');
        expect(step).withContext('the review step').toBeTruthy();
        if (!step) return null;
        for (const [part] of NOTICES_AND_HINTS) {
          expect(step.querySelector(part)).withContext(`${part} is on the swept step`).toBeTruthy();
        }
        expect(step.querySelectorAll('.truncated-notice p').length).withContext('the part read, and the others').toBe(2);
        expect(step.querySelector('app-duplicate-warning .duplicate-warning')).withContext('the warning').toBeTruthy();
        const actions = [...step.querySelectorAll('.step-actions button')]
          .map(b => b.textContent?.replace(/\s+/g, ' ').trim());
        expect(actions).withContext('Back and Continue').toEqual(['arrow_back common.back', 'common.continue 2']);
        return step;
      }

      for (const scheme of AUDIT_SCHEMES) {
        it(`finds nothing on the step in the ${scheme} scheme`, async () => {
          const step = landReviewStep();
          if (!step) return;

          await withScheme(TestBed.inject(ThemeService), scheme, async () => {
            realFixture.detectChanges();
            await withEveryCardShown(step, async () => {
              expect(summarizeViolations(await runAxe(step))).toEqual([]);
            });
          });
        });

        it(`scores the words of the header, each notice and hint (in --text-secondary at AA), the duplicate warning and Back for contrast in the ${scheme} scheme`, async () => {
          const step = landReviewStep();
          if (!step) return;

          await withScheme(TestBed.inject(ThemeService), scheme, async () => {
            realFixture.detectChanges();
            await withEveryCardShown(step, async () => {
              const parts: ContrastPart[] = [];
              for (const [part, words] of NOTICES_AND_HINTS) {
                const paragraphs = [...step.querySelectorAll(words)];
                expect(paragraphs.length).withContext(`${words} is on the step`).toBeGreaterThan(0);
                for (const [i, paragraph] of paragraphs.entries()) {
                  const label = `${scheme} ${part}, paragraph ${i + 1}`;
                  parts.push([paragraph, label]);
                  expectPainted(paragraph, '--text-secondary', label);
                }
              }
              for (const words of OTHER_WORDS) {
                const nodes = [...step.querySelectorAll(words)];
                expect(nodes.length).withContext(`${words} is on the step`).toBeGreaterThan(0);
                parts.push(...nodes.map((node, i) => [node, `${scheme} ${words} ${i + 1}`] as const));
              }
              await expectEachContrastScored(parts);
            });
          });
        });
      }
    });

    describe("the summary's signed figure, as its card narrows", () => {
      const FACE = "Verdana, 'DejaVu Sans', sans-serif";
      const FLOOR_PX = 12;
      const WIDEST_PX = 420;
      const STEP_PX = 8;

      /** A figure per language, formatted the way the account's own formatter writes it there. */
      const FIGURES = {
        en: { intl: 'en-CA', currency: 'USD', amount: 52.5 },
        ja: { intl: 'ja-JP', currency: 'JPY', amount: 123456 },
        tc: { intl: 'zh-TW', currency: 'TWD', amount: 9316 },
      } as const;

      const host = () => realFixture.nativeElement as HTMLElement;

      /** The confirm step in `locale`'s words, one expense row on it, its figure written by `Intl` for that language. */
      function confirmIn(locale: keyof typeof FIGURES): HTMLElement {
        const { intl, currency, amount } = FIGURES[locale];
        const translations = TestBed.inject(TranslationService) as unknown as TranslationStub;
        mockTranslationService.t.and.callFake(catalogTranslator(locale));
        translations.currentLocale.set(locale);
        translations.translationsVersion.update(version => version + 1);
        (TestBed.inject(CurrencyService) as unknown as { formatCurrency: (a: number, c: string) => string }).formatCurrency =
          (a: number, c: string) => new Intl.NumberFormat(intl, { style: 'currency', currency: c }).format(a);

        host().style.fontFamily = FACE;
        for (const token of ['--mat-sys-body-large-font', '--mat-sys-body-medium-font', '--mat-sys-body-small-font', '--mat-sys-label-large-font']) {
          host().style.setProperty(token, FACE);
        }

        const real = realFixture.componentInstance;
        real.extractedTransactions.set([{ ...mockTransactions[0], id: 'lunch', type: 'expense', currency, amount }]);
        const stepper = real.stepper;
        stepper.linear = false;
        stepper.selectedIndex = 3;
        realFixture.detectChanges();

        const card = host().querySelector<HTMLElement>('.confirm-step .expense-card');
        expect(card).withContext('the expense card').not.toBeNull();
        return card!;
      }

      /** Marks the card's figure for the directive and runs its pass now, as a resize would on the next frame. */
      function fit(value: HTMLElement): void {
        const directive = realFixture.debugElement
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
        it(`keeps the figure on one line inside its card, its sign beside its first character, at every width above the floor, in ${locale}`, () => {
          const card = confirmIn(locale);
          const value = card.querySelector<HTMLElement>('.card-value');
          const content = card.querySelector<HTMLElement>('.card-content');
          expect(value && content).withContext('the figure and its column').toBeTruthy();
          if (!value || !content) return;

          const { intl, currency, amount } = FIGURES[locale];
          const figure = new Intl.NumberFormat(intl, { style: 'currency', currency }).format(amount);
          expect(value.textContent?.trim()).withContext('the figure, signed and joined').toBe(`-\u2060${figure}`);

          let scaledAt: number | null = null;
          let floorAt: number | null = null;
          for (let width = WIDEST_PX; width >= 2 * STEP_PX; width -= STEP_PX) {
            card.style.width = `${width}px`;
            fit(value);

            const fontPx = parseFloat(getComputedStyle(value).fontSize);
            if (fontPx <= FLOOR_PX) {
              floorAt = width;
              break;
            }
            if (scaledAt === null && value.style.fontSize) scaledAt = width;

            const at = `${locale} at ${width}px, ${fontPx}px type`;
            expect(textLines(value)).withContext(`${at}: one line`).toBe(1);
            const range = document.createRange();
            range.selectNodeContents(value);
            const text = range.getBoundingClientRect();
            const column = content.getBoundingClientRect();
            expect(text.right).withContext(`${at}: the figure ends inside its column`).toBeLessThanOrEqual(column.right + 1);
            expect(text.left).withContext(`${at}: the figure starts inside its column`).toBeGreaterThanOrEqual(column.left - 1);
            expect(value.scrollWidth).withContext(`${at}: nothing past the figure's own box`).toBeLessThanOrEqual(value.clientWidth + 1);
            expect(value.textContent?.trim().startsWith('-\u2060')).withContext(`${at}: the sign joined to the figure`).toBeTrue();
          }

          expect(scaledAt).withContext(`${locale}: the figure scaled down before the floor`).not.toBeNull();
          expect(floorAt).withContext(`${locale}: the directive reached its floor as the card narrowed`).not.toBeNull();
        });
      }

      it("reads a side's two currency lines at one size, the size its longer line needs, when only the shorter line's pass runs, in tc", () => {
        const card = confirmIn('tc');
        realFixture.componentInstance.extractedTransactions.set([
          { ...mockTransactions[0], id: 'small', type: 'expense', currency: 'EUR', amount: 12 },
          { ...mockTransactions[0], id: 'large', type: 'expense', currency: 'USD', amount: 1234567.89 },
        ]);
        realFixture.detectChanges();
        const [short, long] = Array.from(card.querySelectorAll<HTMLElement>('.card-value'));
        expect(long.textContent!.trim().length).toBeGreaterThan(short.textContent!.trim().length);
        let shrunkAt: number | null = null;

        for (let width = WIDEST_PX; width >= 2 * STEP_PX; width -= STEP_PX) {
          card.style.width = `${width}px`;
          fit(short);
          const sizes = [short, long].map(value => parseFloat(getComputedStyle(value).fontSize));
          expect(sizes[0]).withContext(`at ${width}px: the short line at the long line's size`).toBe(sizes[1]);
          if (long.style.fontSize && sizes[1] > FLOOR_PX) shrunkAt ??= width;
          if (sizes[1] <= FLOOR_PX) break;
        }

        expect(shrunkAt).withContext('a width where the long line was fitted above the floor, and the short one with it').not.toBeNull();
      });
    });

    describe('colours, as painted', () => {
      const THEMES = ['light', 'dark'] as const;
      const el = () => realFixture.nativeElement as HTMLElement;
      const part = (selector: string) => el().querySelector(selector) as HTMLElement | null;

      const merged = (id: string): CategorizedImportTransaction => ({
        ...mockTransactions[0],
        id,
        imageMetadata: {
          imageIndex: 0, imageId: 'image_0', confidenceScore: 0.9,
          receiptId: 1, wasMerged: true, mergedFromImages: [0, 1],
        },
      });

      /** A batch that puts every summary card and the multi-image banner on screen. */
      function landEveryCard(): void {
        const real = realFixture.componentInstance;
        real.multiImageMetadata.set({ totalImages: 2 });
        real.receiptRowIds.set(new Set(['dated']));
        real.extractedTransactions.set([
          merged('merged'),
          { ...mockTransactions[1], id: 'skipped', isDuplicate: true, selected: false },
          { ...mockTransactions[0], id: 'dated', dateAssumed: true },
          { ...mockTransactions[0], id: 'unfilled', description: '' },
        ]);
        realFixture.detectChanges();
      }

      /** The stepper's steps, by the index each is shown at. */
      const STEP = { processing: 1, review: 2, confirm: 3 } as const;

      /**
       * Shows the step at `index`, with the stepper free to jump to it, as
       * the camera's hand-off has it. Only the step shown is drawn: another
       * step's content computes its colours all the same, and a reading of
       * it would hold words nobody sees.
       */
      function showStep(index: number): void {
        const stepper = realFixture.componentInstance.stepper;
        stepper.linear = false;
        stepper.selectedIndex = index;
        realFixture.detectChanges();
      }

      beforeEach(() => {
        standOnThePage(realFixture.nativeElement as HTMLElement);
      });

      it('paints each kind of failure in its own token, the icon at 3:1 or better on the page, in both themes', () => {
        showStep(STEP.processing);
        const kinds: readonly (readonly [AIErrorInfo['type'], string])[] = [
          ['quota', '--color-warning-text'],
          ['server', '--color-error-text'],
          ['rate_limit', '--color-warning-text'],
          ['timeout', '--color-warning-text'],
          ['incomplete', '--color-warning-text'],
          ['auth', '--color-error'],
          ['no_provider', '--color-warning-text'],
          ['network', '--color-info'],
          ['unknown', '--color-error'],
        ];
        const real = realFixture.componentInstance;
        real.processingError.set('the provider refused');

        for (const [kind, token] of kinds) {
          real.processingErrorType.set(kind);
          realFixture.detectChanges();
          for (const theme of THEMES) {
            withTheme(theme, () => {
              expectPainted(part(`.error-card.error-${kind} .error-icon`), token, `${theme} ${kind} icon`, 3);
            });
          }
        }
      });

      it("reads an upcoming step's number at AA on its circle, in both themes", () => {
        const upcoming = part('.modern-stepper .mat-step-icon-state-number:not(.mat-step-icon-selected) .mat-step-icon-content');

        for (const theme of THEMES) {
          withTheme(theme, () => {
            expectPainted(upcoming, '--text-muted', `${theme} upcoming step number`);
          });
        }
      });

      it("draws an upcoming step's circle apart from the page, by its fill or its edge, in both themes", () => {
        const circle = part('.modern-stepper .mat-step-icon-state-number:not(.mat-step-icon-selected)');

        for (const theme of THEMES) {
          withTheme(theme, () => {
            expect(circle).withContext(`${theme} upcoming circle`).toBeTruthy();
            if (!circle) return;
            settleAnimations(document);
            const page = paintedBackground(el());
            const shadow = getComputedStyle(circle).boxShadow;
            const edge = shadow.includes('inset') ? /^(?:rgba?|color)\([^)]*\)/.exec(shadow) : null;
            const tones = [paintedBackground(circle)];
            if (edge) {
              const [r, g, b] = channels(edge[0]).rgb.map(Math.round);
              tones.push([r, g, b]);
            }
            expect(Math.max(...tones.map(tone => ratio(tone, page))))
              .withContext(`${theme} the circle against the page`)
              .toBeGreaterThanOrEqual(1.3);
          });
        }
      });

      it('centres Continue under the count it follows, as the title and the line above it are', () => {
        const real = realFixture.componentInstance;
        real.extractedTransactions.set([{ ...mockTransactions[0], id: 'found' }]);
        showStep(STEP.processing);
        settleAnimations(document);

        const card = part('.success-card')!;
        const middle = (target: Element) => {
          const box = target.getBoundingClientRect();
          return (box.left + box.right) / 2;
        };

        expect(card).withContext('the success card').toBeTruthy();
        expect(middle(card.querySelector('.action-button')!))
          .withContext("Continue's middle against the card's, px")
          .toBeCloseTo(middle(card), 0);
        expect(middle(card.querySelector('.success-title')!))
          .withContext("the title's middle against the card's, px")
          .toBeCloseTo(middle(card), 0);
      });

      it('shows a missing provider its own title and hint, with the way to Settings and no Try Again', () => {
        showStep(STEP.processing);
        const real = realFixture.componentInstance;
        real.processingError.set('No AI provider is configured.');
        real.processingErrorKey.set('import.errorNoProvider');
        real.processingErrorType.set('no_provider');
        real.processingErrorRetryable.set(false);
        realFixture.detectChanges();

        const card = part('.error-card.error-no_provider')!;
        const buttons = Array.from(card.querySelectorAll('.error-actions button'), button => button.textContent!);

        expect(card.querySelector('.error-icon')!.textContent!.trim()).toBe('key_off');
        expect(card.querySelector('.error-title')!.textContent).toContain('import.errorTitleNoProvider');
        expect(card.querySelector('.error-message')!.textContent).toContain('import.errorNoProvider');
        expect(card.querySelector('.error-hint')!.textContent).toContain('import.errorHintNoProvider');
        expect(buttons.some(text => text.includes('import.goToSettings'))).withContext('Go to Settings').toBeTrue();
        expect(buttons.some(text => text.includes('common.tryAgain'))).withContext('Try Again').toBeFalse();
      });

      it('still shows a refused key the key title, the key hint and the way to Settings', () => {
        showStep(STEP.processing);
        const real = realFixture.componentInstance;
        real.processingError.set('401 Unauthorized');
        real.processingErrorKey.set(null);
        real.processingErrorType.set('auth');
        realFixture.detectChanges();

        const card = part('.error-card.error-auth')!;

        expect(card.querySelector('.error-title')!.textContent).toContain('import.errorTitleAuth');
        expect(card.querySelector('.error-hint')!.textContent).toContain('import.errorHintAuth');
        expect(Array.from(card.querySelectorAll('.error-actions button'), button => button.textContent!)
          .some(text => text.includes('import.goToSettings'))).toBeTrue();
      });

      it('reads the hint under a failure in --text-secondary at AA, in both themes', () => {
        showStep(STEP.processing);
        const real = realFixture.componentInstance;
        real.processingError.set('slow down');
        real.processingErrorType.set('rate_limit');
        realFixture.detectChanges();

        for (const theme of THEMES) {
          withTheme(theme, () => {
            expectPainted(part('.error-card .error-hint'), '--text-secondary', `${theme} hint`);
          });
        }
      });

      it('paints each summary card in its token, the icon at 3:1 on its tile and the figure at AA on the card, in both themes', () => {
        landEveryCard();
        showStep(STEP.confirm);
        const cards: readonly (readonly [string, string, string])[] = [
          ['.transactions-card', '--text-primary', '--color-primary'],
          ['.income-card', '--color-income-text', '--color-income-text'],
          ['.expense-card', '--color-expense-text', '--color-expense-text'],
          ['.skipped-card', '--color-warning-text', '--color-warning-text'],
          ['.dates-card', '--color-warning-text', '--color-warning-text'],
          ['.rows-card', '--color-warning-text', '--color-warning-text'],
          ['.multi-image-card', '--text-primary', '--color-ai'],
          ['.merged-card', '--text-primary', '--color-info'],
        ];

        for (const theme of THEMES) {
          withTheme(theme, () => {
            for (const [card, figure, icon] of cards) {
              expectPainted(part(`${card} .card-value`), figure, `${theme} ${card} figure`);
              expectPainted(part(`${card} mat-icon`), icon, `${theme} ${card} icon`, 3);
            }
          });
        }
      });

      it('names the merged items on a badge in --text-primary on --color-info-light, at AA, in both themes', () => {
        showStep(STEP.processing);
        landEveryCard();
        const banner = part('.success-card .multi-image-info');
        const badge = banner?.querySelector('.merged-badge') as HTMLElement | null;

        for (const theme of THEMES) {
          withTheme(theme, () => {
            expect(badge).withContext(`${theme} the badge`).toBeTruthy();
            settleAnimations(document);
            expect(getComputedStyle(badge!).backgroundColor)
              .withContext(`${theme} badge fill`)
              .toBe(tokenValue('--color-info-light', 'background-color'));
            expectPainted(badge, '--text-primary', `${theme} badge`);
            expectPainted(banner!.querySelector('mat-icon'), '--color-ai', `${theme} banner icon`, 3);
            expectPainted(banner!.querySelector('span'), '--text-primary', `${theme} banner text`);
          });
        }
      });

      it('paints each finished step in --color-success-text, its label at AA and its glyph at 3:1 on the step, in both themes', () => {
        showStep(STEP.processing);
        mockImportService.isProcessing.set(true);
        mockImportService.processingProgress.set(100);
        realFixture.detectChanges();
        const steps = Array.from(el().querySelectorAll('.processing-steps .step-indicator.complete')) as HTMLElement[];
        expect(steps.length).withContext('every step finished').toBe(3);

        for (const theme of THEMES) {
          withTheme(theme, () => {
            settleAnimations(document);
            steps.forEach((step, i) => {
              expectPainted(step.querySelector('span'), '--color-success-text', `${theme} step ${i + 1} label`);
              expectPainted(step.querySelector('mat-icon'), '--color-success-text', `${theme} step ${i + 1} icon`, 3);
            });
          });
        }
      });

      it('paints the step under way in --color-primary-text, its label at AA and its glyph at 3:1 on the step, in both themes', () => {
        showStep(STEP.processing);
        mockImportService.isProcessing.set(true);
        mockImportService.processingProgress.set(40);
        realFixture.detectChanges();
        const steps = Array.from(
          el().querySelectorAll('.processing-steps .step-indicator.active:not(.complete)')
        ) as HTMLElement[];
        expect(steps.length).withContext('one step under way').toBe(1);

        for (const theme of THEMES) {
          withTheme(theme, () => {
            settleAnimations(document);
            expectPainted(steps[0].querySelector('span'), '--color-primary-text', `${theme} step under way label`);
            expectPainted(steps[0].querySelector('mat-icon'), '--color-primary-text', `${theme} step under way icon`, 3);
          });
        }
      });

      it('paints the success glyph in --color-success-text at 3:1 or better on the page, in both themes', () => {
        showStep(STEP.processing);
        realFixture.componentInstance.extractedTransactions.set([{ ...mockTransactions[0] }]);
        realFixture.detectChanges();

        for (const theme of THEMES) {
          withTheme(theme, () => {
            settleAnimations(document);
            expectPainted(part('.success-card .success-icon'), '--color-success-text', `${theme} success icon`, 3);
          });
        }
      });

      it('paints the cut-off notice\'s glyph in --color-warning-text at 3:1 or better on the notice, in both themes', () => {
        showStep(STEP.review);
        realFixture.componentInstance.answerIncomplete.set(true);
        realFixture.detectChanges();

        for (const theme of THEMES) {
          withTheme(theme, () => {
            expectPainted(part('.incomplete-notice .incomplete-icon'), '--color-warning-text', `${theme} cut-off icon`, 3);
          });
        }
      });

      it('holds a thumbnail caption at AA over a white receipt, on a veil of at least 0.6, in both themes', () => {
        realFixture.componentInstance.imagePreviewUrls.set([{ name: 'receipt-0001.png', url: '' }]);
        realFixture.detectChanges();
        const item = part('.preview-item') as HTMLElement;
        const caption = part('.preview-name') as HTMLElement;
        item.style.background = 'rgb(255, 255, 255)';

        for (const theme of THEMES) {
          withTheme(theme, () => {
            const veil = channels(getComputedStyle(caption).backgroundColor);
            expect(veil.rgb).withContext(`${theme} the veil is black`).toEqual([0, 0, 0]);
            expect(veil.alpha).withContext(`${theme} the veil's strength`).toBeGreaterThanOrEqual(0.6);
            expect(ratio(paintedColor(caption), paintedBackground(caption)))
              .withContext(`${theme} caption over white paper`)
              .toBeGreaterThanOrEqual(4.5);
          });
        }
      });

      it('tints the count on Continue with the label\'s own colour, the count at AA on it, in both themes', () => {
        const real = realFixture.componentInstance;
        real.extractedTransactions.set([{ ...mockTransactions[0] }, { ...mockTransactions[1] }]);
        realFixture.detectChanges();
        const badge = part('.count-badge') as HTMLElement;

        for (const theme of THEMES) {
          withTheme(theme, () => {
            settleAnimations(document);
            const label = channels(getComputedStyle(badge).color);
            const tint = channels(getComputedStyle(badge).backgroundColor);
            tint.rgb.forEach((channel, i) =>
              expect(channel).withContext(`${theme} tint channel ${i}`).toBeCloseTo(label.rgb[i], 0)
            );
            expect(tint.alpha).withContext(`${theme} tint strength`).toBeCloseTo(0.12, 2);
            expect(ratio(paintedColor(badge), paintedBackground(badge)))
              .withContext(`${theme} count on its tint`)
              .toBeGreaterThanOrEqual(4.5);
          });
        }
      });
    });
  });
});
