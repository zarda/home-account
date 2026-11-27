import { TestBed, fakeAsync, tick } from '@angular/core/testing';
import { signal, WritableSignal } from '@angular/core';
import { NEVER, of, throwError } from 'rxjs';
import { Timestamp } from '@angular/fire/firestore';
import {
  AIImportService,
  AI_NO_PROVIDER,
  AI_QUEUED_OFFLINE,
  IMPORT_NOT_STARTED,
  IMPORT_READBACK_FAILED,
  IMPORT_READBACK_TIMEOUT_MS,
} from './ai-import.service';
import {
  AI_CLOUD_UNAVAILABLE,
  AI_QUEUE_WRITE_FAILED,
  AI_QUEUE_WRITE_PARTIAL,
  ReceiptProcessingError,
} from '../utils/ai-error.utils';
import {
  applyCategorizations,
  UNCATEGORIZED_CATEGORY_CONFIDENCE,
  UNRESOLVED_CATEGORY_CONFIDENCE,
} from '../utils/categorization.utils';
import { parseDateInput } from '../utils/transaction-date.utils';
import { datedToday, mergeImportRows, splitImportRow } from '../utils/import-review.utils';
import { CloudLLMProviderService } from './cloud-llm-provider.service';
import { ExportService } from './export.service';
import { DuplicateDetectionService } from './duplicate-detection.service';
import { ImportHistoryService } from './import-history.service';
import { TransactionService, RECEIPT_ATTACH_FAILED, RECEIPT_IMAGE_LIMIT_ERROR } from './transaction.service';
import { BudgetService } from './budget.service';
import { AuthService } from './auth.service';
import { AIStrategyService, ProcessedTransaction, ProcessingResult } from './ai-strategy.service';
import { OfflineQueueService } from './offline-queue.service';
import { PwaService } from './pwa.service';
import { CategoryMemoryService } from './category-memory.service';
import { RagContextService } from './rag-context.service';
import { TagMemoryService } from './tag-memory.service';
import { TagSuggestionService } from './tag-suggestion.service';
import { RecurringService } from './recurring.service';
import { CategoryService } from './category.service';
import { CurrencyChoiceSessionService } from './currency-choice-session.service';
import { AnalyticsService } from './analytics.service';
import { createMockUser } from './testing/mock-auth.service';
import { createCategory, createRecurring, createTransaction } from './testing/test-data';
import { REVIEW_AMOUNT_CONFIDENCE } from '../utils/receipt-consolidation';
import { MODEL_INCOME_GRADE } from '../utils/receipt-extraction.utils';
import {
  CategorizedImportTransaction,
  Category,
  DuplicateCheck,
  ImportHistory,
  User
} from '../../models';

describe('AIImportService', () => {
  let service: AIImportService;
  let cloudLLMProvider: jasmine.SpyObj<CloudLLMProviderService>;
  let exportService: jasmine.SpyObj<ExportService>;
  let duplicateService: jasmine.SpyObj<DuplicateDetectionService>;
  let importHistoryService: jasmine.SpyObj<ImportHistoryService>;
  let transactionService: jasmine.SpyObj<TransactionService>;
  let budgetService: jasmine.SpyObj<BudgetService>;
  let authService: jasmine.SpyObj<AuthService>;
  let strategyService: jasmine.SpyObj<AIStrategyService>;
  let offlineQueue: jasmine.SpyObj<OfflineQueueService>;
  let pwaService: jasmine.SpyObj<PwaService>;
  let categoryMemory: jasmine.SpyObj<CategoryMemoryService>;
  let ragContext: jasmine.SpyObj<RagContextService>;
  let tagSuggestions: jasmine.SpyObj<TagSuggestionService>;
  let tagMemory: jasmine.SpyObj<TagMemoryService>;
  let recurringService: jasmine.SpyObj<RecurringService>;
  let currencySession: jasmine.SpyObj<CurrencyChoiceSessionService>;
  let analytics: jasmine.SpyObj<AnalyticsService>;
  let categories: WritableSignal<Category[]>;
  let rasterize: jasmine.Spy;
  let isOnlineSignal: WritableSignal<boolean>;

  const makeFile = (name: string, type: string, content = 'data'): File =>
    new File([content], name, { type });

  const noDuplicates = (txns: CategorizedImportTransaction[]): DuplicateCheck[] =>
    txns.map(t => ({ transactionId: t.id, isDuplicate: false, matchType: 'none' as const, confidence: 0 }));

  beforeEach(() => {
    cloudLLMProvider = jasmine.createSpyObj('CloudLLMProviderService', [
      'hasAnyCloudProvider',
      'categorizeTransactions',
      'extractStatementTransactions',
      'extractTransactionsFromImage',
      'extractTransactionsFromMultipleImages',
      'answerWasIncomplete'
    ]);
    cloudLLMProvider.answerWasIncomplete.and.returnValue(false);
    exportService = jasmine.createSpyObj('ExportService', ['importFromCSV']);
    duplicateService = jasmine.createSpyObj('DuplicateDetectionService', ['checkDuplicates', 'markDuplicates']);
    importHistoryService = jasmine.createSpyObj('ImportHistoryService', [
      'createPendingImport',
      'completeImport',
      'failImport',
      'getImportById'
    ]);
    transactionService = jasmine.createSpyObj('TransactionService', ['addTransaction', 'getTransactionsOnce']);
    budgetService = jasmine.createSpyObj('BudgetService', ['recalculateBudgetsForCategory']);
    budgetService.recalculateBudgetsForCategory.and.resolveTo();
    authService = jasmine.createSpyObj('AuthService', [], {
      currentUser: jasmine.createSpy('currentUser').and.returnValue(createMockUser('user123')),
      userId: jasmine.createSpy('userId').and.returnValue('user123')
    });
    strategyService = jasmine.createSpyObj('AIStrategyService', ['canUseCloud', 'canUseNative', 'processReceipt'], {
      receiptProvider: signal<'gemini' | 'openai' | 'claude' | null>('gemini'),
    });
    offlineQueue = jasmine.createSpyObj('OfflineQueueService', ['queueImage']);
    isOnlineSignal = signal(true);
    pwaService = jasmine.createSpyObj('PwaService', [], {
      isOnline: isOnlineSignal
    });

    categoryMemory = jasmine.createSpyObj<CategoryMemoryService>('CategoryMemoryService', [
      'ensureLoaded',
      'lookup',
      'remember',
      'rememberAll',
    ]);

    ragContext = jasmine.createSpyObj<RagContextService>('RagContextService', [
      'buildCategorizationGrounding',
    ]);
    // GroundingHistoryService is deliberately real here: its two dependencies
    // are already mocked, so the RAG gate is exercised rather than stubbed.
    tagSuggestions = jasmine.createSpyObj<TagSuggestionService>('TagSuggestionService', ['suggest', 'vocabularyFrom']);
    tagMemory = jasmine.createSpyObj<TagMemoryService>('TagMemoryService', ['rememberAll', 'ensureLoaded']);
    recurringService = jasmine.createSpyObj<RecurringService>('RecurringService', ['listAll']);
    currencySession = jasmine.createSpyObj('CurrencyChoiceSessionService', ['current', 'remember', 'clear']);
    currencySession.current.and.returnValue(null);
    analytics = jasmine.createSpyObj<AnalyticsService>('AnalyticsService', [
      'trackAiAssistUsed',
    ]);
    // What the account holds, as the loaded signal holds it. Every path here
    // that files a typed row reads it for a category's side — the backup
    // door's id, category memory's answer, the category a statement, PDF or
    // receipt-photo extraction named, and the camera's cloud read — and the
    // backup door also for whether the id is held and active.
    categories = signal<Category[]>([
      createCategory({ id: 'food', type: 'expense' }),
      createCategory({ id: 'housing', type: 'expense' }),
      createCategory({ id: 'other_expense', type: 'expense' }),
      createCategory({ id: 'archived_hobby', type: 'expense', isActive: false }),
      createCategory({ id: 'employment_salary', type: 'income' }),
      createCategory({ id: 'other_income', type: 'income' }),
    ]);

    // Sensible defaults
        cloudLLMProvider.hasAnyCloudProvider.and.returnValue(true);
    cloudLLMProvider.categorizeTransactions.and.callFake(async (raws) =>
      raws.map(r => ({ ...r, suggestedCategoryId: 'food', confidence: 0.8 }))
    );
    duplicateService.checkDuplicates.and.callFake(async (txns) => noDuplicates(txns));
    duplicateService.markDuplicates.and.callFake((txns) => txns);
    strategyService.canUseCloud.and.returnValue(true);
    strategyService.canUseNative.and.returnValue(false);
    offlineQueue.queueImage.and.returnValue(Promise.resolve('queued-id'));
    categoryMemory.ensureLoaded.and.resolveTo(undefined);
    categoryMemory.lookup.and.returnValue(null);
    categoryMemory.rememberAll.and.resolveTo(undefined);
    transactionService.getTransactionsOnce.and.resolveTo([]);
    ragContext.buildCategorizationGrounding.and.returnValue('');
    tagSuggestions.suggest.and.callFake(async (rows: readonly unknown[]) => rows.map(() => []));
    // A bare spy answers undefined, and tagVocabulary spreads what it gets.
    tagSuggestions.vocabularyFrom.and.returnValue([]);
    tagMemory.rememberAll.and.resolveTo(undefined);
    tagMemory.ensureLoaded.and.resolveTo(undefined);
    recurringService.listAll.and.resolveTo([]);

    TestBed.configureTestingModule({
      providers: [
        AIImportService,
        { provide: CloudLLMProviderService, useValue: cloudLLMProvider },
        { provide: ExportService, useValue: exportService },
        { provide: DuplicateDetectionService, useValue: duplicateService },
        { provide: ImportHistoryService, useValue: importHistoryService },
        { provide: TransactionService, useValue: transactionService },
        { provide: BudgetService, useValue: budgetService },
        { provide: AuthService, useValue: authService },
        { provide: AIStrategyService, useValue: strategyService },
        { provide: OfflineQueueService, useValue: offlineQueue },
        { provide: PwaService, useValue: pwaService },
        { provide: CategoryMemoryService, useValue: categoryMemory },
        { provide: RagContextService, useValue: ragContext },
        { provide: TagSuggestionService, useValue: tagSuggestions },
        { provide: TagMemoryService, useValue: tagMemory },
        { provide: RecurringService, useValue: recurringService },
        { provide: CurrencyChoiceSessionService, useValue: currencySession },
        { provide: AnalyticsService, useValue: analytics },
        { provide: CategoryService, useValue: { categories } }
      ]
    });

    service = TestBed.inject(AIImportService);
    // The pdfjs import is behind a protected seam so specs never need a canvas.
    rasterize = spyOn(
      service as unknown as { rasterizePdf: (d: ArrayBuffer) => Promise<unknown> },
      'rasterizePdf'
    );
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });

  describe('initial state', () => {
    it('should start idle', () => {
      expect(service.isProcessing()).toBeFalse();
      expect(service.processingStep()).toBeNull();
      expect(service.processingProgress()).toBe(0);
    });

    it('isOfflineMode should reflect the inverse of pwa online state', () => {
      isOnlineSignal.set(false);
      expect(service.isOfflineMode()).toBeTrue();

      isOnlineSignal.set(true);
      expect(service.isOfflineMode()).toBeFalse();
    });
  });

  describe('importFromFile routing', () => {
    it('should route image files to importFromImage', async () => {
      spyOn(service, 'importFromImage').and.returnValue(Promise.resolve({} as never));
      await service.importFromFile(makeFile('receipt.png', 'image/png'));
      expect(service.importFromImage).toHaveBeenCalled();
    });

    it('should route pdf files to importFromPDF', async () => {
      spyOn(service, 'importFromPDF').and.returnValue(Promise.resolve({} as never));
      await service.importFromFile(makeFile('statement.pdf', 'application/pdf'));
      expect(service.importFromPDF).toHaveBeenCalled();
    });

    it('should route csv files to importFromCSV', async () => {
      spyOn(service, 'importFromCSV').and.returnValue(Promise.resolve({} as never));
      await service.importFromFile(makeFile('data.csv', 'text/csv'));
      expect(service.importFromCSV).toHaveBeenCalled();
    });

    it('should route json files to importFromJSON', async () => {
      spyOn(service, 'importFromJSON').and.returnValue(Promise.resolve({} as never));
      await service.importFromFile(makeFile('backup.json', 'application/json'));
      expect(service.importFromJSON).toHaveBeenCalled();
    });

    it('should route unknown extensions to CSV via fallback file type', async () => {
      spyOn(service, 'importFromCSV').and.returnValue(Promise.resolve({} as never));
      await service.importFromFile(makeFile('mystery.dat', ''));
      expect(service.importFromCSV).toHaveBeenCalled();
    });

    it('should route spreadsheet files to CSV source', async () => {
      spyOn(service, 'importFromCSV').and.returnValue(Promise.resolve({} as never));
      await service.importFromFile(makeFile('book.xlsx', ''));
      expect(service.importFromCSV).toHaveBeenCalled();
    });
  });

  describe('importFromImage', () => {
    it('should throw and queue the image when offline and no AI available', async () => {
      strategyService.canUseCloud.and.returnValue(false);
      strategyService.canUseNative.and.returnValue(false);
      isOnlineSignal.set(false);

      await expectAsync(
        service.importFromImage(makeFile('r.png', 'image/png'))
      ).toBeRejectedWithError(AI_QUEUED_OFFLINE);
      expect(offlineQueue.queueImage).toHaveBeenCalled();
    });

    it('should throw a config error when online but no AI available', async () => {
      strategyService.canUseCloud.and.returnValue(false);
      strategyService.canUseNative.and.returnValue(false);
      isOnlineSignal.set(true);

      await expectAsync(
        service.importFromImage(makeFile('r.png', 'image/png'))
      ).toBeRejectedWithError(AI_NO_PROVIDER);
      expect(offlineQueue.queueImage).not.toHaveBeenCalled();
    });

    it('reads offline on a device that reads locally, rather than queueing', async () => {
      // The one door that runs through the strategy service, so the
      // on-device reader it names is one this door actually reaches.
      strategyService.canUseCloud.and.returnValue(false);
      strategyService.canUseNative.and.returnValue(true);
      isOnlineSignal.set(false);
      strategyService.processReceipt.and.returnValue(Promise.resolve({
        source: 'native',
        confidence: 0.9,
        processingTime: 1,
        transactions: [{
          date: '2024-06-01', description: 'Local read', amount: 12, type: 'expense',
          currency: 'JPY', confidence: 0.9,
        }],
      } as unknown as ProcessingResult));

      const result = await service.importFromImage(makeFile('r.png', 'image/png'));

      expect(result.transactions.length).toBe(1);
      expect(offlineQueue.queueImage).not.toHaveBeenCalled();
    });

    it('should process via the strategy service and build a result', async () => {
      strategyService.processReceipt.and.returnValue(Promise.resolve({
        source: 'cloud',
        confidence: 0.9,
        processingTimeMs: 10,
        diagnostics: { engine: 'cloud', provider: 'gemini', durationMs: 10 },
        transactions: [{
          date: new Date(2024, 5, 1),
          description: 'Lunch',
          amount: 12,
          type: 'expense',
          currency: 'USD',
          confidence: 0.9,
          source: 'cloud'
        }]
      }));

      const result = await service.importFromImage(makeFile('r.png', 'image/png'));

      expect(result.source).toBe('image');
      expect(result.transactions.length).toBe(1);
      expect(result.diagnostics).toEqual({ engine: 'cloud', provider: 'gemini', durationMs: 10 });
      expect(duplicateService.checkDuplicates).toHaveBeenCalled();
      expect(service.isProcessing()).toBeFalse();
    });

    it('should map strategy transaction defaults (currency, category)', async () => {
      (authService.currentUser as jasmine.Spy).and.returnValue(
        createMockUser('user123', { preferences: { ...createMockUser().preferences, baseCurrency: 'EUR' } } as Partial<User>)
      );
      strategyService.processReceipt.and.returnValue(Promise.resolve({
        source: 'native',
        confidence: 0.5,
        processingTimeMs: 5,
        diagnostics: { engine: 'native', provider: null, durationMs: 5 },
        transactions: [{
          date: new Date(2024, 5, 1),
          description: 'Item',
          amount: 3,
          type: 'expense',
          currency: '',
          confidence: 0.4,
          source: 'native'
        }]
      }));

      const result = await service.importFromImage(makeFile('r.png', 'image/png'));

      expect(result.transactions[0].currency).toBe('EUR');
      expect(result.transactions[0].suggestedCategoryId).toBe('other_expense');
      // Coerced to the catch-all for display, but graded for review rather
      // than wearing the 0.4 the extraction reported about something else.
      expect(result.transactions[0].categoryConfidence).toBe(UNRESOLVED_CATEGORY_CONFIDENCE);
      expect(result.diagnostics?.engine).toBe('native');
    });

    it('keeps the extraction confidence on a row whose category resolved', async () => {
      strategyService.processReceipt.and.returnValue(Promise.resolve({
        source: 'native',
        confidence: 0.88,
        processingTimeMs: 5,
        transactions: [{
          date: new Date(2024, 5, 1),
          description: 'Item',
          amount: 3,
          type: 'expense',
          currency: 'EUR',
          confidence: 0.88,
          source: 'native',
          suggestedCategoryId: 'food_groceries'
        }]
      }));

      const result = await service.importFromImage(makeFile('r.png', 'image/png'));

      expect(result.transactions[0].suggestedCategoryId).toBe('food_groceries');
      expect(result.transactions[0].categoryConfidence).toBe(0.88);
    });

    it('grades a row nothing attempted to categorize at the floor, not the review grade', async () => {
      // The regex reader's shape: no category, and it says so of itself.
      strategyService.processReceipt.and.returnValue(Promise.resolve({
        source: 'native',
        confidence: 0.77,
        processingTimeMs: 5,
        transactions: [{
          date: new Date(2024, 5, 1),
          description: 'Item',
          amount: 3,
          type: 'expense',
          currency: 'EUR',
          confidence: 0.77,
          source: 'native',
          categoryAttempted: false
        }]
      }));

      const result = await service.importFromImage(makeFile('r.png', 'image/png'));

      expect(result.transactions[0].suggestedCategoryId).toBe('other_expense');
      expect(result.transactions[0].categoryConfidence).toBe(UNCATEGORIZED_CATEGORY_CONFIDENCE);
    });

    it('should re-throw non-retryable strategy errors without falling back', async () => {
      strategyService.processReceipt.and.returnValue(Promise.reject(new Error('401 unauthorized')));

      await expectAsync(
        service.importFromImage(makeFile('r.png', 'image/png'))
      ).toBeRejectedWithError(/API key/);
      expect(cloudLLMProvider.extractTransactionsFromImage).not.toHaveBeenCalled();
    });

    it('should fall back to provider extraction on a retryable strategy error', async () => {
      strategyService.processReceipt.and.returnValue(Promise.reject(new Error('503 service unavailable')));
      cloudLLMProvider.extractTransactionsFromImage.and.returnValue(Promise.resolve([{
        date: '2024-06-01',
        description: 'Fallback item',
        amount: 7,
        type: 'expense',
        currency: 'USD'
      }]));

      const result = await service.importFromImage(makeFile('r.png', 'image/png'));

      expect(cloudLLMProvider.extractTransactionsFromImage).toHaveBeenCalled();
      expect(result.diagnostics).toEqual(jasmine.objectContaining({
        engine: 'cloud', provider: 'gemini',
      }));
      expect(result.transactions.length).toBe(1);
    });

    it("carries the single-shot read's type grade to the review row", async () => {
      // The façade stands in for gemini.service.ts here: it answers with the
      // one income row the summary reader files for a refund (ADR 0162), and
      // this door has to hand that row's grade on rather than re-derive it.
      const warn = spyOn(console, 'warn');
      strategyService.processReceipt.and.returnValue(Promise.reject(new Error('503 service unavailable')));
      cloudLLMProvider.extractTransactionsFromImage.and.returnValue(Promise.resolve([{
        date: '2024-06-01',
        description: 'Returned jacket',
        amount: 40,
        type: 'income',
        currency: 'USD',
        typeConfidence: MODEL_INCOME_GRADE,
      }]));

      const result = await service.importFromImage(makeFile('r.png', 'image/png'));

      expect(result.transactions[0].type).toBe('income');
      expect(result.transactions[0].fieldConfidence).toEqual({ type: MODEL_INCOME_GRADE });
      expect(warn).toHaveBeenCalledOnceWith(
        '[AIImport] Strategy processing failed:', 'server', jasmine.any(Error)
      );
    });

    it('wraps a direct-provider failure with cloud diagnostics', async () => {
      cloudLLMProvider.extractTransactionsFromMultipleImages.and.rejectWith(new Error('503 service unavailable'));

      const failure = await service
        .importFromMultipleImages([makeFile('r.png', 'image/png')])
        .catch(e => e);

      expect(failure).toBeInstanceOf(ReceiptProcessingError);
      expect(failure.message).toBe('503 service unavailable');
      expect(failure.diagnostics).toEqual(jasmine.objectContaining({
        engine: 'cloud', provider: 'gemini', errorType: 'server',
      }));
    });

    it('should fall back to provider extraction when the strategy returns zero transactions', async () => {
      strategyService.processReceipt.and.returnValue(Promise.resolve({
        source: 'cloud', confidence: 0, processingTimeMs: 1, transactions: []
      }));
      cloudLLMProvider.extractTransactionsFromImage.and.returnValue(Promise.resolve([{
        date: '2024-06-02', description: 'Item', amount: 4, type: 'expense', currency: 'USD'
      }]));

      const result = await service.importFromImage(makeFile('r.png', 'image/png'));

      expect(cloudLLMProvider.extractTransactionsFromImage).toHaveBeenCalled();
      expect(result.transactions.length).toBe(1);
    });

    it('should throw when falling back but no provider is configured', async () => {
      strategyService.processReceipt.and.returnValue(Promise.resolve({
        source: 'cloud', confidence: 0, processingTimeMs: 1, transactions: []
      }));
      cloudLLMProvider.hasAnyCloudProvider.and.returnValue(false);

      await expectAsync(
        service.importFromImage(makeFile('r.png', 'image/png'))
      ).toBeRejectedWithError(AI_NO_PROVIDER);
    });

    it('marks a row the strategy service flagged as fallen back', async () => {
      // The row arrives on EUR against the account's USD base, so the
      // currency assertion below can tell the base substitution from a
      // value that was simply passed through.
      strategyService.processReceipt.and.returnValue(Promise.resolve({
        source: 'cloud',
        confidence: 0.9,
        processingTimeMs: 10,
        transactions: [{
          date: new Date(2024, 5, 1),
          description: 'Lunch',
          amount: 12,
          type: 'expense',
          currency: 'EUR',
          currencyFellBack: true,
          confidence: 0.9,
          source: 'cloud'
        }]
      }));

      const result = await service.importFromImage(makeFile('r.png', 'image/png'));

      expect(result.transactions[0].currency).toBe('USD');
      expect(result.transactions[0].currencyFellBack).toBeTrue();
    });

    it('does not mark a row whose currency the strategy service read', async () => {
      strategyService.processReceipt.and.returnValue(Promise.resolve({
        source: 'cloud',
        confidence: 0.9,
        processingTimeMs: 10,
        transactions: [{
          date: new Date(2024, 5, 1),
          description: 'Lunch',
          amount: 12,
          type: 'expense',
          currency: 'EUR',
          confidence: 0.9,
          source: 'cloud'
        }]
      }));

      const result = await service.importFromImage(makeFile('r.png', 'image/png'));

      expect(result.transactions[0].currency).toBe('EUR');
      expect('currencyFellBack' in result.transactions[0]).toBeFalse();
    });

    it('carries the receipt country onto the reviewed row as a mark', async () => {
      strategyService.processReceipt.and.returnValue(Promise.resolve({
        source: 'cloud', confidence: 0.9, processingTimeMs: 5,
        transactions: [
          {
            date: new Date(2024, 5, 1), description: 'Item', amount: 3, type: 'expense',
            currency: 'JPY', confidence: 0.9, source: 'cloud', receiptCountry: 'JP',
          },
          {
            date: new Date(2024, 5, 1), description: 'No Country', amount: 4, type: 'expense',
            currency: 'JPY', confidence: 0.9, source: 'cloud',
          },
        ],
      }));

      const result = await service.importFromImage(makeFile('r.png', 'image/png'));

      expect(result.transactions[0].receiptCountry).toBe('JP');
      expect('receiptCountry' in result.transactions[1]).toBeFalse();
    });
  });

  describe('convertStrategyResultToCategories', () => {
    const processed = (rows: Partial<ProcessedTransaction>[]): ProcessingResult => ({
      source: 'cloud', confidence: 0.9, processingTimeMs: 1,
      transactions: rows.map(r => ({
        date: new Date(2024, 5, 1), description: 'Row', amount: 10, type: 'expense',
        currency: 'USD', confidence: 0.9, source: 'cloud', ...r,
      })),
    });

    beforeEach(() => {
      spyOnProperty(navigator, 'language', 'get').and.returnValue('en-US');
    });

    it('carries the photo mapping and receipt group, which the camera converter used to build by hand', () => {
      const rows = service.convertStrategyResultToCategories(processed([
        { receiptId: 1, imageIndex: 1 },
        { receiptId: 2, imageIndex: 0, mergedFromImages: [0, 1] },
        { imageIndex: 0 },
        {},
      ]));

      expect(rows[0].imageMetadata).toEqual(jasmine.objectContaining({ imageIndex: 1, imageId: 'image_1', receiptId: 1 }));
      expect(rows[1].imageMetadata?.mergedFromImages).toEqual([0, 1]);
      expect(rows[2].imageMetadata?.receiptId).toBeUndefined();
      expect(rows[2].imageMetadata?.imageIndex).toBe(0);
      // No photo mapping at all (the single-image door): no metadata block.
      expect(rows[3].imageMetadata).toBeUndefined();
    });

    it('keeps the fallen-back mark, the location, the receipt country and the review flag', () => {
      const [row] = service.convertStrategyResultToCategories(processed([
        {
          currency: 'USD', currencyFellBack: true, location: { name: 'Seoul', country: 'KR' },
          receiptCountry: 'KR', fieldConfidence: { amount: 0.5 },
        },
      ]));

      expect(row.currencyFellBack).toBeTrue();
      expect(row.location).toEqual({ name: 'Seoul', country: 'KR' });
      expect(row.receiptCountry).toBe('KR');
      // The item-sum fallback flag, which the camera spec used to pin on its own converter.
      expect(row.fieldConfidence).toEqual({ amount: 0.5 });
    });

    it('offers the receipt country\'s currency on a fallen-back row, and nothing on a read one', () => {
      const rows = service.convertStrategyResultToCategories(processed([
        { currency: 'USD', currencyFellBack: true, receiptCountry: 'KR' },
        { currency: 'USD', currencyFellBack: false, receiptCountry: 'KR' },
      ]));

      expect(rows[0].currencySuggestion).toEqual({ code: 'KRW', country: 'KR', reason: 'receipt' });
      expect('currencySuggestion' in rows[1]).toBeFalse();
    });

    // No "never a position" clause here: ProcessedTransaction carries no
    // positionCountry field for a rung to read, so there is no evidence a
    // case here could supply and assert was ignored — the ladder's position
    // rung only exists on the transaction form's own call into
    // suggestCurrency, built from the device's own coordinates, and that is
    // where a case belongs pinning it never reaches the import review path.
    it('offers the session choice, then the locale', () => {
      currencySession.current.and.returnValue('THB');
      expect(service.convertStrategyResultToCategories(processed([
        { currency: 'USD', currencyFellBack: true },
      ]))[0].currencySuggestion).toEqual({ code: 'THB', reason: 'session' });

      currencySession.current.and.returnValue(null);
      (Object.getOwnPropertyDescriptor(navigator, 'language')?.get as jasmine.Spy).and.returnValue('ja-JP');
      expect(service.convertStrategyResultToCategories(processed([
        { currency: 'USD', currencyFellBack: true },
      ]))[0].currencySuggestion).toEqual({ code: 'JPY', country: 'JP', reason: 'locale' });
    });

    it('offers nothing equal to what the row already shows', () => {
      expect('currencySuggestion' in service.convertStrategyResultToCategories(processed([
        { currency: 'USD', currencyFellBack: true, receiptCountry: 'US' },
      ]))[0]).toBeFalse();
    });

    it('marks a strategy row whose producer graded the date at zero', () => {
      const now = new Date(2026, 7, 20, 9, 30);
      jasmine.clock().install();
      jasmine.clock().mockDate(now);
      try {
        const [row] = service.convertStrategyResultToCategories(processed([
          { date: new Date(2024, 5, 1), fieldConfidence: { date: 0 } },
        ]));

        expect(+row.date).toBe(+now);
        expect(row.dateAssumed).toBeTrue();
        expect(row.fieldConfidence?.date).toBe(0);
      } finally {
        jasmine.clock().uninstall();
      }
    });

    it('keeps a confident date untouched', () => {
      const original = new Date(2024, 5, 1);
      const [row] = service.convertStrategyResultToCategories(processed([
        { date: original, fieldConfidence: { date: 0.9 } },
      ]));

      expect(+row.date).toBe(+original);
      expect('dateAssumed' in row).toBeFalse();
      expect(row.fieldConfidence?.date).toBe(0.9);
    });

    it('rounds the figure to the row\'s own currency', () => {
      const [row] = service.convertStrategyResultToCategories(processed([
        { amount: 538.4, currency: 'JPY' },
      ]));

      expect(row.amount).toBe(538);
    });

    it('shows a negative reading as its absolute, with the row\'s type kept', () => {
      // The write flipped the sign anyway; the card now shows the figure the
      // ledger will hold. Type is income here, opposite of what a
      // sign-derived type would call it, so the assertion below only passes
      // if the row's own type survives rather than being recomputed from
      // the (now-positive) sign.
      const [row] = service.convertStrategyResultToCategories(processed([
        { amount: -12.5, currency: 'USD', type: 'income' },
      ]));

      expect(row.amount).toBe(12.5);
      expect(row.type).toBe('income');
    });

    it('files a typed row only under its own side of the ledger', () => {
      // The camera's cloud read names a category per row. A refund it named
      // an expense category, or left unnamed, still belongs on the income
      // side; a name that fits the row keeps its own grade.
      const rows = service.convertStrategyResultToCategories(processed([
        { type: 'income', suggestedCategoryId: 'food', confidence: 0.9 },
        { type: 'income', suggestedCategoryId: undefined, confidence: 0.9 },
        { type: 'income', suggestedCategoryId: 'employment_salary', confidence: 0.85 },
        { type: 'expense', suggestedCategoryId: 'employment_salary', confidence: 0.85 },
      ]));

      expect(rows.map(r => [r.suggestedCategoryId, r.categoryConfidence])).toEqual([
        ['other_income', UNRESOLVED_CATEGORY_CONFIDENCE],
        ['other_income', UNRESOLVED_CATEGORY_CONFIDENCE],
        ['employment_salary', 0.85],
        ['other_expense', UNRESOLVED_CATEGORY_CONFIDENCE],
      ]);
    });

    it('carries an on-device type grade to the review card beside the other grades', () => {
      // A pin: the converter builds the row field by field and already copies
      // the grades whole, and this keeps the type grade the card flags among
      // them. An on-device read, one receipt per photo: a refund slip the
      // regex lane filed as income, nothing categorized.
      const [row] = service.convertStrategyResultToCategories(processed([
        {
          source: 'native', type: 'income', categoryAttempted: false,
          fieldConfidence: { amount: 0.8, date: 0.9, type: 0.5 },
        },
      ]));

      expect(row.type).toBe('income');
      expect(row.fieldConfidence).toEqual({ amount: 0.8, date: 0.9, type: 0.5 });
      expect([row.suggestedCategoryId, row.categoryConfidence])
        .toEqual(['other_income', UNCATEGORIZED_CATEGORY_CONFIDENCE]);
    });

    it('marks a row the device read, whose grades are the reader\'s policy', () => {
      // The card and the form name the scan for such a row's doubted amount
      // and date, rather than quote a percentage no model reported.
      const [row] = service.convertStrategyResultToCategories(processed([
        { source: 'native', fieldConfidence: { amount: 0.6, date: 0.9 } },
      ]));

      expect(row.readOnDevice).toBeTrue();
    });

    it('leaves a row the cloud read unmarked, its grades the ones its model reported', () => {
      // A pin. Mutation: mark every strategy row. Absent, not undefined.
      const [row] = service.convertStrategyResultToCategories(processed([
        { source: 'cloud', fieldConfidence: { amount: 0.6, date: 0.9 } },
      ]));

      expect('readOnDevice' in row).toBeFalse();
    });

    it('names the lane that suggested a kept category, and nothing for a fallback', () => {
      // The grade a kept category wears is the row's own confidence: the
      // device's measures the text and a cloud reader's the whole answer.
      // The chip names the lane and quotes neither as a category confidence.
      const rows = service.convertStrategyResultToCategories(processed([
        { source: 'native', type: 'expense', suggestedCategoryId: 'food', confidence: 0.9 },
        { source: 'cloud', type: 'expense', suggestedCategoryId: 'food', confidence: 0.85 },
        { source: 'native', type: 'expense', suggestedCategoryId: undefined, confidence: 0.9 },
        { source: 'cloud', type: 'income', suggestedCategoryId: 'food', confidence: 0.9 },
      ]));

      expect(rows.map(r => r.categorySource)).toEqual(['device', 'reader', undefined, undefined]);
      expect('categorySource' in rows[2]).toBeFalse();
    });

    it('carries why a cloud row\'s grade is the app\'s own, and nothing on a row without one', () => {
      const rows = service.convertStrategyResultToCategories(processed([
        { source: 'cloud', fieldConfidence: { amount: 0.5, date: 0 }, fieldDoubt: { amount: 'itemSum', date: 'unread' } },
        { source: 'cloud', fieldConfidence: { amount: 0.6, date: 0.9 } },
      ]));

      expect(rows[0].fieldDoubt).toEqual({ amount: 'itemSum', date: 'unread' });
      expect('fieldDoubt' in rows[1]).toBeFalse();
    });
  });

  describe('remembered categories', () => {
    const oneItem = () => [
      { date: '2024-06-01', description: 'STARBUCKS', amount: 5, type: 'expense' as const,
        currency: 'JPY', imageIndex: 0, confidence: 0.9, receiptId: 1 },
    ];

    it('uses a remembered category without asking the model', async () => {
      // The whole point: a merchant the user has already corrected costs no
      // tokens and gets the same answer every time.
      categoryMemory.lookup.and.returnValue('food_coffee');
      cloudLLMProvider.extractTransactionsFromMultipleImages.and.resolveTo(oneItem());

      const result = await service.importFromMultipleImages([makeFile('a.png', 'image/png')]);

      expect(cloudLLMProvider.categorizeTransactions).not.toHaveBeenCalled();
      expect(result.transactions[0].suggestedCategoryId).toBe('food_coffee');
    });

    it('warns on the result when the answer was cut short', async () => {
      // The rows are real; what is missing is whatever came after the break,
      // so the review step has to be told rather than shown a short receipt
      // that looks complete (#331).
      cloudLLMProvider.extractTransactionsFromMultipleImages.and.resolveTo(oneItem());
      cloudLLMProvider.answerWasIncomplete.and.returnValue(true);

      const result = await service.importFromMultipleImages([makeFile('a.png', 'image/png')]);

      expect(result.transactions.length).toBe(1);
      expect(result.warnings.some(w => w.type === 'parse_error')).toBeTrue();
    });

    it('says nothing when the answer arrived whole', async () => {
      cloudLLMProvider.extractTransactionsFromMultipleImages.and.resolveTo(oneItem());

      const result = await service.importFromMultipleImages([makeFile('a.png', 'image/png')]);

      expect(result.warnings.some(w => w.type === 'parse_error')).toBeFalse();
    });

    it('stamps a remembered category just below certainty', async () => {
      // 1.0 means "the user confirmed this row". A remembered category is
      // strong evidence about the merchant, not agreement about this row, so a
      // wrong memory still reads as a suggestion worth scanning.
      categoryMemory.lookup.and.returnValue('food_coffee');
      cloudLLMProvider.extractTransactionsFromMultipleImages.and.resolveTo(oneItem());

      const result = await service.importFromMultipleImages([makeFile('a.png', 'image/png')]);

      expect(result.transactions[0].categoryConfidence).toBe(0.95);
      expect(result.transactions[0].categorySource).toBe('memory');
      expect(result.transactions[0].categoryConfidence).toBeLessThan(1);
    });

    it('asks the model only about the merchants it does not know', async () => {
      categoryMemory.lookup.and.callFake((d: string) =>
        d === 'STARBUCKS' ? 'food_coffee' : null
      );
      cloudLLMProvider.extractTransactionsFromMultipleImages.and.resolveTo([
        ...oneItem(),
        { date: '2024-06-01', description: 'NEW PLACE', amount: 9, type: 'expense' as const,
          currency: 'JPY', imageIndex: 0, confidence: 0.9, receiptId: 2 },
      ]);

      const result = await service.importFromMultipleImages([makeFile('a.png', 'image/png')]);

      const asked = cloudLLMProvider.categorizeTransactions.calls.mostRecent().args[0];
      expect(asked.length).toBe(1);
      expect(asked[0].description).toBe('NEW PLACE');
      // The row's own direction reaches the categoriser, which narrows its
      // catalogue and checks its answer by it; the sign alone never does.
      expect(asked[0].type)
        .withContext('the categoriser gets the row\'s own direction to narrow and check by, never the sign alone')
        .toBe('expense');
      // The model's answers must land back on the rows it was asked about.
      const starbucks = result.transactions.find(t => t.description === 'STARBUCKS');
      const newPlace = result.transactions.find(t => t.description === 'NEW PLACE');
      expect(starbucks?.suggestedCategoryId).toBe('food_coffee');
      expect(newPlace?.suggestedCategoryId).toBe('food');
    });

    it('grounds categorization in the user\'s history when RAG is on', async () => {
      authService.currentUser.and.returnValue({
        preferences: { baseCurrency: 'JPY', ragInsightsLevel: 'standard' },
      } as never);
      ragContext.buildCategorizationGrounding.and.returnValue(
        'How this user usually categorizes these merchants:\n- STARBUCKS → Coffee (food_coffee)'
      );
      // An empty history is, by design, nothing to ground in.
      transactionService.getTransactionsOnce.and.resolveTo([createTransaction()]);
      cloudLLMProvider.extractTransactionsFromMultipleImages.and.resolveTo(oneItem());

      await service.importFromMultipleImages([makeFile('a.png', 'image/png')]);

      const grounding = cloudLLMProvider.categorizeTransactions.calls.mostRecent().args[1];
      expect(grounding).toContain('STARBUCKS → Coffee');
    });

    it('sends no grounding when RAG is off', async () => {
      // Off must leave the prompt exactly as it was before grounding existed,
      // and no transaction history leaves the device.
      authService.currentUser.and.returnValue({
        preferences: { baseCurrency: 'JPY', ragInsightsLevel: 'off' },
      } as never);
      cloudLLMProvider.extractTransactionsFromMultipleImages.and.resolveTo(oneItem());

      await service.importFromMultipleImages([makeFile('a.png', 'image/png')]);

      expect(cloudLLMProvider.categorizeTransactions.calls.mostRecent().args[1]).toBeUndefined();
      expect(ragContext.buildCategorizationGrounding).not.toHaveBeenCalled();
    });

    it('categorizes unaided when the grounding cannot be built', async () => {
      spyOn(console, 'warn');
      authService.currentUser.and.returnValue({
        preferences: { baseCurrency: 'JPY', ragInsightsLevel: 'standard' },
      } as never);
      transactionService.getTransactionsOnce.and.rejectWith(new Error('offline'));
      cloudLLMProvider.extractTransactionsFromMultipleImages.and.resolveTo(oneItem());

      const result = await service.importFromMultipleImages([makeFile('a.png', 'image/png')]);

      expect(cloudLLMProvider.categorizeTransactions).toHaveBeenCalled();
      expect(result.transactions.length).toBe(1);
    });

    it('skips the model entirely when every merchant is remembered', async () => {
      categoryMemory.lookup.and.returnValue('food_coffee');
      cloudLLMProvider.extractTransactionsFromMultipleImages.and.resolveTo(oneItem());

      await service.importFromMultipleImages([makeFile('a.png', 'image/png')]);

      expect(cloudLLMProvider.categorizeTransactions).not.toHaveBeenCalled();
    });

    it('marks a row whose currency nobody read, and leaves a read one unmarked', async () => {
      authService.currentUser.and.returnValue({ preferences: { baseCurrency: 'JPY' } } as never);
      const rows = oneItem();
      rows[0].currency = '';
      cloudLLMProvider.extractTransactionsFromMultipleImages.and.resolveTo(rows);

      const result = await service.importFromMultipleImages([makeFile('a.png', 'image/png')]);

      expect(result.transactions[0].currency).toBe('JPY');
      expect(result.transactions[0].currencyFellBack).toBeTrue();
    });

    it('does not mark a row whose currency was read', async () => {
      const rows = oneItem();
      rows[0].currency = 'USD';
      cloudLLMProvider.extractTransactionsFromMultipleImages.and.resolveTo(rows);

      const result = await service.importFromMultipleImages([makeFile('a.png', 'image/png')]);

      expect(result.transactions[0].currency).toBe('USD');
      expect('currencyFellBack' in result.transactions[0]).toBeFalse();
    });
  });

  describe('suggested tags', () => {
    const oneItem = (overrides: Record<string, unknown> = {}) => [{
      date: '2024-06-01', description: 'STARBUCKS', amount: 5, type: 'expense' as const,
      currency: 'JPY', imageIndex: 0, confidence: 0.9, receiptId: 1,
      ...overrides,
    }];

    it('stamps the offered tags on the row and keeps a copy of the offer', async () => {
      // `tags` is what the card shows and the user edits; `suggestedTags` is
      // what was offered, so the confirm step can tell a removal from a row
      // that never had any.
      tagSuggestions.suggest.and.resolveTo([['coffee', 'work']]);
      cloudLLMProvider.extractTransactionsFromMultipleImages.and.resolveTo(oneItem());

      const result = await service.importFromMultipleImages([makeFile('a.png', 'image/png')]);

      expect(result.transactions[0].tags).toEqual(['coffee', 'work']);
      expect(result.transactions[0].suggestedTags).toEqual(['coffee', 'work']);
    });

    it('never offers tags for a row the source already tagged', async () => {
      // The source read them off the document; a suggestion would argue with
      // what is actually printed there.
      cloudLLMProvider.extractTransactionsFromMultipleImages.and.resolveTo([
        ...oneItem({ tags: ['groceries'] }),
        ...oneItem({ description: 'NEW PLACE', receiptId: 2 }),
      ]);

      const result = await service.importFromMultipleImages([makeFile('a.png', 'image/png')]);

      const asked = tagSuggestions.suggest.calls.mostRecent().args[0];
      expect(asked.length).toBe(1);
      expect(asked[0].description).toBe('NEW PLACE');
      expect(result.transactions[0].tags).toEqual(['groceries']);
      expect(result.transactions[0].suggestedTags).toBeUndefined();
    });

    it('reads no history and grounds nothing when RAG is off', async () => {
      authService.currentUser.and.returnValue({
        preferences: { baseCurrency: 'JPY', ragInsightsLevel: 'off' },
      } as never);
      cloudLLMProvider.extractTransactionsFromMultipleImages.and.resolveTo(oneItem());

      await service.importFromMultipleImages([makeFile('a.png', 'image/png')]);

      expect(tagSuggestions.suggest.calls.mostRecent().args[1]).toEqual([]);
      expect(transactionService.getTransactionsOnce).not.toHaveBeenCalled();
      expect(cloudLLMProvider.categorizeTransactions.calls.mostRecent().args[1]).toBeUndefined();
    });

    it('hands the same recent history to the suggester and the grounding', async () => {
      authService.currentUser.and.returnValue({
        preferences: { baseCurrency: 'JPY', ragInsightsLevel: 'standard' },
      } as never);
      const history = [createTransaction()];
      transactionService.getTransactionsOnce.and.resolveTo(history);
      cloudLLMProvider.extractTransactionsFromMultipleImages.and.resolveTo(oneItem());

      await service.importFromMultipleImages([makeFile('a.png', 'image/png')]);

      expect(tagSuggestions.suggest.calls.mostRecent().args[1]).toEqual(history);
      // One read for both groundings, not one each.
      expect(transactionService.getTransactionsOnce).toHaveBeenCalledTimes(1);
    });

    it('offers tags on a receipt the strategy service read', async () => {
      tagSuggestions.suggest.and.resolveTo([['coffee']]);
      strategyService.processReceipt.and.resolveTo({
        source: 'cloud',
        confidence: 0.9,
        processingTimeMs: 10,
        transactions: [{
          date: new Date(2024, 5, 1), description: 'STARBUCKS', amount: 5,
          type: 'expense', currency: 'JPY', confidence: 0.9, source: 'cloud',
        }],
      });

      const result = await service.importFromImage(makeFile('r.png', 'image/png'));

      expect(result.transactions[0].tags).toEqual(['coffee']);
    });

    it('offers tags on the single-shot fallback too', async () => {
      // The two branches of importFromImage build their rows differently, so
      // wiring one and not the other is exactly the mistake to pin.
      tagSuggestions.suggest.and.resolveTo([['coffee']]);
      strategyService.processReceipt.and.returnValue(Promise.resolve({
        source: 'cloud', confidence: 0, processingTimeMs: 1, transactions: [],
      }));
      cloudLLMProvider.extractTransactionsFromImage.and.resolveTo([
        { date: '2024-06-01', description: 'STARBUCKS', amount: 5, type: 'expense', currency: 'JPY' },
      ]);

      const result = await service.importFromImage(makeFile('r.png', 'image/png'));

      expect(cloudLLMProvider.extractTransactionsFromImage).toHaveBeenCalled();
      expect(result.transactions[0].tags).toEqual(['coffee']);
    });

    it('offers tags on a statement, a PDF and a CSV', async () => {
      tagSuggestions.suggest.and.resolveTo([['coffee']]);
      cloudLLMProvider.extractStatementTransactions.and.resolveTo([
        { date: '2024-06-01', description: 'STARBUCKS', amount: 5, type: 'expense', currency: 'JPY' },
      ]);
      exportService.importFromCSV.and.returnValue(Promise.resolve([
        { date: new Date(2024, 5, 1), description: 'STARBUCKS', amount: 5, type: 'expense', currency: 'JPY' },
      ] as never));
      rasterize.and.resolveTo({ pages: ['page-1'], totalPages: 1, truncated: false });
      const pdf = makeFile('s.pdf', 'application/pdf');
      (pdf as unknown as { arrayBuffer: () => Promise<ArrayBuffer> }).arrayBuffer =
        () => Promise.resolve(new ArrayBuffer(8));

      const statementResult = await service.importFromStatementImages([makeFile('s.png', 'image/png')]);
      const pdfResult = await service.importFromPDF(pdf);
      const csvResult = await service.importFromCSV(makeFile('s.csv', 'text/csv'));

      expect(statementResult.transactions[0].tags).toEqual(['coffee']);
      expect(pdfResult.transactions[0].tags).toEqual(['coffee']);
      expect(csvResult.transactions[0].tags).toEqual(['coffee']);
    });

    it('never asks for suggestions on a backup restore', async () => {
      // A backup row already carries whatever tags its transaction had.
      const backup = JSON.stringify({
        transactions: [{ description: 'STARBUCKS', amount: 5, type: 'expense', currency: 'JPY' }],
      });

      await service.importFromJSON(makeFile('b.json', 'application/json', backup));

      expect(tagSuggestions.suggest).not.toHaveBeenCalled();
    });
  });

  describe('the account\'s base currency', () => {
    it('reports what the account files in', () => {
      // The review card's hand-added rows need a currency before any row
      // exists to copy one from, and the expression the import doors already
      // read is the one that answers it.
      authService.currentUser.and.returnValue({ preferences: { baseCurrency: 'KRW' } } as never);

      expect(service.baseCurrency()).toBe('KRW');
    });

    it('falls back to USD with no account signed in', () => {
      (authService.currentUser as jasmine.Spy).and.returnValue(null);

      expect(service.baseCurrency()).toBe('USD');
    });
  });

  describe('the tag vocabulary', () => {
    /** Only the tags matter here; the rest is the shape the card holds. */
    const taggedRows = (...tags: string[][]): CategorizedImportTransaction[] =>
      tags.map((rowTags, index) => ({
        id: `r${index}`,
        description: 'STARBUCKS',
        amount: 5,
        currency: 'JPY',
        date: new Date(2024, 5, 1),
        type: 'expense' as const,
        suggestedCategoryId: 'food',
        categoryConfidence: 0.9,
        isDuplicate: false,
        selected: true,
        tags: rowTags,
      }));

    it('waits for the memory before reading what it remembers', async () => {
      // The JSON door and a CSV that carried its own tags never run
      // `suggest`, so memory can still be cold when the card asks. Reading it
      // mid-load answers a vocabulary short of everything this user files by.
      let release!: () => void;
      tagMemory.ensureLoaded.and.returnValue(new Promise<void>(resolve => (release = resolve)));
      tagSuggestions.vocabularyFrom.and.returnValue(['museum']);

      const pending = service.tagVocabulary([]);
      await Promise.resolve();
      expect(tagSuggestions.vocabularyFrom).not.toHaveBeenCalled();

      release();

      expect(await pending).toEqual(['museum']);
    });

    it('unions the memory, the history and the batch\'s own tags, spelled one way', async () => {
      authService.currentUser.and.returnValue({
        preferences: { baseCurrency: 'JPY', ragInsightsLevel: 'standard' },
      } as never);
      const history = [createTransaction()];
      transactionService.getTransactionsOnce.and.resolveTo(history);
      tagSuggestions.vocabularyFrom.and.returnValue(['coffee', 'work']);

      const vocabulary = await service.tagVocabulary(taggedRows(['Coffee '], ['reimbursable', 'work']));

      expect(tagSuggestions.vocabularyFrom)
        .withContext('the same recent window the suggester is grounded on')
        .toHaveBeenCalledWith(history);
      // 'Coffee ' is the row's own spelling of a tag already in the account:
      // normalized it is the same entry, and the list offers it once.
      expect(vocabulary).toEqual(['coffee', 'work', 'reimbursable']);
    });

    it('still answers what it could gather when the memory read fails', async () => {
      // The list is an offer, never a gate: the input takes a hand-typed tag
      // whichever door failed, so a throw here would only break the card.
      spyOn(console, 'warn');
      tagMemory.ensureLoaded.and.rejectWith(new Error('offline'));

      const vocabulary = await service.tagVocabulary(taggedRows(['Lunch']));

      expect(vocabulary).toEqual(['lunch']);
    });
  });

  describe('offered recurring rules', () => {
    const oneItem = (overrides: Record<string, unknown> = {}) => [{
      date: '2024-06-01', description: 'NETFLIX.COM', amount: 15.99, type: 'expense' as const,
      currency: 'USD', imageIndex: 0, confidence: 0.9, receiptId: 1,
      ...overrides,
    }];

    it('offers the active rule a row looks like, unchecked', async () => {
      // The offer is a suggestion, not a link: `recurringMatch` is what the
      // card shows, and `recurringId` stays absent until somebody accepts.
      const netflix = createRecurring({ name: 'Netflix', amount: 15.99, currency: 'USD' });
      recurringService.listAll.and.resolveTo([netflix]);
      cloudLLMProvider.extractTransactionsFromMultipleImages.and.resolveTo(oneItem());

      const result = await service.importFromMultipleImages([makeFile('a.png', 'image/png')]);

      expect(result.transactions[0].recurringMatch).toEqual({ id: netflix.id, name: 'Netflix' });
      expect(result.transactions[0].recurringId).toBeUndefined();
      // The recurring_occurrence verdict reads `recurringMatch`, so the offer
      // has to be on the row before duplicate detection ever sees it.
      expect(duplicateService.checkDuplicates.calls.mostRecent().args[0][0].recurringMatch?.id)
        .toBe(netflix.id);
    });

    it('checks the printed figure of a row whose currency nobody read', async () => {
      // The row has no currency of its own, so it reaches the matcher on the
      // base with the fallen-back mark, and the figure is compared against
      // the rule's whatever currency the rule keeps.
      const netflixJpy = createRecurring({ name: 'Netflix', amount: 1500, currency: 'JPY' });
      recurringService.listAll.and.resolveTo([netflixJpy]);
      cloudLLMProvider.extractTransactionsFromMultipleImages.and.resolveTo(
        oneItem({ currency: '', amount: 1480 })
      );

      const near = await service.importFromMultipleImages([makeFile('a.png', 'image/png')]);

      expect(near.transactions[0].currencyFellBack).toBeTrue();
      expect(near.transactions[0].recurringMatch?.id).toBe(netflixJpy.id);

      cloudLLMProvider.extractTransactionsFromMultipleImages.and.resolveTo(
        oneItem({ currency: '', amount: 15.99 })
      );

      const far = await service.importFromMultipleImages([makeFile('a.png', 'image/png')]);

      expect(far.transactions[0].currencyFellBack).toBeTrue();
      expect(far.transactions[0].recurringMatch).toBeUndefined();
    });

    it('never offers a rule the user switched off', async () => {
      recurringService.listAll.and.resolveTo([
        createRecurring({ name: 'Netflix', amount: 15.99, currency: 'USD', isActive: false })
      ]);
      cloudLLMProvider.extractTransactionsFromMultipleImages.and.resolveTo(oneItem());

      const result = await service.importFromMultipleImages([makeFile('a.png', 'image/png')]);

      expect(result.transactions[0].recurringMatch).toBeUndefined();
    });

    it('offers nothing rather than failing the import when the rules cannot be read', async () => {
      spyOn(console, 'warn');
      recurringService.listAll.and.rejectWith(new Error('offline'));
      cloudLLMProvider.extractTransactionsFromMultipleImages.and.resolveTo(oneItem());

      const result = await service.importFromMultipleImages([makeFile('a.png', 'image/png')]);

      expect(result.transactions.length).toBe(1);
      expect(result.transactions[0].recurringMatch).toBeUndefined();
    });

    it('offers a rule on a statement, a PDF and a CSV too', async () => {
      // Five doors run this step and the two branches of importFromImage make
      // six; wiring some and not others is exactly the mistake to pin.
      const netflix = createRecurring({ name: 'Netflix', amount: 15.99, currency: 'USD' });
      recurringService.listAll.and.resolveTo([netflix]);
      cloudLLMProvider.extractStatementTransactions.and.resolveTo([
        { date: '2024-06-01', description: 'NETFLIX.COM', amount: 15.99, type: 'expense', currency: 'USD' },
      ]);
      exportService.importFromCSV.and.returnValue(Promise.resolve([
        { date: new Date(2024, 5, 1), description: 'NETFLIX.COM', amount: 15.99, type: 'expense', currency: 'USD' },
      ] as never));
      rasterize.and.resolveTo({ pages: ['page-1'], totalPages: 1, truncated: false });
      const pdf = makeFile('s.pdf', 'application/pdf');
      (pdf as unknown as { arrayBuffer: () => Promise<ArrayBuffer> }).arrayBuffer =
        () => Promise.resolve(new ArrayBuffer(8));

      const statementResult = await service.importFromStatementImages([makeFile('s.png', 'image/png')]);
      const pdfResult = await service.importFromPDF(pdf);
      const csvResult = await service.importFromCSV(makeFile('s.csv', 'text/csv'));

      expect(statementResult.transactions[0].recurringMatch?.id).toBe(netflix.id);
      expect(pdfResult.transactions[0].recurringMatch?.id).toBe(netflix.id);
      expect(csvResult.transactions[0].recurringMatch?.id).toBe(netflix.id);
    });

    it('offers a rule on both branches of a single receipt', async () => {
      const netflix = createRecurring({ name: 'Netflix', amount: 15.99, currency: 'USD' });
      recurringService.listAll.and.resolveTo([netflix]);
      strategyService.processReceipt.and.resolveTo({
        source: 'cloud',
        confidence: 0.9,
        processingTimeMs: 10,
        transactions: [{
          date: new Date(2024, 5, 1), description: 'NETFLIX.COM', amount: 15.99,
          type: 'expense', currency: 'USD', confidence: 0.9, source: 'cloud',
        }],
      });

      const viaStrategy = await service.importFromImage(makeFile('r.png', 'image/png'));

      strategyService.processReceipt.and.resolveTo({
        source: 'cloud', confidence: 0, processingTimeMs: 1, transactions: [],
      });
      cloudLLMProvider.extractTransactionsFromImage.and.resolveTo([
        { date: '2024-06-01', description: 'NETFLIX.COM', amount: 15.99, type: 'expense', currency: 'USD' },
      ]);

      const viaFallback = await service.importFromImage(makeFile('r.png', 'image/png'));

      expect(viaStrategy.transactions[0].recurringMatch?.id).toBe(netflix.id);
      expect(viaFallback.transactions[0].recurringMatch?.id).toBe(netflix.id);
    });

    it('keeps what the source said about isRecurring, so declining can restore it', async () => {
      const netflix = createRecurring({ name: 'Netflix', amount: 15.99, currency: 'USD' });
      recurringService.listAll.and.resolveTo([netflix]);
      exportService.importFromCSV.and.returnValue(Promise.resolve([
        { date: new Date(2024, 5, 1), description: 'NETFLIX.COM', amount: 15.99, type: 'expense',
          currency: 'USD', isRecurring: false },
      ] as never));

      const result = await service.importFromCSV(makeFile('s.csv', 'text/csv'));

      expect(result.transactions[0].recurringMatch?.sourceIsRecurring).toBeFalse();
    });

    it('never offers a rule on a backup restore', async () => {
      // A backup row already carries whatever link its transaction had.
      const backup = JSON.stringify({
        transactions: [{ description: 'NETFLIX.COM', amount: 15.99, type: 'expense', currency: 'USD' }],
      });

      await service.importFromJSON(makeFile('b.json', 'application/json', backup));

      expect(recurringService.listAll).not.toHaveBeenCalled();
    });
  });

  describe('importFromStatementImages', () => {
    const statementRows = () => [
      { date: '2024-06-01', description: 'AMAZON', amount: 45.99, type: 'expense' as const, currency: 'USD' },
      { date: '2024-06-02', description: 'SALARY', amount: 3500, type: 'income' as const, currency: 'USD' },
      { date: '2024-06-03', description: 'WALMART', amount: 125.43, type: 'expense' as const, currency: 'USD' },
    ];

    beforeEach(() => {
      cloudLLMProvider.extractStatementTransactions.and.callFake(async () => statementRows());
    });

    it('keeps one transaction per statement row', async () => {
      // The receipt pipeline would have merged all three into one: rows the
      // model does not group share a receiptId and get consolidated.
      const result = await service.importFromStatementImages([makeFile('stmt.png', 'image/png')]);

      expect(result.transactions.length).toBe(3);
      expect(result.transactions.map(t => t.description)).toEqual(['AMAZON', 'SALARY', 'WALMART']);
    });

    it('preserves each row\'s own type and amount', async () => {
      const result = await service.importFromStatementImages([makeFile('stmt.png', 'image/png')]);

      const salary = result.transactions.find(t => t.description === 'SALARY');
      expect(salary?.type).toBe('income');
      expect(salary?.amount).toBe(3500);
    });

    it('reads every page of a multi-page statement', async () => {
      const result = await service.importFromStatementImages([
        makeFile('p1.png', 'image/png'),
        makeFile('p2.png', 'image/png'),
      ]);

      expect(cloudLLMProvider.extractStatementTransactions).toHaveBeenCalledTimes(2);
      expect(result.transactions.length).toBe(6);
    });

    it('never runs receipt consolidation', async () => {
      // Consolidation is what collapses a statement; the statement path must
      // not reach it at all.
      const result = await service.importFromStatementImages([makeFile('stmt.png', 'image/png')]);
      expect(result.transactions.every(t => t.imageMetadata === undefined)).toBeTrue();
    });

    it('rejects an empty file list', async () => {
      await expectAsync(service.importFromStatementImages([]))
        .toBeRejectedWithError(/No image files/);
    });

    it('refuses offline rather than queueing pages the drain would read as receipts', async () => {
      // The queue runs every stored image through the receipt pipeline, the
      // one pipeline this door exists to avoid — so a statement is refused
      // and stays in the picker rather than being promised a drain that
      // would lump a page of unrelated charges into one transaction.
      strategyService.canUseCloud.and.returnValue(false);
      strategyService.canUseNative.and.returnValue(false);
      isOnlineSignal.set(false);
      const pages = [makeFile('p1.png', 'image/png'), makeFile('p2.png', 'image/png')];

      await expectAsync(service.importFromStatementImages(pages))
        .toBeRejectedWithError(AI_CLOUD_UNAVAILABLE);

      expect(offlineQueue.queueImage).not.toHaveBeenCalled();
      expect(cloudLLMProvider.extractStatementTransactions).not.toHaveBeenCalled();
    });

    it('refuses offline on a device whose only reader is the local one', async () => {
      // canUseNative is a platform answer, and this door never calls the
      // on-device reader — crediting it would send an offline iPhone into a
      // cloud request with nowhere to go.
      strategyService.canUseCloud.and.returnValue(false);
      strategyService.canUseNative.and.returnValue(true);
      isOnlineSignal.set(false);

      await expectAsync(service.importFromStatementImages([makeFile('p1.png', 'image/png')]))
        .toBeRejectedWithError(AI_CLOUD_UNAVAILABLE);

      expect(cloudLLMProvider.extractStatementTransactions).not.toHaveBeenCalled();
    });

    it('refuses without queueing when online with nothing on the device', async () => {
      strategyService.canUseCloud.and.returnValue(false);
      strategyService.canUseNative.and.returnValue(false);
      isOnlineSignal.set(true);

      await expectAsync(service.importFromStatementImages([makeFile('stmt.png', 'image/png')]))
        .toBeRejectedWithError(AI_NO_PROVIDER);

      expect(offlineQueue.queueImage).not.toHaveBeenCalled();
    });

    it('reports no provider for a failure before any request was issued', async () => {
      // fileToBase64 fails before extractStatementTransactions is ever
      // called — the provider must stay unresolved rather than naming
      // whichever one happens to be configured (the bug ADR 0065 fixed in
      // AIStrategyService.runProcessing).
      spyOn(FileReader.prototype, 'readAsDataURL').and.callFake(function (this: FileReader) {
        this.onerror?.(new ProgressEvent('error') as unknown as ProgressEvent<FileReader>);
      });

      const failure = await service
        .importFromStatementImages([makeFile('stmt.png', 'image/png')])
        .catch(e => e);

      expect(failure).toBeInstanceOf(ReceiptProcessingError);
      expect(failure.diagnostics.provider).toBeNull();
      expect(cloudLLMProvider.extractStatementTransactions).not.toHaveBeenCalled();
    });

    it('records a statement batch as a screenshot, not a receipt', async () => {
      // fileType exists precisely to tell these apart; both used to say
      // receipt_image, so Import History could not distinguish them.
      const result = await service.importFromStatementImages([makeFile('stmt.png', 'image/png')]);

      expect(result.source).toBe('image');
      expect(result.fileType).toBe('screenshot');
    });

    it('carries a row\'s receipt country as a mark', async () => {
      cloudLLMProvider.extractStatementTransactions.and.callFake(async () => [
        { ...statementRows()[0], receiptCountry: 'US' },
        statementRows()[1],
      ]);
      const result = await service.importFromStatementImages([makeFile('stmt.png', 'image/png')]);
      expect(result.transactions[0].receiptCountry).toBe('US');
      expect('receiptCountry' in result.transactions[1]).toBeFalse();
    });

    it('never offers a currency suggestion, even for a fallen-back row carrying a country', async () => {
      // A bank statement is not a receipt (ADR 0064): the ladder stays a
      // receipt affordance, so a statement row that fell back and happens
      // to carry a printed country still gets no chip — only
      // convertStrategyResultToCategories and categorizeMultiImageTransactions
      // apply the ladder.
      spyOnProperty(navigator, 'language', 'get').and.returnValue('en-US');
      cloudLLMProvider.extractStatementTransactions.and.callFake(async () => [
        { ...statementRows()[0], currency: '', receiptCountry: 'JP' },
      ]);
      const result = await service.importFromStatementImages([makeFile('stmt.png', 'image/png')]);
      expect(result.transactions[0].currencyFellBack).toBeTrue();
      expect('currencySuggestion' in result.transactions[0]).toBeFalse();
    });
  });

  describe('importFromMultipleImages', () => {
    it('should throw for an empty file list', async () => {
      await expectAsync(service.importFromMultipleImages([])).toBeRejectedWithError(/No image files/);
    });

    it('queues every photo and refuses when offline with nothing on the device', async () => {
      // Answers ahead of the hasAnyCloudProvider guard: a key being
      // configured says nothing about a connection reaching it, and the
      // photo has to be kept either way.
      strategyService.canUseCloud.and.returnValue(false);
      strategyService.canUseNative.and.returnValue(false);
      isOnlineSignal.set(false);
      const photos = [makeFile('a.png', 'image/png'), makeFile('b.png', 'image/png')];

      await expectAsync(service.importFromMultipleImages(photos))
        .toBeRejectedWithError(AI_QUEUED_OFFLINE);

      expect(offlineQueue.queueImage.calls.allArgs()).toEqual([[photos[0]], [photos[1]]]);
      expect(cloudLLMProvider.extractTransactionsFromMultipleImages).not.toHaveBeenCalled();
      // The run never started, so nothing is left looking like work in flight.
      expect(service.isProcessing())
        .withContext('the run never started, so nothing looks like work in flight')
        .toBeFalse();
      expect(service.processingProgress())
        .withContext('the run never started, so no bar is left behind')
        .toBe(0);
    });

    it('keeps the photos on a device whose only reader is the local one', async () => {
      // This door is cloud-only; the platform saying an on-device reader
      // exists does not mean this door can reach it, and an offline iPhone
      // is exactly where a capture cannot be taken again.
      strategyService.canUseCloud.and.returnValue(false);
      strategyService.canUseNative.and.returnValue(true);
      isOnlineSignal.set(false);
      const photos = [makeFile('a.png', 'image/png')];

      await expectAsync(service.importFromMultipleImages(photos))
        .toBeRejectedWithError(AI_QUEUED_OFFLINE);

      expect(offlineQueue.queueImage.calls.allArgs()).toEqual([[photos[0]]]);
      expect(cloudLLMProvider.extractTransactionsFromMultipleImages).not.toHaveBeenCalled();
    });

    it('attempts every photo and says so when the queue refuses one', async () => {
      spyOn(console, 'warn');
      strategyService.canUseCloud.and.returnValue(false);
      strategyService.canUseNative.and.returnValue(false);
      isOnlineSignal.set(false);
      const photos = [makeFile('a.png', 'image/png'), makeFile('b.png', 'image/png')];
      offlineQueue.queueImage.and.callFake((file: File) =>
        file.name === 'a.png'
          ? Promise.reject(new Error('Database not initialized'))
          : Promise.resolve('queued-id')
      );

      await expectAsync(service.importFromMultipleImages(photos))
        .toBeRejectedWithError(AI_QUEUE_WRITE_PARTIAL);

      // The second photo is still attempted, and the raw storage error never
      // reaches a caller that would read it as a retryable unknown failure.
      expect(offlineQueue.queueImage.calls.allArgs()).toEqual([[photos[0]], [photos[1]]]);
    });

    it('does not claim any page was kept when the queue refused them all', async () => {
      // The caller strips a partly stored capture out of the picker so it
      // cannot be queued twice; told that here, it would throw away photos
      // nothing is holding.
      spyOn(console, 'warn');
      strategyService.canUseCloud.and.returnValue(false);
      strategyService.canUseNative.and.returnValue(false);
      isOnlineSignal.set(false);
      offlineQueue.queueImage.and.rejectWith(new Error('Database not initialized'));

      await expectAsync(
        service.importFromMultipleImages([makeFile('a.png', 'image/png'), makeFile('b.png', 'image/png')])
      ).toBeRejectedWithError(AI_QUEUE_WRITE_FAILED);
    });

    it('refuses without queueing for a caller that already holds the scan', async () => {
      strategyService.canUseCloud.and.returnValue(false);
      strategyService.canUseNative.and.returnValue(false);
      isOnlineSignal.set(false);

      await expectAsync(
        service.importFromMultipleImages([makeFile('a.png', 'image/png')], { queueWhenOffline: false })
      ).toBeRejectedWithError(AI_CLOUD_UNAVAILABLE);

      expect(offlineQueue.queueImage).not.toHaveBeenCalled();
    });

    it('refuses without queueing when online with nothing on the device', async () => {
      strategyService.canUseCloud.and.returnValue(false);
      strategyService.canUseNative.and.returnValue(false);
      isOnlineSignal.set(true);

      await expectAsync(service.importFromMultipleImages([makeFile('a.png', 'image/png')]))
        .toBeRejectedWithError(AI_NO_PROVIDER);

      expect(offlineQueue.queueImage).not.toHaveBeenCalled();
    });

    it('should run a single file through the receipt-aware extraction, not importFromImage', async () => {
      spyOn(service, 'importFromImage');
      cloudLLMProvider.extractTransactionsFromMultipleImages.and.returnValue(Promise.resolve([
        { date: '2024-06-01', description: 'Solo item', amount: 5, type: 'expense', currency: 'JPY',
          imageIndex: 0, confidence: 0.9, receiptId: 1 }
      ]));

      const result = await service.importFromMultipleImages([makeFile('a.png', 'image/png')]);

      expect(service.importFromImage).not.toHaveBeenCalled();
      expect(cloudLLMProvider.extractTransactionsFromMultipleImages).toHaveBeenCalled();
      expect(result.transactions.length).toBe(1);
    });

    it('should split one photo containing two receipts into two transactions with their groups', async () => {
      cloudLLMProvider.extractTransactionsFromMultipleImages.and.returnValue(Promise.resolve([
        { date: '2024-06-01', description: 'Item A', amount: 100, type: 'expense', currency: 'JPY',
          imageIndex: 0, confidence: 0.9, receiptId: 1, merchant: 'Shop A' },
        { date: '2024-06-01', description: 'Item B', amount: 200, type: 'expense', currency: 'JPY',
          imageIndex: 0, confidence: 0.8, receiptId: 2, merchant: 'Shop B' }
      ]));

      const result = await service.importFromMultipleImages([makeFile('a.png', 'image/png')]);

      expect(result.transactions.length).toBe(2);
      expect(result.transactions.map(t => t.imageMetadata?.receiptId)).toEqual([1, 2]);
    });

    it('names each image as it is read', async () => {
      const setSpy = spyOn(service.processingStep, 'set').and.callThrough();
      cloudLLMProvider.extractTransactionsFromMultipleImages.and.returnValue(Promise.resolve([
        { date: '2024-06-01', description: 'Item A', amount: 100, type: 'expense', currency: 'JPY',
          imageIndex: 0, confidence: 0.9, receiptId: 1 }
      ]));

      await service.importFromMultipleImages([
        makeFile('a.png', 'image/png'),
        makeFile('b.png', 'image/png')
      ]);

      // This is the only step that carries figures, and it carries them as
      // figures: the wizard interpolates them into the catalog's line, which
      // a counter the service had already written into a sentence could not.
      const reads = setSpy.calls.allArgs()
        .map(([step]) => step)
        .filter(step => step?.name === 'readingImage');
      expect(reads).toEqual([
        { name: 'readingImage', done: 1, total: 2 },
        { name: 'readingImage', done: 2, total: 2 }
      ]);
    });

    it('should throw when no provider is configured', async () => {
      cloudLLMProvider.hasAnyCloudProvider.and.returnValue(false);
      await expectAsync(
        service.importFromMultipleImages([makeFile('a.png', 'image/png'), makeFile('b.png', 'image/png')])
      ).toBeRejectedWithError(AI_NO_PROVIDER);
    });

    it('reports no provider for a failure before any request was issued', async () => {
      // fileToBase64 fails before extractTransactionsFromMultipleImages is
      // ever called. The same bug ADR 0065 found and fixed in
      // AIStrategyService.runProcessing — a provider stamped for a request
      // that never left the process — applies here: the provider must stay
      // unresolved rather than naming whichever one happens to be configured.
      spyOn(FileReader.prototype, 'readAsDataURL').and.callFake(function (this: FileReader) {
        this.onerror?.(new ProgressEvent('error') as unknown as ProgressEvent<FileReader>);
      });

      const failure = await service
        .importFromMultipleImages([makeFile('a.png', 'image/png')])
        .catch(e => e);

      expect(failure).toBeInstanceOf(ReceiptProcessingError);
      expect(failure.diagnostics.provider).toBeNull();
      expect(cloudLLMProvider.extractTransactionsFromMultipleImages).not.toHaveBeenCalled();
    });

    it('should consolidate single-item receipts as standalone transactions', async () => {
      cloudLLMProvider.extractTransactionsFromMultipleImages.and.returnValue(Promise.resolve([
        { date: '2024-06-01', description: 'Solo item', amount: 5, type: 'expense', currency: 'JPY',
          imageIndex: 0, confidence: 0.9, receiptId: 7 }
      ]));

      const result = await service.importFromMultipleImages([
        makeFile('a.png', 'image/png'), makeFile('b.png', 'image/png')
      ]);

      expect(result.source).toBe('image');
      expect(result.fileType).toBe('receipt_image');
      expect(result.transactions.length).toBe(1);
      expect(result.multiImageMetadata?.totalImages).toBe(2);
      expect(Object.keys(result.multiImageMetadata ?? {}))
        .withContext('the image count is all the wizard reads of it')
        .toEqual(['totalImages']);
      expect(result.transactions[0].fieldConfidence?.amount).toBe(REVIEW_AMOUNT_CONFIDENCE);
    });

    it("carries a single-photo refund's type grade to its review row", async () => {
      cloudLLMProvider.extractTransactionsFromMultipleImages.and.returnValue(Promise.resolve([
        { date: '2024-06-01', description: 'Returned jacket', amount: 4000, type: 'income', currency: 'JPY',
          imageIndex: 0, confidence: 0.9, receiptId: 1, merchant: 'Outfitter', receiptTotal: 4000 }
      ]));

      const result = await service.importFromMultipleImages([makeFile('a.png', 'image/png')]);

      expect(result.transactions[0].type).toBe('income');
      // The printed total corroborates the amount, so the type is the only
      // thing graded on the review row.
      expect(result.transactions[0].fieldConfidence).toEqual({ type: MODEL_INCOME_GRADE });
    });

    it('should merge multiple items sharing a receiptId into one transaction', async () => {
      cloudLLMProvider.extractTransactionsFromMultipleImages.and.returnValue(Promise.resolve([
        { date: '2024-06-01', description: 'Item A', amount: 100, type: 'expense', currency: 'JPY',
          imageIndex: 0, confidence: 0.9, receiptId: 1, merchant: 'Shop' },
        { date: '2024-06-01', description: 'Item B', amount: 200, type: 'expense', currency: 'JPY',
          imageIndex: 1, confidence: 0.7, receiptId: 1 }
      ]));

      const result = await service.importFromMultipleImages([
        makeFile('a.png', 'image/png'), makeFile('b.png', 'image/png')
      ]);

      // Two items merged into a single receipt transaction (300 total)
      expect(result.transactions.length).toBe(1);
      expect(result.transactions[0].amount).toBe(300);
      expect(result.transactions[0].fieldConfidence?.amount).toBe(REVIEW_AMOUNT_CONFIDENCE);
    });

    it('carries the merchant onto the reviewed row', async () => {
      cloudLLMProvider.extractTransactionsFromMultipleImages.and.returnValue(Promise.resolve([
        { date: '2024-06-01', description: 'Item A', amount: 100, type: 'expense', currency: 'JPY',
          imageIndex: 0, confidence: 0.9, receiptId: 1, merchant: 'Shop' },
        { date: '2024-06-01', description: 'Mystery', amount: 4, type: 'expense', currency: 'JPY',
          imageIndex: 1, confidence: 0.9, receiptId: 2 }
      ]));

      const result = await service.importFromMultipleImages([
        makeFile('a.png', 'image/png'), makeFile('b.png', 'image/png')
      ]);

      expect(result.transactions[0].merchant).toBe('Shop');
      expect('merchant' in result.transactions[1]).toBeFalse();
    });

    it('should prefer the reported receipt total for a merged receipt', async () => {
      cloudLLMProvider.extractTransactionsFromMultipleImages.and.returnValue(Promise.resolve([
        { date: '2024-06-01', description: 'Item A', amount: 100, type: 'expense', currency: 'JPY',
          imageIndex: 0, confidence: 0.9, receiptId: 1, merchant: 'Shop' },
        { date: '2024-06-01', description: 'Item B', amount: 200, type: 'expense', currency: 'JPY',
          imageIndex: 1, confidence: 0.7, receiptId: 1, receiptTotal: 330.9 }
      ]));

      const result = await service.importFromMultipleImages([
        makeFile('a.png', 'image/png'), makeFile('b.png', 'image/png')
      ]);

      expect(result.transactions.length).toBe(1);
      // Consolidation prefers the printed total and rounds nothing itself;
      // the builder is what makes the figure whole.
      expect(result.transactions[0].amount)
        .withContext('the door rounds the reported total to whole yen')
        .toBe(331);
      expect(result.transactions[0].fieldConfidence).toBeUndefined();
    });

    it('rounds a summed receipt to whole yen', async () => {
      cloudLLMProvider.extractTransactionsFromMultipleImages.and.returnValue(Promise.resolve([
        { date: '2024-06-01', description: 'Item A', amount: 100.4, type: 'expense', currency: 'JPY',
          imageIndex: 0, confidence: 0.9, receiptId: 1, merchant: 'Shop' },
        { date: '2024-06-01', description: 'Item B', amount: 200.4, type: 'expense', currency: 'JPY',
          imageIndex: 1, confidence: 0.7, receiptId: 1 }
      ]));

      const result = await service.importFromMultipleImages([
        makeFile('a.png', 'image/png'), makeFile('b.png', 'image/png')
      ]);

      // With no printed total to prefer, consolidation sums the items and
      // leaves 300.8 alone; a yen row has nowhere to keep the fraction.
      expect(result.transactions.length).toBe(1);
      expect(result.transactions[0].amount).toBe(301);
    });

    it('a lone item is never merged, whatever the model says', async () => {
      cloudLLMProvider.extractTransactionsFromMultipleImages.and.returnValue(Promise.resolve([
        { date: '2024-06-01', description: 'Solo', amount: 10, type: 'expense', currency: 'JPY',
          imageIndex: 0, confidence: 0.9, receiptId: 4, wasMerged: true }
      ]));

      const result = await service.importFromMultipleImages([
        makeFile('a.png', 'image/png'), makeFile('b.png', 'image/png')
      ]);

      expect(result.transactions[0].imageMetadata?.wasMerged).toBe(false);
    });

    it('should merge using AI-provided receipt details and a non-JPY currency', async () => {
      cloudLLMProvider.extractTransactionsFromMultipleImages.and.returnValue(Promise.resolve([
        { date: '2024-06-01', description: 'Item A', amount: 1.5, type: 'expense', currency: 'USD',
          imageIndex: 0, confidence: 0.9, receiptId: 2,
          receiptDetails: 'Full receipt body' },
        { date: '2024-06-01', description: 'Item B', amount: 2.5, type: 'expense', currency: 'USD',
          imageIndex: 1, confidence: 0.8, receiptId: 2 }
      ]));

      const result = await service.importFromMultipleImages([
        makeFile('a.png', 'image/png'), makeFile('b.png', 'image/png')
      ]);

      expect(result.transactions.length).toBe(1);
      expect(result.transactions[0].amount).toBe(4);
      expect(result.transactions[0].notes).toContain('Full receipt body');
    });

    it('should fall back to defaults when AI categorization throws', async () => {
      cloudLLMProvider.extractTransactionsFromMultipleImages.and.returnValue(Promise.resolve([
        { date: '2024-06-01', description: 'X', amount: 5, type: 'expense', currency: 'JPY',
          imageIndex: 0, confidence: 0.9, receiptId: 1 },
        { date: '2024-06-01', description: 'Y', amount: 6, type: 'expense', currency: 'JPY',
          imageIndex: 1, confidence: 0.9, receiptId: 9 }
      ]));
      cloudLLMProvider.categorizeTransactions.and.returnValue(Promise.reject(new Error('cat failed')));

      const result = await service.importFromMultipleImages([
        makeFile('a.png', 'image/png'), makeFile('b.png', 'image/png')
      ]);

      // Two distinct receiptIds → two standalone transactions, categorization defaulted
      expect(result.transactions.length).toBe(2);
      expect(result.transactions.every(t => t.categoryConfidence < 0.5))
        .withContext('each defaulted row carries the grade the review card flags')
        .toBeTrue();
      expect(result.warnings).withContext('no tally repeats the grades').toEqual([]);
    });

    it('lets a resolved extraction category override the ladder', async () => {
      // Providers emit `category` only when the model's name resolved to a
      // catalog id; that id wins over the ladder's answer (the documented
      // precedence), while an unresolved name arrives as undefined and the
      // ladder's answer stands.
      //
      // The ladder's own grade is pinned away from 0.8 here so a row that
      // wrongly reached the ladder would show it: the extraction-carried id
      // must come with its own grade, not whatever the ladder happened to
      // answer for the batch it was sent.
      cloudLLMProvider.categorizeTransactions.and.callFake(async (raws) =>
        raws.map(r => ({ ...r, suggestedCategoryId: 'food', confidence: 0.6 }))
      );
      cloudLLMProvider.extractTransactionsFromMultipleImages.and.resolveTo([
        { date: '2024-06-01', description: 'X', amount: 5, type: 'expense', currency: 'JPY',
          imageIndex: 0, confidence: 0.9, receiptId: 1, category: 'transport' },
        { date: '2024-06-01', description: 'Y', amount: 6, type: 'expense', currency: 'JPY',
          imageIndex: 1, confidence: 0.9, receiptId: 9 },
      ]);

      const result = await service.importFromMultipleImages([
        makeFile('a.png', 'image/png'), makeFile('b.png', 'image/png')
      ]);

      const resolved = result.transactions.find(t => t.description === 'X');
      const unresolved = result.transactions.find(t => t.description === 'Y');
      expect(resolved?.suggestedCategoryId).toBe('transport');
      expect(resolved?.categoryConfidence)
        .withContext('the extraction-carried id keeps its own grade, not the 0.6 the ladder answers here')
        .toBe(0.8);
      expect(resolved?.categorySource).toBe('reader');
      expect(unresolved?.suggestedCategoryId).toBe('food');
    });

    it('sends only uncategorised rows to the ladder', async () => {
      cloudLLMProvider.extractTransactionsFromMultipleImages.and.resolveTo([
        { date: '2024-06-01', description: 'X', amount: 5, type: 'expense', currency: 'JPY',
          imageIndex: 0, confidence: 0.9, receiptId: 1, category: 'transport' },
        { date: '2024-06-01', description: 'Y', amount: 6, type: 'expense', currency: 'JPY',
          imageIndex: 1, confidence: 0.9, receiptId: 9 },
      ]);

      await service.importFromMultipleImages([
        makeFile('a.png', 'image/png'), makeFile('b.png', 'image/png')
      ]);

      const asked = cloudLLMProvider.categorizeTransactions.calls.mostRecent().args[0];
      expect(asked.length).toBe(1);
    });

    it('makes no ladder call when every row already carries a category', async () => {
      cloudLLMProvider.extractTransactionsFromMultipleImages.and.resolveTo([
        { date: '2024-06-01', description: 'X', amount: 5, type: 'expense', currency: 'JPY',
          imageIndex: 0, confidence: 0.9, receiptId: 1, category: 'transport' },
        { date: '2024-06-01', description: 'Y', amount: 6, type: 'expense', currency: 'JPY',
          imageIndex: 1, confidence: 0.9, receiptId: 9, category: 'dining' },
      ]);

      await service.importFromMultipleImages([
        makeFile('a.png', 'image/png'), makeFile('b.png', 'image/png')
      ]);

      expect(cloudLLMProvider.categorizeTransactions.calls.count()).toBe(0);
    });

    it("takes the ladder's pair for a row the extraction left uncategorised", async () => {
      // Keyed by the ladder call's own position rather than by content, so a
      // categorised neighbour smuggled into the same batch would shift which
      // pair this row receives.
      cloudLLMProvider.categorizeTransactions.and.callFake(async (raws) =>
        raws.map((r, i) => ({ ...r, suggestedCategoryId: `ladder_${i}`, confidence: 0.5 + i * 0.1 }))
      );
      cloudLLMProvider.extractTransactionsFromMultipleImages.and.resolveTo([
        { date: '2024-06-01', description: 'X', amount: 5, type: 'expense', currency: 'JPY',
          imageIndex: 0, confidence: 0.9, receiptId: 1, category: 'transport' },
        { date: '2024-06-01', description: 'Y', amount: 6, type: 'expense', currency: 'JPY',
          imageIndex: 1, confidence: 0.9, receiptId: 9 },
        { date: '2024-06-01', description: 'Z', amount: 7, type: 'expense', currency: 'JPY',
          imageIndex: 1, confidence: 0.9, receiptId: 10, category: 'entertainment' },
      ]);

      const result = await service.importFromMultipleImages([
        makeFile('a.png', 'image/png'), makeFile('b.png', 'image/png')
      ]);

      const unresolved = result.transactions.find(t => t.description === 'Y');
      expect(unresolved?.suggestedCategoryId).toBe('ladder_0');
      expect(unresolved?.categoryConfidence).toBe(0.5);
    });

    it("sends a row whose extraction named the other side's category to the ladder", async () => {
      // A model can read a refund line as income and still name the
      // receipt's expense category for it.
      cloudLLMProvider.categorizeTransactions.and.callFake(async (raws) =>
        raws.map(r => ({ ...r, suggestedCategoryId: 'other_income', confidence: 0.6 }))
      );
      cloudLLMProvider.extractTransactionsFromMultipleImages.and.resolveTo([
        { date: '2024-06-01', description: 'Refund', amount: 5, type: 'income', currency: 'JPY',
          imageIndex: 0, confidence: 0.9, receiptId: 1, category: 'food' },
        { date: '2024-06-01', description: 'Lunch', amount: 6, type: 'expense', currency: 'JPY',
          imageIndex: 1, confidence: 0.9, receiptId: 9, category: 'food' },
      ]);

      const result = await service.importFromMultipleImages([
        makeFile('a.png', 'image/png'), makeFile('b.png', 'image/png')
      ]);

      const refund = result.transactions.find(t => t.description === 'Refund');
      expect(refund?.suggestedCategoryId).toBe('other_income');
      expect(refund?.categoryConfidence).toBe(0.6);
      const lunch = result.transactions.find(t => t.description === 'Lunch');
      expect(lunch?.suggestedCategoryId).toBe('food');
      expect(lunch?.categoryConfidence).toBe(0.8);
      expect(cloudLLMProvider.categorizeTransactions.calls.allArgs().map(([raws]) => raws.map(r => r.description)))
        .toEqual([['Refund']]);
    });

    it('carries the verdicts the duplicate banner reads, and no warning repeating them', async () => {
      cloudLLMProvider.extractTransactionsFromMultipleImages.and.returnValue(Promise.resolve([
        { date: '2024-06-01', description: 'X', amount: 5, type: 'expense', currency: 'JPY',
          imageIndex: 0, confidence: 0.9, receiptId: 1 }
      ]));
      duplicateService.checkDuplicates.and.callFake(async (txns) =>
        txns.map(t => ({ transactionId: t.id, isDuplicate: true, matchType: 'exact' as const, confidence: 1 }))
      );

      const result = await service.importFromMultipleImages([
        makeFile('a.png', 'image/png'), makeFile('b.png', 'image/png')
      ]);

      expect(result.duplicates.filter(d => d.isDuplicate).map(d => d.transactionId))
        .toEqual([result.transactions[0].id]);
      expect(result.warnings).toEqual([]);
    });

    it('carries the receipt country through consolidation onto the reviewed row', async () => {
      cloudLLMProvider.extractTransactionsFromMultipleImages.and.returnValue(Promise.resolve([
        { date: '2024-06-01', description: 'Item A', amount: 100, type: 'expense', currency: 'JPY',
          imageIndex: 0, confidence: 0.9, receiptId: 1, merchant: 'Shop' },
        { date: '2024-06-01', description: 'Item B', amount: 200, type: 'expense', currency: 'JPY',
          imageIndex: 0, confidence: 0.8, receiptId: 1, receiptCountry: 'JP' },
        { date: '2024-06-02', description: 'No Country', amount: 50, type: 'expense', currency: 'JPY',
          imageIndex: 0, confidence: 0.9, receiptId: 2 },
      ]));
      const result = await service.importFromMultipleImages([makeFile('a.png', 'image/png')]);
      const merged = result.transactions.find(t => t.description === 'Shop');
      const standalone = result.transactions.find(t => t.description === 'No Country');
      expect(merged?.receiptCountry).toBe('JP');
      expect('receiptCountry' in (standalone ?? {})).toBeFalse();
    });

    it('marks a fallen-back row with the ladder\'s offer', async () => {
      spyOnProperty(navigator, 'language', 'get').and.returnValue('en-US');
      cloudLLMProvider.extractTransactionsFromMultipleImages.and.returnValue(Promise.resolve([
        { date: '2024-06-01', description: 'Item', amount: 100, type: 'expense', currency: '',
          imageIndex: 0, confidence: 0.9, receiptId: 1, receiptCountry: 'JP' },
      ]));
      const result = await service.importFromMultipleImages([makeFile('a.png', 'image/png')]);
      expect(result.transactions[0].currencyFellBack).toBeTrue();
      expect(result.transactions[0].currencySuggestion).toEqual({ code: 'JPY', country: 'JP', reason: 'receipt' });
    });

    it('an unparseable consolidated date becomes now, marked, and feeds categorization the same date', async () => {
      const now = new Date(2026, 7, 20, 9, 30);
      jasmine.clock().install();
      jasmine.clock().mockDate(now);
      try {
        // A day that does not exist: parseDateInput rejects it, and this lane
        // has no model confidence to grade a date with — only the parse
        // failure marks the row.
        cloudLLMProvider.extractTransactionsFromMultipleImages.and.returnValue(Promise.resolve([
          { date: '2024-06-31', description: 'Ghost item', amount: 5, type: 'expense', currency: 'JPY',
            imageIndex: 0, confidence: 0.9, receiptId: 1 }
        ]));

        const result = await service.importFromMultipleImages([makeFile('a.png', 'image/png')]);

        expect(+result.transactions[0].date).toBe(+now);
        expect(result.transactions[0].dateAssumed).toBeTrue();
        // The single-item group has no receiptTotal to corroborate its item
        // sum, so consolidation adds its own REVIEW_AMOUNT_CONFIDENCE amount
        // grade alongside the fabricated date one — pin both keys, not just
        // the date, so a regression in either one is caught here.
        expect(result.transactions[0].fieldConfidence).toEqual({ amount: REVIEW_AMOUNT_CONFIDENCE, date: 0 });

        // The same resolved date reached the categorization ladder, not the
        // unparseable string or a second, independently-computed "now".
        const fed = cloudLLMProvider.categorizeTransactions.calls.argsFor(0)[0][0];
        expect(+fed.date).toBe(+now);
      } finally {
        jasmine.clock().uninstall();
      }
    });

    it('a doubtful but parseable single-photo date lands on today, marked', async () => {
      const now = new Date(2026, 7, 20, 9, 30);
      jasmine.clock().install();
      jasmine.clock().mockDate(now);
      try {
        // A real, parseable date the model itself graded as doubtful —
        // distinct from the unparseable-date sibling above, which has no
        // model grade to go on at all.
        cloudLLMProvider.extractTransactionsFromMultipleImages.and.returnValue(Promise.resolve([
          { date: '2024-06-01', description: 'Faded receipt', amount: 5, type: 'expense', currency: 'JPY',
            imageIndex: 0, confidence: 0.9, receiptId: 1, dateConfidence: 0.4 }
        ]));

        const result = await service.importFromMultipleImages([makeFile('a.png', 'image/png')]);

        expect(+result.transactions[0].date).toBe(+now);
        expect(result.transactions[0].dateAssumed).toBeTrue();
        expect(result.transactions[0].fieldConfidence?.date).toBe(0.4);
      } finally {
        jasmine.clock().uninstall();
      }
    });
  });

  describe('importFromPDF', () => {
    const pdfFile = () => {
      const file = makeFile('s.pdf', 'application/pdf');
      // jsdom's File has no arrayBuffer in this harness.
      (file as unknown as { arrayBuffer: () => Promise<ArrayBuffer> }).arrayBuffer =
        () => Promise.resolve(new ArrayBuffer(8));
      return file;
    };

    beforeEach(() => {
      rasterize.and.resolveTo({
        pages: ['data:image/jpeg;base64,page1'],
        totalPages: 1,
        truncated: false,
      });
      cloudLLMProvider.extractStatementTransactions.and.resolveTo([
        { date: '2024-06-01', description: 'Deposit', amount: 500, type: 'income', currency: 'USD' },
        { date: '2024-06-02', description: 'Withdrawal', amount: 50, type: 'expense', currency: 'USD' },
      ]);
    });

    it('reads a PDF without Gemini configured', async () => {
      // The whole point of #55: this used to refuse outright, naming a
      // provider the user may never have chosen.
      cloudLLMProvider.hasAnyCloudProvider.and.returnValue(false);

      const result = await service.importFromPDF(pdfFile());

      expect(result.source).toBe('pdf');
      expect(result.fileType).toBe('bank_pdf');
      expect(result.transactions.length).toBe(2);
    });

    it('sends every rasterized page to the provider', async () => {
      rasterize.and.resolveTo({
        pages: ['page1', 'page2', 'page3'],
        totalPages: 3,
        truncated: false,
      });

      const result = await service.importFromPDF(pdfFile());

      expect(cloudLLMProvider.extractStatementTransactions).toHaveBeenCalledTimes(3);
      expect(result.transactions.length).toBe(6);
      expect(result.warnings).withContext('a PDF read whole says nothing').toEqual([]);
    });

    it('says how many pages were read rather than silently dropping those past the cap', async () => {
      rasterize.and.resolveTo({ pages: ['p1', 'p2'], totalPages: 40, truncated: true });

      const result = await service.importFromPDF(pdfFile());

      // Figures, not a sentence: the review step words it in the reader's
      // own language (ADR 0036).
      expect(result.warnings).toEqual([{ type: 'pages_truncated', read: 2, total: 40 }]);
    });

    it('reports one analytics event, not two', async () => {
      // Routing through the sibling image import would tag receipt_scan as
      // well, and one PDF import would report twice.
      await service.importFromPDF(pdfFile());

      expect(analytics.trackAiAssistUsed).toHaveBeenCalledOnceWith({ feature: 'pdf_import' });
    });

    it('fails clearly when no page could be read', async () => {
      rasterize.and.resolveTo({ pages: [], totalPages: 0, truncated: false });

      await expectAsync(service.importFromPDF(pdfFile()))
        .toBeRejectedWithError(/No pages could be read/);
      expect(service.isProcessing()).toBeFalse();
    });

    it('surfaces a provider with no vision as a usable message', async () => {
      cloudLLMProvider.extractStatementTransactions.and.rejectWith(
        new Error('Reading a statement image needs a vision-capable provider')
      );

      await expectAsync(service.importFromPDF(pdfFile()))
        .toBeRejectedWithError(/vision-capable provider/);
    });

    it('never offers a currency suggestion, even for a fallen-back row carrying a country', async () => {
      // A rasterized page reads through the same prompt a statement image
      // does, so it can carry a receiptCountry — but a bank PDF is not a
      // receipt (ADR 0064), and the ladder stays a receipt affordance.
      spyOnProperty(navigator, 'language', 'get').and.returnValue('en-US');
      cloudLLMProvider.extractStatementTransactions.and.resolveTo([
        { date: '2024-06-01', description: 'Withdrawal', amount: 50, type: 'expense', currency: '',
          receiptCountry: 'JP' },
      ]);

      const result = await service.importFromPDF(pdfFile());

      expect(result.transactions[0].currencyFellBack).toBeTrue();
      expect('currencySuggestion' in result.transactions[0]).toBeFalse();
    });
  });

  /**
   * Driven through the PDF path because it is the one extraction route that
   * reaches the timeout without a FileReader in the way: the rasterized pages
   * arrive on promises alone, so the request exists after a few microtasks and
   * the clock can be moved past it.
   */
  describe('extraction timeout', () => {
    /**
     * The PDF door, because it is the one extraction route that reaches the
     * timeout without a FileReader in the way: its rasterized pages arrive on
     * promises alone, so the request exists after a few microtasks and the
     * clock can be moved past it.
     */
    const pdfFile = (): File => {
      const file = makeFile('s.pdf', 'application/pdf');
      (file as unknown as { arrayBuffer: () => Promise<ArrayBuffer> }).arrayBuffer =
        () => Promise.resolve(new ArrayBuffer(8));
      return file;
    };

    /** Yield until the provider has been called, without needing a timer. */
    /**
     * Spin the microtask queue until the request has actually been issued.
     *
     * The clock is mocked by the time this runs, so a timer-based wait would
     * never fire — only microtasks make progress. The bound is generous
     * because how many of them the import path takes to reach the provider
     * depends on how many awaits sit in front of it, and a helper that gives
     * up early turns into an intermittent failure rather than a clear one.
     */
    const untilRequested = async (issued: () => boolean): Promise<void> => {
      for (let i = 0; i < 500 && !issued(); i++) {
        await Promise.resolve();
      }
    };

    beforeEach(() => {
      rasterize.and.resolveTo({ pages: ['page1'], totalPages: 1, truncated: false });
    });

    it('aborts the request it has stopped waiting for', async () => {
      // The failure this exists for: the UI reported a timeout while the
      // upload and download ran on to completion in the background, spending
      // the user's data on a result nobody was waiting for any more.
      let seen: AbortSignal | undefined;
      cloudLLMProvider.extractStatementTransactions.and.callFake((_page, options) => {
        seen = options?.signal;
        return new Promise<never>(() => undefined);
      });

      jasmine.clock().install();
      try {
        const pending = service.importFromPDF(pdfFile());
        await untilRequested(() => seen !== undefined);

        jasmine.clock().tick(60000);

        await expectAsync(pending).toBeRejectedWithError(/timed out/);
      } finally {
        jasmine.clock().uninstall();
      }

      expect(seen?.aborted).toBeTrue();
    });

    it('leaves a request that answered in time alone', async () => {
      let seen: AbortSignal | undefined;
      cloudLLMProvider.extractStatementTransactions.and.callFake((_page, options) => {
        seen = options?.signal;
        return Promise.resolve([
          { date: '2024-06-01', description: 'Deposit', amount: 500, type: 'income' as const,
            currency: 'USD' },
        ]);
      });

      const result = await service.importFromPDF(pdfFile());

      expect(result.transactions.length).toBe(1);
      expect(seen?.aborted).toBeFalse();
    });
  });

  describe('importFromCSV', () => {
    it('should parse, categorize and build a csv result', async () => {
      // Parser-real rows: parseCSV emits absolute amounts with the type
      // resolved separately. Signed fixtures here hid the mapper re-deriving
      // the type from a sign that is always positive.
      exportService.importFromCSV.and.returnValue(Promise.resolve([
        { description: 'Coffee', amount: 5, date: new Date(2024, 5, 1), type: 'expense', currency: 'USD' },
        { description: 'Refund', amount: 20, date: new Date(2024, 5, 2), type: 'income', currency: 'USD' }
      ] as never));

      const result = await service.importFromCSV(makeFile('data.csv', 'text/csv'));

      expect(result.source).toBe('csv');
      expect(result.fileType).toBe('generic_csv');
      expect(result.transactions.length).toBe(2);
      expect(service.isProcessing()).toBeFalse();
    });

    it('should default missing parsed dates to today', async () => {
      exportService.importFromCSV.and.returnValue(Promise.resolve([
        { description: 'No date', amount: 10, date: undefined as unknown as Date }
      ] as never));

      const result = await service.importFromCSV(makeFile('data.csv', 'text/csv'));
      expect(result.transactions.length).toBe(1);
    });

    // The CSV path climbs the same ladder the image paths do: memory, then
    // the model, then the review-flagged floor. A CSV row never carries an
    // extraction category, so every suggestion below is the ladder's.
    const csvRows = () => Promise.resolve([
      { description: 'Coffee', amount: 5, date: new Date(2024, 5, 1), type: 'expense', currency: 'USD' },
      { description: 'Refund', amount: 20, date: new Date(2024, 5, 2), type: 'income', currency: 'USD' }
    ] as never);

    it('keeps a parsed expense an expense', async () => {
      // parseCSV pushes Math.abs(amount) alongside the resolved type, so a
      // mapper that re-derives the type from the sign turns every real CSV
      // row into income.
      exportService.importFromCSV.and.returnValue(csvRows());

      const result = await service.importFromCSV(makeFile('data.csv', 'text/csv'));

      expect(result.transactions.map(t => t.type)).toEqual(['expense', 'income']);
    });

    it('derives the type from the sign only when the parser resolved none', async () => {
      exportService.importFromCSV.and.returnValue(Promise.resolve([
        { description: 'Legacy', amount: -8, date: new Date(2024, 5, 1) }
      ] as never));

      const result = await service.importFromCSV(makeFile('data.csv', 'text/csv'));

      expect(result.transactions[0].type).toBe('expense');
    });

    it('carries period, recurrence, tags, location and note onto the reviewed rows', async () => {
      // The same file imported through the data hub keeps all five; the
      // wizard used to drop them at this mapper.
      exportService.importFromCSV.and.returnValue(Promise.resolve([
        { description: 'Rent', amount: 1200, date: new Date(2024, 5, 1), type: 'expense', currency: 'USD',
          period: 'monthly', isRecurring: true, tags: ['home'], location: { name: 'Berlin' }, note: 'June' }
      ] as never));

      const result = await service.importFromCSV(makeFile('data.csv', 'text/csv'));

      const row = result.transactions[0];
      expect(row.period).toBe('monthly');
      expect(row.isRecurring).toBeTrue();
      expect(row.tags).toEqual(['home']);
      expect(row.location).toEqual({ name: 'Berlin' });
      expect(row.notes).toBe('June');
    });

    it('imports a CSV Recurring column as isRecurring through the wizard', async () => {
      // The export writes a Recurring column and the parser reads it back;
      // the wizard's own mapper is the hop that used to drop it, so the row
      // reaching the review step is where the round trip has to be pinned.
      exportService.importFromCSV.and.returnValue(Promise.resolve([
        { description: 'Rent', amount: 1200, date: new Date(2024, 5, 1), type: 'expense',
          currency: 'USD', isRecurring: true },
        { description: 'Coffee', amount: 5, date: new Date(2024, 5, 2), type: 'expense',
          currency: 'USD', isRecurring: false }
      ] as never));

      const result = await service.importFromCSV(makeFile('data.csv', 'text/csv'));

      // false is an answer the column gave, not a missing one.
      expect(result.transactions.map(t => t.isRecurring)).toEqual([true, false]);
    });

    it('sends csv rows through the model with signed amounts and grounding', async () => {
      authService.currentUser.and.returnValue({
        preferences: { baseCurrency: 'USD', ragInsightsLevel: 'standard' },
      } as never);
      ragContext.buildCategorizationGrounding.and.returnValue(
        'How this user usually categorizes these merchants:\n- Coffee → Coffee (food_coffee)'
      );
      // An empty history is, by design, nothing to ground in.
      transactionService.getTransactionsOnce.and.resolveTo([createTransaction()]);
      exportService.importFromCSV.and.returnValue(csvRows());

      const result = await service.importFromCSV(makeFile('data.csv', 'text/csv'));

      const [asked, grounding] = cloudLLMProvider.categorizeTransactions.calls.mostRecent().args;
      expect(asked.map(r => r.description)).toEqual(['Coffee', 'Refund']);
      // Signed the way the multi-image ladder signs: expenses negative.
      expect(asked.map(r => r.amount)).toEqual([-5, 20]);
      expect(grounding).toContain('food_coffee');
      // The model's answers land on the rows with their real confidences.
      expect(result.transactions.map(t => t.suggestedCategoryId)).toEqual(['food', 'food']);
      expect(result.transactions.map(t => t.categoryConfidence)).toEqual([0.8, 0.8]);
    });

    it('keeps the floor, which the review card flags row by row, when no provider is configured', async () => {
      cloudLLMProvider.hasAnyCloudProvider.and.returnValue(false);
      exportService.importFromCSV.and.returnValue(csvRows());

      const result = await service.importFromCSV(makeFile('data.csv', 'text/csv'));

      expect(cloudLLMProvider.categorizeTransactions).not.toHaveBeenCalled();
      // Coffee is an expense, Refund is income: each row's own floor, not one
      // shared catch-all.
      expect(result.transactions.map(t => t.suggestedCategoryId)).toEqual(['other_expense', 'other_income']);
      expect(result.transactions.every(t => t.categoryConfidence === 0.1)).toBeTrue();
      expect(result.warnings).withContext('no tally repeats the grades').toEqual([]);
      expect(result.confidence).toBeLessThan(0.5);
    });

    it('defaults to the floor, which the review card flags row by row, when the model fails', async () => {
      spyOn(console, 'warn');
      cloudLLMProvider.categorizeTransactions.and.rejectWith(new Error('cat failed'));
      exportService.importFromCSV.and.returnValue(csvRows());

      const result = await service.importFromCSV(makeFile('data.csv', 'text/csv'));

      expect(result.transactions.every(t => t.categoryConfidence === 0.1)).toBeTrue();
      expect(result.warnings).withContext('no tally repeats the grades').toEqual([]);
    });

    it('answers a remembered merchant from memory without asking the model about it', async () => {
      categoryMemory.lookup.and.callFake((d: string) => (d === 'Coffee' ? 'food_coffee' : null));
      exportService.importFromCSV.and.returnValue(csvRows());

      const result = await service.importFromCSV(makeFile('data.csv', 'text/csv'));

      const asked = cloudLLMProvider.categorizeTransactions.calls.mostRecent().args[0];
      expect(asked.map(r => r.description)).toEqual(['Refund']);
      const coffee = result.transactions.find(t => t.description === 'Coffee');
      expect(coffee?.suggestedCategoryId).toBe('food_coffee');
      expect(coffee?.categoryConfidence).toBe(0.95);
      expect(coffee?.categorySource).toBe('memory');
    });

    it('keeps a categorizer\'s reported or model mark on the row, and none on the floor it could not answer', async () => {
      cloudLLMProvider.categorizeTransactions.and.callFake(async raws => raws.map((r, i) => i === 0
        ? { ...r, suggestedCategoryId: 'food', confidence: 0.72, categorySource: 'reported' as const }
        : i === 1
          ? { ...r, suggestedCategoryId: 'food', confidence: 0.8, categorySource: 'model' as const }
          : { ...r, suggestedCategoryId: 'other_income', confidence: UNRESOLVED_CATEGORY_CONFIDENCE }));
      exportService.importFromCSV.and.resolveTo([
        { description: 'Coffee', amount: 5, date: new Date(2024, 5, 1), type: 'expense', currency: 'USD' },
        { description: 'Lunch', amount: 12, date: new Date(2024, 5, 1), type: 'expense', currency: 'USD' },
        { description: 'Refund', amount: 20, date: new Date(2024, 5, 2), type: 'income', currency: 'USD' },
      ] as never);

      const result = await service.importFromCSV(makeFile('data.csv', 'text/csv'));

      expect(result.transactions.map(t => [t.categoryConfidence, t.categorySource]))
        .toEqual([[0.72, 'reported'], [0.8, 'model'], [UNRESOLVED_CATEGORY_CONFIDENCE, undefined]]);
      expect('categorySource' in result.transactions[2])
        .withContext('the unanswered row\'s floor names no source: absent, not undefined')
        .toBeFalse();
    });

    it('does not file a refund under the expense category its merchant is remembered by', async () => {
      // Memory is keyed by merchant alone, and one merchant sits on both
      // sides of the ledger: the shop's purchases and its refunds.
      categories.update(list => [...list, createCategory({ id: 'shopping', type: 'expense' })]);
      categoryMemory.lookup.and.returnValue('shopping');
      cloudLLMProvider.categorizeTransactions.and.callFake(async (raws) =>
        raws.map(r => ({ ...r, suggestedCategoryId: 'other_income', confidence: 0.6 }))
      );
      exportService.importFromCSV.and.returnValue(Promise.resolve([
        { description: 'AMAZON', amount: 30, date: new Date(2024, 5, 1), type: 'expense', currency: 'USD' },
        { description: 'AMAZON', amount: 30, date: new Date(2024, 5, 3), type: 'income', currency: 'USD' },
      ] as never));

      const result = await service.importFromCSV(makeFile('data.csv', 'text/csv'));

      const [purchase, refund] = result.transactions;
      expect(purchase.suggestedCategoryId).toBe('shopping');
      expect(purchase.categoryConfidence).toBe(0.95);
      expect(purchase.categorySource).toBe('memory');
      expect(refund.suggestedCategoryId).not.toBe('shopping');
      // The remembered answer is no answer for the refund, so it falls to the
      // next rung: the model is asked about it, and only about it.
      const asked = cloudLLMProvider.categorizeTransactions.calls.mostRecent().args[0];
      expect(asked.map(r => r.type)).toEqual(['income']);
      expect(refund.suggestedCategoryId).toBe('other_income');
      expect(refund.categoryConfidence).toBe(0.6);
    });

    it("keeps a category the file named, at full grade, and sends only the rest to the ladder", async () => {
      categories.set([
        createCategory({ id: 'dining', name: 'Dining Out', type: 'expense' }),
        createCategory({ id: 'other_expense', name: 'Other', type: 'expense' }),
      ]);
      exportService.importFromCSV.and.returnValue(Promise.resolve([
        {
          description: 'Ramen', amount: 12, date: new Date(2024, 5, 1),
          type: 'expense', currency: 'USD', category: 'Dining Out', categoryId: 'dining',
        },
        {
          description: 'Mystery', amount: 7, date: new Date(2024, 5, 2),
          type: 'expense', currency: 'USD', category: 'Nonexistent',
        },
      ] as never));

      const result = await service.importFromCSV(makeFile('data.csv', 'text/csv'));

      // The file's own exact name never reaches the model at all.
      const asked = cloudLLMProvider.categorizeTransactions.calls.mostRecent().args[0];
      expect(asked.map(r => r.description)).toEqual(['Mystery']);

      const ramen = result.transactions.find(t => t.description === 'Ramen');
      expect(ramen?.suggestedCategoryId).toBe('dining');
      expect(ramen?.categoryConfidence).toBe(1);
      expect(ramen?.categorySource).toBe('file');

      // What the ladder answers for the row that did need it is untouched.
      const mystery = result.transactions.find(t => t.description === 'Mystery');
      expect(mystery?.suggestedCategoryId).toBe('food');
      expect(mystery?.categoryConfidence).toBe(0.8);
    });

    it('names the categorization step for what it does', async () => {
      const setSpy = spyOn(service.processingStep, 'set').and.callThrough();
      exportService.importFromCSV.and.returnValue(csvRows());

      await service.importFromCSV(makeFile('data.csv', 'text/csv'));

      const names = setSpy.calls.allArgs().map(([step]) => step?.name);
      // Whichever rung answers — memory, model or the flagged floor — the
      // step is categorization; the string this replaced claimed an AI call
      // the path never made.
      expect(names).toContain('categorizing');
      expect(names.indexOf('duplicates'))
        .withContext('the duplicate check follows the categorization it grades')
        .toBeGreaterThan(names.indexOf('categorizing'));
    });

    it('sets no step that cannot reach the screen', async () => {
      // Exhaustive, not toContain: a converting step used to sit between
      // reading and categorizing, set and overwritten with no await between
      // them, so it never painted (ADR 0118's known gap). A loose assertion
      // would not notice if a step like that came back.
      const setSpy = spyOn(service.processingStep, 'set').and.callThrough();
      exportService.importFromCSV.and.returnValue(csvRows());

      await service.importFromCSV(makeFile('data.csv', 'text/csv'));

      const names = setSpy.calls.allArgs().map(([step]) => step?.name ?? null);
      expect(names).toEqual(['reading', 'categorizing', 'duplicates', null]);
    });

    it('clears the step when the door closes', async () => {
      exportService.importFromCSV.and.returnValue(csvRows());

      await service.importFromCSV(makeFile('data.csv', 'text/csv'));

      // The step names what a door is doing; once the door has closed there
      // is nothing to name, and the wizard's line goes with it.
      expect(service.processingStep()).toBeNull();
    });

    it('never offers a currency suggestion for a fallen-back row', async () => {
      // A CSV row never carries a receiptCountry — there is no receipt to
      // read one off — so only the locale rung could fire here (base
      // currency stays the default USD; the device reports Japan), and the
      // ladder stays a receipt affordance (ADR 0064): a bank export with no
      // currency column must not have every row guess the device's region.
      spyOnProperty(navigator, 'language', 'get').and.returnValue('ja-JP');
      exportService.importFromCSV.and.returnValue(Promise.resolve([
        { description: 'Mystery charge', amount: 12, date: new Date(2024, 5, 1), type: 'expense', currency: '' }
      ] as never));

      const result = await service.importFromCSV(makeFile('data.csv', 'text/csv'));

      expect(result.transactions[0].currencyFellBack).toBeTrue();
      expect('currencySuggestion' in result.transactions[0]).toBeFalse();
    });

    it('gives the bar back when the door closes', async () => {
      exportService.importFromCSV.and.returnValue(csvRows());

      await service.importFromCSV(makeFile('data.csv', 'text/csv'));

      expect(service.processingProgress()).toBe(0);
      expect(service.isProcessing()).toBeFalse();
    });

    it('gives the bar back even when the door rejects', async () => {
      exportService.importFromCSV.and.rejectWith(new Error('parse failed'));

      await expectAsync(service.importFromCSV(makeFile('data.csv', 'text/csv'))).toBeRejected();

      expect(service.processingProgress()).toBe(0);
      expect(service.isProcessing()).toBeFalse();
    });

    it('begins at its own floor and ends at zero, not the steps between', async () => {
      const progressSpy = spyOn(service.processingProgress, 'set').and.callThrough();
      exportService.importFromCSV.and.returnValue(csvRows());

      await service.importFromCSV(makeFile('data.csv', 'text/csv'));

      // The middle is unpinned on purpose: it belongs to the door and moves
      // with it. Only the ends are the contract — a fresh render can never
      // catch the previous run's 100, because the run that left it takes it
      // back to zero.
      const args = progressSpy.calls.allArgs().map(([value]) => value);
      expect(args[0]).toBe(10);
      expect(args[args.length - 1]).toBe(0);
    });
  });

  describe('importFromJSON', () => {
    it('should throw for an invalid backup format', async () => {
      const file = makeFile('bad.json', 'application/json', JSON.stringify({ foo: 'bar' }));
      await expectAsync(service.importFromJSON(file)).toBeRejectedWithError(/Invalid backup format/);
    });

    it('should parse backup transactions and build a json result', async () => {
      const backup = {
        transactions: [
          { description: 'Salary', amount: 5000, currency: 'USD', type: 'income',
            categoryId: 'employment_salary', date: { seconds: 1700000000 } },
          { description: 'Rent', amount: -1200, type: 'expense' }
        ]
      };
      const file = makeFile('backup.json', 'application/json', JSON.stringify(backup));

      const result = await service.importFromJSON(file);

      expect(result.source).toBe('json');
      expect(result.fileType).toBe('backup_json');
      expect(result.transactions.length).toBe(2);
      expect(result.transactions[0].amount).toBe(5000);
      expect(result.transactions[1].amount).toBe(1200);
      expect(result.transactions[1].suggestedCategoryId).toBe('other_expense');
      expect(result.transactions[0].categoryConfidence).toBe(1);
      expect(result.transactions[1].categoryConfidence).toBe(UNRESOLVED_CATEGORY_CONFIDENCE);
      expect(result.transactions[0].categorySource).toBe('backup');
      expect('categorySource' in result.transactions[1]).toBeFalse();
      // The stored Timestamp a stringified backup carries, read as the instant
      // it names and left unmarked; the row that carries no date at all lands
      // on today wearing the mark that lets the card ask about it.
      expect(result.transactions[0].date.getTime()).toBe(1700000000000);
      expect('dateAssumed' in result.transactions[0]).toBeFalse();
      expect(datedToday(result.transactions[1].date)).toBeTrue();
      expect(result.transactions[1].dateAssumed).toBeTrue();
      expect(result.warnings)
        .withContext('the defaulted row\'s grade is its flag; no tally repeats it')
        .toEqual([]);
    });

    it('types a backup row an expense unless its type is exactly "income"', async () => {
      // The strict reader (ADR 0162, ADR 0147): a hand-edited file's "Income"
      // is not a word the app reads as a refund, and the old `|| 'expense'`
      // carried it through as a type no category row can sit under.
      const backup = {
        transactions: [
          { description: 'Reworded', amount: 9, type: 'Income' },
          { description: 'Salary', amount: 5000, type: 'income' },
        ]
      };
      const file = makeFile('backup.json', 'application/json', JSON.stringify(backup));

      const result = await service.importFromJSON(file);

      expect(result.transactions.map(t => t.type)).toEqual(['expense', 'income']);
      expect(result.transactions.map(t => t.suggestedCategoryId)).toEqual(['other_expense', 'other_income']);
    });

    it('grades an empty category id as a default, not as the backup\'s own', async () => {
      const backup = {
        transactions: [
          { description: 'Blank', amount: -5, type: 'expense', categoryId: '' }
        ]
      };
      const file = makeFile('backup.json', 'application/json', JSON.stringify(backup));

      const result = await service.importFromJSON(file);

      expect(result.transactions[0].suggestedCategoryId).toBe('other_expense');
      expect(result.transactions[0].categoryConfidence).toBe(UNRESOLVED_CATEGORY_CONFIDENCE);
    });

    it('treats a non-string category id as absent', async () => {
      // A hand-edited or half-migrated backup can hold anything here. The
      // typeof guard is what keeps a number or a null out of the id slot,
      // where it would be written as the row's category.
      const backup = {
        transactions: [
          { description: 'Numeric', amount: -5, type: 'expense', categoryId: 42 },
          { description: 'Null', amount: -6, type: 'expense', categoryId: null }
        ]
      };
      const file = makeFile('backup.json', 'application/json', JSON.stringify(backup));

      const result = await service.importFromJSON(file);

      expect(result.transactions.map(t => t.suggestedCategoryId))
        .toEqual(['other_expense', 'other_expense']);
      expect(result.transactions.map(t => t.categoryConfidence))
        .toEqual([UNRESOLVED_CATEGORY_CONFIDENCE, UNRESOLVED_CATEGORY_CONFIDENCE]);
    });

    it('keeps the full grade on a category the backup named', async () => {
      const backup = {
        transactions: [
          { description: 'Groceries', amount: -5, type: 'expense', categoryId: 'food' }
        ]
      };
      const file = makeFile('backup.json', 'application/json', JSON.stringify(backup));

      const result = await service.importFromJSON(file);

      expect(result.transactions[0].suggestedCategoryId).toBe('food');
      expect(result.transactions[0].categoryConfidence).toBe(1);
      expect(result.warnings).toEqual([]);
    });

    it('grades a category the account does not have as unresolved and files it under its type\'s catch-all', async () => {
      // A backup outlives the categories it names — one deleted or archived
      // since, or one from another account's file. Filed under the catch-all
      // instead of the id as written, because nothing here can vouch for a
      // category the account does not hold.
      const backup = {
        transactions: [
          { description: 'Gadget', amount: -40, type: 'expense', categoryId: 'deleted_hobby' },
          { description: 'Royalty', amount: 90, type: 'income', categoryId: 'deleted_side_gig' },
          { description: 'Model kit', amount: -25, type: 'expense', categoryId: 'archived_hobby' },
          { description: 'Groceries', amount: -5, type: 'expense', categoryId: 'food' }
        ]
      };
      const file = makeFile('backup.json', 'application/json', JSON.stringify(backup));

      const result = await service.importFromJSON(file);

      expect(result.transactions.map(t => t.suggestedCategoryId))
        .toEqual(['other_expense', 'other_income', 'other_expense', 'food']);
      expect(result.transactions.map(t => t.categoryConfidence))
        .toEqual([UNRESOLVED_CATEGORY_CONFIDENCE, UNRESOLVED_CATEGORY_CONFIDENCE, UNRESOLVED_CATEGORY_CONFIDENCE, 1]);
      expect(result.warnings)
        .withContext('the three grades are the flags; no tally repeats them')
        .toEqual([]);
    });

    it('refuses a category of the other type', async () => {
      // The id exists, but on the income side: an expense filed there would
      // count as earnings in every total that reads the category.
      const backup = {
        transactions: [
          { description: 'Payroll fee', amount: -12, type: 'expense', categoryId: 'employment_salary' }
        ]
      };
      const file = makeFile('backup.json', 'application/json', JSON.stringify(backup));

      const result = await service.importFromJSON(file);

      expect(result.transactions[0].suggestedCategoryId).toBe('other_expense');
      expect(result.transactions[0].categoryConfidence).toBe(UNRESOLVED_CATEGORY_CONFIDENCE);
    });

    it('files a row that names no category under its own type\'s catch-all', async () => {
      const backup = { transactions: [{ description: 'Deposit', amount: 545, type: 'income' }] };
      const file = makeFile('backup.json', 'application/json', JSON.stringify(backup));

      const result = await service.importFromJSON(file);

      expect(result.transactions[0].suggestedCategoryId).toBe('other_income');
      expect(result.transactions[0].categoryConfidence).toBe(UNRESOLVED_CATEGORY_CONFIDENCE);
    });

    it('keeps the id at the unresolved grade when the account\'s categories have not loaded', async () => {
      // An empty list says nothing about the id: nothing can vouch for it, and
      // nothing shows it is wrong, so it stays for the reviewer to look at.
      categories.set([]);
      const backup = {
        transactions: [
          { description: 'Groceries', amount: -5, type: 'expense', categoryId: 'food' }
        ]
      };
      const file = makeFile('backup.json', 'application/json', JSON.stringify(backup));

      const result = await service.importFromJSON(file);

      expect(result.transactions[0].suggestedCategoryId).toBe('food');
      expect(result.transactions[0].categoryConfidence).toBe(UNRESOLVED_CATEGORY_CONFIDENCE);
    });

    it('carries a recurringId the account has', async () => {
      recurringService.listAll.and.resolveTo([createRecurring({ id: 'rule-rent', name: 'Rent' })]);
      const backup = {
        transactions: [
          { description: 'Rent', amount: -1200, type: 'expense', recurringId: 'rule-rent', isRecurring: true }
        ]
      };
      const file = makeFile('backup.json', 'application/json', JSON.stringify(backup));

      const result = await service.importFromJSON(file);

      expect(result.transactions[0].recurringId).toBe('rule-rent');
      expect(result.transactions[0].isRecurring).toBeTrue();
    });

    it('drops one that names no rule', async () => {
      // A dangling link is worse than none: the rule's own list and the
      // subscription detector both read the field, and neither can resolve it.
      recurringService.listAll.and.resolveTo([createRecurring({ id: 'rule-rent', name: 'Rent' })]);
      const backup = {
        transactions: [
          { description: 'Gym', amount: -30, type: 'expense', recurringId: 'rule-deleted' },
          { description: 'Rent', amount: -1200, type: 'expense', recurringId: 'rule-rent' },
          { description: 'Rent', amount: -1200, type: 'expense', recurringId: 'rule-rent' }
        ]
      };
      const file = makeFile('backup.json', 'application/json', JSON.stringify(backup));

      const result = await service.importFromJSON(file);

      expect('recurringId' in result.transactions[0]).toBeFalse();
      expect(result.transactions[1].recurringId).toBe('rule-rent');
      expect(result.transactions[2].recurringId).toBe('rule-rent');
      expect(recurringService.listAll)
        .withContext('one read for the whole file')
        .toHaveBeenCalledTimes(1);
    });

    it('carries no link it could not check', async () => {
      recurringService.listAll.and.rejectWith(new Error('unavailable'));
      spyOn(console, 'warn');
      const backup = {
        transactions: [
          { description: 'Rent', amount: -1200, type: 'expense', recurringId: 'rule-rent' }
        ]
      };
      const file = makeFile('backup.json', 'application/json', JSON.stringify(backup));

      const result = await service.importFromJSON(file);

      expect(result.transactions.length).toBe(1);
      expect('recurringId' in result.transactions[0]).toBeFalse();
    });

    it('resolves a backup date the way every other import door does', async () => {
      const backup = {
        transactions: [
          { description: 'ISO', amount: -5, type: 'expense', date: '2024-03-05' },
          { description: 'Junk', amount: -6, type: 'expense', date: 'not a date' },
          // Older than the resolver's ten-year window, which is confidence
          // gated: nobody graded a backup's own dates, so an ancient file
          // re-imports as itself instead of collapsing onto today.
          { description: 'Ancient', amount: -7, type: 'expense', date: { seconds: 1400000000 } }
        ]
      };
      const file = makeFile('backup.json', 'application/json', JSON.stringify(backup));

      const result = await service.importFromJSON(file);

      const [iso, junk, ancient] = result.transactions;
      expect(iso.date.getTime()).toBe(new Date(2024, 2, 5).getTime());
      expect('dateAssumed' in iso).toBeFalse();
      expect(datedToday(junk.date)).toBeTrue();
      expect(junk.dateAssumed).toBeTrue();
      expect(ancient.date.getTime()).toBe(1400000000000);
      expect('dateAssumed' in ancient).toBeFalse();
      expect('dateImplausible' in ancient).toBeFalse();
    });

    it('carries the optional fields a backup row holds', async () => {
      const backup = {
        transactions: [
          { description: 'Rent', amount: -1200, type: 'expense', categoryId: 'housing',
            date: { seconds: 1700000000 }, note: 'June', tags: ['home'],
            location: { name: 'Berlin' }, period: 'monthly', isRecurring: true },
          { description: 'Bare', amount: -5, type: 'expense', date: { seconds: 1700000000 } }
        ]
      };
      const file = makeFile('backup.json', 'application/json', JSON.stringify(backup));

      const result = await service.importFromJSON(file);

      const row = result.transactions[0];
      expect(row.notes).toBe('June');
      expect(row.tags).toEqual(['home']);
      expect(row.location).toEqual({ name: 'Berlin' });
      expect(row.period).toBe('monthly');
      expect(row.isRecurring).toBeTrue();
      expect('tags' in result.transactions[1]).toBeFalse();
      expect('isRecurring' in result.transactions[1]).toBeFalse();
    });

    it('keeps a location that carries only a country', async () => {
      // The row shape a backup holds for a receipt that named its country and
      // printed no address. This path gated on a name until 0068, so such a
      // location round-tripped out of the file and silently vanished.
      const backup = {
        transactions: [
          { description: 'Cafe', amount: -5, type: 'expense',
            date: { seconds: 1700000000 }, location: { country: 'KR' } }
        ]
      };
      const file = makeFile('backup.json', 'application/json', JSON.stringify(backup));

      const result = await service.importFromJSON(file);

      expect(result.transactions[0].location).toEqual({ country: 'KR' });
    });

    it('drops a location shape the rules would refuse rather than failing the row', async () => {
      // A hand-edited or truncated backup. One malformed field must not cost
      // the transaction it sits on.
      const backup = {
        transactions: [
          { description: 'A', amount: -5, type: 'expense',
            date: { seconds: 1700000000 }, location: {} },
          { description: 'B', amount: -6, type: 'expense',
            date: { seconds: 1700000000 }, location: { lat: 35.66, lng: 139.71 } },
          { description: 'C', amount: -7, type: 'expense',
            date: { seconds: 1700000000 }, location: { name: '   ' } }
        ]
      };
      const file = makeFile('backup.json', 'application/json', JSON.stringify(backup));

      const result = await service.importFromJSON(file);

      expect(result.transactions.length).toBe(3);
      for (const row of result.transactions) {
        expect('location' in row).toBeFalse();
      }
    });

    it('rounds a backup figure to the currency the row carries', async () => {
      const backup = {
        transactions: [
          { description: 'Coffee', amount: -12.345, currency: 'USD', type: 'expense',
            date: { seconds: 1700000000 } }
        ]
      };
      const file = makeFile('backup.json', 'application/json', JSON.stringify(backup));

      const result = await service.importFromJSON(file);

      expect(result.transactions[0].amount).toBe(12.35);
    });

    it('sets no step that cannot reach the screen', async () => {
      // Exhaustive, not toContain: a converting step used to sit between
      // reading and duplicates, set and overwritten by a synchronous
      // Array.map with no await in sight, so it never painted (ADR 0118's
      // known gap). A loose assertion would not notice if a step like that
      // came back.
      const setSpy = spyOn(service.processingStep, 'set').and.callThrough();
      const backup = { transactions: [{ description: 'Rent', amount: -1200, type: 'expense' }] };
      const file = makeFile('backup.json', 'application/json', JSON.stringify(backup));

      await service.importFromJSON(file);

      const names = setSpy.calls.allArgs().map(([step]) => step?.name ?? null);
      expect(names).toEqual(['reading', 'duplicates', null]);
    });

    it('gives the bar back when the door closes', async () => {
      const backup = { transactions: [{ description: 'Rent', amount: -1200, type: 'expense' }] };
      const file = makeFile('backup.json', 'application/json', JSON.stringify(backup));

      await service.importFromJSON(file);

      expect(service.processingProgress()).toBe(0);
      expect(service.isProcessing()).toBeFalse();
    });

    it('gives the bar back even when the door rejects', async () => {
      const file = makeFile('bad.json', 'application/json', JSON.stringify({ foo: 'bar' }));

      await expectAsync(service.importFromJSON(file)).toBeRejected();

      expect(service.processingProgress()).toBe(0);
      expect(service.isProcessing()).toBeFalse();
    });

    it('begins at its own floor and ends at zero, not the steps between', async () => {
      const progressSpy = spyOn(service.processingProgress, 'set').and.callThrough();
      const backup = { transactions: [{ description: 'Rent', amount: -1200, type: 'expense' }] };
      const file = makeFile('backup.json', 'application/json', JSON.stringify(backup));

      await service.importFromJSON(file);

      // The middle is unpinned on purpose: it belongs to the door and moves
      // with it. Only the ends are the contract — a fresh render can never
      // catch the previous run's 100, because the run that left it takes it
      // back to zero.
      const args = progressSpy.calls.allArgs().map(([value]) => value);
      expect(args[0]).toBe(20);
      expect(args[args.length - 1]).toBe(0);
    });
  });

  describe('a backup row\'s historical rate', () => {
    // 2000 yen, stamped at 0.0075 to the dollar when the file was written.
    // The file's own converted figure is deliberately not 2000 × 0.0075: it
    // is never read, so a case that copied it would fail here.
    /**
     * 2000 yen, stamped at 0.0075 to the dollar when the file was written. Its
     * `amountInBaseCurrency` is deliberately not 2000 × 0.0075: the write never
     * uses it, so a door that copied it would fail here.
     */
    const stamped = {
      description: 'Ramen', amount: -2000, currency: 'JPY', type: 'expense',
      date: { seconds: 1700000000 },
      exchangeRate: 0.0075, baseCurrency: 'USD', amountInBaseCurrency: 999
    };

    const read = async (rows: object[]): Promise<CategorizedImportTransaction[]> =>
      (await service.importFromJSON(
        makeFile('backup.json', 'application/json', JSON.stringify({ transactions: rows }))
      )).transactions;

    const confirm = (rows: CategorizedImportTransaction[]) =>
      service.confirmImport(rows, 'backup.json', 10, 'json', 'backup_json');

    const writeOptions = () =>
      transactionService.addTransaction.calls.allArgs().map(([, options]) => options);

    beforeEach(() => {
      importHistoryService.createPendingImport.and.resolveTo('hist-1');
      importHistoryService.completeImport.and.resolveTo();
      importHistoryService.getImportById.and.returnValue(of({ id: 'hist-1' } as ImportHistory));
      transactionService.addTransaction.and.resolveTo('txn-id');
    });

    it('writes the file\'s historical rate', async () => {
      const [row] = await read([stamped]);

      // The rate travels on the row, never a converted figure a card edit
      // could leave stale.
      expect(row.fileRate).toEqual({ exchangeRate: 0.0075, baseCurrency: 'USD', currency: 'JPY' });

      await confirm([row]);

      // The product addTransaction stamps a live row with, over the row's
      // amount at the moment it is written.
      expect(writeOptions()).toEqual([{
        skipBudgetRecalc: true,
        snapshot: { exchangeRate: 0.0075, baseCurrency: 'USD', amountInBaseCurrency: 2000 * 0.0075 },
      }]);
      const [dto] = transactionService.addTransaction.calls.mostRecent().args;
      expect('fileRate' in dto).withContext('a review-step mark, never a field').toBeFalse();
    });

    it('an amount edited on the card keeps the file\'s rate over the new amount', async () => {
      const [row] = await read([stamped]);

      await confirm([{ ...row, amount: 2400 }]);

      expect(writeOptions()[0]?.snapshot).toEqual({
        exchangeRate: 0.0075, baseCurrency: 'USD', amountInBaseCurrency: 2400 * 0.0075,
      });
    });

    it('a split part is stamped from its own amount', async () => {
      // splitImportRow spreads the row into both halves, so a whole-row figure
      // carried on it would land on each half in full.
      const [row] = await read([stamped]);
      const [kept, part] = splitImportRow(row, 500, 'part-1')!;

      await confirm([kept, part]);

      expect(writeOptions().map(options => options?.snapshot)).toEqual([
        { exchangeRate: 0.0075, baseCurrency: 'USD', amountInBaseCurrency: 1500 * 0.0075 },
        { exchangeRate: 0.0075, baseCurrency: 'USD', amountInBaseCurrency: 500 * 0.0075 },
      ]);
    });

    it('a merged row is stamped from its combined amount at the rate of the row it keeps', async () => {
      // mergeImportRows spreads the target: its date is the merged row's date,
      // so its rate is the one that day's figure is converted at.
      const [target, source] = await read([
        stamped,
        { ...stamped, description: 'Gyoza', amount: -600, exchangeRate: 0.0071 }
      ]);
      const merged = mergeImportRows(target, source)!;

      await confirm([merged]);

      expect(writeOptions()[0]?.snapshot).toEqual({
        exchangeRate: 0.0075, baseCurrency: 'USD', amountInBaseCurrency: 2600 * 0.0075,
      });
    });

    it('a currency changed on the card, or a file stamped in another base currency, drops the rate', async () => {
      // A yen rate says nothing about won, and a rate into euros says nothing
      // about this account's dollars: both rows convert at today's rate, the
      // way any row without a snapshot does.
      const [yen, euroBased] = await read([
        stamped,
        { ...stamped, description: 'Croissant', baseCurrency: 'EUR' }
      ]);

      await confirm([{ ...yen, currency: 'KRW' }, euroBased]);

      expect(writeOptions()).toEqual([{ skipBudgetRecalc: true }, { skipBudgetRecalc: true }]);
    });

    it('carries no rate for a row that names no currency, or whose rate is unusable', async () => {
      const unnamed: Record<string, unknown> = { ...stamped };
      delete unnamed['currency'];
      const rows = await read([
        unnamed,
        { ...stamped, exchangeRate: 0 },
        { ...stamped, exchangeRate: -0.0075 }
      ]);

      expect(rows.map(r => 'fileRate' in r)).toEqual([false, false, false]);
    });

    it('carries no rate that overflowed to Infinity', async () => {
      // JSON.stringify turns Infinity into null before it ever reaches a
      // file, so the only way this shape exists is a number literal wide
      // enough to overflow on parse — JSON.parse('{"x":1e999}').x is
      // Infinity. Written by hand rather than through read(), which would
      // stringify the row and lose the overflow before importFromJSON ever
      // sees it.
      const file = makeFile(
        'backup.json',
        'application/json',
        '{"transactions":[{"description":"Ramen","amount":-2000,"currency":"JPY",' +
          '"type":"expense","date":{"seconds":1700000000},"exchangeRate":1e999,' +
          '"baseCurrency":"USD","amountInBaseCurrency":999}]}'
      );

      const [row] = (await service.importFromJSON(file)).transactions;

      expect('fileRate' in row)
        .withContext('1e999 parses to Infinity; written by hand, since read() would stringify it to null first')
        .toBeFalse();

      await confirm([row]);

      expect(writeOptions()).toEqual([{ skipBudgetRecalc: true }]);
    });
  });

  describe('a backup row\'s share keys', () => {
    // A key names a household of the account the file came from. The door
    // lists what it reads off a row, so a key never reaches the review card
    // or the write: an imported row starts private, and is shared only by
    // its owner, afterwards.
    const shared = {
      description: 'Groceries', amount: -42, currency: 'USD', type: 'expense',
      categoryId: 'food_groceries', date: { seconds: 1700000000 },
      sharedWith: ['households/h1', 'households/h2'],
    };

    beforeEach(() => {
      importHistoryService.createPendingImport.and.resolveTo('hist-1');
      importHistoryService.completeImport.and.resolveTo();
      importHistoryService.getImportById.and.returnValue(of({ id: 'hist-1' } as ImportHistory));
      transactionService.addTransaction.and.resolveTo('txn-id');
    });

    it('reads none onto the review row, and writes none', async () => {
      const [row] = (await service.importFromJSON(
        makeFile('backup.json', 'application/json', JSON.stringify({ transactions: [shared] }))
      )).transactions;

      expect('sharedWith' in row).toBeFalse();

      await service.confirmImport([row], 'backup.json', 10, 'json', 'backup_json');

      const [dto, options] = transactionService.addTransaction.calls.mostRecent().args;
      expect('sharedWith' in dto).toBeFalse();
      expect(JSON.stringify([dto, options])).not.toContain('households/');
    });
  });

  describe('categorizeTransactions', () => {
    it('should return an empty array for empty input', async () => {
      const result = await service.categorizeTransactions([]);
      expect(result).toEqual([]);
    });

    it('should use the extracted category when present', async () => {
      const result = await service.categorizeTransactions([
        { date: '2024-06-01', description: 'Taxi', amount: 15, type: 'expense', currency: 'USD', category: 'transport' }
      ]);
      expect(result[0].suggestedCategoryId).toBe('transport');
      expect(result[0].categoryConfidence).toBe(0.8);
      expect(result[0].categorySource).toBe('reader');
    });

    it('grades a category-bearing row above a category-less one', async () => {
      const result = await service.categorizeTransactions([
        { date: '2024-06-01', description: 'Taxi', amount: 15, type: 'expense', currency: 'USD', category: 'transport' },
        { date: '2024-06-01', description: 'Mystery', amount: 4, type: 'expense', currency: 'USD' }
      ]);

      // The grade follows the evidence: 0.8 is reserved for a row whose
      // extraction actually named a category; a defaulted row sits under the
      // 0.5 review band instead of wearing a high chip it never earned.
      expect(result[0].categoryConfidence).toBe(0.8);
      expect(result[1].suggestedCategoryId).toBe('other_expense');
      expect(result[1].categoryConfidence).toBe(0.3);
      expect('categorySource' in result[1]).toBeFalse();
    });

    it("files a named category on the other side of the row's ledger as unresolved", async () => {
      // A statement's "Other" resolves to other_expense whichever side the
      // row is on; an income row is filed under its own catch-all instead,
      // at the grade of an answer nobody could place.
      const result = await service.categorizeTransactions([
        { date: '2024-06-01', description: 'Interest', amount: 3, type: 'income', currency: 'USD', category: 'other_expense' },
        { date: '2024-06-02', description: 'Payroll', amount: 900, type: 'income', currency: 'USD', category: 'employment_salary' },
      ]);

      expect(result[0].suggestedCategoryId).toBe('other_income');
      expect(result[0].categoryConfidence).toBe(0.3);
      expect('categorySource' in result[0]).toBeFalse();
      // One on the row's own side keeps the extraction's grade.
      expect(result[1].suggestedCategoryId).toBe('employment_salary');
      expect(result[1].categoryConfidence).toBe(0.8);
    });

    it('should default category, currency, type and date when missing', async () => {
      (authService.currentUser as jasmine.Spy).and.returnValue(null);

      const result = await service.categorizeTransactions([
        { date: '', description: 'Unknown', amount: -8, type: undefined as never, currency: '' }
      ]);

      expect(result[0].suggestedCategoryId).toBe('other_expense');
      expect(result[0].categoryConfidence).toBe(0.3);
      expect(result[0].currency).toBe('USD'); // fallback base currency
      expect(result[0].type).toBe('expense');
      expect(result[0].date instanceof Date).toBeTrue();
    });

    it('types a row an expense unless its type is exactly "income"', async () => {
      // The strict reader (ADR 0162, ADR 0147): a model's "Income" is not an
      // answer the app reads as income, and the old `|| 'expense'` carried it
      // through as a type no category row can sit under.
      const result = await service.categorizeTransactions([
        { date: '2024-06-01', description: 'Reworded', amount: 9, type: 'Income' as never, currency: 'USD' },
        { date: '2024-06-02', description: 'Payroll', amount: 900, type: 'income', currency: 'USD' },
      ]);

      expect(result.map(r => r.type)).toEqual(['expense', 'income']);
      expect(result.map(r => r.suggestedCategoryId)).toEqual(['other_expense', 'other_income']);
    });

    it('carries a type grade an extraction row brings, and invents none for a row without one', async () => {
      const result = await service.categorizeTransactions([
        { date: '2024-06-01', description: 'Returned jacket', amount: 40, type: 'income', currency: 'USD',
          typeConfidence: MODEL_INCOME_GRADE },
        { date: '2024-06-02', description: 'Payroll', amount: 900, type: 'income', currency: 'USD' },
        { date: '2024-06-03', description: 'Lunch', amount: 9, type: 'expense', currency: 'USD' },
      ]);

      expect(result[0].fieldConfidence).toEqual({ type: MODEL_INCOME_GRADE });
      // A statement's or a file's income carries no grade: nothing read it off a receipt.
      expect(result[1].fieldConfidence).toBeUndefined();
      expect(result[2].fieldConfidence).toBeUndefined();
    });

    it('flags an unreadable date with zero confidence instead of silently dating it today', async () => {
      const now = new Date(2026, 7, 20, 9, 30);
      jasmine.clock().install();
      jasmine.clock().mockDate(now);
      try {
        const result = await service.categorizeTransactions([
          // A day that does not exist: parseDateInput rejects it rather than
          // letting V8 roll it into 3 March.
          { date: '2024-06-31', description: 'Ghost', amount: 5, type: 'expense', currency: 'USD',
            dateConfidence: 0.95 },
          { date: '2024-06-01', description: 'Real', amount: 5, type: 'expense', currency: 'USD',
            dateConfidence: 0.95 },
        ]);

        // Landed on "now" so the row surfaces at the top of today's list...
        expect(+result[0].date).toBe(+now);
        // ...but flagged for verification, overriding the model's own optimism.
        // The whole shape, not just the date key: this row's extraction never
        // reported an amountConfidence, so fieldConfidence must not carry one.
        expect(result[0].fieldConfidence).toEqual({ date: 0 });
        expect(result[0].dateAssumed).toBeTrue();
        // The confident, well-formed row is untouched and unmarked.
        expect(+result[1].date).toBe(+new Date(2024, 5, 1));
        expect(result[1].fieldConfidence?.date).toBe(0.95);
        expect('dateAssumed' in result[1]).toBeFalse();
      } finally {
        jasmine.clock().uninstall();
      }
    });

    it('replaces a date read below threshold with now and marks the row', async () => {
      const now = new Date(2026, 7, 20, 9, 30);
      jasmine.clock().install();
      jasmine.clock().mockDate(now);
      try {
        const result = await service.categorizeTransactions([
          { date: '2024-06-01', description: 'Doubtful', amount: 5, type: 'expense', currency: 'USD',
            dateConfidence: 0.4 },
        ]);

        expect(+result[0].date).toBe(+now);
        expect(result[0].fieldConfidence?.date).toBe(0.4);
        expect(result[0].dateAssumed).toBeTrue();
      } finally {
        jasmine.clock().uninstall();
      }
    });

    it("leaves a CSV row's unreported date confidence alone", async () => {
      const result = await service.categorizeTransactions([
        { date: '2024-06-01', description: 'Rent', amount: 1200, type: 'expense', currency: 'USD' }
      ]);

      expect(+result[0].date).toBe(+parseDateInput('2024-06-01')!);
      // The real contract is the whole object being absent, not just its date
      // key — an unreported amountConfidence must not manufacture one either.
      expect(result[0].fieldConfidence).toBeUndefined();
      expect('dateAssumed' in result[0]).toBeFalse();
    });

    it('turns comma-separated details into newline-separated notes', async () => {
      const result = await service.categorizeTransactions([
        { date: '2024-06-01', description: 'Burger', amount: 9, type: 'expense', currency: 'USD',
          merchant: 'Diner', details: 'fries, soda' }
      ]);
      expect(result[0].notes).toBe('fries\nsoda');
    });

    it('does not keep the source text it was built from beside the fields it became', async () => {
      const result = await service.categorizeTransactions([
        { date: '2024-06-01', description: 'Burger', amount: 9, type: 'expense', currency: 'USD',
          merchant: 'Diner', details: 'fries, soda' }
      ]);
      expect('originalText' in result[0]).toBeFalse();
    });

    it('should keep multi-line details as-is in notes', async () => {
      const result = await service.categorizeTransactions([
        { date: '2024-06-01', description: 'Order', amount: 9, type: 'expense', currency: 'USD',
          details: 'line one\nline two' }
      ]);
      expect(result[0].notes).toBe('line one\nline two');
    });

    it('copies the merchant the extraction named, and only then', async () => {
      const result = await service.categorizeTransactions([
        { date: '2024-06-01', description: 'Burger', amount: 9, type: 'expense', currency: 'USD',
          merchant: 'Diner' },
        { date: '2024-06-01', description: 'Mystery', amount: 4, type: 'expense', currency: 'USD' }
      ]);

      // The slot was declared and never assigned; the value reached this
      // method and stopped there, in a string nothing could query.
      expect(result[0].merchant).toBe('Diner');
      expect('merchant' in result[1]).toBeFalse();
    });

    it('carries the optional fields the source answered, and invents none', async () => {
      const result = await service.categorizeTransactions([
        { date: '2024-06-01', description: 'Rent', amount: 1200, type: 'expense', currency: 'USD',
          tags: ['home'], location: { name: 'Berlin' }, period: 'monthly', isRecurring: true },
        { date: '2024-06-01', description: 'Bare', amount: 4, type: 'expense', currency: 'USD' }
      ]);

      expect(result[0].tags).toEqual(['home']);
      expect(result[0].location).toEqual({ name: 'Berlin' });
      expect(result[0].period).toBe('monthly');
      expect(result[0].isRecurring).toBeTrue();
      // Absent must keep meaning "nobody looked" — no empty arrays, no
      // defaulted flags.
      expect('tags' in result[1]).toBeFalse();
      expect('location' in result[1]).toBeFalse();
      expect('period' in result[1]).toBeFalse();
      expect('isRecurring' in result[1]).toBeFalse();
    });

    it('prefers a row note over formatted details', async () => {
      const result = await service.categorizeTransactions([
        { date: '2024-06-01', description: 'Rent', amount: 1200, type: 'expense', currency: 'USD',
          note: 'June, paid early', details: 'a, b' }
      ]);

      // A CSV note is content, not an item list — formatItemNotes would
      // split its commas into newlines.
      expect(result[0].notes).toBe('June, paid early');
    });

    it('marks a row whose currency nobody read, and leaves a read one unmarked', async () => {
      const result = await service.categorizeTransactions([
        { date: '2026-01-01', description: 'X', amount: 1, type: 'expense', currency: '' }
      ]);

      expect(result[0].currency).toBe('USD');
      expect(result[0].currencyFellBack).toBeTrue();
    });

    it('does not mark a row whose currency was read', async () => {
      const result = await service.categorizeTransactions([
        { date: '2026-01-01', description: 'X', amount: 1, type: 'expense', currency: 'EUR' }
      ]);

      expect(result[0].currency).toBe('EUR');
      expect('currencyFellBack' in result[0]).toBeFalse();
    });

    it('rounds each figure to its own row\'s currency', async () => {
      const result = await service.categorizeTransactions([
        { date: '2026-01-01', description: 'Konbini', amount: 179.33, type: 'expense', currency: 'JPY' },
        { date: '2026-01-01', description: 'Coffee', amount: 4.126, type: 'expense', currency: 'USD' }
      ]);

      // A yen row holds no fraction and a dollar row holds two places, so
      // the same door writes two different roundings.
      expect(result[0].amount).toBe(179);
      expect(result[1].amount).toBe(4.13);
    });
  });

  it("files each door's rows only under its own lane's sources", async () => {
    const warn = spyOn(console, 'warn');
    categoryMemory.lookup.and.callFake((description: string) => (description === 'Remembered' ? 'housing' : null));
    cloudLLMProvider.categorizeTransactions.and.callFake(async raws =>
      applyCategorizations(
        raws,
        raws.flatMap((raw, index) =>
          raw.description === 'Numbered'
            ? [{ index, categoryId: 'food', confidence: 0.72 }]
            : raw.description === 'Unnumbered'
              ? [{ index, categoryId: 'food' }]
              : []
        ),
        categories()
      )
    );

    /**
     * One row for each answer a door could hold: a category the reader or the
     * file named, a merchant memory knows, a categorizer's answer with its own
     * number, one with none, and a row nobody answered.
     */
    const descriptions = ['Named', 'Remembered', 'Numbered', 'Unnumbered', 'Unanswered'];
    const read = descriptions.map(description => ({
      date: '2024-06-01', description, amount: 5, type: 'expense' as const, currency: 'USD',
      ...(description === 'Named' ? { category: 'food' } : {}),
    }));
    const photographed = read.map((row, index) => ({ ...row, imageIndex: 0, confidence: 0.9, receiptId: index + 1 }));
    const parsed = descriptions.map(description => ({
      description, amount: 5, date: new Date(2024, 5, 1), type: 'expense', currency: 'USD',
      ...(description === 'Named' ? { category: 'Food', categoryId: 'food' } : {}),
    }));
    const backup = JSON.stringify({
      transactions: [
        { description: 'Named', amount: 5, currency: 'USD', type: 'expense', categoryId: 'food', date: { seconds: 1700000000 } },
        { description: 'Unanswered', amount: 5, currency: 'USD', type: 'expense', date: { seconds: 1700000000 } },
      ],
    });
    const strategy = (source: 'native' | 'cloud'): ProcessedTransaction[] =>
      descriptions.map(description => ({
        date: new Date(2024, 5, 1), description, amount: 5, type: 'expense', currency: 'USD', confidence: 0.9, source,
        ...(description === 'Named' ? { suggestedCategoryId: 'food' } : {}),
      }));
    const strategyResult = (transactions: ProcessedTransaction[]): ProcessingResult => ({
      source: transactions[0].source, confidence: 0.9, processingTimeMs: 1, transactions,
    });

    /**
     * Every door the service files review rows through, each with the sources
     * its lane may file a row under, sorted, `none` for a row filed under no
     * source. The rows above reach every source a lane holds, so a source
     * outside it is one the door's own builder stamped. The offline drain is
     * not here: it is OfflineQueueProcessorService's, and files no review row.
     */
    const doors: { door: string; lane: string[]; rows: () => Promise<CategorizedImportTransaction[]> }[] = [
      {
        door: 'a CSV file',
        lane: ['file', 'memory', 'model', 'none', 'reported'],
        rows: async () => {
          exportService.importFromCSV.and.resolveTo(parsed as never);
          return (await service.importFromCSV(makeFile('data.csv', 'text/csv'))).transactions;
        },
      },
      {
        door: 'a backup',
        lane: ['backup', 'none'],
        rows: async () =>
          (await service.importFromJSON(makeFile('backup.json', 'application/json', backup))).transactions,
      },
      {
        door: 'statement screenshots',
        lane: ['none', 'reader'],
        rows: async () => {
          cloudLLMProvider.extractStatementTransactions.and.resolveTo(read);
          return (await service.importFromStatementImages([makeFile('statement.png', 'image/png')])).transactions;
        },
      },
      {
        door: 'a PDF statement',
        lane: ['none', 'reader'],
        rows: async () => {
          rasterize.and.resolveTo({ pages: ['page1'], totalPages: 1, truncated: false });
          cloudLLMProvider.extractStatementTransactions.and.resolveTo(read);
          return (await service.importFromPDF(makeFile('statement.pdf', 'application/pdf'))).transactions;
        },
      },
      {
        door: 'receipt photos read in the cloud',
        lane: ['memory', 'model', 'none', 'reader', 'reported'],
        rows: async () => {
          cloudLLMProvider.extractTransactionsFromMultipleImages.and.resolveTo(photographed);
          return (await service.importFromMultipleImages([makeFile('receipts.png', 'image/png')])).transactions;
        },
      },
      {
        door: 'a receipt photo read on the device',
        lane: ['device', 'none'],
        rows: async () => {
          strategyService.processReceipt.and.resolveTo(strategyResult(strategy('native')));
          return (await service.importFromImage(makeFile('receipt.png', 'image/png'))).transactions;
        },
      },
      {
        door: 'a receipt photo the strategy read in the cloud',
        lane: ['none', 'reader'],
        rows: async () => {
          strategyService.processReceipt.and.resolveTo(strategyResult(strategy('cloud')));
          return (await service.importFromImage(makeFile('receipt.png', 'image/png'))).transactions;
        },
      },
      {
        door: 'the single-image fallback',
        lane: ['none', 'reader'],
        rows: async () => {
          strategyService.processReceipt.and.rejectWith(new Error('503 service unavailable'));
          cloudLLMProvider.extractTransactionsFromImage.and.resolveTo(read);
          return (await service.importFromImage(makeFile('receipt.png', 'image/png'))).transactions;
        },
      },
      {
        door: "the camera's conversion of either lane",
        lane: ['device', 'none', 'reader'],
        rows: async () =>
          service.convertStrategyResultToCategories(strategyResult([...strategy('native'), ...strategy('cloud')])),
      },
    ];

    for (const { door, lane, rows } of doors) {
      const sources = (await rows()).map(row => ('categorySource' in row ? String(row.categorySource) : 'none'));
      expect(sources.filter(source => !lane.includes(source)))
        .withContext(`${door}: rows filed outside its lane`)
        .toEqual([]);
      expect([...new Set(sources)].sort())
        .withContext(`${door}: the stubs reach every source its lane holds`)
        .toEqual(lane);
    }
    expect(warn)
      .withContext('the fallback says why it fell back, and no door warns of anything else')
      .toHaveBeenCalledOnceWith('[AIImport] Strategy processing failed:', 'server', jasmine.any(Error));
  });

  describe('confirmImport', () => {
    const completedHistory: ImportHistory = {
      id: 'hist-1',
      userId: 'user123',
      importedAt: Timestamp.now(),
      source: 'image',
      fileType: 'receipt_image',
      fileName: 'r.png',
      fileSize: 10,
      transactionCount: 1,
      successCount: 1,
      skippedCount: 0,
      errorCount: 0,
      totalIncome: 0,
      totalExpenses: 5,
      status: 'completed',
      duplicatesSkipped: 0
    };

    const selected = (overrides: Partial<CategorizedImportTransaction> = {}): CategorizedImportTransaction => ({
      id: 'imp-1',
      description: 'Coffee',
      amount: 5,
      currency: 'USD',
      date: new Date(2024, 5, 1),
      type: 'expense',
      suggestedCategoryId: 'food',
      categoryConfidence: 0.8,
      isDuplicate: false,
      selected: true,
      ...overrides
    });

    beforeEach(() => {
      importHistoryService.createPendingImport.and.returnValue(Promise.resolve('hist-1'));
      importHistoryService.completeImport.and.returnValue(Promise.resolve());
      importHistoryService.failImport.and.returnValue(Promise.resolve());
      importHistoryService.getImportById.and.returnValue(of(completedHistory));
      transactionService.addTransaction.and.returnValue(Promise.resolve('txn-id'));
    });

    it('hands the attempt provenance to the pending record', async () => {
      await service.confirmImport([selected()], 'r.png', 10, 'image', 'receipt_image', undefined, {
        door: 'camera', engine: 'cloud', provider: 'gemini', durationMs: 3100,
      });
      expect(importHistoryService.createPendingImport).toHaveBeenCalledWith(
        'r.png', 10, 'image', 'receipt_image',
        { door: 'camera', engine: 'cloud', provider: 'gemini', durationMs: 3100 }
      );
    });

    it('refuses as not started, naming the sign-in, when nobody is signed in', async () => {
      (authService.userId as jasmine.Spy).and.returnValue(null);

      const rejection = await service
        .confirmImport([selected()], 'r.png', 10, 'image', 'receipt_image')
        .then(() => undefined, (error: Error) => error);

      expect(rejection?.message).toBe(IMPORT_NOT_STARTED);
      expect((rejection?.cause as Error | undefined)?.message).toBe('User not authenticated');
      expect(importHistoryService.createPendingImport).not.toHaveBeenCalled();
    });

    it('refuses as not started, carrying the refusal, when the history record cannot open', async () => {
      const denied = Object.assign(new Error('Missing or insufficient permissions.'), {
        code: 'permission-denied',
      });
      importHistoryService.createPendingImport.and.returnValue(Promise.reject(denied));

      const rejection = await service
        .confirmImport([selected()], 'r.png', 10, 'image', 'receipt_image')
        .then(() => undefined, (error: Error) => error);

      // The rejection is the positive proof: the two "not called" lines below
      // would also hold if the call had failed some other way.
      expect(rejection?.message).toBe(IMPORT_NOT_STARTED);
      expect(rejection?.cause).toBe(denied);
      // No record opened, so there is none to stamp failed and no row written.
      expect(importHistoryService.failImport).not.toHaveBeenCalled();
      expect(transactionService.addTransaction).not.toHaveBeenCalled();
    });

    it('should save selected transactions and return the history record', async () => {
      const history = await service.confirmImport([selected()], 'r.png', 10, 'image', 'receipt_image');

      expect(transactionService.addTransaction).toHaveBeenCalledTimes(1);
      expect(importHistoryService.completeImport).toHaveBeenCalled();
      expect(history).toEqual(completedHistory);
      expect(service.isProcessing()).toBeFalse();
    });

    it('writes the currency the reviewer chose and never the review mark', async () => {
      await service.confirmImport([selected({ currency: 'JPY', currencyFellBack: true })], 'r.jpg', 1, 'image', 'receipt_image');

      const dto = transactionService.addTransaction.calls.mostRecent().args[0];
      expect(dto.currency).toBe('JPY');
      expect('currencyFellBack' in dto).toBeFalse();
    });

    it('reports each row as it is written and clears the row when the write ends', async () => {
      const rowSpy = spyOn(service.processingRow, 'set').and.callThrough();
      const progressSpy = spyOn(service.processingProgress, 'set').and.callThrough();

      await service.confirmImport(
        [selected({ id: 'a' }), selected({ id: 'b' })],
        'r.png', 10, 'image', 'receipt_image'
      );

      expect(rowSpy.calls.allArgs()).toEqual([
        [{ done: 1, total: 2 }],
        [{ done: 2, total: 2 }],
        [null]
      ]);
      expect(progressSpy.calls.allArgs()).toEqual([[0], [50], [100]]);
    });

    it('leaves the extraction\'s flag alone while it writes, and starts the next write\'s bar at zero', async () => {
      let release!: (id: string) => void;
      transactionService.addTransaction.and.returnValue(new Promise<string>(resolve => (release = resolve)));

      const pending = service.confirmImport([selected()], 'r.png', 10, 'image', 'receipt_image');
      expect(service.isProcessing()).toBeFalse();

      release('txn-id');
      await pending;

      // Standing regression guard: the row outlives no write.
      expect(service.processingRow()).toBeNull();

      // Nothing resets the bar at the end of a write, so it sits at 100
      // here. A second write must not inherit that — only its own head
      // reset stands between it and a stale full bar.
      transactionService.addTransaction.and.returnValue(new Promise<string>(resolve => (release = resolve)));
      const second = service.confirmImport([selected()], 'r.png', 10, 'image', 'receipt_image');
      expect(service.processingProgress()).toBe(0);

      release('txn-id');
      await second;
    });

    describe('history read-back', () => {
      it('skips a null first emission and resolves on the record', async () => {
        // subscribeToDocument emits null while the write is still landing;
        // the read-back must wait for the document, not resolve on nothing.
        importHistoryService.getImportById.and.returnValue(of(null, completedHistory));

        const history = await service.confirmImport([selected()], 'r.png', 10, 'image', 'receipt_image');

        expect(history).toEqual(completedHistory);
      });

      it('rejects with the read-back constant when the stream errors, without failing the import', async () => {
        spyOn(console, 'error');
        importHistoryService.getImportById.and.returnValue(throwError(() => new Error('permission-denied')));

        await expectAsync(
          service.confirmImport([selected()], 'r.png', 10, 'image', 'receipt_image')
        ).toBeRejectedWithError(IMPORT_READBACK_FAILED);

        // Every row was written and completeImport ran; a failing read must
        // not stamp the completed import as failed.
        expect(importHistoryService.completeImport).toHaveBeenCalled();
        expect(importHistoryService.failImport).not.toHaveBeenCalled();
        expect(service.isProcessing()).toBeFalse();
      });

      it('times out a read-back that never emits instead of hanging the wizard', fakeAsync(() => {
        spyOn(console, 'error');
        importHistoryService.getImportById.and.returnValue(NEVER);

        let rejection: Error | undefined;
        service.confirmImport([selected()], 'r.png', 10, 'image', 'receipt_image')
          .catch((e: Error) => { rejection = e; });

        tick();
        expect(rejection).toBeUndefined();

        tick(IMPORT_READBACK_TIMEOUT_MS + 1);
        expect(rejection?.message).toBe(IMPORT_READBACK_FAILED);
        expect(importHistoryService.failImport).not.toHaveBeenCalled();
      }));
    });

    it('should accumulate income and expense totals', async () => {
      await service.confirmImport(
        [selected({ id: 'a', type: 'income', amount: 100 }), selected({ id: 'b', type: 'expense', amount: 40 })],
        'r.png', 10, 'image', 'receipt_image'
      );

      const stats = importHistoryService.completeImport.calls.mostRecent().args[1];
      expect(stats.totalIncome).toBe(100);
      expect(stats.totalExpenses).toBe(40);
    });

    it('records the batch per currency, beside the raw pair, over the rows the write took', async () => {
      transactionService.addTransaction.and.returnValues(
        Promise.resolve('txn-1'),
        Promise.reject(new Error('save failed')),
        Promise.resolve('txn-3')
      );

      await service.confirmImport(
        [
          selected({ id: 'a', currency: 'JPY', amount: 179 }),
          selected({ id: 'b', currency: 'JPY', amount: 500, type: 'income' }),
          selected({ id: 'c', currency: 'USD', amount: 4.13 })
        ],
        'r.png', 10, 'image', 'receipt_image'
      );

      const stats = importHistoryService.completeImport.calls.mostRecent().args[1] as Record<string, unknown>;
      // The refused row is in neither figure: both are accumulated past the
      // write, so a row that never landed is nowhere in the record.
      expect(stats['totalsByCurrency']).toEqual([
        { currency: 'JPY', income: 0, expenses: 179 },
        { currency: 'USD', income: 0, expenses: 4.13 }
      ]);
      // The scalar pair is untouched — a raw sum across both currencies, kept
      // for the one-currency records that read it.
      expect(stats['totalIncome']).toBe(0);
      expect(stats['totalExpenses']).toBe(183.13);
    });

    describe('budget recalculation', () => {
      it('recalculates each distinct expense category once, after the loop', async () => {
        const order: string[] = [];
        transactionService.addTransaction.and.callFake(async () => {
          order.push('save');
          return 'txn-id';
        });
        budgetService.recalculateBudgetsForCategory.and.callFake(async (categoryId: string) => {
          order.push(`recalc:${categoryId}`);
        });

        await service.confirmImport(
          [
            selected({ id: 'a', suggestedCategoryId: 'food' }),
            selected({ id: 'b', suggestedCategoryId: 'food' }),
            selected({ id: 'c', suggestedCategoryId: 'transport' }),
            selected({ id: 'd', type: 'income', suggestedCategoryId: 'salary' })
          ],
          'r.png', 10, 'image', 'receipt_image'
        );

        // Every row defers the recalculation to the deduped pass below.
        for (const args of transactionService.addTransaction.calls.allArgs()) {
          expect(args[1]).toEqual({ skipBudgetRecalc: true });
        }
        // One recalculation per distinct expense category, after every save.
        expect(order).toEqual(['save', 'save', 'save', 'save', 'recalc:food', 'recalc:transport']);
      });

      it('does not recalculate a category whose only row failed to save', async () => {
        transactionService.addTransaction.and.returnValues(
          Promise.reject(new Error('save failed')),
          Promise.resolve('txn-2')
        );

        await service.confirmImport(
          [
            selected({ id: 'a', suggestedCategoryId: 'doomed' }),
            selected({ id: 'b', suggestedCategoryId: 'food' })
          ],
          'r.png', 10, 'image', 'receipt_image'
        );

        expect(budgetService.recalculateBudgetsForCategory.calls.allArgs()).toEqual([['food']]);
      });

      it('recalculates nothing for an income-only import', async () => {
        await service.confirmImport(
          [selected({ id: 'a', type: 'income' })],
          'r.png', 10, 'image', 'receipt_image'
        );

        expect(budgetService.recalculateBudgetsForCategory).not.toHaveBeenCalled();
      });

      it('completes the import even when a recalculation fails', async () => {
        // The rows are saved; a lagging spent counter is recovered by the
        // next recalculation, so it must not stamp the import as failed.
        spyOn(console, 'warn');
        budgetService.recalculateBudgetsForCategory.and.rejectWith(new Error('offline'));

        const history = await service.confirmImport(
          [selected()], 'r.png', 10, 'image', 'receipt_image'
        );

        expect(history).toEqual(completedHistory);
        expect(importHistoryService.failImport).not.toHaveBeenCalled();
      });
    });

    it('should skip unselected transactions and count skipped duplicates', async () => {
      await service.confirmImport(
        [selected({ id: 'a' }), selected({ id: 'b', selected: false, isDuplicate: true })],
        'r.png', 10, 'image', 'receipt_image'
      );

      expect(transactionService.addTransaction).toHaveBeenCalledTimes(1);
      const stats = importHistoryService.completeImport.calls.mostRecent().args[1];
      expect(stats.skippedCount).toBe(1);
      expect(stats.duplicatesSkipped).toBe(1);
    });

    it('should record per-transaction errors and continue', async () => {
      transactionService.addTransaction.and.returnValues(
        Promise.reject(new Error('save failed')),
        Promise.resolve('txn-2')
      );

      await service.confirmImport(
        [selected({ id: 'a' }), selected({ id: 'b' })],
        'r.png', 10, 'image', 'receipt_image'
      );

      const stats = importHistoryService.completeImport.calls.mostRecent().args[1];
      expect(stats.errorCount).toBe(1);
      expect(stats.successCount).toBe(1);
      expect(stats.errors?.length).toBe(1);
      expect(stats.errors?.[0]).toEqual(jasmine.objectContaining({ transactionId: 'a' }));
      expect('row' in stats.errors![0])
        .withContext('the wizard re-offers by transactionId and the history reads the row by its reason')
        .toBeFalse();
    });

    it("records the caught error's own code alongside its message", async () => {
      // A FirestoreError keeps a stable code apart from its prose message —
      // the shape a real rules denial or an offline write actually throws,
      // as opposed to a plain Error, which has none.
      const denied = Object.assign(new Error('Missing or insufficient permissions.'), {
        code: 'permission-denied',
      });
      transactionService.addTransaction.and.returnValue(Promise.reject(denied));

      await service.confirmImport([selected({ id: 'a' })], 'r.png', 10, 'image', 'receipt_image');

      const stats = importHistoryService.completeImport.calls.mostRecent().args[1];
      expect(stats.errors?.[0]).toEqual(jasmine.objectContaining({
        transactionId: 'a',
        message: 'Missing or insufficient permissions.',
        code: 'permission-denied',
      }));
    });

    it('omits code entirely when the caught error carried none', async () => {
      // completeImport writes this straight to Firestore, which rejects an
      // undefined field — the key must be absent, not present and empty.
      transactionService.addTransaction.and.returnValue(Promise.reject(new Error('save failed')));

      await service.confirmImport([selected({ id: 'a' })], 'r.png', 10, 'image', 'receipt_image');

      const stats = importHistoryService.completeImport.calls.mostRecent().args[1];
      expect('code' in (stats.errors?.[0] ?? {})).toBeFalse();
    });

    it('should coerce string and invalid dates to valid Date objects', async () => {
      await service.confirmImport(
        [
          selected({ id: 'a', date: '2024-06-01' as unknown as Date }),
          selected({ id: 'b', date: 'not-a-date' as unknown as Date }),
          selected({ id: 'c', date: undefined as unknown as Date })
        ],
        'r.png', 10, 'image', 'receipt_image'
      );

      const calls = transactionService.addTransaction.calls.all();
      for (const call of calls) {
        const dto = call.args[0];
        expect(dto.date instanceof Date).toBeTrue();
        expect(isNaN(dto.date.getTime())).toBeFalse();
      }
    });

    it('should apply fallbacks for missing category, description and currency', async () => {
      (authService.currentUser as jasmine.Spy).and.returnValue(
        createMockUser('user123', { preferences: { ...createMockUser().preferences, baseCurrency: 'GBP' } } as Partial<User>)
      );

      await service.confirmImport(
        [selected({ suggestedCategoryId: '', description: '', currency: '' })],
        'r.png', 10, 'image', 'receipt_image'
      );

      const dto = transactionService.addTransaction.calls.mostRecent().args[0];
      expect(dto.categoryId).toBe('other_expense');
      expect(dto.description).toBe('Imported transaction');
      expect(dto.currency).toBe('GBP');
    });

    it('passes every supported field through to addTransaction', async () => {
      // The spec #313 demands: a row carrying the optional fields is stored
      // with all of them. The old hand-written DTO named six fields, so a
      // field added upstream was dropped here without failing anything.
      await service.confirmImport(
        [selected({
          notes: 'team lunch',
          tags: ['work', 'reimbursable'],
          location: { name: 'Berlin Mitte' },
          period: 'monthly',
          isRecurring: true
        })],
        'r.png', 10, 'image', 'receipt_image'
      );

      const dto = transactionService.addTransaction.calls.mostRecent().args[0];
      expect(dto).toEqual({
        type: 'expense',
        amount: 5,
        currency: 'USD',
        categoryId: 'food',
        description: 'Coffee',
        date: new Date(2024, 5, 1),
        note: 'team lunch',
        tags: ['work', 'reimbursable'],
        location: { name: 'Berlin Mitte' },
        period: 'monthly',
        isRecurring: true
      });
    });

    it('sends a bare row as exactly the six required keys', async () => {
      // No undefined-valued key may ride toward Firestore, and no optional
      // may be invented for a row nobody answered.
      await service.confirmImport([selected()], 'r.png', 10, 'image', 'receipt_image');

      const dto = transactionService.addTransaction.calls.mostRecent().args[0];
      expect(Object.keys(dto).sort()).toEqual(
        ['amount', 'categoryId', 'currency', 'date', 'description', 'type'].sort()
      );
    });

    const withMeta = (overrides: Partial<CategorizedImportTransaction>, meta: Partial<CategorizedImportTransaction['imageMetadata'] & object>) =>
      selected({
        ...overrides,
        imageMetadata: {
          imageIndex: 0,
          imageId: 'image_0',
          confidenceScore: 0.9,
          ...meta
        }
      });

    it('attaches each receipt its own photos, in photo order', async () => {
      const fileA = new File(['a'], 'a.png', { type: 'image/png' });
      const fileB = new File(['b'], 'b.png', { type: 'image/png' });
      const fileC = new File(['c'], 'c.png', { type: 'image/png' });

      await service.confirmImport(
        [
          withMeta({ id: 'a' }, { imageIndex: 0, receiptId: 1, mergedFromImages: [1, 0] }),
          withMeta({ id: 'b' }, { imageIndex: 2, receiptId: 2 })
        ],
        'r.png', 10, 'image', 'receipt_image',
        [fileA, fileB, fileC]
      );

      const dtos = transactionService.addTransaction.calls.all().map(c => c.args[0]);
      // The merged receipt keeps every photo it was read from, in photo
      // order; the second receipt gets its own and nobody else's.
      expect(dtos[0].receiptFiles).toEqual([fileA, fileB]);
      expect(dtos[1].receiptFiles).toEqual([fileC]);
    });

    it('attaches a receipt group on its first row only', async () => {
      const fileA = new File(['a'], 'a.png', { type: 'image/png' });

      await service.confirmImport(
        [
          withMeta({ id: 'a' }, { imageIndex: 0, receiptId: 1 }),
          withMeta({ id: 'b' }, { imageIndex: 0, receiptId: 1 })
        ],
        'r.png', 10, 'image', 'receipt_image',
        [fileA]
      );

      const dtos = transactionService.addTransaction.calls.all().map(c => c.args[0]);
      expect(dtos[0].receiptFiles).toEqual([fileA]);
      expect('receiptFiles' in dtos[1]).toBeFalse();
    });

    it('records what each merchant kept and what it refused', async () => {
      // A suggestion the user took off is the stronger signal: it is the one
      // decision the next import must not argue with.
      await service.confirmImport(
        [
          selected({ description: 'STARBUCKS', tags: ['coffee'], suggestedTags: ['coffee', 'work'] }),
          selected({ id: 'imp-2', description: 'CINEMA', tags: ['fun'] }),
          selected({ id: 'imp-3', description: 'REFUSED', suggestedTags: ['travel'] }),
        ],
        'r.png', 10, 'image', 'receipt_image'
      );

      expect(tagMemory.rememberAll).toHaveBeenCalledWith([
        { description: 'STARBUCKS', kept: ['coffee'], removed: ['work'] },
        { description: 'CINEMA', kept: ['fun'], removed: [] },
        { description: 'REFUSED', kept: [], removed: ['travel'] },
      ]);
    });

    it('records nothing for rows that never had a tag or an offer', async () => {
      await service.confirmImport([selected()], 'r.png', 10, 'image', 'receipt_image');

      expect(tagMemory.rememberAll).toHaveBeenCalledWith([]);
    });

    it('attaches nothing to rows without image metadata even when files ride along', async () => {
      // A CSV, PDF or JSON row has no idea which photo it came from, because
      // it came from none.
      await service.confirmImport(
        [selected()],
        'r.png', 10, 'image', 'receipt_image',
        [new File(['a'], 'a.png', { type: 'image/png' })]
      );

      const dto = transactionService.addTransaction.calls.mostRecent().args[0];
      expect('receiptFiles' in dto).toBeFalse();
    });

    it('saves the row without its photo when the image quota refuses, and reports that distinctly', async () => {
      const fileA = new File(['a'], 'a.png', { type: 'image/png' });
      transactionService.addTransaction.and.callFake(dto =>
        dto.receiptFiles?.length
          ? Promise.reject(new Error(RECEIPT_IMAGE_LIMIT_ERROR))
          : Promise.resolve('txn-id')
      );

      await service.confirmImport(
        [withMeta({}, { imageIndex: 0, receiptId: 1 })],
        'r.png', 10, 'image', 'receipt_image',
        [fileA]
      );

      // Retried without the photo: the transaction is still worth saving,
      // and the quota refusal happens before any upload or write.
      const dtos = transactionService.addTransaction.calls.all().map(c => c.args[0]);
      expect(dtos.length).toBe(2);
      expect(dtos[0].receiptFiles).toEqual([fileA]);
      expect('receiptFiles' in dtos[1]).toBeFalse();

      // A skipped photo is not a failed row. Routing it through the error
      // list would re-offer a saved row for a second import.
      const stats = importHistoryService.completeImport.calls.mostRecent().args[1] as Record<string, unknown>;
      expect(stats['successCount']).toBe(1);
      expect(stats['errorCount']).toBe(0);
      expect(stats['receiptsSkipped']).toBe(1);
      expect('errors' in stats).toBeFalse();
    });

    it('saves the row without its photo when the upload fails, counted apart from a quota skip', async () => {
      // This used to fail the whole row, to avoid dropping photos silently on
      // a flaky network. It is not silent — the count is reported and
      // recorded — and losing a receipt's amount, date and category to protect
      // its photograph is the wrong way round (#334).
      const fileA = new File(['a'], 'a.png', { type: 'image/png' });
      transactionService.addTransaction.and.callFake(dto =>
        dto.receiptFiles?.length
          ? Promise.reject(new Error(RECEIPT_ATTACH_FAILED))
          : Promise.resolve('txn-id')
      );

      await service.confirmImport(
        [withMeta({ amount: 10503, description: 'COSTCO WHOLESALE' }, { imageIndex: 0, receiptId: 1 })],
        'r.png', 10, 'image', 'receipt_image',
        [fileA]
      );

      const dtos = transactionService.addTransaction.calls.all().map(c => c.args[0]);
      expect(dtos.length).toBe(2);
      expect(dtos[0].receiptFiles).toEqual([fileA]);
      expect('receiptFiles' in dtos[1]).toBeFalse();
      // The money survives the photo: what the user came for is intact on the
      // row that actually landed.
      expect(dtos[1].amount).toBe(10503);
      expect(dtos[1].description).toBe('COSTCO WHOLESALE');

      const stats = importHistoryService.completeImport.calls.mostRecent().args[1] as Record<string, unknown>;
      expect(stats['successCount']).toBe(1);
      expect(stats['errorCount']).toBe(0);
      expect(stats['receiptsFailed']).toBe(1);
      // Two figures, because the two need different things from the user.
      expect('receiptsSkipped' in stats).toBeFalse();
    });

    it('records a quota skip as a skip, never as a failed photo', async () => {
      transactionService.addTransaction.and.callFake(dto =>
        dto.receiptFiles?.length
          ? Promise.reject(new Error(RECEIPT_IMAGE_LIMIT_ERROR))
          : Promise.resolve('txn-id')
      );

      await service.confirmImport(
        [withMeta({}, { imageIndex: 0, receiptId: 1 })],
        'r.png', 10, 'image', 'receipt_image',
        [new File(['a'], 'a.png', { type: 'image/png' })]
      );

      const stats = importHistoryService.completeImport.calls.mostRecent().args[1] as Record<string, unknown>;
      expect(stats['receiptsSkipped']).toBe(1);
      expect('receiptsFailed' in stats).toBeFalse();
    });

    it('still fails a row whose write fails for a reason that is not the photo', async () => {
      // The bare retry is for image failures only. A rules refusal on the row
      // itself must stay a failed row, or the user is told a row saved when
      // nothing did.
      transactionService.addTransaction.and.returnValue(
        Promise.reject(new Error('PERMISSION_DENIED'))
      );

      await service.confirmImport(
        [withMeta({}, { imageIndex: 0, receiptId: 1 })],
        'r.png', 10, 'image', 'receipt_image',
        [new File(['a'], 'a.png', { type: 'image/png' })]
      );

      const stats = importHistoryService.completeImport.calls.mostRecent().args[1] as Record<string, unknown>;
      expect(stats['errorCount']).toBe(1);
      expect(stats['successCount']).toBe(0);
      expect('receiptsFailed' in stats).toBeFalse();
    });

    describe('the reader\'s type flags', () => {
      // A standing flag is a low type grade; a flip files the flagged side as
      // `typeFlaggedAs` and drops the grade, so a flipped row is flagged and
      // stands on the other side.
      const standing = (overrides: Partial<CategorizedImportTransaction> = {}) =>
        selected({ type: 'income', fieldConfidence: { type: 0.4 }, ...overrides });
      const flipped = (overrides: Partial<CategorizedImportTransaction> = {}) =>
        selected({ type: 'expense', typeFlaggedAs: 'income', ...overrides });

      const completion = () =>
        importHistoryService.completeImport.calls.mostRecent().args[1] as Record<string, unknown>;

      it('counts the rows whose type a reader flagged, and those confirmed on the other side', async () => {
        await service.confirmImport(
          [standing({ id: 'a' }), flipped({ id: 'b' }), selected({ id: 'c' })],
          'r.png', 10, 'image', 'receipt_image'
        );

        expect(completion()['typesFlagged']).toBe(2);
        expect(completion()['typesFlipped']).toBe(1);
      });

      it('counts a flagged row only once the write took it', async () => {
        // The middle row fails its write: of the three flagged rows only the
        // first and the last landed, and one of those two was flipped.
        transactionService.addTransaction.and.returnValues(
          Promise.resolve('id-1'),
          Promise.reject(new Error('save failed')),
          Promise.resolve('id-3')
        );

        await service.confirmImport(
          [standing({ id: 'a' }), flipped({ id: 'b' }), flipped({ id: 'c' })],
          'r.png', 10, 'image', 'receipt_image'
        );

        expect(completion()['successCount']).toBe(2);
        expect(completion()['typesFlagged']).toBe(2);
        expect(completion()['typesFlipped']).toBe(1);
      });

      // Pin: an unflagged record carries neither figure, since an absent count
      // and a zero mean the same thing.
      it('leaves both type counts off a record nobody flagged', async () => {
        await service.confirmImport(
          [selected({ id: 'a' }), selected({ id: 'b', type: 'income' })],
          'r.png', 10, 'image', 'receipt_image'
        );

        expect('typesFlagged' in completion()).toBeFalse();
        expect('typesFlipped' in completion()).toBeFalse();
      });

      // Pin: a flag that kept its side is a flag and not a flip, so the flip
      // count has a guard of its own.
      it('leaves the flip count off when every flagged row kept its side', async () => {
        await service.confirmImport(
          [standing({ id: 'a' }), selected({ id: 'b', type: 'expense', typeFlaggedAs: 'expense' })],
          'r.png', 10, 'image', 'receipt_image'
        );

        expect('typesFlipped' in completion()).toBeFalse();
      });

      // Pin: the counts read the rows the write took, not the rows the review
      // step held.
      it('does not count a flagged row the reviewer left out', async () => {
        await service.confirmImport(
          [flipped({ id: 'a', selected: false }), selected({ id: 'b' })],
          'r.png', 10, 'image', 'receipt_image'
        );

        expect('typesFlagged' in completion()).toBeFalse();
        expect('typesFlipped' in completion()).toBeFalse();
      });

      // Pin: the verdict is a review-step mark, and the DTO builder names the
      // fields it writes, so it never reaches the document.
      it('never writes the reader\'s verdict onto the transaction', async () => {
        await service.confirmImport([flipped()], 'r.png', 10, 'image', 'receipt_image');

        const dto = transactionService.addTransaction.calls.mostRecent().args[0];
        expect(dto.type).toBe('expense');
        expect('typeFlaggedAs' in dto).toBeFalse();
      });
    });

    describe('transactionIds', () => {
      it('records the created transaction ids on the completed record, in row order', async () => {
        transactionService.addTransaction.and.returnValues(
          Promise.resolve('id-1'),
          Promise.resolve('id-2')
        );

        await service.confirmImport(
          [selected({ id: 'a' }), selected({ id: 'b' })],
          'r.png', 10, 'image', 'receipt_image'
        );

        const stats = importHistoryService.completeImport.calls.mostRecent().args[1] as Record<string, unknown>;
        expect(stats['transactionIds']).toEqual(['id-1', 'id-2']);
      });

      it('a failed row contributes no id and no placeholder', async () => {
        transactionService.addTransaction.and.returnValues(
          Promise.resolve('id-1'),
          Promise.reject(new Error('save failed')),
          Promise.resolve('id-3')
        );

        await service.confirmImport(
          [selected({ id: 'a' }), selected({ id: 'b' }), selected({ id: 'c' })],
          'r.png', 10, 'image', 'receipt_image'
        );

        const stats = importHistoryService.completeImport.calls.mostRecent().args[1] as Record<string, unknown>;
        expect(stats['transactionIds']).toEqual(['id-1', 'id-3']);
        expect(stats['successCount']).toBe(2);
      });

      it("the photo-less retry's id is the one recorded", async () => {
        const fileA = new File(['a'], 'a.png', { type: 'image/png' });
        transactionService.addTransaction.and.callFake(dto =>
          dto.receiptFiles?.length
            ? Promise.reject(new Error(RECEIPT_IMAGE_LIMIT_ERROR))
            : Promise.resolve('retry-id')
        );

        await service.confirmImport(
          [withMeta({}, { imageIndex: 0, receiptId: 1 })],
          'r.png', 10, 'image', 'receipt_image',
          [fileA]
        );

        // Two calls happen (primary rejected, retry saved), but only the
        // retry's id is worth recording — the two writes are mutually
        // exclusive over the same row.
        const stats = importHistoryService.completeImport.calls.mostRecent().args[1] as Record<string, unknown>;
        expect(stats['transactionIds']).toEqual(['retry-id']);
      });

      it('writes no transactionIds key when every row failed', async () => {
        transactionService.addTransaction.and.returnValue(Promise.reject(new Error('save failed')));

        await service.confirmImport(
          [selected({ id: 'a' }), selected({ id: 'b' })],
          'r.png', 10, 'image', 'receipt_image'
        );

        const stats = importHistoryService.completeImport.calls.mostRecent().args[1] as Record<string, unknown>;
        expect('transactionIds' in stats).toBeFalse();
      });
    });

    it('should fail the import and rethrow when completion throws', async () => {
      // PIN: a plain Error carries no code, so the entry is the message alone
      // and the key is absent (failImport writes it straight to Firestore,
      // which rejects an undefined field). This passes before the code read.
      importHistoryService.completeImport.and.returnValue(Promise.reject(new Error('complete boom')));

      await expectAsync(
        service.confirmImport([selected()], 'r.png', 10, 'image', 'receipt_image')
      ).toBeRejectedWithError(/complete boom/);
      expect(importHistoryService.failImport).toHaveBeenCalledOnceWith('hist-1', [{ message: 'complete boom' }]);
      const entry = importHistoryService.failImport.calls.mostRecent().args[1]?.[0] ?? {};
      expect('code' in entry).toBeFalse();
      expect(service.isProcessing()).toBeFalse();
    });

    it("keeps the code a refused completion carried on the failed import's entry", async () => {
      // A rules refusal keeps a stable code apart from its prose message, and
      // the history page reads the code to speak in the reader's language.
      const denied = Object.assign(new Error('Missing or insufficient permissions.'), {
        code: 'permission-denied',
      });
      importHistoryService.completeImport.and.returnValue(Promise.reject(denied));

      await expectAsync(
        service.confirmImport([selected()], 'r.png', 10, 'image', 'receipt_image')
      ).toBeRejectedWith(denied);
      expect(importHistoryService.failImport).toHaveBeenCalledOnceWith('hist-1', [
        { message: 'Missing or insufficient permissions.', code: 'permission-denied' },
      ]);
    });
  });

  describe('parseAIError', () => {
    const cases: { input: string; type: string; retryable: boolean }[] = [
      { input: '429 too many requests', type: 'rate_limit', retryable: true },
      { input: 'RESOURCE_EXHAUSTED', type: 'rate_limit', retryable: true },
      { input: '401 unauthorized', type: 'auth', retryable: false },
      { input: 'API_KEY_INVALID', type: 'auth', retryable: false },
      { input: 'network failure: failed to fetch', type: 'network', retryable: true },
      { input: '402 payment required billing', type: 'quota', retryable: false },
      { input: '503 service unavailable', type: 'server', retryable: true },
      { input: 'request timed out', type: 'timeout', retryable: true },
      { input: 'Request was aborted.', type: 'timeout', retryable: true }
    ];

    cases.forEach(({ input, type, retryable }) => {
      it(`should classify "${input}" as ${type}`, () => {
        const parsed = service.parseAIError(new Error(input));
        expect(parsed.type).toBe(type as never);
        expect(parsed.retryable).toBe(retryable);
        expect(parsed.message.length).toBeGreaterThan(0);
      });
    });

    it('should read a cancelled request as the timeout that caused it', () => {
      // Our own timeout is what fires the abort, but the SDKs report it in
      // whatever words they like — 'AI processing failed: …' would tell the
      // user nothing about the minute they had just spent waiting.
      const cancelled = new Error('The operation was cancelled');
      cancelled.name = 'AbortError';

      const parsed = service.parseAIError(cancelled);

      expect(parsed.type).toBe('timeout');
      expect(parsed.message).toContain('timed out');
    });

    it('hands our own throws to the screen as a key, not as English', () => {
      // These used to be matched by substring against English prose, so they
      // could never be translated and rewording one silently reclassified it.
      const parsed = service.parseAIError(new Error(AI_NO_PROVIDER));
      expect(parsed.type).toBe('auth');
      expect(parsed.retryable).toBeFalse();
      expect(parsed.messageKey).toBe('import.errorNoProvider');
    });

    it('classifies a queued-offline throw as a network condition', () => {
      const parsed = service.parseAIError(new Error(AI_QUEUED_OFFLINE));
      expect(parsed.type).toBe('network');
      expect(parsed.messageKey).toBe('import.errorQueuedOffline');
    });

    it('leaves a provider its own wording, which cannot be translated', () => {
      const parsed = service.parseAIError(new Error('something weird happened'));
      expect(parsed.messageKey).toBeUndefined();
      expect(parsed.message).toContain('something weird happened');
    });

    it('should classify unknown errors as retryable unknown', () => {
      const parsed = service.parseAIError(new Error('something weird happened'));
      expect(parsed.type).toBe('unknown');
      expect(parsed.retryable).toBeTrue();
      expect(parsed.message).toContain('something weird happened');
    });

    it('should handle non-Error inputs', () => {
      const parsed = service.parseAIError('plain string 429');
      expect(parsed.type).toBe('rate_limit');
    });
  });
});
