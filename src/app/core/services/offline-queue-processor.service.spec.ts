import { TestBed } from '@angular/core/testing';
import { Signal, WritableSignal, signal } from '@angular/core';
import { Router } from '@angular/router';
import { DRAIN_NOTICE_CAP_MS, OfflineQueueProcessorService } from './offline-queue-processor.service';
import { MAX_RETRY_COUNT, OfflineQueueService, QueuedImage, queueRowTxId } from './offline-queue.service';
import { AuthService } from './auth.service';
import { ClientGoneService } from './client-gone.service';
import { ClientShutDownError } from '../utils/firebase-error.utils';
import { AIStrategyService } from './ai-strategy.service';
import { INVALID_AMOUNT_ERROR, RECEIPT_ATTACH_FAILED, RECEIPT_IMAGE_LIMIT_ERROR, SaveLandedError, TransactionService } from './transaction.service';
import { ActionNotice, NOTICE_MS_PER_EXTRA_SENTENCE, NOTIFICATION_DURATION_MS, NotificationService } from './notification.service';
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
import { echoKey } from './testing/translation-stub';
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

/**
 * What the drain's notice asks the queue before it says a receipt stays there:
 * how many entries wait or failed, how many are being read, and whether the
 * database is closed, when both counts read 0 over entries still on disk.
 */
function queueCounts() {
  return { pendingCount: signal(1), readingCount: signal(0), closedForUpgrade: signal(false) };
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
  let counts: ReturnType<typeof queueCounts>;
  let ai: jasmine.SpyObj<AIStrategyService>;
  let transactions: jasmine.SpyObj<TransactionService>;
  let notifications: jasmine.SpyObj<NotificationService>;
  let actionNotice: jasmine.SpyObj<ActionNotice>;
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

    counts = queueCounts();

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
      'withAction',
    ]);
    actionNotice = jasmine.createSpyObj<ActionNotice>('ActionNotice', ['onAction', 'afterDismissed', 'onHold', 'dismiss']);
    notifications.withAction.and.returnValue(actionNotice);
    translation = jasmine.createSpyObj<TranslationService>('TranslationService', ['t']);
    translation.t.and.callFake(echoKey);
    attempts = attemptStub();
    categories = signal([
      createCategory({ id: 'food', type: 'expense' }),
      createCategory({ id: 'employment_salary', type: 'income' }),
    ]);

    TestBed.configureTestingModule({
      providers: [
        OfflineQueueProcessorService,
        { provide: OfflineQueueService, useValue: Object.assign(queue, counts) },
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
      expect(notifications.success).toHaveBeenCalledWith('settings.transactionsImported.');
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
        'import.drainedReceiptsStay.', { durationMs: NOTIFICATION_DURATION_MS.error },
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
        'settings.transactionsImported. import.drainedReceiptsPartlyStay.',
        { durationMs: NOTIFICATION_DURATION_MS.error + NOTICE_MS_PER_EXTRA_SENTENCE },
      );
      expect(translation.t).toHaveBeenCalledWith('settings.transactionsImported', { count: 1 });
      expect(translation.t).toHaveBeenCalledWith('import.drainedReceiptsPartlyStay', { count: 1 });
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
      expect(translation.t).toHaveBeenCalledWith('settings.transactionsImported', { count: 1 });
      expect(translation.t).toHaveBeenCalledWith('import.importPhotosFailed', { count: 1 });
      expect(translation.t).not.toHaveBeenCalledWith('settings.transactionsImportedPartial', jasmine.anything());
      expect(notifications.info).toHaveBeenCalledOnceWith(
        'settings.transactionsImported. import.importPhotosFailed.', jasmine.anything(),
      );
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
        'settings.transactionsImportedPartial', { count: 1, skipped: 1 },
      );
      expect(translation.t).toHaveBeenCalledWith('import.importPhotosFailed', { count: 1 });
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
        'settings.transactionsImportedPartial', { count: 1, skipped: 1 },
      );
      expect(translation.t).toHaveBeenCalledWith('import.drainedPhotosNoRow', { count: 1 });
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
        'import.drainedReceiptsStay.', { durationMs: NOTIFICATION_DURATION_MS.error },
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
      expect(notifications.info).toHaveBeenCalledOnceWith(
        'settings.transactionsImportedPartial.', { durationMs: NOTIFICATION_DURATION_MS.info },
      );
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
        'import.drainedReceiptsStay.', { durationMs: NOTIFICATION_DURATION_MS.error },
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

    describe('on a client known gone (#675)', () => {
      const clientGoes = () => TestBed.inject(ClientGoneService).mark();
      const said = (): string[] => [
        ...notifications.error.calls.allArgs(),
        ...notifications.info.calls.allArgs(),
        ...notifications.success.calls.allArgs(),
        ...notifications.withAction.calls.allArgs()
      ].map(([message]) => message);

      it('hands every entry back unread, no try spent and nothing said', async () => {
        clientGoes();

        dispatchImage('img_1');
        dispatchImage('img_2');
        await waitFor(() => queue.updateImageStatus.calls.count() === 2);
        await new Promise(resolve => setTimeout(resolve));

        expect(queue.updateImageStatus.calls.allArgs()).toEqual([['img_1', 'pending'], ['img_2', 'pending']]);
        expect(ai.cloudProvidersReady).not.toHaveBeenCalled();
        expect(ai.processReceipt).not.toHaveBeenCalled();
        expect(attempts.service.begin).not.toHaveBeenCalled();
        expect(said()).toEqual([]);
      });

      it('hands back an entry whose client went while its providers were awaited', async () => {
        ai.cloudProvidersReady.and.callFake(async () => {
          clientGoes();
          return true;
        });

        dispatchImage('img_1');
        await waitFor(() => queue.updateImageStatus.calls.any());

        expect(queue.updateImageStatus.calls.allArgs()).toEqual([['img_1', 'pending']]);
        expect(ai.processReceipt).not.toHaveBeenCalled();
      });

      it('hands back an entry whose client went while it was read, no row sent, and settles its attempt with nothing', async () => {
        ai.processReceipt.and.callFake(async () => {
          clientGoes();
          return processingResult([extracted()]);
        });
        transactions.hasTransaction.and.rejectWith(new ClientShutDownError());

        dispatchImage('img_1');
        await waitFor(() => queue.updateImageStatus.calls.any());
        await new Promise(resolve => setTimeout(resolve));

        expect(queue.updateImageStatus.calls.allArgs()).toEqual([['img_1', 'pending']]);
        expect(transactions.addTransaction).not.toHaveBeenCalled();
        expect(attempts.handle.failed).not.toHaveBeenCalled();
        expect(attempts.handle.succeeded).not.toHaveBeenCalled();
        expect(said()).toEqual([]);
      });

      it('hands back an entry whose client went between two rows, with the count of the row that landed', async () => {
        ai.processReceipt.and.resolveTo(processingResult([extracted(), extracted({ description: 'Kiosk' })]));
        transactions.addTransaction.and.callFake(async () => {
          clientGoes();
          transactions.hasTransaction.and.rejectWith(new ClientShutDownError());
          return 'new-id';
        });

        dispatchImage('img_1');
        await waitFor(() => queue.updateImageStatus.calls.any());
        await new Promise(resolve => setTimeout(resolve));

        expect(queue.updateImageStatus.calls.allArgs()).toEqual([['img_1', 'pending', undefined, 1]]);
        expect(said()).toEqual([]);
      });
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

  describe('one notice a pass', () => {
    const settle = () => new Promise((r) => setTimeout(r, 25));

    /** A refund whose type alone the reader doubted. */
    function doubtedRefund(overrides: Partial<ProcessedTransaction> = {}): ProcessedTransaction {
      return extracted({
        description: 'Harbour Supplies', amount: 120.5, currency: 'USD', type: 'income',
        source: 'native', categoryAttempted: false,
        fieldConfidence: { amount: 0.8, date: 0.9, type: 0.5 },
        ...overrides,
      });
    }

    /** Every notice raised, in the order raised within its tone, by the tone that raised it. */
    function raised(): Record<'info' | 'success' | 'error' | 'withAction', string[]> {
      const words = (spy: jasmine.Spy): string[] => spy.calls.allArgs().map(([message]) => message as string);
      return {
        info: words(notifications.info),
        success: words(notifications.success),
        error: words(notifications.error),
        withAction: words(notifications.withAction),
      };
    }

    const NOTHING = { info: [], success: [], error: [], withAction: [] };

    const noticeCount = (): number => Object.values(raised()).flat().length;

    /**
     * Holds every read open under the photo's own name until the case answers
     * it: with the rows it read, or with the error it threw.
     */
    function heldReads(): (id: string, answer: ProcessedTransaction[] | Error) => void {
      const answers = new Map<string, (answer: ProcessedTransaction[] | Error) => void>();
      queue.peekQueuedImage.and.callFake(async (id: string) => queuedImage({ id, fileName: id }));
      ai.processReceipt.and.callFake((file: File) => new Promise((resolve, reject) => {
        answers.set(file.name, (answer) =>
          answer instanceof Error ? reject(answer) : resolve(processingResult(answer)));
      }));
      return (id, answer) => {
        const land = answers.get(id);
        if (!land) throw new Error(`no read of ${id} is out`);
        land(answer);
      };
    }

    const readsOut = (count: number) => () => ai.processReceipt.calls.count() === count;

    beforeEach(() => {
      translation.t.and.callFake(catalogTranslator('en', { strict: true }));
    });

    it('says nothing while a receipt of the pass is still being read, then one notice for the two', async () => {
      const answer = heldReads();

      dispatchImage('img_36');
      dispatchImage('img_37');
      await waitFor(readsOut(2));
      answer('img_36', [doubtedRefund()]);
      await waitFor(() => queue.updateImageStatus.calls.any());
      await settle();
      expect(raised()).withContext('with the second read still out').toEqual(NOTHING);

      answer('img_37', [extracted(), extracted({ description: 'Kiosk' })]);
      await waitFor(() => noticeCount() > 0);
      await settle();

      expect(queue.updateImageStatus.calls.allArgs()).toEqual([['img_36', 'completed'], ['img_37', 'completed']]);
      expect(raised()).toEqual({ ...NOTHING, withAction: ['3 transactions imported. 1 row needs a second look.'] });
    });

    it('waits for a receipt handed over beside it whose entry has not been read out of the queue yet', async () => {
      let peeked!: () => void;
      const held = new Promise<void>((resolve) => { peeked = resolve; });
      queue.peekQueuedImage.and.callFake(async (id: string) => {
        if (id === 'img_37') await held;
        return queuedImage({ id });
      });
      ai.processReceipt.and.resolveTo(processingResult([extracted()]));

      dispatchImage('img_36');
      dispatchImage('img_37');
      await waitFor(() => queue.updateImageStatus.calls.any());
      await settle();
      expect(raised()).withContext('with the second entry not read yet').toEqual(NOTHING);

      peeked();
      await waitFor(() => noticeCount() > 0);

      expect(raised()).toEqual({ ...NOTHING, success: ['2 transactions imported.'] });
    });

    it('says only how many it imported, as a success, when no receipt of the pass failed and no row was doubted', async () => {
      ai.processReceipt.and.resolveTo(processingResult([
        extracted({ type: 'income', fieldConfidence: { amount: 0.8, date: 0.9, type: 0.9 } }),
        extracted({ description: 'Kiosk', fieldConfidence: { type: VERIFY_FIELD_THRESHOLD, amount: VERIFY_FIELD_THRESHOLD } }),
        extracted({ description: 'Bakery' }),
      ]));

      dispatchImage('img_32');
      dispatchImage('img_33');
      await waitFor(() => noticeCount() > 0);
      await settle();

      expect(notifications.success).toHaveBeenCalledOnceWith('6 transactions imported.');
      expect(noticeCount()).toBe(1);
    });

    /** The ledger refusing the photo of each row named here with the error given, or the row itself where the error is its amount's. */
    function refuse(errors: Record<string, string>): void {
      transactions.addTransaction.and.callFake((dto) => {
        const error = errors[dto.description];
        return error && (dto.receiptFiles || error === INVALID_AMOUNT_ERROR)
          ? Promise.reject(new Error(error))
          : Promise.resolve('new-id');
      });
    }

    for (const [locale, sentence] of [
      ['en', '2 transactions imported. The transactions were saved, but 2 receipt photos were not attached — image storage limit reached.'],
      ['ja', '2件の取引をインポートしました。取引は保存されましたが、画像の保存上限に達したため、レシート写真2枚は添付されませんでした。'],
      ['tc', '已匯入 2 筆交易。交易已儲存，但已達圖片儲存上限，2 張收據照片未附加。'],
    ] as const) {
      it(`says photos past the image limit as photos, no transaction skipped, up for its second sentence, in ${locale}`, async () => {
        translation.t.and.callFake(catalogTranslator(locale, { strict: true }));
        refuse({ Konbini: RECEIPT_IMAGE_LIMIT_ERROR });
        ai.processReceipt.and.resolveTo(processingResult([extracted()]));

        dispatchImage('img_30');
        dispatchImage('img_31');
        await waitFor(() => noticeCount() > 0);

        expect(raised()).toEqual({ ...NOTHING, info: [sentence] });
        expect(notifications.info).toHaveBeenCalledOnceWith(
          sentence, { durationMs: NOTIFICATION_DURATION_MS.info + NOTICE_MS_PER_EXTRA_SENTENCE },
        );
      });
    }

    it('says each way a photo was lost beside the rows skipped, before the rows to check', async () => {
      const answer = heldReads();
      refuse({ Limit: RECEIPT_IMAGE_LIMIT_ERROR, Upload: RECEIPT_ATTACH_FAILED, Unreadable: INVALID_AMOUNT_ERROR });
      for (const id of ['img_30', 'img_31', 'img_32']) dispatchImage(id);
      await waitFor(readsOut(3));
      answer('img_30', [doubtedRefund({ description: 'Limit' })]);
      answer('img_31', [extracted({ description: 'Upload' })]);
      answer('img_32', [
        extracted({ imageIndex: 0, receiptId: 1, description: 'Unreadable' }),
        extracted({ imageIndex: 0, receiptId: 2, description: 'Bakery' }),
      ]);
      await waitFor(() => noticeCount() > 0);

      expect(raised()).toEqual({
        ...NOTHING,
        withAction: ['3 transactions imported, 1 skipped. '
          + 'The transactions were saved, but 1 receipt photo was not attached — image storage limit reached. '
          + 'The transactions were saved, but 1 receipt photo could not be uploaded. You can attach it from the transaction. '
          + '1 receipt photo was not attached, as its transaction was skipped. '
          + '1 row needs a second look.'],
      });
    });

    const doubts: readonly [string, () => ProcessedTransaction][] = [
      ['type of a refund', () => doubtedRefund()],
      ['type of an expense', () => extracted({ fieldConfidence: { amount: 0.9, date: 0.9, type: 0.5 } })],
      ['amount', () => extracted({ fieldConfidence: { amount: 0.3, date: 0.9, type: 0.9 } })],
      ['date', () => extracted({ fieldConfidence: { amount: 0.9, date: 0.3, type: 0.9 } })],
      ['date, which it could not read at all', () => extracted({ date: new Date(NaN) })],
      ['type, amount and date together, one row and not three', () =>
        doubtedRefund({ fieldConfidence: { amount: 0.3, date: 0.3, type: 0.3 } })],
    ];

    for (const [field, row] of doubts) {
      for (const [when, landedBefore] of [['written now', false], ['found in the ledger by a replay', true]] as const) {
        it(`counts a row ${when} whose reader doubted its ${field}`, async () => {
          transactions.hasTransaction.and.resolveTo(landedBefore);
          ai.processReceipt.and.resolveTo(processingResult([extracted({ description: 'Sure' }), row()]));

          dispatchImage('img_30');
          await waitFor(() => noticeCount() > 0);

          expect(transactions.addTransaction).toHaveBeenCalledTimes(landedBefore ? 0 : 2);
          expect(raised()).toEqual({ ...NOTHING, withAction: ['2 transactions imported. 1 row needs a second look.'] });
        });
      }
    }

    it('writes a doubted row without its grades', async () => {
      ai.processReceipt.and.resolveTo(processingResult([doubtedRefund()]));

      dispatchImage('img_30');
      await waitFor(() => noticeCount() > 0);

      expect('fieldConfidence' in transactions.addTransaction.calls.mostRecent().args[0]).toBeFalse();
    });

    it('counts no doubted row the ledger refused', async () => {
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

      expect(raised()).toEqual({ ...NOTHING, info: ['1 transaction imported, 1 skipped.'] });
    });

    it('adds the photos two receipts lost into the one count', async () => {
      ai.processReceipt.and.resolveTo(processingResult([doubtedRefund()]));
      transactions.addTransaction.and.callFake((dto) =>
        dto.receiptFiles ? Promise.reject(new Error(RECEIPT_ATTACH_FAILED)) : Promise.resolve('new-id'),
      );

      dispatchImage('img_34');
      dispatchImage('img_35');
      await waitFor(() => noticeCount() > 0);
      await settle();

      expect(raised()).toEqual({
        ...NOTHING, withAction: ['2 transactions imported. The transactions were saved, but 2 receipt photos could not be uploaded. You can attach them from the transaction. 2 rows need a second look.'],
      });
    });

    it('asks again in the notice of a replay that finds the doubted row already landed', async () => {
      ai.processReceipt.and.resolveTo(processingResult([doubtedRefund()]));

      dispatchImage('img_34');
      await waitFor(() => noticeCount() === 1);
      transactions.hasTransaction.and.resolveTo(true);
      dispatchImage('img_34');
      await waitFor(() => noticeCount() === 2);

      expect(transactions.addTransaction).toHaveBeenCalledTimes(1);
      const words = '1 transaction imported. 1 row needs a second look.';
      expect(raised()).toEqual({ ...NOTHING, withAction: [words, words] });
    });

    describe('over a doubted row that a later pass finds in the ledger', () => {
      const STAYS = '1 queued receipt was partly imported and couldn\'t be finished. It stays in the queue for another try.';
      const inLedger = new Set<string>();
      let refused: string | null;

      beforeEach(() => {
        inLedger.clear();
        refused = 'Kiosk';
        transactions.hasTransaction.and.callFake(async (id: string) => inLedger.has(id));
        transactions.addTransaction.and.callFake(async (dto, opts) => {
          if (dto.description === refused) throw new Error('Firestore down');
          inLedger.add(opts!.id!);
          return opts!.id!;
        });
        ai.processReceipt.and.resolveTo(processingResult([doubtedRefund(), extracted({ description: 'Kiosk' })]));
      });

      async function pass(id: string): Promise<void> {
        const before = noticeCount();
        dispatchImage(id);
        await waitFor(() => noticeCount() === before + 1);
      }

      it('asks about it once, in the pass that wrote it, however often the receipt then fails', async () => {
        await pass('img_34');
        await pass('img_34');

        expect(raised()).toEqual({
          ...NOTHING, error: [`1 transaction imported. 1 row needs a second look. ${STAYS}`, STAYS],
        });
      });

      it('asks again, with View, once the receipt lands, since the failure notice had nothing to press', async () => {
        await pass('img_34');
        refused = null;
        await pass('img_34');

        expect(raised()).toEqual({
          ...NOTHING,
          error: [`1 transaction imported. 1 row needs a second look. ${STAYS}`],
          withAction: ['2 transactions imported. 1 row needs a second look.'],
        });
      });

      it('counts one that is first doubted by a later read of a failing receipt', async () => {
        ai.processReceipt.and.resolveTo(processingResult([
          extracted({ description: 'Harbour Supplies' }), extracted({ description: 'Kiosk' }),
        ]));
        await pass('img_34');
        ai.processReceipt.and.resolveTo(processingResult([doubtedRefund(), extracted({ description: 'Kiosk' })]));
        await pass('img_34');

        expect(raised().error).toEqual([`1 transaction imported. ${STAYS}`, `1 row needs a second look. ${STAYS}`]);
      });

      it('asks about one that a try handed back for its owner had written and told nobody of', async () => {
        inLedger.add(await queueRowTxId({ id: 'img_34', rowSeed: undefined }, 0));
        await pass('img_34');

        expect(raised().error).toEqual([`1 row needs a second look. ${STAYS}`]);
      });
    });

    for (const [locale, message, view, announcement] of [
      [
        'en', '1 transaction imported. 1 row needs a second look.', 'View',
        '1 transaction imported. 1 row needs a second look. View opens it.',
      ],
      [
        'ja', '1件の取引をインポートしました。1件の取引は内容の確認が必要です。', '表示',
        '1件の取引をインポートしました。1件の取引は内容の確認が必要です。「表示」で開けます。',
      ],
      [
        'tc', '已匯入 1 筆交易。有 1 筆交易需要再確認。', '查看',
        '已匯入 1 筆交易。有 1 筆交易需要再確認。按「查看」即可開啟。',
      ],
    ] as const) {
      it(`carries View in ${locale}, stays up for its second sentence, and names the action to a screen reader`, async () => {
        translation.t.and.callFake(catalogTranslator(locale, { strict: true }));
        ai.processReceipt.and.resolveTo(processingResult([doubtedRefund()]));

        dispatchImage('img_31');
        await waitFor(() => noticeCount() > 0);

        expect(notifications.withAction).toHaveBeenCalledOnceWith(message, view, {
          durationMs: NOTIFICATION_DURATION_MS.info + NOTICE_MS_PER_EXTRA_SENTENCE,
          announcement,
        });
      });
    }

    for (const [locale, last] of [
      ['en', 'View opens the first of them.'],
      ['ja', '「表示」で最初の取引を開けます。'],
      ['tc', '按「查看」即可開啟第一筆。'],
    ] as const) {
      it(`tells a screen reader in ${locale} that View opens the first of several rows`, async () => {
        translation.t.and.callFake(catalogTranslator(locale, { strict: true }));
        ai.processReceipt.and.resolveTo(processingResult([doubtedRefund(), doubtedRefund()]));

        dispatchImage('img_31');
        await waitFor(() => noticeCount() > 0);

        expect(notifications.withAction.calls.mostRecent().args[2]?.announcement?.endsWith(last)).toBeTrue();
      });
    }

    describe('View', () => {
      let navigate: jasmine.Spy;
      let url: jasmine.Spy;

      const press = (): void => actionNotice.onAction.calls.mostRecent().args[0]();

      beforeEach(async () => {
        const router = TestBed.inject(Router);
        navigate = spyOn(router, 'navigate').and.resolveTo(true);
        url = spyOnProperty(router, 'url').and.returnValue('/dashboard');
        ai.processReceipt.and.resolveTo(
          processingResult([extracted(), doubtedRefund(), doubtedRefund({ description: 'Second doubt' })]),
        );
        dispatchImage('img_31');
        await waitFor(() => noticeCount() > 0);
      });

      it('opens the first doubted row on Transactions', async () => {
        press();

        expect(navigate).toHaveBeenCalledOnceWith(
          ['/transactions'], { queryParams: { tx: await queueRowTxId({ id: 'img_31', rowSeed: undefined }, 1) } },
        );
      });

      it('keeps the filters in the address of a Transactions page already open', async () => {
        url.and.returnValue('/transactions?type=income');

        press();

        expect(navigate).toHaveBeenCalledOnceWith(['/transactions'], {
          queryParams: { tx: await queueRowTxId({ id: 'img_31', rowSeed: undefined }, 1) },
          queryParamsHandling: 'merge',
          replaceUrl: true,
        });
      });

      it('opens nothing once another account has signed in, whose ledger holds no such row', () => {
        userId.set('user-b');

        press();

        expect(navigate).not.toHaveBeenCalled();
      });
    });

    it('is an error notice with nothing to press once any receipt of the pass failed, the rows to check and each way of failing folded in', async () => {
      const answer = heldReads();
      const entries: Record<string, Partial<QueuedImage>> = {
        spent: { retryCount: MAX_RETRY_COUNT - 1 },
        half: { landed: 1 },
        halfSpent: { retryCount: MAX_RETRY_COUNT - 1, landed: 2 },
      };
      queue.peekQueuedImage.and.callFake(async (id: string) => queuedImage({ id, fileName: id, ...entries[id] }));

      for (const id of ['lands', 'stays', 'spent', 'half', 'halfSpent']) dispatchImage(id);
      await waitFor(readsOut(5));
      answer('lands', [doubtedRefund()]);
      for (const id of ['stays', 'spent', 'half', 'halfSpent']) answer(id, new Error('AI unavailable'));
      await waitFor(() => noticeCount() > 0);
      await settle();

      expect(raised()).toEqual({
        ...NOTHING,
        error: [[
          '1 transaction imported.',
          '1 row needs a second look.',
          '2 queued receipts couldn\'t be fully imported. They stay in the queue for another try.',
          `1 queued receipt couldn't be imported after ${MAX_RETRY_COUNT} tries. Scan it again.`,
          `1 queued receipt was partly imported and couldn't be finished after ${MAX_RETRY_COUNT} tries. Check its transactions against the receipt and add what is missing.`,
        ].join(' ')],
      });
      expect(notifications.error.calls.mostRecent().args[1])
        .toEqual({ durationMs: NOTIFICATION_DURATION_MS.error + 7 * NOTICE_MS_PER_EXTRA_SENTENCE });
    });

    it('counts the doubted rows of a receipt that then failed', async () => {
      ai.processReceipt.and.resolveTo(processingResult([doubtedRefund(), extracted()]));
      transactions.addTransaction.and.callFake((dto) =>
        dto.description === 'Konbini' ? Promise.reject(new Error('Firestore down')) : Promise.resolve('new-id'),
      );

      dispatchImage('img_40');
      await waitFor(() => noticeCount() > 0);

      expect(raised().error[0]).toMatch(/^1 transaction imported\. 1 row needs a second look\. 1 queued receipt was partly imported/);
    });

    it('counts several failed receipts in the plural', async () => {
      ai.processReceipt.and.resolveTo(processingResult([]));

      dispatchImage('img_40');
      dispatchImage('img_41');
      await waitFor(() => noticeCount() > 0);
      await settle();

      expect(raised()).toEqual({
        ...NOTHING, error: ['2 queued receipts couldn\'t be imported. They stay in the queue for another try.'],
      });
    });

    const unsaid: readonly [string, (id: string) => Promise<QueuedImage | undefined>][] = [
      ['is gone from the queue', async () => undefined],
      ['cannot be read out of the queue', () => Promise.reject(new Error('IDB down'))],
      ['is another account\'s', async (id) => queuedImage({ id, userId: 'user-b' })],
    ];

    for (const [which, peek] of unsaid) {
      it(`is not held up by an entry of the pass that ${which}`, async () => {
        queue.peekQueuedImage.and.callFake((id: string) =>
          id === 'img_50' ? peek(id) : Promise.resolve(queuedImage({ id })));
        ai.processReceipt.and.resolveTo(processingResult([extracted()]));

        dispatchImage('img_50');
        dispatchImage('img_51');
        await waitFor(() => noticeCount() > 0);
        await settle();

        expect(raised()).toEqual({ ...NOTHING, success: ['1 transaction imported.'] });
      });
    }

    describe('whose receipts they were', () => {
      it('says nothing of a receipt that landed to an account that signed in before the pass ended', async () => {
        const answer = heldReads();

        dispatchImage('img_52');
        dispatchImage('img_53');
        await waitFor(readsOut(2));
        answer('img_52', [doubtedRefund()]);
        await waitFor(() => queue.updateImageStatus.calls.any());
        await settle();
        userId.set('user-b');
        answer('img_53', [extracted()]);
        await waitFor(() => queue.updateImageStatus.calls.count() === 2);
        await settle();

        expect(raised()).toEqual(NOTHING);
      });

      it('tells the account signed in of its own receipts alone, when two accounts\' receipts share the pass', async () => {
        const answer = heldReads();

        dispatchImage('img_54');
        dispatchImage('img_55');
        await waitFor(readsOut(2));
        answer('img_54', [doubtedRefund(), doubtedRefund()]);
        await waitFor(() => queue.updateImageStatus.calls.any());
        await settle();
        userId.set('user-b');
        queue.peekQueuedImage.and.callFake(async (id: string) => queuedImage({ id, fileName: id, userId: 'user-b' }));
        dispatchImage('img_56');
        await waitFor(readsOut(3));
        answer('img_56', [extracted()]);
        answer('img_55', [extracted()]);
        await waitFor(() => noticeCount() > 0);
        await settle();

        expect(raised()).toEqual({ ...NOTHING, success: ['1 transaction imported.'] });
      });
    });

    it('tells an account that left and came back before the pass ended of its own receipts', async () => {
      const answer = heldReads();

      dispatchImage('img_57');
      dispatchImage('img_58');
      await waitFor(readsOut(2));
      answer('img_57', [doubtedRefund()]);
      await waitFor(() => queue.updateImageStatus.calls.any());
      await settle();
      userId.set('user-b');
      await settle();
      userId.set('user-a');
      answer('img_58', [extracted()]);
      await waitFor(() => noticeCount() > 0);
      await settle();

      expect(raised()).toEqual({ ...NOTHING, withAction: ['2 transactions imported. 1 row needs a second look.'] });
    });

    describe('over a queue cleared while a read is out', () => {
      const STAYS = '1 queued receipt couldn\'t be imported. It stays in the queue for another try.';
      let answer: ReturnType<typeof heldReads>;
      let onDisk: boolean;

      beforeEach(() => {
        answer = heldReads();
        onDisk = true;
        queue.updateImageStatus.and.callFake(async () => onDisk);
        spyOn(console, 'warn');
      });

      const marks = (count: number) => () => queue.updateImageStatus.calls.count() === count;

      /** What Clear Queue leaves: no entry, so no mark lands and every count reads 0. */
      function clearQueue(): void {
        onDisk = false;
        counts.pendingCount.set(0);
        counts.readingCount.set(0);
      }

      /** Fails one receipt beside a read that is still out. */
      async function failsBesideAHeldRead(first: ProcessedTransaction[] | Error): Promise<void> {
        dispatchImage('fails');
        dispatchImage('held');
        await waitFor(readsOut(2));
        answer('fails', first);
        await waitFor(marks(1));
        await settle();
      }

      it('says nothing of a receipt that failed before the clear, when no row was written', async () => {
        await failsBesideAHeldRead(new Error('AI unavailable'));
        clearQueue();
        answer('held', new Error('AI unavailable'));
        await waitFor(marks(2));
        await settle();

        expect(raised()).toEqual(NOTHING);
      });

      it('says nothing of a receipt removed during its second try, whose first try failed', async () => {
        await failsBesideAHeldRead(new Error('AI unavailable'));
        dispatchImage('fails');
        await waitFor(readsOut(3));
        clearQueue();
        answer('fails', new Error('AI unavailable'));
        answer('held', new Error('AI unavailable'));
        await waitFor(marks(3));
        await settle();

        expect(raised()).toEqual(NOTHING);
      });

      it('says only the row that was written, of a receipt left half imported', async () => {
        transactions.addTransaction.and.callFake((dto) =>
          dto.description === 'Kiosk' ? Promise.reject(new Error('Firestore down')) : Promise.resolve('new-id'));
        await failsBesideAHeldRead([extracted(), extracted({ description: 'Kiosk' })]);
        clearQueue();
        answer('held', new Error('AI unavailable'));
        await waitFor(marks(2));
        await settle();

        expect(raised()).toEqual({ ...NOTHING, success: ['1 transaction imported.'] });
      });

      it('still says the receipt stays when the counts read 0 because the queue closed for an upgrade, its entries still on disk', async () => {
        await failsBesideAHeldRead(new Error('AI unavailable'));
        clearQueue();
        counts.closedForUpgrade.set(true);
        answer('held', new Error('AI unavailable'));
        await waitFor(marks(2));
        await settle();

        expect(raised()).toEqual({ ...NOTHING, error: [STAYS] });
      });

      it('still says the receipt stays while the only entry counted is one being read', async () => {
        await failsBesideAHeldRead(new Error('AI unavailable'));
        counts.pendingCount.set(0);
        counts.readingCount.set(1);
        answer('held', [extracted()]);
        await waitFor(marks(2));
        await settle();

        expect(raised()).toEqual({ ...NOTHING, error: [`1 transaction imported. ${STAYS}`] });
      });
    });

    describe('while a read hangs', () => {
      let answer: ReturnType<typeof heldReads>;

      beforeEach(() => {
        jasmine.clock().install();
        answer = heldReads();
      });

      afterEach(() => {
        jasmine.clock().uninstall();
      });

      const marks = (count: number) => () => queue.updateImageStatus.calls.count() === count;

      /** Lets what has been answered run to its end, on microtasks alone. */
      async function drained(): Promise<void> {
        for (let i = 0; i < 100; i++) await Promise.resolve();
      }

      it(`says what has landed so far once the pass has been open ${DRAIN_NOTICE_CAP_MS} ms, and closes with a notice of its own for a result that comes later`, async () => {
        dispatchImage('lands');
        dispatchImage('hangs');
        await waitForFrozenClock(readsOut(2));
        answer('lands', [doubtedRefund()]);
        await waitForFrozenClock(marks(1));
        await drained();

        jasmine.clock().tick(DRAIN_NOTICE_CAP_MS - 1);
        expect(raised()).withContext('just before the cap').toEqual(NOTHING);
        jasmine.clock().tick(1);
        const first = ['1 transaction imported. 1 row needs a second look.'];
        expect(raised()).withContext('at the cap').toEqual({ ...NOTHING, withAction: first });

        answer('hangs', [extracted(), extracted()]);
        await waitForFrozenClock(marks(2));
        await drained();
        expect(raised()).withContext('the late result').toEqual({ ...NOTHING, withAction: first, success: ['2 transactions imported.'] });

        jasmine.clock().tick(2 * DRAIN_NOTICE_CAP_MS);
        expect(noticeCount()).withContext('and nothing after it').toBe(2);
      });

      it('says nothing at the cap while nothing has landed, and one notice for the late result', async () => {
        dispatchImage('hangs');
        await waitForFrozenClock(readsOut(1));

        jasmine.clock().tick(DRAIN_NOTICE_CAP_MS);
        expect(raised()).toEqual(NOTHING);

        answer('hangs', new Error('AI unavailable'));
        await waitForFrozenClock(marks(1));
        await drained();
        expect(raised().error.length).toBe(1);
        expect(noticeCount()).toBe(1);
      });

      it('says a late result within another cap when a read beside it never answers', async () => {
        dispatchImage('hangs');
        dispatchImage('late');
        await waitForFrozenClock(readsOut(2));
        jasmine.clock().tick(DRAIN_NOTICE_CAP_MS);

        answer('late', [extracted()]);
        await waitForFrozenClock(marks(1));
        await drained();
        expect(raised()).withContext('as it lands').toEqual(NOTHING);
        jasmine.clock().tick(DRAIN_NOTICE_CAP_MS);

        expect(raised()).toEqual({ ...NOTHING, success: ['1 transaction imported.'] });
      });

      it('takes the receipts of a second sync into the open pass', async () => {
        dispatchImage('hangs');
        await waitForFrozenClock(readsOut(1));
        dispatchImage('second');
        await waitForFrozenClock(readsOut(2));
        answer('second', [extracted()]);
        await waitForFrozenClock(marks(1));
        await drained();
        expect(raised()).withContext('the second sync\'s receipt landed, the first\'s read still out').toEqual(NOTHING);

        answer('hangs', [extracted()]);
        await waitForFrozenClock(marks(2));
        await drained();

        expect(raised()).toEqual({ ...NOTHING, success: ['2 transactions imported.'] });
      });

      describe('and a second sync hands a receipt that failed over again', () => {
        const inLedger = new Set<string>();

        beforeEach(() => {
          inLedger.clear();
          transactions.hasTransaction.and.callFake(async (id: string) => inLedger.has(id));
          transactions.addTransaction.and.callFake(async (_dto, opts) => {
            inLedger.add(opts!.id!);
            return opts!.id!;
          });
        });

        /** Refuses the row of this name with a network error, once. */
        function refuseOnce(description: string): void {
          const write = transactions.addTransaction.and.callFake.bind(transactions.addTransaction.and);
          write(async (dto, opts) => {
            if (dto.description === description) {
              write(async (_dto, again) => {
                inLedger.add(again!.id!);
                return again!.id!;
              });
              throw new Error('Firestore down');
            }
            inLedger.add(opts!.id!);
            return opts!.id!;
          });
        }

        /** Answers the receipt's first try and hands it over again beside a read that is still out. */
        async function triedTwice(first: ProcessedTransaction[] | Error, second: ProcessedTransaction[] | Error): Promise<void> {
          dispatchImage('again');
          dispatchImage('hangs');
          await waitForFrozenClock(readsOut(2));
          answer('again', first);
          await waitForFrozenClock(marks(1));
          await drained();
          dispatchImage('again');
          await waitForFrozenClock(readsOut(3));
          answer('again', second);
          await waitForFrozenClock(marks(2));
          await drained();
          expect(raised()).withContext('with the other read still out').toEqual(NOTHING);
          jasmine.clock().tick(DRAIN_NOTICE_CAP_MS);
        }

        it('says nothing of the first failure once the second try lands, and keeps View for its doubted row', async () => {
          await triedTwice(new Error('AI unavailable'), [doubtedRefund()]);

          expect(raised()).toEqual({ ...NOTHING, withAction: ['1 transaction imported. 1 row needs a second look.'] });
        });

        it('counts it as one receipt when it fails both times', async () => {
          await triedTwice(new Error('AI unavailable'), new Error('AI unavailable'));

          expect(raised()).toEqual({
            ...NOTHING, error: ['1 queued receipt couldn\'t be imported. It stays in the queue for another try.'],
          });
        });

        it('says only the last failure when the second try spends the last one', async () => {
          let peeks = 0;
          queue.peekQueuedImage.and.callFake(async (id: string) => queuedImage({
            id, fileName: id, retryCount: id === 'again' && ++peeks > 1 ? MAX_RETRY_COUNT - 1 : MAX_RETRY_COUNT - 2,
          }));

          await triedTwice(new Error('AI unavailable'), new Error('AI unavailable'));

          expect(raised()).toEqual({
            ...NOTHING, error: [`1 queued receipt couldn't be imported after ${MAX_RETRY_COUNT} tries. Scan it again.`],
          });
        });

        it('counts each row once when the first try lands one of two and the second finishes', async () => {
          refuseOnce('Kiosk');
          const rows = [extracted(), extracted({ description: 'Kiosk' })];

          await triedTwice(rows, rows);

          expect(raised()).toEqual({ ...NOTHING, success: ['2 transactions imported.'] });
        });

        it('counts a doubted row once when both tries read it', async () => {
          refuseOnce('Kiosk');
          const rows = [doubtedRefund(), extracted({ description: 'Kiosk' })];

          await triedTwice(rows, rows);

          expect(raised()).toEqual({ ...NOTHING, withAction: ['2 transactions imported. 1 row needs a second look.'] });
        });

        it('still counts the row the first try wrote, and its doubt, when the second reads nothing', async () => {
          queue.updateImageStatus.and.callFake(async (id, _status, _error, landed) => {
            queue.peekQueuedImage.and.callFake(async (asked: string) =>
              queuedImage({ id: asked, fileName: asked, ...(asked === id ? { landed } : {}) }));
            return true;
          });
          refuseOnce('Kiosk');

          await triedTwice([doubtedRefund(), extracted({ description: 'Kiosk' })], new Error('AI unavailable'));

          expect(raised()).toEqual({
            ...NOTHING,
            error: ['1 transaction imported. 1 row needs a second look. 1 queued receipt was partly imported and couldn\'t be finished. It stays in the queue for another try.'],
          });
        });
      });

      it('does not hold a sync begun after the cap for a read that still hangs', async () => {
        dispatchImage('hangs');
        await waitForFrozenClock(readsOut(1));
        jasmine.clock().tick(DRAIN_NOTICE_CAP_MS);

        dispatchImage('next');
        await waitForFrozenClock(readsOut(2));
        answer('next', [extracted()]);
        await waitForFrozenClock(marks(1));
        await drained();

        expect(raised()).toEqual({ ...NOTHING, success: ['1 transaction imported.'] });
      });

      it('leaves no cap running once every receipt has answered, nor once the service is gone', async () => {
        dispatchImage('lands');
        await waitForFrozenClock(readsOut(1));
        answer('lands', [extracted()]);
        await waitForFrozenClock(marks(1));
        await drained();
        dispatchImage('left');
        dispatchImage('hangs');
        await waitForFrozenClock(readsOut(3));
        answer('left', [extracted()]);
        await waitForFrozenClock(marks(2));
        await drained();
        processor.ngOnDestroy();

        jasmine.clock().tick(2 * DRAIN_NOTICE_CAP_MS);

        expect(raised()).toEqual({ ...NOTHING, success: ['1 transaction imported.'] });
      });
    });
  });

  describe('a receipt that could not be imported', () => {
    const NOT_IMPORTED = '1 queued receipt couldn\'t be imported. It stays in the queue for another try.';
    const GIVEN_UP = `1 queued receipt couldn't be imported after ${MAX_RETRY_COUNT} tries. Scan it again.`;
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
      ['ja', 'キューの領収書1件を取り込めませんでした。もう一度試せるよう、キューに残ります。'],
      ['tc', '佇列中的 1 張收據無法匯入。收據會留在佇列中，等待再試一次。'],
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
      ['ja', 'キューの領収書1件は3回試しても取り込めませんでした。もう一度スキャンしてください。'],
      ['tc', '佇列中的 1 張收據試了 3 次仍無法匯入。請重新掃描。'],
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
      const PARTLY_STAYS = '1 queued receipt was partly imported and couldn\'t be finished. It stays in the queue for another try.';
      const PARTLY_GIVEN_UP = `1 queued receipt was partly imported and couldn't be finished after ${MAX_RETRY_COUNT} tries. Check its transactions against the receipt and add what is missing.`;
      const THREE_SENTENCES = { durationMs: NOTIFICATION_DURATION_MS.error + 2 * NOTICE_MS_PER_EXTRA_SENTENCE };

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
          `1 transaction imported. ${PARTLY_STAYS}`,
          THREE_SENTENCES,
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
          `2 transactions imported. ${PARTLY_STAYS}`,
          THREE_SENTENCES,
        ]]);
      });

      it('counts no row an earlier try wrote among those imported, and still says the receipt is partly in', async () => {
        landSome(3, 0);
        transactions.hasTransaction.and.returnValues(Promise.resolve(true), Promise.resolve(true), Promise.resolve(false));

        dispatchImage('img_72');
        await waitFor(() => notifications.error.calls.any());

        expect(notifications.error.calls.mostRecent().args[0]).toBe(PARTLY_STAYS);
      });

      it('says what to do with the rest on the failure that spends the last try, and not to scan it again, which would write the landed rows twice', async () => {
        queue.peekQueuedImage.and.resolveTo(queuedImage({ retryCount: MAX_RETRY_COUNT - 1 }));
        landSome(3, 2);

        dispatchImage('img_73');
        await waitFor(() => notifications.error.calls.any());

        expect(notifications.error.calls.allArgs()).toEqual([[
          `2 transactions imported. ${PARTLY_GIVEN_UP}`,
          THREE_SENTENCES,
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

        expect(notifications.error.calls.allArgs()).toEqual([[PARTLY_GIVEN_UP, TWO_SENTENCES]]);
        expect(queue.updateImageStatus.calls.allArgs() as readonly unknown[]).toEqual([
          ['img_76', 'failed', 'The reader is down', 2],
        ]);
      });

      it('on a last try whose read finds nothing, after an earlier try landed two rows, says to check them and not to scan again', async () => {
        queue.peekQueuedImage.and.resolveTo(queuedImage({ retryCount: MAX_RETRY_COUNT - 1, landed: 2 }));
        ai.processReceipt.and.resolveTo(processingResult([]));

        dispatchImage('img_77');
        await waitFor(() => notifications.error.calls.any());

        expect(notifications.error.calls.allArgs()).toEqual([[PARTLY_GIVEN_UP, TWO_SENTENCES]]);
        expect(queue.updateImageStatus.calls.allArgs() as readonly unknown[]).toEqual([
          ['img_77', 'failed', 'No transaction could be read from this receipt', 2],
        ]);
      });

      it('on a middle try whose read throws, after an earlier try landed a row, still says the receipt is partly in', async () => {
        queue.peekQueuedImage.and.resolveTo(queuedImage({ retryCount: 1, landed: 1 }));
        ai.processReceipt.and.rejectWith(new Error('The reader is down'));

        dispatchImage('img_78');
        await waitFor(() => notifications.error.calls.any());

        expect(notifications.error.calls.mostRecent().args[0]).toBe(PARTLY_STAYS);
      });

      it('files the larger count when a later try finds fewer of the rows than an earlier one recorded, and says only the row it wrote', async () => {
        queue.peekQueuedImage.and.resolveTo(queuedImage({ landed: 3 }));
        landSome(2, 1);

        dispatchImage('img_79');
        await waitFor(() => notifications.error.calls.any());

        expect(notifications.error.calls.mostRecent().args[0]).toMatch(/^1 transaction imported\. 1 queued receipt was partly imported/);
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
          `1 transaction imported. ${PARTLY_GIVEN_UP}`,
        );
      });

      for (const [locale, staying, givenUp] of [
        [
          'ja',
          '2件の取引をインポートしました。キューの領収書1件は一部の取引だけ取り込まれ、最後まで完了できませんでした。もう一度試せるよう、キューに残ります。',
          '2件の取引をインポートしました。キューの領収書1件は一部の取引だけ取り込まれ、3回試しても最後まで完了できませんでした。領収書と見比べて、足りない取引を追加してください。',
        ],
        [
          'tc',
          '已匯入 2 筆交易。佇列中的 1 張收據只匯入了部分交易，未能完成。收據會留在佇列中，等待再試一次。',
          '已匯入 2 筆交易。佇列中的 1 張收據只匯入了部分交易，試了 3 次仍未能完成。請對照收據，補上缺少的交易。',
        ],
      ] as const) {
        it(`says so in ${locale} on a try before the last and on the last, up for all three sentences`, async () => {
          translation.t.and.callFake(catalogTranslator(locale, { strict: true }));
          landSome(3, 2);

          dispatchImage('img_75');
          await waitFor(() => notifications.error.calls.count() === 1);
          queue.peekQueuedImage.and.resolveTo(queuedImage({ retryCount: MAX_RETRY_COUNT - 1 }));
          landSome(3, 2);
          dispatchImage('img_76');
          await waitFor(() => notifications.error.calls.count() === 2);

          expect(notifications.error.calls.allArgs()).toEqual([[staying, THREE_SENTENCES], [givenUp, THREE_SENTENCES]]);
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
          `2 transactions imported. ${PARTLY_STAYS}`,
          THREE_SENTENCES,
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

    it('folds a receipt that fails into the one notice of the pass beside a receipt that lands', async () => {
      queue.peekQueuedImage.and.callFake(async (id: string) => queuedImage({ id, fileName: `${id}.jpg` }));
      ai.processReceipt.and.callFake(async (file: File) =>
        processingResult(file.name === 'img_47.jpg' ? [] : [extracted()]),
      );

      dispatchImage('img_47');
      dispatchImage('img_48');
      await waitFor(() => notifications.error.calls.any());
      await settle();

      expect(notifications.error).toHaveBeenCalledOnceWith(
        `1 transaction imported. ${NOT_IMPORTED}`,
        { durationMs: NOTIFICATION_DURATION_MS.error + 2 * NOTICE_MS_PER_EXTRA_SENTENCE },
      );
      expect(notifications.success).not.toHaveBeenCalled();
      expect(notifications.info).not.toHaveBeenCalled();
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
        expect(notifications.success).toHaveBeenCalledOnceWith('settings.transactionsImported.');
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
        { provide: OfflineQueueService, useValue: Object.assign(queue, queueCounts()) },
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
