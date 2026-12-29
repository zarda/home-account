import { TestBed } from '@angular/core/testing';
import { Signal, WritableSignal, signal } from '@angular/core';
import { OfflineQueueProcessorService } from './offline-queue-processor.service';
import { MAX_RETRY_COUNT, OfflineQueueService, QueuedImage, queueRowTxId } from './offline-queue.service';
import { AuthService } from './auth.service';
import { AIStrategyService } from './ai-strategy.service';
import { INVALID_AMOUNT_ERROR, RECEIPT_ATTACH_FAILED, SaveLandedError, TransactionService } from './transaction.service';
import { NOTICE_MS_PER_EXTRA_SENTENCE, NOTIFICATION_DURATION_MS, NotificationService } from './notification.service';
import { TranslationService } from './translation.service';
import { ProcessedTransaction, ProcessingResult } from './ai-types';
import { ReceiptAttempt, ReceiptAttemptService } from './receipt-attempt.service';
import { CategoryService } from './category.service';
import { CloudLLMProviderService } from './cloud-llm-provider.service';
import { ProviderKeyService } from './provider-key.service';
import { PwaService } from './pwa.service';
import { VisionOcrService } from './vision-ocr.service';
import { AppleIntelligenceService } from './apple-intelligence.service';
import { NativeReceiptService } from './native-receipt.service';
import { catalogTranslator } from './testing/catalog-translator';
import { createCategory } from './testing/test-data';
import { opaqueRowId } from '../utils/opaque-id.utils';
import { defaultCategories } from '../utils/category-merge.utils';
import { Category, VERIFY_FIELD_THRESHOLD } from '../../models';

/**
 * The two members of the category service the drain reads: the cache, and the
 * cache or, until the account's catalogue has loaded, the shipped one. It is
 * the real method over the double's live list, so a case that empties or
 * refills `categories` moves both.
 */
function categoryServiceDouble(categories: Signal<Category[]>) {
  return {
    categories,
    categoriesOrDefaults: () => (categories().length ? categories() : defaultCategories()),
  };
}

function attemptStub() {
  const handle = jasmine.createSpyObj<ReceiptAttempt>('ReceiptAttempt', ['succeeded', 'failed', 'queued']);
  const service = jasmine.createSpyObj<ReceiptAttemptService>('ReceiptAttemptService', ['begin']);
  service.begin.and.returnValue(handle);
  return { service, handle };
}

async function waitFor(pred: () => boolean, timeout = 2000): Promise<void> {
  const start = Date.now();
  while (!pred()) {
    if (Date.now() - start > timeout) throw new Error('timed out waiting for condition');
    await new Promise((r) => setTimeout(r, 5));
  }
}

/**
 * Like `waitFor`, but safe to use while `jasmine.clock()` is installed.
 *
 * The real `waitFor` polls through a real `setTimeout`, which a mocked clock
 * freezes — nothing ever fires it again, so the poll (and the clock install
 * it never gets to uninstall) hangs forever. This drains the microtask queue
 * instead, which the fake clock leaves alone.
 *
 * It runs no task, so a drain that hashes a seeded entry's row ids, which
 * `crypto.subtle` answers on a task, never ends under it: a frozen-clock case
 * drains an entry with no seed.
 */
async function waitForFrozenClock(pred: () => boolean, hops = 200): Promise<void> {
  for (let i = 0; i < hops; i++) {
    if (pred()) return;
    await Promise.resolve();
  }
  throw new Error('timed out waiting for condition');
}

function extracted(overrides: Partial<ProcessedTransaction> = {}): ProcessedTransaction {
  return {
    date: new Date('2026-06-15T00:00:00Z'),
    description: 'Konbini',
    amount: 880,
    type: 'expense',
    currency: 'JPY',
    confidence: 0.9,
    source: 'cloud',
    ...overrides,
  };
}

function processingResult(transactions: ProcessedTransaction[]): ProcessingResult {
  return {
    transactions,
    source: 'cloud',
    confidence: 1,
    processingTimeMs: 1,
  };
}

function queuedImage(overrides: Partial<QueuedImage> = {}): QueuedImage {
  return {
    id: 'img_1',
    userId: 'user-a',
    fileName: 'r.jpg',
    mimeType: 'image/jpeg',
    size: 3,
    data: new Uint8Array([1, 2, 3]).buffer,
    createdAt: Date.now(),
    status: 'processing',
    retryCount: 0,
    ...overrides,
  };
}

function dispatchImage(id: string): void {
  window.dispatchEvent(new CustomEvent('process-queued-image', { detail: { id } }));
}

describe('OfflineQueueProcessorService', () => {
  let processor: OfflineQueueProcessorService;
  let queue: jasmine.SpyObj<OfflineQueueService>;
  let ai: jasmine.SpyObj<AIStrategyService>;
  let transactions: jasmine.SpyObj<TransactionService>;
  let notifications: jasmine.SpyObj<NotificationService>;
  let translation: jasmine.SpyObj<TranslationService>;
  let userId: WritableSignal<string | null>;
  let attempts: ReturnType<typeof attemptStub>;
  /**
   * The account's catalogue: one entry on each side of the ledger, so a
   * suggestion can be checked against the side of the row it was read for. A
   * case empties it to stand for a catalogue whose listener has not answered.
   */
  let categories: WritableSignal<Category[]>;

  beforeEach(() => {
    queue = jasmine.createSpyObj<OfflineQueueService>('OfflineQueueService', [
      'peekQueuedImage',
      'updateImageStatus',
    ]);
    queue.updateImageStatus.and.resolveTo(true);
    queue.peekQueuedImage.and.callFake(async (id: string) => queuedImage({ id }));

    userId = signal<string | null>('user-a');

    ai = jasmine.createSpyObj<AIStrategyService>('AIStrategyService', ['processReceipt', 'cloudProvidersReady']);
    ai.cloudProvidersReady.and.resolveTo(true);
    transactions = jasmine.createSpyObj<TransactionService>('TransactionService', [
      'addTransaction',
      'hasTransaction',
    ]);
    transactions.addTransaction.and.resolveTo('new-id');
    transactions.hasTransaction.and.resolveTo(false);
    notifications = jasmine.createSpyObj<NotificationService>('NotificationService', [
      'success',
      'error',
      'info',
    ]);
    translation = jasmine.createSpyObj<TranslationService>('TranslationService', ['t']);
    translation.t.and.callFake((key: string) => key);
    attempts = attemptStub();
    categories = signal([
      createCategory({ id: 'food', type: 'expense' }),
      createCategory({ id: 'employment_salary', type: 'income' }),
    ]);

    TestBed.configureTestingModule({
      providers: [
        OfflineQueueProcessorService,
        { provide: OfflineQueueService, useValue: queue },
        { provide: AIStrategyService, useValue: ai },
        { provide: TransactionService, useValue: transactions },
        { provide: NotificationService, useValue: notifications },
        { provide: TranslationService, useValue: translation },
        { provide: AuthService, useValue: { userId, currentUser: signal(null) } },
        { provide: ReceiptAttemptService, useValue: attempts.service },
        { provide: CategoryService, useValue: categoryServiceDouble(categories) },
      ],
    });
    processor = TestBed.inject(OfflineQueueProcessorService);
  });

  afterEach(() => {
    processor.ngOnDestroy();
  });

  describe('process-queued-image', () => {
    it('writes what the AI read to the ledger and marks the image completed', async () => {
      ai.processReceipt.and.resolveTo(
        processingResult([extracted({ notes: 'Onigiri — JPY 180', suggestedCategoryId: 'food' })]),
      );

      dispatchImage('img_1');
      await waitFor(() => queue.updateImageStatus.calls.any());

      expect(ai.processReceipt).toHaveBeenCalledOnceWith(jasmine.any(File));
      expect(transactions.addTransaction).toHaveBeenCalledWith(
        jasmine.objectContaining({
          type: 'expense',
          amount: 880,
          currency: 'JPY',
          categoryId: 'food',
          description: 'Konbini',
          note: 'Onigiri — JPY 180',
        }),
        { id: await queueRowTxId({ id: 'img_1', rowSeed: undefined }, 0) },
      );
      expect(queue.updateImageStatus).toHaveBeenCalledWith('img_1', 'completed');
    });

    it('writes each row at an id derived from the queue row and its position', async () => {
      ai.processReceipt.and.resolveTo(
        processingResult([extracted(), extracted({ description: 'Kiosk', amount: 320 })]),
      );

      dispatchImage('img_1');
      await waitFor(() => queue.updateImageStatus.calls.any());

      expect(transactions.addTransaction).toHaveBeenCalledWith(
        jasmine.objectContaining({ description: 'Konbini' }),
        { id: await queueRowTxId({ id: 'img_1', rowSeed: undefined }, 0) },
      );
      expect(transactions.addTransaction).toHaveBeenCalledWith(
        jasmine.objectContaining({ description: 'Kiosk' }),
        { id: await queueRowTxId({ id: 'img_1', rowSeed: undefined }, 1) },
      );
    });

    it('writes row 1 at the id the helper names, and a replay asks the ledger for that same id', async () => {
      ai.processReceipt.and.resolveTo(
        processingResult([extracted(), extracted({ description: 'Kiosk', amount: 320 })]),
      );
      const id = 'img_1';

      dispatchImage(id);
      await waitFor(() => queue.updateImageStatus.calls.any());

      const rowId = await queueRowTxId({ id, rowSeed: undefined }, 1);
      expect(transactions.addTransaction.calls.argsFor(1)[1]).toEqual({ id: rowId });
      expect(transactions.hasTransaction).toHaveBeenCalledWith(rowId);
    });

    it('skips a row that already landed instead of posting it twice', async () => {
      ai.processReceipt.and.resolveTo(
        processingResult([extracted(), extracted({ description: 'Kiosk', amount: 320 })]),
      );
      const landed = await queueRowTxId({ id: 'img_1', rowSeed: undefined }, 0);
      transactions.hasTransaction.and.callFake((id: string) => Promise.resolve(id === landed));

      dispatchImage('img_1');
      await waitFor(() => queue.updateImageStatus.calls.any());

      expect(transactions.addTransaction).toHaveBeenCalledTimes(1);
      expect(transactions.addTransaction).toHaveBeenCalledWith(
        jasmine.objectContaining({ description: 'Kiosk' }),
        { id: await queueRowTxId({ id: 'img_1', rowSeed: undefined }, 1) },
      );
      expect(queue.updateImageStatus).toHaveBeenCalledWith('img_1', 'completed');
      expect(translation.t).toHaveBeenCalledWith('settings.transactionsImported', { count: 2 });
    });

    it('completes without a second write when every row already landed', async () => {
      ai.processReceipt.and.resolveTo(
        processingResult([extracted(), extracted({ description: 'Kiosk', amount: 320 })]),
      );
      transactions.hasTransaction.and.resolveTo(true);

      dispatchImage('img_1');
      await waitFor(() => queue.updateImageStatus.calls.any());

      expect(transactions.addTransaction).not.toHaveBeenCalled();
      expect(queue.updateImageStatus).toHaveBeenCalledWith('img_1', 'completed');
      expect(translation.t).toHaveBeenCalledWith('settings.transactionsImported', { count: 2 });
    });

    it('tells the user how many transactions the queued receipt produced', async () => {
      ai.processReceipt.and.resolveTo(
        processingResult([extracted(), extracted({ description: 'Kiosk', amount: 320 })]),
      );

      dispatchImage('img_1');
      await waitFor(() => notifications.success.calls.any());

      expect(transactions.addTransaction).toHaveBeenCalledTimes(2);
      expect(translation.t).toHaveBeenCalledWith('settings.transactionsImported', { count: 2 });
      expect(notifications.success).toHaveBeenCalledWith('settings.transactionsImported');
    });

    it('falls back to the catch-all category when the model suggested none', async () => {
      ai.processReceipt.and.resolveTo(processingResult([extracted({ suggestedCategoryId: undefined })]));

      dispatchImage('img_1');
      await waitFor(() => queue.updateImageStatus.calls.any());

      expect(transactions.addTransaction.calls.mostRecent().args[0].categoryId).toBe('other_expense');
    });

    it('files a row named for the other side of the ledger under its own side\'s catch-all', async () => {
      ai.processReceipt.and.resolveTo(
        processingResult([
          extracted({ suggestedCategoryId: 'employment_salary' }),
          extracted({ description: 'Refund', type: 'income', suggestedCategoryId: 'food' }),
        ]),
      );

      dispatchImage('img_1');
      await waitFor(() => queue.updateImageStatus.calls.any());

      expect(transactions.addTransaction.calls.allArgs().map(([dto]) => [dto.type, dto.categoryId])).toEqual([
        ['expense', 'other_expense'],
        ['income', 'other_income'],
      ]);
    });

    it('files a cloud-read refund named for the expense side under the income catch-all while the account\'s categories have not loaded', async () => {
      categories.set([]);
      ai.processReceipt.and.resolveTo(
        processingResult([
          extracted({ description: 'Refund', type: 'income', suggestedCategoryId: 'food_groceries' }),
        ]),
      );

      dispatchImage('img_1');
      await waitFor(() => queue.updateImageStatus.calls.any());

      expect(transactions.addTransaction).toHaveBeenCalledOnceWith(
        jasmine.objectContaining({ type: 'income', categoryId: 'other_income' }),
        { id: await queueRowTxId({ id: 'img_1', rowSeed: undefined }, 0) },
      );
      expect(queue.updateImageStatus).toHaveBeenCalledWith('img_1', 'completed');
    });

    it('keeps an expense row\'s id no catalogue holds', async () => {
      categories.set([]);
      ai.processReceipt.and.resolveTo(
        processingResult([extracted({ suggestedCategoryId: 'custom_hobbies' })]),
      );

      dispatchImage('img_1');
      await waitFor(() => queue.updateImageStatus.calls.any());

      expect(transactions.addTransaction).toHaveBeenCalledOnceWith(
        jasmine.objectContaining({ type: 'expense', categoryId: 'custom_hobbies' }),
        { id: await queueRowTxId({ id: 'img_1', rowSeed: undefined }, 0) },
      );
    });

    it('drains an on-device refund as income on the income catch-all, whatever its type grade', async () => {
      ai.processReceipt.and.resolveTo(
        processingResult([
          extracted({
            description: 'Harbour Supplies', amount: 120.5, currency: 'USD', type: 'income',
            source: 'native', categoryAttempted: false,
            fieldConfidence: { amount: 0.8, date: 0.9, type: 0.5 },
          }),
        ]),
      );

      dispatchImage('img_1');
      await waitFor(() => queue.updateImageStatus.calls.any());

      expect(transactions.addTransaction).toHaveBeenCalledOnceWith(
        jasmine.objectContaining({
          type: 'income', amount: 120.5, currency: 'USD', categoryId: 'other_income',
        }),
        { id: await queueRowTxId({ id: 'img_1', rowSeed: undefined }, 0) },
      );
      const [dto] = transactions.addTransaction.calls.mostRecent().args;
      expect('fieldConfidence' in dto).toBeFalse();
      expect(queue.updateImageStatus).toHaveBeenCalledWith('img_1', 'completed');
    });

    it('marks the image failed when the AI read nothing off it', async () => {
      ai.processReceipt.and.resolveTo(processingResult([]));

      dispatchImage('img_4');
      await waitFor(() => queue.updateImageStatus.calls.any());

      expect(transactions.addTransaction).not.toHaveBeenCalled();
      expect(queue.updateImageStatus).toHaveBeenCalledWith(
        'img_4',
        'failed',
        'No transaction could be read from this receipt',
      );
      expect(notifications.success).not.toHaveBeenCalled();
    });

    it('marks the image failed when none of the extracted rows could be written', async () => {
      ai.processReceipt.and.resolveTo(processingResult([extracted()]));
      transactions.addTransaction.and.rejectWith(new Error('INVALID_TRANSACTION_AMOUNT'));

      dispatchImage('img_5');
      await waitFor(() => queue.updateImageStatus.calls.any());

      expect(queue.updateImageStatus).toHaveBeenCalledWith(
        'img_5',
        'failed',
        'INVALID_TRANSACTION_AMOUNT',
      );
      expect(notifications.success).not.toHaveBeenCalled();
      expect(notifications.error).toHaveBeenCalledOnceWith(
        'import.queuedReceiptNotImported', { durationMs: NOTIFICATION_DURATION_MS.error },
      );
    });

    it('counts a row whose write landed while its budget step failed as landed, and marks the image completed', async () => {
      ai.processReceipt.and.resolveTo(processingResult([extracted()]));
      transactions.addTransaction.and.callFake((_dto, options) =>
        Promise.reject(new SaveLandedError(options?.id ?? 'no-id', { cause: new Error('budget recompute failed') })),
      );
      spyOn(console, 'warn');

      dispatchImage('img_landed');
      await waitFor(() => queue.updateImageStatus.calls.any());

      expect(transactions.addTransaction).withContext('writes: the row is not written a second time').toHaveBeenCalledTimes(1);
      expect(queue.updateImageStatus.calls.mostRecent().args.slice(0, 2)).toEqual(['img_landed', 'completed']);
      expect(notifications.error).withContext('error notices').not.toHaveBeenCalled();
    });

    it('fails a partial batch on a transient failure so the queue can retry the rows that did not land', async () => {
      ai.processReceipt.and.resolveTo(
        processingResult([extracted(), extracted({ description: 'Kiosk' })]),
      );
      let call = 0;
      transactions.addTransaction.and.callFake(() =>
        ++call === 1 ? Promise.resolve('new-id') : Promise.reject(new Error('Firestore down')),
      );

      dispatchImage('img_6');
      await waitFor(() => queue.updateImageStatus.calls.any());

      expect(queue.updateImageStatus).toHaveBeenCalledWith('img_6', 'failed', 'Firestore down', 1);
      expect(notifications.success).not.toHaveBeenCalled();
      expect(notifications.error).toHaveBeenCalledOnceWith(
        'import.queuedReceiptPartlyImported', { durationMs: NOTIFICATION_DURATION_MS.error },
      );
      expect(translation.t).toHaveBeenCalledWith('import.queuedReceiptPartlyImported', { count: 1 });
    });

    it('attaches the photo when the reader placed the row on no image at all', async () => {
      ai.processReceipt.and.resolveTo(processingResult([extracted()]));

      dispatchImage('img_21');
      await waitFor(() => queue.updateImageStatus.calls.any());

      const file = ai.processReceipt.calls.mostRecent().args[0];
      expect(transactions.addTransaction).toHaveBeenCalledTimes(1);
      expect(transactions.addTransaction.calls.argsFor(0)[0].receiptFiles).toHaveSize(1);
      expect(transactions.addTransaction.calls.argsFor(0)[0].receiptFiles?.[0]).toBe(file);
      expect(transactions.addTransaction.calls.argsFor(0)[1]).toEqual({
        id: await queueRowTxId({ id: 'img_21', rowSeed: undefined }, 0),
      });
    });

    it('attaches the photo to the first row of each receipt the reader numbered', async () => {
      ai.processReceipt.and.resolveTo(processingResult([
        extracted({ imageIndex: 0, receiptId: 1 }),
        extracted({ imageIndex: 0, receiptId: 1, description: 'Kiosk' }),
        extracted({ imageIndex: 0, receiptId: 2, description: 'Bakery' }),
      ]));

      dispatchImage('img_9');
      await waitFor(() => queue.updateImageStatus.calls.any());

      const file = ai.processReceipt.calls.mostRecent().args[0];
      expect(transactions.addTransaction.calls.argsFor(0)[0].receiptFiles).toHaveSize(1);
      expect(transactions.addTransaction.calls.argsFor(0)[0].receiptFiles?.[0]).toBe(file);
      expect(transactions.addTransaction.calls.argsFor(0)[1]).toEqual({
        id: await queueRowTxId({ id: 'img_9', rowSeed: undefined }, 0),
      });
      expect(transactions.addTransaction.calls.argsFor(1)[0].receiptFiles).toBeUndefined();
      expect(transactions.addTransaction.calls.argsFor(1)[1]).toEqual({
        id: await queueRowTxId({ id: 'img_9', rowSeed: undefined }, 1),
      });
      expect(transactions.addTransaction.calls.argsFor(2)[0].receiptFiles).toHaveSize(1);
      expect(transactions.addTransaction.calls.argsFor(2)[0].receiptFiles?.[0]).toBe(file);
      expect(transactions.addTransaction.calls.argsFor(2)[1]).toEqual({
        id: await queueRowTxId({ id: 'img_9', rowSeed: undefined }, 2),
      });
    });

    it('falls back to the bare row when the photo is refused, and counts it', async () => {
      ai.processReceipt.and.resolveTo(processingResult([extracted()]));
      let call = 0;
      transactions.addTransaction.and.callFake(() =>
        ++call === 1 ? Promise.reject(new Error(RECEIPT_ATTACH_FAILED)) : Promise.resolve('new-id'),
      );

      dispatchImage('img_12');
      await waitFor(() => queue.updateImageStatus.calls.any());

      expect(transactions.addTransaction).toHaveBeenCalledTimes(2);
      expect(transactions.addTransaction.calls.argsFor(1)[0].receiptFiles).toBeUndefined();
      expect(transactions.addTransaction.calls.argsFor(1)[1]).toEqual({
        id: await queueRowTxId({ id: 'img_12', rowSeed: undefined }, 0),
      });
      expect(queue.updateImageStatus).toHaveBeenCalledWith('img_12', 'completed');
      expect(translation.t).toHaveBeenCalledWith(
        'settings.transactionsImportedPartial', { count: 1, skipped: 1 },
      );
      expect(notifications.info).toHaveBeenCalledWith('settings.transactionsImportedPartial');
      expect(notifications.success).not.toHaveBeenCalled();
    });

    it('hands the photo on when the row that was to carry it is refused', async () => {
      ai.processReceipt.and.resolveTo(processingResult([
        extracted({ amount: 0.4 }),
        extracted({ description: 'Kiosk' }),
        extracted({ description: 'Bakery' }),
      ]));
      transactions.addTransaction.and.callFake((dto) =>
        dto.description === 'Konbini'
          ? Promise.reject(new Error(INVALID_AMOUNT_ERROR))
          : Promise.resolve('new-id'),
      );

      dispatchImage('img_16');
      await waitFor(() => queue.updateImageStatus.calls.any());

      const file = ai.processReceipt.calls.mostRecent().args[0];
      expect(transactions.addTransaction.calls.argsFor(1)[0].receiptFiles).toHaveSize(1);
      expect(transactions.addTransaction.calls.argsFor(1)[0].receiptFiles?.[0]).toBe(file);
      expect(transactions.addTransaction.calls.argsFor(1)[1]).toEqual({
        id: await queueRowTxId({ id: 'img_16', rowSeed: undefined }, 1),
      });
      expect(transactions.addTransaction.calls.argsFor(2)[0].receiptFiles).toBeUndefined();
      expect(queue.updateImageStatus).toHaveBeenCalledWith('img_16', 'completed');
      expect(translation.t).toHaveBeenCalledWith(
        'settings.transactionsImportedPartial', { count: 2, skipped: 1 },
      );
    });

    it('counts the photo too when the row it was handed to cannot take it either', async () => {
      ai.processReceipt.and.resolveTo(processingResult([
        extracted({ amount: 0.4 }),
        extracted({ description: 'Kiosk' }),
      ]));
      transactions.addTransaction.and.callFake((dto) => {
        if (dto.description === 'Konbini') return Promise.reject(new Error(INVALID_AMOUNT_ERROR));
        return dto.receiptFiles
          ? Promise.reject(new Error(RECEIPT_ATTACH_FAILED))
          : Promise.resolve('new-id');
      });

      dispatchImage('img_17');
      await waitFor(() => queue.updateImageStatus.calls.any());

      expect(transactions.addTransaction).toHaveBeenCalledTimes(3);
      expect(queue.updateImageStatus).toHaveBeenCalledWith('img_17', 'completed');
      expect(translation.t).toHaveBeenCalledWith(
        'settings.transactionsImportedPartial', { count: 1, skipped: 2 },
      );
    });

    it('counts a photo no row of the receipt the reader numbered could take', async () => {
      ai.processReceipt.and.resolveTo(processingResult([
        extracted({ imageIndex: 0, receiptId: 1, amount: 0.4 }),
        extracted({ imageIndex: 0, receiptId: 2, description: 'Bakery' }),
      ]));
      transactions.addTransaction.and.callFake((dto) =>
        dto.description === 'Konbini'
          ? Promise.reject(new Error(INVALID_AMOUNT_ERROR))
          : Promise.resolve('new-id'),
      );

      dispatchImage('img_18');
      await waitFor(() => queue.updateImageStatus.calls.any());

      const file = ai.processReceipt.calls.mostRecent().args[0];
      expect(transactions.addTransaction.calls.argsFor(1)[0].receiptFiles).toHaveSize(1);
      expect(transactions.addTransaction.calls.argsFor(1)[0].receiptFiles?.[0]).toBe(file);
      expect(queue.updateImageStatus).toHaveBeenCalledWith('img_18', 'completed');
      expect(translation.t).toHaveBeenCalledWith(
        'settings.transactionsImportedPartial', { count: 1, skipped: 2 },
      );
    });

    it('fails the image when the bare retry after a refused photo fails too', async () => {
      ai.processReceipt.and.resolveTo(processingResult([extracted()]));
      transactions.addTransaction.and.callFake((dto) =>
        dto.receiptFiles
          ? Promise.reject(new Error(RECEIPT_ATTACH_FAILED))
          : Promise.reject(new Error('Firestore down')),
      );

      dispatchImage('img_19');
      await waitFor(() => queue.updateImageStatus.calls.any());

      expect(transactions.addTransaction).toHaveBeenCalledTimes(2);
      expect(queue.updateImageStatus).toHaveBeenCalledWith('img_19', 'failed', 'Firestore down');
      expect(notifications.info).not.toHaveBeenCalled();
      expect(notifications.success).not.toHaveBeenCalled();
      expect(notifications.error).toHaveBeenCalledOnceWith(
        'import.queuedReceiptNotImported', { durationMs: NOTIFICATION_DURATION_MS.error },
      );
    });

    it('completes the image and reports the rows an unreadable amount kept out', async () => {
      ai.processReceipt.and.resolveTo(processingResult([
        extracted(),
        extracted({ description: 'Kiosk', amount: 0.4 }),
        extracted({ description: 'Bakery', amount: 320 }),
      ]));
      transactions.addTransaction.and.callFake((dto) =>
        dto.description === 'Kiosk'
          ? Promise.reject(new Error(INVALID_AMOUNT_ERROR))
          : Promise.resolve('new-id'),
      );

      dispatchImage('img_13');
      await waitFor(() => queue.updateImageStatus.calls.any());

      expect(transactions.addTransaction).toHaveBeenCalledTimes(3);
      expect(queue.updateImageStatus).toHaveBeenCalledWith('img_13', 'completed');
      expect(translation.t).toHaveBeenCalledWith(
        'settings.transactionsImportedPartial', { count: 2, skipped: 1 },
      );
      expect(notifications.info).toHaveBeenCalledWith('settings.transactionsImportedPartial');
      expect(attempts.handle.succeeded).toHaveBeenCalled();
    });

    it('still fails the image when another row\'s error is transient', async () => {
      ai.processReceipt.and.resolveTo(processingResult([
        extracted({ amount: 0.4 }),
        extracted({ description: 'Kiosk' }),
      ]));
      transactions.addTransaction.and.callFake((dto) =>
        dto.description === 'Kiosk'
          ? Promise.reject(new Error('Firestore down'))
          : Promise.reject(new Error(INVALID_AMOUNT_ERROR)),
      );

      dispatchImage('img_14');
      await waitFor(() => queue.updateImageStatus.calls.any());

      expect(queue.updateImageStatus).toHaveBeenCalledWith('img_14', 'failed', 'Firestore down');
      expect(notifications.info).not.toHaveBeenCalled();
      expect(notifications.success).not.toHaveBeenCalled();
      expect(notifications.error).toHaveBeenCalledOnceWith(
        'import.queuedReceiptNotImported', { durationMs: NOTIFICATION_DURATION_MS.error },
      );
    });

    it('re-refuses a skipped row on a later pass without storing it', async () => {
      ai.processReceipt.and.resolveTo(processingResult([
        extracted(),
        extracted({ description: 'Kiosk', amount: 0.4 }),
      ]));
      transactions.addTransaction.and.callFake((dto) =>
        dto.description === 'Kiosk'
          ? Promise.reject(new Error(INVALID_AMOUNT_ERROR))
          : Promise.resolve('new-id'),
      );

      dispatchImage('img_15');
      await waitFor(() => queue.updateImageStatus.calls.any());

      const landed = await queueRowTxId({ id: 'img_15', rowSeed: undefined }, 0);
      transactions.hasTransaction.and.callFake((id: string) => Promise.resolve(id === landed));
      dispatchImage('img_15');
      await waitFor(() => queue.updateImageStatus.calls.count() === 2);

      expect(transactions.addTransaction).toHaveBeenCalledTimes(3);
      expect(transactions.addTransaction.calls.argsFor(2)[1]).toEqual({
        id: await queueRowTxId({ id: 'img_15', rowSeed: undefined }, 1),
      });
      expect(queue.updateImageStatus.calls.allArgs()).toEqual([
        ['img_15', 'completed'],
        ['img_15', 'completed'],
      ]);
      expect(translation.t.calls.allArgs()).toContain([
        'settings.transactionsImportedPartial', { count: 1, skipped: 1 },
      ]);
      expect(notifications.info).toHaveBeenCalledTimes(2);
    });

    it('marks the image failed (with the error) when AI processing throws', async () => {
      ai.processReceipt.and.rejectWith(new Error('AI unavailable'));

      dispatchImage('img_2');
      await waitFor(() => queue.updateImageStatus.calls.any());

      expect(queue.updateImageStatus).toHaveBeenCalledWith('img_2', 'failed', 'AI unavailable');
    });

    it('calls peekQueuedImage once and makes no other read of the entry', async () => {
      ai.processReceipt.and.resolveTo(processingResult([extracted()]));

      dispatchImage('img_1');
      await waitFor(() => queue.updateImageStatus.calls.any());

      expect(queue.peekQueuedImage).toHaveBeenCalledOnceWith('img_1');
      expect(queue.updateImageStatus.calls.allArgs()).toEqual([['img_1', 'completed']]);
    });

    it('builds the photo from the record it read', async () => {
      queue.peekQueuedImage.and.resolveTo(queuedImage({
        fileName: 'from-record.png',
        mimeType: 'image/png',
        size: 4,
        data: new Uint8Array([9, 8, 7, 6]).buffer,
      }));
      ai.processReceipt.and.resolveTo(processingResult([extracted()]));

      dispatchImage('img_1');
      await waitFor(() => queue.updateImageStatus.calls.any());

      expect(ai.processReceipt).toHaveBeenCalledTimes(1);
      const file = ai.processReceipt.calls.mostRecent().args[0];
      expect(file.name).toBe('from-record.png');
      expect(file.type).toBe('image/png');
      expect(file.size).toBe(4);
      expect([...new Uint8Array(await file.arrayBuffer())]).toEqual([9, 8, 7, 6]);
      expect(transactions.addTransaction.calls.mostRecent().args[0].receiptFiles?.[0]).toBe(file);
    });

    it('keys the row ids and status writes by the dispatched id, not the record\'s', async () => {
      queue.peekQueuedImage.and.resolveTo(queuedImage({ id: 'img_record' }));
      ai.processReceipt.and.resolveTo(processingResult([extracted()]));

      dispatchImage('img_1');
      await waitFor(() => queue.updateImageStatus.calls.any());

      expect(queue.updateImageStatus.calls.allArgs()).toEqual([['img_1', 'completed']]);
      expect(transactions.addTransaction.calls.mostRecent().args[1]).toEqual({
        id: await queueRowTxId({ id: 'img_1', rowSeed: undefined }, 0),
      });
    });

    it('marks the image failed and skips AI when its record is missing', async () => {
      queue.peekQueuedImage.and.resolveTo(undefined);

      dispatchImage('img_3');
      await waitFor(() => queue.updateImageStatus.calls.any());

      expect(queue.updateImageStatus).toHaveBeenCalledOnceWith('img_3', 'failed', 'Image not found in queue');
      expect(ai.processReceipt).not.toHaveBeenCalled();
      expect(transactions.addTransaction).not.toHaveBeenCalled();
    });

    it('opens a queue-door handle and reports success', async () => {
      const diagnostics = { engine: 'cloud' as const, provider: 'gemini' as const, durationMs: 5 };
      ai.processReceipt.and.resolveTo({ ...processingResult([extracted()]), diagnostics });

      dispatchImage('img_1');
      await waitFor(() => queue.updateImageStatus.calls.any());

      expect(attempts.service.begin.calls.mostRecent().args[0]).toBe('queue');
      expect(attempts.handle.succeeded).toHaveBeenCalledWith(jasmine.objectContaining({ diagnostics }));
    });

    it('reports nothing_extracted and the thrown error through the handle', async () => {
      ai.processReceipt.and.resolveTo(processingResult([]));
      dispatchImage('img_4');
      await waitFor(() => queue.updateImageStatus.calls.any());
      expect(attempts.handle.failed).toHaveBeenCalledWith('nothing_extracted');

      const failure = new Error('AI unavailable');
      ai.processReceipt.and.rejectWith(failure);
      dispatchImage('img_2');
      await waitFor(() => queue.updateImageStatus.calls.count() === 2);
      expect(attempts.handle.failed).toHaveBeenCalledWith(failure);
    });

    it('opens no handle when the record is missing or is another account\'s', async () => {
      queue.peekQueuedImage.and.resolveTo(undefined);
      dispatchImage('img_3');
      await waitFor(() => queue.updateImageStatus.calls.any());
      expect(queue.updateImageStatus.calls.allArgs()).toEqual([['img_3', 'failed', 'Image not found in queue']]);
      expect(attempts.service.begin).not.toHaveBeenCalled();

      queue.updateImageStatus.calls.reset();
      queue.peekQueuedImage.and.resolveTo(queuedImage({ userId: 'user-b' }));
      dispatchImage('img_5');
      await waitFor(() => queue.updateImageStatus.calls.any());
      expect(queue.updateImageStatus.calls.allArgs()).toEqual([['img_5', 'pending']]);
      expect(attempts.service.begin).not.toHaveBeenCalled();
      expect(ai.processReceipt).not.toHaveBeenCalled();
    });

    it('waits for the account\'s providers before it opens the attempt or hands the photo on', async () => {
      let settle!: (ready: boolean) => void;
      ai.cloudProvidersReady.and.returnValue(new Promise<boolean>((resolve) => { settle = resolve; }));
      ai.processReceipt.and.resolveTo(processingResult([extracted()]));

      dispatchImage('img_1');
      await waitFor(() => queue.peekQueuedImage.calls.any());
      await new Promise((r) => setTimeout(r, 25));

      expect(ai.cloudProvidersReady).toHaveBeenCalledTimes(1);
      expect(attempts.service.begin).not.toHaveBeenCalled();
      expect(ai.processReceipt).not.toHaveBeenCalled();
      expect(queue.updateImageStatus).not.toHaveBeenCalled();

      settle(true);
      await waitFor(() => queue.updateImageStatus.calls.any());

      expect(attempts.service.begin.calls.mostRecent().args[0]).toBe('queue');
      expect(ai.processReceipt).toHaveBeenCalledTimes(1);
      expect(queue.updateImageStatus.calls.allArgs()).toEqual([['img_1', 'completed']]);
    });

    it('hands the entry back pending, its retry unspent, when the providers are not up', async () => {
      ai.cloudProvidersReady.and.resolveTo(false);
      ai.processReceipt.and.resolveTo(processingResult([extracted()]));

      dispatchImage('img_1');
      await waitFor(() => queue.updateImageStatus.calls.any());

      expect(ai.cloudProvidersReady).toHaveBeenCalledTimes(1);
      expect(queue.updateImageStatus.calls.allArgs()).toEqual([['img_1', 'pending']]);
      expect(attempts.service.begin).not.toHaveBeenCalled();
      expect(ai.processReceipt).not.toHaveBeenCalled();
    });

    it('carries location, tags, period and recurring through the one mapper', async () => {
      ai.processReceipt.and.resolveTo(processingResult([extracted({
        location: { name: 'Shibuya 1-2-3' }, tags: ['travel'], period: 'monthly', isRecurring: false,
      })]));

      dispatchImage('img_7');
      await waitFor(() => queue.updateImageStatus.calls.any());

      const dto = transactions.addTransaction.calls.mostRecent().args[0];
      expect(dto.location).toEqual({ name: 'Shibuya 1-2-3' });
      expect(dto.tags).toEqual(['travel']);
      expect(dto.period).toBe('monthly');
      expect(dto.isRecurring).toBeFalse();
    });

    it('writes no empty slot for a row that carries none', async () => {
      ai.processReceipt.and.resolveTo(processingResult([extracted({ notes: undefined })]));

      dispatchImage('img_8');
      await waitFor(() => queue.updateImageStatus.calls.any());

      const dto = transactions.addTransaction.calls.mostRecent().args[0];
      expect(Object.keys(dto).sort()).toEqual(
        ['amount', 'categoryId', 'currency', 'date', 'description', 'receiptFiles', 'type'],
      );
    });

    it('writes a queued yen fraction whole', async () => {
      ai.processReceipt.and.resolveTo(processingResult([extracted({ amount: 179.4, currency: 'JPY' })]));

      dispatchImage('img_11');
      await waitFor(() => queue.updateImageStatus.calls.any());

      const dto = transactions.addTransaction.calls.mostRecent().args[0];
      expect(dto.amount).toBe(179);
      expect(dto.currency).toBe('JPY');
    });

    it('never writes a review mark', async () => {
      ai.processReceipt.and.resolveTo(processingResult([extracted({ currencyFellBack: true, currency: 'USD' })]));

      dispatchImage('img_9');
      await waitFor(() => queue.updateImageStatus.calls.any());

      expect('currencyFellBack' in transactions.addTransaction.calls.mostRecent().args[0]).toBeFalse();
    });

    it('warns when the closed queue could not record the outcome', async () => {
      ai.processReceipt.and.resolveTo(processingResult([extracted()]));
      queue.updateImageStatus.and.resolveTo(false);
      const consoleWarnSpy = spyOn(console, 'warn');

      dispatchImage('img_1');
      await waitFor(() => queue.updateImageStatus.calls.any());

      expect(transactions.addTransaction).toHaveBeenCalled();
      expect(consoleWarnSpy).toHaveBeenCalledTimes(1);
      expect(consoleWarnSpy).toHaveBeenCalledWith(jasmine.stringContaining('[OfflineQueueProcessor]'), 'img_1');
    });
  });

  describe('row ids', () => {
    const SEED = '0123456789abcdef0123456789abcdef';
    const QUEUED_AT = 1760000000000;
    const QUEUE_ID = `img_${QUEUED_AT}_k3x9q2a`;

    /** The longest stem both strings begin with. */
    function sharedStem(a: string, b: string): string {
      let length = 0;
      while (length < a.length && a[length] === b[length]) length++;
      return a.slice(0, length);
    }

    async function drainTwoRows(entry: Partial<QueuedImage>): Promise<(string | undefined)[]> {
      queue.peekQueuedImage.and.resolveTo(queuedImage({ id: QUEUE_ID, createdAt: QUEUED_AT, ...entry }));
      ai.processReceipt.and.resolveTo(
        processingResult([extracted(), extracted({ description: 'Kiosk', amount: 320 })]),
      );

      dispatchImage(QUEUE_ID);
      await waitFor(() => queue.updateImageStatus.calls.any());

      return transactions.addTransaction.calls.allArgs().map(([, options]) => options?.id);
    }

    it('names a seeded entry\'s rows by digests of the seed and their position', async () => {
      const written = await drainTwoRows({ rowSeed: SEED });

      const expected = [await opaqueRowId('scan', SEED, 0), await opaqueRowId('scan', SEED, 1)];
      expect(written).toEqual(expected);
      expect(transactions.hasTransaction.calls.allArgs()).toEqual(expected.map((rowId) => [rowId]));
      expect(queue.peekQueuedImage).toHaveBeenCalledOnceWith(QUEUE_ID);
      expect(queue.updateImageStatus).toHaveBeenCalledWith(QUEUE_ID, 'completed');
    });

    it('writes ids that hold neither the queue time nor the queue id, and share no stem', async () => {
      const written = await drainTwoRows({ rowSeed: SEED });

      for (const rowId of written) {
        expect(rowId).toMatch(/^[0-9a-f]{32}$/);
        expect(rowId).not.toContain(String(QUEUED_AT));
        expect(rowId).not.toContain(QUEUE_ID);
      }
      expect(sharedStem(written[0] ?? '', written[1] ?? '')).toBe('');
    });

    it('keeps the previous build\'s ids for an entry queued without a seed, and skips what landed', async () => {
      transactions.hasTransaction.and.callFake((rowId: string) => Promise.resolve(rowId === `${QUEUE_ID}-0`));

      const written = await drainTwoRows({});

      expect(transactions.hasTransaction.calls.allArgs()).toEqual([[`${QUEUE_ID}-0`], [`${QUEUE_ID}-1`]]);
      expect(written).toEqual([`${QUEUE_ID}-1`]);
      expect(queue.updateImageStatus).toHaveBeenCalledWith(QUEUE_ID, 'completed');
    });
  });

  describe('date resolution', () => {
    it('writes a queued row whose date the engine doubted dated now', async () => {
      const now = new Date(2026, 7, 20, 9, 30);
      jasmine.clock().install();
      jasmine.clock().mockDate(now);
      try {
        ai.processReceipt.and.resolveTo(
          processingResult([extracted({ date: new Date(2024, 5, 1), fieldConfidence: { date: 0.3 } })]),
        );

        dispatchImage('img_10');
        await waitForFrozenClock(() => queue.updateImageStatus.calls.any());

        const dto = transactions.addTransaction.calls.mostRecent().args[0];
        expect(+dto.date).toBe(+now);
      } finally {
        jasmine.clock().uninstall();
      }
    });

    it('keeps a confident queued row\'s date', async () => {
      const original = new Date(2024, 5, 1);
      ai.processReceipt.and.resolveTo(
        processingResult([extracted({ date: original, fieldConfidence: { date: 0.9 } })]),
      );

      dispatchImage('img_11');
      await waitFor(() => queue.updateImageStatus.calls.any());

      const dto = transactions.addTransaction.calls.mostRecent().args[0];
      expect(+dto.date).toBe(+original);
    });
  });

  describe('a type the reader doubted', () => {
    const IMPORTED_ONE = '1 transaction imported';
    const QUESTION = 'Double-check income or expense — the scan could not tell a purchase from a refund for certain';
    const TWO_SENTENCES = { durationMs: NOTIFICATION_DURATION_MS.info + NOTICE_MS_PER_EXTRA_SENTENCE };
    const THREE_SENTENCES = { durationMs: NOTIFICATION_DURATION_MS.info + 2 * NOTICE_MS_PER_EXTRA_SENTENCE };

    function doubtedRefund(overrides: Partial<ProcessedTransaction> = {}): ProcessedTransaction {
      return extracted({
        description: 'Harbour Supplies', amount: 120.5, currency: 'USD', type: 'income',
        source: 'native', categoryAttempted: false,
        fieldConfidence: { amount: 0.8, date: 0.9, type: 0.5 },
        ...overrides,
      });
    }

    const noticeCount = (): number =>
      notifications.info.calls.count() + notifications.success.calls.count();

    beforeEach(() => {
      translation.t.and.callFake(catalogTranslator('en', { strict: true }));
    });

    it('follows the imported notice with the type question when a landed row\'s type was doubted, as one info notice that stays up for its second sentence', async () => {
      ai.processReceipt.and.resolveTo(processingResult([doubtedRefund()]));

      dispatchImage('img_30');
      await waitFor(() => noticeCount() > 0);

      expect(notifications.info).toHaveBeenCalledOnceWith(`${IMPORTED_ONE}. ${QUESTION}`, TWO_SENTENCES);
      expect(notifications.success).not.toHaveBeenCalled();
      expect(notifications.error).not.toHaveBeenCalled();
      expect(transactions.addTransaction).toHaveBeenCalledTimes(1);
      expect('fieldConfidence' in transactions.addTransaction.calls.mostRecent().args[0]).toBeFalse();
    });

    for (const [locale, words, stays] of [
      ['ja', '1件の取引をインポートしました。収入か支出かを確認してください。スキャンでは購入か返金か確定できませんでした', THREE_SENTENCES],
      ['tc', '已匯入 1 筆交易。請再確認是收入還是支出，掃描無法確定這是消費還是退款', TWO_SENTENCES],
    ] as const) {
      it(`joins the two sentences with the language's own stop in ${locale}`, async () => {
        translation.t.and.callFake(catalogTranslator(locale, { strict: true }));
        ai.processReceipt.and.resolveTo(processingResult([doubtedRefund()]));

        dispatchImage('img_31');
        await waitFor(() => noticeCount() > 0);

        expect(notifications.info).toHaveBeenCalledOnceWith(words, stays);
      });
    }

    for (const [locale, sentences, durationMs] of [
      ['en', 'two', 5000],
      ['ja', 'three', 7000],
      ['tc', 'two', 5000],
    ] as const) {
      it(`stays up ${durationMs} ms for the ${sentences} sentences the notice holds in ${locale}`, async () => {
        translation.t.and.callFake(catalogTranslator(locale, { strict: true }));
        ai.processReceipt.and.resolveTo(processingResult([doubtedRefund()]));

        dispatchImage('img_38');
        await waitFor(() => noticeCount() > 0);

        expect(notifications.info).toHaveBeenCalledTimes(1);
        expect(notifications.info.calls.mostRecent().args[1]).toEqual({ durationMs });
      });
    }

    it('counts the sentences of the whole notice in ja, the skipped count before the question included', async () => {
      translation.t.and.callFake(catalogTranslator('ja', { strict: true }));
      ai.processReceipt.and.resolveTo(processingResult([doubtedRefund()]));
      let call = 0;
      transactions.addTransaction.and.callFake(() =>
        ++call === 1 ? Promise.reject(new Error(RECEIPT_ATTACH_FAILED)) : Promise.resolve('new-id'),
      );

      dispatchImage('img_39');
      await waitFor(() => noticeCount() > 0);

      expect(notifications.info).toHaveBeenCalledOnceWith(
        '1件の取引をインポートしました（1件スキップ）。収入か支出かを確認してください。スキャンでは購入か返金か確定できませんでした',
        { durationMs: 7000 },
      );
    });

    it('says only that it imported when no landed row\'s type was doubted', async () => {
      ai.processReceipt.and.resolveTo(processingResult([
        extracted({ type: 'income', fieldConfidence: { amount: 0.8, date: 0.9, type: 0.9 } }),
        extracted({ description: 'Kiosk', type: 'income', fieldConfidence: { type: VERIFY_FIELD_THRESHOLD } }),
        extracted({ description: 'Bakery' }),
      ]));

      dispatchImage('img_32');
      await waitFor(() => noticeCount() > 0);

      expect(notifications.success).toHaveBeenCalledOnceWith('3 transactions imported');
      expect(notifications.info).not.toHaveBeenCalled();
    });

    it('asks nothing about a doubted row the ledger refused', async () => {
      ai.processReceipt.and.resolveTo(processingResult([
        extracted(),
        doubtedRefund({ amount: 0.4, currency: 'JPY' }),
      ]));
      transactions.addTransaction.and.callFake((dto) =>
        dto.description === 'Harbour Supplies'
          ? Promise.reject(new Error(INVALID_AMOUNT_ERROR))
          : Promise.resolve('new-id'),
      );

      dispatchImage('img_33');
      await waitFor(() => noticeCount() > 0);

      expect(notifications.info).toHaveBeenCalledOnceWith(`${IMPORTED_ONE}, 1 skipped`);
      expect(notifications.success).not.toHaveBeenCalled();
    });

    it('asks again on a replay that finds the doubted row already landed', async () => {
      ai.processReceipt.and.resolveTo(processingResult([doubtedRefund()]));

      dispatchImage('img_34');
      await waitFor(() => noticeCount() === 1);
      transactions.hasTransaction.and.resolveTo(true);
      dispatchImage('img_34');
      await waitFor(() => noticeCount() === 2);

      expect(transactions.addTransaction).toHaveBeenCalledTimes(1);
      expect(notifications.info.calls.allArgs()).toEqual([
        [`${IMPORTED_ONE}. ${QUESTION}`, TWO_SENTENCES],
        [`${IMPORTED_ONE}. ${QUESTION}`, TWO_SENTENCES],
      ]);
      expect(notifications.success).not.toHaveBeenCalled();
    });

    it('puts the question after the skipped count when a photo did not land', async () => {
      ai.processReceipt.and.resolveTo(processingResult([doubtedRefund()]));
      let call = 0;
      transactions.addTransaction.and.callFake(() =>
        ++call === 1 ? Promise.reject(new Error(RECEIPT_ATTACH_FAILED)) : Promise.resolve('new-id'),
      );

      dispatchImage('img_35');
      await waitFor(() => noticeCount() > 0);

      expect(transactions.addTransaction).toHaveBeenCalledTimes(2);
      expect(notifications.info).toHaveBeenCalledOnceWith(
        `${IMPORTED_ONE}, 1 skipped. ${QUESTION}`,
        TWO_SENTENCES,
      );
      expect(notifications.success).not.toHaveBeenCalled();
    });

    it('raises a notice for each of two receipts drained together, and only the doubted one carries the question', async () => {
      queue.peekQueuedImage.and.callFake(async (id: string) => queuedImage({ id, fileName: `${id}.jpg` }));
      ai.processReceipt.and.callFake(async (file: File) =>
        processingResult([file.name === 'img_36.jpg' ? doubtedRefund() : extracted()]),
      );

      dispatchImage('img_36');
      dispatchImage('img_37');
      await waitFor(() => noticeCount() === 2);

      expect(queue.updateImageStatus.calls.allArgs()).toEqual(jasmine.arrayWithExactContents([
        ['img_36', 'completed'],
        ['img_37', 'completed'],
      ]));
      expect(notifications.info).toHaveBeenCalledOnceWith(`${IMPORTED_ONE}. ${QUESTION}`, TWO_SENTENCES);
      expect(notifications.success).toHaveBeenCalledOnceWith(IMPORTED_ONE);
    });
  });

  describe('a receipt that could not be imported', () => {
    const NOT_IMPORTED = 'A queued receipt couldn\'t be imported. It stays in the queue for another try.';
    const GIVEN_UP = `A queued receipt couldn't be imported after ${MAX_RETRY_COUNT} tries. Scan it again.`;
    const TWO_SENTENCES = { durationMs: NOTIFICATION_DURATION_MS.error + NOTICE_MS_PER_EXTRA_SENTENCE };

    const failures: readonly [string, () => void][] = [
      ['nothing could be read off it', () => ai.processReceipt.and.resolveTo(processingResult([]))],
      ['the read throws', () => ai.processReceipt.and.rejectWith(new Error('AI unavailable'))],
      ['the ledger refuses the rows of a good read', () => {
        ai.processReceipt.and.resolveTo(processingResult([extracted()]));
        transactions.addTransaction.and.rejectWith(new Error('Firestore down'));
      }],
    ];

    const settle = () => new Promise((r) => setTimeout(r, 25));

    beforeEach(() => {
      translation.t.and.callFake(catalogTranslator('en', { strict: true }));
    });

    for (const [when, arrange] of failures) {
      it(`says so in an error notice that stays up for its second sentence when ${when}`, async () => {
        arrange();

        dispatchImage('img_40');
        await waitFor(() => notifications.error.calls.any());

        expect(notifications.error).toHaveBeenCalledOnceWith(NOT_IMPORTED, TWO_SENTENCES);
        expect(notifications.success).not.toHaveBeenCalled();
        expect(notifications.info).not.toHaveBeenCalled();
      });

      it(`says to scan it again on the failure that spends the last try, when ${when}`, async () => {
        queue.peekQueuedImage.and.resolveTo(queuedImage({ retryCount: MAX_RETRY_COUNT - 1 }));
        arrange();

        dispatchImage('img_41');
        await waitFor(() => notifications.error.calls.any());

        expect(notifications.error).toHaveBeenCalledOnceWith(GIVEN_UP, TWO_SENTENCES);
      });

      it(`says nothing when the failed mark did not land and ${when}`, async () => {
        queue.updateImageStatus.and.resolveTo(false);
        spyOn(console, 'warn');
        arrange();

        dispatchImage('img_42');
        await waitFor(() => queue.updateImageStatus.calls.any());
        await settle();

        expect(queue.updateImageStatus.calls.mostRecent().args[1]).toBe('failed');
        expect(notifications.error).not.toHaveBeenCalled();
      });
    }

    it('still says it stays for another try on the failure before the last', async () => {
      queue.peekQueuedImage.and.resolveTo(queuedImage({ retryCount: MAX_RETRY_COUNT - 2 }));
      ai.processReceipt.and.resolveTo(processingResult([]));

      dispatchImage('img_43');
      await waitFor(() => notifications.error.calls.any());

      expect(notifications.error).toHaveBeenCalledOnceWith(NOT_IMPORTED, TWO_SENTENCES);
    });

    for (const [locale, words] of [
      ['ja', 'キューの領収書を取り込めませんでした。もう一度試せるよう、キューに残ります。'],
      ['tc', '佇列中的收據無法匯入。它會留在佇列中，等待再試一次。'],
    ] as const) {
      it(`says so in ${locale}, up for its second sentence`, async () => {
        translation.t.and.callFake(catalogTranslator(locale, { strict: true }));
        ai.processReceipt.and.resolveTo(processingResult([]));

        dispatchImage('img_44');
        await waitFor(() => notifications.error.calls.any());

        expect(notifications.error).toHaveBeenCalledOnceWith(words, TWO_SENTENCES);
      });
    }

    for (const [locale, words] of [
      ['ja', 'キューの領収書は3回試しても取り込めませんでした。もう一度スキャンしてください。'],
      ['tc', '佇列中的收據試了 3 次仍無法匯入。請重新掃描。'],
    ] as const) {
      it(`names the try count in ${locale} on the last try`, async () => {
        translation.t.and.callFake(catalogTranslator(locale, { strict: true }));
        queue.peekQueuedImage.and.resolveTo(queuedImage({ retryCount: MAX_RETRY_COUNT - 1 }));
        ai.processReceipt.and.resolveTo(processingResult([]));

        dispatchImage('img_45');
        await waitFor(() => notifications.error.calls.any());

        expect(notifications.error).toHaveBeenCalledOnceWith(words, TWO_SENTENCES);
      });
    }

    const silent: readonly [string, () => void][] = [
      ['is not in the queue', () => queue.peekQueuedImage.and.resolveTo(undefined)],
      ['could not be read out of the queue', () => queue.peekQueuedImage.and.rejectWith(new Error('IDB down'))],
      ['is another account\'s', () => queue.peekQueuedImage.and.resolveTo(queuedImage({ userId: 'user-b' }))],
      ['waits for providers that are not up', () => ai.cloudProvidersReady.and.resolveTo(false)],
    ];

    for (const [which, arrange] of silent) {
      it(`says nothing for an entry that ${which}`, async () => {
        arrange();

        dispatchImage('img_46');
        await waitFor(() => queue.updateImageStatus.calls.any());
        await settle();

        expect(notifications.error).not.toHaveBeenCalled();
      });
    }

    const gone: readonly [string, string | null][] = [
      ['its owner signed out', null],
      ['another account signed in', 'user-b'],
    ];
    const unread: readonly [string, string, () => ProcessingResult, unknown[]][] = [
      [
        'hands the entry back pending, its try unspent,',
        'throws',
        () => { throw new Error('AI unavailable'); },
        ['img_49', 'pending'],
      ],
      ['hands the entry back pending, its try unspent,', 'finds nothing', () => processingResult([]), ['img_49', 'pending']],
    ];

    for (const [who, account] of gone) {
      for (const [outcome, how, answer, write] of unread) {
        it(`${outcome} and says nothing when ${who} while the read was out and the read ${how}`, async () => {
          let land!: () => void;
          const held = new Promise<void>((resolve) => { land = resolve; });
          ai.processReceipt.and.returnValue(held.then(answer));

          dispatchImage('img_49');
          await waitFor(() => ai.processReceipt.calls.any());
          userId.set(account);
          land();
          await waitFor(() => queue.updateImageStatus.calls.any());
          await settle();

          expect(queue.updateImageStatus.calls.allArgs() as readonly unknown[]).toEqual([write]);
          expect(notifications.error).not.toHaveBeenCalled();
          expect(notifications.info).not.toHaveBeenCalled();
          expect(notifications.success).not.toHaveBeenCalled();
        });
      }
    }

    describe('after some of its rows landed', () => {
      /** A read of `rows` rows of which the ledger takes the first `landing` and refuses the rest with a network error. */
      function landSome(rows: number, landing: number): void {
        ai.processReceipt.and.resolveTo(
          processingResult(Array.from({ length: rows }, (_, index) => extracted({ description: `Row ${index}` }))),
        );
        let call = 0;
        transactions.addTransaction.and.callFake(() =>
          ++call <= landing ? Promise.resolve('new-id') : Promise.reject(new Error('Firestore down')),
        );
      }

      it('says how many landed and that the receipt stays for another try, in the singular for one', async () => {
        landSome(2, 1);

        dispatchImage('img_70');
        await waitFor(() => notifications.error.calls.any());

        expect(notifications.error.calls.allArgs()).toEqual([[
          '1 transaction from a queued receipt was imported, but the receipt couldn\'t be finished. It stays in the queue for another try.',
          TWO_SENTENCES,
        ]]);
        expect(queue.updateImageStatus.calls.allArgs() as readonly unknown[]).toEqual([['img_70', 'failed', 'Firestore down', 1]]);
        expect(notifications.success).not.toHaveBeenCalled();
        expect(notifications.info).not.toHaveBeenCalled();
      });

      it('says several in the plural', async () => {
        landSome(3, 2);

        dispatchImage('img_71');
        await waitFor(() => notifications.error.calls.any());

        expect(notifications.error.calls.allArgs()).toEqual([[
          '2 transactions from a queued receipt were imported, but the receipt couldn\'t be finished. It stays in the queue for another try.',
          TWO_SENTENCES,
        ]]);
      });

      it('counts a row an earlier try wrote among those that landed', async () => {
        landSome(3, 0);
        transactions.hasTransaction.and.returnValues(Promise.resolve(true), Promise.resolve(true), Promise.resolve(false));

        dispatchImage('img_72');
        await waitFor(() => notifications.error.calls.any());

        expect(notifications.error.calls.mostRecent().args[0]).toMatch(/^2 transactions from a queued receipt were imported/);
      });

      it('says what to do with the rest on the failure that spends the last try, and not to scan it again, which would write the landed rows twice', async () => {
        queue.peekQueuedImage.and.resolveTo(queuedImage({ retryCount: MAX_RETRY_COUNT - 1 }));
        landSome(3, 2);

        dispatchImage('img_73');
        await waitFor(() => notifications.error.calls.any());

        expect(notifications.error.calls.allArgs()).toEqual([[
          `2 transactions from a queued receipt were imported, but the receipt couldn't be finished after ${MAX_RETRY_COUNT} tries. Check them against the receipt and add what is missing.`,
          TWO_SENTENCES,
        ]]);
      });

      it('writes the count with the failed mark, so a later try that reads nothing still knows of the rows', async () => {
        landSome(3, 2);

        dispatchImage('img_75');
        await waitFor(() => notifications.error.calls.any());

        expect(queue.updateImageStatus.calls.allArgs() as readonly unknown[]).toEqual([
          ['img_75', 'failed', 'Firestore down', 2],
        ]);
      });

      it('on a last try whose read throws, after an earlier try landed two rows, says to check them and not to scan again', async () => {
        queue.peekQueuedImage.and.resolveTo(queuedImage({ retryCount: MAX_RETRY_COUNT - 1, landed: 2 }));
        ai.processReceipt.and.rejectWith(new Error('The reader is down'));

        dispatchImage('img_76');
        await waitFor(() => notifications.error.calls.any());

        expect(notifications.error.calls.allArgs()).toEqual([[
          `2 transactions from a queued receipt were imported, but the receipt couldn't be finished after ${MAX_RETRY_COUNT} tries. Check them against the receipt and add what is missing.`,
          TWO_SENTENCES,
        ]]);
        expect(queue.updateImageStatus.calls.allArgs() as readonly unknown[]).toEqual([
          ['img_76', 'failed', 'The reader is down', 2],
        ]);
      });

      it('on a last try whose read finds nothing, after an earlier try landed two rows, says to check them and not to scan again', async () => {
        queue.peekQueuedImage.and.resolveTo(queuedImage({ retryCount: MAX_RETRY_COUNT - 1, landed: 2 }));
        ai.processReceipt.and.resolveTo(processingResult([]));

        dispatchImage('img_77');
        await waitFor(() => notifications.error.calls.any());

        expect(notifications.error.calls.allArgs()).toEqual([[
          `2 transactions from a queued receipt were imported, but the receipt couldn't be finished after ${MAX_RETRY_COUNT} tries. Check them against the receipt and add what is missing.`,
          TWO_SENTENCES,
        ]]);
        expect(queue.updateImageStatus.calls.allArgs() as readonly unknown[]).toEqual([
          ['img_77', 'failed', 'No transaction could be read from this receipt', 2],
        ]);
      });

      it('on a middle try whose read throws, after an earlier try landed a row, still says the row is in', async () => {
        queue.peekQueuedImage.and.resolveTo(queuedImage({ retryCount: 1, landed: 1 }));
        ai.processReceipt.and.rejectWith(new Error('The reader is down'));

        dispatchImage('img_78');
        await waitFor(() => notifications.error.calls.any());

        expect(notifications.error.calls.mostRecent().args[0]).toMatch(/^1 transaction from a queued receipt was imported/);
      });

      it('keeps the larger count when a later try finds fewer of the rows than an earlier one recorded', async () => {
        queue.peekQueuedImage.and.resolveTo(queuedImage({ landed: 3 }));
        landSome(2, 1);

        dispatchImage('img_79');
        await waitFor(() => notifications.error.calls.any());

        expect(notifications.error.calls.mostRecent().args[0]).toMatch(/^3 transactions from a queued receipt were imported/);
        expect(queue.updateImageStatus.calls.allArgs() as readonly unknown[]).toEqual([
          ['img_79', 'failed', 'Firestore down', 3],
        ]);
      });

      it('says the singular on the last try', async () => {
        queue.peekQueuedImage.and.resolveTo(queuedImage({ retryCount: MAX_RETRY_COUNT - 1 }));
        landSome(2, 1);

        dispatchImage('img_74');
        await waitFor(() => notifications.error.calls.any());

        expect(notifications.error.calls.mostRecent().args[0]).toBe(
          `1 transaction from a queued receipt was imported, but the receipt couldn't be finished after ${MAX_RETRY_COUNT} tries. Check it against the receipt and add what is missing.`,
        );
      });

      for (const [locale, staying, givenUp] of [
        [
          'ja',
          'キューの領収書は取引を2件取り込みましたが、最後まで完了できませんでした。もう一度試せるよう、キューに残ります。',
          'キューの領収書は取引を2件取り込みましたが、3回試しても最後まで完了できませんでした。領収書と見比べて、足りない取引を追加してください。',
        ],
        [
          'tc',
          '佇列中的收據已匯入 2 筆交易，但未能完成。它會留在佇列中，等待再試一次。',
          '佇列中的收據已匯入 2 筆交易，但試了 3 次仍未能完成。請對照收據，補上缺少的交易。',
        ],
      ] as const) {
        it(`says both sentences in ${locale}, each up for its second sentence`, async () => {
          translation.t.and.callFake(catalogTranslator(locale, { strict: true }));
          landSome(3, 2);

          dispatchImage('img_75');
          await waitFor(() => notifications.error.calls.count() === 1);
          queue.peekQueuedImage.and.resolveTo(queuedImage({ retryCount: MAX_RETRY_COUNT - 1 }));
          landSome(3, 2);
          dispatchImage('img_76');
          await waitFor(() => notifications.error.calls.count() === 2);

          expect(notifications.error.calls.allArgs()).toEqual([[staying, TWO_SENTENCES], [givenUp, TWO_SENTENCES]]);
        });
      }

      it('says the same when every row landed and the completed mark then throws', async () => {
        ai.processReceipt.and.resolveTo(processingResult([extracted(), extracted({ description: 'Kiosk' })]));
        queue.updateImageStatus.and.callFake(async (_id: string, status: string) => {
          if (status === 'completed') throw new Error('IDB down');
          return true;
        });

        dispatchImage('img_77');
        await waitFor(() => notifications.error.calls.any());

        expect(notifications.error.calls.allArgs()).toEqual([[
          '2 transactions from a queued receipt were imported, but the receipt couldn\'t be finished. It stays in the queue for another try.',
          TWO_SENTENCES,
        ]]);
        expect(notifications.success).not.toHaveBeenCalled();
      });

      it('keeps the plain sentence when no row landed', async () => {
        landSome(2, 0);

        dispatchImage('img_78');
        await waitFor(() => notifications.error.calls.any());

        expect(notifications.error.calls.allArgs()).toEqual([[NOT_IMPORTED, TWO_SENTENCES]]);
      });

      it('says nothing of the rows that landed to another account, once the owner has gone', async () => {
        landSome(2, 1);
        queue.updateImageStatus.and.callFake(async () => {
          userId.set('user-b');
          return true;
        });

        dispatchImage('img_79');
        await waitFor(() => queue.updateImageStatus.calls.any());
        await settle();

        expect(notifications.error).not.toHaveBeenCalled();
      });
    });

    it('leaves a receipt that lands beside one that fails to raise its own notice', async () => {
      queue.peekQueuedImage.and.callFake(async (id: string) => queuedImage({ id, fileName: `${id}.jpg` }));
      ai.processReceipt.and.callFake(async (file: File) =>
        processingResult(file.name === 'img_47.jpg' ? [] : [extracted()]),
      );

      dispatchImage('img_47');
      dispatchImage('img_48');
      await waitFor(() => notifications.error.calls.any() && notifications.success.calls.any());

      expect(notifications.error).toHaveBeenCalledOnceWith(NOT_IMPORTED, TWO_SENTENCES);
      expect(notifications.success).toHaveBeenCalledOnceWith('1 transaction imported');
    });
  });

  describe('account ownership', () => {
    it('does not write a queued image belonging to another account', async () => {
      queue.peekQueuedImage.and.resolveTo(queuedImage({ userId: 'user-a' }));
      userId.set('user-b');

      dispatchImage('img_1');
      await waitFor(() => queue.updateImageStatus.calls.any());

      expect(queue.updateImageStatus.calls.allArgs()).toEqual([['img_1', 'pending']]);
      expect(attempts.service.begin).not.toHaveBeenCalled();
      expect(ai.processReceipt).not.toHaveBeenCalled();
      expect(transactions.addTransaction).not.toHaveBeenCalled();
    });

    it('hands the entry back pending when another account signs in during the wait', async () => {
      let settle!: (ready: boolean) => void;
      ai.cloudProvidersReady.and.returnValue(new Promise<boolean>((resolve) => { settle = resolve; }));
      ai.processReceipt.and.resolveTo(processingResult([extracted()]));

      dispatchImage('img_1');
      await waitFor(() => queue.peekQueuedImage.calls.any());
      await new Promise((r) => setTimeout(r, 25));

      userId.set('user-b');
      settle(true);
      await waitFor(() => queue.updateImageStatus.calls.any());

      expect(ai.cloudProvidersReady)
        .withContext('the wait was reached, so the first owner check passed and the pending write is the check after the wait')
        .toHaveBeenCalledTimes(1);
      expect(queue.updateImageStatus.calls.allArgs()).toEqual([['img_1', 'pending']]);
      expect(attempts.service.begin).not.toHaveBeenCalled();
      expect(ai.processReceipt).not.toHaveBeenCalled();
      expect(transactions.addTransaction).not.toHaveBeenCalled();
    });

    it('processes a queued image for the account that captured it', async () => {
      queue.peekQueuedImage.and.resolveTo(queuedImage({ userId: 'user-a' }));
      ai.processReceipt.and.resolveTo(processingResult([extracted()]));
      userId.set('user-a');

      dispatchImage('img_1');
      await waitFor(() => queue.updateImageStatus.calls.any());

      expect(transactions.addTransaction).toHaveBeenCalled();
      expect(queue.updateImageStatus).toHaveBeenCalledWith('img_1', 'completed');
    });

    describe('asked again once the read has answered, before anything is written', () => {
      /** A read held open until the case lets it answer one row. */
      function holdRead(): () => void {
        let answer!: () => void;
        ai.processReceipt.and.returnValue(
          new Promise((resolve) => { answer = () => resolve(processingResult([extracted()])); }),
        );
        return () => answer();
      }

      const LEFT = [
        ['another account signed in', 'user-b'],
        ['the owner signed out', null],
      ] as const;

      for (const [what, signedIn] of LEFT) {
        it(`hands the entry back pending, with no row, no photo, no notice and no try spent, when ${what} during the read`, async () => {
          const answer = holdRead();

          dispatchImage('img_1');
          await waitFor(() => ai.processReceipt.calls.any());
          userId.set(signedIn);
          answer();
          await waitFor(() => queue.updateImageStatus.calls.any());
          await new Promise((r) => setTimeout(r, 25));

          expect(queue.updateImageStatus.calls.allArgs())
            .withContext('pending, which spends no try, and never failed or completed')
            .toEqual([['img_1', 'pending']]);
          expect(transactions.hasTransaction).withContext('the ledger, asked nothing').not.toHaveBeenCalled();
          expect(transactions.addTransaction).withContext('rows, and the photo that travels with them').not.toHaveBeenCalled();
          expect(notifications.success).not.toHaveBeenCalled();
          expect(notifications.info).not.toHaveBeenCalled();
          expect(notifications.error).not.toHaveBeenCalled();
        });
      }

      it('writes the rows and raises the notice as before while the owner is still signed in', async () => {
        const answer = holdRead();

        dispatchImage('img_1');
        await waitFor(() => ai.processReceipt.calls.any());
        answer();
        await waitFor(() => queue.updateImageStatus.calls.any());

        expect(transactions.addTransaction).toHaveBeenCalledTimes(1);
        expect(queue.updateImageStatus.calls.allArgs()).toEqual([['img_1', 'completed']]);
        expect(notifications.success).toHaveBeenCalledOnceWith('settings.transactionsImported');
      });
    });

    describe('asked again before each row, before the photo, before the completed mark and before the notice', () => {
      const LEFT = [
        ['another account signed in', 'user-b'],
        ['the owner signed out', null],
      ] as const;

      /** `landed` is how many rows the try had seen in the ledger when it handed back, written with the hand-back. */
      function expectHandedBack(landed = 0): void {
        expect(queue.updateImageStatus.calls.allArgs() as readonly unknown[])
          .withContext('pending, which spends no try, and never failed or completed')
          .toEqual([landed > 0 ? ['img_1', 'pending', undefined, landed] : ['img_1', 'pending']]);
        expect(attempts.handle.succeeded).withContext('no record of a read filed under the next account').not.toHaveBeenCalled();
        expect(attempts.handle.failed).not.toHaveBeenCalled();
        expect(notifications.success).not.toHaveBeenCalled();
        expect(notifications.info).not.toHaveBeenCalled();
        expect(notifications.error).not.toHaveBeenCalled();
      }

      for (const [what, signedIn] of LEFT) {
        it(`writes no further row and no photo, says nothing and hands the entry back pending when ${what} after the first row landed`, async () => {
          ai.processReceipt.and.resolveTo(processingResult([
            extracted({ description: 'first', imageIndex: 0, receiptId: 0 }),
            extracted({ description: 'second', imageIndex: 0, receiptId: 1 }),
            extracted({ description: 'third', imageIndex: 0, receiptId: 2 }),
          ]));
          transactions.addTransaction.and.callFake(async () => {
            userId.set(signedIn);
            return 'new-id';
          });

          dispatchImage('img_1');
          await waitFor(() => queue.updateImageStatus.calls.any());
          await new Promise((r) => setTimeout(r, 25));

          expect(transactions.addTransaction.calls.allArgs().map(([dto]) => dto.description))
            .withContext('the row that landed for its owner, and neither of the two after it')
            .toEqual(['first']);
          expect(transactions.addTransaction.calls.allArgs().filter(([dto]) => dto.receiptFiles?.length).length)
            .withContext('each row is a receipt of its own and would carry the photo: one upload, the owner\'s')
            .toBe(1);
          expect(transactions.hasTransaction)
            .withContext('the next account\'s ledger, asked nothing')
            .toHaveBeenCalledTimes(1);
          expectHandedBack(1);
        });
      }

      it('writes no row when the account changes while the ledger is asked whether the row is there', async () => {
        ai.processReceipt.and.resolveTo(processingResult([extracted(), extracted()]));
        transactions.hasTransaction.and.callFake(async () => {
          userId.set('user-b');
          return false;
        });

        dispatchImage('img_1');
        await waitFor(() => queue.updateImageStatus.calls.any());
        await new Promise((r) => setTimeout(r, 25));

        expect(transactions.hasTransaction).toHaveBeenCalledTimes(1);
        expect(transactions.addTransaction).not.toHaveBeenCalled();
        expectHandedBack();
      });

      it('does not write the row bare when the account changes while its photo is refused', async () => {
        ai.processReceipt.and.resolveTo(processingResult([extracted()]));
        transactions.addTransaction.and.callFake(async () => {
          userId.set('user-b');
          throw new Error(RECEIPT_ATTACH_FAILED);
        });

        dispatchImage('img_1');
        await waitFor(() => queue.updateImageStatus.calls.any());
        await new Promise((r) => setTimeout(r, 25));

        expect(transactions.addTransaction)
          .withContext('the write that carried the photo, and no second one under the next account')
          .toHaveBeenCalledTimes(1);
        expectHandedBack();
      });

      it('hands the entry back pending and says nothing when the account changes as the last row lands', async () => {
        ai.processReceipt.and.resolveTo(processingResult([extracted()]));
        transactions.addTransaction.and.callFake(async () => {
          userId.set('user-b');
          return 'new-id';
        });

        dispatchImage('img_1');
        await waitFor(() => queue.updateImageStatus.calls.any());
        await new Promise((r) => setTimeout(r, 25));

        expect(transactions.addTransaction).toHaveBeenCalledTimes(1);
        expectHandedBack(1);
      });

      it('raises no notice when the account changes while the completed mark is written', async () => {
        ai.processReceipt.and.resolveTo(processingResult([extracted()]));
        queue.updateImageStatus.and.callFake(async () => {
          userId.set('user-b');
          return true;
        });

        dispatchImage('img_1');
        await waitFor(() => queue.updateImageStatus.calls.any());
        await new Promise((r) => setTimeout(r, 25));

        expect(queue.updateImageStatus.calls.allArgs()).toEqual([['img_1', 'completed']]);
        expect(notifications.success).not.toHaveBeenCalled();
        expect(notifications.info).not.toHaveBeenCalled();
        expect(notifications.error).not.toHaveBeenCalled();
      });

      for (const [what, signedIn] of LEFT) {
        it(`hands the entry back pending, with no try spent, no failure filed and no notice, when ${what} during a read that then throws`, async () => {
          let land!: () => void;
          const held = new Promise<void>((resolve) => { land = resolve; });
          ai.processReceipt.and.returnValue(held.then(() => { throw new Error('AI unavailable'); }));

          dispatchImage('img_1');
          await waitFor(() => ai.processReceipt.calls.any());
          userId.set(signedIn);
          land();
          await waitFor(() => queue.updateImageStatus.calls.any());
          await new Promise((r) => setTimeout(r, 25));

          expect(attempts.handle.failed).withContext('no failure record under whoever is signed in').not.toHaveBeenCalled();
          expect(attempts.handle.succeeded).not.toHaveBeenCalled();
          expect(queue.updateImageStatus.calls.allArgs() as readonly unknown[])
            .withContext('pending, which spends no try, and never the failed mark that spends one')
            .toEqual([['img_1', 'pending']]);
          expect(transactions.addTransaction).not.toHaveBeenCalled();
          expect(notifications.error).not.toHaveBeenCalled();
          expect(notifications.info).not.toHaveBeenCalled();
          expect(notifications.success).not.toHaveBeenCalled();
        });
      }

      it('files the failure of a read that throws while its owner is still signed in, and spends a try on it', async () => {
        const failure = new Error('AI unavailable');
        ai.processReceipt.and.rejectWith(failure);

        dispatchImage('img_1');
        await waitFor(() => queue.updateImageStatus.calls.any());
        await new Promise((r) => setTimeout(r, 25));

        expect(attempts.handle.failed).toHaveBeenCalledOnceWith(failure);
        expect(queue.updateImageStatus.calls.allArgs() as readonly unknown[])
          .withContext('the failed mark, which spends a try')
          .toEqual([['img_1', 'failed', 'AI unavailable']]);
        expect(notifications.error).toHaveBeenCalledTimes(1);
      });
    });
  });

  describe('a hand-back that throws', () => {
    const settle = () => new Promise((r) => setTimeout(r, 25));
    let logged: jasmine.Spy;

    beforeEach(() => {
      logged = spyOn(console, 'error');
    });

    /**
     * How many lines the drain itself logged. Any other line on
     * `console.error` fails the case: it is where zone.js sends a rejection
     * nobody caught, which the drain, never awaited, would leave.
     */
    function ownLines(): number {
      const lines = logged.calls.allArgs().map((args) => String(args[0]));
      expect(lines.filter((line) => !line.startsWith('[OfflineQueueProcessor]'))).toEqual([]);
      return lines.length;
    }

    function refuse(status: string): void {
      queue.updateImageStatus.and.callFake(async (_id: string, written: string) => {
        if (written === status) throw new Error('IDB down');
        return true;
      });
    }

    it('spends no try and says nothing when the providers are not up and the write back to pending throws', async () => {
      ai.cloudProvidersReady.and.resolveTo(false);
      refuse('pending');

      dispatchImage('img_60');
      await waitFor(() => queue.updateImageStatus.calls.any());
      await settle();

      expect(queue.updateImageStatus.calls.allArgs() as readonly unknown[])
        .withContext('the hand-back alone, and never the failed mark that spends a try')
        .toEqual([['img_60', 'pending']]);
      expect(notifications.error).not.toHaveBeenCalled();
      expect(attempts.service.begin).not.toHaveBeenCalled();
      expect(ownLines()).toEqual(1);
    });

    it('spends no try, files no failure and says nothing when the owner is back by the time the write back throws', async () => {
      let land!: () => void;
      const held = new Promise<void>((resolve) => { land = resolve; });
      ai.processReceipt.and.returnValue(held.then(() => processingResult([extracted()])));
      queue.updateImageStatus.and.callFake(async () => {
        userId.set('user-a');
        throw new Error('IDB down');
      });

      dispatchImage('img_61');
      await waitFor(() => ai.processReceipt.calls.any());
      userId.set(null);
      land();
      await waitFor(() => queue.updateImageStatus.calls.any());
      await settle();

      expect(queue.updateImageStatus.calls.allArgs() as readonly unknown[]).toEqual([['img_61', 'pending']]);
      expect(attempts.handle.failed).not.toHaveBeenCalled();
      expect(transactions.addTransaction).not.toHaveBeenCalled();
      expect(notifications.error).not.toHaveBeenCalled();
      expect(ownLines()).toEqual(1);
    });

    it('leaves no unhandled rejection when the owner left during a read that throws and the write back throws too', async () => {
      let land!: () => void;
      const held = new Promise<void>((resolve) => { land = resolve; });
      ai.processReceipt.and.returnValue(held.then(() => { throw new Error('AI unavailable'); }));
      refuse('pending');

      dispatchImage('img_62');
      await waitFor(() => ai.processReceipt.calls.any());
      userId.set(null);
      land();
      await waitFor(() => queue.updateImageStatus.calls.any());
      await settle();

      expect(queue.updateImageStatus.calls.allArgs() as readonly unknown[]).toEqual([['img_62', 'pending']]);
      expect(notifications.error).not.toHaveBeenCalled();
      expect(ownLines()).toEqual(1);
    });

    it('leaves no unhandled rejection and says nothing when the failed mark itself throws', async () => {
      ai.processReceipt.and.rejectWith(new Error('AI unavailable'));
      refuse('failed');

      dispatchImage('img_63');
      await waitFor(() => queue.updateImageStatus.calls.any());
      await settle();

      expect(queue.updateImageStatus.calls.allArgs() as readonly unknown[])
        .toEqual([['img_63', 'failed', 'AI unavailable']]);
      expect(notifications.error).not.toHaveBeenCalled();
      expect(ownLines()).toEqual(1);
    });
  });

  describe('an error that carries no message', () => {
    it('gives the failed mark a named reason, so the queue charges the try', async () => {
      ai.processReceipt.and.rejectWith(new Error(''));

      dispatchImage('img_64');
      await waitFor(() => queue.updateImageStatus.calls.any());

      expect(queue.updateImageStatus.calls.allArgs() as readonly unknown[])
        .toEqual([['img_64', 'failed', 'Unknown error']]);
    });
  });
});

describe('OfflineQueueProcessorService: a key saved while Sync Now drains', () => {
  let processor: OfflineQueueProcessorService;
  let queue: jasmine.SpyObj<OfflineQueueService>;
  let facade: jasmine.SpyObj<CloudLLMProviderService>;
  let providerKeys: jasmine.SpyObj<ProviderKeyService>;
  let keyStored: boolean;
  let armed: boolean;
  let landWrite: () => void;
  let userId: WritableSignal<string | null>;

  beforeEach(() => {
    queue = jasmine.createSpyObj<OfflineQueueService>('OfflineQueueService', [
      'peekQueuedImage',
      'updateImageStatus',
    ]);
    queue.updateImageStatus.and.resolveTo(true);
    queue.peekQueuedImage.and.callFake(async (id: string) => queuedImage({ id }));
    userId = signal<string | null>('user-a');

    const transactions = jasmine.createSpyObj<TransactionService>('TransactionService', [
      'addTransaction',
      'hasTransaction',
    ]);
    transactions.addTransaction.and.resolveTo('new-id');
    transactions.hasTransaction.and.resolveTo(false);
    const notifications = jasmine.createSpyObj<NotificationService>('NotificationService', [
      'success',
      'error',
      'info',
    ]);
    const translation = jasmine.createSpyObj<TranslationService>('TranslationService', ['t']);
    translation.t.and.callFake((key: string) => key);
    const attempts = attemptStub();
    const categories = signal([
      createCategory({ id: 'food', type: 'expense' }),
      createCategory({ id: 'employment_salary', type: 'income' }),
    ]);

    keyStored = false;
    armed = false;
    facade = jasmine.createSpyObj<CloudLLMProviderService>('CloudLLMProviderService', [
      'initializeProviders',
      'resetProviders',
      'setOpenAIModel',
      'setClaudeModel',
      'setOpenRouterModel',
    ]);
    facade.initializeProviders.and.callFake(async () => {
      armed = keyStored;
      return { keyReadFailed: false };
    });
    facade.resetProviders.and.resolveTo();

    providerKeys = jasmine.createSpyObj<ProviderKeyService>(
      'ProviderKeyService',
      ['setKey'],
      { loadFailed: signal(false) }
    );
    providerKeys.setKey.and.returnValue(
      new Promise<void>(resolve => {
        landWrite = () => {
          keyStored = true;
          resolve();
        };
      })
    );

    const vision = jasmine.createSpyObj<VisionOcrService>('VisionOcrService', [
      'detectEnvironment',
      'isAvailable',
      'recognizeText',
      'isMacEnvironment',
    ]);
    vision.isMacEnvironment.and.returnValue(false);
    const apple = jasmine.createSpyObj<AppleIntelligenceService>('AppleIntelligenceService', [
      'detectAvailability',
      'isModelAvailable',
      'parseReceiptText',
    ]);
    apple.isModelAvailable.and.returnValue(false);
    const native = jasmine.createSpyObj<NativeReceiptService>('NativeReceiptService', [
      'processImage',
      'processImages',
    ]);

    TestBed.configureTestingModule({
      providers: [
        OfflineQueueProcessorService,
        AIStrategyService,
        { provide: OfflineQueueService, useValue: queue },
        { provide: TransactionService, useValue: transactions },
        { provide: NotificationService, useValue: notifications },
        { provide: TranslationService, useValue: translation },
        { provide: AuthService, useValue: { userId, currentUser: signal(null) } },
        { provide: ReceiptAttemptService, useValue: attempts.service },
        { provide: CategoryService, useValue: categoryServiceDouble(categories) },
        { provide: CloudLLMProviderService, useValue: facade },
        { provide: ProviderKeyService, useValue: providerKeys },
        { provide: PwaService, useValue: { isOnline: () => true } },
        { provide: VisionOcrService, useValue: vision },
        { provide: AppleIntelligenceService, useValue: apple },
        { provide: NativeReceiptService, useValue: native },
      ],
    });
  });

  afterEach(() => {
    processor.ngOnDestroy();
  });

  /**
   * The real strategy and the drain over it, where the suite above hands in a
   * double: the drain's wait here is the strategy's own chain, over a façade
   * and a key write held by hand. Built by each case, so a case can leave no
   * task between the strategy's start-up and its own first step.
   */
  function start(): AIStrategyService {
    const strategy = TestBed.inject(AIStrategyService);
    processor = TestBed.inject(OfflineQueueProcessorService);
    spyOn(strategy, 'processReceipt').and.callFake(async () => {
      if (!armed) throw new Error('AI_CLOUD_UNAVAILABLE');
      return processingResult([extracted()]);
    });
    return strategy;
  }

  it('holds the photo until a key saved on a settled page is up', async () => {
    const strategy = start();
    await strategy.cloudProvidersReady();
    expect(armed).toBeFalse();

    const save = strategy.applyProviderKey('gemini', 'k');
    try {
      dispatchImage('img_1');
      await new Promise((r) => setTimeout(r, 25));

      expect(strategy.processReceipt).not.toHaveBeenCalled();
      expect(queue.updateImageStatus).not.toHaveBeenCalled();
    } finally {
      landWrite();
    }
    await save;
    await waitFor(() => queue.updateImageStatus.calls.any());

    expect(strategy.processReceipt).toHaveBeenCalledTimes(1);
    expect(queue.updateImageStatus.calls.allArgs()).toEqual([['img_1', 'completed']]);
  });

  it("holds the photo when the drain starts the account's first bring-up itself", async () => {
    const strategy = start();
    const save = strategy.applyProviderKey('gemini', 'k');
    try {
      dispatchImage('img_1');
      await new Promise((r) => setTimeout(r, 25));

      expect(strategy.processReceipt).not.toHaveBeenCalled();
      expect(queue.updateImageStatus).not.toHaveBeenCalled();
    } finally {
      landWrite();
    }
    await save;
    await waitFor(() => queue.updateImageStatus.calls.any());

    expect(strategy.processReceipt).toHaveBeenCalledTimes(1);
    expect(queue.updateImageStatus.calls.allArgs()).toEqual([['img_1', 'completed']]);
  });

  it('holds the photo until the providers are up when the account signs back in during a save it left behind', async () => {
    const strategy = start();
    await strategy.cloudProvidersReady();
    /**
     * The fake façade's copy of the real one's counter (ADR 0179): a bring-up
     * arms only when no newer bring-up or reset started while its read was out.
     * Each read is held in `reads`, and finds the key once the write has landed.
     */
    let generation = 0;
    const reads: (() => void)[] = [];
    facade.resetProviders.and.callFake(async () => {
      generation++;
      armed = false;
    });
    facade.initializeProviders.and.callFake(async () => {
      const mine = ++generation;
      await new Promise<void>(resolve => reads.push(resolve));
      if (mine === generation) armed = keyStored;
      return { keyReadFailed: false };
    });

    const save = strategy.applyProviderKey('gemini', 'k');
    try {
      userId.set(null);
      TestBed.tick();
      userId.set('user-a');
      TestBed.tick();
      dispatchImage('img_1');
      await new Promise((r) => setTimeout(r, 25));
      landWrite();
      await new Promise((r) => setTimeout(r, 25));
      expect(strategy.processReceipt).not.toHaveBeenCalled();
      reads[0]();
      await waitFor(() => queue.updateImageStatus.calls.any());
    } finally {
      landWrite();
      reads.forEach(read => read());
    }
    await save;

    expect(strategy.processReceipt).toHaveBeenCalledTimes(1);
    expect(queue.updateImageStatus.calls.allArgs()).toEqual([['img_1', 'completed']]);
  });

  it('hands the photo back pending, its retry unspent, when the account signs out during a save whose write is still out', async () => {
    const strategy = start();
    await strategy.cloudProvidersReady();

    const save = strategy.applyProviderKey('gemini', 'k');
    try {
      dispatchImage('img_1');
      await new Promise((r) => setTimeout(r, 25));
      expect(queue.updateImageStatus).not.toHaveBeenCalled();

      userId.set(null);
      TestBed.tick();
      await new Promise((r) => setTimeout(r, 25));

      expect(queue.updateImageStatus.calls.allArgs()).toEqual([['img_1', 'pending']]);
      expect(strategy.processReceipt).not.toHaveBeenCalled();
    } finally {
      landWrite();
    }
    await save;
    await new Promise((r) => setTimeout(r, 25));

    expect(queue.updateImageStatus.calls.allArgs()).toEqual([['img_1', 'pending']]);
    expect(strategy.processReceipt).not.toHaveBeenCalled();
    expect(armed).toBeFalse();
  });
});
