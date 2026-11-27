import { ComponentFixture, TestBed, fakeAsync, flushMicrotasks, tick } from '@angular/core/testing';
import { BehaviorSubject, of, EMPTY } from 'rxjs';
import { ErrorHandler, NO_ERRORS_SCHEMA, signal } from '@angular/core';
import { ActivatedRoute, ParamMap, Router, convertToParamMap } from '@angular/router';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatStepper } from '@angular/material/stepper';
import { FocusMonitor } from '@angular/cdk/a11y';
import { provideNativeDateAdapter } from '@angular/material/core';
import { By } from '@angular/platform-browser';

import { ImportWizardComponent } from './import-wizard.component';
import { FileDropzoneComponent } from '../file-dropzone/file-dropzone.component';
import { withEveryCardShown } from '../transaction-preview-table/transaction-preview-table.testing';
import { AIImportService, AI_QUEUED_OFFLINE, IMPORT_NOT_STARTED, IMPORT_READBACK_FAILED } from '../../../../core/services/ai-import.service';
import { DuplicateDetectionService } from '../../../../core/services/duplicate-detection.service';
import { CategoryService } from '../../../../core/services/category.service';
import { TranslationService } from '../../../../core/services/translation.service';
import { AnnouncerService } from '../../../../core/services/announcer.service';
import { Category, CategorizedImportTransaction, DuplicateCheck, ImportHistory, ImportResult, ProcessingStep } from '../../../../models';
import { NotificationService } from '../../../../core/services/notification.service';
import { AnalyticsService } from '../../../../core/services/analytics.service';
import { ConsumedShares, ShareIntakeService } from '../../../../core/services/share-intake.service';
import { ReceiptAttempt, ReceiptAttemptService } from '../../../../core/services/receipt-attempt.service';
import { CurrencyService } from '../../../../core/services/currency.service';
import { AuthService } from '../../../../core/services/auth.service';
import {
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
  styleRules,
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
  holdsShownWords,
  createTranslationStub,
  echoKey,
  echoTranslation,
  type TranslationStub,
  type Translator,
} from '../../../../core/services/testing';
import { ThemeService } from '../../../../core/services/theme.service';
import { blankImportRow, joinSentences, splitImportRow } from '../../../../core/utils/import-review.utils';
import { AI_QUEUE_WRITE_FAILED, AI_QUEUE_WRITE_PARTIAL } from '../../../../core/utils/ai-error.utils';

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

  const photo = (name: string) => new File(['x'], name, { type: 'image/png' });

  beforeEach(async () => {
    mockImportService = jasmine.createSpyObj('AIImportService', ['importFromFile', 'importFromMultipleImages', 'importFromStatementImages', 'confirmImport', 'parseAIError', 'tagVocabulary', 'baseCurrency'], {
      isProcessing: signal(false),
      processingStep: signal(null),
      processingProgress: signal(0),
      processingRow: signal(null)
    });
    // Per-path results carry the pair the real service reports; a shared
    // csv-shaped fixture here is what let the confirm step's hardcoded
    // 'csv'/'generic_csv' pass unnoticed.
    mockImportService.importFromFile.and.returnValue(Promise.resolve(mockImportResult));
    mockImportService.importFromMultipleImages.and.returnValue(Promise.resolve({
      ...mockImportResult, source: 'image' as const, fileType: 'receipt_image' as const
    }));
    mockImportService.importFromStatementImages.and.returnValue(Promise.resolve({
      ...mockImportResult, source: 'image' as const, fileType: 'screenshot' as const
    }));
    // Resolved, never bare: the refresh below is a void-ed `.then`, and a bare
    // spy answers undefined, which throws inside a promise nobody is holding.
    mockImportService.tagVocabulary.and.resolveTo([]);
    // Read once, in a field initializer, so it has to answer before the
    // component is constructed rather than at the first template read.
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
    mockRouter = jasmine.createSpyObj('Router', ['navigate'], { events: EMPTY });
    // Resolved, never bare: every exit after a confirm leaves without awaiting
    // the navigation and catches a failed one, and a bare spy answers
    // undefined, which has no `.catch` to call.
    mockRouter.navigate.and.resolveTo(true);
    mockDuplicateService = jasmine.createSpyObj('DuplicateDetectionService', [
      'findWithinBatchDuplicates',
      'checkDuplicates',
    ]);
    mockDuplicateService.findWithinBatchDuplicates.and.returnValue([]);
    // Resolved, never bare: a bare spy method answers undefined, which the
    // re-check's try/catch lets through, and the merge behind it would then
    // throw inside a void-ed promise. Window never hears that rejection under
    // zone.js: from the component's zone it comes out of NgZone.onError, which
    // TestBed rethrows as a global error Jasmine pins on whichever spec
    // happens to be running. Empty, it applies to no row and returns before
    // the batch pass, so a case that needs the pass answers one check per
    // row, as the service does.
    mockDuplicateService.checkDuplicates.and.resolveTo([]);

    mockShareIntake = jasmine.createSpyObj('ShareIntakeService', ['consumeAll']);
    mockShareIntake.consumeAll.and.resolveTo({ accepted: [], refused: [] });
    attempts = attemptStub();
    analytics = jasmine.createSpyObj<AnalyticsService>('AnalyticsService', ['trackReceiptConfirm']);
    // The stream and the snapshot read one subject, as the router's own two
    // do: a case moves the URL with params$.next and never swaps either.
    params$ = new BehaviorSubject(convertToParamMap({}));
    routeStub = { queryParamMap: params$, snapshot: { get queryParamMap() { return params$.value; } } };

    await TestBed.configureTestingModule({
      imports: [ImportWizardComponent],
      providers: [
        { provide: NotificationService, useValue: notifications },
        { provide: AIImportService, useValue: mockImportService },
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
        // The real one is root-provided and fetches rates from its
        // constructor. The code-and-figure shape is what the assertions read:
        // the app's own formatter is the thing under test only in that it is
        // asked once per currency.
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
      // Identity is all this file can show: its template is the stub above.
      // The confirm step actually rendering these is the emulator case in
      // import-wizard.smoke.spec.ts.
      expect(component.processingRow).toBe(mockImportService.processingRow);
      expect(component.processingProgress).toBe(mockImportService.processingProgress);
    });
  });

  describe('processingStepText', () => {
    // The fake TranslationService echoes the key it was handed, so every
    // reading below is the key the step resolved to and never the sentence:
    // which line each step reads is this file's to pin, the wording is the
    // catalogs'.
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
    // Arriving from a share is a fresh load: the wizard the outer beforeEach
    // made on a plain visit goes first, so only the new one hears the params.
    function arriveWith(params: Record<string, string>): void {
      fixture.destroy();
      params$.next(convertToParamMap(params));
      fixture = TestBed.createComponent(ImportWizardComponent);
      component = fixture.componentInstance;
      fixture.detectChanges();
    }

    // PIN: passes before the fix, and has to keep passing after it. The
    // template here renders no zone, so the shared files are selected
    // straight. Mutation run and seen failing: that branch returning without
    // selecting them.
    it('consumes shared files when arriving from a share, selecting them straight where no upload area renders', fakeAsync(() => {
      const shared = [photo('shared.png')];
      mockShareIntake.consumeAll.and.resolveTo({ accepted: shared, refused: [] });

      arriveWith({ source: 'share' });
      tick();

      expect(mockShareIntake.consumeAll).toHaveBeenCalled();
      expect(component.selectedFiles()).toEqual(shared);
    }));

    it('leaves the stash alone on a plain visit', () => {
      expect(mockShareIntake.consumeAll).not.toHaveBeenCalled();
    });

    // The flags name something to do once: left on the URL, a reload or Back
    // reads them again — a second drain of an emptied stash, or the same
    // notice raised over a share that is long gone.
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
      // The share-target worker's redirect when stashing the POST threw.
      arriveWith({ source: 'share', error: '1' });
      tick();

      expect(notifications.error).toHaveBeenCalledOnceWith('import.shareLost');
      expectFlagsStripped();
      // Anything an earlier share left in the stash is still picked up.
      expect(mockShareIntake.consumeAll).toHaveBeenCalled();
    }));

    it('leaves the URL alone on a plain visit', () => {
      // The outer beforeEach ran ngOnInit over a route with no params.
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

    // The router reuses an open wizard: a share made while it is up reaches
    // it as new params on the same route, not as a fresh load.
    it('drains a share made while the wizard is already open', fakeAsync(() => {
      const shared = photo('shared.png');
      mockShareIntake.consumeAll.and.resolveTo({ accepted: [shared], refused: [] });

      params$.next(convertToParamMap({ source: 'share' }));
      tick();

      expect(mockShareIntake.consumeAll).toHaveBeenCalled();
      expect(component.selectedFiles().length).withContext('the selection').toBe(1);
      expect(component.selectedFiles()[0]).withContext('the selected file').toBe(shared);
    }));

    // A second drain started while the first awaits would read the stash
    // before the first had emptied it.
    it('drains one share at a time', fakeAsync(() => {
      const answer = holdConsumeAll();

      arriveWith({ source: 'share' });
      params$.next(convertToParamMap({}));
      params$.next(convertToParamMap({ source: 'share' }));

      expect(mockShareIntake.consumeAll).withContext('while the first drain waits').toHaveBeenCalledTimes(1);

      answer({ accepted: [], refused: [] });
      tick();

      expect(mockShareIntake.consumeAll).withContext('once the first drain answered').toHaveBeenCalledTimes(2);
    }));

    // One stream hears every share a reused wizard is sent: a drain that
    // throws is reported, and must not end it for the shares after.
    it('drains the next share after one whose drain threw', fakeAsync(() => {
      const reported = spyOn(TestBed.inject(ErrorHandler), 'handleError');
      const failure = new Error('select failed');
      const select = spyOn(component, 'onFilesSelected').and.throwError(failure);
      const shared = photo('shared.png');
      mockShareIntake.consumeAll.and.resolveTo({ accepted: [shared], refused: [] });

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

    // PIN: passes before the fix, and has to keep passing after it. Taking
    // the flags off the URL is a navigation of its own, and the params it
    // leaves are no share. Mutation run and seen failing: the filter dropped.
    it('ignores the params the strip leaves behind', fakeAsync(() => {
      arriveWith({ source: 'share' });
      params$.next(convertToParamMap({}));
      tick();

      expect(mockShareIntake.consumeAll).toHaveBeenCalledTimes(1);
    }));
  });

  describe('shared images with a generic mime type', () => {
    // The shape the iOS share pipeline used to deliver: real image bytes,
    // application/octet-stream label. The extension is what says image.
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
      // The outcome used to be computed from the running row total, so a CSV
      // that parsed made an image that read nothing report ok.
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

      // One handle; the service's guard makes the second settle a no-op.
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
    // #430: a native `disabled` Continue eats the click, so the button stays
    // clickable (disabledInteractive) and every press reaches here. Which of
    // the two things a press can do is all this suite can pin — that
    // `disabledInteractive` itself renders `aria-disabled` and that a held
    // press actually moves focus into the card is the smoke suite's case,
    // the same split `reviewComplete` above draws.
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
      // Nothing selected: reviewComplete() is false.

      component.onReviewContinue();

      expect(table.revealFirstBlocking).toHaveBeenCalled();
      expect(stepper.next).not.toHaveBeenCalled();
    });

    // reviewComplete() reads selectedCount(), which is live off
    // extractedTransactions() — the row set a deselect-all leaves in place.
    // A press here must not advance just because rows exist.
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
    // Only a receipt reader's rows are asked about their date, and the set
    // is per row: one dropzone pick can put a photo and a CSV in the same
    // batch, and the CSV's historical rows are never a question. Whether
    // Continue and Import actually hold is a DOM matter for the smoke spec;
    // this suite overrides the template with a bare div.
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
      // That door only ever carries receipts.
      history.replaceState({ importResult: receiptResult(), fromCamera: true }, '');
      try {
        const cameraFixture = TestBed.createComponent(ImportWizardComponent);
        cameraFixture.detectChanges();
        // ngAfterViewInit defers the hand-off by a macrotask.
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
      // Every row of a statement is dated in the past by nature; asking
      // about each one would train the reviewer to answer without looking.
      // The set is rebuilt per batch, so the receipt batch this re-pick
      // replaces does not leave its ids behind.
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
      // The CSV's row is dated yesterday too, and is not asked.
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

      // The card answers through the same event every other edit rides.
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
      // The failed rows keep their ids and come back to the review step;
      // a receipt row among them still owes its answer unless it gave one.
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
      // The saved row left the batch and the set with it; the failed row and
      // the deselected one — never submitted — both stay named.
      expect(component.receiptRowIds())
        .withContext('the saved row leaves the set; the failed row and the deselected one, never submitted, stay named')
        .toEqual(new Set(['failed', 'deselected']));
      expect(component.unansweredDates()).withContext('already answered, so not asked again').toBe(0);
      // The set still names the row: stripped of its answer, it is asked again.
      component.onTransactionsUpdated([{ ...mockTransactions[0], id: 'failed', date: yesterday() }]);
      expect(component.unansweredDates()).toBe(1);
    }));
  });

  describe('the rows still to fill in', () => {
    // The twin of the date question: a count over the same rows, holding the
    // same two buttons. Whether Continue and Import actually hold is a DOM
    // matter for the smoke spec; this suite overrides the template away.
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

      // The card fills it through the same event every other edit rides.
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
      // Added blind these are 183.53 of nothing, and the bare currency pipe
      // printed that as dollars whatever the rows carried.
      //
      // USD first and JPY second: 'JPY' < 'USD', so a fixture that saw JPY
      // first would read the same whether the lines came out in first-seen
      // or alphabetical order. Seeing USD — the code that sorts last — first
      // is what an alphabetical sort would get wrong.
      component.extractedTransactions.set([
        row({ id: 'usd', currency: 'USD', amount: 4.13 }),
        row({ id: 'jpy', currency: 'JPY', amount: 179 }),
        row({ id: 'usd-2', currency: 'USD', amount: 0.4 }),
      ]);

      expect(component.expenseLines()).toEqual(['USD 4.53', 'JPY 179']);
    });

    it('gives one zero line in the base currency for a side nothing is on', () => {
      component.extractedTransactions.set([
        row({ id: 'jpy', currency: 'JPY', amount: 179 }),
        row({ id: 'usd', currency: 'USD', amount: 4.13 }),
      ]);

      // Never empty: the card holds a figure even when the batch is all one
      // way, and the base currency is what an account's own zero is in.
      expect(component.incomeLines()).toEqual(['USD 0']);
    });

    it('counts a row the reviewer left out for nothing', () => {
      component.extractedTransactions.set([
        row({ id: 'jpy', currency: 'JPY', amount: 179 }),
        row({ id: 'left-out', currency: 'USD', amount: 4.13, selected: false }),
      ]);

      expect(component.expenseLines()).toEqual(['JPY 179']);
      expect(component.incomeLines()).toEqual(['USD 0']);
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

      // Without this, re-picking four 4MB photos three times pinned about
      // 50MB for the life of the document.
      expect(revoke.calls.allArgs().flat()).toEqual(first);
      expect(component.imagePreviewUrls().length).toBe(1);
    });

    it('revokes what is on screen when the wizard is destroyed', () => {
      component.onFilesSelected([image('a.jpg')]);
      const shown = component.imagePreviewUrls().map(p => p.url);
      const revoke = spyOn(URL, 'revokeObjectURL');

      component.ngOnDestroy();

      // The URLs the template actually rendered — reading a computed here
      // used to mint a fresh set and revoke those instead.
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
      // The rows that did arrive are still the review step's business.
      expect(component.extractedTransactions().length).toBe(2);
    }));

    it('keeps the cut-off notice on the photos\' rows when a later file fails', fakeAsync(() => {
      // The photos' rows stay on offer beside the failure, so the warning
      // they came with stays with them.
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
      // The template is the stub, so the state the step branches on is what
      // this reads: the error card and the empty card must both stay down.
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
      // Still settled at the one chokepoint that turns the sentinel into a
      // queue outcome rather than a failure class.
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
      // The template is the stub, so this reads the pair of signals the step
      // branches on: an error beside a queued count is the error card, with
      // the stored photos still named inside it.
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
      // What the real parser answers for this sentinel: the pages already
      // written cannot be stored a second time, so the class is not retryable.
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
      // Not the dialog's wording: that one asks for the retry this card
      // must not offer.
      expect(component.processingErrorKey())
        .withContext('not the camera dialog\'s wording, which asks for the retry this card must not offer')
        .toBe('import.errorQueueWritePartial');
      expect(component.processingErrorRetryable()).toBeFalse();
      expect(component.queuedOfflineCount()).toBe(0);
    }));

    it('leaves the photos selected when the queue kept none of them', fakeAsync(() => {
      // Nothing is stored, so a second Process cannot duplicate anything —
      // and stripping the picker here would be the only copy of the capture
      // going out of reach.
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
      // Asked with the rows, not before them: the batch's own tags are part
      // of the vocabulary the card offers.
      mockImportService.tagVocabulary.and.resolveTo(['coffee', 'work']);
      component.selectedFiles.set([new File([''], 'test.csv', { type: 'text/csv' })]);

      component.processFiles();
      tick();

      expect(mockImportService.tagVocabulary).toHaveBeenCalledWith(component.extractedTransactions());
      expect(component.tagVocabulary()).toEqual(['coffee', 'work']);
    }));

    it('fills on the camera hand-off too', fakeAsync(() => {
      // The hand-off skips processFiles entirely, so its rows would arrive at
      // the card with nothing to suggest.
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

  describe('the cut-off answer notice', () => {
    // Whether the strip actually renders is pinned in
    // import-wizard.smoke.spec.ts and in 'the notices above the review rows'
    // below: this suite overrides the template with a bare div, so nothing
    // here can see the review step at all.

    it('titles the error card for an answer nobody could read', () => {
      component.processingErrorType.set('incomplete');

      expect(component.getErrorIcon()).toBe('content_cut');
      // The stub echoes the key, so this is the key the card would render.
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
      // The button says "include duplicates". Selecting everything threw away
      // the user's own decisions about the rest of the list.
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
      // One receipt row against a two-row CSV: the record's own numbers are
      // row-denominated, so the kind label follows the same measure.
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
          fileName: '3 images', fileSize: 999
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
        expect(args[1]).toBe('3 images');
        expect(args[2]).toBe(999);
        expect(args[3]).toBe('image');
        expect(args[4]).toBe('receipt_image');
      } finally {
        history.replaceState({}, '');
      }
    });

    it('records the door the state named, not always the camera', async () => {
      // The transaction form's own multi-receipt review also arrives via
      // fromCamera — it reuses the same "already extracted" skip — so the
      // door has to be read from the state, not assumed (#151).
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
    // A receipt-shaped hand-off for every case that expects a send: the
    // shared result above is a CSV, which holds no receipt and sends nothing.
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
      // The record leaves a zero count out rather than writing it.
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
      // Pin. A CSV, through the shared csv result.
      component.selectedFiles.set([new File(['a,b'], 'rows.csv', { type: 'text/csv' })]);
      await component.processFiles();
      await component.confirmImport();
      expect(mockImportService.confirmImport).withContext('the csv batch confirmed').toHaveBeenCalledTimes(1);
      expect(analytics.trackReceiptConfirm).withContext('a csv batch').not.toHaveBeenCalled();

      // Photos of a statement, through the statement reader's screenshot
      // result: an image batch, and still no receipt.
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
      // Pin. Nothing was written, so nothing was confirmed.
      mockImportService.confirmImport.and.rejectWith(new Error(IMPORT_NOT_STARTED));

      await confirmHandedOver(cameraState());

      expect(mockImportService.confirmImport).withContext('the refused confirm ran').toHaveBeenCalled();
      expect(analytics.trackReceiptConfirm).not.toHaveBeenCalled();
    });

    it('keeps a landed import\'s success when the event throws', async () => {
      // Pin. Usage statistics are never a precondition: the rows landed, and
      // a broken send must not relabel them failed.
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

      // replaceUrl: Back from the list must not land on a review whose rows
      // were just written, where a second Import would write them again.
      expect(mockRouter.navigate).toHaveBeenCalledWith(
        ['/transactions'],
        jasmine.objectContaining({ replaceUrl: true, queryParams: { showAll: 'true' } })
      );
    }));

    it('does not navigate to transactions once the wizard is destroyed', fakeAsync(() => {
      fixture.destroy();

      component.confirmImport();
      tick();

      // The notice still went out, so the missing navigation is the guard's
      // doing and not an import that never reached its success branch.
      expect(notifications.success)
        .withContext('the success branch ran, so the missing navigation is the destroyed-wizard guard\'s doing')
        .toHaveBeenCalledWith('import.importComplete', { durationMs: 3000 });
      expect(mockRouter.navigate).not.toHaveBeenCalled();
    }));

    it('hands the batch\'s image files to the service, and only those', fakeAsync(() => {
      // imageIndex on a row indexes the image subset the extraction ran
      // over, so a mixed batch must pass exactly that subset, in order.
      const csv = new File([''], 'test.csv', { type: 'text/csv' });
      const imgA = new File(['a'], 'a.png', { type: 'image/png' });
      const imgB = new File(['b'], 'b.png', { type: 'image/png' });
      component.selectedFiles.set([imgA, csv, imgB]);
      component.confirmImport();
      tick();

      expect(mockImportService.confirmImport.calls.mostRecent().args[5]).toEqual([imgA, imgB]);
    }));

    it('hands the reviewed rows to confirm, currency edits included', fakeAsync(() => {
      // args[0] was never asserted: the rows the user corrected could have been
      // replaced by the original extraction without any test noticing.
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

        // The camera wizard holds no selectedFiles; the photos ride the
        // handed-over result or the receipts save photo-less.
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
      // One notice per round: a snackbar replaces the one before it, so a
      // photo notice of its own ahead of the round's notice would not stay on
      // screen long enough to read. Every row saved, but a photo that did not
      // come with it is something to act on, so the notice is not a success.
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
        joinSentences(echoKey, 'import.importComplete', 'import.importPhotosSkipped'),
        { durationMs: 5000 }
      );
      expect(mockTranslationService.t).toHaveBeenCalledWith('import.importPhotosSkipped', { count: 2 });
      expect(notifications.success).not.toHaveBeenCalled();
      expect(notifications.error).not.toHaveBeenCalled();
      expect(mockRouter.navigate).toHaveBeenCalled();
    }));

    // ja through its catalog, for the ja notices below.
    const ja = catalogTranslator('ja');

    it('raises a two-part notice in ja as one snackbar joined by 。', fakeAsync(() => {
      // ja ends a sentence with 。 and puts no space after it, so the round's
      // outcome and its photo sentence are joined by the catalog's own stop,
      // not by the Latin ". ".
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

      // Two sentences: the info tone's three seconds and two more for the second.
      expect(notifications.info).toHaveBeenCalledOnceWith(
        `${ja('import.importComplete', { count: 2 })}。${ja('import.importPhotosSkipped', { count: 2 })}`,
        { durationMs: 5000 }
      );
      expect(notifications.info.calls.mostRecent().args[0]).not.toContain('. ');
    }));

    it('says when photos could not be uploaded, info-toned, without calling the import partial', fakeAsync(() => {
      // The rows landed; only their photos did not. Calling this partial would
      // invite re-importing transactions that already saved (#334), and
      // calling it a success would leave the photo unattended.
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
        joinSentences(echoKey, 'import.importComplete', 'import.importPhotosFailed'),
        { durationMs: 5000 }
      );
      expect(mockTranslationService.t).toHaveBeenCalledWith('import.importPhotosFailed', { count: 1 });
      expect(mockTranslationService.t).not.toHaveBeenCalledWith('import.importPhotosSkipped', jasmine.anything());
      expect(notifications.success).not.toHaveBeenCalled();
      expect(notifications.error).not.toHaveBeenCalled();
    }));

    // The photo-failure sentence is two sentences in en and in ja, where no
    // space follows the full stop, and each is read before the notice goes:
    // en through the echo with its sentence stood in, ja through its catalog,
    // which joins the round's outcome to it with 。.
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

        // Three sentences: the info tone's three seconds and two more for each
        // sentence past the first.
        expect(notifications.info).toHaveBeenCalledOnceWith(notice, { durationMs: 7000 });
      }));
    }

    it('carries the set-aside and photo sentences in the partial import\'s one error notice', fakeAsync(() => {
      // The rows that did save can still have lost their photos. Raised as
      // notices of their own, the photo sentences and the partial count would
      // replace one another on screen, leaving only the last to read.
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

      // Four sentences: the error's own five seconds and two more for each
      // sentence past the first, so the last is still on screen to be read.
      expect(notifications.error).toHaveBeenCalledOnceWith(
        joinSentences(
          echoKey,
          joinSentences(
            echoKey,
            joinSentences(echoKey, 'import.importPartial', 'import.importPartialSetAside'),
            'import.importPhotosSkipped'
          ),
          'import.importPhotosFailed'
        ),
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
      // The fake TranslationService echoes the key it is handed, so each
      // reading below is the key the wizard resolved to and never the
      // sentence: which key a refusal reads is this file's to pin, the
      // wording is the catalogs'.
      const rulesRefusal = (): Error =>
        Object.assign(new Error('Missing or insufficient permissions.'), { code: 'permission-denied' });
      const lookups = (wanted: string) =>
        mockTranslationService.t.calls.allArgs().filter(([key]) => key === wanted);
      const importFailedLookups = () => lookups('import.importFailed');

      beforeEach(() => {
        // The seal's mirror of the ticked rows. A reviewer who ticked both
        // has both in it, and the refusal must not leave it that way.
        component.selectedTransactionIds.set(new Set(['txn1', 'txn2']));
      });

      describe('after its record opened', () => {
        // The service has already written the rows: what refused is the
        // record's completion, or anything past the first write. Whatever
        // the wizard keeps on Confirm would be offered a second time.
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

          // Read inside the navigation: a drop that came after it would
          // leave the rows up for as long as the route takes to load.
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
          // A deselected duplicate was never submitted and is named in no
          // record, so it stays as the reviewer left it.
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
          // Pin. The partial path hands the failed rows back on Review; here
          // nothing is handed back, and the wizard leaves for Import History.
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

          // The notice and the drop still ran, so the missing navigation is
          // the guard's doing and not a refusal that never reached the branch.
          expect(notifications.error)
            .withContext('the refusal\'s branch ran, so the missing navigation is the destroyed-wizard guard\'s doing')
            .toHaveBeenCalledOnceWith('import.wholeFailedConnection', { durationMs: 5000 });
          expect(component.selectedCount()).toBe(0);
          expect(mockRouter.navigate).not.toHaveBeenCalled();
        });

        it('resolves, with the rows already dropped, when the navigation fails to load', async () => {
          // A navigation nobody caught is reported through console.error and
          // fails nothing by itself, so the spy is what shows it was caught.
          const logged = spyOn(console, 'error');
          mockImportService.confirmImport.and.rejectWith(rulesRefusal());
          mockRouter.navigate.and.rejectWith(new Error('chunk load'));

          await expectAsync(component.confirmImport()).toBeResolved();
          // A turn of the event loop: an unhandled rejection is reported once
          // the microtasks have drained.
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

        it('says nothing was saved, in a sentence with no slot for the thrown text', async () => {
          await component.confirmImport();

          expect(importFailedLookups()).toEqual([['import.importFailed', undefined]]);
          expect(notifications.error).toHaveBeenCalledTimes(1);
          expect(notifications.error.calls.mostRecent().args[0]).toBe('import.importFailed');
          expect(notifications.error.calls.mostRecent().args[1]).toEqual({ durationMs: 5000 });
          expect(component.isImporting()).toBeFalse();
        });

        it('keeps the rows, the selection and the page: nothing landed, so the reviewer retries', async () => {
          // Pin. The not-started branch returns ahead of the row drop, so this
          // holds on the code as it stands; it fails when a later edit moves
          // the drop above that branch and takes the reviewer's rows with it.
          await component.confirmImport();

          expect(notifications.error).toHaveBeenCalledTimes(1);
          expect(mockRouter.navigate).not.toHaveBeenCalled();
          expect(component.selectedCount()).toBe(2);
          expect(component.selectedTransactionIds().size).toBe(2);
          expect(component.extractedTransactions().map(t => t.id)).toEqual(['txn1', 'txn2']);
        });
      });

      it('still reads a failed read-back as saved, in neither failure voice', async () => {
        // Pin. The rows landed and only the summary read failed: the third
        // refusal keeps its own branch ahead of both of the above.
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
      // A success and a failed read-back both leave with every submitted row
      // written. The rows go before the navigation, as a refused completion's
      // do, so a navigation that never arrives leaves no Import armed over
      // rows that already landed.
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

          // Read inside the navigation: a drop that came after it would leave
          // the rows up for as long as the route takes to load.
          expect(seen)
            .withContext('read inside the navigation, so a drop after it would leave the rows up while the route loads')
            .toEqual({ count: 0, mirror: 0 });
          expect(mockRouter.navigate).toHaveBeenCalledOnceWith(
            ['/transactions'],
            jasmine.objectContaining({ replaceUrl: true, queryParams: { showAll: 'true' } })
          );
        });

        it(`resolves after ${label} with its own notice alone when the navigation fails to load`, async () => {
          // A navigation nobody caught is reported through console.error and
          // fails nothing by itself, so the spy is what shows it was caught.
          const logged = spyOn(console, 'error');
          arrange();
          mockRouter.navigate.and.rejectWith(new Error('chunk load'));

          await expectAsync(component.confirmImport()).toBeResolved();
          // A turn of the event loop: an unhandled rejection is reported once
          // the microtasks have drained.
          await new Promise<void>(resolve => setTimeout(resolve));

          // Raised once, with these arguments.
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
      // The camera and form doors hand the whole review to the wizard in its
      // history entry. It is consumed once (ADR 0082), before the write: Back
      // or a reload into that entry would otherwise offer every row again,
      // whichever way the write ended. A write that never started wrote
      // nothing, so the review goes back for a reload, unless an earlier
      // round of the wizard reached the record and may have landed rows. The
      // entry's other keys stay, the router's own among them.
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
        // ngAfterViewInit lands the rows a macrotask later.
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
          // Nothing was written, so a reload offers the review again.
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
            // Read while the write was in flight: a reader who leaves then,
            // or a tab that closes, finds no rows to offer again.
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
          // The first round lands one row and keeps the failed one ticked.
          mockImportService.confirmImport.and.callFake(() => partial() as never);
          handed.confirmImport();
          tick();
          expect(handed.extractedTransactions().map(t => t.id)).toEqual(['txn2']);

          // The second is refused before its record opens. The handoff still
          // holds the row the first round landed, so it stays out.
          mockImportService.confirmImport.and.rejectWith(new Error(IMPORT_NOT_STARTED, { cause: rulesRefusal() }));
          handed.confirmImport();
          tick();

          // The refusal reached its branch, so the consumed entry is the
          // guard's doing.
          expect(notifications.error).toHaveBeenCalledWith('import.importFailed', { durationMs: 5000 });
          expect(history.state).toEqual(kept);
        } finally {
          history.replaceState({}, '');
        }
      }));

      it('puts nothing back into the entry a reader left for during a write that never started', fakeAsync(() => {
        try {
          const handed = openHandedOver();
          // The browser's own Back is not sealed: the entry turns to the page
          // before, and the wizard is torn down, while the write is refused.
          const elsewhere = { navigationId: 6, 'ɵrouterPageId': 2 };
          mockImportService.confirmImport.and.callFake(() => {
            history.replaceState(elsewhere, '');
            handedFixture.destroy();
            return Promise.reject(new Error(IMPORT_NOT_STARTED, { cause: rulesRefusal() }));
          });

          handed.confirmImport();
          tick();

          // The refusal still reached its branch, so the untouched entry is
          // the guard's doing.
          expect(notifications.error).toHaveBeenCalledOnceWith('import.importFailed', { durationMs: 5000 });
          expect(history.state).toEqual(elsewhere);
        } finally {
          history.replaceState({}, '');
        }
      }));

      // WebKit refuses a history write made too often with a SecurityError.
      // The consume, and the put-back after a write that never started, are
      // conveniences for a reload: neither may stop the import or keep the
      // wizard sealed, and the handoff simply stays where it was.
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
            // The refusal left the entry as it was: the handoff is still there.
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
      // An unselected duplicate still sits between selected rows, but the
      // match is by id: only transactionId 'b' can land the failure on `b`.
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

      // No navigation — leaving would destroy the only copy of the rows.
      expect(mockRouter.navigate).not.toHaveBeenCalled();
      // Nothing was set aside on a first failure, so the count stands alone.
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
      // One failure re-offers the row; it stops short of setting it aside,
      // so the round's notice is its count alone.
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
        // A rules denial the way it actually reaches this app: a stable
        // code, separate from prose meant for a console.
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

      // Same id, refused a second time — the wizard reads the row's own
      // running count, not the response, so a fresh confirmImport stub with
      // the same shape is enough to drive the second failure.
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
      // One notice for the whole round, carrying the round's count and how
      // many rows it set aside — not the row's own description, which its
      // card already shows. A second notice would replace the first on
      // screen, and the count with it.
      expect(notifications.error).toHaveBeenCalledOnceWith(
        joinSentences(echoKey, 'import.importPartial', 'import.importPartialSetAside'),
        { durationMs: 7000 }
      );
      expect(mockTranslationService.t)
        .toHaveBeenCalledWith('import.importPartialSetAside', { count: 1 });
    }));

    it('counts every set-aside row in one notice, not one per row', fakeAsync(() => {
      // NotificationService shows a single snackbar at a time — a notice per
      // row would leave only the last one on screen with two rows set aside
      // in the same round.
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
        joinSentences(echoKey, 'import.importPartial', 'import.importPartialSetAside'),
        { durationMs: 7000 }
      );
      expect(mockTranslationService.t)
        .toHaveBeenCalledWith('import.importPartialSetAside', { count: 2 });
    }));

    it('treats a failed read-back as saved: info toast, still navigates', fakeAsync(() => {
      // The rows were written; only the summary read failed. An error toast
      // here would invite a retry that duplicates the whole batch.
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

      // The info toast is the positive proof that the read-back branch ran.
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

  describe('the return to review after a partial import', () => {
    // The template is blanked here, so there is no real stepper and no
    // header to click; that the header itself refuses the move is the
    // smoke suite's case. What is testable here is the ordering the seal
    // forces: every step carries [editable]="!isImporting()", and the CDK's
    // selectedIndex setter takes a backward move only onto an editable step
    // (stepper.mjs: `index >= this.selectedIndex || steps[index].editable`).
    // The unlock is a binding, so it reaches the step at the next render and
    // a set in the same task would be dropped, stranding the failed rows.
    function stubStepper(at: number): { selectedIndex: number } {
      const stepper = { selectedIndex: at };
      component.stepper = stepper as unknown as MatStepper;
      return stepper;
    }

    it('unlocks the steps before it moves back onto Review', () => {
      const stepper = stubStepper(3);
      component.isImporting.set(true);

      component['returnToReview']();

      // Synchronously, not after an await: an await would let the
      // scheduler's own tick run the render hook first and the assertion
      // would pass whatever the order.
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

      // Registering a render hook on a destroyed injector throws NG0911,
      // and by this point the partial-import toast is already out: the
      // throw would surface as an unhandled error and nothing else.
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

      // The split part is a fraction of the receipt read once, not a second
      // deduplicated item — only the remainder still carries the mark.
      component.extractedTransactions.set([kept, part]);

      expect(component.mergedItemsCount()).toBe(1);
    });
  });

  describe('in-batch duplicates', () => {
    it('flags and deselects a row that repeats another in the same import', async () => {
      // Two overlapping files: the same charge arrives twice, and the
      // per-file checks only ever compared against stored history.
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
      // Deselected, not dropped: a genuine pair of identical charges on one
      // day exists, and only the user can tell it from an overlap.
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

      // One call, after both files are concatenated — a per-file pass could
      // never see a duplicate that spans them.
      expect(mockDuplicateService.findWithinBatchDuplicates)
        .withContext('one pass over both files\' rows, since a per-file pass never sees a duplicate that spans them')
        .toHaveBeenCalledTimes(1);
      const rows = mockDuplicateService.findWithinBatchDuplicates.calls.mostRecent().args[0];
      expect(rows.length).toBe(4);
    });
  });

  describe('re-checking a corrected row', () => {
    // Detection ran inside the import doors, before the review step could
    // change anything it read. A row whose date, amount, type or description
    // the reviewer changed is checked again; a verdict the reviewer overruled
    // stays overruled until that row itself changes. The in-flight cases
    // resolve the checks by hand, out of order, because that is the only
    // way a per-row stamp can be told from a single token for the call.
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
    // What the card emits: every row again, the edited one by a new identity.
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
      // A split part is born already filled and under a new id, so the plain
      // "ids present before and after" reading would never check it — the
      // very re-check the split exists to trigger.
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
      // 0103's rule: a hand-added row is unchecked until its first edit.
      populate(fresh());
      const blank = blankImportRow('txn3', row('txn2'), 'USD');

      component.onTransactionsUpdated([...component.extractedTransactions(), blank]);
      flushMicrotasks();

      expect(mockDuplicateService.checkDuplicates).not.toHaveBeenCalled();
    }));

    it('reads an Invalid Date as unchanged, so a currency edit elsewhere checks nothing', fakeAsync(() => {
      // A JSON-door row can carry an Invalid Date; NaN !== NaN would make
      // it "changed" on every emission.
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
      // Included through the panel, then edited: still a duplicate, still
      // the reviewer's call to import it.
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

      // The stale answer would flag and deselect a row the fresh check cleared.
      first.resolve([stored('txn1', true)]);
      flushMicrotasks();

      expect(row('txn1').isDuplicate).toBeFalse();
      expect(row('txn1').selected).toBeTrue();
      expect(component.selectedTransactionIds().has('txn1')).toBeTrue();
    }));

    it('keeps both verdicts when edits of different rows resolve out of order', fakeAsync(() => {
      // One token for the whole call would discard txn1's answer the moment
      // txn2 was edited before it came back.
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
      // Import waits on this count: confirmImport snapshots the rows the
      // moment it is pressed, and an edit followed straight by Import would
      // ship a row whose fresh verdict had not arrived.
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
      // Offline, a rules refusal, a bare stub: the last honest answer
      // stands, and the reviewer is told once per failed answer — a verdict
      // they believe was refreshed is the one they would import on, and the
      // overrule on the badge is theirs if they know better.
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
      // The call that superseded it answers for the row; a notice here would
      // report an outage the reviewer never felt.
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
      // The pass runs over the rows as they are now.
      const args = mockDuplicateService.findWithinBatchDuplicates.calls.mostRecent().args;
      expect(args[0]).withContext('the rows as emitted, which the handler stores as they are').toBe(emitted);
      expect(args[0].map(t => t.id)).toEqual(['txn1', 'txn2']);
      expect(component.duplicateInfos().map(i => i.check.matchType)).toEqual(['within_batch']);
    }));

    it('drops a within-batch verdict that dissolves when the other row is edited', fakeAsync(() => {
      // What processFiles leaves behind: a stored verdict per row, then the
      // twin's own. The pass regenerates those from the rows alone, so the
      // standing twin entry has to go before it runs — kept, it would still
      // say duplicate for a row the pass no longer flags, and by id it wins.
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
      // The batch pass regenerates its verdicts from the rows alone, so
      // without the overrule set it would re-flag the twin on every edit.
      const rows = fresh();
      rows[1] = { ...rows[1], isDuplicate: true, selected: false };
      populate(rows, [twin('txn2', 'txn1')]);
      mockDuplicateService.findWithinBatchDuplicates.and.returnValue([twin('txn2', 'txn1')]);
      expect(component.duplicateInfos().length).toBe(1);
      expect(component.duplicatesSkipped()).toBe(1);

      // What clearDuplicate on the card emits.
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
      // Its own edit reopened the question, and the pass still says twin.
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
      // processFiles resets the rows and appends each batch's checks to the
      // last's; the overrule set and the stamps have to go with the rows, or
      // an answer for a row that is gone lands on the batch that replaced it.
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
      // The re-pick's own twin verdict stands: nobody overruled it in this
      // batch, and a set kept from the last would clear it on the first edit.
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
      // Applied to no row, it has nothing to say: the call that superseded
      // it ran the batch pass over the rows it answered for.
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

      // What clearDuplicate on the card emits — the overrule this test then
      // has to see survive txn2's own departure.
      edit('txn2', { isDuplicate: false, duplicateOf: undefined, selected: true });
      flushMicrotasks();
      expect(component.duplicateChecks().find(c => c.transactionId === 'txn2'))
        .withContext('the overrule\'s own rewrite')
        .toEqual({ transactionId: 'txn2', isDuplicate: false, matchType: 'none', confidence: 0 });

      // A merge (or any other edit) that drops txn2 from the batch.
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

      // Same rows back — an edit that removes nothing.
      component.onTransactionsUpdated(component.extractedTransactions());
      flushMicrotasks();

      expect(component.receiptRowIds()).toBe(before);
    }));

    it('re-checks a within-batch twin when its partner leaves, and drops its stale verdict', fakeAsync(() => {
      // findWithinBatchDuplicates flags the LATER row and keeps the earlier
      // one, so txn2's standing check names txn1 as the twin it repeats.
      const rows = fresh();
      rows[1] = { ...rows[1], isDuplicate: true, selected: false };
      populate(rows, [twin('txn2', 'txn1')]);
      mockDuplicateService.checkDuplicates.and.resolveTo([stored('txn2', false)]);
      mockDuplicateService.findWithinBatchDuplicates.and.returnValue([]);

      // txn1 (the earlier twin) leaves the batch — a plain removal, not an
      // edit to txn2, so `changed` alone would never catch it.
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

      // What the card emits for a merge: the target's id survives with a new
      // amount, and the source's id (txn1) is simply gone from the array.
      const merged = { ...row('txn2'), amount: row('txn1').amount + row('txn2').amount };
      component.onTransactionsUpdated([merged]);
      flushMicrotasks();

      expect(mockDuplicateService.checkDuplicates).toHaveBeenCalledTimes(1);
      expect(checkedIds(0)).toEqual(['txn2']);
    }));

    it('drops a re-check reply for a row that left the batch while it was in flight', fakeAsync(() => {
      // The stamp pruned out from under the read is what makes the reply
      // not standing; left in place, the gone id's verdict would ride the
      // storedOnly fold on every later re-check, with nothing on screen to
      // say so — duplicateInfos hides a check whose row is missing.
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
      // txn1's own edit flips it, and the within-batch pass — run over every
      // row, not only the edited one — flips txn2 in the same cycle: a
      // reviewer watching only txn1 would otherwise never learn txn2 moved.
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

  // Every case above blanks the template, so none of them can see which card
  // the processing step chose. The order of those branches is the whole of
  // what a batch that queued a photo and then failed on a later file gets
  // wrong, so one case renders the real thing.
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
          { provide: CategoryService, useValue: mockCategoryService },
          // The stepper's labels follow the catalog through the service's
          // signals, which a bare spy object does not carry. `t` is still the
          // spy above, so what the cases below assert about it holds.
          { provide: TranslationService, useValue: createTranslationStub({ t: mockTranslationService.t }) },
          { provide: MatSnackBar, useValue: mockSnackBar },
          { provide: AnnouncerService, useValue: mockAnnouncer },
          { provide: Router, useValue: mockRouter },
          { provide: DuplicateDetectionService, useValue: mockDuplicateService },
          { provide: ShareIntakeService, useValue: mockShareIntake },
          { provide: ReceiptAttemptService, useValue: attempts.service },
          { provide: AnalyticsService, useValue: analytics },
          { provide: ActivatedRoute, useValue: routeStub },
          // Wider than the stub above: the review card builds its whole
          // currency picker in a field initializer, so the narrow shape the
          // blanked-template cases use throws before the step can render.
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
          // The real template builds every step, including the review card,
          // whose currency memory reaches AuthService and from there the
          // Firebase Auth token the unit run has no provider for.
          { provide: AuthService, useValue: new MockAuthService() },
          provideNoMotion(),
          provideNativeDateAdapter()
        ],
        schemas: [NO_ERRORS_SCHEMA]
      }).compileComponents();

      realFixture = TestBed.createComponent(ImportWizardComponent);
      realFixture.detectChanges();
    });

    /**
     * styles.scss grows a Material button to fit its content (min-height:
     * fit-content). Material displays a mat-spinner as a block, so in the
     * label it stacks above the text: 20 px over the 1rem label's 24 px line
     * fills the 44 px at the default scale, and made Import 47.6 px at Large
     * and 51.2 at Extra large the moment it was pressed. Laid on the label's
     * line, it leaves Import at its 44.
     *
     * The face is pinned as docs/testing.md *Karma serves no fonts* says.
     */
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

    it('seals the header back arrow while the import is written', () => {
      // Leaving mid-write would take the reader off a wizard whose exits the
      // write still decides, onto a page Back returns from to the same review.
      const back = () =>
        (realFixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('.wizard-header .back-button');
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
          const header = host().querySelector<HTMLButtonElement>('.wizard-header .back-button');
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

    // The upload step is finished once a file is chosen, and the wizard keeps
    // it editable until the import is being written: a reader who has moved
    // on hears the edit state's hidden text, and the done state's only while
    // the steps are sealed. Both texts are Material's own, in English, unless
    // the wizard provides the app's intl. This TestBed lists none, so these
    // two cases are also the proof that the component brings its own.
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

    // Below 600px the four step labels give way to their numbered circles.
    // That rule is a viewport query and Karma's window is 756px, so these
    // cases read its declarations from the stylesheet and lay them on the
    // rendered labels, then measure and sweep what they leave. Laid inline,
    // the declarations skip the cascade: a Material rule that outranked the
    // wizard's selector would pass here and still show the labels on a phone.
    // So these cases prove what the rule declares, and a 375px window in a
    // browser is what proves the cascade. Each header is a tab its label
    // names, and the circle's digit is hidden from the name.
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

    it("drops the wizard's own gutter under the phone rule", async () => {
      const el = realFixture.nativeElement as HTMLElement;
      const wizard = el.querySelector<HTMLElement>('.import-wizard');
      const stepper = el.querySelector<HTMLElement>('.modern-stepper');
      expect(wizard && stepper).withContext('the wizard and its stepper').toBeTruthy();
      if (!wizard || !stepper) return;

      const rules = styleRules();
      const wizardRulesUnder = (media: string) =>
        rules.flatMap(({ media: condition, rule }, at) =>
          condition?.includes(media) && /^\.import-wizard\[[^\]]+\]$/.test(rule.selectorText) ? [{ at, rule }] : []
        );
      const phone = wizardRulesUnder('max-width: 599.98px');
      const padded = wizardRulesUnder('max-width: 768px').filter(({ rule }) => rule.style.paddingLeft !== '');
      expectOneRule(phone.map(({ rule }) => rule));
      for (const { at, rule } of phone) {
        expect(rule.style.paddingInlineStart).withContext("the phone rule's inline padding, start").toBe('0px');
        expect(rule.style.paddingInlineEnd).withContext("the phone rule's inline padding, end").toBe('0px');
        expect(rule.style.paddingTop + rule.style.paddingBottom)
          .withContext("the phone rule's block padding, left to the 768px rule")
          .toBe('');
        const before = padded.filter(entry => entry.rule.parentStyleSheet === rule.parentStyleSheet);
        expect(before.length).withContext("the 768px rule that pads the wizard, in the phone rule's sheet").toBe(1);
        for (const entry of before) {
          expect(entry.at)
            .withContext(
              "the 768px rule's place in the sheet against the phone rule's: a phone is under both queries and takes " +
                'the later rule, which the declarations laid inline below cannot show, since they skip the cascade'
            )
            .toBeLessThan(at);
        }
        const after = rules.filter(
          ({ media: query, rule: other }, i) =>
            i > at &&
            other.parentStyleSheet === rule.parentStyleSheet &&
            (query === null || query.includes('max-width')) &&
            /^\.import-wizard\[[^\]]+\]$/.test(other.selectorText)
        );
        for (const { media: query, rule: other } of after) {
          expect(
            [other.style.paddingLeft, other.style.paddingRight, other.style.paddingInlineStart, other.style.paddingInlineEnd].filter(
              value => value !== '' && value !== '0px'
            )
          )
            .withContext(`a later rule for the wizard under ${query ?? 'no query'}, which a phone takes after the phone rule`)
            .toEqual([]);
        }
      }

      await underRule(phone[0]?.rule, [wizard], 'the phone rule for the wizard', () => {
        const outer = wizard.getBoundingClientRect();
        const inner = stepper.getBoundingClientRect();
        expect(inner.left).withContext("the stepper's start edge, px, against the wizard's").toBeCloseTo(outer.left, 1);
        expect(inner.width).withContext("the stepper's width, px, against the wizard's: the page's gutter is the shell's alone").toBeCloseTo(outer.width, 1);
      });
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
      // The queued card's own way out, which would end the batch as if
      // nothing had failed.
      expect(realFixture.nativeElement.textContent).not.toContain('common.done');
    }));

    it('names the file that failed on the card that offers the rows that landed', fakeAsync(() => {
      // Rows from one file and a throw from the next: the success card wins
      // the branch, because those rows are real and still importable, so it
      // is the only place the failure can be said at all.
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

    // The service raises its flag only once a reader runs, so an offline scan
    // is written to the queue with isProcessing still false. Not processing,
    // no rows and no error is what "found nothing" looks like too, so the step
    // has to wait for the wizard's own run to settle before it says that.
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

      // PIN: passes before the fix, and has to keep passing after it. It is
      // what stops "wait for the run" from turning into "never say it found
      // nothing". Mutations run and seen failing: processingFinishedEmpty
      // returning false always, and the run flag never being cleared.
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

      // A second press during the queue write would queue the same photos
      // again, and the drain would then write each of them twice.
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

    // The dropzone keeps a list of its own and emits the whole of it on every
    // change, so a photo the wizard took out of its selection once the queue
    // stored it, but the zone still held, came back with the next file added
    // and was queued a second time on the next Process.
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

      // The partial write rethrows to the error card, but the pages it did
      // store are as stored as a whole capture, so both take the same lines.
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

      // Only the batch the queue was handed is stored, so only it leaves: a
      // photo added while the write ran was never queued, and taking it from
      // both lists would make it vanish with nothing said.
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

      // Two iOS captures are both image.jpg, so neither list may match the
      // photo it keeps by name: the wizard's tile and the zone's row preview
      // are the mid-run photo's own, and neither was revoked with the queued.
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

        // By identity: two empty-ish Files of one name are equal to toEqual.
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

      // A queue write can settle after the wizard is gone. Tiles it minted
      // then would have no ngOnDestroy left to revoke them, so it mints none.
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

      // PIN: passes before the fix, and has to keep passing after it. It is
      // what stops "the zone forgets the queued photos" from turning into
      // "the zone forgets every photo it hands over". Mutation run and seen
      // failing: forget called on every run, rows or none.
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

      const up = host.querySelectorAll('app-file-dropzone .file-item')[1]?.querySelector<HTMLButtonElement>('.reorder-btn');
      expect(up).withContext('b\'s up arrow').toBeTruthy();
      up?.click();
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

    // A share reached the wizard's selection and never the zone, so the zone
    // listed nothing, and its next pick or remove emitted a list without the
    // shared file, which then left the selection with nothing said (#518).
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
      function shareWhileOpen(consumed: ConsumedShares): void {
        mockShareIntake.consumeAll.and.resolveTo(consumed);
        params$.next(convertToParamMap({}));
        params$.next(convertToParamMap({ source: 'share' }));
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
        arrive({ accepted: [photo('shared.png')], refused: [] });
        const real = realFixture.componentInstance;

        expect(rowNames()).withContext('the zone\'s rows on screen').toEqual(['shared.png']);
        const thumbnail = el().querySelector<HTMLImageElement>('app-file-dropzone .file-thumbnail img');
        expect(thumbnail).withContext('the row\'s thumbnail').not.toBeNull();
        expect(thumbnail?.src).withContext('the thumbnail\'s source').toMatch(/^blob:/);
        // By identity: two Files of one name are equal to toEqual.
        expect(real.selectedFiles().length).withContext('the wizard\'s selection').toBe(1);
        expect(real.selectedFiles()[0]).withContext('the wizard\'s file, the zone\'s').toBe(zone().selectedFiles()[0]);
        expect(processButton()?.disabled).withContext('Process').toBeFalse();
      }));

      // Two iOS captures are both image.jpg. A share of both is two rows on
      // the zone and two tiles in the wizard, each showing its own photo.
      it('gives two shared photos of one name a thumbnail each, on the zone and in the wizard', fakeAsync(() => {
        arrive({ accepted: [photo('image.jpg'), photo('image.jpg')], refused: [] });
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

      it('keeps a shared file through the next pick, and when that pick is removed', fakeAsync(() => {
        arrive({ accepted: [photo('shared.png')], refused: [] });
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

      // A pick made while the stash is read is on the zone already, so the
      // shared file joins it rather than taking the selection over.
      it('keeps a file picked before the stash answered, beside the shared one', fakeAsync(() => {
        const answer = heldShare();
        const real = realFixture.componentInstance;
        drop(csv());

        answer({ accepted: [photo('shared.png')], refused: [] });
        tick();
        realFixture.detectChanges();

        expect(names(real.selectedFiles())).withContext('the wizard').toEqual(['shared.png', 'ledger.csv']);
        expect(rowNames()).withContext('the zone\'s rows on screen').toEqual(['shared.png', 'ledger.csv']);
      }));

      it('names a share the gate refused in the zone\'s alert, and selects nothing for it', fakeAsync(() => {
        arrive({ accepted: [], refused: [{ file: new File([], 'empty.pdf', { type: 'application/pdf' }), reason: 'empty' }] });
        const real = realFixture.componentInstance;

        expect(banner()).withContext('the zone\'s banner').not.toBeNull();
        expect(banner()?.getAttribute('role')).withContext('the banner\'s role').toBe('alert');
        expect(banner()?.textContent).withContext('the zone\'s banner').toContain('import.fileEmpty');
        expect(mockTranslationService.t).toHaveBeenCalledWith('import.fileEmpty', { name: 'empty.pdf' });
        expect(real.selectedFiles()).withContext('the wizard\'s selection').toEqual([]);
        expect(processButton()?.disabled).withContext('Process').toBeTrue();
        expect(notifications.error).not.toHaveBeenCalled();
      }));

      // ADR 0165: the lost share is said once, in the snackbar. A file the
      // gate refused is named where the files are, never in a second voice.
      it('says a lost share in the snackbar and a refused one in the zone, each once', fakeAsync(() => {
        const large = new File(['x'], 'statement.pdf', { type: 'application/pdf' });
        arrive({ accepted: [], refused: [{ file: large, reason: 'tooLarge' }] }, '1');

        expect(notifications.error).toHaveBeenCalledOnceWith('import.shareLost');
        const named = (banner()?.textContent ?? '').split('import.fileTooLarge').length - 1;
        expect(named).withContext('the refusal, in the zone\'s banner').toBe(1);
      }));

      it('adopts a share made while the wizard is open onto the same zone', fakeAsync(() => {
        arrive({ accepted: [photo('shared.png')], refused: [] });
        const real = realFixture.componentInstance;

        shareWhileOpen({ accepted: [photo('second.png')], refused: [] });

        expect(rowNames()).withContext('the zone\'s rows on screen').toEqual(['shared.png', 'second.png']);
        expect(names(real.selectedFiles())).withContext('the wizard\'s selection').toEqual(['shared.png', 'second.png']);
      }));

      // PIN: passes before the fix, and has to keep passing after it, since
      // the wizard drained no share made while it was open. The rows on
      // review were read from the files picked: a share taken now would
      // empty them. It stays in the stash. Mutation run and seen failing:
      // the extractedTransactions condition dropped.
      it('leaves a share pending while the review holds rows', fakeAsync(() => {
        const real = realFixture.componentInstance;
        drop(csv());
        real.extractedTransactions.set(mockTransactions);
        realFixture.detectChanges();

        shareWhileOpen({ accepted: [photo('shared.png')], refused: [] });

        expect(mockShareIntake.consumeAll).not.toHaveBeenCalled();
        expect(real.extractedTransactions()).withContext('the rows').toEqual(mockTransactions);
        expect(rowNames()).withContext('the zone\'s rows on screen').toEqual(['ledger.csv']);
      }));

      // PIN: passes before the fix, and has to keep passing after it, since
      // the wizard drained no share made while it was open. The import
      // writes the rows of the files picked. Mutation run and seen failing:
      // the isImporting condition dropped.
      it('leaves a share pending while an import is being written', fakeAsync(() => {
        realFixture.componentInstance.isImporting.set(true);
        realFixture.detectChanges();

        shareWhileOpen({ accepted: [photo('shared.png')], refused: [] });

        expect(mockShareIntake.consumeAll).not.toHaveBeenCalled();
      }));

      // PIN: passes before the fix, and has to keep passing after it, since
      // the wizard drained no share made while it was open. A run reads the
      // files picked, and a share taken now would change them under it.
      // Mutation run and seen failing: the processingBusy condition dropped.
      it('leaves a share pending while a run is under way', fakeAsync(() => {
        mockImportService.isProcessing.set(true);
        realFixture.detectChanges();

        shareWhileOpen({ accepted: [photo('shared.png')], refused: [] });

        expect(mockShareIntake.consumeAll).not.toHaveBeenCalled();
      }));

      // PIN: the run the wizard started stands before any reader does, as
      // while its photos are written to the offline queue. Mutation run and
      // seen failing: the guard narrowed to the service's isProcessing.
      it('leaves a share pending while a run has started and no reader runs yet', fakeAsync(() => {
        realFixture.componentInstance.runInFlight.set(true);
        realFixture.detectChanges();

        shareWhileOpen({ accepted: [photo('shared.png')], refused: [] });

        expect(mockImportService.isProcessing()).withContext('the service, still lowered').toBeFalse();
        expect(mockShareIntake.consumeAll).not.toHaveBeenCalled();
      }));

      // A run can settle on a card of its own (an error, photos queued for
      // later, nothing found) with the stepper past the upload step. A share
      // drained then lands there, so the stepper goes back to it: the file,
      // or the refusal, is on screen, and no card's way out leaves the
      // wizard over a share nobody saw.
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

          shareWhileOpen({ accepted: [photo('shared.png')], refused: [] });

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

          shareWhileOpen({ accepted: [photo('shared.png')], refused: [] });

          expect(real.stepper.selectedIndex).withContext('the selected step').toBe(0);
          expect(current()?.querySelector('.upload-step')).withContext('the step on screen').not.toBeNull();
          expect(rowNames()).withContext('the zone\'s rows').toContain('shared.png');
          expect(current()?.textContent).not.toContain('common.done');
        }));

        it('returns to the upload step for a share the gate refused, its reason on screen', fakeAsync(() => {
          mockImportService.importFromFile.and.returnValue(Promise.reject(new Error('bad csv')));
          settle();

          shareWhileOpen({ accepted: [], refused: [{ file: new File([], 'empty.pdf', { type: 'application/pdf' }), reason: 'empty' }] });

          expect(realFixture.componentInstance.stepper.selectedIndex).withContext('the selected step').toBe(0);
          expect(current()?.querySelector('app-file-dropzone .error-banner')?.textContent)
            .withContext('the zone\'s banner, on screen')
            .toContain('import.fileEmpty');
        }));

        // Try again clears the error and starts a run, and no run starts
        // while the stash is read: pressed then, it would leave the card
        // claiming nothing was found, and a drain that got nothing would
        // leave it there. It waits on the drain as Process does.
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

          answer({ accepted: [], refused: [] });
          tick();
          realFixture.detectChanges();

          expect(current()?.querySelector('.error-card')).withContext('the error card, once an empty stash answered').not.toBeNull();
          expect(tryAgain()?.disabled).withContext('Try again, once the stash answered').toBeFalse();
        }));
      });

      // The busy guard is read before the stash answers, so a run started
      // while it is read would take the selection the drain then changes,
      // and the drain would empty the rows the run had appended. Process
      // waits on the drain as it does on a run.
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

        answer({ accepted: [photo('shared.png')], refused: [] });
        tick();
        realFixture.detectChanges();

        expect(rowNames()).withContext('the zone\'s rows').toEqual(['shared.png', 'ledger.csv']);
        expect(processButton()?.disabled).withContext('Process, once the stash answered').toBeFalse();
      }));

      // PIN: passes before the fix, and has to keep passing after it. A stash
      // that held nothing has nothing to say, so the refusal the zone shows
      // stays. Mutation run and seen failing: the early return removed and
      // adopt taking with keepStanding false, together (either alone leaves
      // the banner).
      it('leaves the zone\'s alert alone when the stash held nothing', fakeAsync(() => {
        const answer = heldShare();
        drop(new File(['x'], 'notes.txt', { type: 'text/plain' }));

        answer({ accepted: [], refused: [] });
        tick();
        realFixture.detectChanges();

        expect(banner()?.textContent).withContext('the zone\'s banner').toContain('import.fileTypeUnsupported');
      }));

      // PIN: passes before the fix, and has to keep passing after it. A
      // preview minted once the wizard is gone has no destroy left to release
      // it. Mutation run and seen failing: adopt's destroyed guard dropped.
      it('mints no previews for a share that answers after the wizard is gone', fakeAsync(() => {
        const answer = heldShare();
        const kept = zone();
        realFixture.destroy();
        const mint = spyOn(URL, 'createObjectURL').and.callThrough();

        answer({ accepted: [photo('shared.png')], refused: [] });
        tick();

        expect(mint).withContext('blob urls minted after the destroy').not.toHaveBeenCalled();
        expect(kept.selectedFiles()).withContext('the kept zone\'s list').toEqual([]);
      }));
    });

    // Every step body is eager, so the review step's notices are in the DOM
    // without the stepper reaching it.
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
        // The figures travel with the key, so a notice that lost its numbers
        // on the way to the template fails here.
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
          // ngAfterViewInit defers the hand-off by a macrotask.
          tick();
          handed.detectChanges();

          expect((handed.nativeElement as HTMLElement).querySelector('.incomplete-notice')).not.toBeNull();
        } finally {
          history.replaceState({}, '');
        }
      }));
    });

    // The same step with nothing picked, the state a reader meets first: the
    // zone, its hint, the four file types and Browse. The zone was a
    // role="button" around Browse, axe's nested-interactive, and no pass had
    // looked at it.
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

        // Each part's pass is read back to it (expectEachContrastScored), so
        // it can only come from the part's own text. A pin. Mutations:
        // .dropzone-content given visibility: hidden, which leaves the step's
        // pass holding the rule; the step's upload-step class dropped, so no
        // step is found to score.
        it(`scores the empty zone's title, hint, file types and Browse for contrast in the ${scheme} scheme`, async () => {
          const step = uploadStep();
          expect(step).withContext('the upload step').toBeTruthy();
          if (!step) return;

          await withScheme(TestBed.inject(ThemeService), scheme, async () => {
            realFixture.detectChanges();
            // A file type's words stand beside its glyph in no element of
            // their own, so each type is scored with every element it holds
            // hidden and the pass can only come from its own text nodes, the
            // words, whatever draws the glyph (a mat-icon, a span holding a
            // ligature); Browse's words are its label. Mutation: the words
            // given visibility: hidden (each type hidden with its glyph shown,
            // and Browse's label), which leaves each unscored, where
            // .file-types and .browse-btn, scored whole, still passed on the
            // glyphs alone. Mutation: a type's glyph a bare ligature, in no
            // element, which leaves that type nothing to hide.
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

        // The zone's title heads the empty step under the page's h1, so it is
        // an h2. While the zone was a role="button", a button's children
        // being presentational, the title was out of the tree; dropping the
        // role brought its h3 in.
        it(`keeps the zone's title one level under the page's heading in the ${scheme} scheme`, async () => {
          expect(uploadStep()?.querySelector('app-file-dropzone .title')).withContext('the zone\'s title').toBeTruthy();

          await withScheme(TestBed.inject(ThemeService), scheme, async () => {
            realFixture.detectChanges();
            await expectHeadingsInOrder(realFixture.nativeElement as HTMLElement, 'the wizard');
          });
        });
      }
    });

    // The smoke walkthrough opens /import/file only with nothing picked, so no
    // axe pass had looked at the upload step with photos on it: the question
    // that asks what they are, the zone's rows and previews, and the banner a
    // refused file leaves. Swept here in both schemes, as the walkthrough
    // sweeps its routes.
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
        // Two photos and a file the zone refuses, so the rows, the previews,
        // the question and the banner all stand.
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
        // The listbox writes its value to the chips in a microtask once its
        // content is in.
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
        // The click focused the chip; let focus go so it is read at rest.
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

        // Each part's pass is read back to its words (expectEachContrastScored),
        // so it can only come from them, not from a glyph beside them.
        // Left out: the chips, whose labels axe finds overlapped (bgOverlap)
        // by the focus indicator span Material puts inside each label, and
        // leaves unscored (with that span hidden, it scores both); they are
        // measured as painted instead, in the four palettes and both states,
        // by the chips' own case above. And the previews' captions, which
        // sit on the photo and are held at AA over white paper under
        // *colours, as painted*. A pin. Mutations: .image-kind-hint given
        // visibility: hidden; the page's fill dropped (standOnThePage), which
        // leaves the question, its hint, the refusal and the previews'
        // heading unscored.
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
          const parts = labels.flatMap((label, i) => (label ? [[label, `chip ${i + 1}'s label`] as const] : []));
          const hidden = spans.filter((span): span is HTMLElement => span !== null);

          await withScheme(TestBed.inject(ThemeService), scheme, async () => {
            realFixture.detectChanges();
            await withInlineStyle(hidden, 'display: none', () => expectEachContrastScored(parts));
          });
        });

        // With photos picked the zone's title is gone, and the previews'
        // heading follows the page's h1 with none between, so it is an h2,
        // as the title is.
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

    // Material lets a press on the chip already picked take the pick away,
    // and the listbox then reports no value at all. The question always has
    // an answer: the wizard reads the photos by it and the hint under the
    // chips says which. So the picked chip keeps its fill, its checkmark and
    // aria-selected, by pointer and by either key, whichever of the two is
    // picked. With Receipts picked the press used to leave neither chip
    // selected while the photos were still read as receipts; with Statement
    // picked it switched the photos to receipts without a word.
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

    // The four things the import can do, over the steps. They were chips,
    // outlined pills with a glyph each: the shape of the step's own
    // receipt-or-statement chips, which are pressed, where these never were.
    // And at a 320px phone they stood a row each in en, 168px of them, which
    // with the header and the stepper put the upload area under the first
    // screen. Now they are a list of words, which wrap as words do.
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
        // WebKit drops the list role from a list drawn without markers, so
        // it is given back.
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

      // A pin. Mutation: the words painted in --text-disabled, under AA on
      // the page in every palette.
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

      // A 320px-wide phone is 568px tall. Above the page stand the app bar
      // (64px) and the page's own top gutter (16px), and the bottom nav takes
      // the last 64px, so the wizard's first screen is the 424px under its
      // top. The page is 288px wide there, inside the shell's 16px gutters.
      // The upload area has to start on that screen with its frame and the
      // 40px of padding over its contents in view. With the chips, en's
      // stood 480px under the wizard's top and ja's 434.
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

    // The zone's title and the previews' heading went from h3 to h2 with
    // nothing redrawn: each keeps the size, weight, line height and margins
    // it was drawn with as an h3, read off the h3s. A pin. Mutations: the
    // zone's .title rule written h3.title; the previews' rule left on
    // .image-previews h3.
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

    // The review step with everything that can stand around its rows: the
    // cut-off answer and the PDF read in part above them, the duplicate
    // warning, the date and fill-in hints below them, and Back and Continue.
    // No axe pass had looked at any of it. Material hides a step that is not
    // selected, so the step is selected first. The stepper is linear, and CDK
    // refuses a move past a step that is not yet complete without a word, so
    // the signals are written and rendered before the move, and the move is
    // checked.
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
        // A pin. Mutations: the move to the step dropped, and the move made
        // before the first render, which CDK refuses: either way the step
        // stays hidden and the pass finds nothing on it, which only the
        // move's check catches; the hints painted rgb(128, 128, 128).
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

        // Each of the step's word-holders has its pass read back to it
        // (expectEachContrastScored), so the pass can only come from its own
        // words, and each notice's and hint's are read as painted. A
        // notice's own pass would not do: its glyph holds the rule by
        // itself. Each selector must find its words, so no loop can run
        // empty. A pin. Mutations: .incomplete-notice p given visibility:
        // hidden; the hints painted rgb(128, 128, 128), which the step's
        // pass also finds; the cut-off notice's words moved out of their
        // <p>; the warning's title given visibility: hidden; the page's fill
        // dropped (standOnThePage), which leaves the header and Back
        // unscored while the step's pass still finds nothing.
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

      // The wizard sits on the page itself.
      beforeEach(() => {
        standOnThePage(realFixture.nativeElement as HTMLElement);
      });

      // A glyph is a graphic, so its floor is 3:1 (WCAG 1.4.11).
      it('paints each kind of failure in its own token, the icon at 3:1 or better on the page, in both themes', () => {
        showStep(STEP.processing);
        const kinds: readonly (readonly [string, string])[] = [
          ['quota', '--color-warning-text'],
          ['server', '--color-error-text'],
          ['rate_limit', '--color-warning-text'],
          ['timeout', '--color-warning-text'],
          ['incomplete', '--color-warning-text'],
          ['auth', '--color-error'],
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

      // The active and finished circles are the primary fill; an upcoming
      // step's number is text on the muted circle.
      it("reads an upcoming step's number at AA on its circle, in both themes", () => {
        const upcoming = part('.modern-stepper .mat-step-icon-state-number:not(.mat-step-icon-selected) .mat-step-icon-content');

        for (const theme of THEMES) {
          withTheme(theme, () => {
            expectPainted(upcoming, '--text-muted', `${theme} upcoming step number`);
          });
        }
      });

      // The muted fill is all but the page itself in light (1.01:1), so a
      // circle drawn by its fill alone leaves a bare number; 1.3:1 is about
      // what the fill alone gives in dark, where the circle reads.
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
        // Figure, then icon. The figure is 18px bold below 768px, which is not
        // large text, so it owes 4.5:1 there.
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

      // The green the success family is named for is a fill, 2.1:1 on the
      // light page, so a finished step reads in its text step. The step
      // fades between its states, so it is settled before it is read.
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

      // Mid-way, one step is under way and not yet finished: its label and
      // glyph are the indigo the active fill was given, on that fill.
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

      // The amber the warning family is named for is a fill, under 2:1 on the
      // notice's own 5% tint of it in light.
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

      // The caption sits on the photo, and a receipt is white paper: the veil
      // behind the text has to hold it at AA over white by itself.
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

      // The badge rides the filled button, whose label is white on the light
      // theme's primary and navy on the dark theme's, and the count on it is
      // 14px text.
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
