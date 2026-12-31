import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { Timestamp } from '@angular/fire/firestore';
import { of, firstValueFrom } from 'rxjs';
import { BudgetService, isSpentCurrent } from './budget.service';
import { FirestoreService } from './firestore.service';
import { AuthService } from './auth.service';
import { SaveLandedError, TransactionService } from './transaction.service';
import { CurrencyService } from './currency.service';
import { Budget, BudgetPeriod, Transaction } from '../../models';
import { dayKey } from '../utils/transaction-date.utils';
import { answeredByServer } from './testing/failing-listener';
import { expectHeldUntilTheServerAnswers } from './testing/held-read';

describe('BudgetService', () => {
  let service: BudgetService;
  let mockFirestoreService: jasmine.SpyObj<FirestoreService>;
  let mockAuthService: jasmine.SpyObj<AuthService>;
  let mockTransactionService: jasmine.SpyObj<TransactionService>;

  const freshStamp = dayKey(new Date(new Date().getFullYear(), new Date().getMonth(), 1));

  const mockBudgets: Budget[] = [
    {
      id: 'budget1',
      userId: 'user123',
      categoryId: 'cat1',
      name: 'Food Budget',
      amount: 500,
      currency: 'USD',
      period: 'monthly',
      startDate: Timestamp.fromDate(new Date(2024, 0, 1)),
      spent: 250,
      spentPeriod: freshStamp,
      isActive: true,
      alertThreshold: 80,
      createdAt: Timestamp.fromDate(new Date()),
      updatedAt: Timestamp.fromDate(new Date())
    },
    {
      id: 'budget2',
      userId: 'user123',
      categoryId: 'cat2',
      name: 'Transport Budget',
      amount: 200,
      currency: 'USD',
      period: 'monthly',
      startDate: Timestamp.fromDate(new Date(2024, 0, 1)),
      spent: 180,
      spentPeriod: freshStamp,
      isActive: true,
      alertThreshold: 80,
      createdAt: Timestamp.fromDate(new Date()),
      updatedAt: Timestamp.fromDate(new Date())
    },
    {
      id: 'budget3',
      userId: 'user123',
      categoryId: 'cat3',
      name: 'Inactive Budget',
      amount: 100,
      currency: 'USD',
      period: 'monthly',
      startDate: Timestamp.fromDate(new Date(2024, 0, 1)),
      spent: 50,
      spentPeriod: freshStamp,
      isActive: false,
      alertThreshold: 80,
      createdAt: Timestamp.fromDate(new Date()),
      updatedAt: Timestamp.fromDate(new Date())
    }
  ];

  beforeEach(() => {
    spyOn(window, 'fetch').and.rejectWith(new Error('network disabled in specs'));

    mockFirestoreService = jasmine.createSpyObj('FirestoreService', [
      'subscribeToCollectionAnswers',
      'subscribeToDocument',
      'addDocument',
      'updateDocument',
      'deleteDocument',
      'getDocument',
      'getCollection',
      'getCollectionFromServer',
      'dateToTimestamp',
      'getTimestamp'
    ]);

    mockAuthService = jasmine.createSpyObj('AuthService', [], {
      userId: jasmine.createSpy().and.returnValue('user123'),
      currentUser: jasmine.createSpy().and.returnValue({
        id: 'user123',
        preferences: { baseCurrency: 'USD' }
      })
    });

    mockTransactionService = jasmine.createSpyObj('TransactionService', [
      'getTransactions',
      'getExpensesInRange',
      'getExpensesInRangeOnce'
    ]);

    mockFirestoreService.subscribeToCollectionAnswers.and.returnValue(answeredByServer(of(mockBudgets)));
    mockFirestoreService.getTimestamp.and.returnValue(Timestamp.now());
    mockFirestoreService.dateToTimestamp.and.callFake((date: Date) => Timestamp.fromDate(date));

    TestBed.configureTestingModule({
      providers: [
        BudgetService,
        { provide: FirestoreService, useValue: mockFirestoreService },
        { provide: AuthService, useValue: mockAuthService },
        { provide: TransactionService, useValue: mockTransactionService }
      ]
    });

    service = TestBed.inject(BudgetService);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });

  describe('sign-out reset', () => {
    it('clears the cached budgets on the signed-out edge', () => {
      TestBed.resetTestingModule();
      const userId = signal<string | null>('user-1');
      TestBed.configureTestingModule({
        providers: [
          BudgetService,
          { provide: FirestoreService, useValue: {} },
          { provide: TransactionService, useValue: {} },
          { provide: CurrencyService, useValue: {} },
          { provide: AuthService, useValue: { userId } },
        ],
      });
      const fresh = TestBed.inject(BudgetService);
      fresh.budgets.set([{ id: 'b1' } as Budget]);
      TestBed.tick();
      expect(fresh.budgets().length).toBe(1);

      userId.set(null);
      TestBed.tick();

      expect(fresh.budgets()).toEqual([]);
    });
  });

  describe('initial state', () => {
    it('should start with empty budgets array', () => {
      expect(service.budgets()).toEqual([]);
    });

    it('should start with isLoading false', () => {
      expect(service.isLoading()).toBeFalse();
    });
  });

  describe('computed signals', () => {
    beforeEach(() => {
      service.budgets.set(mockBudgets);
    });

    it('should compute activeBudgets correctly', () => {
      const active = service.activeBudgets();
      expect(active.length).toBe(2);
      expect(active.every(b => b.isActive)).toBeTrue();
    });

    it('should compute totalBudgetAmount from active budgets', () => {
      expect(service.totalBudgetAmount()).toBe(700);
    });

    it('should compute totalSpent from active budgets', () => {
      expect(service.totalSpent()).toBe(430);
    });
  });

  describe('getBudgets', () => {
    it('should return empty array if user not authenticated', (done) => {
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        providers: [
          BudgetService,
          { provide: FirestoreService, useValue: mockFirestoreService },
          { provide: AuthService, useValue: { userId: () => null } },
          { provide: TransactionService, useValue: mockTransactionService }
        ]
      });

      const newService = TestBed.inject(BudgetService);

      newService.getBudgets().subscribe(result => {
        expect(result).toEqual([]);
        done();
      });
    });

    it('should call firestore with correct path', () => {
      service.getBudgets().subscribe();

      expect(mockFirestoreService.subscribeToCollectionAnswers).toHaveBeenCalledWith(
        'users/user123/budgets',
        { orderBy: [{ field: 'name', direction: 'asc' }] }
      );
    });

    it('should update budgets signal with received data', (done) => {
      service.getBudgets().subscribe(() => {
        expect(service.budgets()).toEqual(mockBudgets);
        done();
      });
    });
  });

  describe('createBudget', () => {
    it('should set isLoading to true during creation', async () => {
      mockFirestoreService.addDocument.and.returnValue(Promise.resolve('new-budget-id'));

      const createPromise = service.createBudget({
        categoryId: 'cat1',
        name: 'New Budget',
        amount: 300,
        currency: 'USD',
        period: 'monthly'
      });

      await createPromise;
      expect(service.isLoading()).toBeFalse();
    });

    it('should call firestore addDocument with correct data', async () => {
      mockFirestoreService.addDocument.and.returnValue(Promise.resolve('new-budget-id'));

      await service.createBudget({
        categoryId: 'cat1',
        name: 'New Budget',
        amount: 300,
        currency: 'USD',
        period: 'monthly'
      });

      expect(mockFirestoreService.addDocument).toHaveBeenCalled();
      const callArgs = mockFirestoreService.addDocument.calls.mostRecent();
      const [path, data] = callArgs.args;
      expect(path).toBe('users/user123/budgets');
      expect(data['categoryId']).toBe('cat1');
      expect(data['name']).toBe('New Budget');
      expect(data['amount']).toBe(300);
      expect(data['spent']).toBe(0);
      expect(data['isActive']).toBeTrue();
    });

    it('should return the new budget id', async () => {
      mockFirestoreService.addDocument.and.returnValue(Promise.resolve('new-budget-id'));

      const id = await service.createBudget({
        categoryId: 'cat1',
        name: 'New Budget',
        amount: 300,
        currency: 'USD',
        period: 'monthly'
      });

      expect(id).toBe('new-budget-id');
    });
  });

  describe('updateBudget', () => {
    it('should call firestore updateDocument with correct path', async () => {
      mockFirestoreService.updateDocument.and.returnValue(Promise.resolve());

      await service.updateBudget('budget1', { amount: 600 });

      expect(mockFirestoreService.updateDocument).toHaveBeenCalled();
      const callArgs = mockFirestoreService.updateDocument.calls.mostRecent();
      const [path] = callArgs.args;
      expect(path).toBe('users/user123/budgets/budget1');
    });

    it('should only include changed fields in update', async () => {
      mockFirestoreService.updateDocument.and.returnValue(Promise.resolve());

      await service.updateBudget('budget1', { amount: 600, name: 'Updated Budget' });

      const callArgs = mockFirestoreService.updateDocument.calls.mostRecent();
      const [, data] = callArgs.args;
      expect(data['amount']).toBe(600);
      expect(data['name']).toBe('Updated Budget');
    });

    it('recalculates spend when the currency changed', async () => {
      mockFirestoreService.updateDocument.and.returnValue(Promise.resolve());
      const recalculate = spyOn(service, 'recalculateBudgetSpent').and.resolveTo();

      await service.updateBudget('budget1', { currency: 'EUR' });

      expect(recalculate).toHaveBeenCalledWith('budget1');
    });

    it('leaves spend alone when nothing that feeds it changed', async () => {
      mockFirestoreService.updateDocument.and.returnValue(Promise.resolve());
      const recalculate = spyOn(service, 'recalculateBudgetSpent').and.resolveTo();

      await service.updateBudget('budget1', { name: 'Groceries' });

      expect(recalculate).not.toHaveBeenCalled();
    });
  });

  describe('a save whose write landed while its recalculation failed', () => {
    const failure = new Error('expenses could not be read');
    const NEW = { categoryId: 'cat1', name: 'New Budget', amount: 300, currency: 'USD', period: 'monthly' } as const;

    it('says a created budget landed, by its id, with the failure as the cause', async () => {
      mockFirestoreService.addDocument.and.resolveTo('new-budget-id');
      spyOn(service, 'recalculateBudgetSpent').and.rejectWith(failure);

      const rejection: unknown = await service.createBudget(NEW).then(() => null, error => error);

      expect(rejection).toBeInstanceOf(SaveLandedError);
      expect((rejection as SaveLandedError).id).toBe('new-budget-id');
      expect((rejection as SaveLandedError).cause).toBe(failure);
      expect(service.isLoading()).toBeFalse();
    });

    it('rejects with the plain error when the write of a new budget is refused', async () => {
      const refused = new Error('Missing or insufficient permissions.');
      mockFirestoreService.addDocument.and.rejectWith(refused);
      const recalculate = spyOn(service, 'recalculateBudgetSpent').and.resolveTo();

      await expectAsync(service.createBudget(NEW)).toBeRejectedWith(refused);

      expect(recalculate).not.toHaveBeenCalled();
    });

    it('says an edited budget landed, with the failure as the cause', async () => {
      mockFirestoreService.updateDocument.and.resolveTo();
      spyOn(service, 'recalculateBudgetSpent').and.rejectWith(failure);

      const rejection: unknown = await service.updateBudget('budget1', { currency: 'EUR' }).then(() => null, error => error);

      expect(rejection).toBeInstanceOf(SaveLandedError);
      expect((rejection as SaveLandedError).id).toBe('budget1');
      expect((rejection as SaveLandedError).cause).toBe(failure);
      expect(service.isLoading()).toBeFalse();
    });

    it('rejects with the plain error when the write of an edit is refused', async () => {
      const refused = new Error('Missing or insufficient permissions.');
      mockFirestoreService.updateDocument.and.rejectWith(refused);
      const recalculate = spyOn(service, 'recalculateBudgetSpent').and.resolveTo();

      await expectAsync(service.updateBudget('budget1', { currency: 'EUR' })).toBeRejectedWith(refused);

      expect(recalculate).not.toHaveBeenCalled();
    });
  });

  describe('deleteBudget', () => {
    it('should call firestore deleteDocument with correct path', async () => {
      mockFirestoreService.deleteDocument.and.returnValue(Promise.resolve());

      await service.deleteBudget('budget1');

      expect(mockFirestoreService.deleteDocument).toHaveBeenCalledWith(
        'users/user123/budgets/budget1'
      );
    });

    it('should set isLoading to false after deletion', async () => {
      mockFirestoreService.deleteDocument.and.returnValue(Promise.resolve());

      await service.deleteBudget('budget1');

      expect(service.isLoading()).toBeFalse();
    });
  });

  describe('deactivateBudget', () => {
    it('should call updateDocument with isActive false', async () => {
      mockFirestoreService.updateDocument.and.returnValue(Promise.resolve());

      await service.deactivateBudget('budget1');

      expect(mockFirestoreService.updateDocument).toHaveBeenCalledWith(
        'users/user123/budgets/budget1',
        { isActive: false }
      );
    });
  });

  describe('activateBudget', () => {
    it('should call updateDocument with isActive true', async () => {
      mockFirestoreService.updateDocument.and.returnValue(Promise.resolve());

      await service.activateBudget('budget1');

      expect(mockFirestoreService.updateDocument).toHaveBeenCalledWith(
        'users/user123/budgets/budget1',
        { isActive: true }
      );
    });
  });

  describe('checkBudgetAlerts', () => {
    it('should return alerts for budgets over threshold', (done) => {
      const budgetsWithAlerts: Budget[] = [
        {
          ...mockBudgets[0],
          spent: 450
        },
        {
          ...mockBudgets[1],
          spent: 210
        }
      ];

      mockFirestoreService.subscribeToCollectionAnswers.and.returnValue(answeredByServer(of(budgetsWithAlerts)));

      service.checkBudgetAlerts().subscribe(alerts => {
        expect(alerts.length).toBe(2);
        expect(alerts[0].severity).toBe('exceeded');
        expect(alerts[1].severity).toBe('critical');
        done();
      });
    });

    it('should sort alerts by percentUsed descending', (done) => {
      const budgetsWithAlerts: Budget[] = [
        {
          ...mockBudgets[0],
          spent: 400
        },
        {
          ...mockBudgets[1],
          spent: 180
        }
      ];

      mockFirestoreService.subscribeToCollectionAnswers.and.returnValue(answeredByServer(of(budgetsWithAlerts)));

      service.checkBudgetAlerts().subscribe(alerts => {
        expect(alerts.length).toBe(2);
        expect(alerts[0].percentUsed).toBeGreaterThan(alerts[1].percentUsed);
        done();
      });
    });

    it('should not include inactive budgets in alerts', (done) => {
      mockFirestoreService.subscribeToCollectionAnswers.and.returnValue(answeredByServer(of(mockBudgets)));

      service.checkBudgetAlerts().subscribe(alerts => {
        const inactiveAlert = alerts.find(a => a.budgetId === 'budget3');
        expect(inactiveAlert).toBeUndefined();
        done();
      });
    });
  });

  describe('budgetAlerts', () => {
    it('should return no alerts when spending is under the threshold', () => {
      service.budgets.set([{ ...mockBudgets[0], spent: 250 }]);
      expect(service.budgetAlerts()).toEqual([]);
    });

    it('should return a warning alert at the budget alertThreshold', () => {
      service.budgets.set([{ ...mockBudgets[0], spent: 400 }]);
      const alerts = service.budgetAlerts();
      expect(alerts.length).toBe(1);
      expect(alerts[0].budgetId).toBe('budget1');
      expect(alerts[0].severity).toBe('warning');
      expect(alerts[0].remaining).toBe(100);
      expect(alerts[0].percentUsed).toBe(80);
    });

    it('should return a critical alert at 90%', () => {
      service.budgets.set([{ ...mockBudgets[0], spent: 450 }]);
      expect(service.budgetAlerts()[0].severity).toBe('critical');
    });

    it('should return an exceeded alert with zero remaining when over budget', () => {
      service.budgets.set([{ ...mockBudgets[0], spent: 550 }]);
      const alerts = service.budgetAlerts();
      expect(alerts[0].severity).toBe('exceeded');
      expect(alerts[0].remaining).toBe(0);
      expect(alerts[0].percentUsed).toBeCloseTo(110, 5);
    });

    it('should exclude inactive budgets', () => {
      service.budgets.set([
        { ...mockBudgets[0], spent: 250 },
        { ...mockBudgets[2], spent: 95 }
      ]);
      expect(service.budgetAlerts()).toEqual([]);
    });

    it('should sort alerts by percentUsed descending', () => {
      service.budgets.set([
        { ...mockBudgets[0], spent: 425 },
        { ...mockBudgets[1], spent: 210 }
      ]);
      const alerts = service.budgetAlerts();
      expect(alerts.length).toBe(2);
      expect(alerts[0].budgetId).toBe('budget2');
      expect(alerts[1].budgetId).toBe('budget1');
    });
  });

  describe('updateBudgetSpent', () => {
    it('should call updateDocument with spent amount', async () => {
      mockFirestoreService.updateDocument.and.returnValue(Promise.resolve());

      await service.updateBudgetSpent('budget1', 350);

      expect(mockFirestoreService.updateDocument).toHaveBeenCalledWith(
        'users/user123/budgets/budget1',
        { spent: 350 }
      );
    });

    it('should persist the period stamp beside spent when given', async () => {
      mockFirestoreService.updateDocument.and.returnValue(Promise.resolve());

      await service.updateBudgetSpent('budget1', 350, '2026-08-01');

      expect(mockFirestoreService.updateDocument).toHaveBeenCalledWith(
        'users/user123/budgets/budget1',
        { spent: 350, spentPeriod: '2026-08-01' }
      );
    });
  });

  describe('recalculateBudgetSpent', () => {
    beforeEach(() => {
      const currencyService = TestBed.inject(CurrencyService);
      spyOn(currencyService, 'ensureRatesLoaded').and.resolveTo();
      spyOn(currencyService, 'convert').and.callFake((amount: number) => amount);
      mockFirestoreService.getDocument.and.returnValue(Promise.resolve(mockBudgets[0]));
      mockFirestoreService.updateDocument.and.returnValue(Promise.resolve());
      mockTransactionService.getExpensesInRangeOnce.and.resolveTo([
        { amount: 100, currency: 'USD' } as Transaction,
        { amount: 50, currency: 'USD' } as Transaction
      ]);
    });

    it('should sum expenses from the non-mutating query and persist spent', async () => {
      await service.recalculateBudgetSpent('budget1');

      expect(mockTransactionService.getExpensesInRangeOnce).toHaveBeenCalledWith(
        jasmine.any(Date),
        jasmine.any(Date),
        'cat1'
      );
      expect(mockFirestoreService.updateDocument).toHaveBeenCalledWith(
        'users/user123/budgets/budget1',
        { spent: 150, spentPeriod: jasmine.any(String) }
      );
    });

    it('reads the expense rows one-shot, never through the live query', async () => {
      await service.recalculateBudgetSpent('budget1');

      expect(mockTransactionService.getExpensesInRangeOnce).toHaveBeenCalledTimes(1);
      expect(mockTransactionService.getExpensesInRange).not.toHaveBeenCalled();
    });

    it('should never run the signal-mutating getTransactions query', async () => {
      const shared = signal<Transaction[]>([{ id: 'txn-1' } as Transaction]);
      (mockTransactionService as unknown as { transactions: typeof shared }).transactions = shared;

      await service.recalculateBudgetSpent('budget1');

      expect(mockTransactionService.getTransactions).not.toHaveBeenCalled();
      expect(shared()).toEqual([{ id: 'txn-1' } as Transaction]);
    });

    it('should do nothing when the budget does not exist', async () => {
      mockFirestoreService.getDocument.and.returnValue(Promise.resolve(null));

      await service.recalculateBudgetSpent('missing');

      expect(mockTransactionService.getExpensesInRangeOnce).not.toHaveBeenCalled();
      expect(mockFirestoreService.updateDocument).not.toHaveBeenCalled();
    });

    describe('currency of the summed spend', () => {
      const yen = {
        amount: 5000, currency: 'JPY',
        amountInBaseCurrency: 33, exchangeRate: 0.0066, baseCurrency: 'USD'
      } as Transaction;
      const euro = {
        amount: 95, currency: 'EUR',
        amountInBaseCurrency: 103, exchangeRate: 1.0842, baseCurrency: 'USD'
      } as Transaction;

      beforeEach(() => {
        mockTransactionService.getExpensesInRangeOnce.and.resolveTo([yen, euro]);
      });

      it('sums the write-time snapshots when the budget is in the base currency', async () => {
        const convert = TestBed.inject(CurrencyService).convert as jasmine.Spy;
        convert.calls.reset();

        await service.recalculateBudgetSpent('budget1');

        expect(mockFirestoreService.updateDocument).toHaveBeenCalledWith(
          'users/user123/budgets/budget1',
          { spent: 136, spentPeriod: jasmine.any(String) }
        );
        expect(convert).not.toHaveBeenCalled();
      });

      it('keeps spent stable when live rates move between recalculations', async () => {
        const convert = TestBed.inject(CurrencyService).convert as jasmine.Spy;

        await service.recalculateBudgetSpent('budget1');
        convert.and.callFake((amount: number) => amount * 2);
        await service.recalculateBudgetSpent('budget1');

        const spents = mockFirestoreService.updateDocument.calls.allArgs()
          .map(args => (args[1] as { spent: number }).spent);
        expect(spents).toEqual([136, 136]);
      });

      it('converts once from the snapshot base for a cross-currency budget', async () => {
        const convert = TestBed.inject(CurrencyService).convert as jasmine.Spy;
        convert.and.callFake((amount: number) => amount * 0.9);
        mockFirestoreService.getDocument.and.returnValue(
          Promise.resolve({ ...mockBudgets[0], currency: 'EUR' })
        );
        convert.calls.reset();

        await service.recalculateBudgetSpent('budget1');

        expect(convert).toHaveBeenCalledWith(33, 'USD', 'EUR');
        expect(convert).toHaveBeenCalledWith(103, 'USD', 'EUR');
        expect(mockFirestoreService.updateDocument).toHaveBeenCalledWith(
          'users/user123/budgets/budget1',
          { spent: 122.4, spentPeriod: jasmine.any(String) }
        );
      });

      it('rounds the persisted spend to cents', async () => {
        mockTransactionService.getExpensesInRangeOnce.and.resolveTo([
          { ...yen, amountInBaseCurrency: 10.111 } as Transaction,
          { ...yen, amountInBaseCurrency: 10.112 } as Transaction
        ]);

        await service.recalculateBudgetSpent('budget1');

        expect(mockFirestoreService.updateDocument).toHaveBeenCalledWith(
          'users/user123/budgets/budget1',
          { spent: 20.22, spentPeriod: jasmine.any(String) }
        );
      });
    });
  });

  describe('stale spent on period rollover', () => {
    const flush = async () => {
      for (let i = 0; i < 10; i++) {
        await Promise.resolve();
      }
    };

    beforeEach(() => {
      jasmine.clock().install();
      const currencyService = TestBed.inject(CurrencyService);
      spyOn(currencyService, 'ensureRatesLoaded').and.resolveTo();
      mockFirestoreService.updateDocument.and.returnValue(Promise.resolve());
      mockTransactionService.getExpensesInRangeOnce.and.resolveTo([
        {
          amount: 25, currency: 'USD',
          amountInBaseCurrency: 25, exchangeRate: 1, baseCurrency: 'USD'
        } as Transaction
      ]);
    });

    afterEach(() => {
      jasmine.clock().uninstall();
    });

    it('shows 0 and recalculates when spent belongs to a previous period', async () => {
      jasmine.clock().mockDate(new Date(2026, 7, 1, 9, 0));
      const stale: Budget = { ...mockBudgets[0], spent: 450, spentPeriod: '2026-07-01' };
      mockFirestoreService.subscribeToCollectionAnswers.and.returnValue(answeredByServer(of([stale])));
      mockFirestoreService.getDocument.and.returnValue(Promise.resolve(stale));

      const emitted = await firstValueFrom(service.getBudgets());

      expect(emitted[0].spent).toBe(0);
      expect(service.budgetAlerts()).toEqual([]);

      await flush();
      expect(mockFirestoreService.updateDocument).toHaveBeenCalledWith(
        'users/user123/budgets/budget1',
        { spent: 25, spentPeriod: '2026-08-01' }
      );
    });

    it('passes spent through untouched inside the stamped period', async () => {
      jasmine.clock().mockDate(new Date(2026, 6, 31, 23, 0));
      const fresh: Budget = { ...mockBudgets[0], spent: 450, spentPeriod: '2026-07-01' };
      mockFirestoreService.subscribeToCollectionAnswers.and.returnValue(answeredByServer(of([fresh])));

      const emitted = await firstValueFrom(service.getBudgets());
      await flush();

      expect(emitted[0].spent).toBe(450);
      expect(mockFirestoreService.updateDocument).not.toHaveBeenCalled();
      expect(service.budgetAlerts().length).toBe(1);
    });

    it('treats a document without a stamp as stale', async () => {
      jasmine.clock().mockDate(new Date(2026, 7, 1, 9, 0));
      const legacy: Budget = { ...mockBudgets[0], spent: 450, spentPeriod: undefined };
      mockFirestoreService.subscribeToCollectionAnswers.and.returnValue(answeredByServer(of([legacy])));
      mockFirestoreService.getDocument.and.returnValue(Promise.resolve(legacy));

      const emitted = await firstValueFrom(service.getBudgets());

      expect(emitted[0].spent).toBe(0);
      await flush();
      expect(mockFirestoreService.updateDocument).toHaveBeenCalledWith(
        'users/user123/budgets/budget1',
        jasmine.objectContaining({ spentPeriod: '2026-08-01' })
      );
    });

    it('queues one recalculation for rapid consecutive emissions', async () => {
      jasmine.clock().mockDate(new Date(2026, 7, 1, 9, 0));
      const stale: Budget = { ...mockBudgets[0], spent: 450, spentPeriod: '2026-07-01' };
      mockFirestoreService.subscribeToCollectionAnswers.and.returnValue(answeredByServer(of([stale], [stale])));
      mockFirestoreService.getDocument.and.returnValue(Promise.resolve(stale));

      const sub = service.getBudgets().subscribe();
      await flush();
      sub.unsubscribe();

      expect(mockFirestoreService.getDocument).toHaveBeenCalledTimes(1);
    });

    it('freshens a single budget read through getBudgetById', async () => {
      jasmine.clock().mockDate(new Date(2026, 7, 1, 9, 0));
      const stale: Budget = { ...mockBudgets[0], spent: 450, spentPeriod: '2026-07-01' };
      mockFirestoreService.subscribeToDocument.and.returnValue(of(stale));
      mockFirestoreService.getDocument.and.returnValue(Promise.resolve(stale));

      const emitted = await firstValueFrom(service.getBudgetById('budget1'));

      expect(emitted!.spent).toBe(0);
    });
  });

  describe('budget period boundaries (short-month anchors)', () => {
    const anchor31Budget: Budget = {
      ...mockBudgets[0],
      id: 'budget31',
      startDate: Timestamp.fromDate(new Date(2026, 0, 31))
    };

    beforeEach(() => {
      jasmine.clock().install();
      const currencyService = TestBed.inject(CurrencyService);
      spyOn(currencyService, 'ensureRatesLoaded').and.resolveTo();
      spyOn(currencyService, 'convert').and.callFake((amount: number) => amount);
      mockFirestoreService.getDocument.and.returnValue(Promise.resolve(anchor31Budget));
      mockFirestoreService.updateDocument.and.returnValue(Promise.resolve());
      mockTransactionService.getExpensesInRangeOnce.and.resolveTo([]);
    });

    afterEach(() => {
      jasmine.clock().uninstall();
    });

    async function recalcWindowAt(today: Date): Promise<{ start: Date; end: Date }> {
      jasmine.clock().mockDate(today);
      mockTransactionService.getExpensesInRangeOnce.calls.reset();
      await service.recalculateBudgetSpent('budget31');
      const [start, end] = mockTransactionService.getExpensesInRangeOnce.calls.mostRecent().args;
      return { start: start as Date, end: end as Date };
    }

    it('starts a new period on the last day of a short month for a day-31 anchor', async () => {
      const { start, end } = await recalcWindowAt(new Date(2026, 1, 28, 12, 0));

      expect(start).toEqual(new Date(2026, 1, 28));
      expect(end).toEqual(new Date(2026, 2, 30, 23, 59, 59, 999));
    });

    it('keeps the day before the clamped anchor in the previous period', async () => {
      const { start, end } = await recalcWindowAt(new Date(2026, 1, 27, 12, 0));

      expect(start).toEqual(new Date(2026, 0, 31));
      expect(end).toEqual(new Date(2026, 1, 27, 23, 59, 59, 999));
    });

    it('makes period N+1 start exactly 1 ms after period N ends across a short month', async () => {
      const previous = await recalcWindowAt(new Date(2026, 1, 27, 12, 0));
      const next = await recalcWindowAt(new Date(2026, 1, 28, 12, 0));

      expect(next.start.getTime()).toBe(previous.end.getTime() + 1);
    });

    it('leaves a day-1 anchor unchanged mid-month', async () => {
      mockFirestoreService.getDocument.and.returnValue(Promise.resolve(mockBudgets[0]));

      const { start, end } = await recalcWindowAt(new Date(2026, 7, 10, 12, 0));

      expect(start).toEqual(new Date(2026, 7, 1));
      expect(end).toEqual(new Date(2026, 7, 31, 23, 59, 59, 999));
    });
  });

  describe('recalculateBudgetsForCategory', () => {
    it('should recalculate each active budget in the category', async () => {
      const currencyService = TestBed.inject(CurrencyService);
      spyOn(currencyService, 'ensureRatesLoaded').and.resolveTo();
      spyOn(currencyService, 'convert').and.callFake((amount: number) => amount);
      mockFirestoreService.getCollection.and.resolveTo([mockBudgets[0]]);
      mockFirestoreService.getDocument.and.returnValue(Promise.resolve(mockBudgets[0]));
      mockFirestoreService.updateDocument.and.returnValue(Promise.resolve());
      mockTransactionService.getExpensesInRangeOnce.and.resolveTo([]);

      await service.recalculateBudgetsForCategory('cat1');

      expect(mockFirestoreService.getDocument).toHaveBeenCalledWith('users/user123/budgets/budget1');
      expect(mockTransactionService.getExpensesInRangeOnce).toHaveBeenCalledTimes(1);
    });

    it('enumerates the collection rather than the signal', async () => {
      const currencyService = TestBed.inject(CurrencyService);
      spyOn(currencyService, 'ensureRatesLoaded').and.resolveTo();
      spyOn(currencyService, 'convert').and.callFake((amount: number) => amount);
      mockFirestoreService.getCollection.and.resolveTo([mockBudgets[0]]);
      mockFirestoreService.getDocument.and.returnValue(Promise.resolve(mockBudgets[0]));
      mockFirestoreService.updateDocument.and.returnValue(Promise.resolve());
      mockTransactionService.getExpensesInRangeOnce.and.resolveTo([
        { amount: 40, currency: 'USD', amountInBaseCurrency: 40 } as Transaction
      ]);
      service.budgets.set([]);

      await service.recalculateBudgetsForCategory('cat1');

      expect(mockFirestoreService.getCollection).toHaveBeenCalledWith(
        'users/user123/budgets',
        {
          where: [
            { field: 'categoryId', op: '==', value: 'cat1' },
            { field: 'isActive', op: '==', value: true }
          ]
        }
      );
      expect(mockFirestoreService.updateDocument).toHaveBeenCalledWith(
        'users/user123/budgets/budget1',
        { spent: 40, spentPeriod: jasmine.any(String) }
      );
    });

    it('returns without reading when signed out', async () => {
      (mockAuthService.userId as jasmine.Spy).and.returnValue(null);

      await service.recalculateBudgetsForCategory('cat1');

      expect(mockFirestoreService.getCollection).not.toHaveBeenCalled();
    });
  });

  describe('deleteAll', () => {
    const path = 'users/user123/budgets';

    it('deletes every document and resets the signal', async () => {
      mockFirestoreService.getCollection.and.resolveTo([{ id: 'b1' }, { id: 'b2' }]);
      mockFirestoreService.deleteDocument.and.resolveTo(undefined);
      service.budgets.set(mockBudgets);

      const count = await service.deleteAll();

      expect(count).toBe(2);
      expect(mockFirestoreService.deleteDocument.calls.allArgs()).toEqual([
        [`${path}/b1`],
        [`${path}/b2`]
      ]);
      expect(service.budgets()).toEqual([]);
    });

    it('enumerates the collection rather than the signal', async () => {
      mockFirestoreService.getCollection.and.resolveTo([{ id: 'b1' }, { id: 'b2' }]);
      mockFirestoreService.deleteDocument.and.resolveTo(undefined);
      service.budgets.set([]);

      const count = await service.deleteAll();

      expect(count).toBe(2);
      expect(mockFirestoreService.getCollection).toHaveBeenCalledWith(path);
      expect(mockFirestoreService.deleteDocument).toHaveBeenCalledTimes(2);
    });
  });

  describe('exportAll', () => {
    const path = 'users/user123/budgets';

    it('reads the server, not the cache', async () => {
      mockFirestoreService.getCollectionFromServer.and.resolveTo(mockBudgets);

      const result = await service.exportAll();

      expect(result).toEqual(mockBudgets);
      expect(mockFirestoreService.getCollectionFromServer).toHaveBeenCalledWith(
        path, { orderBy: [{ field: 'name', direction: 'asc' }] });
      expect(mockFirestoreService.getCollection).not.toHaveBeenCalled();
    });
  });

  describe('isSpentCurrent', () => {
    interface PeriodCase {
      label: string;
      period: BudgetPeriod;
      anchor: Date;
      now: Date;
      spentPeriod: string | undefined;
      endDate?: Date;
      current: boolean;
    }

    const weeklyAnchor = new Date(2026, 8, 2);
    const monthlyAnchor = new Date(2024, 0, 1);
    const day31Anchor = new Date(2026, 0, 31);
    const yearlyAnchor = new Date(2024, 3, 15);

    const cases: PeriodCase[] = [
      { label: 'weekly, stamped with the period that opened today', period: 'weekly',
        anchor: weeklyAnchor, now: new Date(2026, 8, 23, 0, 0), spentPeriod: '2026-09-23', current: true },
      { label: 'weekly, stamped with the period that closed last night', period: 'weekly',
        anchor: weeklyAnchor, now: new Date(2026, 8, 23, 0, 0), spentPeriod: '2026-09-16', current: false },
      { label: 'weekly, on the last minute of the stamped period', period: 'weekly',
        anchor: weeklyAnchor, now: new Date(2026, 8, 22, 23, 59), spentPeriod: '2026-09-16', current: true },
      { label: 'weekly, unstamped', period: 'weekly',
        anchor: weeklyAnchor, now: new Date(2026, 8, 23, 9, 0), spentPeriod: undefined, current: false },

      { label: 'monthly, stamped with this month', period: 'monthly',
        anchor: monthlyAnchor, now: new Date(2026, 7, 1, 9, 0), spentPeriod: '2026-08-01', current: true },
      { label: 'monthly, stamped with last month', period: 'monthly',
        anchor: monthlyAnchor, now: new Date(2026, 7, 1, 9, 0), spentPeriod: '2026-07-01', current: false },
      { label: 'monthly, late on the last day of the stamped month', period: 'monthly',
        anchor: monthlyAnchor, now: new Date(2026, 6, 31, 23, 0), spentPeriod: '2026-07-01', current: true },
      { label: 'monthly, stamped with a later period than now', period: 'monthly',
        anchor: monthlyAnchor, now: new Date(2026, 7, 20, 9, 0), spentPeriod: '2026-09-01', current: false },
      { label: 'monthly, day-31 anchor on the clamped 28 February', period: 'monthly',
        anchor: day31Anchor, now: new Date(2026, 1, 28, 12, 0), spentPeriod: '2026-02-28', current: true },
      { label: 'monthly, day-31 anchor, January stamp on the clamped 28 February', period: 'monthly',
        anchor: day31Anchor, now: new Date(2026, 1, 28, 12, 0), spentPeriod: '2026-01-31', current: false },
      { label: 'monthly, day-31 anchor, January stamp on 27 February', period: 'monthly',
        anchor: day31Anchor, now: new Date(2026, 1, 27, 12, 0), spentPeriod: '2026-01-31', current: true },
      { label: 'monthly, a user end date already passed does not move the start', period: 'monthly',
        anchor: monthlyAnchor, now: new Date(2026, 7, 20, 9, 0), spentPeriod: '2026-08-01',
        endDate: new Date(2026, 7, 10), current: true },
      { label: 'monthly, unstamped', period: 'monthly',
        anchor: monthlyAnchor, now: new Date(2026, 7, 1, 9, 0), spentPeriod: undefined, current: false },

      { label: 'yearly, the day before the anniversary', period: 'yearly',
        anchor: yearlyAnchor, now: new Date(2026, 3, 14, 23, 0), spentPeriod: '2025-04-15', current: true },
      { label: 'yearly, last year\'s stamp at the anniversary midnight', period: 'yearly',
        anchor: yearlyAnchor, now: new Date(2026, 3, 15, 0, 0), spentPeriod: '2025-04-15', current: false },
      { label: 'yearly, this year\'s stamp at the anniversary midnight', period: 'yearly',
        anchor: yearlyAnchor, now: new Date(2026, 3, 15, 0, 0), spentPeriod: '2026-04-15', current: true },
      { label: 'yearly, unstamped', period: 'yearly',
        anchor: yearlyAnchor, now: new Date(2026, 3, 15, 9, 0), spentPeriod: undefined, current: false },
    ];

    function budgetFor(
      c: Pick<PeriodCase, 'period' | 'anchor' | 'spentPeriod' | 'endDate'>,
      id: string
    ): Budget {
      return {
        ...mockBudgets[0],
        id,
        period: c.period,
        startDate: Timestamp.fromDate(c.anchor),
        spent: 450,
        spentPeriod: c.spentPeriod,
        ...(c.endDate ? { endDate: Timestamp.fromDate(c.endDate) } : {}),
      };
    }

    /**
     * What BudgetService itself decides at `now`: it passes a current `spent`
     * through and shows a stale one as 0. Read synchronously: the mocked
     * stream is `of`, so the first value arrives inside the subscribe call.
     * The stale branch queues a recalculation; the beforeEach serves no budget
     * document, which ends it before any write.
     */
    function serviceKeepsSpent(budget: Budget, now: Date): boolean {
      jasmine.clock().mockDate(now);
      mockFirestoreService.subscribeToCollectionAnswers.and.returnValue(answeredByServer(of([budget])));
      let seen: Budget[] | undefined;
      service.getBudgets().subscribe(value => (seen ??= value)).unsubscribe();
      expect(seen).withContext('the stream emitted synchronously').toBeDefined();
      return seen![0].spent === budget.spent;
    }

    beforeEach(() => {
      jasmine.clock().install();
      mockFirestoreService.getDocument.and.resolveTo(null);
    });

    afterEach(() => {
      jasmine.clock().uninstall();
    });

    cases.forEach((c, i) => {
      it(`agrees with the service's own decision: ${c.label}`, () => {
        const budget = budgetFor(c, `case-${i}`);

        const kept = serviceKeepsSpent(budget, c.now);

        expect(isSpentCurrent(budget, c.now)).withContext(c.label).toBe(kept);
        expect(kept).withContext(c.label).toBe(c.current);
      });
    });

    it('decides from the `now` it is given, not the clock', () => {
      jasmine.clock().mockDate(new Date(2030, 0, 1));
      const budget = budgetFor(
        { period: 'monthly', anchor: monthlyAnchor, spentPeriod: '2026-08-01' }, 'b');

      expect(isSpentCurrent(budget, new Date(2026, 7, 1, 9, 0))).toBeTrue();
    });

    it('does not write to the budget it is given', () => {
      const stale = budgetFor(
        { period: 'monthly', anchor: monthlyAnchor, spentPeriod: '2026-07-01' }, 'b');
      Object.freeze(stale.startDate);
      Object.freeze(stale);

      expect(isSpentCurrent(stale, new Date(2026, 7, 1, 9, 0)))
        .withContext('frozen down to its Timestamp, so a write in the call would have thrown before the assertion')
        .toBeFalse();
    });
  });

  describe('a read held through a late stop', () => {
    it('keeps the budgets, marks them stale and takes newer ones from a refresh', () => {
      const told = expectHeldUntilTheServerAnswers<Budget, Budget[]>({
        listener: mockFirestoreService.subscribeToCollectionAnswers,
        read: () => service.getBudgets(),
        first: [mockBudgets[0]],
        newer: [mockBudgets[0], { ...mockBudgets[0], id: 'budget9', name: 'Travel Budget' }],
        owner: 'Budgets',
        words: 'budgets',
        shown: () => service.budgets(),
      });

      expect(told.map(budgets => budgets.map(budget => budget.id))).withContext('what the page was told').toEqual([['budget1'], ['budget1', 'budget9']]);
      expect(service.budgets().map(budget => budget.id)).withContext('the signal after the refresh').toEqual(['budget1', 'budget9']);
    });
  });
});
