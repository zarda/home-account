import { Timestamp } from '@angular/fire/firestore';
import {
  applyClientTransactionFilters,
  buildTransactionWhere,
  matchesTransactionWhere,
  matchesWhereClauses,
  onlyDatesSet
} from './transaction-query.utils';
import { createTransaction } from '../services/testing/test-data';
import { Transaction, TransactionFilters } from '../../models';

describe('buildTransactionWhere', () => {
  it('is undefined when there is nothing to constrain', () => {
    expect(buildTransactionWhere()).toBeUndefined();
    expect(buildTransactionWhere({})).toBeUndefined();
  });

  it('sends a goal filter to the server as an equality', () => {
    expect(buildTransactionWhere({ goalId: 'g1' })).toEqual([
      { field: 'goalId', op: '==', value: 'g1' }
    ]);
  });

  it('composes a goal filter with the other server-side fields', () => {
    const conditions = buildTransactionWhere({
      goalId: 'g1',
      type: 'expense',
      categoryId: 'food',
      currency: 'USD'
    });

    expect(conditions).toContain({ field: 'goalId', op: '==', value: 'g1' });
    expect(conditions?.length).toBe(4);
  });

  it('constrains the query by country server-side, reading inside the location map', () => {
    expect(buildTransactionWhere({ country: 'KR' })).toEqual([
      { field: 'location.country', op: '==', value: 'KR' }
    ]);
  });

  it('composes country with every other server-side field', () => {
    const conditions = buildTransactionWhere({
      goalId: 'g1',
      type: 'expense',
      categoryId: 'food',
      currency: 'USD',
      country: 'KR'
    });

    expect(conditions).toContain({ field: 'location.country', op: '==', value: 'KR' });
    expect(conditions?.length).toBe(5);
  });

  it('leaves country out of the client-side pass', () => {
    const rows = [
      createTransaction({ id: 'a', location: { country: 'KR' } }),
      createTransaction({ id: 'b', location: { country: 'JP' } }),
    ];

    expect(applyClientTransactionFilters(rows, { country: 'KR' }).length).toBe(2);
  });

  it('leaves client-only fields out of the query', () => {
    expect(buildTransactionWhere({
      minAmount: 10,
      maxAmount: 20,
      tags: ['coffee'],
      searchQuery: 'latte'
    })).toBeUndefined();
  });
});

describe('matchesTransactionWhere', () => {
  type Clause = NonNullable<ReturnType<typeof buildTransactionWhere>>[number];

  /** One filter field: its value, the clauses the query sends for it, and rows those clauses keep and drop. */
  interface FieldCase<K extends keyof TransactionFilters> {
    readonly value: NonNullable<TransactionFilters[K]>;
    /** None for a field the query leaves to the client pass. */
    readonly clauses: readonly Clause[];
    /** Changes to `kept` that each make a row the clauses still keep. */
    readonly alsoKept: readonly Partial<Transaction>[];
    /** Changes to `kept` that each make a row the clauses drop. */
    readonly dropped: readonly Partial<Transaction>[];
  }

  const start = new Date(2026, 2, 1);
  const end = new Date(2026, 2, 31, 9, 30);
  const startBound = Timestamp.fromDate(start);
  const endBound = Timestamp.fromDate(new Date(2026, 2, 31, 23, 59, 59, 999));

  /** A row every clause below keeps, and one the client pass drops under each client-only field. */
  const kept = createTransaction({
    id: 'kept',
    type: 'expense',
    categoryId: 'food',
    currency: 'JPY',
    goalId: 'g1',
    location: { name: 'Myeongdong', country: 'KR' },
    date: Timestamp.fromDate(new Date(2026, 2, 15, 12)),
    amount: 5,
    description: 'Rent',
    tags: []
  });

  /**
   * Every field of TransactionFilters, so a field added there does not compile here until it is
   * named with the clauses the query sends for it and the rows they keep and drop.
   */
  const FIELDS: { readonly [K in keyof TransactionFilters]-?: FieldCase<K> } = {
    type: {
      value: 'expense',
      clauses: [{ field: 'type', op: '==', value: 'expense' }],
      alsoKept: [],
      dropped: [{ type: 'income' }]
    },
    categoryId: {
      value: 'food',
      clauses: [{ field: 'categoryId', op: '==', value: 'food' }],
      alsoKept: [],
      dropped: [{ categoryId: 'food_restaurants' }]
    },
    startDate: {
      value: start,
      clauses: [{ field: 'date', op: '>=', value: startBound }],
      alsoKept: [{ date: startBound }],
      dropped: [{ date: new Timestamp(startBound.seconds - 1, 999_999_999) }, { date: undefined }]
    },
    endDate: {
      value: end,
      clauses: [{ field: 'date', op: '<=', value: endBound }],
      alsoKept: [{ date: endBound }],
      dropped: [
        { date: new Timestamp(endBound.seconds, endBound.nanoseconds + 1) },
        { date: Timestamp.fromDate(new Date(2026, 3, 1)) }
      ]
    },
    minAmount: { value: 50, clauses: [], alsoKept: [], dropped: [] },
    maxAmount: { value: 1, clauses: [], alsoKept: [], dropped: [] },
    currency: {
      value: 'JPY',
      clauses: [{ field: 'currency', op: '==', value: 'JPY' }],
      alsoKept: [],
      dropped: [{ currency: 'USD' }]
    },
    searchQuery: { value: 'coffee', clauses: [], alsoKept: [], dropped: [] },
    tags: { value: ['travel'], clauses: [], alsoKept: [], dropped: [] },
    goalId: {
      value: 'g1',
      clauses: [{ field: 'goalId', op: '==', value: 'g1' }],
      alsoKept: [],
      dropped: [{ goalId: 'g2' }, { goalId: undefined }]
    },
    country: {
      value: 'KR',
      clauses: [{ field: 'location.country', op: '==', value: 'KR' }],
      alsoKept: [],
      dropped: [{ location: { name: 'Osaka', country: 'JP' } }, { location: { name: 'Seoul' } }, { location: undefined }]
    }
  };

  const fields = Object.entries(FIELDS);
  const shown = (row: Partial<Transaction>): string =>
    JSON.stringify(row, (_key, value: unknown) => (value === undefined ? '(absent)' : value));

  describe('matches a row exactly as the where clauses it builds', () => {
    for (const [field, entry] of fields) {
      const filters = { [field]: entry.value } as TransactionFilters;

      if (entry.clauses.length > 0) {
        it(`keeps and drops a row by ${field} as the clauses the query sends for it do`, () => {
          expect(buildTransactionWhere(filters)).withContext('the clauses the query sends').toEqual([...entry.clauses]);
          expect(matchesTransactionWhere(kept, filters)).withContext('a row the clauses keep').toBeTrue();
          for (const change of entry.alsoKept) {
            expect(matchesTransactionWhere({ ...kept, ...change }, filters))
              .withContext(`a row the clauses keep: ${shown(change)}`)
              .toBeTrue();
          }
          for (const change of entry.dropped) {
            expect(matchesTransactionWhere({ ...kept, ...change }, filters))
              .withContext(`a row the clauses drop: ${shown(change)}`)
              .toBeFalse();
          }
        });
      } else {
        it(`keeps a row ${field} would drop, since the query leaves ${field} to the client and the count never applies it`, () => {
          expect(buildTransactionWhere(filters)).withContext('the clauses the query sends').toBeUndefined();
          expect(applyClientTransactionFilters([kept], filters)).withContext('the client pass, which drops the row').toEqual([]);
          expect(matchesTransactionWhere(kept, filters)).withContext('the row, as the count holds it').toBeTrue();
        });
      }
    }

    it('names every clause the query sends with every field set, and keeps and drops each row the same', () => {
      const filters = Object.fromEntries(fields.map(([field, entry]) => [field, entry.value])) as TransactionFilters;

      expect(buildTransactionWhere(filters))
        .withContext('the clauses the query sends, each named by a field above, none left out')
        .toEqual(jasmine.arrayWithExactContents(fields.flatMap(([, entry]) => entry.clauses)));
      expect(matchesTransactionWhere(kept, filters)).withContext('the row every clause keeps').toBeTrue();
      for (const [field, entry] of fields) {
        for (const change of entry.alsoKept) {
          expect(matchesTransactionWhere({ ...kept, ...change }, filters))
            .withContext(`${field}, a row every clause keeps: ${shown(change)}`)
            .toBeTrue();
        }
        for (const change of entry.dropped) {
          expect(matchesTransactionWhere({ ...kept, ...change }, filters))
            .withContext(`${field}, a row its clause drops: ${shown(change)}`)
            .toBeFalse();
        }
      }
    });
  });

  it('holds no row under a clause op it does not read, so a waiting row stays in the count as every other tab counts it', () => {
    const row: Transaction = { ...kept, tags: ['travel'] };
    const keptByFirestore: readonly Clause[] = [
      { field: 'amount', op: '<', value: 10 },
      { field: 'amount', op: '>', value: 1 },
      { field: 'type', op: '!=', value: 'income' },
      { field: 'type', op: 'in', value: ['expense'] },
      { field: 'type', op: 'not-in', value: ['income'] },
      { field: 'tags', op: 'array-contains', value: 'travel' },
      { field: 'tags', op: 'array-contains-any', value: ['travel', 'food'] }
    ];

    expect(matchesWhereClauses(row, [])).withContext('no clause, the row held').toBeTrue();
    for (const clause of keptByFirestore) {
      expect(matchesWhereClauses(row, [clause]))
        .withContext(`${clause.field} ${clause.op} ${JSON.stringify(clause.value)}, which Firestore would keep the row under`)
        .toBeFalse();
    }
  });
});

describe('onlyDatesSet', () => {
  const emptied = null as unknown as undefined;
  const start = new Date(2026, 11, 1);
  const end = new Date(2026, 11, 31);

  for (const [label, filters, expected] of [
    ['a start and an end', { startDate: start, endDate: end }, true],
    ['a start alone', { startDate: start }, true],
    ['an end alone', { endDate: end }, true],
    ['nothing', {}, false],
    ['a type alone', { type: 'expense' }, false],
    ['dates and a type', { startDate: start, endDate: end, type: 'income' }, false],
    ['dates and a category', { startDate: start, endDate: end, categoryId: 'c1' }, false],
    ['dates and a search', { startDate: start, endDate: end, searchQuery: 'lunch' }, false],
    ['dates and a tag', { startDate: start, endDate: end, tags: ['work'] }, false],
    ['dates and an amount floor of zero', { startDate: start, endDate: end, minAmount: 0 }, false],
    ['dates and a currency, a goal or a country', { startDate: start, currency: 'USD', goalId: 'g1', country: 'JP' }, false],
    ['dates beside an empty search', { startDate: start, endDate: end, searchQuery: '' }, true],
    ['dates beside an empty tag list', { startDate: start, endDate: end, tags: [] }, true],
    ['dates beside amount boxes emptied to null', { startDate: start, endDate: end, minAmount: emptied, maxAmount: emptied }, true],
    ['an end that is null beside a start', { startDate: start, endDate: emptied }, true],
    ['dates that are null and nothing else', { startDate: emptied, endDate: emptied }, false],
    ['an empty search and an empty tag list alone', { searchQuery: '', tags: [] }, false],
  ] as [string, TransactionFilters, boolean][]) {
    it(`is ${expected} for ${label}`, () => {
      expect(onlyDatesSet(filters)).toBe(expected);
    });
  }
});

describe('applyClientTransactionFilters', () => {
  describe('searchQuery over intrinsic fields', () => {
    const transactions = [
      createTransaction({ id: 't1', description: 'Lunch at restaurant' }),
      createTransaction({ id: 't2', description: 'Groceries', note: 'weekly shopping run' }),
      createTransaction({ id: 't3', description: 'Gym', tags: ['health', 'membership'] }),
      createTransaction({ id: 't4', description: 'Taxi ride' })
    ];

    it('matches description case-insensitively', () => {
      const result = applyClientTransactionFilters(transactions, { searchQuery: 'LUNCH' });
      expect(result.map(t => t.id)).toEqual(['t1']);
    });

    it('matches note', () => {
      const result = applyClientTransactionFilters(transactions, { searchQuery: 'shopping' });
      expect(result.map(t => t.id)).toEqual(['t2']);
    });

    it('matches tags', () => {
      const result = applyClientTransactionFilters(transactions, { searchQuery: 'membership' });
      expect(result.map(t => t.id)).toEqual(['t3']);
    });

    it('returns everything when no filters are given', () => {
      expect(applyClientTransactionFilters(transactions)).toEqual(transactions);
    });

    it('returns no rows when nothing matches', () => {
      const result = applyClientTransactionFilters(transactions, { searchQuery: 'zzz-no-match' });
      expect(result).toEqual([]);
    });
  });

  describe('tags filter', () => {
    const transactions = [
      createTransaction({ id: 't1', description: 'Flight', tags: ['travel', 'reimbursable'] }),
      createTransaction({ id: 't2', description: 'Hotel', tags: ['travel'] }),
      createTransaction({ id: 't3', description: 'Lunch', tags: ['reimbursable'] }),
      createTransaction({ id: 't4', description: 'Gym' })
    ];

    it('narrows to rows carrying the tag', () => {
      const result = applyClientTransactionFilters(transactions, { tags: ['travel'] });
      expect(result.map(t => t.id)).toEqual(['t1', 't2']);
    });

    it('requires every selected tag', () => {
      const result = applyClientTransactionFilters(transactions, {
        tags: ['travel', 'reimbursable']
      });
      expect(result.map(t => t.id)).toEqual(['t1']);
    });

    it('never matches an untagged row', () => {
      const result = applyClientTransactionFilters(transactions, { tags: ['gym'] });
      expect(result).toEqual([]);
    });

    it('is a no-op for an empty tag list', () => {
      expect(applyClientTransactionFilters(transactions, { tags: [] })).toEqual(transactions);
    });

    it('composes with the amount range and the search query', () => {
      const rows = [
        createTransaction({ id: 'a', description: 'Team lunch', amount: 40, tags: ['work'] }),
        createTransaction({ id: 'b', description: 'Team lunch', amount: 8, tags: ['work'] }),
        createTransaction({ id: 'c', description: 'Team lunch', amount: 40, tags: ['family'] }),
        createTransaction({ id: 'd', description: 'Groceries', amount: 40, tags: ['work'] })
      ];
      const result = applyClientTransactionFilters(rows, {
        tags: ['work'],
        minAmount: 10,
        searchQuery: 'lunch'
      });
      expect(result.map(t => t.id)).toEqual(['a']);
    });
  });

  describe('searchQuery over location names', () => {
    const transactions = [
      createTransaction({
        id: 't1',
        description: 'Morning espresso',
        location: { name: 'Blue Bottle Aoyama' }
      }),
      createTransaction({ id: 't2', description: 'Espresso beans' })
    ];

    it('matches location.name case-insensitively', () => {
      const result = applyClientTransactionFilters(transactions, { searchQuery: 'aoyama' });
      expect(result.map(t => t.id)).toEqual(['t1']);
    });
  });

  describe('searchQuery over resolved category names', () => {
    const transactions = [
      createTransaction({ id: 't1', description: 'Morning espresso', categoryId: 'cat-coffee' }),
      createTransaction({ id: 't2', description: 'Bus ticket', categoryId: 'cat-transport' })
    ];
    const categoryNames = new Map([
      ['cat-coffee', 'Coffee & Tea'],
      ['cat-transport', 'Transportation']
    ]);

    it('matches the translated category display name via context', () => {
      const result = applyClientTransactionFilters(
        transactions,
        { searchQuery: 'coffee' },
        { categoryNames }
      );
      expect(result.map(t => t.id)).toEqual(['t1']);
    });

    it('does not match category names without context', () => {
      const result = applyClientTransactionFilters(transactions, { searchQuery: 'coffee' });
      expect(result).toEqual([]);
    });

    it('ignores context entries for other categories', () => {
      const result = applyClientTransactionFilters(
        transactions,
        { searchQuery: 'transportation' },
        { categoryNames }
      );
      expect(result.map(t => t.id)).toEqual(['t2']);
    });
  });

  describe('searchQuery fuzzy fallback', () => {
    const transactions = [
      createTransaction({ id: 't1', description: 'Coffee at Starbucks' }),
      createTransaction({ id: 't2', description: 'Toffee crisps' }),
      createTransaction({ id: 't3', description: 'Dinner' })
    ];

    it('surfaces typo matches when the exact pass finds nothing', () => {
      const result = applyClientTransactionFilters(transactions, { searchQuery: 'Starbcks' });
      expect(result.map(t => t.id)).toEqual(['t1']);
    });

    it('never runs when any exact match exists', () => {
      const result = applyClientTransactionFilters(transactions, { searchQuery: 'coffee' });
      expect(result.map(t => t.id)).toEqual(['t1']);
    });

    it('does not run for queries under 3 characters', () => {
      const result = applyClientTransactionFilters(transactions, { searchQuery: 'gm' });
      expect(result).toEqual([]);
    });

    it('reaches location and category names', () => {
      const rows = [
        createTransaction({
          id: 't1',
          description: 'Fruit',
          location: { name: 'Aoyama Market' }
        }),
        createTransaction({ id: 't2', description: 'Espresso', categoryId: 'cat-coffee' })
      ];
      const categoryNames = new Map([['cat-coffee', 'Coffee & Tea']]);

      expect(
        applyClientTransactionFilters(rows, { searchQuery: 'Aoyma' }).map(t => t.id)
      ).toEqual(['t1']);
      expect(
        applyClientTransactionFilters(rows, { searchQuery: 'cofee' }, { categoryNames }).map(
          t => t.id
        )
      ).toEqual(['t2']);
    });

    it('matches multi-token typo queries across different fields of one row', () => {
      const rows = [
        createTransaction({
          id: 't1',
          description: 'Coffee at Starbucks',
          tags: ['health'],
          location: { name: 'Aoyama Market' }
        }),
        createTransaction({ id: 't2', description: 'Coffee at Starbucks' })
      ];
      const result = applyClientTransactionFilters(rows, { searchQuery: 'starbcks helth' });
      expect(result.map(t => t.id)).toEqual(['t1']);
    });

    it('keeps the amount filters applied to fuzzy results', () => {
      const rows = [
        createTransaction({ id: 't1', amount: 10, description: 'Starbucks small' }),
        createTransaction({ id: 't2', amount: 500, description: 'Starbucks machine' })
      ];
      const result = applyClientTransactionFilters(rows, {
        searchQuery: 'starbcks',
        maxAmount: 100
      });
      expect(result.map(t => t.id)).toEqual(['t1']);
    });
  });

  describe('amount filters', () => {
    const transactions = [
      createTransaction({ id: 't1', amount: 10 }),
      createTransaction({ id: 't2', amount: 50 }),
      createTransaction({ id: 't3', amount: 200 })
    ];

    it('applies minAmount inclusively', () => {
      const result = applyClientTransactionFilters(transactions, { minAmount: 50 });
      expect(result.map(t => t.id)).toEqual(['t2', 't3']);
    });

    it('ignores null bounds, which a cleared number input produces', () => {
      const result = applyClientTransactionFilters(transactions, {
        minAmount: null as unknown as number,
        maxAmount: null as unknown as number,
      });
      expect(result).withContext('`amount <= null` coerces to `<= 0`, which would hide every row').toEqual(transactions);
    });

    it('applies maxAmount inclusively', () => {
      const result = applyClientTransactionFilters(transactions, { maxAmount: 50 });
      expect(result.map(t => t.id)).toEqual(['t1', 't2']);
    });

    it('combines amount range with searchQuery', () => {
      const result = applyClientTransactionFilters(
        [
          createTransaction({ id: 't1', amount: 10, description: 'Coffee small' }),
          createTransaction({ id: 't2', amount: 500, description: 'Coffee machine' })
        ],
        { searchQuery: 'coffee', maxAmount: 100 }
      );
      expect(result.map(t => t.id)).toEqual(['t1']);
    });
  });
});
