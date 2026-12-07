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

/**
 * Every key a template of the shell passes to `app-empty-state` as the
 * sentence under its title, written out the same way: the bound
 * `[description]="'…' | translate"` of each usage, both arms of a ternary,
 * and the one sentence read in TypeScript (`aiSearch.historyEmptyHint`). An
 * empty state that gains a sentence adds its key here.
 */
const EMPTY_SENTENCE_KEYS = [
  'aiSearch.historyEmptyHint',
  'budget.noBudgetsDescription',
  'dashboard.addExpensesToSeeBreakdown',
  'dashboard.addFirstTransaction',
  'dashboard.noUpcomingBillsHint',
  'goal.emptyBody',
  'household.notLoadedDescription',
  'household.overview.failedDescription',
  'household.overview.nothingShared',
  'household.overview.offlineDescription',
  'import.noHistoryDescription',
  'insights.archiveEmptyBody',
  'insights.gettingStartedBody',
  'insights.noPatternsBody',
  'insights.offlineBody',
  'reports.addTransactionsToCompare',
  'reports.addTransactionsToSee',
  'reports.forecastNoRulesBody',
  'reports.noCountriesRecordedHint',
  'reports.noExpenseTransactionsForPeriod',
  'reports.noIncomeTransactionsForPeriod',
  'reports.noRecurringExpensesHint',
  'settings.noCategoriesDescription',
  'settings.noRecurringDescription',
  'transactions.adjustFilters',
  'transactions.noneYetHint',
];

/**
 * The sentences that open a list drawn under them, and so end with a colon
 * where every other ends with a full stop, a question mark or an
 * exclamation mark.
 */
const OPENS_A_LIST = ['insights.gettingStartedBody'];

/** Whether `sentence` ends with a full stop, a question mark or an exclamation mark, in either width. */
const endsItself = (sentence: string): boolean => /[.。?？!！]$/u.test(sentence.trimEnd());

/** Whether `sentence` ends with a colon, in either width. */
const endsOnColon = (sentence: string): boolean => /[:：]$/u.test(sentence.trimEnd());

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

  it('reads the terminal-mark rule as written: a stop, a question or an exclamation in either width, and nothing else', () => {
    expect(endsItself('Add your first transaction to get started.')).toBeTrue();
    expect(endsItself('最初の取引を追加してください。')).toBeTrue();
    expect(endsItself('Nothing here yet?')).toBeTrue();
    expect(endsItself('まだありません？')).toBeTrue();
    expect(endsItself('Done!')).toBeTrue();
    expect(endsItself('Add your first transaction to get started')).toBeFalse();
    expect(endsItself('Loading…')).toBeFalse();
    expect(endsItself('Patterns need a little more to work with:')).toBeFalse();
  });

  it('holds every sentence key once, and every sentence that opens a list among them', () => {
    expect(new Set(EMPTY_SENTENCE_KEYS).size).toBe(EMPTY_SENTENCE_KEYS.length);
    for (const key of OPENS_A_LIST) {
      expect(EMPTY_SENTENCE_KEYS).withContext(key).toContain(key);
    }
  });

  for (const locale of ['en', 'ja', 'tc'] as const) {
    it(`ends every empty-state sentence with its terminal mark in ${locale}, or with a colon where it opens a list`, () => {
      const t = catalogTranslator(locale, { strict: true });
      const offenders = EMPTY_SENTENCE_KEYS.map(key => ({ key, sentence: t(key) }))
        .filter(({ key, sentence }) => !(OPENS_A_LIST.includes(key) ? endsOnColon(sentence) : endsItself(sentence)))
        .map(({ key, sentence }) => `${key}: ${sentence}`);

      expect(offenders).toEqual([]);
    });
  }

  it('has a title for every key in ja and tc as well', () => {
    for (const locale of ['ja', 'tc'] as const) {
      const t = catalogTranslator(locale, { strict: true });
      for (const key of EMPTY_TITLE_KEYS) {
        expect(() => t(key)).withContext(`${locale} ${key}`).not.toThrow();
      }
    }
  });
});
