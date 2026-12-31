import { TestBed } from '@angular/core/testing';
import { Observable, of } from 'rxjs';
import {
  TransactionService,
  CopiesNotPurgedError,
  DeleteLandedError,
  SaveLandedError,
  RECEIPT_IMAGE_LIMIT_ERROR,
  RECEIPT_ATTACH_FAILED,
  GOAL_LINK_INVALID,
  SPLIT_REFUSED
} from './transaction.service';
import {
  CreateTransactionDTO,
  Goal,
  LEDGER_COMMIT_CHUNK,
  RecurringTransaction,
  Transaction,
  TransactionFilters,
  shareKey
} from '../../models';
import { BatchOp, FirestoreService } from './firestore.service';
import { AuthService } from './auth.service';
import { CurrencyService } from './currency.service';
import { StorageService } from './storage.service';
import { ReceiptQuotaService } from './receipt-quota.service';
import { BudgetService } from './budget.service';
import { GoalService } from './goal.service';
import { RecurringService } from './recurring.service';
import { TranslationService } from './translation.service';
import { PwaService } from './pwa.service';
import { LedgerShareService } from './ledger-share.service';
import { ledgerJournalKey } from './ledger-journal';
import { MockFirestoreService } from './testing/mock-firestore.service';
import { MockAuthService } from './testing/mock-auth.service';
import { MockStorageService } from './testing/mock-storage.service';
import { silenceFirebaseWarnings } from './testing/silence-firebase-warnings';
import {
  createBudget,
  createRecurring,
  createTransaction,
  createMixedTransactions
} from './testing/test-data';
import { Timestamp, deleteField } from '@angular/fire/firestore';
import { answeredByServer } from './testing/failing-listener';
import { expectHeldUntilTheServerAnswers } from './testing/held-read';

silenceFirebaseWarnings();

describe('TransactionService', () => {
  let service: TransactionService;
  let mockFirestore: MockFirestoreService;
  let mockAuth: MockAuthService;
  let mockStorage: MockStorageService;
  let mockQuota: jasmine.SpyObj<ReceiptQuotaService>;
  let currencyService: CurrencyService;

  beforeEach(() => {
    localStorage.removeItem('home-account.exchangeRates');

    mockQuota = jasmine.createSpyObj<ReceiptQuotaService>('ReceiptQuotaService', [
      'canAddImages', 'noteImagesAdded', 'noteImagesRemoved', 'invalidateCount',
    ]);
    mockQuota.canAddImages.and.resolveTo(true);

    spyOn(window, 'fetch').and.rejectWith(new Error('network disabled in specs'));

    TestBed.configureTestingModule({
      providers: [
        TransactionService,
        CurrencyService,
        { provide: FirestoreService, useClass: MockFirestoreService },
        { provide: AuthService, useClass: MockAuthService },
        { provide: StorageService, useClass: MockStorageService },
        { provide: ReceiptQuotaService, useValue: mockQuota }
      ]
    });

    mockFirestore = TestBed.inject(FirestoreService) as unknown as MockFirestoreService;
    mockAuth = TestBed.inject(AuthService) as unknown as MockAuthService;
    mockStorage = TestBed.inject(StorageService) as unknown as MockStorageService;
    currencyService = TestBed.inject(CurrencyService);
    service = TestBed.inject(TransactionService);

    mockAuth.setAuthenticated(true);

    currencyService.exchangeRates.set(new Map([
      ['USD', 1],
      ['EUR', 0.92],
      ['THB', 34.5]
    ]));
    spyOn(currencyService, 'ensureRatesLoaded').and.resolveTo();
  });

  afterEach(() => {
    mockFirestore.clearMocks();
    mockAuth.clearMocks();
    mockStorage.clearMocks();
  });

  describe('initialization', () => {
    it('should create the service', () => {
      expect(service).toBeTruthy();
    });

    it('should start with empty transactions signal', () => {
      expect(service.transactions()).toEqual([]);
    });

    it('should start with isLoading false', () => {
      expect(service.isLoading()).toBe(false);
    });
  });

  describe('computed signals', () => {
    beforeEach(() => {
      const transactions = createMixedTransactions();
      service.transactions.set(transactions);
    });

    it('totalIncome should calculate sum of income transactions', () => {
      const incomeTransactions = service.transactions().filter(t => t.type === 'income');
      const expectedTotal = incomeTransactions.reduce((sum, t) => sum + t.amountInBaseCurrency, 0);

      expect(service.totalIncome()).toBe(expectedTotal);
    });

    it('totalExpense should calculate sum of expense transactions', () => {
      const expenseTransactions = service.transactions().filter(t => t.type === 'expense');
      const expectedTotal = expenseTransactions.reduce((sum, t) => sum + t.amountInBaseCurrency, 0);

      expect(service.totalExpense()).toBe(expectedTotal);
    });

    it('balance should be income minus expense', () => {
      const expectedBalance = service.totalIncome() - service.totalExpense();
      expect(service.balance()).toBe(expectedBalance);
    });

    it('balance should update when transactions change', () => {
      const initialBalance = service.balance();

      const newIncome = createTransaction({ type: 'income', amount: 1000, amountInBaseCurrency: 1000 });
      service.transactions.set([...service.transactions(), newIncome]);

      expect(service.balance()).toBe(initialBalance + 1000);
    });
  });

  describe('resnapshotBaseCurrency', () => {
    it('rewrites stale snapshots against the new base currency', async () => {
      currencyService.exchangeRates.set(new Map([['USD', 1], ['TWD', 31.5]]));
      mockFirestore.setMockCollection('users/test-user-123/transactions', [
        createTransaction({
          id: 'txn-usd',
          amount: 100,
          currency: 'USD',
          amountInBaseCurrency: 100,
          exchangeRate: 1,
          baseCurrency: 'USD'
        })
      ]);

      const updated = await service.resnapshotBaseCurrency('TWD');

      expect(updated).toBe(1);
      const updateArgs = mockFirestore.updateDocumentSpy.mostRecent()?.args ?? [];
      expect(updateArgs[0]).toBe('users/test-user-123/transactions/txn-usd');
      const written = updateArgs[1] as {
        exchangeRate: number;
        amountInBaseCurrency: number;
        baseCurrency: string;
      };
      expect(written.exchangeRate).toBeCloseTo(31.5, 5);
      expect(written.amountInBaseCurrency).toBeCloseTo(3150, 2);
      expect(written.baseCurrency).toBe('TWD');
    });

    it('skips rows already snapshotted against the requested base', async () => {
      currencyService.exchangeRates.set(new Map([['USD', 1], ['TWD', 31.5]]));
      mockFirestore.setMockCollection('users/test-user-123/transactions', [
        createTransaction({
          id: 'txn-current',
          amount: 100,
          currency: 'USD',
          amountInBaseCurrency: 3150,
          exchangeRate: 31.5,
          baseCurrency: 'TWD'
        })
      ]);

      const updated = await service.resnapshotBaseCurrency('TWD');

      expect(updated).toBe(0);
      expect(mockFirestore.updateDocumentSpy.calls.length).toBe(0);
    });

    it('waits for exchange rates before recomputing', async () => {
      mockFirestore.setMockCollection('users/test-user-123/transactions', []);

      await service.resnapshotBaseCurrency('TWD');

      expect(currencyService.ensureRatesLoaded).toHaveBeenCalled();
    });
  });

  describe('addTransaction', () => {
    it('should throw error when user not authenticated', async () => {
      mockAuth.setAuthenticated(false);

      await expectAsync(
        service.addTransaction({
          type: 'expense',
          amount: 100,
          currency: 'USD',
          categoryId: 'food',
          description: 'Test',
          date: new Date()
        })
      ).toBeRejectedWithError('User not authenticated');
    });

    it('should add transaction when authenticated', async () => {
      const id = await service.addTransaction({
        type: 'expense',
        amount: 100,
        currency: 'USD',
        categoryId: 'food',
        description: 'Test transaction',
        date: new Date()
      });

      expect(id).toBeDefined();
      expect(mockFirestore.addDocumentSpy.calls.length).toBeGreaterThan(0);
    });

    it('writes the budget period the form chose', async () => {
      await service.addTransaction({
        type: 'expense',
        amount: 100,
        currency: 'USD',
        categoryId: 'food',
        description: 'Test transaction',
        date: new Date(),
        period: 'monthly'
      });

      const written = mockFirestore.addDocumentSpy.mostRecent()?.args[1] as Record<string, unknown>;
      expect(written['period']).toBe('monthly');
    });

    it('omits the period key entirely when none was chosen', async () => {
      await service.addTransaction({
        type: 'expense',
        amount: 100,
        currency: 'USD',
        categoryId: 'food',
        description: 'Test transaction',
        date: new Date()
      });

      const written = mockFirestore.addDocumentSpy.mostRecent()?.args[1] as Record<string, unknown>;
      expect('period' in written).toBeFalse();
    });

    it('carries splitGroupId onto the row the way recurringId does', async () => {
      await service.addTransaction({
        type: 'expense',
        amount: 100,
        currency: 'USD',
        categoryId: 'food',
        description: 'Restored split part',
        date: new Date(),
        splitGroupId: 'g1'
      });

      const written = mockFirestore.addDocumentSpy.mostRecent()?.args[1] as Record<string, unknown>;
      expect(written['splitGroupId']).toBe('g1');
    });

    it('should set isLoading during operation', async () => {
      const addPromise = service.addTransaction({
        type: 'expense',
        amount: 100,
        currency: 'USD',
        categoryId: 'food',
        description: 'Test',
        date: new Date()
      });

      await addPromise;
      expect(service.isLoading()).toBe(false);
    });

    it('should calculate exchange rate for non-base currency', async () => {
      await service.addTransaction({
        type: 'expense',
        amount: 100,
        currency: 'EUR',
        categoryId: 'food',
        description: 'Euro transaction',
        date: new Date()
      });

      const callArgs = mockFirestore.addDocumentSpy.mostRecent()?.args ?? [];
      const transactionData = callArgs[1] as Record<string, unknown>;

      expect(transactionData['currency']).toBe('EUR');
      expect(transactionData['exchangeRate']).toBeDefined();
    });

    it('waits for exchange rates before persisting the base-currency snapshot', async () => {
      currencyService.exchangeRates.set(new Map([['USD', 1]]));
      let resolveRates!: () => void;
      (currencyService.ensureRatesLoaded as jasmine.Spy).and.returnValue(
        new Promise<void>(resolve => (resolveRates = resolve))
      );

      const pending = service.addTransaction({
        type: 'expense',
        amount: 3800,
        currency: 'JPY',
        categoryId: 'food',
        description: 'Dinner in Tokyo',
        date: new Date()
      });

      currencyService.exchangeRates.set(new Map([['USD', 1], ['JPY', 149.5]]));
      resolveRates();
      await pending;

      const written = mockFirestore.addDocumentSpy.mostRecent()?.args[1] as {
        exchangeRate: number;
        amountInBaseCurrency: number;
        baseCurrency: string;
      };
      expect(written.exchangeRate).toBeCloseTo(1 / 149.5, 6);
      expect(written.amountInBaseCurrency).toBeCloseTo(3800 / 149.5, 2);
      expect(written.baseCurrency).toBe('USD');
    });

    it('uploads every receipt into consecutive slots and persists the array', async () => {
      const files = [0, 1, 2].map(
        i => new File([`receipt-${i}`], `receipt-${i}.jpg`, { type: 'image/jpeg' })
      );

      const id = await service.addTransaction({
        type: 'expense',
        amount: 100,
        currency: 'USD',
        categoryId: 'food',
        description: 'With receipts',
        date: new Date(),
        receiptFiles: files
      });

      expect(mockStorage.uploadReceiptSpy.calls.length).toBe(3);
      mockStorage.uploadReceiptSpy.calls.forEach((call, i) => {
        expect(call.args[0]).toBe('test-user-123');
        expect(call.args[1]).toBe(id);
        expect(call.args[2]).toBe(files[i]);
        expect(call.args[3]).toBe(i);
      });

      expect(mockFirestore.setDocumentSpy.calls.length).toBe(1);
      const setArgs = mockFirestore.setDocumentSpy.mostRecent()?.args ?? [];
      const savedDoc = setArgs[1] as Record<string, unknown>;
      const urls = savedDoc['receiptUrls'] as string[];
      expect(urls.length).toBe(3);
      expect(savedDoc['receiptUrl']).toBe(urls[0]);
      expect(savedDoc['receiptCount']).toBe(3);

      expect(mockQuota.noteImagesAdded).toHaveBeenCalledWith(3);
    });

    it('rejects a receipt upload when the image quota is exhausted', async () => {
      mockQuota.canAddImages.and.resolveTo(false);
      const receiptFile = new File(['receipt-bytes'], 'receipt.jpg', { type: 'image/jpeg' });

      await expectAsync(service.addTransaction({
        type: 'expense',
        amount: 100,
        currency: 'USD',
        categoryId: 'food',
        description: 'Over quota',
        date: new Date(),
        receiptFiles: [receiptFile]
      })).toBeRejectedWithError(RECEIPT_IMAGE_LIMIT_ERROR);

      expect(mockStorage.uploadReceiptSpy.calls.length).toBe(0);
      expect(mockFirestore.setDocumentSpy.calls.length).toBe(0);
      expect(mockQuota.noteImagesAdded).not.toHaveBeenCalled();
    });

    it('rejects a batch larger than the per-transaction cap before uploading', async () => {
      const files = Array.from(
        { length: 6 },
        (_, i) => new File([`r${i}`], `r${i}.jpg`, { type: 'image/jpeg' })
      );

      await expectAsync(service.addTransaction({
        type: 'expense',
        amount: 100,
        currency: 'USD',
        categoryId: 'food',
        description: 'Too many',
        date: new Date(),
        receiptFiles: files
      })).toBeRejectedWithError(RECEIPT_ATTACH_FAILED);

      expect(mockStorage.uploadReceiptSpy.calls.length).toBe(0);
      expect(mockFirestore.setDocumentSpy.calls.length).toBe(0);
    });

    it('carries why the upload failed alongside the sentinel', async () => {
      mockStorage.failFromSlot = 0;
      const files = [new File(['r0'], 'r0.jpg', { type: 'image/jpeg' })];

      const thrown = await service.addTransaction({
        type: 'expense',
        amount: 100,
        currency: 'USD',
        categoryId: 'food',
        description: 'Upload refused',
        date: new Date(),
        receiptFiles: files
      }).then(() => null, (error: unknown) => error as Error);

      expect(thrown?.message).toBe(RECEIPT_ATTACH_FAILED);
      expect(thrown?.cause).toBeDefined();
    });

    it('writes nothing and rolls back landed uploads when one in the batch fails', async () => {
      mockStorage.failFromSlot = 1;
      const files = [0, 1, 2].map(
        i => new File([`receipt-${i}`], `receipt-${i}.jpg`, { type: 'image/jpeg' })
      );

      await expectAsync(service.addTransaction({
        type: 'expense',
        amount: 100,
        currency: 'USD',
        categoryId: 'food',
        description: 'Partial failure',
        date: new Date(),
        receiptFiles: files
      })).toBeRejectedWithError(RECEIPT_ATTACH_FAILED);

      expect(mockFirestore.setDocumentSpy.calls.length).toBe(0);
      expect(mockFirestore.addDocumentSpy.calls.length).toBe(0);
      expect(mockQuota.noteImagesAdded).not.toHaveBeenCalled();

      expect(mockStorage.deleteReceiptSlotsSpy.calls.length).toBe(1);
      expect(mockStorage.deleteReceiptSlotsSpy.mostRecent()?.args[2]).toEqual([0]);
    });

    it('does not upload when no receiptFile is provided', async () => {
      await service.addTransaction({
        type: 'expense',
        amount: 100,
        currency: 'USD',
        categoryId: 'food',
        description: 'No receipt',
        date: new Date()
      });

      expect(mockStorage.uploadReceiptSpy.calls.length).toBe(0);
      expect(mockFirestore.addDocumentSpy.calls.length).toBe(1);
      expect(mockFirestore.setDocumentSpy.calls.length).toBe(0);
    });

    it('writes to the caller-supplied id via setDocument', async () => {
      const id = await service.addTransaction(
        {
          type: 'expense',
          amount: 100,
          currency: 'USD',
          categoryId: 'food',
          description: 'Recurring occurrence',
          date: new Date()
        },
        { id: 'rec-r1-123' }
      );

      expect(id).toBe('rec-r1-123');
      expect(mockFirestore.setDocumentSpy.calls.length).toBe(1);
      expect(mockFirestore.setDocumentSpy.mostRecent()?.args[0]).toBe(
        'users/test-user-123/transactions/rec-r1-123'
      );
      expect(mockFirestore.addDocumentSpy.calls.length).toBe(0);
    });

    it('merges at the caller-supplied id when the caller asks for it', async () => {
      await service.addTransaction(
        {
          type: 'expense',
          amount: 100,
          currency: 'USD',
          categoryId: 'food',
          description: 'Restored row',
          date: new Date()
        },
        { id: 'txn-42', merge: true }
      );

      expect(mockFirestore.setDocumentSpy.mostRecent()?.args[2]).toBeTrue();
    });

    it('replaces at the caller-supplied id by default', async () => {
      await service.addTransaction(
        {
          type: 'expense',
          amount: 100,
          currency: 'USD',
          categoryId: 'food',
          description: 'Replayed row',
          date: new Date()
        },
        { id: 'txn-42' }
      );

      expect(mockFirestore.setDocumentSpy.mostRecent()?.args[2]).toBeFalse();
    });

    it('refuses a merge with no id to merge into', async () => {
      await expectAsync(service.addTransaction(
        {
          type: 'expense',
          amount: 100,
          currency: 'USD',
          categoryId: 'food',
          description: 'Nowhere to merge',
          date: new Date()
        },
        { merge: true }
      )).toBeRejected();

      expect(mockFirestore.setDocumentSpy.calls.length).toBe(0);
      expect(mockFirestore.addDocumentSpy.calls.length).toBe(0);
    });

    it('refuses a merge combined with a goal link', async () => {
      await expectAsync(service.addTransaction(
        {
          type: 'expense',
          amount: 100,
          currency: 'USD',
          categoryId: 'food',
          description: 'Merge into a link',
          date: new Date(),
          goalId: 'g-1'
        },
        { id: 'txn-42', merge: true }
      )).toBeRejected();

      expect(mockFirestore.runTransactionSpy.calls.length).toBe(0);
      expect(mockFirestore.setDocumentSpy.calls.length).toBe(0);
    });

    it('writes a caller-supplied createdAt instead of stamping now', async () => {
      const stored = Timestamp.fromDate(new Date('2026-06-15T00:00:00Z'));

      await service.addTransaction(
        {
          type: 'expense',
          amount: 100,
          currency: 'USD',
          categoryId: 'food',
          description: 'Restored row',
          date: new Date()
        },
        { id: 'txn-42', merge: true, createdAt: stored }
      );

      const written = mockFirestore.setDocumentSpy.mostRecent()
        ?.args[1] as Record<string, unknown>;
      expect(written['createdAt']).toEqual(stored);
    });

    it('stamps createdAt when the caller supplies none', async () => {
      const before = Timestamp.now().toMillis();

      await service.addTransaction({
        type: 'expense',
        amount: 100,
        currency: 'USD',
        categoryId: 'food',
        description: 'A fresh row',
        date: new Date()
      });

      const written = mockFirestore.addDocumentSpy.mostRecent()
        ?.args[1] as Record<string, unknown>;
      expect((written['createdAt'] as Timestamp).toMillis()).toBeGreaterThanOrEqual(before);
    });

    it('writes receipts under the caller-chosen id', async () => {
      spyOn(mockFirestore, 'generateId').and.callThrough();
      const receiptFile = new File(['receipt-bytes'], 'receipt.jpg', { type: 'image/jpeg' });

      await service.addTransaction(
        {
          type: 'expense',
          amount: 100,
          currency: 'USD',
          categoryId: 'food',
          description: 'Receipt at a chosen id',
          date: new Date(),
          receiptFiles: [receiptFile]
        },
        { id: 'img_1-0' }
      );

      expect(mockStorage.uploadReceiptSpy.mostRecent()?.args[1]).toBe('img_1-0');
      expect(mockFirestore.setDocumentSpy.mostRecent()?.args[0]).toMatch(/\/img_1-0$/);
      const written = mockFirestore.setDocumentSpy.mostRecent()
        ?.args[1] as Record<string, unknown>;
      expect((written['receiptUrls'] as string[]).length).toBe(1);
      expect(mockFirestore.generateId).not.toHaveBeenCalled();
    });

    it('refuses a merge write with receipt files', async () => {
      const receiptFile = new File(['receipt-bytes'], 'receipt.jpg', { type: 'image/jpeg' });

      await expectAsync(service.addTransaction(
        {
          type: 'expense',
          amount: 100,
          currency: 'USD',
          categoryId: 'food',
          description: 'Receipt at a chosen id, merged',
          date: new Date(),
          receiptFiles: [receiptFile]
        },
        { id: 'img_1-0', merge: true }
      )).toBeRejectedWithError('A merge write cannot be combined with receipt files');

      expect(mockStorage.uploadReceiptSpy.calls.length).toBe(0);
      expect(mockFirestore.setDocumentSpy.calls.length).toBe(0);
    });

    it('a replay uploads into the same slot', async () => {
      const receiptFile = new File(['receipt-bytes'], 'receipt.jpg', { type: 'image/jpeg' });
      const dto: CreateTransactionDTO = {
        type: 'expense',
        amount: 100,
        currency: 'USD',
        categoryId: 'food',
        description: 'Replayed queue row',
        date: new Date(),
        receiptFiles: [receiptFile]
      };

      await service.addTransaction(dto, { id: 'img_1-0' });
      await service.addTransaction(dto, { id: 'img_1-0' });

      expect(mockStorage.uploadReceiptSpy.calls.length).toBe(2);
      expect(mockStorage.uploadReceiptSpy.calls[0].args[1]).toBe('img_1-0');
      expect(mockStorage.uploadReceiptSpy.calls[1].args[1]).toBe('img_1-0');
      expect(mockStorage.uploadReceiptSpy.calls[0].args[3]).toBe(0);
      expect(mockStorage.uploadReceiptSpy.calls[1].args[3]).toBe(0);
    });

    it('recalculates affected budgets after posting an expense', async () => {
      const budget = createBudget({ id: 'b1', categoryId: 'food' });
      mockFirestore.setMockCollection('users/test-user-123/budgets', [budget]);
      mockFirestore.setMockDocument('users/test-user-123/budgets/b1', budget);

      await service.addTransaction({
        type: 'expense',
        amount: 100,
        currency: 'USD',
        categoryId: 'food',
        description: 'Groceries',
        date: new Date()
      });

      const budgetUpdate = mockFirestore.updateDocumentSpy.calls.find(
        c => c.args[0] === 'users/test-user-123/budgets/b1'
      );
      expect(budgetUpdate).toBeDefined();
      expect('spent' in (budgetUpdate?.args[1] as object)).toBeTrue();
    });

    it('leaves the recalculation to the caller when skipBudgetRecalc is set', async () => {
      const budget = createBudget({ id: 'b1', categoryId: 'food' });
      mockFirestore.setMockCollection('users/test-user-123/budgets', [budget]);
      mockFirestore.setMockDocument('users/test-user-123/budgets/b1', budget);

      await service.addTransaction(
        {
          type: 'expense',
          amount: 100,
          currency: 'USD',
          categoryId: 'food',
          description: 'Groceries',
          date: new Date()
        },
        { skipBudgetRecalc: true }
      );

      const budgetUpdate = mockFirestore.updateDocumentSpy.calls.find(
        c => c.args[0] === 'users/test-user-123/budgets/b1'
      );
      expect(budgetUpdate).toBeUndefined();
    });

    describe('an account that changes between its awaits', () => {
      const STARTED = 'users/test-user-123';
      const chosen = { id: 'chosen-1' };
      const receipt = () => new File(['receipt'], 'receipt.jpg', { type: 'image/jpeg' });
      const dto = (overrides: Partial<CreateTransactionDTO> = {}): CreateTransactionDTO => ({
        type: 'expense',
        amount: 100,
        currency: 'USD',
        categoryId: 'food',
        description: 'Groceries',
        date: new Date(),
        ...overrides
      });
      const seedGoals = () => {
        for (const uid of ['test-user-123', 'other-user']) {
          mockFirestore.setMockDocument(`users/${uid}/goals/g1`, {
            id: 'g1',
            userId: uid,
            kind: 'saving',
            name: 'Emergency fund',
            targetAmount: 1000,
            contributedAmount: 0,
            linkedAmount: 0,
            currency: 'USD',
            isActive: true,
            createdAt: Timestamp.now(),
            updatedAt: Timestamp.now()
          });
        }
      };
      const otherSignsIn = () => mockAuth.setAuthenticated(true, 'other-user');

      /** Every path a row or a goal was written at, whichever way it went. */
      const written = (): string[] => [
        ...mockFirestore.addDocumentSpy.calls,
        ...mockFirestore.setDocumentSpy.calls,
        ...mockFirestore.txSetSpy.calls,
        ...mockFirestore.txUpdateSpy.calls
      ].map(call => call.args[0] as string);

      /** The other account signs in while the exchange rates load. */
      const duringTheRates = () =>
        (currencyService.ensureRatesLoaded as jasmine.Spy).and.callFake(async () => otherSignsIn());

      it('writes a plain row to the account that started it', async () => {
        duringTheRates();

        await service.addTransaction(dto());

        expect(written()).toEqual([`${STARTED}/transactions`]);
      });

      it('writes a row at an id its caller chose to the account that started it', async () => {
        duringTheRates();

        await service.addTransaction(dto(), chosen);

        expect(written()).toEqual([`${STARTED}/transactions/chosen-1`]);
      });

      it('writes a shared row to the account that started it, its id drawn from that account too, when the sharing code is what it waited for', async () => {
        const generateId = spyOn(mockFirestore, 'generateId').and.returnValue('new-1');
        spyOn(service as unknown as { ledgerShare: () => Promise<unknown> }, 'ledgerShare').and.callFake(async () => {
          otherSignsIn();
          return { follow: () => undefined };
        });

        await service.addTransaction(dto({ sharedWith: [shareKey('h1')] }));

        expect(generateId.calls.allArgs()).toEqual([[`${STARTED}/transactions`]]);
        expect(written()).toEqual([`${STARTED}/transactions/new-1`]);
      });

      it('writes a row with a receipt to the account whose folder the photo went to', async () => {
        const generateId = spyOn(mockFirestore, 'generateId').and.returnValue('new-1');
        mockQuota.canAddImages.and.callFake(async () => {
          otherSignsIn();
          return true;
        });

        await service.addTransaction(dto({ receiptFiles: [receipt()] }));

        expect(generateId.calls.allArgs()).toEqual([[`${STARTED}/transactions`]]);
        expect(written()).toEqual([`${STARTED}/transactions/new-1`]);
      });

      it("writes a goal-linked row, and counts it on the goal, of the account that started it, when the link's own rates load is what it waited for", async () => {
        seedGoals();
        spyOn(mockFirestore, 'generateId').and.returnValue('new-1');
        let loads = 0;
        (currencyService.ensureRatesLoaded as jasmine.Spy).and.callFake(async () => {
          if (++loads === 2) otherSignsIn();
        });

        await service.addTransaction(dto({ goalId: 'g1' }));

        expect(loads).withContext('the row, then its link').toBe(2);
        expect(written()).toEqual([`${STARTED}/transactions/new-1`, `${STARTED}/goals/g1`]);
      });

      describe('to nobody', () => {
        const nobody = () => mockAuth.setAuthenticated(false);
        const signsOutDuringTheRates = () =>
          (currencyService.ensureRatesLoaded as jasmine.Spy).and.callFake(async () => nobody());

        /** The add rejects as it did when its path was built at the write, with nothing written and nothing said to be on its way. */
        async function expectRefused(data: CreateTransactionDTO, options: { id?: string } = {}): Promise<void> {
          const onIssued = jasmine.createSpy('onIssued');
          await expectAsync(service.addTransaction(data, { ...options, onIssued })).toBeRejectedWithError('User not authenticated');
          expect(written()).withContext('writes').toEqual([]);
          expect(onIssued).withContext('told that it waits for a connection').not.toHaveBeenCalled();
        }

        it('refuses a plain row', async () => {
          signsOutDuringTheRates();
          await expectRefused(dto());
        });

        it('refuses a row at an id its caller chose', async () => {
          signsOutDuringTheRates();
          await expectRefused(dto(), chosen);
        });

        it('refuses a shared row when the sharing code is what it waited for, and follows no copy', async () => {
          const follow = jasmine.createSpy('follow');
          spyOn(service as unknown as { ledgerShare: () => Promise<unknown> }, 'ledgerShare').and.callFake(async () => {
            nobody();
            return { follow };
          });

          await expectRefused(dto({ sharedWith: [shareKey('h1')] }));

          expect(follow).not.toHaveBeenCalled();
        });

        it("refuses a goal-linked row, and leaves the goal's counter, when the link's own rates load is what it waited for", async () => {
          seedGoals();
          let loads = 0;
          (currencyService.ensureRatesLoaded as jasmine.Spy).and.callFake(async () => {
            if (++loads === 2) nobody();
          });

          await expectRefused(dto({ goalId: 'g1' }));
        });
      });
    });

    describe('its issued point', () => {
      const plain = () => ({
        type: 'expense' as const,
        amount: 100,
        currency: 'USD',
        categoryId: 'food',
        description: 'Groceries',
        date: new Date()
      });
      const receipt = () => new File(['receipt'], 'receipt.jpg', { type: 'image/jpeg' });
      let order: string[];

      /** Records the rates load, each upload and the row write as each is called, and leaves the row write unanswered. */
      function record(): void {
        order = [];
        (currencyService.ensureRatesLoaded as jasmine.Spy).and.callFake(async () => {
          order.push('rates loaded');
        });
        const upload = mockStorage.uploadReceipt.bind(mockStorage);
        spyOn(mockStorage, 'uploadReceipt').and.callFake(async (...args: Parameters<typeof upload>) => {
          const url = await upload(...args);
          order.push('receipt attached');
          return url;
        });
        for (const method of ['addDocument', 'setDocument'] as const) {
          spyOn(mockFirestore, method).and.callFake((() => {
            order.push(`${method} issued`);
            return new Promise<never>(() => undefined);
          }) as never);
        }
      }

      async function until(done: () => boolean): Promise<void> {
        const deadline = Date.now() + 2000;
        while (!done() && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 5));
      }

      it('is reached once, after the rates are loaded and the row write is issued, before the answer', async () => {
        record();
        const onIssued = jasmine.createSpy('onIssued').and.callFake(() => order.push('issued'));
        let answered = false;

        void service.addTransaction(plain(), { onIssued }).then(() => {
          answered = true;
        });
        await until(() => onIssued.calls.count() > 0);
        await new Promise(resolve => setTimeout(resolve, 20));

        expect(order).toEqual(['rates loaded', 'addDocument issued', 'issued']);
        expect(onIssued).toHaveBeenCalledTimes(1);
        expect(answered).withContext('the answer is still to come').toBeFalse();
      });

      it('is reached only after every receipt is attached', async () => {
        record();
        const onIssued = jasmine.createSpy('onIssued').and.callFake(() => order.push('issued'));

        void service.addTransaction({ ...plain(), receiptFiles: [receipt(), receipt()] }, { onIssued });
        await until(() => onIssued.calls.count() > 0);

        expect(order).toEqual([
          'rates loaded', 'receipt attached', 'receipt attached', 'setDocument issued', 'issued'
        ]);
        expect(onIssued).toHaveBeenCalledTimes(1);
      });

      it('is reached by a row written at an id its caller chose', async () => {
        record();
        const onIssued = jasmine.createSpy('onIssued').and.callFake(() => order.push('issued'));

        void service.addTransaction(plain(), { id: 'chosen-1', onIssued });
        await until(() => onIssued.calls.count() > 0);

        expect(order).toEqual(['rates loaded', 'setDocument issued', 'issued']);
      });

      it('is never reached by a goal-linked add, which commits in a transaction', async () => {
        mockFirestore.setMockDocument('users/test-user-123/goals/g1', {
          id: 'g1',
          userId: 'test-user-123',
          kind: 'saving',
          name: 'Emergency fund',
          targetAmount: 1000,
          contributedAmount: 0,
          linkedAmount: 0,
          currency: 'EUR',
          isActive: true,
          createdAt: Timestamp.now(),
          updatedAt: Timestamp.now()
        });
        const onIssued = jasmine.createSpy('onIssued');

        await service.addTransaction({ ...plain(), goalId: 'g1' }, { onIssued });
        await service.addTransaction({ ...plain(), goalId: 'g1', receiptFiles: [receipt()] }, { onIssued });

        expect(mockFirestore.runTransactionSpy.calls.length).withContext('both adds committed').toBe(2);
        expect(onIssued).not.toHaveBeenCalled();
      });

      it('is never reached when a receipt fails to upload', async () => {
        mockStorage.failFromSlot = 1;
        const onIssued = jasmine.createSpy('onIssued');

        await expectAsync(
          service.addTransaction({ ...plain(), receiptFiles: [receipt(), receipt()] }, { onIssued })
        ).toBeRejected();

        expect(onIssued).not.toHaveBeenCalled();
        expect(mockFirestore.addDocumentSpy.calls.length + mockFirestore.setDocumentSpy.calls.length)
          .withContext('no row written')
          .toBe(0);
      });

      it('is never reached when the rates fail to load', async () => {
        (currencyService.ensureRatesLoaded as jasmine.Spy).and.rejectWith(new Error('offline'));
        const onIssued = jasmine.createSpy('onIssued');

        await expectAsync(service.addTransaction(plain(), { onIssued })).toBeRejected();

        expect(onIssued).not.toHaveBeenCalled();
      });
    });
  });

  describe('hasTransaction', () => {
    it('reports whether a document exists at the id', async () => {
      mockFirestore.setMockDocument(
        'users/test-user-123/transactions/txn-1',
        createTransaction({ id: 'txn-1' })
      );

      await expectAsync(service.hasTransaction('txn-1')).toBeResolvedTo(true);
      await expectAsync(service.hasTransaction('txn-404')).toBeResolvedTo(false);
    });
  });

  describe('getTransactionOnce', () => {
    it('reads through getDocument at the transaction path, never subscribeToDocument', async () => {
      const txn = createTransaction({ id: 'txn-1' });
      mockFirestore.setMockDocument('users/test-user-123/transactions/txn-1', txn);

      const result = await service.getTransactionOnce('txn-1');

      expect(result).toEqual(txn);
      expect(mockFirestore.getDocumentSpy.mostRecent()?.args[0])
        .toBe('users/test-user-123/transactions/txn-1');
      expect(mockFirestore.subscribeToDocumentSpy.calls.length).toBe(0);
    });

    it('maps a missing document to null', async () => {
      const result = await service.getTransactionOnce('txn-404');

      expect(result).toBeNull();
    });

    it('resolves null signed out without touching the database', async () => {
      mockAuth.setMockUser(null);

      const result = await service.getTransactionOnce('txn-1');

      expect(result).toBeNull();
      expect(mockFirestore.getDocumentSpy.calls.length).toBe(0);
    });
  });

  describe('updateTransaction', () => {
    it('should update transaction', async () => {
      mockFirestore.setMockDocument('users/test-user-123/transactions/txn-1', createTransaction({ id: 'txn-1' }));

      await service.updateTransaction('txn-1', {
        description: 'Updated description'
      });

      expect(mockFirestore.updateDocumentSpy.calls.length).toBeGreaterThan(0);
    });

    it('should set isLoading during update', async () => {
      mockFirestore.setMockDocument('users/test-user-123/transactions/txn-1', createTransaction({ id: 'txn-1' }));

      const updatePromise = service.updateTransaction('txn-1', {
        description: 'Updated'
      });

      await updatePromise;
      expect(service.isLoading()).toBe(false);
    });

    it('clears the stored location when the update carries an undefined one', async () => {
      mockFirestore.setMockDocument(
        'users/test-user-123/transactions/txn-1',
        createTransaction({ id: 'txn-1', location: { name: 'Aoyama Market' } })
      );

      await service.updateTransaction('txn-1', { location: undefined });

      const updateData = (mockFirestore.updateDocumentSpy.mostRecent()?.args ?? [])[1] as Record<string, unknown>;
      expect('location' in updateData).toBeTrue();
      expect(updateData['location']).not.toEqual({ name: 'Aoyama Market' });
    });

    it('leaves the stored location alone when the update omits the key', async () => {
      mockFirestore.setMockDocument(
        'users/test-user-123/transactions/txn-1',
        createTransaction({ id: 'txn-1', location: { name: 'Aoyama Market' } })
      );

      await service.updateTransaction('txn-1', { note: 'updated' });

      const updateData = (mockFirestore.updateDocumentSpy.mostRecent()?.args ?? [])[1] as Record<string, unknown>;
      expect('location' in updateData).toBeFalse();
    });

    it('writes the budget period the update carries', async () => {
      mockFirestore.setMockDocument(
        'users/test-user-123/transactions/txn-1',
        createTransaction({ id: 'txn-1' })
      );

      await service.updateTransaction('txn-1', { period: 'yearly' });

      const updateData = (mockFirestore.updateDocumentSpy.mostRecent()?.args ?? [])[1] as Record<string, unknown>;
      expect(updateData['period']).toBe('yearly');
    });

    it('clears the stored budget period when the update carries an undefined one', async () => {
      mockFirestore.setMockDocument(
        'users/test-user-123/transactions/txn-1',
        createTransaction({ id: 'txn-1', period: 'monthly' })
      );

      await service.updateTransaction('txn-1', { period: undefined });

      const updateData = (mockFirestore.updateDocumentSpy.mostRecent()?.args ?? [])[1] as Record<string, unknown>;
      expect('period' in updateData).toBeTrue();
      expect(updateData['period']).not.toBe('monthly');
    });

    it('leaves the stored budget period alone when the update omits the key', async () => {
      mockFirestore.setMockDocument(
        'users/test-user-123/transactions/txn-1',
        createTransaction({ id: 'txn-1', period: 'monthly' })
      );

      await service.updateTransaction('txn-1', { note: 'updated' });

      const updateData = (mockFirestore.updateDocumentSpy.mostRecent()?.args ?? [])[1] as Record<string, unknown>;
      expect('period' in updateData).toBeFalse();
    });

    it('appends an image to a receiptless transaction at slot 0', async () => {
      mockFirestore.setMockDocument('users/test-user-123/transactions/txn-1', createTransaction({ id: 'txn-1' }));
      const receiptFile = new File(['receipt-bytes'], 'receipt.jpg', { type: 'image/jpeg' });

      await service.updateTransaction('txn-1', { receiptFiles: [receiptFile] });

      expect(mockStorage.uploadReceiptSpy.calls.length).toBe(1);
      const uploadArgs = mockStorage.uploadReceiptSpy.mostRecent()?.args ?? [];
      expect(uploadArgs[1]).toBe('txn-1');
      expect(uploadArgs[3]).toBe(0);

      const updateArgs = mockFirestore.txUpdateSpy.mostRecent()?.args ?? [];
      const updateData = updateArgs[1] as Record<string, unknown>;
      expect(updateData['receiptUrl']).toBe(mockStorage.uploadResult);
      expect(updateData['receiptUrls']).toEqual([mockStorage.uploadResult]);
      expect(updateData['receiptCount']).toBe(1);
      expect(mockQuota.noteImagesAdded).toHaveBeenCalledWith(1);
    });

    it('rejects an appended image when the quota is exhausted', async () => {
      mockQuota.canAddImages.and.resolveTo(false);
      mockFirestore.setMockDocument('users/test-user-123/transactions/txn-1', createTransaction({ id: 'txn-1' }));
      const receiptFile = new File(['receipt-bytes'], 'receipt.jpg', { type: 'image/jpeg' });

      await expectAsync(service.updateTransaction('txn-1', { receiptFiles: [receiptFile] }))
        .toBeRejectedWithError(RECEIPT_IMAGE_LIMIT_ERROR);
      expect(mockStorage.uploadReceiptSpy.calls.length).toBe(0);
    });

    it('appends after a legacy single-image row, keeping its stored URL', async () => {
      mockFirestore.setMockDocument(
        'users/test-user-123/transactions/txn-1',
        createTransaction({ id: 'txn-1', receiptUrl: 'https://storage.example.com/old.jpg' })
      );
      const receiptFile = new File(['receipt-bytes'], 'receipt.jpg', { type: 'image/jpeg' });

      await service.updateTransaction('txn-1', { receiptFiles: [receiptFile] });

      const uploadArgs = mockStorage.uploadReceiptSpy.mostRecent()?.args ?? [];
      expect(uploadArgs[3]).toBe(1);

      const updateData = (mockFirestore.txUpdateSpy.mostRecent()?.args ?? [])[1] as Record<string, unknown>;
      expect(updateData['receiptUrls']).toEqual([
        'https://storage.example.com/old.jpg',
        `${mockStorage.uploadResult}_1`
      ]);
      expect(updateData['receiptUrl']).toBe('https://storage.example.com/old.jpg');
      expect(updateData['receiptCount']).toBe(2);
      expect(mockQuota.noteImagesAdded).toHaveBeenCalledWith(1);
    });

    it('rejects an append that would exceed the per-transaction cap', async () => {
      mockFirestore.setMockDocument(
        'users/test-user-123/transactions/txn-1',
        createTransaction({
          id: 'txn-1',
          receiptUrl: 'u0',
          receiptUrls: ['u0', 'u1', 'u2', 'u3'],
          receiptCount: 4
        })
      );
      const files = [0, 1].map(
        i => new File([`r${i}`], `r${i}.jpg`, { type: 'image/jpeg' })
      );

      await expectAsync(service.updateTransaction('txn-1', { receiptFiles: files }))
        .toBeRejectedWithError(RECEIPT_ATTACH_FAILED);
      expect(mockStorage.uploadReceiptSpy.calls.length).toBe(0);
    });

    it('leaves the stored row untouched when an appended batch fails midway', async () => {
      mockFirestore.setMockDocument(
        'users/test-user-123/transactions/txn-1',
        createTransaction({
          id: 'txn-1',
          receiptUrl: 'https://storage.example.com/old.jpg',
          receiptUrls: ['https://storage.example.com/old.jpg'],
          receiptCount: 1
        })
      );
      mockStorage.failFromSlot = 2;
      const files = [0, 1].map(
        i => new File([`r${i}`], `r${i}.jpg`, { type: 'image/jpeg' })
      );

      await expectAsync(service.updateTransaction('txn-1', { receiptFiles: files }))
        .toBeRejectedWithError(RECEIPT_ATTACH_FAILED);

      expect(mockFirestore.updateDocumentSpy.calls.length).toBe(0);
      expect(mockFirestore.txUpdateSpy.calls.length).toBe(0);
      expect(mockQuota.noteImagesAdded).not.toHaveBeenCalled();
      expect(mockStorage.deleteReceiptSlotsSpy.mostRecent()?.args[2]).toEqual([1]);
    });

    it('retries at fresh slots when a rival append claimed the optimistic ones', async () => {
      mockFirestore.setMockDocument(
        'users/test-user-123/transactions/txn-1',
        createTransaction({ id: 'txn-1', receiptUrl: 'u0', receiptUrls: ['u0'], receiptCount: 1 })
      );
      mockFirestore.beforeTransaction = () => {
        mockFirestore.setMockDocument(
          'users/test-user-123/transactions/txn-1',
          createTransaction({
            id: 'txn-1',
            receiptUrl: 'u0',
            receiptUrls: ['u0', 'rival'],
            receiptCount: 2
          })
        );
        mockFirestore.beforeTransaction = undefined;
      };
      const file = new File(['mine'], 'mine.jpg', { type: 'image/jpeg' });

      await service.updateTransaction('txn-1', { receiptFiles: [file] });

      expect(mockStorage.uploadReceiptSpy.calls.map(c => c.args[3])).toEqual([1, 2]);
      const updateData = (mockFirestore.txUpdateSpy.mostRecent()?.args ?? [])[1] as Record<string, unknown>;
      expect(updateData['receiptUrls']).toEqual(['u0', 'rival', `${mockStorage.uploadResult}_2`]);
      expect(updateData['receiptCount']).toBe(3);
      expect(mockQuota.noteImagesAdded).toHaveBeenCalledTimes(1);
      expect(mockQuota.noteImagesAdded).toHaveBeenCalledWith(1);
      expect(mockStorage.deleteReceiptSlotsSpy.calls.length).toBe(0);
    });

    it('pads with tombstones when a removal truncated the array under the upload', async () => {
      mockFirestore.setMockDocument(
        'users/test-user-123/transactions/txn-1',
        createTransaction({
          id: 'txn-1',
          receiptUrl: 'u0',
          receiptUrls: ['u0', 'u1'],
          receiptCount: 2
        })
      );
      mockFirestore.beforeTransaction = () => {
        mockFirestore.setMockDocument(
          'users/test-user-123/transactions/txn-1',
          createTransaction({ id: 'txn-1', receiptUrl: 'u0', receiptUrls: ['u0'], receiptCount: 1 })
        );
        mockFirestore.beforeTransaction = undefined;
      };
      const file = new File(['mine'], 'mine.jpg', { type: 'image/jpeg' });

      await service.updateTransaction('txn-1', { receiptFiles: [file] });

      const updateData = (mockFirestore.txUpdateSpy.mostRecent()?.args ?? [])[1] as Record<string, unknown>;
      expect(updateData['receiptUrls']).toEqual(['u0', '', `${mockStorage.uploadResult}_2`]);
      expect(updateData['receiptUrl']).toBe('u0');
      expect(updateData['receiptCount']).toBe(2);
    });

    it('sweeps its uploads and fails when the transaction vanished mid-append', async () => {
      mockFirestore.setMockDocument(
        'users/test-user-123/transactions/txn-1',
        createTransaction({ id: 'txn-1', receiptUrl: 'u0', receiptUrls: ['u0'], receiptCount: 1 })
      );
      mockFirestore.beforeTransaction = () => {
        mockFirestore.setMockDocument('users/test-user-123/transactions/txn-1', undefined);
      };
      const file = new File(['mine'], 'mine.jpg', { type: 'image/jpeg' });

      await expectAsync(service.updateTransaction('txn-1', { receiptFiles: [file] }))
        .toBeRejectedWithError(RECEIPT_ATTACH_FAILED);

      expect(mockFirestore.txUpdateSpy.calls.length).toBe(0);
      expect(mockStorage.deleteReceiptSlotsSpy.mostRecent()?.args[2]).toEqual([1]);
      expect(mockQuota.noteImagesAdded).not.toHaveBeenCalled();
    });
  });

  describe('removeReceiptAt', () => {
    it('tombstones a middle slot without touching its neighbours', async () => {
      mockFirestore.setMockDocument(
        'users/test-user-123/transactions/txn-1',
        createTransaction({
          id: 'txn-1',
          receiptUrl: 'u0',
          receiptUrls: ['u0', 'u1', 'u2'],
          receiptCount: 3
        })
      );

      await service.removeReceiptAt('txn-1', 1);

      expect(mockStorage.deleteReceiptSpy.calls.length).toBe(1);
      expect(mockStorage.deleteReceiptSpy.mostRecent()?.args).toEqual(['test-user-123', 'txn-1', 1]);

      const updateData = (mockFirestore.txUpdateSpy.mostRecent()?.args ?? [])[1] as Record<string, unknown>;
      expect(updateData['receiptUrls']).toEqual(['u0', '', 'u2']);
      expect(updateData['receiptUrl']).toBe('u0');
      expect(updateData['receiptCount']).toBe(2);
      expect(mockQuota.noteImagesRemoved).toHaveBeenCalledWith(1);
    });

    it('promotes the next live image when the first is removed', async () => {
      mockFirestore.setMockDocument(
        'users/test-user-123/transactions/txn-1',
        createTransaction({
          id: 'txn-1',
          receiptUrl: 'u0',
          receiptUrls: ['u0', 'u1'],
          receiptCount: 2
        })
      );

      await service.removeReceiptAt('txn-1', 0);

      const updateData = (mockFirestore.txUpdateSpy.mostRecent()?.args ?? [])[1] as Record<string, unknown>;
      expect(updateData['receiptUrl']).toBe('u1');
      expect(updateData['receiptUrls']).toEqual(['', 'u1']);
      expect(updateData['receiptCount']).toBe(1);
    });

    it('clears every receipt field when the last image is removed', async () => {
      mockFirestore.setMockDocument(
        'users/test-user-123/transactions/txn-1',
        createTransaction({
          id: 'txn-1',
          receiptUrl: 'u2',
          receiptUrls: ['', '', 'u2'],
          receiptCount: 1
        })
      );

      await service.removeReceiptAt('txn-1', 2);

      const updateData = (mockFirestore.txUpdateSpy.mostRecent()?.args ?? [])[1] as Record<string, unknown>;
      expect('receiptUrl' in updateData).toBeTrue();
      expect('receiptUrls' in updateData).toBeTrue();
      expect(updateData['receiptCount']).toBe(0);
      expect(typeof updateData['receiptUrl']).not.toBe('string');
    });

    it('removes a legacy single-image row via slot 0', async () => {
      mockFirestore.setMockDocument(
        'users/test-user-123/transactions/txn-1',
        createTransaction({ id: 'txn-1', receiptUrl: 'https://storage.example.com/receipt.jpg' })
      );

      await service.removeReceiptAt('txn-1', 0);

      expect(mockStorage.deleteReceiptSpy.mostRecent()?.args).toEqual(['test-user-123', 'txn-1', 0]);
      const updateData = (mockFirestore.txUpdateSpy.mostRecent()?.args ?? [])[1] as Record<string, unknown>;
      expect(updateData['receiptCount']).toBe(0);
      expect(mockQuota.noteImagesRemoved).toHaveBeenCalledWith(1);
    });

    it('is a no-op for an empty or out-of-range slot', async () => {
      mockFirestore.setMockDocument(
        'users/test-user-123/transactions/txn-1',
        createTransaction({
          id: 'txn-1',
          receiptUrl: 'u0',
          receiptUrls: ['u0', '', 'u2'],
          receiptCount: 2
        })
      );

      await service.removeReceiptAt('txn-1', 1);
      await service.removeReceiptAt('txn-1', 9);

      expect(mockStorage.deleteReceiptSpy.calls.length).toBe(0);
      expect(mockFirestore.runTransactionSpy.calls.length).toBe(0);
      expect(mockFirestore.txUpdateSpy.calls.length).toBe(0);
      expect(mockQuota.noteImagesRemoved).not.toHaveBeenCalled();
    });

    it('tombstones against the transaction fresh read, not the stale one', async () => {
      mockFirestore.setMockDocument(
        'users/test-user-123/transactions/txn-1',
        createTransaction({
          id: 'txn-1',
          receiptUrl: 'u0',
          receiptUrls: ['u0', 'u1', 'u2'],
          receiptCount: 3
        })
      );
      mockFirestore.beforeTransaction = () => {
        mockFirestore.setMockDocument(
          'users/test-user-123/transactions/txn-1',
          createTransaction({
            id: 'txn-1',
            receiptUrl: 'u0',
            receiptUrls: ['u0', 'u1'],
            receiptCount: 2
          })
        );
      };

      await service.removeReceiptAt('txn-1', 1);

      const updateData = (mockFirestore.txUpdateSpy.mostRecent()?.args ?? [])[1] as Record<string, unknown>;
      expect(updateData['receiptUrls']).toEqual(['u0']);
      expect(updateData['receiptCount']).toBe(1);
      expect(mockQuota.noteImagesRemoved).toHaveBeenCalledWith(1);
    });

    it('skips the write and the quota decrement when a rival emptied the slot first', async () => {
      mockFirestore.setMockDocument(
        'users/test-user-123/transactions/txn-1',
        createTransaction({
          id: 'txn-1',
          receiptUrl: 'u0',
          receiptUrls: ['u0', 'u1'],
          receiptCount: 2
        })
      );
      mockFirestore.beforeTransaction = () => {
        mockFirestore.setMockDocument(
          'users/test-user-123/transactions/txn-1',
          createTransaction({
            id: 'txn-1',
            receiptUrl: 'u0',
            receiptUrls: ['u0'],
            receiptCount: 1
          })
        );
      };

      await service.removeReceiptAt('txn-1', 1);

      expect(mockStorage.deleteReceiptSpy.calls.length).toBe(1);
      expect(mockFirestore.txUpdateSpy.calls.length).toBe(0);
      expect(mockQuota.noteImagesRemoved).not.toHaveBeenCalled();
    });

    it('stamps updatedAt inside the transaction payload', async () => {
      mockFirestore.setMockDocument(
        'users/test-user-123/transactions/txn-1',
        createTransaction({
          id: 'txn-1',
          receiptUrl: 'u0',
          receiptUrls: ['u0', 'u1'],
          receiptCount: 2
        })
      );

      await service.removeReceiptAt('txn-1', 1);

      const updateData = (mockFirestore.txUpdateSpy.mostRecent()?.args ?? [])[1] as Record<string, unknown>;
      expect(updateData['updatedAt'] instanceof Timestamp).toBeTrue();
    });
  });

  describe('removeAllReceipts', () => {
    it('sweeps every slot still holding an image and clears the receipt fields', async () => {
      mockFirestore.setMockDocument(
        'users/test-user-123/transactions/txn-1',
        createTransaction({
          id: 'txn-1',
          receiptUrl: 'u0',
          receiptUrls: ['u0', '', 'u2'],
          receiptCount: 2
        })
      );

      await service.removeAllReceipts('txn-1');

      expect(mockStorage.deleteReceiptSlotsSpy.mostRecent()?.args).toEqual([
        'test-user-123', 'txn-1', [0, 2]
      ]);

      const updateArgs = mockFirestore.txUpdateSpy.mostRecent()?.args ?? [];
      expect(updateArgs[0]).toBe('users/test-user-123/transactions/txn-1');
      const updateData = updateArgs[1] as Record<string, unknown>;
      expect(updateData['receiptCount']).toBe(0);

      expect(mockQuota.noteImagesRemoved).toHaveBeenCalledWith(2);
    });

    it('is a no-op for a transaction without stored images', async () => {
      mockFirestore.setMockDocument(
        'users/test-user-123/transactions/txn-1',
        createTransaction({ id: 'txn-1' })
      );

      await service.removeAllReceipts('txn-1');

      expect(mockStorage.deleteReceiptSlotsSpy.calls.length).toBe(0);
      expect(mockFirestore.runTransactionSpy.calls.length).toBe(0);
      expect(mockFirestore.txUpdateSpy.calls.length).toBe(0);
      expect(mockQuota.noteImagesRemoved).not.toHaveBeenCalled();
    });

    it('leaves a racing append\'s entries in place', async () => {
      mockFirestore.setMockDocument(
        'users/test-user-123/transactions/txn-1',
        createTransaction({
          id: 'txn-1',
          receiptUrl: 'u0',
          receiptUrls: ['u0', 'u1'],
          receiptCount: 2
        })
      );
      mockFirestore.beforeTransaction = () => {
        mockFirestore.setMockDocument(
          'users/test-user-123/transactions/txn-1',
          createTransaction({
            id: 'txn-1',
            receiptUrl: 'u0',
            receiptUrls: ['u0', 'u1', 'u2'],
            receiptCount: 3
          })
        );
      };

      await service.removeAllReceipts('txn-1');

      expect(mockStorage.deleteReceiptSlotsSpy.mostRecent()?.args).toEqual([
        'test-user-123', 'txn-1', [0, 1]
      ]);
      const updateData = (mockFirestore.txUpdateSpy.mostRecent()?.args ?? [])[1] as Record<string, unknown>;
      expect(updateData['receiptUrls']).toEqual(['', '', 'u2']);
      expect(updateData['receiptUrl']).toBe('u2');
      expect(updateData['receiptCount']).toBe(1);
      expect(mockQuota.noteImagesRemoved).toHaveBeenCalledWith(2);
    });

    it('leaves an image another device appended into a slot that was empty at read time', async () => {
      mockFirestore.setMockDocument(
        'users/test-user-123/transactions/txn-1',
        createTransaction({
          id: 'txn-1',
          receiptUrl: 'u0',
          receiptUrls: ['u0', '', 'u2'],
          receiptCount: 2
        })
      );
      mockFirestore.beforeTransaction = () => {
        mockFirestore.setMockDocument(
          'users/test-user-123/transactions/txn-1',
          createTransaction({
            id: 'txn-1',
            receiptUrl: 'u0',
            receiptUrls: ['u0', 'n1'],
            receiptCount: 2
          })
        );
      };

      await service.removeAllReceipts('txn-1');

      expect(mockStorage.deleteReceiptSlotsSpy.mostRecent()?.args).toEqual([
        'test-user-123', 'txn-1', [0, 2]
      ]);
      const updateData = (mockFirestore.txUpdateSpy.mostRecent()?.args ?? [])[1] as Record<string, unknown>;
      expect(updateData['receiptUrls']).toEqual(['', 'n1']);
      expect(updateData['receiptUrl']).toBe('n1');
      expect(updateData['receiptCount']).toBe(1);
      expect(mockQuota.noteImagesRemoved).toHaveBeenCalledWith(1);
    });
  });

  describe('deleteTransaction', () => {
    it('should delete transaction', async () => {
      await service.deleteTransaction('txn-1');

      expect(mockFirestore.deleteDocumentSpy.calls.length).toBeGreaterThan(0);
      expect(mockFirestore.deleteDocumentSpy.mostRecent()?.args[0]).toBe(
        'users/test-user-123/transactions/txn-1'
      );
    });

    it('should set isLoading during deletion', async () => {
      const deletePromise = service.deleteTransaction('txn-1');

      await deletePromise;
      expect(service.isLoading()).toBe(false);
    });

    it('removes the stored receipt when the transaction has one', async () => {
      mockFirestore.setMockDocument(
        'users/test-user-123/transactions/txn-1',
        createTransaction({ id: 'txn-1', receiptUrl: 'https://storage.example.com/receipt.jpg' })
      );

      await service.deleteTransaction('txn-1');

      expect(mockStorage.deleteReceiptSlotsSpy.mostRecent()?.args).toEqual([
        'test-user-123', 'txn-1', [0]
      ]);
      expect(mockQuota.noteImagesRemoved).toHaveBeenCalledWith(1);
    });

    it('sweeps only the slots of a multi-image transaction that still hold an image, gaps skipped', async () => {
      mockFirestore.setMockDocument(
        'users/test-user-123/transactions/txn-1',
        createTransaction({
          id: 'txn-1',
          receiptUrl: 'u0',
          receiptUrls: ['u0', '', 'u2'],
          receiptCount: 2
        })
      );

      await service.deleteTransaction('txn-1');

      expect(mockStorage.deleteReceiptSlotsSpy.mostRecent()?.args).toEqual([
        'test-user-123', 'txn-1', [0, 2]
      ]);
      expect(mockQuota.noteImagesRemoved).toHaveBeenCalledWith(2);
    });

    it('does not call storage cleanup when there is no receipt', async () => {
      mockFirestore.setMockDocument(
        'users/test-user-123/transactions/txn-1',
        createTransaction({ id: 'txn-1' })
      );

      await service.deleteTransaction('txn-1');

      expect(mockStorage.deleteReceiptSlotsSpy.calls.length).toBe(0);
    });
  });

  describe('deleteAllTransactions', () => {
    const path = 'users/test-user-123/transactions';

    function seedCollection(count: number): void {
      mockFirestore.setMockCollection(
        path,
        Array.from({ length: count }, (_, i) => createTransaction({ id: `txn-${i}` }))
      );
    }

    it('deletes the whole collection even when the signal is empty', async () => {
      seedCollection(6);
      expect(service.transactions().length).toBe(0);

      const deleted = await service.deleteAllTransactions();

      expect(deleted).toBe(6);
      expect(mockFirestore.deleteDocumentSpy.calls.length).toBe(6);
    });

    it('deletes the whole collection when the signal holds only a window', async () => {
      seedCollection(6);
      service.transactions.set([
        createTransaction({ id: 'txn-0' }),
        createTransaction({ id: 'txn-1' })
      ]);

      const deleted = await service.deleteAllTransactions();

      expect(deleted).toBe(6);
      expect(mockFirestore.deleteDocumentSpy.calls.length).toBe(6);
    });

    it('reads the collection rather than the signal', async () => {
      seedCollection(2);

      await service.deleteAllTransactions();

      expect(mockFirestore.getCollectionSpy.calls[0]?.args[0]).toBe(path);
    });

    it('clears the in-memory signal and forces a quota recount', async () => {
      seedCollection(3);
      service.transactions.set([createTransaction({ id: 'txn-0' })]);

      await service.deleteAllTransactions();

      expect(service.transactions()).toEqual([]);
      expect(mockQuota.invalidateCount).toHaveBeenCalledTimes(1);
    });

    it('sweeps the receipt slots of every row that had images', async () => {
      mockFirestore.setMockCollection(path, [
        createTransaction({ id: 'txn-0' }),
        createTransaction({
          id: 'txn-1',
          receiptUrl: 'u0',
          receiptUrls: ['u0', 'u1'],
          receiptCount: 2
        })
      ]);

      await service.deleteAllTransactions();

      expect(mockStorage.deleteReceiptSlotsSpy.calls.length).toBe(1);
      expect(mockStorage.deleteReceiptSlotsSpy.mostRecent()?.args).toEqual([
        'test-user-123', 'txn-1', [0, 1]
      ]);
    });

    it('skips a receipt slot whose image was removed before the wipe', async () => {
      mockFirestore.setMockCollection(path, [
        createTransaction({
          id: 'txn-0',
          receiptUrl: 'u0',
          receiptUrls: ['u0', '', 'u2'],
          receiptCount: 2
        })
      ]);

      await service.deleteAllTransactions();

      expect(mockStorage.deleteReceiptSlotsSpy.calls.length).toBe(1);
      expect(mockStorage.deleteReceiptSlotsSpy.mostRecent()?.args).toEqual([
        'test-user-123', 'txn-0', [0, 2]
      ]);
    });

    it('emits exactly one delete mutation for the whole wipe', async () => {
      seedCollection(4);

      await service.deleteAllTransactions();

      expect(service.lastMutation()?.kind).toBe('delete');
      expect(service.lastMutation()?.seq).toBe(1);
    });

    it('returns zero and emits nothing when there is nothing to delete', async () => {
      seedCollection(0);

      const deleted = await service.deleteAllTransactions();

      expect(deleted).toBe(0);
      expect(service.lastMutation()).toBeNull();
    });

    it('zeroes every goal counter the wipe orphaned', async () => {
      seedCollection(1);
      mockFirestore.setMockCollection('users/test-user-123/goals', [
        { id: 'g1', linkedAmount: 50 },
        { id: 'g2', linkedAmount: 0 },
        { id: 'g3' }
      ]);

      await service.deleteAllTransactions();

      const goalWrites = mockFirestore.updateDocumentSpy.calls
        .filter(c => (c.args[0] as string).startsWith('users/test-user-123/goals/'));
      expect(goalWrites.map(c => c.args[0])).toEqual(['users/test-user-123/goals/g1']);
      expect(goalWrites[0].args[1]).toEqual({ linkedAmount: 0 });
    });
  });

  describe('exportAll', () => {
    const path = 'users/test-user-123/transactions';

    it('returns every row through the server-only read, newest first', async () => {
      const transactions = createMixedTransactions();
      mockFirestore.setMockCollection(path, transactions);

      const result = await service.exportAll();

      expect(result).toEqual(transactions);
      const call = mockFirestore.getCollectionFromServerSpy.mostRecent();
      expect(call?.args[0]).toBe(path);
      expect(call?.args[1]).toEqual({ orderBy: [{ field: 'date', direction: 'desc' }] });
      expect(mockFirestore.subscribeToCollectionAnswersSpy.calls.length).toBe(0);
      expect(mockFirestore.subscribeToCollectionSpy.calls.length).toBe(0);
    });

    it('is immune to a live source that would emit a partial window first', async () => {
      const all = createMixedTransactions();
      mockFirestore.setMockCollection(path, all);
      const listener = spyOn(mockFirestore, 'subscribeToCollectionAnswers')
        .and.returnValue(answeredByServer(of(all.slice(0, 1))));

      const result = await service.exportAll();

      expect(result).toEqual(all);
      expect(listener).not.toHaveBeenCalled();
    });

    it('resolves empty signed out without touching the database', async () => {
      mockAuth.setMockUser(null);

      const result = await service.exportAll();

      expect(result).toEqual([]);
      expect(mockFirestore.getCollectionFromServerSpy.calls.length).toBe(0);
    });

    it('propagates a server-read failure instead of resolving a subset', async () => {
      spyOn(mockFirestore, 'getCollectionFromServer')
        .and.rejectWith(new Error('unavailable'));

      await expectAsync(service.exportAll()).toBeRejected();
    });
  });

  describe('getTransactionsInRangeOnce', () => {
    const path = 'users/test-user-123/transactions';
    const start = new Date(2026, 7, 1);
    const end = new Date(2026, 7, 31);

    it('enumerates the collection without opening a listener', async () => {
      const rows = [
        createTransaction({ id: 'txn-a', date: Timestamp.fromDate(new Date(2026, 7, 3)) }),
        createTransaction({ id: 'txn-b', date: Timestamp.fromDate(new Date(2026, 7, 9)) }),
      ];
      mockFirestore.setMockCollection(path, rows);

      const result = await service.getTransactionsInRangeOnce(start, end);

      expect(result).toEqual(rows);
      expect(mockFirestore.getCollectionSpy.mostRecent()?.args[0]).toBe(path);
      expect(mockFirestore.subscribeToCollectionAnswersSpy.calls.length).toBe(0);
      expect(mockFirestore.subscribeToCollectionSpy.calls.length).toBe(0);
    });

    it('reads through getCollection rather than the server-only variant', async () => {
      mockFirestore.setMockCollection(path, []);

      await service.getTransactionsInRangeOnce(start, end);

      expect(mockFirestore.getCollectionSpy.calls.length).toBe(1);
      expect(mockFirestore.getCollectionFromServerSpy.calls.length).toBe(0);
    });

    it('queries the same window as the live variant', async () => {
      mockFirestore.setMockCollection(path, []);

      await service.getTransactionsInRangeOnce(start, end);
      service.getTransactionsInRange(start, end).subscribe().unsubscribe();

      expect(mockFirestore.getCollectionSpy.mostRecent()?.args[1])
        .toEqual(mockFirestore.subscribeToCollectionAnswersSpy.mostRecent()?.args[1]);
    });

    it('resolves empty signed out without touching the database', async () => {
      mockAuth.setMockUser(null);

      const result = await service.getTransactionsInRangeOnce(start, end);

      expect(result).toEqual([]);
      expect(mockFirestore.getCollectionSpy.calls.length).toBe(0);
    });
  });

  describe('getTransactionsInRangeFromServer', () => {
    const path = 'users/test-user-123/transactions';
    const start = new Date(2026, 7, 1);
    const end = new Date(2026, 7, 31);

    it('reads through the server-only variant, never getCollection', async () => {
      const rows = [createTransaction({ id: 'txn-a' })];
      mockFirestore.setMockCollection(path, rows);

      const result = await service.getTransactionsInRangeFromServer(start, end);

      expect(result).toEqual(rows);
      expect(mockFirestore.getCollectionFromServerSpy.calls.length).toBe(1);
      expect(mockFirestore.getCollectionSpy.calls.length).toBe(0);
    });

    it('queries the same window as the live listener and the cache-tolerant one-shot', async () => {
      mockFirestore.setMockCollection(path, []);

      await service.getTransactionsInRangeFromServer(start, end);
      await service.getTransactionsInRangeOnce(start, end);
      service.getTransactionsInRange(start, end).subscribe().unsubscribe();

      const serverOptions = mockFirestore.getCollectionFromServerSpy.mostRecent()?.args[1];
      expect(serverOptions).toEqual(mockFirestore.getCollectionSpy.mostRecent()?.args[1]);
      expect(serverOptions).toEqual(mockFirestore.subscribeToCollectionAnswersSpy.mostRecent()?.args[1]);
    });

    it('resolves empty signed out without touching the database', async () => {
      mockAuth.setMockUser(null);

      const result = await service.getTransactionsInRangeFromServer(start, end);

      expect(result).toEqual([]);
      expect(mockFirestore.getCollectionFromServerSpy.calls.length).toBe(0);
    });
  });

  describe('getEarliestTransactionDateFromServer', () => {
    const path = 'users/test-user-123/transactions';

    it('asks the server for one row, oldest first', async () => {
      mockFirestore.setMockCollection(path, []);

      await service.getEarliestTransactionDateFromServer();

      const call = mockFirestore.getCollectionFromServerSpy.mostRecent();
      expect(call?.args[0]).toBe(path);
      expect(call?.args[1]).toEqual({
        orderBy: [{ field: 'date', direction: 'asc' }],
        limit: 1,
      });
      expect(mockFirestore.getCollectionSpy.calls.length).toBe(0);
      expect(mockFirestore.subscribeToCollectionAnswersSpy.calls.length).toBe(0);
      expect(mockFirestore.subscribeToCollectionSpy.calls.length).toBe(0);
    });

    it('converts the oldest row\'s Timestamp to a Date', async () => {
      const oldest = new Date(2024, 11, 5, 12);
      mockFirestore.setMockCollection(path, [
        createTransaction({ id: 'txn-oldest', date: Timestamp.fromDate(oldest) }),
      ]);

      const result = await service.getEarliestTransactionDateFromServer();

      expect(result).toEqual(oldest);
    });

    it('resolves null for an account with no rows', async () => {
      mockFirestore.setMockCollection(path, []);

      expect(await service.getEarliestTransactionDateFromServer()).toBeNull();
    });

    it('resolves null signed out without touching the database', async () => {
      mockAuth.setMockUser(null);

      expect(await service.getEarliestTransactionDateFromServer()).toBeNull();
      expect(mockFirestore.getCollectionFromServerSpy.calls.length).toBe(0);
    });

    it('rejects offline rather than answering from the cache', async () => {
      spyOn(mockFirestore, 'getCollectionFromServer')
        .and.rejectWith(new Error('unavailable'));

      await expectAsync(service.getEarliestTransactionDateFromServer()).toBeRejected();
    });
  });

  describe('goal links', () => {
    const TX = 'users/test-user-123/transactions';
    const GOALS = 'users/test-user-123/goals';

    function seedGoal(id: string, overrides: Partial<Goal> = {}): void {
      mockFirestore.setMockDocument(`${GOALS}/${id}`, {
        id,
        userId: 'test-user-123',
        kind: 'saving',
        name: 'Emergency fund',
        targetAmount: 1000,
        contributedAmount: 0,
        linkedAmount: 0,
        currency: 'EUR',
        isActive: true,
        createdAt: Timestamp.now(),
        updatedAt: Timestamp.now(),
        ...overrides
      });
    }

    async function goalDoc(id: string): Promise<Record<string, unknown> | null> {
      return mockFirestore.getDocument<Record<string, unknown>>(`${GOALS}/${id}`);
    }

    const dto = (goalId?: string) => ({
      type: 'expense' as const,
      amount: 100,
      currency: 'USD',
      categoryId: 'food_restaurants',
      description: 'Transfer to savings',
      date: new Date(),
      ...(goalId ? { goalId } : {})
    });

    describe('addTransaction', () => {
      it('commits the linked row and the converted counter in one transaction', async () => {
        seedGoal('g1', { linkedAmount: 10 });

        const id = await service.addTransaction(dto('g1'));

        expect(mockFirestore.addDocumentSpy.calls.length).toBe(0);
        expect(mockFirestore.setDocumentSpy.calls.length).toBe(0);

        const [rowPath, written] =
          (mockFirestore.txSetSpy.mostRecent()?.args ?? []) as [string, Record<string, unknown>];
        expect(rowPath).toBe(`${TX}/${id}`);
        expect(written['goalId']).toBe('g1');
        expect(written['goalAmount']).toBe(92);
        expect((await goalDoc('g1'))?.['linkedAmount']).toBe(102);
      });

      it('rejects a link to a goal that does not exist, writing nothing', async () => {
        await expectAsync(service.addTransaction(dto('missing')))
          .toBeRejectedWithError(GOAL_LINK_INVALID);
        expect(mockFirestore.txSetSpy.calls.length).toBe(0);
        expect(service.isLoading()).toBeFalse();
      });

      it('rejects a link to a deactivated goal', async () => {
        seedGoal('g1', { isActive: false });

        await expectAsync(service.addTransaction(dto('g1')))
          .toBeRejectedWithError(GOAL_LINK_INVALID);
        expect(mockFirestore.txSetSpy.calls.length).toBe(0);
      });

      it('writes a goal snapshot verbatim without touching any counter', async () => {
        seedGoal('g1', { linkedAmount: 10 });

        await service.addTransaction(dto(), {
          id: 'restored-1',
          goalSnapshot: { goalId: 'g1', goalAmount: 55 }
        });

        expect(mockFirestore.runTransactionSpy.calls.length).toBe(0);
        const written =
          mockFirestore.setDocumentSpy.mostRecent()?.args[1] as Record<string, unknown>;
        expect(written['goalId']).toBe('g1');
        expect(written['goalAmount']).toBe(55);
        expect((await goalDoc('g1'))?.['linkedAmount']).toBe(10);
      });

      it('refuses a goal snapshot alongside a live link', async () => {
        seedGoal('g1');

        await expectAsync(
          service.addTransaction(dto('g1'), {
            id: 'restored-1',
            goalSnapshot: { goalId: 'g1', goalAmount: 55 }
          })
        ).toBeRejected();
      });
    });

    describe('updateTransaction', () => {
      function seedRow(overrides: Partial<Transaction> = {}): void {
        mockFirestore.setMockDocument(
          `${TX}/txn-1`,
          createTransaction({ id: 'txn-1', ...overrides })
        );
      }

      function rowUpdatePayload(): Record<string, unknown> {
        const call = mockFirestore.txUpdateSpy.calls
          .find(c => c.args[0] === `${TX}/txn-1`);
        return (call?.args[1] ?? {}) as Record<string, unknown>;
      }

      function goalUpdatePayload(goalId: string): Record<string, unknown> | undefined {
        const call = mockFirestore.txUpdateSpy.calls
          .find(c => c.args[0] === `${GOALS}/${goalId}`);
        return call?.args[1] as Record<string, unknown> | undefined;
      }

      it('links an existing row, converting at the goal currency', async () => {
        seedRow();
        seedGoal('g1', { linkedAmount: 8 });

        await service.updateTransaction('txn-1', { goalId: 'g1' });

        const payload = rowUpdatePayload();
        expect(payload['goalId']).toBe('g1');
        expect(payload['goalAmount']).toBe(92);
        expect((await goalDoc('g1'))?.['linkedAmount']).toBe(100);
      });

      it('unlinks by clearing the pair and backing the stored figure out', async () => {
        seedRow({ goalId: 'g1', goalAmount: 92 });
        seedGoal('g1', { linkedAmount: 100 });

        await service.updateTransaction('txn-1', { goalId: undefined });

        const payload = rowUpdatePayload();
        expect(payload['goalId']).toEqual(deleteField());
        expect(payload['goalAmount']).toEqual(deleteField());
        expect((await goalDoc('g1'))?.['linkedAmount']).toBe(8);
      });

      it('re-snapshots the stored figure when the amount changes', async () => {
        seedRow({ goalId: 'g1', goalAmount: 92 });
        seedGoal('g1', { linkedAmount: 92 });

        await service.updateTransaction('txn-1', { amount: 200 });

        expect(rowUpdatePayload()['goalAmount']).toBe(184);
        expect((await goalDoc('g1'))?.['linkedAmount']).toBe(184);
      });

      it('leaves the stored figure alone when the edit touches neither amount nor currency', async () => {
        seedRow({ goalId: 'g1', goalAmount: 92 });
        seedGoal('g1', { linkedAmount: 92 });

        await service.updateTransaction('txn-1', { note: 'monthly top-up' });

        expect('goalAmount' in rowUpdatePayload()).toBeFalse();
        expect(goalUpdatePayload('g1')).toBeUndefined();
        expect((await goalDoc('g1'))?.['linkedAmount']).toBe(92);
      });

      it('moves the figure between goals on a switch, each in its own currency', async () => {
        seedRow({ goalId: 'g1', goalAmount: 92 });
        seedGoal('g1', { linkedAmount: 92 });
        seedGoal('g2', { currency: 'USD', linkedAmount: 5 });

        await service.updateTransaction('txn-1', { goalId: 'g2' });

        const payload = rowUpdatePayload();
        expect(payload['goalId']).toBe('g2');
        expect(payload['goalAmount']).toBe(100);
        expect((await goalDoc('g1'))?.['linkedAmount']).toBe(0);
        expect((await goalDoc('g2'))?.['linkedAmount']).toBe(105);
      });

      it('rejects a new link to a missing or inactive goal and commits nothing', async () => {
        seedRow();
        seedGoal('g1', { isActive: false });

        await expectAsync(service.updateTransaction('txn-1', { goalId: 'g1' }))
          .toBeRejectedWithError(GOAL_LINK_INVALID);
        const row = await mockFirestore.getDocument<Transaction>(`${TX}/txn-1`);
        expect(row?.goalId).toBeUndefined();
      });

      it('clamps a back-out at zero rather than blocking the edit', async () => {
        seedRow({ goalId: 'g1', goalAmount: 92 });
        seedGoal('g1', { linkedAmount: 50 });

        await service.updateTransaction('txn-1', { goalId: undefined });

        expect((await goalDoc('g1'))?.['linkedAmount']).toBe(0);
      });

      it('tolerates unlinking from a goal that no longer exists', async () => {
        seedRow({ goalId: 'gone', goalAmount: 92 });

        await service.updateTransaction('txn-1', { goalId: undefined });

        const payload = rowUpdatePayload();
        expect(payload['goalId']).toEqual(deleteField());
        expect(payload['goalAmount']).toEqual(deleteField());
      });

      it('finishes a raced deleteGoal sweep instead of resurrecting the link', async () => {
        seedRow({ goalId: 'gone', goalAmount: 92 });

        await service.updateTransaction('txn-1', { amount: 200 });

        const payload = rowUpdatePayload();
        expect(payload['goalId']).toEqual(deleteField());
        expect(payload['goalAmount']).toEqual(deleteField());
      });

      it('carries a link transition through a receipt append in the same commit', async () => {
        seedRow();
        seedGoal('g1', { linkedAmount: 8 });
        const receiptFile = new File(['receipt-bytes'], 'receipt.jpg', { type: 'image/jpeg' });

        await service.updateTransaction('txn-1', {
          goalId: 'g1',
          receiptFiles: [receiptFile]
        });

        const payload = rowUpdatePayload();
        expect(payload['goalId']).toBe('g1');
        expect(payload['goalAmount']).toBe(92);
        expect(payload['receiptCount']).toBe(1);
        expect((await goalDoc('g1'))?.['linkedAmount']).toBe(100);
      });

      it('sweeps uploaded receipts when the link in the same update is invalid', async () => {
        seedRow();
        const receiptFile = new File(['receipt-bytes'], 'receipt.jpg', { type: 'image/jpeg' });

        await expectAsync(
          service.updateTransaction('txn-1', {
            goalId: 'missing',
            receiptFiles: [receiptFile]
          })
        ).toBeRejectedWithError(GOAL_LINK_INVALID);

        expect(mockStorage.deleteReceiptSlotsSpy.calls.length).toBe(1);
        expect(mockStorage.deleteReceiptSlotsSpy.mostRecent()?.args).toEqual([
          'test-user-123', 'txn-1', [0]
        ]);
        expect(mockQuota.noteImagesAdded).not.toHaveBeenCalled();
      });
    });

    describe('deleteTransaction', () => {
      it('backs the stored figure out in the same commit as the delete', async () => {
        mockFirestore.setMockDocument(
          `${TX}/txn-1`,
          createTransaction({ id: 'txn-1', goalId: 'g1', goalAmount: 92 })
        );
        seedGoal('g1', { linkedAmount: 100 });

        await service.deleteTransaction('txn-1');

        expect(await mockFirestore.getDocument(`${TX}/txn-1`)).toBeNull();
        expect((await goalDoc('g1'))?.['linkedAmount']).toBe(8);
        expect(mockFirestore.deleteDocumentSpy.calls.length).toBe(0);
      });

      it('deletes a linked row even when its goal is already gone', async () => {
        mockFirestore.setMockDocument(
          `${TX}/txn-1`,
          createTransaction({ id: 'txn-1', goalId: 'gone', goalAmount: 92 })
        );

        await service.deleteTransaction('txn-1');

        expect(await mockFirestore.getDocument(`${TX}/txn-1`)).toBeNull();
      });

      it('rejects a goal-linked delete offline, deleting nothing and backing nothing out', async () => {
        mockFirestore.setMockDocument(
          `${TX}/txn-1`,
          createTransaction({ id: 'txn-1', type: 'expense', goalId: 'g1', goalAmount: 92, receiptUrls: ['https://receipts/0'] })
        );
        seedGoal('g1', { linkedAmount: 100 });
        const offline = Object.assign(new Error('Failed to get document because the client is offline.'), { code: 'unavailable' });
        mockFirestore.beforeTransaction = () => {
          throw offline;
        };

        await expectAsync(service.deleteTransaction('txn-1')).withContext('its transaction needs the network').toBeRejectedWith(offline);

        expect(await mockFirestore.getDocument(`${TX}/txn-1`)).withContext('the row, still stored').not.toBeNull();
        expect((await goalDoc('g1'))?.['linkedAmount']).withContext('the goal\'s counter, as it stood').toBe(100);
        expect(mockFirestore.deleteDocumentSpy.calls.length).withContext('no plain delete in its place').toBe(0);
        expect(mockFirestore.commitBatchSpy.calls.length).withContext('no batch in its place').toBe(0);
        expect(mockStorage.deleteReceiptSlotsSpy.calls.length).withContext('its receipts, kept').toBe(0);
        expect(mockQuota.noteImagesRemoved).not.toHaveBeenCalled();
        expect(service.lastMutation()).withContext('no delete told to the page').toBeNull();
        expect(service.isLoading()).toBeFalse();
      });

      it('keeps the plain delete path for unlinked rows', async () => {
        mockFirestore.setMockDocument(`${TX}/txn-1`, createTransaction({ id: 'txn-1' }));

        await service.deleteTransaction('txn-1');

        expect(mockFirestore.deleteDocumentSpy.calls.length).toBe(1);
        expect(mockFirestore.runTransactionSpy.calls.length).toBe(0);
      });
    });
  });

  describe('the edit DTO the transaction form actually sends', () => {
    const TX = 'users/test-user-123/transactions';
    const GOALS = 'users/test-user-123/goals';

    /**
     * TransactionForm.onSubmit, edit branch: type/amount/currency/categoryId/
     * description/date always, and period, goalId, tags and location always
     * travelling too — an omitted key would leave a cleared select at its old
     * value, so the form installs them even when they are empty.
     */
    function formEditDto(
      overrides: Partial<CreateTransactionDTO> = {}
    ): CreateTransactionDTO {
      return {
        type: 'expense',
        amount: 100,
        currency: 'EUR',
        categoryId: 'food_restaurants',
        description: 'Dinner in Lisbon, with Ana',
        date: new Date(),
        period: undefined,
        goalId: undefined,
        tags: [],
        location: undefined,
        ...overrides
      };
    }

    /** A row written in March, when EUR bought 1.08 dollars. */
    function seedMarchRow(overrides: Partial<Transaction> = {}): void {
      mockFirestore.setMockDocument(
        `${TX}/txn-1`,
        createTransaction({
          id: 'txn-1',
          amount: 100,
          currency: 'EUR',
          exchangeRate: 1.08,
          amountInBaseCurrency: 108,
          baseCurrency: 'USD',
          description: 'Dinner in Lisbon',
          ...overrides
        })
      );
    }

    function seedGoal(id: string, overrides: Partial<Goal> = {}): void {
      mockFirestore.setMockDocument(`${GOALS}/${id}`, {
        id,
        userId: 'test-user-123',
        kind: 'saving',
        name: 'Emergency fund',
        targetAmount: 1000,
        contributedAmount: 0,
        linkedAmount: 0,
        currency: 'USD',
        isActive: true,
        createdAt: Timestamp.now(),
        updatedAt: Timestamp.now(),
        ...overrides
      });
    }

    function plainUpdatePayload(): Record<string, unknown> {
      const call = mockFirestore.updateDocumentSpy.calls
        .find(c => c.args[0] === `${TX}/txn-1`);
      return (call?.args[1] ?? {}) as Record<string, unknown>;
    }

    function rowUpdatePayload(): Record<string, unknown> {
      const call = mockFirestore.txUpdateSpy.calls
        .find(c => c.args[0] === `${TX}/txn-1`);
      return (call?.args[1] ?? {}) as Record<string, unknown>;
    }

    function goalUpdatePayload(goalId: string): Record<string, unknown> | undefined {
      const call = mockFirestore.txUpdateSpy.calls
        .find(c => c.args[0] === `${GOALS}/${goalId}`);
      return call?.args[1] as Record<string, unknown> | undefined;
    }

    async function goalDoc(id: string): Promise<Record<string, unknown> | null> {
      return mockFirestore.getDocument<Record<string, unknown>>(`${GOALS}/${id}`);
    }

    beforeEach(async () => {
      await new Promise(resolve => setTimeout(resolve, 0));
      currencyService.exchangeRates.set(new Map([['USD', 1], ['EUR', 0.8]]));
    });

    it('leaves the money snapshot alone when only the description changed', async () => {
      seedMarchRow();

      await service.updateTransaction('txn-1', formEditDto());

      const payload = plainUpdatePayload();
      expect(payload['description']).toBe('Dinner in Lisbon, with Ana');
      expect('exchangeRate' in payload).toBeFalse();
      expect('amountInBaseCurrency' in payload).toBeFalse();
      expect('baseCurrency' in payload).toBeFalse();
      expect('amount' in payload).toBeFalse();
      expect('currency' in payload).toBeFalse();
    });

    it('leaves the goal counter alone when only the description changed', async () => {
      seedMarchRow({ goalId: 'g1', goalAmount: 108 });
      seedGoal('g1', { linkedAmount: 108 });

      await service.updateTransaction('txn-1', formEditDto({ goalId: 'g1' }));

      expect('goalAmount' in rowUpdatePayload()).toBeFalse();
      expect(goalUpdatePayload('g1')).toBeUndefined();
      expect((await goalDoc('g1'))?.['linkedAmount']).toBe(108);
    });

    it('re-snapshots both figures when the amount really changed', async () => {
      seedMarchRow({ goalId: 'g1', goalAmount: 108 });
      seedGoal('g1', { linkedAmount: 108 });

      await service.updateTransaction('txn-1', formEditDto({ amount: 200, goalId: 'g1' }));

      const payload = rowUpdatePayload();
      expect(payload['amount']).toBe(200);
      expect(payload['currency']).toBe('EUR');
      expect(payload['exchangeRate']).toBe(1.25);
      expect(payload['amountInBaseCurrency']).toBe(250);
      expect(payload['baseCurrency']).toBe('USD');
      expect(payload['goalAmount']).toBe(250);
      expect((await goalDoc('g1'))?.['linkedAmount']).toBe(250);
    });

    it('re-snapshots when only the currency changed', async () => {
      seedMarchRow();

      await service.updateTransaction('txn-1', formEditDto({ currency: 'USD' }));

      const payload = plainUpdatePayload();
      expect(payload['currency']).toBe('USD');
      expect(payload['exchangeRate']).toBe(1);
      expect(payload['amountInBaseCurrency']).toBe(100);
    });

    it('keeps an unlinked edit on the offline-capable write', async () => {
      seedMarchRow();

      await service.updateTransaction('txn-1', formEditDto());

      expect(mockFirestore.runTransactionSpy.calls.length).toBe(0);
      expect(mockFirestore.updateDocumentSpy.calls.length).toBe(1);
      expect(mockFirestore.commitBatchSpy.calls.length).toBe(0);
    });

    it('keeps a private row\'s add and delete one plain write each, never a transaction', async () => {
      await service.addTransaction(formEditDto());
      seedMarchRow();
      await service.deleteTransaction('txn-1');

      expect(mockFirestore.addDocumentSpy.calls.length).toBe(1);
      expect(mockFirestore.deleteDocumentSpy.calls.map(call => call.args[0])).toEqual([`${TX}/txn-1`]);
      expect(mockFirestore.setDocumentSpy.calls.length).toBe(0);
      expect(mockFirestore.commitBatchSpy.calls.length).toBe(0);
      expect(mockFirestore.runTransactionSpy.calls.length).toBe(0);
    });

    it('does not load the sharing code for a private row', async () => {
      const load = spyOn(service as unknown as { ledgerShare: () => Promise<unknown> }, 'ledgerShare')
        .and.callThrough();
      seedMarchRow();

      await service.addTransaction(formEditDto());
      await service.updateTransaction('txn-1', formEditDto());
      await service.deleteTransaction('txn-1');

      expect(load).not.toHaveBeenCalled();
    });

    it('still routes a linked edit through the transaction', async () => {
      seedMarchRow({ goalId: 'g1', goalAmount: 108 });
      seedGoal('g1', { linkedAmount: 108 });

      await service.updateTransaction('txn-1', formEditDto({ amount: 200, goalId: 'g1' }));

      expect(mockFirestore.runTransactionSpy.calls.length).toBe(1);
      expect(mockFirestore.updateDocumentSpy.calls.length).toBe(0);
    });

    it('still unlinks when the goal select is cleared', async () => {
      seedMarchRow({ goalId: 'g1', goalAmount: 108 });
      seedGoal('g1', { linkedAmount: 108 });

      await service.updateTransaction('txn-1', formEditDto({ goalId: undefined }));

      const payload = rowUpdatePayload();
      expect(payload['goalId']).toEqual(deleteField());
      expect(payload['goalAmount']).toEqual(deleteField());
      expect((await goalDoc('g1'))?.['linkedAmount']).toBe(0);
    });
  });

  describe('getTransactions with filters', () => {
    beforeEach(() => {
      const transactions = createMixedTransactions();
      mockFirestore.setMockCollection('users/test-user-123/transactions', transactions);
    });

    it('should subscribe to collection', (done) => {
      service.getTransactions().subscribe(transactions => {
        expect(transactions).toBeDefined();
        expect(Array.isArray(transactions)).toBe(true);
        done();
      });
    });

    it('leaves the shared transactions signal untouched', (done) => {
      service.getTransactions().subscribe(result => {
        expect(result.length).toBeGreaterThan(0);
        expect(service.transactions()).toEqual([]);
        done();
      });
    });

    it('cannot repaint the dashboard from an importer-shaped narrow query', (done) => {
      service.getByDateRange(new Date(2020, 0, 1), new Date(2030, 11, 31)).subscribe(() => {
        const published = service.transactions();
        expect(published.length).toBeGreaterThan(0);

        service.getTransactions({ minAmount: 9_999_999 }).subscribe(result => {
          expect(result).toEqual([]);
          expect(service.transactions()).toEqual(published);
          done();
        });
      });
    });

    it('should add currency where clause when currency filter is set', (done) => {
      service.getTransactions({ currency: 'USD' }).subscribe(() => {
        const callArgs = mockFirestore.subscribeToCollectionAnswersSpy.mostRecent()?.args ?? [];
        const options = callArgs[1] as {
          where?: { field: string; op: string; value: unknown }[];
        } | undefined;
        expect(options?.where).toContain(
          jasmine.objectContaining({ field: 'currency', op: '==', value: 'USD' })
        );
        done();
      });
    });
  });

  describe('getTransactionsOnce', () => {
    const path = 'users/test-user-123/transactions';

    it('queries the same path and options as the live listener', async () => {
      mockFirestore.setMockCollection(path, []);
      const filters: TransactionFilters = {
        startDate: new Date(2026, 7, 1),
        endDate: new Date(2026, 7, 31),
        type: 'expense',
        categoryId: 'food_restaurants'
      };

      await service.getTransactionsOnce(filters);
      service.getTransactions(filters).subscribe().unsubscribe();

      const onceCall = mockFirestore.getCollectionSpy.mostRecent();
      const liveCall = mockFirestore.subscribeToCollectionAnswersSpy.mostRecent();
      expect(onceCall?.args[0]).toBe(path);
      expect(onceCall?.args).toEqual(liveCall?.args);
    });

    it('applies the same client-side filters as the live listener', async () => {
      const rows = [
        createTransaction({ id: 'txn-a', amount: 10 }),
        createTransaction({ id: 'txn-b', amount: 500 })
      ];
      mockFirestore.setMockCollection(path, rows);

      const result = await service.getTransactionsOnce({ minAmount: 100 });

      expect(result).toEqual([rows[1]]);
    });

    it('resolves empty signed out without touching the database', async () => {
      mockAuth.setMockUser(null);

      const result = await service.getTransactionsOnce();

      expect(result).toEqual([]);
      expect(mockFirestore.getCollectionSpy.calls.length).toBe(0);
    });
  });

  describe('getByDateRange', () => {
    it('should call getTransactions with date filters', (done) => {
      const start = new Date(2024, 0, 1);
      const end = new Date(2024, 11, 31);

      mockFirestore.setMockCollection('users/test-user-123/transactions', []);

      service.getByDateRange(start, end).subscribe(() => {
        expect(mockFirestore.subscribeToCollectionAnswersSpy.calls.length).toBeGreaterThan(0);
        done();
      });
    });

    it('publishes the result to the shared transactions signal', (done) => {
      const transactions = createMixedTransactions();
      mockFirestore.setMockCollection('users/test-user-123/transactions', transactions);

      service.getByDateRange(new Date(2020, 0, 1), new Date(2030, 11, 31)).subscribe(result => {
        expect(result.length).toBeGreaterThan(0);
        expect(service.transactions()).toEqual(result);
        done();
      });
    });
  });

  describe('sign-out reset', () => {
    it('clears the published window and mutation marker on the signed-out edge', (done) => {
      mockFirestore.setMockCollection('users/test-user-123/transactions', createMixedTransactions());

      service.getByDateRange(new Date(2020, 0, 1), new Date(2030, 11, 31)).subscribe(() => {
        expect(service.transactions().length).toBeGreaterThan(0);

        mockAuth.setMockUser(null);
        TestBed.tick();

        expect(service.transactions()).toEqual([]);
        expect(service.lastMutation()).toBeNull();
        done();
      });
    });

    it('resets on the signed-out edge only, never on a signed-in value', (done) => {
      mockFirestore.setMockCollection('users/test-user-123/transactions', createMixedTransactions());

      service.getByDateRange(new Date(2020, 0, 1), new Date(2030, 11, 31)).subscribe(() => {
        const published = service.transactions();
        expect(published.length).toBeGreaterThan(0);

        mockAuth.setAuthenticated(true, 'another-user');
        TestBed.tick();

        expect(service.transactions()).toEqual(published);
        done();
      });
    });
  });

  describe('getExpensesInRange', () => {
    it('returns only expenses and leaves the transactions signal untouched', (done) => {
      const transactions = createMixedTransactions();
      mockFirestore.setMockCollection('users/test-user-123/transactions', transactions);

      const expectedExpenseCount = transactions.filter(t => t.type === 'expense').length;

      service.getExpensesInRange(new Date(2026, 0, 1), new Date(2026, 5, 30)).subscribe(result => {
        expect(result.length).toBe(expectedExpenseCount);
        expect(result.every(t => t.type === 'expense')).toBe(true);
        expect(service.transactions()).toEqual([]);
        done();
      });
    });

    it('adds a categoryId where clause when a category filter is provided', (done) => {
      mockFirestore.setMockCollection('users/test-user-123/transactions', []);

      service.getExpensesInRange(new Date(2026, 0, 1), new Date(2026, 5, 30), 'food').subscribe(() => {
        const callArgs = mockFirestore.subscribeToCollectionAnswersSpy.mostRecent()?.args ?? [];
        const options = callArgs[1] as {
          where?: { field: string; op: string; value: unknown }[];
        } | undefined;
        expect(options?.where).toContain(
          jasmine.objectContaining({ field: 'categoryId', op: '==', value: 'food' })
        );
        expect(service.transactions()).toEqual([]);
        done();
      });
    });
  });

  describe('getTransactionsWithReceiptsOnce', () => {
    const path = 'users/test-user-123/transactions';

    it('queries the same where clause as the live listener', async () => {
      mockFirestore.setMockCollection(path, []);

      await service.getTransactionsWithReceiptsOnce();
      service.getTransactionsWithReceipts().subscribe().unsubscribe();

      expect(mockFirestore.getCollectionSpy.mostRecent()?.args[1])
        .toEqual(mockFirestore.subscribeToCollectionSpy.mostRecent()?.args[1]);
    });

    it('sorts newest first like the listener, regardless of storage order', async () => {
      const older = createTransaction({
        id: 'txn-old',
        date: Timestamp.fromDate(new Date(2026, 0, 1)),
        receiptUrl: 'https://storage.example.com/old.jpg'
      });
      const newer = createTransaction({
        id: 'txn-new',
        date: Timestamp.fromDate(new Date(2026, 5, 1)),
        receiptUrl: 'https://storage.example.com/new.jpg'
      });
      mockFirestore.setMockCollection(path, [older, newer]);

      const result = await service.getTransactionsWithReceiptsOnce();

      expect(result).toEqual([newer, older]);
    });

    it('resolves empty signed out without touching the database', async () => {
      mockAuth.setMockUser(null);

      const result = await service.getTransactionsWithReceiptsOnce();

      expect(result).toEqual([]);
      expect(mockFirestore.getCollectionSpy.calls.length).toBe(0);
    });
  });

  describe('getTransactions with a search query', () => {
    beforeEach(() => {
      const transactions = [
        createTransaction({ id: 'txn-coffee', description: 'Coffee at Starbucks' }),
        createTransaction({ id: 'txn-groceries', description: 'Groceries at Walmart' }),
        createTransaction({ id: 'txn-dinner', description: 'Dinner' })
      ];
      mockFirestore.setMockCollection('users/test-user-123/transactions', transactions);
    });

    it('narrows the emitted rows to matches', (done) => {
      service.getTransactions({ searchQuery: 'coffee' }).subscribe(result => {
        expect(result.map(t => t.id)).toEqual(['txn-coffee']);
        done();
      });
    });
  });

  describe('getRecentTransactions', () => {
    it('should request limited transactions', (done) => {
      mockFirestore.setMockCollection('users/test-user-123/transactions', []);

      service.getRecentTransactions(5).subscribe(() => {
        const callArgs = mockFirestore.subscribeToCollectionAnswersSpy.mostRecent()?.args ?? [];
        const options = callArgs[1] as Record<string, unknown> | undefined;
        expect(options?.['limit']).toBe(5);
        done();
      });
    });

    it('should default to 10 transactions', (done) => {
      mockFirestore.setMockCollection('users/test-user-123/transactions', []);

      service.getRecentTransactions().subscribe(() => {
        const callArgs = mockFirestore.subscribeToCollectionAnswersSpy.mostRecent()?.args ?? [];
        const options = callArgs[1] as Record<string, unknown> | undefined;
        expect(options?.['limit']).toBe(10);
        done();
      });
    });
  });

  describe('methods with no production caller', () => {
    it('no longer carries the monthly totals read or its category helper', () => {
      expect('getMonthlyTotals' in TransactionService.prototype).toBeFalse();
      expect('groupByCategory' in TransactionService.prototype).toBeFalse();
    });

    it('no longer carries the category getter', () => {
      expect('getByCategory' in TransactionService.prototype).toBeFalse();
    });
  });

  describe('a read held through a late stop', () => {
    const start = new Date(2026, 0, 1);
    const end = new Date(2026, 0, 31);
    const lunch = createTransaction({
      id: 'lunch', categoryId: 'food', date: Timestamp.fromDate(new Date(2026, 0, 10, 12)),
    });
    const rent = createTransaction({
      id: 'rent', categoryId: 'rent', date: Timestamp.fromDate(new Date(2026, 0, 11, 12)),
    });
    const ids = (rows: unknown): unknown => (rows as Transaction[]).map(row => row.id);

    const reads: {
      name: string;
      words: string;
      read: () => Observable<unknown>;
      told: (value: unknown) => unknown;
      expected: [unknown, unknown];
    }[] = [
      {
        name: 'getTransactions',
        words: 'transactions',
        read: () => service.getTransactions(),
        told: ids,
        expected: [['lunch'], ['lunch', 'rent']],
      },
      {
        name: 'getTransactionsInRange',
        words: 'transactions in a range',
        read: () => service.getTransactionsInRange(start, end),
        told: ids,
        expected: [['lunch'], ['lunch', 'rent']],
      },
      {
        name: 'getPeriodCategoryTotals',
        words: 'period totals by category',
        read: () => service.getPeriodCategoryTotals(start, end),
        told: value => (value as { byCategory: { categoryId: string }[] }).byCategory.map(total => total.categoryId),
        expected: [['food'], ['food', 'rent']],
      },
      {
        name: 'getExpensesInRange',
        words: 'expenses in a range',
        read: () => service.getExpensesInRange(start, end),
        told: ids,
        expected: [['lunch'], ['lunch', 'rent']],
      },
      {
        name: 'getRecentTransactions',
        words: 'recent transactions',
        read: () => service.getRecentTransactions(5),
        told: ids,
        expected: [['lunch'], ['lunch', 'rent']],
      },
      {
        name: 'getTransactionDatesForMonth',
        words: 'transaction dates',
        read: () => service.getTransactionDatesForMonth(2026, 0),
        told: value => [...(value as Map<string, string>).keys()],
        expected: [['2026-0-10'], ['2026-0-10', '2026-0-11']],
      },
    ];

    for (const { name, words, read, told, expected } of reads) {
      it(`${name} keeps what it answered, marks it stale and takes newer rows from a refresh`, () => {
        const heard = expectHeldUntilTheServerAnswers<Transaction, unknown>({
          listener: spyOn(mockFirestore, 'subscribeToCollectionAnswers'),
          read,
          first: [lunch],
          newer: [lunch, rent],
          owner: 'Transactions',
          words,
        });

        expect(heard.map(told)).withContext('what the page was told').toEqual(expected);
      });
    }

    it('getByDateRange keeps the shared rows under the mark, being built on getTransactions', () => {
      const heard = expectHeldUntilTheServerAnswers<Transaction, Transaction[]>({
        listener: spyOn(mockFirestore, 'subscribeToCollectionAnswers'),
        read: () => service.getByDateRange(start, end),
        first: [lunch],
        newer: [lunch, rent],
        owner: 'Transactions',
        words: 'transactions',
        shown: () => service.transactions(),
      });

      expect(heard.map(ids)).withContext('what the page was told').toEqual([['lunch'], ['lunch', 'rent']]);
      expect(ids(service.transactions())).withContext('the signal after the refresh').toEqual(['lunch', 'rent']);
    });

    it('opens the refreshed listener on the same path and query', () => {
      const listener = spyOn(mockFirestore, 'subscribeToCollectionAnswers');
      expectHeldUntilTheServerAnswers<Transaction, Transaction[]>({
        listener,
        read: () => service.getRecentTransactions(5),
        first: [lunch],
        newer: [lunch, rent],
        owner: 'Transactions',
        words: 'recent transactions',
      });

      expect(listener.calls.argsFor(1)).withContext('the listener the refresh opened').toEqual(listener.calls.argsFor(0));
      expect(listener.calls.argsFor(0)[0]).withContext('the path').toBe('users/test-user-123/transactions');
    });
  });
});

describe('TransactionService when the rates API answers with an error body', () => {
  const RATES_CACHE_KEY = 'home-account.exchangeRates';
  const TX = 'users/test-user-123/transactions';
  const GOALS = 'users/test-user-123/goals';

  let service: TransactionService;
  let mockFirestore: MockFirestoreService;
  let mockAuth: MockAuthService;
  let mockStorage: MockStorageService;
  let mockQuota: jasmine.SpyObj<ReceiptQuotaService>;

  beforeEach(() => {
    localStorage.removeItem(RATES_CACHE_KEY);

    spyOn(window, 'fetch').and.callFake(async () =>
      new Response(
        JSON.stringify({ result: 'error', 'error-type': 'rate-limited' }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );

    mockQuota = jasmine.createSpyObj<ReceiptQuotaService>('ReceiptQuotaService', [
      'canAddImages', 'noteImagesAdded', 'noteImagesRemoved', 'invalidateCount',
    ]);
    mockQuota.canAddImages.and.resolveTo(true);

    TestBed.configureTestingModule({
      providers: [
        TransactionService,
        CurrencyService,
        { provide: FirestoreService, useClass: MockFirestoreService },
        { provide: AuthService, useClass: MockAuthService },
        { provide: StorageService, useClass: MockStorageService },
        { provide: ReceiptQuotaService, useValue: mockQuota }
      ]
    });

    mockFirestore = TestBed.inject(FirestoreService) as unknown as MockFirestoreService;
    mockAuth = TestBed.inject(AuthService) as unknown as MockAuthService;
    mockStorage = TestBed.inject(StorageService) as unknown as MockStorageService;
    service = TestBed.inject(TransactionService);

    mockAuth.setAuthenticated(true);
  });

  afterEach(() => {
    mockFirestore.clearMocks();
    mockAuth.clearMocks();
    mockStorage.clearMocks();
    localStorage.removeItem(RATES_CACHE_KEY);
  });

  it('persists a JPY row converted through the fallback table, not 1:1', async () => {
    await service.addTransaction({
      type: 'expense',
      amount: 1000,
      currency: 'JPY',
      categoryId: 'food_restaurants',
      description: 'Ramen',
      date: new Date()
    });

    const written =
      mockFirestore.addDocumentSpy.mostRecent()?.args[1] as Record<string, unknown>;
    expect(written['exchangeRate']).toBeCloseTo(1 / 149.5, 6);
    expect(written['exchangeRate']).not.toBe(1);
    expect(written['amountInBaseCurrency']).toBeCloseTo(1000 / 149.5, 2);
    expect(written['amountInBaseCurrency']).not.toBe(1000);
    expect(written['baseCurrency']).toBe('USD');
  });

  it('moves a USD goal counter by the converted figure for a JPY link', async () => {
    mockFirestore.setMockDocument(`${GOALS}/g1`, {
      id: 'g1',
      userId: 'test-user-123',
      kind: 'saving',
      name: 'Emergency fund',
      targetAmount: 1000,
      contributedAmount: 0,
      linkedAmount: 0,
      currency: 'USD',
      isActive: true,
      createdAt: Timestamp.now(),
      updatedAt: Timestamp.now()
    });

    const id = await service.addTransaction({
      type: 'expense',
      amount: 1000,
      currency: 'JPY',
      categoryId: 'food_restaurants',
      description: 'Transfer to savings',
      date: new Date(),
      goalId: 'g1'
    });

    const [rowPath, row] =
      (mockFirestore.txSetSpy.mostRecent()?.args ?? []) as [string, Record<string, unknown>];
    expect(rowPath).toBe(`${TX}/${id}`);
    expect(row['goalAmount']).toBeCloseTo(6.69, 2);
    expect(row['goalAmount']).not.toBe(1000);

    const goal = await mockFirestore.getDocument<Record<string, unknown>>(`${GOALS}/g1`);
    expect(goal?.['linkedAmount']).toBeCloseTo(6.69, 2);
    expect(goal?.['linkedAmount']).not.toBe(1000);
  });
});

describe('TransactionService addSplitTransaction', () => {
  const TX = 'users/test-user-123/transactions';

  let service: TransactionService;
  let mockFirestore: MockFirestoreService;
  let mockAuth: MockAuthService;
  let mockStorage: MockStorageService;
  let mockQuota: jasmine.SpyObj<ReceiptQuotaService>;
  let mockBudget: jasmine.SpyObj<BudgetService>;
  let currencyService: CurrencyService;

  function dto(
    amount: number,
    categoryId: string,
    overrides: Partial<CreateTransactionDTO> = {}
  ): CreateTransactionDTO {
    return {
      type: 'expense',
      amount,
      currency: 'USD',
      categoryId,
      description: 'Weekend shopping',
      date: new Date('2026-06-01'),
      note: 'Paid by card',
      tags: ['errand'],
      period: 'monthly',
      location: { name: 'Costco' },
      ...overrides
    };
  }

  beforeEach(() => {
    localStorage.removeItem('home-account.exchangeRates');

    mockQuota = jasmine.createSpyObj<ReceiptQuotaService>('ReceiptQuotaService', [
      'canAddImages', 'noteImagesAdded', 'noteImagesRemoved', 'invalidateCount',
    ]);
    mockQuota.canAddImages.and.resolveTo(true);
    mockBudget = jasmine.createSpyObj<BudgetService>('BudgetService', ['recalculateBudgetsForCategory']);
    mockBudget.recalculateBudgetsForCategory.and.resolveTo();

    spyOn(window, 'fetch').and.rejectWith(new Error('network disabled in specs'));

    TestBed.configureTestingModule({
      providers: [
        TransactionService,
        CurrencyService,
        { provide: FirestoreService, useClass: MockFirestoreService },
        { provide: AuthService, useClass: MockAuthService },
        { provide: StorageService, useClass: MockStorageService },
        { provide: ReceiptQuotaService, useValue: mockQuota },
        { provide: BudgetService, useValue: mockBudget }
      ]
    });

    mockFirestore = TestBed.inject(FirestoreService) as unknown as MockFirestoreService;
    mockAuth = TestBed.inject(AuthService) as unknown as MockAuthService;
    mockStorage = TestBed.inject(StorageService) as unknown as MockStorageService;
    currencyService = TestBed.inject(CurrencyService);
    service = TestBed.inject(TransactionService);

    mockAuth.setAuthenticated(true);
    currencyService.exchangeRates.set(new Map([['USD', 1], ['EUR', 0.92], ['THB', 34.5]]));
    spyOn(currencyService, 'ensureRatesLoaded').and.resolveTo();
  });

  afterEach(() => {
    mockFirestore.clearMocks();
    mockAuth.clearMocks();
    mockStorage.clearMocks();
  });

  it("writes the remainder and each part as sibling rows sharing the first row's id, in one transaction", async () => {
    await service.addSplitTransaction(dto(100, 'cat-food'), [{ categoryId: 'cat-home', amount: 30 }]);

    expect(mockFirestore.runTransactionSpy.calls.length).toBe(1);
    expect(mockFirestore.txSetSpy.calls.length).toBe(2);

    const [firstPath, firstRow] = mockFirestore.txSetSpy.calls[0].args as [string, Record<string, unknown>];
    const [, secondRow] = mockFirestore.txSetSpy.calls[1].args as [string, Record<string, unknown>];
    const firstId = firstPath.split('/').pop();

    expect(firstRow['amount']).toBe(70);
    expect(firstRow['categoryId']).toBe('cat-food');
    expect(firstRow['splitGroupId']).toBe(firstId);
    expect(firstRow['note']).toBe('Paid by card');

    expect(secondRow['amount']).toBe(30);
    expect(secondRow['categoryId']).toBe('cat-home');
    expect(secondRow['splitGroupId']).toBe(firstId);
    expect('note' in secondRow).toBeFalse();

    for (const field of
      ['type', 'currency', 'exchangeRate', 'baseCurrency', 'description', 'date', 'tags', 'location', 'period'] as const
    ) {
      expect(secondRow[field]).toEqual(firstRow[field]);
    }
  });

  it('returns the ids in write order, first row first', async () => {
    const ids = await service.addSplitTransaction(dto(100, 'cat-food'), [{ categoryId: 'cat-home', amount: 30 }]);

    const paths = mockFirestore.txSetSpy.calls.map(call => (call.args[0] as string));
    expect(ids).toEqual(paths.map(path => path.split('/').pop() as string));
    expect(ids.length).toBe(2);
  });

  it("converts each row's amount into the base currency at the purchase's own rate", async () => {
    const user = mockAuth.currentUser();
    mockAuth.setMockUser({ ...user!, preferences: { ...user!.preferences, baseCurrency: 'EUR' } });
    currencyService.exchangeRates.set(new Map([['USD', 1], ['EUR', 1.5]]));

    await service.addSplitTransaction(dto(100, 'cat-food'), [{ categoryId: 'cat-home', amount: 30 }]);

    const [, firstRow] = mockFirestore.txSetSpy.calls[0].args as [string, Record<string, unknown>];
    const [, secondRow] = mockFirestore.txSetSpy.calls[1].args as [string, Record<string, unknown>];
    expect(firstRow['amountInBaseCurrency']).toBe(105);
    expect(secondRow['amountInBaseCurrency']).toBe(45);
  });

  it("rounds a part to its currency's minor unit, matching what splitRemainder already subtracted", async () => {
    await service.addSplitTransaction(dto(100, 'cat-food'), [{ categoryId: 'cat-home', amount: 10.005 }]);

    const [, firstRow] = mockFirestore.txSetSpy.calls[0].args as [string, Record<string, unknown>];
    const [, secondRow] = mockFirestore.txSetSpy.calls[1].args as [string, Record<string, unknown>];
    expect(secondRow['amount']).toBe(10.01);
    expect(firstRow['amount']).toBe(89.99);
  });

  it('recalculates budgets once per distinct expense category', async () => {
    await service.addSplitTransaction(dto(100, 'cat-food'), [
      { categoryId: 'cat-home', amount: 30 },
      { categoryId: 'cat-transport', amount: 10 },
      { categoryId: 'cat-food', amount: 5 }
    ]);

    expect(mockBudget.recalculateBudgetsForCategory).toHaveBeenCalledTimes(3);
    expect(mockBudget.recalculateBudgetsForCategory).toHaveBeenCalledWith('cat-food');
    expect(mockBudget.recalculateBudgetsForCategory).toHaveBeenCalledWith('cat-home');
    expect(mockBudget.recalculateBudgetsForCategory).toHaveBeenCalledWith('cat-transport');
  });

  it('does not recalculate budgets for an income split', async () => {
    await service.addSplitTransaction(
      dto(100, 'cat-salary', { type: 'income' }),
      [{ categoryId: 'cat-bonus', amount: 30 }]
    );

    expect(mockBudget.recalculateBudgetsForCategory).not.toHaveBeenCalled();
  });

  it('notes the receipt quota after the rows commit even when the budget recompute rejects', async () => {
    const file = new File(['receipt'], 'receipt.jpg', { type: 'image/jpeg' });
    mockBudget.recalculateBudgetsForCategory.and.rejectWith(new Error('budget recompute failed'));

    await expectAsync(
      service.addSplitTransaction(
        { ...dto(100, 'cat-food'), receiptFiles: [file] },
        [{ categoryId: 'cat-home', amount: 30 }]
      )
    ).toBeRejectedWithError(SaveLandedError);

    expect(mockFirestore.runTransactionSpy.calls.length).toBe(1);
    expect(mockQuota.noteImagesAdded).toHaveBeenCalledWith(1);
  });

  it("uploads receipts to the first row's id, leaves the parts clean, and notes the quota after commit", async () => {
    const file = new File(['receipt'], 'receipt.jpg', { type: 'image/jpeg' });

    const ids = await service.addSplitTransaction(
      { ...dto(100, 'cat-food'), receiptFiles: [file] },
      [{ categoryId: 'cat-home', amount: 30 }]
    );

    expect(mockStorage.uploadReceiptSpy.calls.length).toBe(1);
    expect(mockStorage.uploadReceiptSpy.calls[0].args).toEqual(['test-user-123', ids[0], file, 0]);

    const [, firstRow] = mockFirestore.txSetSpy.calls[0].args as [string, Record<string, unknown>];
    const [, secondRow] = mockFirestore.txSetSpy.calls[1].args as [string, Record<string, unknown>];
    expect(firstRow['receiptCount']).toBe(1);
    expect(firstRow['receiptUrl']).toBeDefined();
    expect(firstRow['receiptUrls']).toEqual([firstRow['receiptUrl']]);
    expect('receiptUrl' in secondRow).toBeFalse();
    expect('receiptUrls' in secondRow).toBeFalse();
    expect('receiptCount' in secondRow).toBeFalse();

    expect(mockQuota.noteImagesAdded).toHaveBeenCalledWith(1);
  });

  it('rejects over the receipt quota and writes nothing', async () => {
    mockQuota.canAddImages.and.resolveTo(false);
    const file = new File(['receipt'], 'receipt.jpg', { type: 'image/jpeg' });

    await expectAsync(
      service.addSplitTransaction(
        { ...dto(100, 'cat-food'), receiptFiles: [file] },
        [{ categoryId: 'cat-home', amount: 30 }]
      )
    ).toBeRejectedWithError(RECEIPT_IMAGE_LIMIT_ERROR);

    expect(mockStorage.uploadReceiptSpy.calls.length).toBe(0);
    expect(mockFirestore.runTransactionSpy.calls.length).toBe(0);
  });

  it('refuses a split naming a goal, before any write', async () => {
    await expectAsync(
      service.addSplitTransaction(
        dto(100, 'cat-food', { goalId: 'g1' }),
        [{ categoryId: 'cat-home', amount: 30 }]
      )
    ).toBeRejectedWithError(SPLIT_REFUSED);

    expect(mockFirestore.runTransactionSpy.calls.length).toBe(0);
  });

  it('refuses parts that leave no positive remainder', async () => {
    await expectAsync(
      service.addSplitTransaction(dto(100, 'cat-food'), [{ categoryId: 'cat-home', amount: 100 }])
    ).toBeRejectedWithError(SPLIT_REFUSED);

    expect(mockFirestore.runTransactionSpy.calls.length).toBe(0);
  });

  it('refuses a part with no category, before any write', async () => {
    await expectAsync(
      service.addSplitTransaction(dto(100, 'cat-food'), [{ categoryId: '', amount: 30 }])
    ).toBeRejectedWithError(SPLIT_REFUSED);

    expect(mockFirestore.runTransactionSpy.calls.length).toBe(0);
  });

  it('deletes uploaded slots best-effort when the commit fails after a successful upload', async () => {
    const file = new File(['receipt'], 'receipt.jpg', { type: 'image/jpeg' });
    spyOn(mockFirestore, 'runTransaction').and.rejectWith(new Error('offline'));

    await expectAsync(
      service.addSplitTransaction(
        { ...dto(100, 'cat-food'), receiptFiles: [file] },
        [{ categoryId: 'cat-home', amount: 30 }]
      )
    ).toBeRejectedWithError('offline');

    expect(mockQuota.noteImagesAdded).not.toHaveBeenCalled();
    expect(mockStorage.deleteReceiptSlotsSpy.calls.length).toBe(1);
    expect(mockStorage.deleteReceiptSlotsSpy.mostRecent()?.args[2]).toEqual([0]);
  });

  it('marks every part as not itself the posting of a rule, whatever the purchase was', async () => {
    await service.addSplitTransaction(
      dto(100, 'cat-food', { isRecurring: true, recurringId: 'rule-1' }),
      [{ categoryId: 'cat-home', amount: 30 }]
    );

    const [, firstRow] = mockFirestore.txSetSpy.calls[0].args as [string, Record<string, unknown>];
    const [, secondRow] = mockFirestore.txSetSpy.calls[1].args as [string, Record<string, unknown>];
    expect(firstRow['isRecurring']).toBe(true);
    expect(secondRow['isRecurring']).toBe(false);
    expect('recurringId' in secondRow).toBeFalse();
  });

  it("records one add mutation at the first row's id", async () => {
    const ids = await service.addSplitTransaction(dto(100, 'cat-food'), [{ categoryId: 'cat-home', amount: 30 }]);

    expect(service.lastMutation()).toEqual(jasmine.objectContaining({
      kind: 'add',
      id: ids[0],
      date: Timestamp.fromDate(new Date('2026-06-01'))
    }));
  });

  it('writes at the expected document paths', async () => {
    const ids = await service.addSplitTransaction(dto(100, 'cat-food'), [{ categoryId: 'cat-home', amount: 30 }]);

    const paths = mockFirestore.txSetSpy.calls.map(call => call.args[0]);
    expect(paths).toEqual([`${TX}/${ids[0]}`, `${TX}/${ids[1]}`]);
  });

  describe('splitTransaction', () => {
    function seedRow(overrides: Partial<Transaction> = {}): void {
      mockFirestore.setMockDocument(`${TX}/tx-1`, createTransaction({
        amount: 100,
        currency: 'USD',
        exchangeRate: 1.5,
        amountInBaseCurrency: 150,
        categoryId: 'cat-food',
        note: 'n',
        tags: ['t'],
        ...overrides
      }));
    }

    it("shrinks the stored row to its remainder and creates each part, in one transaction", async () => {
      const date = Timestamp.fromDate(new Date('2026-06-01'));
      seedRow({
        location: { name: 'Market' },
        period: 'monthly',
        baseCurrency: 'EUR',
        date,
        description: 'Weekend market run'
      });

      const ids = await service.splitTransaction('tx-1', [{ categoryId: 'cat-home', amount: 30 }]);

      expect(mockFirestore.runTransactionSpy.calls.length).toBe(1);
      expect(mockFirestore.txUpdateSpy.calls.length).toBe(1);
      expect(mockFirestore.txSetSpy.calls.length).toBe(1);

      const [updatePath, updateData] =
        mockFirestore.txUpdateSpy.calls[0].args as [string, Record<string, unknown>];
      expect(updatePath).toBe(`${TX}/tx-1`);
      expect(Object.keys(updateData).sort())
        .toEqual(['amount', 'amountInBaseCurrency', 'splitGroupId', 'updatedAt'].sort());
      expect(updateData['amount']).toBe(70);
      expect(updateData['amountInBaseCurrency']).toBe(105);
      expect(updateData['splitGroupId']).toBe('tx-1');

      const [partPath, partRow] =
        mockFirestore.txSetSpy.calls[0].args as [string, Record<string, unknown>];
      expect(partRow['amount']).toBe(30);
      expect(partRow['amountInBaseCurrency']).toBe(45);
      expect(partRow['categoryId']).toBe('cat-home');
      expect(partRow['splitGroupId']).toBe('tx-1');
      expect(partRow['isRecurring']).toBe(false);
      expect('note' in partRow).toBeFalse();
      expect('receiptUrl' in partRow).toBeFalse();
      expect('receiptUrls' in partRow).toBeFalse();
      expect('goalId' in partRow).toBeFalse();
      expect('recurringId' in partRow).toBeFalse();

      expect(partRow['type']).toBe('expense');
      expect(partRow['currency']).toBe('USD');
      expect(partRow['exchangeRate']).toBe(1.5);
      expect(partRow['baseCurrency']).toBe('EUR');
      expect(partRow['description']).toBe('Weekend market run');
      expect((partRow['date'] as Timestamp).toMillis()).toBe(date.toMillis());
      expect(partRow['tags']).toEqual(['t']);
      expect(partRow['location']).toEqual({ name: 'Market' });
      expect(partRow['period']).toBe('monthly');

      expect(ids).toEqual([partPath.split('/').pop() as string]);
    });

    it("rounds a part to its currency's minor unit, matching what splitRemainder already subtracted", async () => {
      seedRow();

      await service.splitTransaction('tx-1', [{ categoryId: 'cat-home', amount: 10.005 }]);

      const [, updateData] = mockFirestore.txUpdateSpy.calls[0].args as [string, Record<string, unknown>];
      const [, partRow] = mockFirestore.txSetSpy.calls[0].args as [string, Record<string, unknown>];
      expect(partRow['amount']).toBe(10.01);
      expect(updateData['amount']).toBe(89.99);
    });

    it('joins the group a row is already part of, without rewriting the field', async () => {
      seedRow({ splitGroupId: 'tx-0' });

      await service.splitTransaction('tx-1', [{ categoryId: 'cat-home', amount: 30 }]);

      const [, updateData] = mockFirestore.txUpdateSpy.calls[0].args as [string, Record<string, unknown>];
      expect('splitGroupId' in updateData).toBeFalse();

      const [, partRow] = mockFirestore.txSetSpy.calls[0].args as [string, Record<string, unknown>];
      expect(partRow['splitGroupId']).toBe('tx-0');
    });

    it('computes the remainder from a fresh read, not the caller\'s stale view', async () => {
      seedRow();
      mockFirestore.beforeTransaction = () => seedRow({ amount: 40, amountInBaseCurrency: 60 });

      await service.splitTransaction('tx-1', [{ categoryId: 'cat-home', amount: 30 }]);

      const [, updateData] = mockFirestore.txUpdateSpy.calls[0].args as [string, Record<string, unknown>];
      expect(updateData['amount']).toBe(10);
    });

    it('refuses a fresh-read amount the parts cannot fit under, even though the stale view had room', async () => {
      seedRow();
      mockFirestore.beforeTransaction = () => seedRow({ amount: 40, amountInBaseCurrency: 60 });

      await expectAsync(
        service.splitTransaction('tx-1', [{ categoryId: 'cat-home', amount: 50 }])
      ).toBeRejectedWithError(SPLIT_REFUSED);

      expect(mockFirestore.txUpdateSpy.calls.length).toBe(0);
      expect(mockFirestore.txSetSpy.calls.length).toBe(0);
    });

    it('refuses to split a row linked to a goal, before any write', async () => {
      seedRow({ goalId: 'g1', goalAmount: 92 });

      await expectAsync(
        service.splitTransaction('tx-1', [{ categoryId: 'cat-home', amount: 30 }])
      ).toBeRejectedWithError(SPLIT_REFUSED);

      expect(mockFirestore.txUpdateSpy.calls.length).toBe(0);
      expect(mockFirestore.txSetSpy.calls.length).toBe(0);
    });

    it('rejects a row that no longer exists', async () => {
      await expectAsync(
        service.splitTransaction('does-not-exist', [{ categoryId: 'cat-home', amount: 30 }])
      ).toBeRejectedWithError('Transaction not found');

      expect(mockFirestore.txUpdateSpy.calls.length).toBe(0);
      expect(mockFirestore.txSetSpy.calls.length).toBe(0);
    });

    it('refuses parts that leave no positive remainder', async () => {
      seedRow();

      await expectAsync(
        service.splitTransaction('tx-1', [{ categoryId: 'cat-home', amount: 100 }])
      ).toBeRejectedWithError(SPLIT_REFUSED);

      expect(mockFirestore.txUpdateSpy.calls.length).toBe(0);
      expect(mockFirestore.txSetSpy.calls.length).toBe(0);
    });

    it('refuses a part with no category, before any write', async () => {
      seedRow();

      await expectAsync(
        service.splitTransaction('tx-1', [{ categoryId: '', amount: 30 }])
      ).toBeRejectedWithError(SPLIT_REFUSED);

      expect(mockFirestore.txUpdateSpy.calls.length).toBe(0);
      expect(mockFirestore.txSetSpy.calls.length).toBe(0);
    });

    it('recalculates budgets once per distinct expense category', async () => {
      seedRow();

      await service.splitTransaction('tx-1', [
        { categoryId: 'cat-home', amount: 20 },
        { categoryId: 'cat-transport', amount: 10 },
        { categoryId: 'cat-food', amount: 5 }
      ]);

      expect(mockBudget.recalculateBudgetsForCategory).toHaveBeenCalledTimes(3);
      expect(mockBudget.recalculateBudgetsForCategory).toHaveBeenCalledWith('cat-food');
      expect(mockBudget.recalculateBudgetsForCategory).toHaveBeenCalledWith('cat-home');
      expect(mockBudget.recalculateBudgetsForCategory).toHaveBeenCalledWith('cat-transport');
    });

    it('does not recalculate budgets for an income row', async () => {
      mockFirestore.setMockDocument(`${TX}/tx-1`, createTransaction({
        type: 'income',
        amount: 100,
        currency: 'USD',
        exchangeRate: 1.5,
        amountInBaseCurrency: 150,
        categoryId: 'cat-salary'
      }));

      await service.splitTransaction('tx-1', [{ categoryId: 'cat-bonus', amount: 30 }]);

      expect(mockBudget.recalculateBudgetsForCategory).not.toHaveBeenCalled();
    });

    it('records one update mutation at the split row\'s id', async () => {
      const date = Timestamp.fromDate(new Date('2026-06-01'));
      seedRow({ date });

      await service.splitTransaction('tx-1', [{ categoryId: 'cat-home', amount: 30 }]);

      expect(service.lastMutation()).toEqual(jasmine.objectContaining({
        kind: 'update',
        id: 'tx-1',
        date
      }));
    });
  });

  describe('a save whose write landed while its budget step failed', () => {
    const failure = new Error('budget recompute failed');

    function seedRow(overrides: Partial<Transaction> = {}): void {
      mockFirestore.setMockDocument(`${TX}/tx-1`, createTransaction({
        type: 'expense',
        amount: 100,
        currency: 'USD',
        exchangeRate: 1,
        amountInBaseCurrency: 100,
        categoryId: 'cat-food',
        ...overrides
      }));
    }

    /** Fails the budget step, and keeps what `lastMutation` read as it began. */
    function failBudgetStep(): { mutationAtStep: () => unknown } {
      let seen: unknown = 'the budget step was never reached';
      mockBudget.recalculateBudgetsForCategory.and.callFake(() => {
        seen = service.lastMutation();
        return Promise.reject(failure);
      });
      return { mutationAtStep: () => seen };
    }

    const rejectionOf = (write: Promise<unknown>): Promise<unknown> => write.then(() => null, error => error);

    it('says an added expense landed, by its id, with the failure as the cause, and tells the add', async () => {
      const step = failBudgetStep();

      const rejection = await rejectionOf(service.addTransaction(dto(40, 'cat-food')));

      expect(rejection).toBeInstanceOf(SaveLandedError);
      const landed = rejection as SaveLandedError;
      expect(landed.cause).toBe(failure);
      expect(mockFirestore.addDocumentSpy.calls.length).withContext('the one write that stored the row').toBe(1);
      expect(landed.id).withContext('the id the write answered').toMatch(/^mock-id-/);
      expect(step.mutationAtStep()).withContext('no mutation told before the budget step has settled').toBeNull();
      expect(service.lastMutation()).toEqual(jasmine.objectContaining({ kind: 'add', id: landed.id }));
      expect(service.isLoading()).toBeFalse();
    });

    it('rejects with the plain error and tells no add when the write of an expense is refused', async () => {
      const refused = Object.assign(new Error('Missing or insufficient permissions.'), { code: 'permission-denied' });
      spyOn(mockFirestore, 'addDocument').and.rejectWith(refused);

      await expectAsync(service.addTransaction(dto(40, 'cat-food'))).toBeRejectedWith(refused);

      expect(service.lastMutation()).toBeNull();
      expect(mockBudget.recalculateBudgetsForCategory).not.toHaveBeenCalled();
    });

    it('says a split purchase landed, by the id of its first row', async () => {
      failBudgetStep();

      const rejection = await rejectionOf(
        service.addSplitTransaction(dto(100, 'cat-food'), [{ categoryId: 'cat-home', amount: 30 }])
      );

      expect(rejection).toBeInstanceOf(SaveLandedError);
      const landed = rejection as SaveLandedError;
      expect(landed.cause).toBe(failure);
      const [firstPath] = mockFirestore.txSetSpy.calls[0].args as [string];
      expect(`${TX}/${landed.id}`).withContext('the first row written').toBe(firstPath);
      expect(service.lastMutation()).toEqual(jasmine.objectContaining({ kind: 'add', id: landed.id }));
    });

    it('says an edit landed, and tells the update', async () => {
      seedRow();
      const step = failBudgetStep();

      const rejection = await rejectionOf(service.updateTransaction('tx-1', { description: 'Renamed' }));

      expect(rejection).toBeInstanceOf(SaveLandedError);
      expect((rejection as SaveLandedError).id).toBe('tx-1');
      expect((rejection as SaveLandedError).cause).toBe(failure);
      expect((await mockFirestore.getDocument<Transaction>(`${TX}/tx-1`))?.description).withContext('the stored row').toBe('Renamed');
      expect(step.mutationAtStep()).withContext('no mutation told before the budget step has settled').toBeNull();
      expect(service.lastMutation()).toEqual(jasmine.objectContaining({ kind: 'update', id: 'tx-1' }));
      expect(service.isLoading()).toBeFalse();
    });

    it('rejects with the plain error and tells no update when the write of an edit is refused', async () => {
      seedRow();
      const refused = Object.assign(new Error('Missing or insufficient permissions.'), { code: 'permission-denied' });
      spyOn(mockFirestore, 'updateDocument').and.rejectWith(refused);

      await expectAsync(service.updateTransaction('tx-1', { description: 'Renamed' })).toBeRejectedWith(refused);

      expect(service.lastMutation()).toBeNull();
      expect(mockBudget.recalculateBudgetsForCategory).not.toHaveBeenCalled();
    });

    it('says the split of a stored row landed, and tells the update', async () => {
      seedRow();
      failBudgetStep();

      const rejection = await rejectionOf(service.splitTransaction('tx-1', [{ categoryId: 'cat-home', amount: 30 }]));

      expect(rejection).toBeInstanceOf(SaveLandedError);
      expect((rejection as SaveLandedError).id).toBe('tx-1');
      expect(mockFirestore.runTransactionSpy.calls.length).withContext('the one commit that split it').toBe(1);
      expect(service.lastMutation()).toEqual(jasmine.objectContaining({ kind: 'update', id: 'tx-1' }));
    });

    it('keeps SPLIT_REFUSED a plain error, raised before any commit', async () => {
      seedRow({ goalId: 'g1' });

      await expectAsync(service.splitTransaction('tx-1', [{ categoryId: 'cat-home', amount: 30 }]))
        .toBeRejectedWithError(SPLIT_REFUSED);

      expect(mockBudget.recalculateBudgetsForCategory).not.toHaveBeenCalled();
    });
  });
});

describe('TransactionService and the household copies', () => {
  const UID = 'test-user-123';
  const TX = `users/${UID}/transactions`;
  const GOALS = `users/${UID}/goals`;
  const INDEX = `users/${UID}/households`;
  const H1 = shareKey('h1');
  const G1 = new Timestamp(1_790_000_000, 123_456_000);

  /** The service's one way to the sharing code, a dynamic import. */
  interface SharingLoader { ledgerShare: () => Promise<LedgerShareService> }

  let service: TransactionService;
  let mockFirestore: MockFirestoreService;
  let mockAuth: MockAuthService;
  let mockStorage: MockStorageService;
  let mockQuota: jasmine.SpyObj<ReceiptQuotaService>;
  let mockBudget: jasmine.SpyObj<BudgetService>;
  let ledger: LedgerShareService;
  let load: jasmine.Spy;

  function dto(overrides: Partial<CreateTransactionDTO> = {}): CreateTransactionDTO {
    return {
      type: 'expense',
      amount: 100,
      currency: 'USD',
      categoryId: 'food_groceries',
      description: 'Shared',
      date: new Date('2026-09-20T12:00:00Z'),
      ...overrides
    };
  }

  const receipt = () => new File(['receipt-bytes'], 'receipt.jpg', { type: 'image/jpeg' });

  /** txn-1, shared into h1 unless the overrides say otherwise. */
  function seedRow(overrides: Partial<Transaction> = {}): Transaction {
    const row = createTransaction({
      id: 'txn-1',
      categoryId: 'food_groceries',
      description: 'Before',
      sharedWith: [H1],
      ...overrides
    });
    mockFirestore.setMockDocument(`${TX}/txn-1`, row);
    return row;
  }

  function seedGoal(id = 'g1'): void {
    mockFirestore.setMockDocument(`${GOALS}/${id}`, {
      id,
      userId: UID,
      kind: 'saving',
      name: 'Holiday',
      targetAmount: 1000,
      contributedAmount: 0,
      linkedAmount: 100,
      currency: 'USD',
      isActive: true,
      createdAt: Timestamp.now(),
      updatedAt: Timestamp.now()
    });
  }

  /** The account's index: h1 live, h2 ended and not yet cleaned up. */
  function seedIndex(): void {
    mockFirestore.setMockCollection(INDEX, [
      { id: 'h1', since: G1, role: 'member', name: 'Home', joinedAt: G1 },
      { id: 'h2', since: G1, role: 'member', name: 'Flat', joinedAt: G1, endedAt: G1 }
    ]);
  }

  const copyPath = (hid: string, txId: string) => `households/${hid}/ledger/${UID}_${txId}`;

  const isCopyCommit = (call: { method: string; ops?: readonly BatchOp[] }) =>
    call.method === 'commitBatch' && !!call.ops?.some(op => op.path.startsWith('households/'));

  beforeEach(() => {
    localStorage.removeItem(ledgerJournalKey(UID));
    mockQuota = jasmine.createSpyObj<ReceiptQuotaService>('ReceiptQuotaService', [
      'canAddImages', 'noteImagesAdded', 'noteImagesRemoved', 'invalidateCount',
    ]);
    mockQuota.canAddImages.and.resolveTo(true);
    mockBudget = jasmine.createSpyObj<BudgetService>('BudgetService', ['recalculateBudgetsForCategory']);
    mockBudget.recalculateBudgetsForCategory.and.resolveTo();

    TestBed.configureTestingModule({
      providers: [
        TransactionService,
        { provide: FirestoreService, useClass: MockFirestoreService },
        { provide: AuthService, useClass: MockAuthService },
        { provide: StorageService, useClass: MockStorageService },
        { provide: ReceiptQuotaService, useValue: mockQuota },
        { provide: BudgetService, useValue: mockBudget },
        {
          provide: CurrencyService,
          useValue: {
            ensureRatesLoaded: async () => undefined,
            getExchangeRate: () => 1,
            convert: (amount: number) => amount,
            amountInBase: (t: Transaction) => t.amountInBaseCurrency ?? t.amount
          }
        },
        { provide: PwaService, useValue: { isOnline: () => true } },
        { provide: TranslationService, useValue: { t: (key: string) => key } }
      ]
    });

    mockFirestore = TestBed.inject(FirestoreService) as unknown as MockFirestoreService;
    mockAuth = TestBed.inject(AuthService) as unknown as MockAuthService;
    mockStorage = TestBed.inject(StorageService) as unknown as MockStorageService;
    service = TestBed.inject(TransactionService);
    ledger = TestBed.inject(LedgerShareService);
    load = spyOn(service as unknown as SharingLoader, 'ledgerShare').and.callThrough();
    mockAuth.setAuthenticated(true);
    seedIndex();
    mockFirestore.setMockCollection(`users/${UID}/categories`, []);
  });

  afterEach(() => {
    mockFirestore.clearMocks();
    mockAuth.clearMocks();
    mockStorage.clearMocks();
    localStorage.removeItem(ledgerJournalKey(UID));
  });

  describe('every write path', () => {
    let follow: jasmine.Spy;
    let followMany: jasmine.Spy;
    let intend: jasmine.Spy;
    /** Every change handed on to be followed, by follow or followMany, in order. */
    let followed: unknown[][];
    /** Each row as stored when intend was handed its change, read at that moment. */
    let storedAtIntent: Promise<unknown>[];
    /** Each row as stored when its change was handed on to be followed, read at that moment. */
    let storedAtFollow: Promise<unknown>[];

    beforeEach(() => {
      followed = [];
      storedAtIntent = [];
      storedAtFollow = [];
      const handedOn = (change: readonly unknown[]) => {
        followed.push([...change]);
        storedAtFollow.push(mockFirestore.getDocument(`${TX}/${change[0]}`));
      };
      follow = spyOn(ledger, 'follow').and.callFake((...change: unknown[]) => handedOn(change));
      followMany = spyOn(ledger, 'followMany').and.callFake((changes: readonly (readonly unknown[])[]) => {
        changes.forEach(handedOn);
      });
      intend = spyOn(ledger, 'intend').and.callFake((txId: string) => {
        storedAtIntent.push(mockFirestore.getDocument(`${TX}/${txId}`));
      });
      spyOn(ledger, 'purgeOwn').and.resolveTo(0);
    });

    /** A change as follow and intend are handed it: [txId, before, after]. */
    type Change = [unknown, unknown, unknown];

    /** What of a row a copy reveals, and the households it names. */
    function revealed(row: unknown): Record<string, unknown> | null {
      if (!row) return null;
      const { type, amount, currency, date, description, categoryId, sharedWith } = row as Transaction;
      return { type, amount, currency, date, description, categoryId, sharedWith };
    }
    const asCopySeesIt = ([txId, before, after]: unknown[]) => [txId, revealed(before), revealed(after)];
    const newRow = (after: Partial<Transaction>): Change =>
      [jasmine.any(String), null, jasmine.objectContaining(after)];

    interface WritePath {
      path: string;
      seed?: () => void;
      run: () => Promise<unknown>;
      /** The changes follow is handed, in order; none for a path that leaves every copy as it is. */
      follows: Change[];
      /** A path a transaction commits: each change is journaled before the commit. */
      journaledFirst?: boolean;
    }

    /**
     * Every write that reaches a transaction row, with what it hands the row's
     * household copies; a write path added to the service, or to another
     * service that writes the rows, belongs here.
     */
    const WRITE_PATHS: WritePath[] = [
      {
        path: 'addTransaction, a plain row',
        run: () => service.addTransaction(dto({ sharedWith: [H1] })),
        follows: [newRow({ sharedWith: [H1], amount: 100, description: 'Shared' })]
      },
      {
        path: 'addTransaction with receipts',
        run: () => service.addTransaction(dto({ sharedWith: [H1], receiptFiles: [receipt()] })),
        follows: [newRow({ sharedWith: [H1], receiptCount: 1 })]
      },
      {
        path: 'addTransaction at a caller-chosen id',
        run: () => service.addTransaction(dto({ sharedWith: [H1] }), { id: 'chosen-1' }),
        follows: [['chosen-1', null, jasmine.objectContaining({ sharedWith: [H1] })]]
      },
      {
        path: 'addTransaction linked to a goal (createWithGoalLink)',
        seed: () => seedGoal(),
        run: () => service.addTransaction(dto({ sharedWith: [H1], goalId: 'g1' })),
        follows: [newRow({ sharedWith: [H1], goalId: 'g1', goalAmount: 100 })],
        journaledFirst: true
      },
      {
        path: 'addSplitTransaction',
        run: () => service.addSplitTransaction(dto({ sharedWith: [H1] }), [{ categoryId: 'shopping_clothing', amount: 30 }]),
        follows: [
          newRow({ sharedWith: [H1], amount: 70, categoryId: 'food_groceries' }),
          newRow({ sharedWith: [H1], amount: 30, categoryId: 'shopping_clothing' })
        ],
        journaledFirst: true
      },
      {
        path: 'splitTransaction',
        seed: () => seedRow(),
        run: () => service.splitTransaction('txn-1', [{ categoryId: 'shopping_clothing', amount: 30 }]),
        follows: [
          ['txn-1', jasmine.objectContaining({ amount: 100 }), jasmine.objectContaining({ amount: 70, sharedWith: [H1] })],
          newRow({ sharedWith: [H1], amount: 30, categoryId: 'shopping_clothing' })
        ],
        journaledFirst: true
      },
      {
        path: 'updateTransaction, a plain edit',
        seed: () => seedRow(),
        run: () => service.updateTransaction('txn-1', { description: 'After' }),
        follows: [['txn-1',
          jasmine.objectContaining({ description: 'Before' }),
          jasmine.objectContaining({ description: 'After', sharedWith: [H1] })]]
      },
      {
        path: 'updateTransaction of a goal-linked row (updateWithGoalSync)',
        seed: () => {
          seedRow({ goalId: 'g1', goalAmount: 100 });
          seedGoal();
        },
        run: () => service.updateTransaction('txn-1', { description: 'After', goalId: 'g1' }),
        follows: [['txn-1',
          jasmine.objectContaining({ description: 'Before' }),
          jasmine.objectContaining({ description: 'After', sharedWith: [H1] })]],
        journaledFirst: true
      },
      {
        path: 'updateTransaction appending a receipt (appendReceiptsTransactionally)',
        seed: () => seedRow(),
        run: () => service.updateTransaction('txn-1', { description: 'After', receiptFiles: [receipt()] }),
        follows: [['txn-1',
          jasmine.objectContaining({ description: 'Before' }),
          jasmine.objectContaining({ description: 'After', sharedWith: [H1] })]],
        journaledFirst: true
      },
      {
        path: 'updateTransaction of a private row',
        seed: () => seedRow({ sharedWith: undefined }),
        run: () => service.updateTransaction('txn-1', { description: 'After' }),
        follows: []
      },
      {
        path: 'deleteTransaction, which takes the copies out in its own commit',
        seed: () => seedRow(),
        run: () => service.deleteTransaction('txn-1'),
        follows: []
      },
      {
        path: 'deleteTransaction of a goal-linked row, likewise',
        seed: () => {
          seedRow({ goalId: 'g1', goalAmount: 100 });
          seedGoal();
        },
        run: () => service.deleteTransaction('txn-1'),
        follows: []
      },
      {
        path: 'deleteAllTransactions, which purges the copies instead',
        seed: () => mockFirestore.setMockCollection(TX, [seedRow()]),
        run: () => service.deleteAllTransactions(),
        follows: []
      },
      {
        path: 'removeReceiptAt: receipts never reach a copy',
        seed: () => seedRow({ receiptUrl: 'u0', receiptUrls: ['u0', 'u1'], receiptCount: 2 }),
        run: () => service.removeReceiptAt('txn-1', 1),
        follows: []
      },
      {
        path: 'removeAllReceipts, likewise',
        seed: () => seedRow({ receiptUrl: 'u0', receiptUrls: ['u0'], receiptCount: 1 }),
        run: () => service.removeAllReceipts('txn-1'),
        follows: []
      },
      {
        path: 'resnapshotBaseCurrency: the base snapshot is not revealed',
        seed: () => mockFirestore.setMockCollection(TX, [seedRow({ baseCurrency: 'EUR' })]),
        run: () => service.resnapshotBaseCurrency('USD'),
        follows: []
      },
      {
        path: 'GoalService.deleteGoal\'s sweep: the personal goal link is not revealed',
        seed: () => {
          mockFirestore.setMockCollection(TX, [seedRow({ goalId: 'g1', goalAmount: 100 })]);
          seedGoal();
        },
        run: () => TestBed.inject(GoalService).deleteGoal('g1'),
        follows: []
      },
      {
        path: 'RecurringService\'s claim: an occurrence is posted private',
        seed: () => mockFirestore.setMockDocument(`users/${UID}/recurring/rec1`, createRecurring({
          id: 'rec1',
          type: 'income',
          startDate: Timestamp.fromDate(new Date(Date.now() - 60_000)),
          nextOccurrence: Timestamp.fromDate(new Date(Date.now() - 60_000))
        })),
        run: async () => {
          const rule = await mockFirestore.getDocument<RecurringTransaction>(`users/${UID}/recurring/rec1`);
          const posted = await TestBed.inject(RecurringService).processRecurringTransactions([rule!]);
          expect(posted.length).toBe(1);
          expect(posted[0].sharedWith).toBeUndefined();
        },
        follows: []
      }
    ];

    for (const writePath of WRITE_PATHS) {
      it(`${writePath.path}: ${writePath.follows.length > 0 ? 'hands each changed row on to be followed' : 'follows nothing'}`, async () => {
        writePath.seed?.();

        await writePath.run();

        expect(followed).withContext('followed').toEqual(writePath.follows);
        expect(intend.calls.allArgs().map(asCopySeesIt)).withContext('intend')
          .toEqual(writePath.journaledFirst ? followed.map(asCopySeesIt) : []);
        if (writePath.journaledFirst) {
          const before = intend.calls.allArgs().map(args => args[1] ?? null);
          expect(await Promise.all(storedAtIntent)).withContext('stored at intend').toEqual(before);
          expect((await Promise.all(storedAtFollow)).map(revealed)).withContext('stored at follow')
            .toEqual(followed.map(([, , after]) => revealed(after)));
        }
      });
    }

    it('hands a split\'s rows on together, so their copies share commits, and a plain write\'s row alone', async () => {
      await service.addSplitTransaction(
        dto({ sharedWith: [H1] }),
        [{ categoryId: 'shopping_clothing', amount: 30 }, { categoryId: 'home_supplies', amount: 20 }]
      );
      expect(followMany.calls.allArgs().map(([changes]) => (changes as unknown[]).length)).toEqual([3]);
      expect(follow).not.toHaveBeenCalled();

      followMany.calls.reset();
      await service.addTransaction(dto({ sharedWith: [H1] }));
      expect(follow).toHaveBeenCalledTimes(1);
      expect(followMany).not.toHaveBeenCalled();
    });

    it('refuses a merge write carrying shares before anything is uploaded or written', async () => {
      await expectAsync(
        service.addTransaction(dto({ sharedWith: [H1] }), { id: 'restored-1', merge: true })
      ).toBeRejectedWithError(/merge/i);

      expect(mockFirestore.setDocumentSpy.calls.length).toBe(0);
      expect(load).not.toHaveBeenCalled();
    });

    it('refuses an edit carrying shares, which change only through share and unshare', async () => {
      seedRow();

      await expectAsync(service.updateTransaction('txn-1', { description: 'After', sharedWith: [] }))
        .toBeRejectedWithError(/share/i);

      expect(mockFirestore.updateDocumentSpy.calls.length).toBe(0);
      expect(mockFirestore.runTransactionSpy.calls.length).toBe(0);
      expect(load).not.toHaveBeenCalled();
    });

    it('writes a plain shared row at a pre-generated id, the one its copy follows', async () => {
      const id = await service.addTransaction(dto({ sharedWith: [H1, H1] }));

      expect(mockFirestore.addDocumentSpy.calls.length).toBe(0);
      expect(mockFirestore.setDocumentSpy.calls.map(call => call.args[0])).toEqual([`${TX}/${id}`]);
      const stored = mockFirestore.setDocumentSpy.calls[0].args[1] as Transaction;
      expect(stored.sharedWith).toEqual([H1]);
      expect(follow.calls.allArgs()).toEqual([[id, null, stored]]);
    });

    it('gives every part of a split purchase the purchase\'s shares', async () => {
      const ids = await service.addSplitTransaction(
        dto({ sharedWith: [H1] }),
        [{ categoryId: 'shopping_clothing', amount: 30 }, { categoryId: 'home_supplies', amount: 20 }]
      );

      const written = mockFirestore.txSetSpy.calls.map(call => call.args as [string, Transaction]);
      expect(written.map(([path]) => path)).toEqual(ids.map(id => `${TX}/${id}`));
      for (const [, row] of written) expect(row.sharedWith).toEqual([H1]);
    });

    it('gives each part a stored row is split into the row\'s shares, and a private row\'s parts none', async () => {
      seedRow({ sharedWith: [H1, shareKey('h2')] });
      const [sharedPart] = await service.splitTransaction('txn-1', [{ categoryId: 'shopping_clothing', amount: 30 }]);
      const sharedSet = mockFirestore.txSetSpy.calls.find(call => call.args[0] === `${TX}/${sharedPart}`);
      expect((sharedSet?.args[1] as Transaction).sharedWith).toEqual([H1, shareKey('h2')]);

      seedRow({ sharedWith: undefined });
      const [privatePart] = await service.splitTransaction('txn-1', [{ categoryId: 'shopping_clothing', amount: 30 }]);
      const privateSet = mockFirestore.txSetSpy.calls.find(call => call.args[0] === `${TX}/${privatePart}`);
      expect('sharedWith' in (privateSet?.args[1] as object)).toBeFalse();
    });

    it('never loads the sharing code for a private row\'s add, edit or split', async () => {
      await service.addTransaction(dto());
      seedRow({ sharedWith: undefined });
      await service.updateTransaction('txn-1', { description: 'After' });
      await service.splitTransaction('txn-1', [{ categoryId: 'shopping_clothing', amount: 30 }]);

      expect(load).not.toHaveBeenCalled();
      expect(followed).toEqual([]);
      expect(intend).not.toHaveBeenCalled();
    });

    it('writes a shared row as a plain write when the sharing code does not load', async () => {
      load.and.rejectWith(new Error('the chunk did not load'));
      const warn = spyOn(console, 'warn');
      seedRow();

      const id = await service.addTransaction(dto({ sharedWith: [H1] }));
      await service.updateTransaction('txn-1', { description: 'After' });

      expect(mockFirestore.setDocumentSpy.calls.map(call => call.args[0])).toEqual([`${TX}/${id}`]);
      expect(mockFirestore.updateDocumentSpy.calls.map(call => call.args[0])).toEqual([`${TX}/txn-1`]);
      expect(followed).toEqual([]);
      expect(warn).toHaveBeenCalledWith(jasmine.stringMatching(/^\[Transactions\]/), jasmine.anything());
    });

    it('loads the sharing code once, and a later shared write reaches it without loading it again', async () => {
      seedRow();

      await service.addTransaction(dto({ sharedWith: [H1] }));
      await service.updateTransaction('txn-1', { description: 'After' });
      await service.addSplitTransaction(dto({ sharedWith: [H1] }), [{ categoryId: 'shopping_clothing', amount: 30 }]);

      expect(load).toHaveBeenCalledTimes(1);
      expect(followed.length).toBe(4);
    });
  });

  describe('deletes', () => {
    it('takes the copy out of every membership in the index, live or ended, in the row delete\'s own commit', async () => {
      seedRow({ sharedWith: undefined });

      await service.deleteTransaction('txn-1');

      expect(mockFirestore.commitBatchSpy.calls.map(call => call.args[0])).toEqual([[
        { op: 'delete', path: copyPath('h1', 'txn-1') },
        { op: 'delete', path: copyPath('h2', 'txn-1') },
        { op: 'delete', path: `${TX}/txn-1` }
      ]]);
      expect(mockFirestore.deleteDocumentSpy.calls.length).toBe(0);
      expect(load).not.toHaveBeenCalled();
    });

    it('works from the cache: no transaction and no server-only read', async () => {
      seedRow();

      await service.deleteTransaction('txn-1');

      expect(mockFirestore.getCollectionSpy.calls.map(call => call.args[0])).toEqual([INDEX]);
      expect(mockFirestore.runTransactionSpy.calls.length).toBe(0);
      expect(mockFirestore.getCollectionFromServerSpy.calls.length).toBe(0);
      expect(mockFirestore.getDocumentFromServerSpy.calls.length).toBe(0);
    });

    it('stays one plain delete for an account with no memberships', async () => {
      mockFirestore.setMockCollection(INDEX, []);
      seedRow({ sharedWith: undefined });

      await service.deleteTransaction('txn-1');

      expect(mockFirestore.deleteDocumentSpy.calls.map(call => call.args[0])).toEqual([`${TX}/txn-1`]);
      expect(mockFirestore.commitBatchSpy.calls.length).toBe(0);
      expect(load).not.toHaveBeenCalled();
    });

    it('stages the copy deletes of a goal-linked row inside its transaction', async () => {
      seedRow({ goalId: 'g1', goalAmount: 100 });
      seedGoal();

      await service.deleteTransaction('txn-1');

      expect(mockFirestore.runTransactionSpy.calls.length).toBe(1);
      expect(mockFirestore.txDeleteSpy.calls.map(call => call.args[0]))
        .toEqual([copyPath('h1', 'txn-1'), copyPath('h2', 'txn-1'), `${TX}/txn-1`]);
      expect(mockFirestore.commitBatchSpy.calls.length).toBe(0);
      expect(mockFirestore.deleteDocumentSpy.calls.length).toBe(0);
    });

    const landings: { row: string; commit: string; seed: () => void }[] = [
      {
        row: 'a private row',
        commit: 'deleteDocument',
        seed: () => {
          mockFirestore.setMockCollection(INDEX, []);
          seedRow({ type: 'expense', sharedWith: undefined, receiptUrls: ['https://receipts/0'] });
        }
      },
      {
        row: 'a goal-linked row',
        commit: 'runTransaction',
        seed: () => {
          mockFirestore.setMockCollection(INDEX, []);
          seedRow({ type: 'expense', sharedWith: undefined, goalId: 'g1', goalAmount: 60, receiptUrls: ['https://receipts/0'] });
          seedGoal();
        }
      },
      {
        row: 'a row with household copies',
        commit: 'commitBatch',
        seed: () => seedRow({ type: 'expense', receiptUrls: ['https://receipts/0'] })
      }
    ];
    for (const { row, commit, seed } of landings) {
      it(`says the delete of ${row} landed when only its budget step fails, with the failure as the cause`, async () => {
        seed();
        const failure = new Error('budget recompute failed');
        let mutationAtBudgetStep: unknown = 'the budget step was never reached';
        mockBudget.recalculateBudgetsForCategory.and.callFake(() => {
          mutationAtBudgetStep = service.lastMutation();
          return Promise.reject(failure);
        });

        const rejection: unknown = await service.deleteTransaction('txn-1').then(() => null, error => error);

        expect(rejection).toBeInstanceOf(DeleteLandedError);
        expect((rejection as DeleteLandedError).cause).toBe(failure);
        expect(mockBudget.recalculateBudgetsForCategory).toHaveBeenCalledOnceWith('food_groceries');
        expect(mutationAtBudgetStep).withContext('no mutation told before the budget step has settled').toBeNull();
        expect(service.lastMutation()).toEqual(jasmine.objectContaining({ kind: 'delete', id: 'txn-1' }));
        expect(await mockFirestore.getDocument(`${TX}/txn-1`)).withContext('the row, gone').toBeNull();
        expect({
          deleteDocument: mockFirestore.deleteDocumentSpy.calls.length,
          runTransaction: mockFirestore.runTransactionSpy.calls.length,
          commitBatch: mockFirestore.commitBatchSpy.calls.length
        }).withContext('the one commit that took it').toEqual({ deleteDocument: 0, runTransaction: 0, commitBatch: 0, [commit]: 1 });
        expect(mockStorage.deleteReceiptSlotsSpy.calls.map(call => call.args)).withContext('its receipts, swept').toEqual([[UID, 'txn-1', [0]]]);
        expect(service.isLoading()).toBeFalse();
      });

      it(`rejects with the plain error and tells no delete when the commit of ${row} is refused`, async () => {
        seed();
        const refused = Object.assign(new Error('Missing or insufficient permissions.'), { code: 'permission-denied' });
        spyOn(mockFirestore, commit as 'deleteDocument').and.rejectWith(refused);

        await expectAsync(service.deleteTransaction('txn-1')).toBeRejectedWith(refused);

        expect(service.lastMutation()).toBeNull();
        expect(mockBudget.recalculateBudgetsForCategory).not.toHaveBeenCalled();
        expect(mockStorage.deleteReceiptSlotsSpy.calls.length).withContext('its receipts, kept').toBe(0);
        expect(await mockFirestore.getDocument(`${TX}/txn-1`)).withContext('the row, still stored').not.toBeNull();
      });
    }

    it('never reaches the budget step for an income row, so nothing after its commit can fail', async () => {
      mockBudget.recalculateBudgetsForCategory.and.rejectWith(new Error('budget recompute failed'));
      seedRow({ type: 'income', categoryId: 'employment_salary' });

      await expectAsync(service.deleteTransaction('txn-1')).toBeResolved();

      expect(mockBudget.recalculateBudgetsForCategory).not.toHaveBeenCalled();
      expect(service.lastMutation()).toEqual(jasmine.objectContaining({ kind: 'delete', id: 'txn-1' }));
    });

    it('purges the account\'s copies from every membership once the rows are gone', async () => {
      mockFirestore.setMockCollection(TX, [createTransaction({ id: 'a' }), createTransaction({ id: 'b' })]);
      const deletesAtPurge: number[] = [];
      const purgeOwn = spyOn(ledger, 'purgeOwn').and.callFake(async () => {
        deletesAtPurge.push(mockFirestore.deleteDocumentSpy.calls.length);
        return 1;
      });

      expect(await service.deleteAllTransactions()).toBe(2);

      expect(purgeOwn.calls.allArgs()).toEqual([['h1'], ['h2']]);
      expect(deletesAtPurge).toEqual([2, 2]);
    });

    it('answers how many rows the wipe deleted and how many copies it took out of the households', async () => {
      mockFirestore.setMockCollection(TX, [createTransaction({ id: 'a' }), createTransaction({ id: 'b' })]);
      spyOn(ledger, 'purgeOwn').and.callFake(async (hid: string) => (hid === 'h1' ? 3 : 1));

      expect(await service.wipeTransactions()).toEqual({ deleted: 2, copiesPurged: 4 });
    });

    it('counts the copies a wipe with no rows left takes out', async () => {
      mockFirestore.setMockCollection(TX, []);
      spyOn(ledger, 'purgeOwn').and.resolveTo(20);

      expect(await service.wipeTransactions()).toEqual({ deleted: 0, copiesPurged: 40 });
    });

    it('rejects a wipe whose purge failed with the count it deleted, after trying every membership', async () => {
      mockFirestore.setMockCollection(TX, [createTransaction({ id: 'a' }), createTransaction({ id: 'b' })]);
      const unavailable = new Error('unavailable');
      const purgeOwn = spyOn(ledger, 'purgeOwn').and.callFake(async (hid: string) => {
        if (hid === 'h1') throw unavailable;
        return 0;
      });

      const error = await service.deleteAllTransactions().then(
        () => fail('the wipe resolved'),
        (reason: unknown) => reason
      );

      expect(error).toBeInstanceOf(CopiesNotPurgedError);
      expect((error as CopiesNotPurgedError).deleted).toBe(2);
      expect((error as CopiesNotPurgedError).cause).toBe(unavailable);
      expect(purgeOwn.calls.allArgs()).toEqual([['h1'], ['h2']]);
      expect(mockFirestore.deleteDocumentSpy.calls.length).toBe(2);
      expect(service.transactions()).toEqual([]);
    });

    it('rejects typed when the index naming the memberships cannot be read', async () => {
      mockFirestore.setMockCollection(TX, [createTransaction({ id: 'a' })]);
      const unavailable = new Error('unavailable');
      const serve = mockFirestore.getCollection.bind(mockFirestore);
      spyOn(mockFirestore, 'getCollection').and.callFake(
        <T>(path: string, options?: unknown): Promise<T[]> =>
          path === INDEX ? Promise.reject(unavailable) : serve<T>(path, options)
      );

      const error = await service.deleteAllTransactions().then(
        () => fail('the wipe resolved'),
        (reason: unknown) => reason
      );

      expect(mockFirestore.deleteDocumentSpy.calls.length).toBe(1);
      expect(error).toBeInstanceOf(CopiesNotPurgedError);
      expect((error as CopiesNotPurgedError).deleted).toBe(1);
      expect((error as CopiesNotPurgedError).cause).toBe(unavailable);
    });

    describe('whether the index names any household', () => {
      it('answers true for an index that names a live and an ended membership', async () => {
        expect(await service.hasIndexedHouseholds()).toBeTrue();
      });

      it('answers true for an index whose only membership has ended, which a wipe still purges', async () => {
        mockFirestore.setMockCollection(INDEX, [
          { id: 'h2', since: G1, role: 'member', name: 'Flat', joinedAt: G1, endedAt: G1 }
        ]);
        mockFirestore.setMockCollection(TX, []);
        const purgeOwn = spyOn(ledger, 'purgeOwn').and.resolveTo(0);

        expect(await service.hasIndexedHouseholds()).toBeTrue();

        await service.wipeTransactions();
        expect(purgeOwn.calls.allArgs()).withContext('the households the wipe itself walks').toEqual([['h2']]);
      });

      it('answers false for an empty index, and loads no sharing code to say so', async () => {
        mockFirestore.setMockCollection(INDEX, []);

        expect(await service.hasIndexedHouseholds()).toBeFalse();
        expect(load).not.toHaveBeenCalled();
      });

      it('rejects when the index cannot be read, so a caller can tell unknown from none', async () => {
        const unavailable = new Error('unavailable');
        const serve = mockFirestore.getCollection.bind(mockFirestore);
        spyOn(mockFirestore, 'getCollection').and.callFake(
          <T>(path: string, options?: unknown): Promise<T[]> =>
            path === INDEX ? Promise.reject(unavailable) : serve<T>(path, options)
        );

        await expectAsync(service.hasIndexedHouseholds()).toBeRejectedWith(unavailable);
      });
    });

    it('never loads the sharing code for a wipe of an account with no memberships', async () => {
      mockFirestore.setMockCollection(INDEX, []);
      mockFirestore.setMockCollection(TX, [createTransaction({ id: 'a' })]);

      expect(await service.wipeTransactions()).toEqual({ deleted: 1, copiesPurged: 0 });

      expect(load).not.toHaveBeenCalled();
    });
  });

  describe('issue, then follow, then await', () => {
    /** At each follow: how many calls the log held, and whether the step that issued the row write had ended. */
    let atFollow: { logged: number; stepEnded: boolean }[];
    /** How many calls the log held as each follow returned. */
    let afterFollow: number[];
    /** Whether the step that issued the row write has ended: a microtask queued at its issue has run. */
    let stepEnded: boolean;

    beforeEach(() => {
      mockFirestore.setMockCollection(INDEX, [{ id: 'h1', since: G1, role: 'member', name: 'Home', joinedAt: G1 }]);
      atFollow = [];
      afterFollow = [];
      stepEnded = false;
      const follow = ledger.follow.bind(ledger);
      spyOn(ledger, 'follow').and.callFake((...change: Parameters<LedgerShareService['follow']>) => {
        atFollow.push({ logged: mockFirestore.callLog.length, stepEnded });
        follow(...change);
        afterFollow.push(mockFirestore.callLog.length);
      });
    });

    /** The personal write as issued, never answered. */
    function holdWrite(method: 'setDocument' | 'updateDocument'): void {
      const issue = mockFirestore[method].bind(mockFirestore) as (...args: unknown[]) => Promise<void>;
      spyOn(mockFirestore, method).and.callFake(((...args: unknown[]) => {
        void issue(...args);
        void Promise.resolve().then(() => {
          stepEnded = true;
        });
        return new Promise<void>(() => undefined);
      }) as never);
    }

    async function untilCopyIssued(): Promise<void> {
      const deadline = Date.now() + 2000;
      while (!mockFirestore.callLog.some(isCopyCommit) && Date.now() < deadline) {
        await new Promise(resolve => setTimeout(resolve, 5));
      }
    }

    const PLAIN_PATHS: { path: string; method: 'setDocument' | 'updateDocument'; seed?: () => void; run: () => Promise<unknown> }[] = [
      { path: 'addTransaction, a plain row', method: 'setDocument', run: () => service.addTransaction(dto({ sharedWith: [H1] })) },
      {
        path: 'addTransaction with receipts',
        method: 'setDocument',
        run: () => service.addTransaction(dto({ sharedWith: [H1], receiptFiles: [receipt()] }))
      },
      {
        path: 'addTransaction at a caller-chosen id',
        method: 'setDocument',
        run: () => service.addTransaction(dto({ sharedWith: [H1] }), { id: 'chosen-1' })
      },
      {
        path: 'updateTransaction, a plain edit',
        method: 'updateDocument',
        seed: () => seedRow(),
        run: () => service.updateTransaction('txn-1', { amount: 40 })
      }
    ];

    for (const loaded of [true, false]) {
      for (const plainPath of PLAIN_PATHS) {
        const account = loaded ? 'the account loaded' : 'the account not yet loaded';
        it(`${plainPath.path}, ${account}: follow comes in the row write's own step, before its answer`, async () => {
          if (loaded) await ledger.prepare();
          plainPath.seed?.();
          holdWrite(plainPath.method);
          mockFirestore.callLog.length = 0;
          let answered = false;

          void plainPath.run().then(() => {
            answered = true;
          });
          await untilCopyIssued();

          const log = mockFirestore.callLog;
          const rowWrite = log.findIndex(call => call.method === plainPath.method && !!call.path?.startsWith(`${TX}/`));
          const copyWrite = log.findIndex(isCopyCommit);
          expect(atFollow.length).withContext('follow, once').toBe(1);
          const [{ logged, stepEnded: endedAtFollow }] = atFollow;
          expect(rowWrite).withContext('the row write').toBeGreaterThanOrEqual(0);
          expect(rowWrite).withContext('the row write, issued before follow').toBeLessThan(logged);
          expect(endedAtFollow).withContext('follow, in the step that issued the row write').toBeFalse();
          expect(copyWrite).withContext('the copy write, issued by follow or after it').toBeGreaterThanOrEqual(logged);
          if (loaded) expect(copyWrite).withContext('the copy write, issued before follow returned').toBeLessThan(afterFollow[0]);
          const txId = log[rowWrite].path?.split('/').pop() ?? '';
          expect(log[copyWrite].ops?.map(op => op.path)).toEqual([copyPath('h1', txId)]);
          expect(answered).withContext('the path waits for its own write').toBeFalse();
          const methods = log.map(call => call.method);
          for (const online of ['runTransaction', 'getDocumentFromServer', 'getCollectionFromServer', 'aggregateFromServer']) {
            expect(methods).withContext(online).not.toContain(online);
          }
        });
      }
    }

    describe("updateTransaction's issued point", () => {
      const rowWritten = () => mockFirestore.callLog.some(call => call.method === 'updateDocument' && call.path === `${TX}/txn-1`);

      async function until(done: () => boolean): Promise<void> {
        const deadline = Date.now() + 2000;
        while (!done() && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 5));
      }

      it('is reached once the row write and its follow are issued, before the answer', async () => {
        seedRow();
        holdWrite('updateDocument');
        const issued: { followed: number; rowWritten: boolean }[] = [];
        let answered = false;

        void service.updateTransaction('txn-1', { amount: 40 }, {
          onIssued: () => issued.push({ followed: atFollow.length, rowWritten: rowWritten() })
        }).then(() => {
          answered = true;
        });
        await until(() => issued.length > 0);

        expect(issued).toEqual([{ followed: 1, rowWritten: true }]);
        expect(answered).withContext('the answer is still to come').toBeFalse();
      });

      it("is reached for a private row's write too, before the answer", async () => {
        seedRow({ sharedWith: undefined });
        holdWrite('updateDocument');
        const onIssued = jasmine.createSpy('onIssued').and.callFake(() => expect(rowWritten()).toBeTrue());

        void service.updateTransaction('txn-1', { amount: 40 }, { onIssued });
        await until(() => onIssued.calls.count() > 0);

        expect(onIssued).toHaveBeenCalledTimes(1);
        expect(atFollow.length).withContext('a private row is not followed').toBe(0);
      });

      it('is never reached by an edit refused before its write is issued', async () => {
        seedRow();
        const onIssued = jasmine.createSpy('onIssued');

        await expectAsync(service.updateTransaction('txn-1', { description: 'After', sharedWith: [] }, { onIssued }))
          .toBeRejected();

        expect(onIssued).not.toHaveBeenCalled();
      });

      it("is reached by a goal-linked edit only once its commit is answered, which offline it never is", async () => {
        seedRow({ goalId: 'g1', goalAmount: 10 });
        seedGoal('g1');
        const order: string[] = [];
        const commit = mockFirestore.runTransaction.bind(mockFirestore);
        spyOn(mockFirestore, 'runTransaction').and.callFake((async (...args: Parameters<typeof commit>) => {
          const result = await commit(...args);
          order.push('committed');
          return result;
        }) as typeof commit);

        await service.updateTransaction('txn-1', { description: 'After' }, { onIssued: () => order.push('issued') });

        expect(order).toEqual(['committed', 'issued']);
      });
    });

    it("addTransaction reaches its issued point once a shared row's write and its follow are issued, before the answer", async () => {
      holdWrite('setDocument');
      const issued: { followed: number; rowWritten: boolean }[] = [];
      let answered = false;

      void service.addTransaction(dto({ sharedWith: [H1] }), {
        onIssued: () => issued.push({
          followed: atFollow.length,
          rowWritten: mockFirestore.callLog.some(call => call.method === 'setDocument' && !!call.path?.startsWith(`${TX}/`))
        })
      }).then(() => {
        answered = true;
      });
      const deadline = Date.now() + 2000;
      while (!issued.length && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 5));

      expect(issued).toEqual([{ followed: 1, rowWritten: true }]);
      expect(answered).withContext('the answer is still to come').toBeFalse();
    });

    it('loads the sharing code before it issues a shared row\'s write, never between the write and its follow', async () => {
      let release!: () => void;
      const loading = new Promise<void>(resolve => {
        release = resolve;
      });
      load.and.callFake(async () => {
        await loading;
        return ledger;
      });

      const added = service.addTransaction(dto({ sharedWith: [H1] }));
      for (let i = 0; i < 10; i++) await new Promise(resolve => setTimeout(resolve, 0));
      expect(load).withContext('the load under way').toHaveBeenCalledTimes(1);
      expect(mockFirestore.setDocumentSpy.calls.length).withContext('no row write while it loads').toBe(0);

      release();
      await added;
      expect(mockFirestore.setDocumentSpy.calls.length).toBe(1);
      expect(atFollow.length).toBe(1);
    });
  });

  it(`writes a split purchase's copies at most ${LEDGER_COMMIT_CHUNK} to a commit`, async () => {
    mockFirestore.setMockCollection(INDEX, [{ id: 'h1', since: G1, role: 'member', name: 'Home', joinedAt: G1 }]);
    await ledger.prepare();
    mockFirestore.callLog.length = 0;

    const ids = await service.addSplitTransaction(
      dto({ amount: 100, sharedWith: [H1] }),
      Array.from({ length: LEDGER_COMMIT_CHUNK + 1 }, () => ({ categoryId: 'shopping_clothingAndFashion', amount: 10 }))
    );

    const copyCommits = mockFirestore.callLog.filter(isCopyCommit).map(call => call.ops?.map(op => op.path));
    expect(ids.length).toBe(LEDGER_COMMIT_CHUNK + 2);
    expect(copyCommits).toEqual([
      ids.slice(0, LEDGER_COMMIT_CHUNK).map(id => copyPath('h1', id)),
      ids.slice(LEDGER_COMMIT_CHUNK).map(id => copyPath('h1', id))
    ]);
  });
});
