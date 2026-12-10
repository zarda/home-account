import {
  INSIGHT_CARD_KEYS,
  buildInsightCards,
  sortInsightCards,
  toStorableCards,
} from './insight-card.utils';
import { computeInsightFacts } from './insight-facts.utils';
import { findSerializationIssues } from './firestore-value.utils';
import { DetectorWindow } from './spending-pattern.types';
import { InsightCard, InsightFacts, Transaction } from '../../models';
import { createTimestamp, createTransaction } from '../services/testing/test-data';
import en from '../../../assets/i18n/en.json';
import ja from '../../../assets/i18n/ja.json';
import tc from '../../../assets/i18n/tc.json';

describe('insight-card.utils', () => {
  const toBase = (t: Transaction) => t.amount;
  const window: DetectorWindow = {
    start: new Date(2026, 0, 1),
    end: new Date(2026, 5, 30, 23, 59, 59, 999),
  };
  const months = ['2026-01', '2026-02', '2026-03', '2026-04', '2026-05', '2026-06'];

  function expense(
    date: Date,
    amount: number,
    overrides: Partial<Transaction> = {},
  ): Transaction {
    return createTransaction({
      type: 'expense', amount, date: createTimestamp(date), ...overrides,
    });
  }

  function richHistory(): Transaction[] {
    const transactions: Transaction[] = [];
    for (let month = 0; month < 6; month += 1) {
      transactions.push(expense(new Date(2026, month, 5), 15.99, {
        description: 'Netflix', categoryId: 'subscriptions_streaming_services',
      }));
      for (let i = 0; i < 4; i += 1) {
        transactions.push(expense(new Date(2026, month, 3 + i * 6), 40 + month * 12, {
          description: 'Supermarket', categoryId: 'food_groceries',
        }));
      }
      for (let day = 1; day <= 10; day += 1) {
        transactions.push(expense(new Date(2026, month, day * 2), 3.5, {
          description: 'Coffee', categoryId: 'food_restaurants',
        }));
      }
      transactions.push(createTransaction({
        type: 'income', amount: 4000, recurringId: 'salary',
        date: createTimestamp(new Date(2026, month, 25)),
      }));
    }
    return transactions;
  }

  function cardsFor(transactions: Transaction[]): InsightCard[] {
    const { facts, drillDownIds, dripTruncated } = computeInsightFacts({
      transactions, toBase, window, months,
      baseCurrency: 'USD', timeZone: 'Asia/Taipei',
    });
    return buildInsightCards(facts, drillDownIds, dripTruncated);
  }

  describe('i18n key coverage', () => {
    const locales: [string, Record<string, unknown>][] = [
      ['en', en as Record<string, unknown>],
      ['ja', ja as Record<string, unknown>],
      ['tc', tc as Record<string, unknown>],
    ];

    function leafAt(dictionary: Record<string, unknown>, key: string): unknown {
      return key.split('.').reduce<unknown>(
        (node, part) => (node as Record<string, unknown> | undefined)?.[part], dictionary);
    }

    for (const [name, dictionary] of locales) {
      it(`resolves every insight card key in ${name}`, () => {
        const missing = INSIGHT_CARD_KEYS.filter(key => {
          const value = leafAt(dictionary, key);
          if (value !== null && typeof value === 'object') {
            const members = Object.values(value as Record<string, unknown>);
            return members.length === 0
              || members.some(member => typeof member !== 'string' || member.length === 0);
          }
          return typeof value !== 'string' || value.length === 0;
        });
        expect(missing).toEqual([]);
      });
    }

    it('lists every key the builder can emit', () => {
      const emitted = new Set<string>();
      for (const card of cardsFor(richHistory())) {
        emitted.add(card.titleKey);
        emitted.add(card.bodyKey);
      }
      const unlisted = [...emitted].filter(key => !INSIGHT_CARD_KEYS.includes(key));
      expect(unlisted).toEqual([]);
    });
  });

  describe('card contract', () => {
    it('never puts a formatted amount or a category name in params', () => {
      for (const card of cardsFor(richHistory())) {
        for (const value of Object.values(card.params)) {
          if (typeof value === 'string') {
            expect(value).not.toMatch(/[$¥€£]/);
          }
        }
        expect(Object.keys(card.params)).not.toContain('category');
      }
    });

    it('carries money in metrics as raw numbers', () => {
      const portfolio = cardsFor(richHistory()).find(c => c.kind === 'recurringPortfolio')!;
      expect(typeof portfolio.metrics['totalMonthlyEquivalent']).toBe('number');
    });

    it('uses category ids, never names', () => {
      const trend = cardsFor(richHistory()).find(c => c.kind === 'categoryTrend')!;
      expect(trend.categoryIds).toEqual(['food_groceries']);
    });

    it('produces cards Firestore will accept', () => {
      expect(findSerializationIssues(cardsFor(richHistory()))).toEqual([]);
    });

    it('omits the optional series key rather than setting it undefined', () => {
      const portfolio = cardsFor(richHistory()).find(c => c.kind === 'recurringPortfolio')!;
      expect('series' in portfolio).toBeFalse();
    });

    it('attaches a series to trend cards for the sparkline', () => {
      const trend = cardsFor(richHistory()).find(c => c.kind === 'categoryTrend')!;
      expect(trend.series?.length).toBe(6);
      expect(trend.seriesMonths).toEqual(months);
    });

    it('gives every card a stable id', () => {
      const first = cardsFor(richHistory()).map(c => c.id);
      const second = cardsFor(richHistory()).map(c => c.id);
      expect(second).toEqual(first);
      expect(new Set(first).size).toBe(first.length);
    });

    it('is order-independent', () => {
      const transactions = richHistory();
      expect(cardsFor([...transactions].reverse())).toEqual(cardsFor(transactions));
    });
  });

  describe('drill-down mode per kind', () => {
    it('gives a trend card an exact category filter', () => {
      const trend = cardsFor(richHistory()).find(c => c.kind === 'categoryTrend')!;
      expect(trend.drillDown).toEqual({
        mode: 'filters',
        filters: {
          type: 'expense',
          startDate: '2026-01-01',
          endDate: '2026-06-30',
          categoryId: 'food_groceries',
        },
      });
    });

    it('gives the recurring portfolio no drill-down, since each row differs', () => {
      const portfolio = cardsFor(richHistory()).find(c => c.kind === 'recurringPortfolio')!;
      expect(portfolio.drillDown).toEqual({ mode: 'none' });
    });

    it('narrows the drip by amount when every expense shares the base currency', () => {
      const drip = cardsFor(richHistory()).find(c => c.kind === 'smallDrip');
      expect(drip?.drillDown.mode).toBe('filters');
      if (drip?.drillDown.mode === 'filters') {
        expect(drip.drillDown.filters.maxAmount).toBeGreaterThan(0);
      }
    });

    it('falls back to an inline list when currencies are mixed', () => {
      const mixed = [
        ...richHistory(),
        expense(new Date(2026, 2, 9), 500, { currency: 'JPY' }),
      ];
      const drip = cardsFor(mixed).find(c => c.kind === 'smallDrip');
      expect(drip?.drillDown.mode).toBe('inline');
      if (drip?.drillDown.mode === 'inline') {
        expect(drip.drillDown.transactionIds.length).toBeGreaterThan(0);
      }
    });

    it('omits absent filter keys rather than setting them undefined', () => {
      const trend = cardsFor(richHistory()).find(c => c.kind === 'categoryTrend')!;
      if (trend.drillDown.mode === 'filters') {
        expect('minAmount' in trend.drillDown.filters).toBeFalse();
        expect('currency' in trend.drillDown.filters).toBeFalse();
      }
    });
  });

  describe('gates', () => {
    it('emits no cards for an empty history', () => {
      expect(cardsFor([])).toEqual([]);
    });

    it('emits no habit cards below the transaction gate', () => {
      const sparse = Array.from({ length: 5 }, (_, i) =>
        expense(new Date(2026, 0, i + 1), 10));
      const kinds = cardsFor(sparse).map(c => c.kind);
      expect(kinds).not.toContain('habitWeekdayWeekend');
      expect(kinds).not.toContain('habitMonthEnd');
      expect(kinds).not.toContain('habitPayday');
    });

    it('caps the number of trend cards independently of the detector', () => {
      const { facts, drillDownIds } = computeInsightFacts({
        transactions: richHistory(), toBase, window, months,
        baseCurrency: 'USD', timeZone: 'Asia/Taipei',
      });
      const cards = buildInsightCards(facts, drillDownIds, false, { trendCap: 1 });
      expect(cards.filter(c => c.kind === 'categoryTrend').length).toBeLessThanOrEqual(1);
    });
  });

  describe('recurring "new" gating', () => {
    function steadyPortfolio(netflixFrom = 0, netflixPrice = () => 15.99): Transaction[] {
      const transactions: Transaction[] = [];
      for (let month = netflixFrom; month < 6; month += 1) {
        transactions.push(expense(new Date(2026, month, 5), netflixPrice(), {
          description: 'Netflix', categoryId: 'subscriptions_streaming_services',
        }));
      }
      for (let month = 0; month < 6; month += 1) {
        transactions.push(expense(new Date(2026, month, 9), 9.99, {
          description: 'Spotify', categoryId: 'subscriptions_music',
        }));
      }
      return transactions;
    }

    /**
     * Weekly gym sessions from `start` to the window's end: enough to
     * register as a recurring group, and a new one when `start` falls inside
     * the recency cutoff, two months before the window's end.
     */
    function gymSince(start: Date): Transaction[] {
      const sessions: Transaction[] = [];
      for (let d = new Date(start); d <= window.end; d = new Date(d.getTime() + 7 * 86400000)) {
        sessions.push(expense(new Date(d), 55, {
          description: 'Iron Temple Gym', categoryId: 'health_fitness',
        }));
      }
      return sessions;
    }

    it('cards only the group that actually started recently', () => {
      const cards = cardsFor([...steadyPortfolio(), ...gymSince(new Date(2026, 4, 15))]);
      const items = cards.filter(c => c.kind === 'recurringItem');

      expect(items.length).toBe(1);
      expect(items[0].categoryIds).toEqual(['health_fitness']);
      expect(items[0].titleKey).toBe('insights.recurringNewTitle');
    });

    it('cards nothing when every recurring charge is long-running', () => {
      const items = cardsFor(steadyPortfolio()).filter(c => c.kind === 'recurringItem');
      expect(items).toEqual([]);
    });

    it('still cards a long-running charge whose price rose', () => {
      let month = 0;
      const risingNetflix = steadyPortfolio(0, () => (month++ >= 3 ? 19.99 : 15.99));
      const items = cardsFor(risingNetflix).filter(c => c.kind === 'recurringItem');

      expect(items.length).toBe(1);
      expect(items[0].titleKey).toBe('insights.recurringIncreasedTitle');
      expect(items[0].categoryIds).toEqual(['subscriptions_streaming_services']);
    });
  });

  describe("a recurring card's merchant", () => {
    const start = new Date(2026, 4, 15);

    function weeklySince(description: string, firstDay: Date, amount: number): Transaction[] {
      const sessions: Transaction[] = [];
      for (let d = new Date(firstDay); d <= window.end; d = new Date(d.getTime() + 7 * 86400000)) {
        sessions.push(expense(new Date(d), amount, { description, categoryId: 'health_fitness' }));
      }
      return sessions;
    }

    function itemsFor(transactions: Transaction[]): InsightCard[] {
      return cardsFor(transactions).filter(c => c.kind === 'recurringItem');
    }

    it("carries its payment's merchant, the detector's label for the group", () => {
      const items = itemsFor(weeklySince('Iron Temple Gym', start, 55));

      expect(items.length).toBe(1);
      expect(items[0].merchant).toBe('Iron Temple Gym');
    });

    it('gives two payments of one kind, category and amount each its own merchant', () => {
      const items = itemsFor([
        ...weeklySince('Iron Temple Gym', start, 55),
        ...weeklySince('Harbour Swim Club', new Date(2026, 4, 16), 55),
      ]);

      expect(items.map(item => [item.titleKey, item.categoryIds[0], item.metrics['monthlyEquivalent']]))
        .withContext('alike in all but the merchant')
        .toEqual([
          ['insights.recurringNewTitle', 'health_fitness', items[0].metrics['monthlyEquivalent']],
          ['insights.recurringNewTitle', 'health_fitness', items[0].metrics['monthlyEquivalent']],
        ]);
      expect(items.map(item => item.merchant).sort()).toEqual(['Harbour Swim Club', 'Iron Temple Gym']);
    });

    it('trims the merchant, and leaves the key out for a blank label rather than setting it undefined', () => {
      const { facts, drillDownIds, dripTruncated } = computeInsightFacts({
        transactions: weeklySince('Iron Temple Gym', start, 55), toBase, window, months,
        baseCurrency: 'USD', timeZone: 'Asia/Taipei',
      });
      const relabelled = (label: string): InsightFacts => ({
        ...facts,
        recurring: { ...facts.recurring, groups: facts.recurring.groups.map(group => ({ ...group, label })) },
      });
      const item = (label: string) =>
        buildInsightCards(relabelled(label), drillDownIds, dripTruncated).find(c => c.kind === 'recurringItem')!;

      expect(item('  Iron Temple Gym ').merchant).toBe('Iron Temple Gym');
      expect('merchant' in item('   ')).toBeFalse();
      expect(findSerializationIssues([item('   '), item('Iron Temple Gym')])).toEqual([]);
    });

    it('puts no merchant on a card of any other kind', () => {
      const others = cardsFor(richHistory()).filter(c => c.kind !== 'recurringItem');

      expect(others.length).toBeGreaterThan(0);
      expect(others.filter(c => 'merchant' in c)).toEqual([]);
    });

    it('keeps the merchant on the card a snapshot stores', () => {
      const [item] = itemsFor(weeklySince('Iron Temple Gym', start, 55));

      expect(toStorableCards([item])[0].merchant).toBe('Iron Temple Gym');
    });
  });

  describe('from-zero trends', () => {
    function startedMidWindow(): Transaction[] {
      const transactions: Transaction[] = [];
      for (let month = 3; month < 6; month += 1) {
        for (const day of [4, 14, 24]) {
          transactions.push(expense(new Date(2026, month, day), 40, {
            description: 'Game Pass', categoryId: 'entertainment_gaming',
          }));
        }
      }
      return transactions;
    }

    it('gives a from-zero category its own wording instead of up 0%', () => {
      const card = cardsFor([...richHistory(), ...startedMidWindow()])
        .find(c => c.kind === 'categoryTrend' && c.categoryIds[0] === 'entertainment_gaming');

      expect(card).toBeDefined();
      expect(card!.titleKey).toBe('insights.trendStartedTitle');
      expect(card!.bodyKey).toBe('insights.trendStartedBody');
      expect('percent' in card!.params).toBeFalse();
      expect(card!.params['share']).toBeGreaterThan(0);
      expect(card!.params['months']).toBe(6);
    });
  });

  describe('ordering', () => {
    it('puts the recurring portfolio first', () => {
      expect(cardsFor(richHistory())[0].kind).toBe('recurringPortfolio');
    });

    it('orders by weight then id, so ties are not incidental', () => {
      const cards = cardsFor(richHistory());
      for (let i = 1; i < cards.length; i += 1) {
        const previous = cards[i - 1];
        const current = cards[i];
        expect(previous.weight >= current.weight).toBeTrue();
        if (previous.weight === current.weight) {
          expect(previous.id <= current.id).toBeTrue();
        }
      }
    });

    it('sortInsightCards reproduces the builder order', () => {
      const cards = cardsFor(richHistory());
      expect(sortInsightCards([...cards].reverse())).toEqual(cards);
    });
  });

  describe('toStorableCards', () => {
    it('drops inline id lists, which snapshots deliberately do not keep', () => {
      const mixed = [
        ...richHistory(),
        expense(new Date(2026, 2, 9), 500, { currency: 'JPY' }),
      ];
      const cards = cardsFor(mixed);
      expect(cards.some(c => c.drillDown.mode === 'inline')).toBeTrue();

      const stored = toStorableCards(cards);
      expect(stored.some(c => c.drillDown.mode === 'inline')).toBeFalse();
      expect(JSON.stringify(stored)).not.toContain('transactionIds');
    });

    it('keeps filter drill-downs, which stay meaningful on an old snapshot', () => {
      const stored = toStorableCards(cardsFor(richHistory()));
      const trend = stored.find(c => c.kind === 'categoryTrend')!;
      expect(trend.drillDown.mode).toBe('filters');
    });

    it('leaves everything else on the card untouched', () => {
      const cards = cardsFor(richHistory());
      const stored = toStorableCards(cards);
      expect(stored.map(c => c.id)).toEqual(cards.map(c => c.id));
      expect(stored.map(c => c.metrics)).toEqual(cards.map(c => c.metrics));
    });

    it('produces cards Firestore will accept', () => {
      expect(findSerializationIssues(toStorableCards(cardsFor(richHistory())))).toEqual([]);
    });
  });

  describe('buildInsightCards on a frozen fact bundle', () => {
    it('works with no drill-down ids, as when re-rendering a snapshot', () => {
      const { facts } = computeInsightFacts({
        transactions: richHistory(), toBase, window, months,
        baseCurrency: 'USD', timeZone: 'Asia/Taipei',
      });
      const cards = buildInsightCards(facts as InsightFacts);
      expect(cards.length).toBeGreaterThan(0);
      expect(cards.every(c => c.drillDown.mode !== 'inline')).toBeTrue();
    });
  });
});
