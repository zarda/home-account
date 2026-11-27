import { TestBed } from '@angular/core/testing';
import { Signal, WritableSignal, signal } from '@angular/core';
import { OfflineQueueProcessorService } from './offline-queue-processor.service';
import { OfflineQueueService, QueuedImage, queueRowTxId } from './offline-queue.service';
import { AuthService } from './auth.service';
import { AIStrategyService } from './ai-strategy.service';
import { INVALID_AMOUNT_ERROR, RECEIPT_ATTACH_FAILED, TransactionService } from './transaction.service';
import { NotificationService } from './notification.service';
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
import { createCategory } from './testing/test-data';
import { opaqueRowId } from '../utils/opaque-id.utils';
import { defaultCategories } from '../utils/category-merge.utils';
import { Category } from '../../models';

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
    // Only the drain's one read and its status write: a call to any other
    // member of the queue throws, and the drain's catch writes 'failed'.
    queue = jasmine.createSpyObj<OfflineQueueService>('OfflineQueueService', [
      'peekQueuedImage',
      'updateImageStatus',
    ]);
    queue.updateImageStatus.and.resolveTo(true);
    // An entry the previous build queued, with no seed, unless a case seeds
    // one: its rows keep the `${id}-${index}` ids that build wrote.
    queue.peekQueuedImage.and.callFake(async (id: string) => queuedImage({ id }));

    userId = signal<string | null>('user-a');

    ai = jasmine.createSpyObj<AIStrategyService>('AIStrategyService', ['processReceipt', 'cloudProvidersReady']);
    // The account's providers, which the drain waits for before it opens its
    // attempt: already up unless a case holds them.
    ai.cloudProvidersReady.and.resolveTo(true);
    transactions = jasmine.createSpyObj<TransactionService>('TransactionService', [
      'addTransaction',
      'hasTransaction',
    ]);
    transactions.addTransaction.and.resolveTo('new-id');
    // Nothing has landed yet unless a spec says otherwise.
    transactions.hasTransaction.and.resolveTo(false);
    notifications = jasmine.createSpyObj<NotificationService>('NotificationService', [
      'success',
      'error',
      'info',
    ]);
    translation = jasmine.createSpyObj<TranslationService>('TranslationService', ['t']);
    translation.t.and.callFake((key: string) => key);
    attempts = attemptStub();
    // One entry on each side of the ledger, so a suggestion can be checked
    // against the side of the row it was read for. Writable, so a case can
    // empty it: the account's catalogue before its listener has answered.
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
    // Detach the window listeners so they don't leak into other specs.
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

      // This entry carries no seed, so its rows keep the previous build's
      // names: the queue row id plus the row's position in what the model
      // read. Both halves are stable across a reclaim, so a replay of this
      // receipt aims at the documents the first pass wrote, not fresh ones.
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

      // One helper owns the id: what is written and what a replay's
      // hasTransaction looks up are the same string, so a second pass over
      // the image finds the rows the first pass put there.
      const rowId = await queueRowTxId({ id, rowSeed: undefined }, 1);
      expect(transactions.addTransaction.calls.argsFor(1)[1]).toEqual({ id: rowId });
      expect(transactions.hasTransaction).toHaveBeenCalledWith(rowId);
    });

    it('skips a row that already landed instead of posting it twice', async () => {
      ai.processReceipt.and.resolveTo(
        processingResult([extracted(), extracted({ description: 'Kiosk', amount: 320 })]),
      );
      // The first row was written before the crash; the second was not.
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
      // Two rows came off this receipt; one of them simply did not need
      // writing again. The count is what the receipt produced, not what this
      // pass happened to write.
      expect(translation.t).toHaveBeenCalledWith('settings.transactionsImported', { count: 2 });
    });

    it('completes without a second write when every row already landed', async () => {
      ai.processReceipt.and.resolveTo(
        processingResult([extracted(), extracted({ description: 'Kiosk', amount: 320 })]),
      );
      // The crash landed between the last ledger write and the status flip.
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
      // The queue drains on the launch that starts the category listener, so a
      // photo can be read before it has answered. An empty list shows no side
      // for any id and used to let the name through; the shipped catalogue
      // that stands in for it shows that this one is an expense category.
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
      // A pin: the review card keeps an id its catalogue cannot place, because
      // nothing shows it is wrong. The shipped catalogue the drain reads while
      // the account's has not loaded is a lookup for an id's side, not a list
      // of the ids allowed through, so an id it does not hold is kept too.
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
      // A pin: the drain writes the row as read, through the same grader and
      // mapper as above, and holds nothing back for a type the reader doubted
      // — this door has no review to ask the question on, and the grade is not
      // a stored field. A refund slip the regex lane filed as income, nothing
      // categorized: the lane names no category and says it tried none.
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

      // Completing here used to be the lesser evil: a retry re-ran the whole
      // image and duplicated the row that had landed, so half a receipt was
      // better than a doubled one. Now the retry skips what landed and writes
      // only the remainder, so failing is simply correct — and the user is
      // told nothing succeeded until it actually has.
      expect(queue.updateImageStatus).toHaveBeenCalledWith('img_6', 'failed', 'Firestore down');
      expect(notifications.success).not.toHaveBeenCalled();
    });

    // Both engines this door can reach answer with exactly one row per image:
    // native OCR structures a single transaction out of the page, and the
    // single-image cloud read converts one parsed receipt. So the multi-row
    // fixtures below guard the door against a reader that one day returns
    // more, rather than describing anything it receives today.
    it('attaches the photo when the reader placed the row on no image at all', async () => {
      ai.processReceipt.and.resolveTo(processingResult([extracted()]));

      dispatchImage('img_21');
      await waitFor(() => queue.updateImageStatus.calls.any());

      // One row carrying neither an index nor a receipt id: what a drained
      // receipt actually arrives as. The drain is holding the one photo that
      // row was read off, so the row claims it.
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

      // No reader behind this door numbers a receipt: the native read stamps
      // nothing at all, and the cloud read that does number them answers a
      // door the drain never opens. Numbered rows reach the shared planner
      // through the wizard, and this pins the grouping rule they meet there —
      // two rows off one receipt would each upload the same photograph, so
      // only the first of a group carries it, while two receipts printed on
      // one photo are a different case: the photo is evidence for both.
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

      // The transaction is the record and the photo is evidence attached to
      // it: losing the amount, date and category to protect the picture is
      // the wrong way round. The retry is bare, and the loss is reported.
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

      // None of these rows carries a placement, which is what a single-image
      // read returns: there was only ever one photo to place them on. The
      // planner gave the picture to the first row of the group this door
      // named for them, and the ledger refused that row for its amount — a
      // decision nothing knew until the write. The photo is evidence for the
      // whole receipt, so it goes to the row behind the refused one rather
      // than past it.
      const file = ai.processReceipt.calls.mostRecent().args[0];
      expect(transactions.addTransaction.calls.argsFor(1)[0].receiptFiles).toHaveSize(1);
      expect(transactions.addTransaction.calls.argsFor(1)[0].receiptFiles?.[0]).toBe(file);
      expect(transactions.addTransaction.calls.argsFor(1)[1]).toEqual({
        id: await queueRowTxId({ id: 'img_16', rowSeed: undefined }, 1),
      });
      expect(transactions.addTransaction.calls.argsFor(2)[0].receiptFiles).toBeUndefined();
      expect(queue.updateImageStatus).toHaveBeenCalledWith('img_16', 'completed');
      // One loss, not two: the row was refused, the photo landed.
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

      // Numbered rows again: the planner's rule, not a shape this door can
      // be handed. The second row is a different receipt with a photo of its
      // own, so nothing is left that could carry the first receipt's. That
      // picture is lost exactly the way a refused upload loses one, and
      // counts.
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

      // Dropping the photo bought nothing: the row itself could not be
      // written, and that failure is transient, so the image goes back
      // through the retries whole rather than reporting a skipped receipt.
      expect(transactions.addTransaction).toHaveBeenCalledTimes(2);
      expect(queue.updateImageStatus).toHaveBeenCalledWith('img_19', 'failed', 'Firestore down');
      expect(notifications.info).not.toHaveBeenCalled();
      expect(notifications.success).not.toHaveBeenCalled();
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

      // The ledger will refuse this row on every pass, so retrying the image
      // for its sake only keeps the other two out of the ledger as well.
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

      // A refusal is final and a transient failure is not, so the image goes
      // back through the queue's retries for the row that can still land.
      expect(queue.updateImageStatus).toHaveBeenCalledWith('img_14', 'failed', 'Firestore down');
      expect(notifications.info).not.toHaveBeenCalled();
      expect(notifications.success).not.toHaveBeenCalled();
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

      // Nothing remembers a refusal: the row has no document, so the next
      // pass over the same image attempts it again, is refused again, and
      // counts it again. Only the row that landed is skipped by its id.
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

      // The double answers nothing else, so any other read would throw and
      // the drain's catch would write 'failed' where this reads 'completed'.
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

      // A File has no own keys, so toEqual would call any two of them equal:
      // the photo is held to the record field by field, then by identity.
      expect(ai.processReceipt).toHaveBeenCalledTimes(1);
      const file = ai.processReceipt.calls.mostRecent().args[0];
      expect(file.name).toBe('from-record.png');
      expect(file.type).toBe('image/png');
      expect(file.size).toBe(4);
      expect([...new Uint8Array(await file.arrayBuffer())]).toEqual([9, 8, 7, 6]);
      expect(transactions.addTransaction.calls.mostRecent().args[0].receiptFiles?.[0]).toBe(file);
    });

    // A pin: it passes before this fix. The row ids and the status writes are
    // keyed by the id the drain was dispatched, never by the id the record
    // happens to carry, so a record whose own id differs cannot move them.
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
      // Written back pending and never failed: failing it would spend one of
      // its owner's retries on an account switch.
      expect(queue.updateImageStatus.calls.allArgs()).toEqual([['img_5', 'pending']]);
      expect(attempts.service.begin).not.toHaveBeenCalled();
      expect(ai.processReceipt).not.toHaveBeenCalled();
    });

    // #487, #490. After a cold offline start the bring-up the reconnect
    // starts is still in flight when the drain runs: the key read, and the
    // provider SDK's import after it. A failure filed before it lands cannot
    // say whether a key is set, so the drain waits for the account's
    // providers before it opens its attempt.
    it('waits for the account\'s providers before it opens the attempt or hands the photo on', async () => {
      let settle!: (ready: boolean) => void;
      ai.cloudProvidersReady.and.returnValue(new Promise<boolean>((resolve) => { settle = resolve; }));
      ai.processReceipt.and.resolveTo(processingResult([extracted()]));

      dispatchImage('img_1');
      await waitFor(() => queue.peekQueuedImage.calls.any());
      // Long enough for a drain that did not wait to have opened its attempt
      // and written its outcome.
      await new Promise((r) => setTimeout(r, 25));

      expect(ai.cloudProvidersReady).toHaveBeenCalledTimes(1);
      expect(attempts.service.begin).not.toHaveBeenCalled();
      expect(ai.processReceipt).not.toHaveBeenCalled();
      expect(queue.updateImageStatus).not.toHaveBeenCalled();

      // The providers are up, and the drain goes on to the end.
      settle(true);
      await waitFor(() => queue.updateImageStatus.calls.any());

      expect(attempts.service.begin.calls.mostRecent().args[0]).toBe('queue');
      expect(ai.processReceipt).toHaveBeenCalledTimes(1);
      expect(queue.updateImageStatus.calls.allArgs()).toEqual([['img_1', 'completed']]);
    });

    // Offline again, or signed out, before the providers came up. The entry
    // waits for the next sync rather than failing for something that is not
    // its fault.
    it('hands the entry back pending, its retry unspent, when the providers are not up', async () => {
      ai.cloudProvidersReady.and.resolveTo(false);
      ai.processReceipt.and.resolveTo(processingResult([extracted()]));

      dispatchImage('img_1');
      await waitFor(() => queue.updateImageStatus.calls.any());

      // No error with it, so the queue spends no retry.
      expect(ai.cloudProvidersReady).toHaveBeenCalledTimes(1);
      expect(queue.updateImageStatus.calls.allArgs()).toEqual([['img_1', 'pending']]);
      expect(attempts.service.begin).not.toHaveBeenCalled();
      expect(ai.processReceipt).not.toHaveBeenCalled();
    });

    it('carries location, tags, period and recurring through the one mapper', async () => {
      // The queue used to hand-build its DTO with seven fields, so exactly the
      // receipts most likely to be foreign — queued because the phone was
      // offline — lost the address the model read (ADR 0059).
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
      // `receiptFiles` is this door's own: the row came off the one photo it
      // is draining. Everything else is the mapper's, and an optional the
      // reader never filled is no key at all.
      expect(Object.keys(dto).sort()).toEqual(
        ['amount', 'categoryId', 'currency', 'date', 'description', 'receiptFiles', 'type'],
      );
    });

    it('writes a queued yen fraction whole', async () => {
      // No review card ever sees a drained row, so the mapper is the only
      // thing standing between what the reader said and the ledger.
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

      // The rows still landed — only recording the outcome failed.
      expect(transactions.addTransaction).toHaveBeenCalled();
      expect(consoleWarnSpy).toHaveBeenCalledTimes(1);
      expect(consoleWarnSpy).toHaveBeenCalledWith(jasmine.stringContaining('[OfflineQueueProcessor]'), 'img_1');
    });
  });

  // A shared row's household copy carries the row's id, so the id must not
  // say when the photo was queued, nor tie the rows of one photo together
  // (#466). These hash, and crypto.subtle answers on a task, so they wait on
  // the real-timer poll; the frozen-clock case below drains a legacy entry.
  describe('row ids', () => {
    // Random in the queue; fixed here so the digests are known.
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
      // A replay asks for exactly the ids the first pass wrote.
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
      // Every row of one photo used to begin with the same `img_…-`. For
      // this seed the two digests already differ at their first character.
      expect(sharedStem(written[0] ?? '', written[1] ?? '')).toBe('');
    });

    it('keeps the previous build\'s ids for an entry queued without a seed, and skips what landed', async () => {
      // A pin: an entry the previous build queued and half drained resumes
      // at the ids that build wrote, so its replay finds the row it posted.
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

  describe('account ownership', () => {
    // The regression. addTransaction resolves the account at call time, so a
    // sync that fires after a different user signs in wrote account A's
    // receipt straight into account B's ledger.
    it('does not write a queued image belonging to another account', async () => {
      queue.peekQueuedImage.and.resolveTo(queuedImage({ userId: 'user-a' }));
      userId.set('user-b');

      dispatchImage('img_1');
      await waitFor(() => queue.updateImageStatus.calls.any());

      // Pending, not failed — it belongs to A and is still perfectly good.
      expect(queue.updateImageStatus.calls.allArgs()).toEqual([['img_1', 'pending']]);
      expect(attempts.service.begin).not.toHaveBeenCalled();
      expect(ai.processReceipt).not.toHaveBeenCalled();
      expect(transactions.addTransaction).not.toHaveBeenCalled();
    });

    // The wait is an await between the owner check and the photo going out,
    // so the check is made again once it ends.
    it('hands the entry back pending when another account signs in during the wait', async () => {
      let settle!: (ready: boolean) => void;
      ai.cloudProvidersReady.and.returnValue(new Promise<boolean>((resolve) => { settle = resolve; }));
      ai.processReceipt.and.resolveTo(processingResult([extracted()]));

      dispatchImage('img_1');
      await waitFor(() => queue.peekQueuedImage.calls.any());
      await new Promise((r) => setTimeout(r, 25));

      userId.set('user-b');
      // Up, for the account now signed in.
      settle(true);
      await waitFor(() => queue.updateImageStatus.calls.any());

      // Past the first owner check: this is the one after the wait.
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
  });
});

/**
 * Settings → AI saves a key when its field blurs, and pressing Sync Now is what
 * blurs it. The drain waits for the providers before it sends the photo; a save
 * outside that wait let it send the photo to a provider the key had not reached
 * yet, which files the receipt as failed and spends one of its retries.
 *
 * A describe of its own because it needs the real strategy, where the one above
 * hands in a double: its wait is the strategy's own chain here, over a façade
 * and a key write held by hand.
 */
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

    // A bring-up arms the provider with whatever key is stored when it runs.
    keyStored = false;
    armed = false;
    facade = jasmine.createSpyObj<CloudLLMProviderService>('CloudLLMProviderService', [
      'initializeProviders',
      'resetProviders',
      'setOpenAIModel',
      'setClaudeModel',
    ]);
    facade.initializeProviders.and.callFake(async () => {
      armed = keyStored;
      return { keyReadFailed: false };
    });
    facade.resetProviders.and.resolveTo();

    // The Firestore write of the saved key, held until the case lets it land.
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
    // The page has been open a while: the account's providers are up, keyless.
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
    // Nothing between start-up and the press: the effect has not run, so the
    // drain's wait is the one that starts the attempt, and it has to queue
    // behind the save rather than come up ahead of the write.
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
    // The real façade's counters (ADR 0179): a bring-up arms only when no
    // newer bring-up or reset started while its read was out. Each read is
    // held, and finds the key once the write has landed.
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
      // The drain's wait joined the save.
      expect(queue.updateImageStatus).not.toHaveBeenCalled();

      // The Firestore SDK keeps the departed account's write until that
      // account is current again, so the write stays out until this case
      // lands it, after the wait has answered.
      userId.set(null);
      TestBed.tick();
      await new Promise((r) => setTimeout(r, 25));

      // No error with it, so the queue spends no retry.
      expect(queue.updateImageStatus.calls.allArgs()).toEqual([['img_1', 'pending']]);
      expect(strategy.processReceipt).not.toHaveBeenCalled();
    } finally {
      landWrite();
    }
    await save;
    await new Promise((r) => setTimeout(r, 25));

    // The write that landed later sent nothing and wrote nothing more.
    expect(queue.updateImageStatus.calls.allArgs()).toEqual([['img_1', 'pending']]);
    expect(strategy.processReceipt).not.toHaveBeenCalled();
    expect(armed).toBeFalse();
  });
});
