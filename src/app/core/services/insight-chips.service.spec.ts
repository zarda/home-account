import { TestBed } from '@angular/core/testing';
import { Signal, WritableSignal, signal } from '@angular/core';
import { Timestamp } from '@angular/fire/firestore';
import { Subject, of, throwError } from 'rxjs';
import { InsightChipsService, periodCategoryTotals } from './insight-chips.service';
import { AuthService } from './auth.service';
import { CategoryService } from './category.service';
import { CurrencyService } from './currency.service';
import { FirestoreService, QueryOptions } from './firestore.service';
import { ReceiptQuotaService } from './receipt-quota.service';
import { StorageService } from './storage.service';
import { TransactionService } from './transaction.service';
import { TranslationService } from './translation.service';
import { Category, CategoryTotal, RAG_TIER_CONFIGS, Transaction, User, baseCurrencyOf } from '../../models';
import { endOfDay, monthWindow } from '../utils/transaction-date.utils';
import { createCategory, createTimestamp, createTransaction, createUser } from './testing/test-data';
import { TranslationStub, createTranslationStub } from './testing/translation-stub';

describe('InsightChipsService', () => {
  let service: InsightChipsService;
  let transactionService: jasmine.SpyObj<TransactionService>;
  let categories: WritableSignal<Category[]>;
  let currencyService: jasmine.SpyObj<CurrencyService>;
  let translation: TranslationStub;
  // What every key reads through: '' is the echo catalog the cases assert on;
  // `switchCatalog` moves to another one the way a language change does.
  let catalog: string;

  /** Reads every key through `prefix` from now on and bumps the catalog version. */
  function switchCatalog(prefix: string): void {
    catalog = prefix;
    translation.translationsVersion.update(version => version + 1);
  }

  const now = new Date();
  const currentDate = new Date(now.getFullYear(), now.getMonth(), 15);
  const pastDate = (monthsAgo: number) =>
    new Date(now.getFullYear(), now.getMonth() - monthsAgo, 5);
  const lastMonth = pastDate(1);

  function expense(
    amount: number,
    categoryId: string,
    date: Date,
    overrides: Partial<Transaction> = {},
  ): Transaction {
    return createTransaction({
      type: 'expense',
      amount,
      categoryId,
      amountInBaseCurrency: amount,
      date: createTimestamp(date),
      ...overrides,
    });
  }

  /**
   * Varied past baseline for one category: alternating 10/20 across the
   * trailing window, enough samples that a 100 outlier lands above
   * mean + 2*stddev even with itself included in the baseline.
   */
  function baselineFor(categoryId: string): Transaction[] {
    return [10, 20, 10, 20, 10, 20].map((amount, i) =>
      expense(amount, categoryId, pastDate((i % 3) + 1)));
  }

  /** Answers the chips' one read, the six months before this one and this one, with `expenses`. */
  function setup(expenses: Transaction[], exclude?: Signal<ReadonlySet<string>>): void {
    transactionService.getExpensesInRange.and.returnValue(of(expenses));
    service.load(exclude);
  }

  beforeEach(() => {
    transactionService = jasmine.createSpyObj('TransactionService', [
      'getExpensesInRange',
      'getPeriodCategoryTotals',
    ]);
    categories = signal([
      createCategory({ id: 'food', name: 'Food', type: 'expense' }),
      createCategory({ id: 'pets', name: 'Pets', type: 'expense' }),
      createCategory({ id: 'transport', name: 'Transport', type: 'expense' }),
    ]);
    currencyService = jasmine.createSpyObj('CurrencyService', ['amountInBase']);
    currencyService.amountInBase.and.callFake(
      (t: Transaction) => t.amountInBaseCurrency ?? t.amount);
    catalog = '';
    translation = createTranslationStub({
      t: jasmine.createSpy('t').and.callFake((key: string) => `${catalog}${key}`),
    });
    const authService = {
      currentUser: () => createUser({
        preferences: { baseCurrency: 'USD' } as User['preferences'],
      }),
    };

    TestBed.configureTestingModule({
      providers: [
        InsightChipsService,
        { provide: TransactionService, useValue: transactionService },
        { provide: CategoryService, useValue: { categories } },
        { provide: CurrencyService, useValue: currencyService },
        { provide: TranslationService, useValue: translation },
        { provide: AuthService, useValue: authService },
      ],
    });

    service = TestBed.inject(InsightChipsService);
  });

  it('builds an anomaly chip scoped to the category and current month', () => {
    const outlier = expense(100, 'food', currentDate);
    setup([...baselineFor('food'), outlier]);

    const chips = service.chips();
    expect(chips.length).toBe(1);
    const chip = chips[0];
    expect(chip.kind).toBe('anomaly');
    expect(chip.id).toBe('anomaly:food');
    expect(chip.labelKey).toBe('transactions.chipUnusual');
    expect(chip.labelParams['category']).toBe('Food');
    expect(chip.filters.type).toBe('expense');
    expect(chip.filters.categoryId).toBe('food');
    expect(chip.filters.startDate?.getDate()).toBe(1);
    expect(chip.filters.endDate?.getMonth()).toBe(now.getMonth());
  });

  it('narrows the anomaly chip by amount when the category is single-currency', () => {
    const outlier = expense(100, 'food', currentDate);
    setup([...baselineFor('food'), outlier]);

    const chip = service.chips()[0];
    expect(chip.filters.minAmount).toBeDefined();
    expect(chip.filters.minAmount!).toBeLessThan(100);
    expect(chip.filters.minAmount!).toBeGreaterThan(20);
  });

  it('omits minAmount when the category mixes currencies this month', () => {
    const outlier = expense(100, 'food', currentDate);
    const foreignRow = expense(1000, 'food', currentDate, {
      currency: 'JPY',
      amountInBaseCurrency: 7,
    });
    setup([...baselineFor('food'), outlier, foreignRow]);

    const chip = service.chips().find(c => c.kind === 'anomaly');
    expect(chip).toBeDefined();
    expect(chip!.filters.minAmount).toBeUndefined();
  });

  it('builds a chip for a category that is new this month', () => {
    setup([expense(30, 'pets', currentDate), expense(40, 'food', lastMonth)]);

    const chip = service.chips().find(c => c.kind === 'newCategory');
    expect(chip).toBeDefined();
    expect(chip!.id).toBe('new:pets');
    expect(chip!.labelParams['category']).toBe('Pets');
    expect(chip!.filters.categoryId).toBe('pets');
  });

  // #488: two categories new this month with the same change name the lower
  // id on every load, not whichever the expense rows listed first.
  it('names the lower category id when two new categories tie', () => {
    setup([
      expense(30, 'transport', currentDate),
      expense(30, 'pets', currentDate),
      expense(40, 'food', lastMonth),
    ]);

    const chips = service.chips();
    expect(chips.length).toBe(1);
    expect(chips[0].kind).toBe('newCategory');
    expect(chips[0].id).toBe('new:pets');
    expect(chips[0].labelParams['category']).toBe('Pets');
    expect(chips[0].filters.categoryId).toBe('pets');
  });

  it('builds a top-category chip only with at least 3 transactions', () => {
    setup([
      expense(30, 'food', currentDate),
      expense(30, 'food', currentDate),
      expense(30, 'food', currentDate),
      expense(50, 'transport', currentDate),
    ]);

    const chips = service.chips();
    expect(chips.length).toBe(1);
    expect(chips[0].kind).toBe('topCategory');
    expect(chips[0].filters.categoryId).toBe('food');
  });

  // #438 P4: the top category comes from the shared fold, so an exact tie
  // names the same category on every load instead of whichever arrived first.
  it('names the lower category id when two categories tie for the top', () => {
    setup([
      expense(30, 'transport', currentDate),
      expense(30, 'transport', currentDate),
      expense(30, 'transport', currentDate),
      expense(30, 'food', currentDate),
      expense(30, 'food', currentDate),
      expense(30, 'food', currentDate),
    ]);

    const chips = service.chips();
    expect(chips.length).toBe(1);
    expect(chips[0].id).toBe('top:food');
    expect(chips[0].labelParams['category']).toBe('Food');
  });

  // A category the catalog cannot name (deleted, or from another device) is
  // shown, so the chip reads the transaction list's Unknown key (the stub
  // echoes keys), never a literal English word and never the catch-all's own
  // name.
  it('names a chip for a category the catalog lacks by the Unknown key', () => {
    setup([
      expense(30, 'deleted-custom', currentDate),
      expense(30, 'deleted-custom', currentDate),
      expense(30, 'deleted-custom', currentDate),
    ]);

    const chips = service.chips();
    expect(chips.length).toBe(1);
    expect(chips[0].id).toBe('top:deleted-custom');
    expect(chips[0].labelParams['category']).toBe('common.unknownCategory');
  });

  it('skips the top-category chip below 3 transactions', () => {
    setup([expense(30, 'food', currentDate), expense(20, 'food', currentDate)]);
    expect(service.chips().length).toBe(0);
  });

  // #488: three categories flag an outlier of the same amount and the cap is
  // two chips, so the row id decides which category goes without. The rows
  // arrive in descending id order, so the arrival order would name food.
  it('names the categories of the lowest row ids when anomalies tie at the cap', () => {
    setup([
      ...baselineFor('food'),
      ...baselineFor('pets'),
      ...baselineFor('transport'),
      expense(100, 'food', currentDate, { id: 'row-c' }),
      expense(100, 'pets', currentDate, { id: 'row-b' }),
      expense(100, 'transport', currentDate, { id: 'row-a' }),
    ]);

    expect(service.chips().map(c => c.id))
      .withContext('the rows arrive in descending id order, so arrival order would name food')
      .toEqual(['anomaly:transport', 'anomaly:pets']);
  });

  it('orders anomaly chips before the others', () => {
    const outlier = expense(100, 'food', currentDate);
    setup([...baselineFor('food'), outlier, expense(30, 'pets', currentDate)]);

    const kinds = service.chips().map(c => c.kind);
    expect(kinds[0]).toBe('anomaly');
    expect(kinds).toContain('newCategory');
  });

  it('returns no chips when the current month has no expenses', () => {
    setup(baselineFor('food'));
    expect(service.chips()).toEqual([]);
  });

  // ADR 0182: a language switched while the page is open renamed the sentence
  // around the category but not the category inside it, which was translated
  // once, when the chips were found.
  it("names a chip's category in the language now showing", () => {
    setup([expense(30, 'pets', currentDate), expense(40, 'food', lastMonth)]);
    const named = () => service.chips().find(c => c.kind === 'newCategory')?.labelParams['category'];
    expect(named()).toBe('Pets');

    switchCatalog('ja:');

    expect(named()).toBe('ja:Pets');
  });

  // The same freeze: chips found before the categories arrived kept the name
  // for an id the catalog lacks until the next Firestore emission.
  it("names a chip's category once the catalog of categories arrives", () => {
    const loaded = categories();
    categories.set([]);
    setup([expense(30, 'pets', currentDate), expense(40, 'food', lastMonth)]);
    const named = () => service.chips().find(c => c.kind === 'newCategory')?.labelParams['category'];
    expect(named()).toBe('common.unknownCategory');

    categories.set(loaded);

    expect(named()).toBe('Pets');
  });

  // A switch renames; it does not analyse again or read Firestore again.
  it('keeps the chips, their filters and their order across a catalog switch', () => {
    setup([...baselineFor('food'), expense(100, 'food', currentDate), expense(30, 'pets', currentDate)]);
    const shape = () => service.chips().map(({ id, kind, labelKey, icon, filters }) =>
      ({ id, kind, labelKey, icon, filters }));
    const before = shape();
    expect(before.map(c => c.id)).toEqual(['anomaly:food', 'new:pets']);

    switchCatalog('ja:');

    expect(shape()).toEqual(before);
    expect(transactionService.getExpensesInRange).toHaveBeenCalledTimes(1);
    expect(transactionService.getPeriodCategoryTotals).not.toHaveBeenCalled();
  });

  it('leaves out the rows the page hides while their delete waits, and counts them again on Undo', () => {
    const hidden = signal<ReadonlySet<string>>(new Set());
    const unusual = expense(100, 'pets', currentDate);
    const groceries = [40, 40, 40].map(amount => expense(amount, 'food', currentDate));
    setup([...baselineFor('pets'), unusual, expense(10, 'food', lastMonth), ...groceries], hidden);
    const shown = () => service.chips().map(chip => chip.id);
    expect(shown()).withContext('nothing hidden').toEqual(['anomaly:pets', 'top:food']);

    hidden.set(new Set([groceries[0].id]));
    expect(shown())
      .withContext("one of the top category's three rows waiting, which leaves two, too few for its chip")
      .toEqual(['anomaly:pets']);

    hidden.set(new Set());
    expect(shown()).withContext('that row, back on Undo').toEqual(['anomaly:pets', 'top:food']);

    hidden.set(new Set([unusual.id]));
    expect(shown()).withContext('the unusual row waiting').toEqual(['top:food']);

    hidden.set(new Set());
    expect(shown()).withContext('the unusual row, back on Undo').toEqual(['anomaly:pets', 'top:food']);
    expect(transactionService.getExpensesInRange).withContext('read once, never again').toHaveBeenCalledTimes(1);
  });

  it("leaves a waiting row of last month out of last month's totals, so a category only it held there reads as new", () => {
    const hidden = signal<ReadonlySet<string>>(new Set());
    const lastMonthsPets = expense(20, 'pets', lastMonth);
    setup([expense(30, 'pets', currentDate), lastMonthsPets, expense(40, 'food', lastMonth)], hidden);
    const shown = () => service.chips().map(chip => chip.id);
    expect(shown()).withContext('pets, spent on last month too').toEqual([]);

    hidden.set(new Set([lastMonthsPets.id]));
    expect(shown()).withContext("last month's one pets row waiting for its delete").toEqual(['new:pets']);

    hidden.set(new Set());
    expect(shown()).withContext('back on Undo').toEqual([]);
  });

  it('folds last month from the six months it reads, with no live read of last month of its own', () => {
    setup([expense(30, 'pets', currentDate), expense(40, 'food', lastMonth)]);

    expect(service.chips().map(chip => chip.id))
      .withContext("pets, new this month beside last month's food")
      .toEqual(['new:pets']);
    expect(transactionService.getExpensesInRange).toHaveBeenCalledTimes(1);
    expect(transactionService.getPeriodCategoryTotals).withContext('a live read of last month').not.toHaveBeenCalled();
  });

  it('returns no chips when loading fails', () => {
    transactionService.getExpensesInRange.and.returnValue(
      throwError(() => new Error('offline')));
    service.load();
    expect(service.chips()).toEqual([]);
    expect(service.isLoading()).toBeFalse();
  });

  describe('a read that stops', () => {
    const failure = (code: string) => Object.assign(new Error(`Firestore ${code}`), { code });

    /** Opens the chips' one read on a listener the case answers and stops itself. */
    function open(): Subject<Transaction[]> {
      const read = new Subject<Transaction[]>();
      transactionService.getExpensesInRange.and.returnValue(read);
      service.load();
      return read;
    }

    it('keeps the chips it found when its read stops on a shutdown or a refusal', () => {
      for (const code of ['aborted', 'permission-denied']) {
        const read = open();
        read.next([...baselineFor('food'), expense(100, 'food', currentDate), expense(30, 'pets', currentDate)]);
        const found = service.chips();
        expect(found.map(chip => chip.id)).withContext('the chips the read found').toEqual(['anomaly:food', 'new:pets']);

        read.error(failure(code));

        expect(service.chips()).withContext(`the chips found before the read stopped with ${code}`).toEqual(found);
        expect(service.isLoading()).toBeFalse();
      }
    });

    it('finds no chips, and stops loading, when its read stops on a shutdown or a refusal before it answered', () => {
      for (const code of ['aborted', 'permission-denied']) {
        open().error(failure(code));

        expect(service.chips()).withContext(`a read that stopped with ${code} before it answered`).toEqual([]);
        expect(service.isLoading()).withContext(`a read that stopped with ${code} before it answered`).toBeFalse();
      }
    });

    it('finds no chips once a read that found some fails in a way other than a shutdown or a refusal', () => {
      const read = open();
      read.next([...baselineFor('food'), expense(100, 'food', currentDate)]);
      expect(service.chips().length).toBe(1);

      read.error(failure('unavailable'));

      expect(service.chips()).toEqual([]);
      expect(service.isLoading()).toBeFalse();
    });
  });
});

describe('periodCategoryTotals, against the live read of last month it stands in for', () => {
  const now = new Date();
  const month = monthWindow(now);
  const previous = monthWindow({ year: now.getFullYear(), month: now.getMonth() - 1 });
  const baselineStart = monthWindow({
    year: now.getFullYear(),
    month: now.getMonth() - RAG_TIER_CONFIGS.standard.baselineWindowMonths,
  }).start;
  const user = createUser({ id: 'reader', preferences: { baseCurrency: 'USD' } as User['preferences'] });
  let stored: Transaction[];

  /**
   * The stored rows a listener with these options is sent, as Firestore sends them: those every
   * where clause holds, a Timestamp compared by the SDK's own ordering (`Timestamp.valueOf`, to the
   * nanosecond), newest first. A clause these reads never send fails the case.
   */
  function answer(options: QueryOptions | undefined): Transaction[] {
    const holds = (row: Transaction, { field, op, value }: NonNullable<QueryOptions['where']>[number]): boolean => {
      const held = (row as unknown as Record<string, unknown>)[field];
      if (!(held instanceof Timestamp) || !(value instanceof Timestamp)) return false;
      if (op === '>=') return held.valueOf() >= value.valueOf();
      if (op === '<=') return held.valueOf() <= value.valueOf();
      throw new Error(`A clause this read does not send: ${field} ${op}`);
    };
    return stored
      .filter(row => (options?.where ?? []).every(clause => holds(row, clause)))
      .sort((a, b) => (a.date.valueOf() < b.date.valueOf() ? 1 : a.date.valueOf() > b.date.valueOf() ? -1 : 0));
  }

  /** A stored row in its own category, so each one's side of a bound reads off the totals. */
  function row(categoryId: string, date: Timestamp, overrides: Partial<Transaction> = {}): Transaction {
    return createTransaction({ type: 'expense', amount: 10, categoryId, date, ...overrides });
  }

  beforeEach(() => {
    spyOn(window, 'fetch').and.rejectWith(new Error('network disabled in specs'));
    TestBed.configureTestingModule({
      providers: [
        TransactionService,
        CurrencyService,
        {
          provide: FirestoreService,
          useValue: { subscribeToCollection: (_path: string, options?: QueryOptions) => of(answer(options)) },
        },
        { provide: AuthService, useValue: { userId: signal('reader'), currentUser: signal(user) } },
        { provide: StorageService, useValue: {} },
        { provide: ReceiptQuotaService, useValue: {} },
        { provide: TranslationService, useValue: createTranslationStub() },
      ],
    });
  });

  it('folds last month from the six months the chips read to the totals its own live read answers, at each bound and for each kind of row', () => {
    const transactions = TestBed.inject(TransactionService);
    const currency = TestBed.inject(CurrencyService);
    const at = (date: Date) => Timestamp.fromDate(date);
    const midPrevious = new Date(previous.start.getFullYear(), previous.start.getMonth(), 15, 12);
    const lastInstant = at(endOfDay(previous.end));
    stored = [
      row('before-first-instant', at(new Date(previous.start.getTime() - 1))),
      row('first-instant', at(previous.start)),
      row('last-instant', lastInstant),
      row('half-a-millisecond-past', new Timestamp(lastInstant.seconds, lastInstant.nanoseconds + 500_000)),
      row('this-month', at(month.start)),
      row('utc-midnight-first-of-last-month', at(new Date(Date.UTC(previous.start.getFullYear(), previous.start.getMonth(), 1)))),
      row('utc-midnight-first-of-this-month', at(new Date(Date.UTC(month.start.getFullYear(), month.start.getMonth(), 1)))),
      row('sums', at(midPrevious), { amount: 0.1, amountInBaseCurrency: 0.1 }),
      row('sums', at(midPrevious), { amount: 0.2, amountInBaseCurrency: 0.2 }),
      row('sums', at(midPrevious), { amount: 0.3, amountInBaseCurrency: 0.3 }),
      row('foreign-snapshot', at(midPrevious), {
        amount: 1000, currency: 'JPY', amountInBaseCurrency: 6.67, exchangeRate: 0.00667, baseCurrency: 'USD',
      }),
      row('foreign-no-snapshot', at(midPrevious), {
        amount: 50, currency: 'EUR', amountInBaseCurrency: undefined as unknown as number,
      }),
      row('foreign-other-base', at(midPrevious), {
        amount: 40, currency: 'EUR', amountInBaseCurrency: 40, exchangeRate: 1, baseCurrency: 'EUR',
      }),
      row('foreign-unconverted', at(midPrevious), {
        amount: 30, currency: 'EUR', amountInBaseCurrency: 30, exchangeRate: 1,
      }),
      row('refund', at(midPrevious), { type: 'income', amount: 5, amountInBaseCurrency: 5 }),
      row('split-home', at(midPrevious), { amount: 30, amountInBaseCurrency: 30, splitGroupId: 'purchase' }),
      row('split-transport', at(midPrevious), { amount: 20, amountInBaseCurrency: 20, splitGroupId: 'purchase' }),
      row('first-baseline-month', at(baselineStart)),
      row('before-the-baseline', at(new Date(baselineStart.getTime() - 1))),
    ];
    currency.exchangeRates.set(new Map([['USD', 1], ['EUR', 0.92], ['JPY', 150]]));
    const toBase = (t: Transaction) => currency.amountInBase(t, baseCurrencyOf(user));

    let baseline: Transaction[] = [];
    let live: CategoryTotal[] = [];
    transactions.getExpensesInRange(baselineStart, month.end).subscribe(rows => (baseline = rows));
    transactions.getPeriodCategoryTotals(previous.start, previous.end)
      .subscribe(totals => (live = totals.byCategory));

    const named = live.map(total => total.categoryId);
    expect(named).withContext('inside last month, whatever the zone').toEqual(jasmine.arrayContaining([
      'first-instant', 'last-instant', 'sums', 'foreign-snapshot', 'foreign-no-snapshot',
      'foreign-other-base', 'foreign-unconverted', 'split-home', 'split-transport',
    ]));
    for (const outside of [
      'before-first-instant', 'half-a-millisecond-past', 'this-month', 'refund',
      'first-baseline-month', 'before-the-baseline',
    ]) {
      expect(named).withContext(`outside last month, or not an expense: ${outside}`).not.toContain(outside);
    }
    expect(periodCategoryTotals(baseline, previous, toBase))
      .withContext(`the fold, in the zone ${Intl.DateTimeFormat().resolvedOptions().timeZone}`)
      .toEqual(live);
  });
});
