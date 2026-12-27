import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { FirebaseApp, deleteApp, initializeApp } from '@angular/fire/app';
import { Firestore, Timestamp, initializeFirestore, terminate } from '@angular/fire/firestore';
import { AUTO_SWEEP_LIMIT, PeriodTotalsService } from './period-totals.service';
import { FirestoreService } from './firestore.service';
import { ClientGoneService } from './client-gone.service';
import { AuthService } from './auth.service';
import { CategoryService } from './category.service';
import { CurrencyService } from './currency.service';
import { TranslationService } from './translation.service';
import { MockAuthService, MockFirestoreService, createTransaction } from './testing';
import { createMockUser } from './testing/mock-auth.service';
import { silenceFirebaseWarnings } from './testing/silence-firebase-warnings';
import { Transaction } from '../../models';
import { applyClientTransactionFilters, buildTransactionWhere } from '../utils/transaction-query.utils';
import { sumByType } from '../utils/transaction-aggregation.utils';

silenceFirebaseWarnings();

const PATH = 'users/test-user-123/transactions';

describe('PeriodTotalsService', () => {
  let service: PeriodTotalsService;
  let mockFirestore: MockFirestoreService;
  let mockAuth: MockAuthService;

  let rate: ReturnType<typeof signal<number>>;

  function seedTransactions(rows: Partial<Transaction>[]): Transaction[] {
    const base = new Date(2026, 5, 30, 12).getTime();
    const transactions = rows.map((overrides, i) =>
      createTransaction({
        id: `txn-${String(i).padStart(4, '0')}`,
        date: Timestamp.fromMillis(base - i * 60 * 60 * 1000),
        ...overrides
      })
    );
    mockFirestore.setMockCollection(PATH, transactions);
    return transactions;
  }

  beforeEach(() => {
    rate = signal(3);
    TestBed.configureTestingModule({
      providers: [
        PeriodTotalsService,
        { provide: FirestoreService, useClass: MockFirestoreService },
        { provide: AuthService, useClass: MockAuthService },
        { provide: CategoryService, useValue: { categories: signal([]) } },
        { provide: TranslationService, useValue: { t: (key: string) => key } },
        {
          provide: CurrencyService,
          useValue: {
            ensureRatesLoaded: () => Promise.resolve(),
            amountInBase: (t: Transaction, base: string) =>
              t.amountInBaseCurrency ?? t.amount * (base === 'USD' ? rate() : 10)
          }
        }
      ]
    });
    service = TestBed.inject(PeriodTotalsService);
    mockFirestore = TestBed.inject(FirestoreService) as unknown as MockFirestoreService;
    mockAuth = TestBed.inject(AuthService) as unknown as MockAuthService;
    mockAuth.setAuthenticated(true);
    service.retryBaseDelayMs = 0;
    service.sweepPageSize = 2;
  });

  function currencyStub(): CurrencyService {
    return TestBed.inject(CurrencyService);
  }

  it('sweeps every page to completion and reports exact totals', async () => {
    const seeded = seedTransactions([
      { amount: 10 }, { amount: 20 }, { amount: 30 }, { amount: 40 },
      { type: 'income', amount: 500 }
    ]);

    const pending = service.reset({});
    expect(service.status().kind).toBe('computing');
    expect(service.totals()).toBeNull();
    await pending;

    const pageCalls = mockFirestore.getPageSpy.calls;
    expect(pageCalls.length).toBe(3);
    expect((pageCalls[1].args[1] as { startAfterDoc: { id: string } }).startAfterDoc.id)
      .toBe(seeded[1].id);
    expect((pageCalls[2].args[1] as { startAfterDoc: { id: string } }).startAfterDoc.id)
      .toBe(seeded[3].id);

    expect(service.status().kind).toBe('ready');
    expect(service.totals()).toEqual(
      sumByType(seeded, t => currencyStub().amountInBase(t, 'USD'))
    );
  });

  it('issues the same server constraints as the list, at a fixed sort', async () => {
    seedTransactions([{ amount: 10 }]);
    const filters = {
      type: 'expense' as const,
      startDate: new Date(2026, 5, 1),
      endDate: new Date(2026, 5, 30)
    };

    await service.reset(filters);

    const options = mockFirestore.getPageSpy.mostRecent()!.args[1] as {
      where: unknown;
      orderBy: unknown;
    };
    expect(options.where).toEqual(buildTransactionWhere(filters));
    expect(options.orderBy).toEqual([{ field: 'date', direction: 'desc' }]);
  });

  it('applies client-only filters once over the whole swept set', async () => {
    const seeded = seedTransactions([
      { amount: 11, description: 'espressa bar' },
      { amount: 13, description: 'groceries' },
      { amount: 17, description: 'espresso bar' },
      { amount: 19, description: 'transport' }
    ]);

    expect(
      applyClientTransactionFilters([seeded[0]], { searchQuery: 'espresso' }, {}).length
    ).toBe(1);

    await service.reset({ searchQuery: 'espresso' });

    expect(service.totals()!.expense).toBe(17);
    expect(service.totals()!.count).toBe(1);
  });

  it('answers an empty set with exact zeros and no page reads', async () => {
    mockFirestore.setMockCollection(PATH, []);

    await service.reset({});

    expect(service.status().kind).toBe('ready');
    expect(service.totals()).toEqual({ income: 0, expense: 0, balance: 0, count: 0 });
    expect(mockFirestore.getPageSpy.calls.length).toBe(0);
  });

  it('records a count through its own spy, not the collection read\'s', async () => {
    seedTransactions([{ amount: 10 }]);

    await service.reset({});

    expect(mockFirestore.countDocumentsSpy.calls.length).toBe(1);
    expect(mockFirestore.countDocumentsSpy.calls[0].args[0]).toBe(PATH);
    expect(mockFirestore.getCollectionSpy.calls.length)
      .withContext('a count must not register as a collection read')
      .toBe(0);
  });

  it('holds an over-cap set behind an explicit ask', async () => {
    seedTransactions([{ amount: 10 }, { amount: 20 }]);
    spyOn(mockFirestore, 'countDocuments').and.resolveTo(AUTO_SWEEP_LIMIT + 1);

    await service.reset({});

    expect(service.status()).toEqual({ kind: 'over-cap', serverCount: AUTO_SWEEP_LIMIT + 1 });
    expect(mockFirestore.getPageSpy.calls.length).toBe(0);
    expect(service.totals()).toBeNull();

    await expectAsync(service.calculate()).toBeResolvedTo(true);
    expect(service.status().kind).toBe('ready');
    expect(service.totals()!.expense).toBe(30);

    await expectAsync(service.calculate()).toBeResolvedTo(false);
  });

  it('resolves calculate() true when its sweep fails, settling unavailable', async () => {
    seedTransactions([{ amount: 10 }]);
    spyOn(mockFirestore, 'countDocuments').and.resolveTo(AUTO_SWEEP_LIMIT + 1);
    spyOn(mockFirestore, 'getPage').and.rejectWith(new Error('transient'));
    await service.reset({});

    await expectAsync(service.calculate()).toBeResolvedTo(true);

    expect(service.status().kind).toBe('unavailable');
  });

  it('resolves calculate() false when a reset supersedes its sweep, whatever the newer one settles to', async () => {
    seedTransactions([{ amount: 10 }]);
    const count = spyOn(mockFirestore, 'countDocuments').and.resolveTo(AUTO_SWEEP_LIMIT + 1);
    for (const settled of ['ready', 'unavailable'] as const) {
      count.and.resolveTo(AUTO_SWEEP_LIMIT + 1);
      await service.reset({ type: 'expense' });
      let resolveCount!: (value: number) => void;
      count.and.returnValues(
        new Promise<number>(resolve => (resolveCount = resolve)),
        settled === 'ready' ? Promise.resolve(1) : Promise.reject(new Error('offline'))
      );

      const calculated = service.calculate();
      await service.reset({ type: 'income' });
      expect(service.status().kind).toBe(settled);

      resolveCount(1);
      await expectAsync(calculated).withContext(`superseded by one that ends ${settled}`).toBeResolvedTo(false);
      expect(service.status().kind).toBe(settled);
    }
  });

  it('reports unavailable when the count fails, without paging', async () => {
    seedTransactions([{ amount: 10 }]);
    spyOn(mockFirestore, 'countDocuments').and.rejectWith(new Error('offline'));

    await service.reset({});

    expect(service.status().kind).toBe('unavailable');
    expect(mockFirestore.getPageSpy.calls.length).toBe(0);
  });

  it('retries transient page failures, but never a missing index', async () => {
    seedTransactions([{ amount: 10 }]);
    const getPage = spyOn(mockFirestore, 'getPage').and.rejectWith(new Error('transient'));

    await service.reset({});
    expect(service.status().kind).toBe('unavailable');
    expect(getPage.calls.count()).toBe(3);

    getPage.calls.reset();
    getPage.and.rejectWith(
      Object.assign(new Error('needs an index'), { code: 'failed-precondition' })
    );
    await service.refresh();
    expect(service.status().kind).toBe('unavailable');
    expect(getPage.calls.count()).toBe(1);
  });

  describe('retry', () => {
    it('declines unless the totals are unavailable, without a read', async () => {
      seedTransactions([{ amount: 10 }]);
      const count = spyOn(mockFirestore, 'countDocuments').and.callThrough();

      await expectAsync(service.retry()).toBeResolvedTo(false);

      await service.reset({});
      expect(service.status().kind).toBe('ready');
      await expectAsync(service.retry()).toBeResolvedTo(false);

      const pending = service.refresh();
      expect(service.status().kind).toBe('computing');
      await expectAsync(service.retry()).toBeResolvedTo(false);
      await pending;

      count.and.resolveTo(AUTO_SWEEP_LIMIT + 1);
      await service.refresh();
      expect(service.status().kind).toBe('over-cap');
      await expectAsync(service.retry()).toBeResolvedTo(false);

      expect(count.calls.count()).toBe(3);
    });

    it('recounts under the same filters and resolves true once the sweep lands', async () => {
      const seeded = seedTransactions([{ amount: 10 }, { amount: 20 }, { amount: 30 }]);
      const filters = { startDate: new Date(2026, 5, 1), endDate: new Date(2026, 5, 30) };
      const count = spyOn(mockFirestore, 'countDocuments').and.rejectWith(new Error('offline'));
      await service.reset(filters);
      expect(service.status().kind).toBe('unavailable');

      count.and.callThrough();
      const pending = service.retry();
      expect(service.status().kind).toBe('computing');
      await expectAsync(pending).toBeResolvedTo(true);

      expect(count.calls.count()).toBe(2);
      expect(count.calls.mostRecent().args[1]).toEqual({ where: buildTransactionWhere(filters) });
      expect(service.status().kind).toBe('ready');
      expect(service.totals()).toEqual(
        sumByType(seeded, t => currencyStub().amountInBase(t, 'USD'))
      );
    });

    it('resolves true when its recount lands over the cap, without paging', async () => {
      seedTransactions([{ amount: 10 }]);
      const count = spyOn(mockFirestore, 'countDocuments').and.rejectWith(new Error('offline'));
      await service.reset({});

      count.and.resolveTo(AUTO_SWEEP_LIMIT + 1);
      await expectAsync(service.retry()).toBeResolvedTo(true);

      expect(service.status()).toEqual({ kind: 'over-cap', serverCount: AUTO_SWEEP_LIMIT + 1 });
      expect(mockFirestore.getPageSpy.calls.length).toBe(0);
    });

    it('resolves true when its recount fails again, settling unavailable', async () => {
      seedTransactions([{ amount: 10 }]);
      const count = spyOn(mockFirestore, 'countDocuments').and.rejectWith(new Error('offline'));
      await service.reset({});

      await expectAsync(service.retry()).toBeResolvedTo(true);

      expect(count.calls.count()).toBe(2);
      expect(service.status().kind).toBe('unavailable');
    });

    it('resolves true when a failed sweep is swept again', async () => {
      seedTransactions([{ amount: 10 }, { amount: 20 }]);
      const getPage = spyOn(mockFirestore, 'getPage').and.rejectWith(new Error('transient'));
      await service.reset({});
      expect(service.status().kind).toBe('unavailable');

      getPage.and.callThrough();
      await expectAsync(service.retry()).toBeResolvedTo(true);

      expect(service.status().kind).toBe('ready');
      expect(service.totals()!.expense).toBe(30);
    });

    it('keeps an over-cap consent the user already gave', async () => {
      seedTransactions([{ amount: 10 }, { amount: 20 }]);
      const count = spyOn(mockFirestore, 'countDocuments').and.resolveTo(AUTO_SWEEP_LIMIT + 1);
      await service.reset({});
      await service.calculate();
      count.and.rejectWith(new Error('offline'));
      await service.refresh();
      expect(service.status().kind).toBe('unavailable');

      count.and.resolveTo(AUTO_SWEEP_LIMIT + 1);
      await expectAsync(service.retry()).toBeResolvedTo(true);

      expect(service.status().kind).toBe('ready');
      expect(service.totals()!.expense).toBe(30);
    });

    it('is superseded by a reset that lands while it recounts', async () => {
      seedTransactions([{ amount: 10 }]);
      const count = spyOn(mockFirestore, 'countDocuments').and.rejectWith(new Error('offline'));
      await service.reset({ type: 'expense' });

      let resolveRetryCount!: (value: number) => void;
      count.and.returnValues(
        new Promise<number>(resolve => (resolveRetryCount = resolve)),
        Promise.resolve(1)
      );
      const retried = service.retry();
      await service.reset({ type: 'income' });
      expect(service.status().kind).toBe('ready');
      const settled = service.totals();

      resolveRetryCount(1);
      await expectAsync(retried)
        .withContext('a retry whose count lands late does not claim the settled line as its own')
        .toBeResolvedTo(false);
      expect(service.status().kind).toBe('ready');
      expect(service.totals())
        .withContext('a retry whose count lands late does not restart a sweep under the abandoned filters')
        .toBe(settled);
    });
  });

  it('discards a superseded sweep through the generation guard', async () => {
    seedTransactions([{ amount: 10 }]);
    let resolveFirstCount!: (count: number) => void;
    const counts: Promise<number>[] = [
      new Promise<number>(resolve => (resolveFirstCount = resolve)),
      Promise.resolve(1)
    ];
    spyOn(mockFirestore, 'countDocuments').and.callFake(() => counts.shift()!);

    const first = service.reset({ type: 'expense' });
    const second = service.reset({ type: 'income' });
    await second;
    expect(service.status().kind).toBe('ready');
    const settled = service.totals();

    resolveFirstCount(1);
    await first;
    expect(service.status().kind).toBe('ready');
    expect(service.totals())
      .withContext('the guard drops the late count of the first reset rather than let it restart a sweep under the abandoned filters')
      .toBe(settled);
  });

  it('never pages before the rates have settled', async () => {
    seedTransactions([{ amount: 10, amountInBaseCurrency: undefined }]);
    let resolveRates!: () => void;
    const currency = currencyStub() as unknown as { ensureRatesLoaded: () => Promise<void> };
    currency.ensureRatesLoaded = () => new Promise<void>(resolve => (resolveRates = resolve));

    const pending = service.reset({});
    await Promise.resolve();
    await Promise.resolve();

    expect(service.status().kind).toBe('computing');
    expect(mockFirestore.getPageSpy.calls.length).toBe(0);
    expect(service.totals()).toBeNull();

    resolveRates();
    await pending;
    expect(service.status().kind).toBe('ready');
    expect(service.totals()!.expense).toBe(30);
  });

  it('refolds a client-only filter change from the cached sweep, read-free', async () => {
    seedTransactions([
      { amount: 11, description: 'coffee' },
      { amount: 13, description: 'groceries' },
      { amount: 17, description: 'coffee beans' }
    ]);
    await service.reset({ startDate: new Date(2026, 5, 1), endDate: new Date(2026, 5, 30) });
    const countCalls = mockFirestore.countDocumentsSpy.calls.length;
    const pageCalls = mockFirestore.getPageSpy.calls.length;

    await service.reset({
      startDate: new Date(2026, 5, 1),
      endDate: new Date(2026, 5, 30),
      searchQuery: 'coffee'
    });

    expect(mockFirestore.countDocumentsSpy.calls.length).toBe(countCalls);
    expect(mockFirestore.getPageSpy.calls.length).toBe(pageCalls);
    expect(service.status().kind).toBe('ready');
    expect(service.totals()!.expense).toBe(28);
    expect(service.totals()!.count).toBe(2);
  });

  it('re-reads on refresh, passing through computing rather than showing stale figures', async () => {
    seedTransactions([{ amount: 10 }]);
    await service.reset({});
    expect(service.totals()!.expense).toBe(10);

    seedTransactions([{ amount: 10 }, { amount: 25 }]);
    const pending = service.refresh();
    expect(service.status().kind).toBe('computing');
    expect(service.totals()).toBeNull();
    await pending;

    expect(service.status().kind).toBe('ready');
    expect(service.totals()!.expense).toBe(35);
  });

  it('keeps over-cap consent across mutations and drops it on new filters', async () => {
    seedTransactions([{ amount: 10 }, { amount: 20 }]);
    spyOn(mockFirestore, 'countDocuments').and.resolveTo(AUTO_SWEEP_LIMIT + 1);

    await service.reset({});
    expect(service.status().kind).toBe('over-cap');

    await service.refresh();
    expect(service.status().kind).toBe('over-cap');

    await service.calculate();
    expect(service.status().kind).toBe('ready');

    await service.refresh();
    expect(service.status().kind).toBe('ready');

    await service.reset({ type: 'expense' });
    expect(service.status().kind).toBe('over-cap');
  });

  it('refolds when the base currency changes, read-free', async () => {
    seedTransactions([{ amount: 10, amountInBaseCurrency: undefined }]);
    await service.reset({});
    expect(service.totals()!.expense).toBe(30);
    const pageCalls = mockFirestore.getPageSpy.calls.length;

    mockAuth.currentUser.set(
      createMockUser('test-user-123', {
        preferences: { ...mockAuth.currentUser()!.preferences, baseCurrency: 'EUR' }
      })
    );

    expect(service.totals()!.expense).toBe(100);
    expect(mockFirestore.getPageSpy.calls.length).toBe(pageCalls);
  });

  it('refolds when the live rate moves, read-free', async () => {
    seedTransactions([{ amount: 10, amountInBaseCurrency: undefined }]);
    await service.reset({});
    expect(service.totals()!.expense).toBe(30);
    const pageCalls = mockFirestore.getPageSpy.calls.length;

    rate.set(5);

    expect(service.totals()!.expense).toBe(50);
    expect(mockFirestore.getPageSpy.calls.length).toBe(pageCalls);
  });

  describe('exclude', () => {
    it('starts empty, leaving every swept row in the fold', async () => {
      seedTransactions([{ amount: 10 }, { amount: 20 }]);
      await service.reset({});

      expect(service.exclude().size).toBe(0);
      expect(service.totals()).toEqual({ income: 0, expense: 30, balance: -30, count: 2 });
    });

    it('leaves an excluded row out of the fold, read-free, and brings it back once the set clears', async () => {
      const seeded = seedTransactions([
        { amount: 10 }, { amount: 20 }, { type: 'income', amount: 500 }
      ]);
      await service.reset({});
      const before = service.totals();
      const countCalls = mockFirestore.countDocumentsSpy.calls.length;
      const pageCalls = mockFirestore.getPageSpy.calls.length;

      service.exclude.set(new Set([seeded[1].id]));

      expect(service.totals()).toEqual({ income: 500, expense: 10, balance: 490, count: 2 });
      expect(service.status().kind).withContext('the figure is still exact for what is shown').toBe('ready');

      service.exclude.set(new Set());

      expect(service.totals()).toEqual(before);
      expect(mockFirestore.countDocumentsSpy.calls.length).toBe(countCalls);
      expect(mockFirestore.getPageSpy.calls.length).toBe(pageCalls);
    });

    it('keeps a row out across a re-read that still holds it', async () => {
      const seeded = seedTransactions([{ amount: 10 }, { amount: 20 }]);
      await service.reset({});
      service.exclude.set(new Set([seeded[0].id]));

      await service.refresh();

      expect(service.totals()!.expense).toBe(20);
      expect(service.totals()!.count).toBe(1);
    });

    it('passes over an excluded id no swept row carries', async () => {
      seedTransactions([{ amount: 10 }, { amount: 20 }]);
      await service.reset({});

      service.exclude.set(new Set(['txn-gone']));

      expect(service.totals()!.expense).toBe(30);
      expect(service.totals()!.count).toBe(2);
    });
  });
});

describe('PeriodTotalsService over the real FirestoreService, on a client that shut down', () => {
  let app: FirebaseApp | undefined;
  let clients = 0;

  afterAll(async () => {
    if (app) await deleteApp(app).catch(() => undefined);
  });

  /**
   * The service over a real client of its own, whose host is a closed local
   * port, so a read the SDK is handed reaches nothing. The client is
   * terminated after the case, and afterAll's deleteApp ends the app.
   */
  async function totalsOverGoneClient(run: (service: PeriodTotalsService) => Promise<void>): Promise<void> {
    app ??= initializeApp(
      { apiKey: 'fake-api-key', projectId: 'demo-home-account' },
      `period-totals-gone-${Date.now()}`
    );
    const client = initializeFirestore(app, { host: '127.0.0.1:9', ssl: false }, `gone-${++clients}`);
    try {
      const auth = new MockAuthService();
      auth.setAuthenticated(true);
      TestBed.configureTestingModule({
        providers: [
          PeriodTotalsService,
          FirestoreService,
          { provide: Firestore, useValue: client },
          { provide: AuthService, useValue: auth },
          { provide: CategoryService, useValue: { categories: signal([]) } },
          { provide: TranslationService, useValue: { t: (key: string) => key } },
          { provide: CurrencyService, useValue: { ensureRatesLoaded: () => Promise.resolve(), amountInBase: () => 0 } }
        ]
      });
      TestBed.inject(ClientGoneService).mark();
      await run(TestBed.inject(PeriodTotalsService));
    } finally {
      await terminate(client).catch(() => undefined);
    }
  }

  /** A turn of the task queue, by which a read refused without the SDK has long settled. */
  const nextTask = () => new Promise<void>(resolve => setTimeout(resolve));

  it('reaches unavailable at once, not computing for good, and has no figures', async () => {
    await totalsOverGoneClient(async (service) => {
      void service.reset({});
      expect(service.status().kind).withContext('while the count is out').toBe('computing');

      await nextTask();

      expect(service.status().kind).toBe('unavailable');
      expect(service.totals()).toBeNull();
    });
  });

  it('settles unavailable again when its Retry is pressed, so the line never spins', async () => {
    await totalsOverGoneClient(async (service) => {
      await service.reset({});

      const settled = service.retry();
      await nextTask();

      expect(service.status().kind).toBe('unavailable');
      await expectAsync(settled).toBeResolvedTo(true);
    });
  });
});
