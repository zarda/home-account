import { catalogTranslator } from '../../../core/services/testing';

/**
 * Every key a template of the shell passes to `app-empty-state` as its title,
 * written out: the bound `[title]="'…' | translate"` of each usage, both arms
 * of a ternary, and the one title read in TypeScript
 * (`aiSearch.historyEmpty`). A new empty state adds its key here.
 */
const EMPTY_TITLE_KEYS = [
  'ai.noInsights',
  'aiSearch.historyEmpty',
  'budget.noBudgets',
  'dashboard.noExpenses',
  'dashboard.noUpcomingBills',
  'goal.emptyTitle',
  'household.notLoadedTitle',
  'household.overview.emptyTitle',
  'household.overview.failedTitle',
  'household.overview.offlineTitle',
  'import.noHistory',
  'import.noTransactions',
  'insights.archiveEmptyTitle',
  'insights.gettingStartedTitle',
  'insights.noPatternsTitle',
  'insights.offlineTitle',
  'reports.forecastNoRulesTitle',
  'reports.noCountriesRecorded',
  'reports.noDataAvailable',
  'reports.noExpenses',
  'reports.noIncome',
  'reports.noRecurringExpenses',
  'settings.noExpenseCategoriesFound',
  'settings.noIncomeCategoriesFound',
  'settings.noRecurring',
  'settings.securityActivityEmpty',
  'transactions.noTransactions',
  'transactions.noneYet',
];

/** The words a sentence-case title still writes with a capital: names. */
const PROPER_NAMES = ['AI'];

/**
 * The words of `title` after the first that open with a capital and are no
 * name, and the first word itself when it opens without one.
 */
function notSentenceCase(title: string): string[] {
  const [first, ...rest] = title.split(/\s+/);
  const opensUpper = (word: string) => /^\p{Lu}/u.test(word);
  return [
    ...(opensUpper(first) ? [] : [first]),
    ...rest.filter(word => opensUpper(word) && !PROPER_NAMES.includes(word.replace(/[^\p{L}]/gu, ''))),
  ];
}

describe('empty-state titles', () => {
  const en = catalogTranslator('en', { strict: true });

  it('reads the sentence-case rule as written: one capital, and a name keeps its own', () => {
    expect(notSentenceCase('No budgets set')).toEqual([]);
    expect(notSentenceCase('Add more transactions to get AI insights')).toEqual([]);
    expect(notSentenceCase('No Data Available')).toEqual(['Data', 'Available']);
    expect(notSentenceCase('nothing scheduled')).toEqual(['nothing']);
  });

  it('holds every key once, each a string in the en catalog', () => {
    expect(new Set(EMPTY_TITLE_KEYS).size).toBe(EMPTY_TITLE_KEYS.length);
    for (const key of EMPTY_TITLE_KEYS) {
      expect(() => en(key)).withContext(key).not.toThrow();
    }
  });

  it('writes every empty-state title in sentence case in en', () => {
    const offenders = EMPTY_TITLE_KEYS.map(key => ({ key, title: en(key) }))
      .filter(({ title }) => notSentenceCase(title).length > 0)
      .map(({ key, title }) => `${key}: ${title}`);

    expect(offenders).toEqual([]);
  });

  it('has a title for every key in ja and tc as well', () => {
    for (const locale of ['ja', 'tc'] as const) {
      const t = catalogTranslator(locale, { strict: true });
      for (const key of EMPTY_TITLE_KEYS) {
        expect(() => t(key)).withContext(`${locale} ${key}`).not.toThrow();
      }
    }
  });
});
