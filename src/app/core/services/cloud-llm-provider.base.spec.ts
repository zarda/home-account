import { TestBed } from '@angular/core/testing';
import { EnvironmentInjector, runInInjectionContext } from '@angular/core';
import { CATEGORIZE_CHUNK_SIZE, CloudLLMProviderBase, ProviderResponse } from './cloud-llm-provider.base';
import { CategoryService } from './category.service';
import { CurrencyService } from './currency.service';
import { TranslationService } from './translation.service';
import { AIRequestOptions, ProviderCapabilities } from './llm-provider.interface';
import { PromptId, RenderedPrompt } from '../prompts';
import { Category } from '../../models';
import { AI_ANSWER_INCOMPLETE } from '../utils/ai-error.utils';
import { FALLBACK_CATEGORY_ID } from '../utils/categorization.utils';
import { createBudget, createCategory, createTransaction } from './testing';
import { dayKey } from '../utils/transaction-date.utils';
import { defaultCategories } from '../utils/category-merge.utils';
import { MODEL_INCOME_GRADE } from '../utils/receipt-extraction.utils';

/**
 * What the shared base guarantees, independently of any provider.
 *
 * The three provider specs each exercise these paths through their own SDK
 * fake, which means each of them proves it for one transport. This suite
 * proves it for the class itself, over a transport that does nothing but
 * record what it was asked for — so a change to `run()`'s bookkeeping fails
 * here, once, with a message about the bookkeeping rather than three times
 * with messages about Gemini, OpenAI and Claude.
 */
class StubProvider extends CloudLLMProviderBase {
  protected readonly providerLabel = 'Stub';

  /** Every prompt id the transports were asked for, in order. */
  readonly sent: PromptId[] = [];
  readonly imagesSent: string[][] = [];
  /** Every rendered prompt sendText was handed, in order. */
  readonly renderedSent: RenderedPrompt[] = [];
  /** Every prompt id assertVisionTransport was called with, in order. */
  readonly visionAsserted: PromptId[] = [];

  clientPresent = true;
  response: ProviderResponse = { text: '', truncated: false };
  failWith: unknown = null;
  /** FIFO answers for multi-request operations; an Error entry throws. */
  responseQueue: (ProviderResponse | Error)[] = [];

  override get capabilities(): ProviderCapabilities {
    return { vision: true };
  }

  isAvailable(): boolean {
    return this.clientPresent;
  }

  reinitialize(): Promise<void> {
    return Promise.resolve();
  }

  protected assertTextTransport(): void {
    if (!this.clientPresent) {
      throw new Error('Stub client not available');
    }
  }

  protected assertVisionTransport(promptId: PromptId): void {
    this.visionAsserted.push(promptId);
    this.assertTextTransport();
  }

  protected async sendText(promptId: PromptId, rendered: RenderedPrompt): Promise<ProviderResponse> {
    this.sent.push(promptId);
    this.renderedSent.push(rendered);
    if (this.responseQueue.length > 0) {
      const next = this.responseQueue.shift()!;
      if (next instanceof Error) {
        throw next;
      }
      return next;
    }
    if (this.failWith) {
      throw this.failWith;
    }
    return this.response;
  }

  protected async sendVision(
    promptId: PromptId,
    rendered: RenderedPrompt,
    imagesBase64: string[]
  ): Promise<ProviderResponse> {
    this.sent.push(promptId);
    this.imagesSent.push(imagesBase64);
    if (this.failWith) {
      throw this.failWith;
    }
    return this.response;
  }

  /** The protected members this suite asserts, reachable from the test. */
  callExtractJson(text: string): string {
    return this.extractJson(text);
  }

  callPostProcessProse(promptId: PromptId, response: ProviderResponse): string {
    return this.postProcessProse(promptId, response);
  }

  callRequestOptions(options?: AIRequestOptions): { signal: AbortSignal } | undefined {
    return this.requestOptions(options);
  }

  callSupersedeArms(): number {
    return this.supersedeArms();
  }

  callIsLatestArm(arm: number): boolean {
    return this.isLatestArm(arm);
  }
}

describe('CloudLLMProviderBase', () => {
  let provider: StubProvider;
  let categoryService: jasmine.SpyObj<CategoryService>;

  const categories: Category[] = [
    createCategory({ id: 'food_groceries', name: 'Groceries', type: 'expense' }),
    createCategory({ id: 'transport', name: 'Transport', type: 'expense' }),
    createCategory({ id: 'other_expense', name: 'Other', type: 'expense' }),
    createCategory({ id: 'employment_salary', name: 'Salary', type: 'income' }),
  ];

  beforeEach(() => {
    categoryService = jasmine.createSpyObj<CategoryService>('CategoryService', [
      'categories',
      'categoriesOrDefaults',
    ]);
    categoryService.categories.and.returnValue(categories);
    // The real method over the double's live list: a case that reassigns
    // `categories` mid-way moves both.
    categoryService.categoriesOrDefaults.and.callFake(() => {
      const list = categoryService.categories();
      return list.length ? list : defaultCategories();
    });

    const currencyService = jasmine.createSpyObj<CurrencyService>('CurrencyService', [
      'convert',
      'formatAmount',
      'amountInBase',
    ]);
    currencyService.convert.and.callFake((amount: number) => amount);
    currencyService.formatAmount.and.callFake((amount: number) => amount.toFixed(2));
    // Deliberately distinct from `convert`'s passthrough: reads the stamped
    // snapshot so a site that still calls `convert` is caught rather than
    // passing by coincidence.
    currencyService.amountInBase.and.callFake(
      (t: { amount: number; amountInBaseCurrency?: number }) => t.amountInBaseCurrency ?? t.amount
    );

    const translationService = jasmine.createSpyObj<TranslationService>('TranslationService', [
      't',
      'currentLocale',
    ]);
    translationService.t.and.callFake((key: string) => key);
    translationService.currentLocale.and.returnValue('en');

    TestBed.configureTestingModule({
      providers: [
        { provide: CategoryService, useValue: categoryService },
        { provide: CurrencyService, useValue: currencyService },
        { provide: TranslationService, useValue: translationService },
      ],
    });

    // Constructed by hand rather than injected: the base reads its
    // collaborators in field initializers, so this is also the assertion that
    // an injection context is all a subclass needs.
    provider = runInInjectionContext(
      TestBed.inject(EnvironmentInjector),
      () => new StubProvider()
    );
  });

  describe('arm generations', () => {
    // What every provider's reinitialize and clear lean on: an arm still
    // waiting on its SDK import checks, once the import lands, whether a later
    // call has superseded it.
    it('makes an earlier arm stale once a later one is taken', () => {
      const first = provider.callSupersedeArms();
      expect(provider.callIsLatestArm(first)).withContext('the only arm').toBeTrue();

      const second = provider.callSupersedeArms();

      expect(provider.callIsLatestArm(first)).withContext('the superseded arm').toBeFalse();
      expect(provider.callIsLatestArm(second)).withContext('the latest arm').toBeTrue();
    });
  });

  describe('run', () => {
    it('records the message, rethrows, and stops processing', async () => {
      spyOn(console, 'error');
      provider.failWith = new Error('401 invalid key');

      await expectAsync(provider.parseReceipt('img')).toBeRejectedWithError('401 invalid key');

      expect(provider.lastError()).toBe('401 invalid key');
      expect(provider.isProcessing()).toBeFalse();
    });

    it('records a generic message for a rejection that is not an Error', async () => {
      spyOn(console, 'error');
      provider.failWith = 'a string nobody threw on purpose';

      await expectAsync(provider.parseReceipt('img')).toBeRejected();

      expect(provider.lastError()).toBe('Unknown error');
    });

    it('clears a previous failure when the next attempt succeeds', async () => {
      spyOn(console, 'error');
      provider.failWith = new Error('transient');
      await expectAsync(provider.parseReceipt('img')).toBeRejected();
      expect(provider.lastError()).toBe('transient');

      provider.failWith = null;
      provider.response = {
        text: '{"merchant":"Cafe","amount":4,"suggestedCategory":"Groceries"}',
        truncated: false,
      };
      await provider.parseReceipt('img');

      expect(provider.lastError()).toBeNull();
      expect(provider.isProcessing()).toBeFalse();
    });

    it('refuses before any request when the transport is unavailable', async () => {
      provider.clientPresent = false;

      await expectAsync(provider.parseReceipt('img')).toBeRejectedWithError(
        'Stub client not available'
      );

      expect(provider.sent).toEqual([]);
      expect(provider.isProcessing()).toBeFalse();
    });
  });

  describe('runOrDefault', () => {
    it('answers with the default and leaves lastError alone', async () => {
      spyOn(console, 'error');
      provider.failWith = new Error('categorization exploded');

      const rows = await provider.categorizeTransactions([
        { description: 'Milk', amount: 3, date: new Date() },
      ]);

      expect(rows[0].suggestedCategoryId).toBe('other_expense');
      expect(rows[0].confidence).toBe(0.1);
      // Nothing is shown to the user on this path, so nothing is left behind
      // to be reported later against an unrelated request.
      expect(provider.lastError()).toBeNull();
      expect(provider.isProcessing()).toBeFalse();
    });
  });

  describe('categorizeTransactions chunking', () => {
    const row = (i: number, type?: 'income' | 'expense') => ({
      description: `Row ${i}`,
      amount: -5,
      date: new Date(),
      ...(type ? { type } : {}),
    });
    const answer = (
      entries: { index: number; categoryId: string; confidence: number }[]
    ): ProviderResponse => ({ text: JSON.stringify(entries), truncated: false });

    it('sends one request for a batch at the chunk size', async () => {
      const rows = Array.from({ length: CATEGORIZE_CHUNK_SIZE }, (_, i) => row(i));
      provider.response = answer(
        rows.map((_, i) => ({ index: i, categoryId: 'food_groceries', confidence: 0.9 }))
      );

      const result = await provider.categorizeTransactions(rows);

      expect(provider.sent).toEqual(['categorizeTransactions']);
      expect(provider.renderedSent[0].user).toContain(
        `${CATEGORIZE_CHUNK_SIZE - 1}: "Row ${CATEGORIZE_CHUNK_SIZE - 1}"`
      );
      expect(result.length).toBe(CATEGORIZE_CHUNK_SIZE);
      expect(result.every(r => r.suggestedCategoryId === 'food_groceries')).toBeTrue();
    });

    it('splits past the chunk size and re-bases the second request from zero', async () => {
      const rows = Array.from({ length: CATEGORIZE_CHUNK_SIZE + 1 }, (_, i) => row(i));
      provider.responseQueue = [
        answer(
          Array.from({ length: CATEGORIZE_CHUNK_SIZE }, (_, i) => ({
            index: i,
            categoryId: 'food_groceries',
            confidence: 0.9,
          }))
        ),
        answer([{ index: 0, categoryId: 'transport', confidence: 0.7 }]),
      ];

      const result = await provider.categorizeTransactions(rows);

      expect(provider.sent).toEqual(['categorizeTransactions', 'categorizeTransactions']);
      // The overflow row is the second request's index 0, not 25:
      // applyCategorizations matches answers by position within its chunk.
      expect(provider.renderedSent[1].user).toContain(`0: "Row ${CATEGORIZE_CHUNK_SIZE}"`);
      expect(provider.renderedSent[1].user).not.toContain(
        `${CATEGORIZE_CHUNK_SIZE}: "Row ${CATEGORIZE_CHUNK_SIZE}"`
      );
      // Merge-by-position preserves input order across the chunks.
      expect(result.length).toBe(CATEGORIZE_CHUNK_SIZE + 1);
      expect(result[0].suggestedCategoryId).toBe('food_groceries');
      expect(result[CATEGORIZE_CHUNK_SIZE].suggestedCategoryId).toBe('transport');
      expect(result[CATEGORIZE_CHUNK_SIZE].confidence).toBe(0.7);
    });

    it('defaults only the failed chunk rows and keeps the other answers', async () => {
      spyOn(console, 'error');
      const rows = Array.from({ length: CATEGORIZE_CHUNK_SIZE + 1 }, (_, i) => row(i));
      provider.responseQueue = [
        new Error('first chunk truncated'),
        answer([{ index: 0, categoryId: 'transport', confidence: 0.7 }]),
      ];

      const result = await provider.categorizeTransactions(rows);

      const firstChunk = result.slice(0, CATEGORIZE_CHUNK_SIZE);
      expect(firstChunk.every(r => r.suggestedCategoryId === FALLBACK_CATEGORY_ID)).toBeTrue();
      expect(firstChunk.every(r => r.confidence === 0.1)).toBeTrue();
      expect(result[CATEGORIZE_CHUNK_SIZE].suggestedCategoryId).toBe('transport');
      expect(result[CATEGORIZE_CHUNK_SIZE].confidence).toBe(0.7);
    });

    /**
     * The catalog rendered into the prompt is one shared thing per request,
     * built before the chunk loop — so it can only be narrowed when every row
     * in the batch agrees on a direction. One row of the other type, or one
     * that never learned its type at all, has to see everything.
     */
    describe('the catalog offered', () => {
      it('offers only expense categories for an all-expense batch', async () => {
        const rows = [row(0, 'expense'), row(1, 'expense')];
        provider.response = answer(
          rows.map((_, i) => ({ index: i, categoryId: 'food_groceries', confidence: 0.9 }))
        );

        await provider.categorizeTransactions(rows);

        expect(provider.renderedSent[0].user).toContain('food_groceries');
        expect(provider.renderedSent[0].user).not.toContain('employment_salary');
      });

      it('offers every category for a mixed batch', async () => {
        const rows = [row(0, 'expense'), row(1, 'income')];
        provider.response = answer(
          rows.map((_, i) => ({ index: i, categoryId: 'food_groceries', confidence: 0.9 }))
        );

        await provider.categorizeTransactions(rows);

        expect(provider.renderedSent[0].user).toContain('employment_salary');
      });

      it('offers every category for an untyped batch', async () => {
        const rows = [row(0), row(1)];
        provider.response = answer(
          rows.map((_, i) => ({ index: i, categoryId: 'food_groceries', confidence: 0.9 }))
        );

        await provider.categorizeTransactions(rows);

        expect(provider.renderedSent[0].user).toContain('employment_salary');
      });
    });

    it("a failed chunk's income row falls back to other_income", async () => {
      spyOn(console, 'error');
      provider.failWith = new Error('categorization exploded');

      const result = await provider.categorizeTransactions([row(0, 'income')]);

      expect(result[0].suggestedCategoryId).toBe('other_income');
      expect(result[0].confidence).toBe(0.1);
    });
  });

  describe('suggestTags', () => {
    const rows = (count: number) =>
      Array.from({ length: count }, (_, i) => ({ description: `Row ${i}` }));
    const answer = (entries: { index: number; tags: string[] }[]): ProviderResponse => ({
      text: JSON.stringify(entries),
      truncated: false,
    });

    it('sends one request for a batch at the chunk size and lists the vocabulary', async () => {
      const batch = rows(CATEGORIZE_CHUNK_SIZE);
      provider.response = answer(batch.map((_, i) => ({ index: i, tags: ['coffee'] })));

      const result = await provider.suggestTags(batch, ['coffee', 'work']);

      expect(provider.sent).toEqual(['suggestTags']);
      expect(provider.renderedSent[0].user).toContain('- coffee\n- work');
      expect(provider.renderedSent[0].user).toContain(
        `${CATEGORIZE_CHUNK_SIZE - 1}: "Row ${CATEGORIZE_CHUNK_SIZE - 1}"`
      );
      expect(result.length).toBe(CATEGORIZE_CHUNK_SIZE);
      expect(result.every(tags => tags[0] === 'coffee')).toBeTrue();
    });

    it('splits past the chunk size and re-bases the second request from zero', async () => {
      const batch = rows(CATEGORIZE_CHUNK_SIZE + 1);
      provider.responseQueue = [
        answer(
          Array.from({ length: CATEGORIZE_CHUNK_SIZE }, (_, i) => ({ index: i, tags: ['coffee'] }))
        ),
        answer([{ index: 0, tags: ['work'] }]),
      ];

      const result = await provider.suggestTags(batch, ['coffee', 'work']);

      expect(provider.sent).toEqual(['suggestTags', 'suggestTags']);
      expect(provider.renderedSent[1].user).toContain(`0: "Row ${CATEGORIZE_CHUNK_SIZE}"`);
      expect(result.length).toBe(CATEGORIZE_CHUNK_SIZE + 1);
      expect(result[0]).toEqual(['coffee']);
      expect(result[CATEGORIZE_CHUNK_SIZE]).toEqual(['work']);
    });

    it('drops an answer the account\'s vocabulary does not contain', async () => {
      provider.response = answer([{ index: 0, tags: ['invented', 'Coffee'] }]);

      const result = await provider.suggestTags(rows(1), ['coffee']);

      expect(result).toEqual([['coffee']]);
    });

    it('answers empty for the failed chunk only', async () => {
      spyOn(console, 'error');
      const batch = rows(CATEGORIZE_CHUNK_SIZE + 1);
      provider.responseQueue = [
        new Error('first chunk truncated'),
        answer([{ index: 0, tags: ['work'] }]),
      ];

      const result = await provider.suggestTags(batch, ['coffee', 'work']);

      expect(result.slice(0, CATEGORIZE_CHUNK_SIZE).every(tags => tags.length === 0)).toBeTrue();
      expect(result[CATEGORIZE_CHUNK_SIZE]).toEqual(['work']);
      // Nothing is shown to the user on this path.
      expect(provider.lastError()).toBeNull();
    });
  });

  describe('generateSpendingSummary', () => {
    it('reads each transaction\'s base-currency snapshot rather than converting live', async () => {
      const income = createTransaction({
        type: 'income',
        amount: 50,
        currency: 'EUR',
        amountInBaseCurrency: 500,
        exchangeRate: 5,
        baseCurrency: 'USD',
        categoryId: 'employment_salary',
        description: 'Salary Payment',
      });
      const expense = createTransaction({
        type: 'expense',
        amount: 100,
        currency: 'EUR',
        amountInBaseCurrency: 999,
        exchangeRate: 9.99,
        baseCurrency: 'USD',
        categoryId: 'food_groceries',
        description: 'Groceries run',
      });

      await provider.generateSpendingSummary([income, expense], 'This month', 'USD');

      const prompt = provider.renderedSent[0].user;
      // The snapshots (500/999), not what `convert`'s passthrough fake would
      // report for the raw amounts (50/100).
      expect(prompt).toContain('Total Income: 500.00 USD');
      expect(prompt).toContain('Total Expenses: 999.00 USD');
      expect(prompt).toContain('Net: -499.00 USD');
      expect(prompt).toContain('Groceries: 999.00 USD (1 transactions)');
      expect(prompt).toContain('- Groceries run: 999.00 USD (Groceries)');
      expect(prompt).not.toContain('50.00');
      expect(prompt).not.toContain('100.00');
    });

    // #438 P4: the breakdown keeps the five largest, so a tie at rank five
    // decides which category reaches the prompt. The shared fold ranks it by
    // id, not by whichever row arrived first.
    it('breaks a tie at rank five by category id', async () => {
      categoryService.categories.and.returnValue([
        createCategory({ id: 'rank_1', name: 'First', type: 'expense' }),
        createCategory({ id: 'rank_2', name: 'Second', type: 'expense' }),
        createCategory({ id: 'rank_3', name: 'Third', type: 'expense' }),
        createCategory({ id: 'rank_4', name: 'Fourth', type: 'expense' }),
        createCategory({ id: 'tie_a', name: 'Tied A', type: 'expense' }),
        createCategory({ id: 'tie_b', name: 'Tied B', type: 'expense' }),
      ]);
      const expense = (categoryId: string, amount: number) =>
        createTransaction({ type: 'expense', amount, categoryId });

      await provider.generateSpendingSummary([
        expense('rank_1', 90),
        expense('tie_b', 20),
        expense('rank_2', 70),
        expense('rank_3', 50),
        expense('tie_a', 20),
        expense('rank_4', 30),
      ], 'This month', 'USD');

      const prompt = provider.renderedSent[0].user;
      expect(prompt).toContain('Fourth: 30.00 USD (1 transactions)\nTied A: 20.00 USD (1 transactions)');
      // The largest-expenses list ranks rows, not categories, and may still
      // name it; only the breakdown's own line is ruled out.
      expect(prompt).not.toContain('Tied B: ');
    });

    // The budget lines read their spent figure from the same ranked fold as
    // the breakdown, looked up by category id. The budgets arrive in the
    // opposite order to the fold, so a positional read would swap them.
    it('gives each budget line the spending of its own category', async () => {
      const expense = (categoryId: string, amount: number) =>
        createTransaction({ type: 'expense', amount, categoryId });

      await provider.generateSpendingSummary([
        expense('food_groceries', 30),
        expense('transport', 90),
        expense('food_groceries', 20),
        expense('other_expense', 15),
      ], 'This month', 'USD', null, [
        createBudget({ name: 'Groceries budget', categoryId: 'food_groceries', amount: 200 }),
        createBudget({ name: 'Transport budget', categoryId: 'transport', amount: 100 }),
      ]);

      const prompt = provider.renderedSent[0].user;
      expect(prompt).toContain('- Groceries budget: 50.00/200.00 USD (25%) ✓');
      expect(prompt).toContain('- Transport budget: 90.00/100.00 USD (90%) ⚠️ Near limit');
    });
  });

  describe('extraction category resolution', () => {
    const statementJson = (category: string) =>
      JSON.stringify([
        { date: '2024-06-01', description: 'Row', amount: 5, type: 'expense', currency: 'USD', category },
      ]);

    it('keeps the catalog id when the answered name resolves', async () => {
      provider.response = { text: statementJson('Groceries'), truncated: false };

      const rows = await provider.extractStatementTransactions('img');

      expect(rows[0].category).toBe('food_groceries');
    });

    it('keeps a deliberate Other as the catch-all id', async () => {
      provider.response = { text: statementJson('Other'), truncated: false };

      const rows = await provider.extractStatementTransactions('img');

      expect(rows[0].category).toBe('other_expense');
    });

    it('leaves the category undefined when nothing matches', async () => {
      // An unrecognized answer must stay distinguishable from a deliberate
      // "Other": a truthy other_expense would wear the extraction-named grade
      // downstream and override the categorization ladder's answer.
      provider.response = { text: statementJson('Zeugs'), truncated: false };

      const rows = await provider.extractStatementTransactions('img');

      expect(rows[0].category).toBeUndefined();
    });

    it('resolves multi-image rows the same way', async () => {
      provider.response = {
        text: JSON.stringify([
          { date: '2024-06-01', description: 'A', amount: 5, type: 'expense', currency: 'USD',
            category: 'Zeugs', imageIndex: 0, confidence: 0.9, receiptId: 1 },
          { date: '2024-06-01', description: 'B', amount: 6, type: 'expense', currency: 'USD',
            category: 'Transport', imageIndex: 0, confidence: 0.9, receiptId: 1 },
        ]),
        truncated: false,
      };

      const rows = await provider.extractTransactionsFromMultipleImages(['img']);

      expect(rows[0].category).toBeUndefined();
      expect(rows[1].category).toBe('transport');
    });
  });

  describe('extractTransactionsFromMultipleImages merged flag', () => {
    it("does not copy the model's own wasMerged claim", async () => {
      // Whether an item was deduplicated across photos is decided later, by
      // consolidation and reviewer merges — never taken on the model's word.
      provider.response = {
        text: JSON.stringify([
          { date: '2024-06-01', description: 'A', amount: 5, type: 'expense', currency: 'USD',
            imageIndex: 0, confidence: 0.9, receiptId: 1,
            wasMerged: true, mergedFromImages: [0, 1] },
        ]),
        truncated: false,
      };

      const rows = await provider.extractTransactionsFromMultipleImages(['a', 'b']);

      expect(rows[0].wasMerged).toBeFalse();
      expect(rows[0].mergedFromImages).toEqual([0, 1]);
    });
  });

  describe('the type a model answers', () => {
    // The strict reader (readTransactionType): only the exact string "income"
    // files a row as income. A refund worded any other way, in another casing
    // or as something that is not text at all is an expense, the side every
    // row without an answer already lands on (ADR 0162, ADR 0147).
    const answers: [unknown, 'income' | 'expense'][] = [
      ['income', 'income'],
      ['Income', 'expense'],
      ['INCOME', 'expense'],
      [' income', 'expense'],
      ['refund', 'expense'],
      ['credit', 'expense'],
      ['expense', 'expense'],
      [-1, 'expense'],
      ['', 'expense'],
      [null, 'expense'],
      [undefined, 'expense'],
    ];

    it('files a row as income only when the model answered exactly "income"', async () => {
      provider.response = {
        text: JSON.stringify(answers.map(([type], index) => ({
          date: '2024-06-01', description: `Row ${index}`, amount: 5, type, currency: 'USD',
          imageIndex: 0, confidence: 0.9, receiptId: 1,
        }))),
        truncated: false,
      };

      const rows = await provider.extractTransactionsFromMultipleImages(['img']);

      expect(rows.map(row => row.type)).toEqual(answers.map(([, filed]) => filed));
    });

    it('files a statement row as income only on an exact "income", and never grades it', async () => {
      provider.response = {
        text: JSON.stringify(answers.map(([type], index) => ({
          date: '2024-06-01', description: `Row ${index}`, amount: 5, type, currency: 'USD',
        }))),
        truncated: false,
      };

      const rows = await provider.extractStatementTransactions('img');

      expect(rows.map(row => row.type)).toEqual(answers.map(([, filed]) => filed));
      // A statement's credits are the page's own words, not a model's call on a
      // receipt, so the type is all the reading carries: no grade rides on it.
      for (const row of rows) {
        expect('typeConfidence' in row).withContext(`${row.description} carries no type grade`).toBeFalse();
      }
    });
  });

  describe('extractJson', () => {
    it('strips markdown fences', () => {
      expect(provider.callExtractJson('```json\n{"a":1}\n```')).toBe('{"a":1}');
    });

    it('finds the payload inside surrounding prose', () => {
      expect(provider.callExtractJson('Here you go: [{"a":1}] — hope that helps')).toBe(
        '[{"a":1}]'
      );
    });

    it('returns the trimmed text when there is no JSON at all', () => {
      // Deliberately not a throw: the caller's JSON.parse is what fails, and
      // it fails with the model's own words in the message.
      expect(provider.callExtractJson('  I cannot help with that  ')).toBe(
        'I cannot help with that'
      );
    });
  });

  describe('requestOptions', () => {
    it("carries the caller's signal in the shape every SDK call takes", () => {
      const { signal } = new AbortController();

      const options = provider.callRequestOptions({ signal });

      expect(options).toEqual({ signal });
      expect(options!.signal).toBe(signal);
    });

    it('is undefined without a signal, so the request goes out as it always did', () => {
      expect(provider.callRequestOptions()).toBeUndefined();
      expect(provider.callRequestOptions({})).toBeUndefined();
    });
  });

  describe('postProcessProse', () => {
    it('trims and otherwise returns the answer as given', () => {
      const response = { text: '  ## Spending\nBody.  ', truncated: true };
      for (const promptId of ['spendingSummary', 'financialAdvice', 'patternNarrative'] as const) {
        expect(provider.callPostProcessProse(promptId, response)).toBe('## Spending\nBody.');
      }
    });
  });

  describe('parseReceipt', () => {
    // The receiptParse prompt asks for suggestedCategory but its "use
    // defaults" line names only merchant, currency, date, items and amount —
    // so a receipt whose category the model cannot judge legitimately comes
    // back without the field. It lands on the catalog fallback, which is a
    // real category the form will pre-select rather than a "no suggestion"
    // sentinel; the point of these is that the rest of the receipt survives
    // instead of the whole scan failing over its least consequential field.
    it('falls back to the catalog default when the model names no category', async () => {
      provider.response = {
        text: '{"merchant":"Cafe","amount":4}',
        truncated: false,
      };

      const receipt = await provider.parseReceipt('img');

      expect(receipt.suggestedCategory).toBe(FALLBACK_CATEGORY_ID);
      expect(receipt.merchant).toBe('Cafe');
      expect(provider.lastError()).toBeNull();
    });

    it('falls back when the model answers the category with a list', async () => {
      // Not the same case as an absent field: this one is truthy, so a guard
      // that only tested for a missing value would pass it straight through
      // to suggestedCategory, where the import flow reads it as a category id.
      provider.response = {
        text: '{"merchant":"Cafe","amount":4,"suggestedCategory":["Groceries","Food"]}',
        truncated: false,
      };

      const receipt = await provider.parseReceipt('img');

      expect(receipt.suggestedCategory).toBe(FALLBACK_CATEGORY_ID);
    });

    it('resolves a receipt\'s category name against the shipped catalogue while the account\'s has not loaded', async () => {
      // A photo can be read before the account's listener has answered. The
      // answer is the same name it would have had a moment later, not the
      // catch-all that an empty list leaves nothing else to offer.
      categoryService.categories.and.returnValue([]);
      provider.response = {
        text: '{"merchant":"Cafe","amount":4,"suggestedCategory":"Groceries"}',
        truncated: false,
      };

      const receipt = await provider.parseReceipt('img');

      expect(receipt.suggestedCategory).toBe('food_groceries');
    });

    /**
     * The model answers with a date-only string — the receiptParse prompt pins
     * the format — and `new Date('2026-08-01')` is UTC midnight by language
     * specification. West of UTC that instant is 31 July, so the scan filed
     * into the previous month's budget, comparison and snapshot.
     *
     * Every assertion here reads local parts. Comparing against a Date built
     * the same broken way, as the provider specs used to, holds in every zone
     * and proves nothing.
     */
    describe('dates, asserted through their local parts, never against a Date parsed the same way', () => {
      const today = new Date(2026, 7, 20, 9, 30);

      beforeEach(() => {
        jasmine.clock().install();
        jasmine.clock().mockDate(today);
      });

      afterEach(() => jasmine.clock().uninstall());

      const dateFrom = async (json: string): Promise<Date> => {
        provider.response = { text: json, truncated: false };
        return (await provider.parseReceipt('img')).date;
      };

      it('reads a date-only reply as local midnight, not UTC midnight', async () => {
        const date = await dateFrom('{"merchant":"Cafe","amount":4,"date":"2026-08-01"}');

        expect(date.getFullYear()).toBe(2026);
        expect(date.getMonth()).toBe(7);
        expect(date.getDate()).toBe(1);
        expect(date.getHours()).toBe(0);
      });

      it('falls back to today for a well-shaped date that does not exist', async () => {
        // new Date('2026-02-31') is 3 March in V8. A date the receipt never
        // named is better reported than quietly moved.
        const date = await dateFrom('{"merchant":"Cafe","amount":4,"date":"2026-02-31"}');

        expect(date.getMonth()).toBe(today.getMonth());
        expect(date.getDate()).toBe(today.getDate());
      });

      it('falls back to today for a shape it cannot read at all', async () => {
        // An Invalid Date is truthy, so the form's `|| new Date()` guard never
        // replaced it and the datepicker rendered blank with no error.
        const date = await dateFrom('{"merchant":"Cafe","amount":4,"date":"31/12/2024"}');

        expect(isNaN(date.getTime())).toBeFalse();
        expect(date.getDate()).toBe(today.getDate());
      });

      it('falls back to today when the model names no date', async () => {
        const date = await dateFrom('{"merchant":"Cafe","amount":4}');

        expect(date.getDate()).toBe(today.getDate());
      });

      it('zeroes the date confidence when it falls back to today, whatever the model claimed', async () => {
        provider.response = {
          text: '{"merchant":"Cafe","amount":4,"date":"31/12/2024","dateConfidence":0.95}',
          truncated: false,
        };

        const receipt = await provider.parseReceipt('img');

        expect(receipt.fieldConfidence?.date).toBe(0);
      });

      it('reports {date: 0} rather than staying undefined when the model claimed no confidences at all', async () => {
        // The common case: most answers name no confidence field at all, so
        // `readFieldConfidence` returns undefined and this is the
        // `{ ...undefined, date: 0 }` path — legal, but worth pinning.
        provider.response = {
          text: '{"merchant":"Cafe","amount":4,"date":"31/12/2024"}',
          truncated: false,
        };

        const receipt = await provider.parseReceipt('img');

        expect(receipt.fieldConfidence).toEqual({ date: 0 });
        // The 0 is the provider's own, so it says what it is a grade of.
        expect(receipt.fieldDoubt).toEqual({ date: 'unread' });
      });

      it("keeps the model's date confidence when the date parsed", async () => {
        provider.response = {
          text: '{"merchant":"Cafe","amount":4,"date":"2026-08-01","dateConfidence":0.95}',
          truncated: false,
        };

        const receipt = await provider.parseReceipt('img');

        expect(receipt.fieldConfidence?.date).toBe(0.95);
        expect('fieldDoubt' in receipt).toBeFalse();
      });
    });

    /**
     * Which way the money moved is the model's call (ADR 0162), read strictly
     * (readTransactionType) and never off the sign of the total (ADR 0147). A
     * refund is filed as income and graded under the review bar so it is asked
     * about; a purchase carries no grade at all.
     */
    describe('direction', () => {
      const read = async (json: string) => {
        provider.response = { text: json, truncated: false };
        return provider.parseReceipt('img');
      };

      it('files a receipt the model read as a refund as income, its type graded for review', async () => {
        const receipt = await read(
          '{"merchant":"Cafe","amount":12.5,"date":"2026-08-01","type":"income"}'
        );

        expect(receipt.type).toBe('income');
        expect(receipt.fieldConfidence).toEqual({ type: MODEL_INCOME_GRADE });
      });

      it('reads anything but exactly "income" as a purchase, with no type grade', async () => {
        const answers: unknown[] = [
          'expense', 'Income', 'INCOME', ' income', 'refund', 'credit', -1, true, '', null, undefined,
        ];

        for (const answer of answers) {
          const receipt = await read(JSON.stringify({
            merchant: 'Cafe', amount: 12.5, date: '2026-08-01', type: answer,
          }));

          expect(receipt.type).withContext(`the answer ${JSON.stringify(answer)}`).toBe('expense');
          expect(receipt.fieldConfidence).withContext(`the answer ${JSON.stringify(answer)}`).toBeUndefined();
        }
      });

      it('keeps a refund total a magnitude when the model prints it negative', async () => {
        const receipt = await read(
          '{"merchant":"Cafe","amount":-12.5,"date":"2026-08-01","type":"income"}'
        );

        expect(receipt.amount).toBe(12.5);
        expect(receipt.type).toBe('income');
      });

      it('never reads the direction off the sign of the total', async () => {
        const receipt = await read('{"merchant":"Cafe","amount":-12.5,"date":"2026-08-01"}');

        expect(receipt.type).toBe('expense');
        expect(receipt.amount).toBe(12.5);
        expect(receipt.fieldConfidence).toBeUndefined();
      });

      it('keeps the amount and date grades beside the type grade', async () => {
        const receipt = await read(
          '{"merchant":"Cafe","amount":12.5,"type":"income","amountConfidence":0.9}'
        );

        expect(receipt.fieldConfidence).toEqual({ amount: 0.9, date: 0, type: MODEL_INCOME_GRADE });
      });
    });
  });

  describe('extractTransactionsFromImage', () => {
    it('reads one image as a one-row statement by default', async () => {
      provider.response = {
        text: JSON.stringify([
          { date: '2026-07-01', description: 'CAFE', amount: 4.5, type: 'expense', currency: 'USD' },
        ]),
        truncated: false,
      };

      const rows = await provider.extractTransactionsFromImage('img');

      expect(rows.length).toBe(1);
      // The statement prompt, not a receipt-specific one: Gemini is the only
      // provider that answers this with something else, and it overrides.
      expect(provider.sent).toEqual(['statementTransactions']);
      expect(provider.imagesSent).toEqual([['img']]);
    });

    it('resolves the category a row names against the catalog', async () => {
      provider.response = {
        text: JSON.stringify([
          {
            date: '2026-07-01',
            description: 'SUPERMARKET',
            amount: 20,
            type: 'expense',
            currency: 'USD',
            category: 'Groceries',
          },
        ]),
        truncated: false,
      };

      const rows = await provider.extractStatementTransactions('img');

      // The import flow reads this field as a category id, so the model's own
      // wording must not reach it.
      expect(rows[0].category).toBe('food_groceries');
    });
  });

  describe('extractStatementTransactions dates', () => {
    const today = new Date(2026, 7, 20, 9, 30);

    beforeEach(() => {
      jasmine.clock().install();
      jasmine.clock().mockDate(today);
    });

    afterEach(() => jasmine.clock().uninstall());

    it('a row with no date is dated today at zero confidence', async () => {
      provider.response = {
        text: JSON.stringify([
          { description: 'Row', amount: 5, type: 'expense', currency: 'USD', dateConfidence: 0.9 },
        ]),
        truncated: false,
      };

      const rows = await provider.extractStatementTransactions('img');

      // A missing date is patched with a parseable today-string, which must
      // not ride the model's own dateConfidence past detection.
      expect(rows[0].date).toBe(dayKey(today));
      expect(rows[0].dateConfidence).toBe(0);
      expect(rows[0].dateUnread).toBeTrue();
    });

    it("keeps the model's date confidence when a date was reported", async () => {
      provider.response = {
        text: JSON.stringify([
          { date: '2026-06-01', description: 'Row', amount: 5, type: 'expense', currency: 'USD', dateConfidence: 0.9 },
        ]),
        truncated: false,
      };

      const rows = await provider.extractStatementTransactions('img');

      expect(rows[0].dateConfidence).toBe(0.9);
      expect('dateUnread' in rows[0]).toBeFalse();
    });
  });

  describe('extractTransactionsFromMultipleImages dates', () => {
    const today = new Date(2026, 7, 20, 9, 30);

    beforeEach(() => {
      jasmine.clock().install();
      jasmine.clock().mockDate(today);
    });

    afterEach(() => jasmine.clock().uninstall());

    it('a multi-image row with no date is dated today at zero confidence', async () => {
      provider.response = {
        text: JSON.stringify([
          { description: 'Row', amount: 5, type: 'expense', currency: 'USD', dateConfidence: 0.9 },
        ]),
        truncated: false,
      };

      const rows = await provider.extractTransactionsFromMultipleImages(['img']);

      // A missing date is patched with a parseable today-string, which must
      // not ride the model's own dateConfidence past detection.
      expect(rows[0].date).toBe(dayKey(today));
      expect(rows[0].dateConfidence).toBe(0);
      expect(rows[0].dateUnread).toBeTrue();
    });

    it("keeps the model's date confidence when a date was reported", async () => {
      provider.response = {
        text: JSON.stringify([
          { date: '2026-06-01', description: 'Row', amount: 5, type: 'expense', currency: 'USD', dateConfidence: 0.9 },
        ]),
        truncated: false,
      };

      const rows = await provider.extractTransactionsFromMultipleImages(['img']);

      expect(rows[0].dateConfidence).toBe(0.9);
      expect('dateUnread' in rows[0]).toBeFalse();
    });
  });

  /**
   * An answer that stopped at the output ceiling used to take the whole
   * import down with it, on the parser's own words (#331). What the reader
   * finished is worth keeping; that it did not finish is worth saying.
   */
  describe('a cut-off answer', () => {
    const wholeRow = (description: string) =>
      `{"date":"2026-07-01","description":"${description}","amount":4.5,"type":"expense","currency":"USD","receiptId":1}`;

    it('keeps the rows a multi-image answer finished, and says it was cut off', async () => {
      provider.response = {
        text: `[${wholeRow('MILK')},${wholeRow('BREAD')},{"date":"2026-07-01","descrip`,
        truncated: true,
      };
      const consoleWarn = spyOn(console, 'warn');

      const rows = await provider.extractTransactionsFromMultipleImages(['a', 'b']);

      expect(rows.map(r => r.description)).toEqual(['MILK', 'BREAD']);
      expect(provider.answerIncomplete()).toBeTrue();
      expect(consoleWarn).toHaveBeenCalledOnceWith('[Stub] answer was cut short; kept 2 complete row(s)');
      // Salvage is not failure: the caller gets rows, and nothing is recorded
      // as an error for the wizard to render instead of them.
      expect(provider.lastError()).toBeNull();
    });

    it('leaves the flag down when the answer arrived whole', async () => {
      provider.response = { text: `[${wholeRow('MILK')}]`, truncated: false };

      await provider.extractTransactionsFromMultipleImages(['a']);

      expect(provider.answerIncomplete()).toBeFalse();
    });

    it('clears the flag on the next clean answer', async () => {
      // The flag describes the call just awaited. A salvage on one receipt
      // must not still be reported against the next one.
      const consoleWarn = spyOn(console, 'warn');
      provider.response = { text: `[${wholeRow('MILK')},{"date":"2026`, truncated: true };
      await provider.extractTransactionsFromMultipleImages(['a']);
      expect(provider.answerIncomplete()).toBeTrue();

      provider.response = { text: `[${wholeRow('TEA')}]`, truncated: false };
      await provider.extractTransactionsFromMultipleImages(['a']);

      expect(provider.answerIncomplete()).toBeFalse();
      expect(consoleWarn).withContext('the clean answer says nothing').toHaveBeenCalledOnceWith(
        '[Stub] answer was cut short; kept 1 complete row(s)'
      );
    });

    it('salvages a statement image the same way', async () => {
      provider.response = {
        text: `[${wholeRow('CAFE')},{"date":"2026-07-0`,
        truncated: true,
      };
      const consoleWarn = spyOn(console, 'warn');

      const rows = await provider.extractStatementTransactions('img');

      expect(rows.length).toBe(1);
      expect(provider.answerIncomplete()).toBeTrue();
      expect(consoleWarn).toHaveBeenCalledOnceWith('[Stub] answer was cut short; kept 1 complete row(s)');
    });

    it('throws a classifiable code when nothing survived', async () => {
      provider.response = { text: '[{"date":"2026-07-01","descrip', truncated: true };
      const consoleError = spyOn(console, 'error');

      await expectAsync(provider.extractTransactionsFromMultipleImages(['a'])).toBeRejectedWithError(
        AI_ANSWER_INCOMPLETE
      );
      // A code rather than the parser's sentence, so parseAIError can name it
      // in the user's language instead of quoting the engine.
      expect(provider.lastError()).toBe(AI_ANSWER_INCOMPLETE);
      expect(consoleError).toHaveBeenCalledOnceWith(
        '[Stub] multi-image extraction failed:',
        jasmine.objectContaining({ message: AI_ANSWER_INCOMPLETE })
      );
    });
  });

  /**
   * Where the receipt says it was issued, and only when it says so. An absent
   * `location` slot means nobody read one, so a row must never carry a place
   * the receipt did not print — the map pin and the searchable name are both
   * that string.
   */
  describe('printed location', () => {
    it('carries the address a receipt printed', async () => {
      provider.response = {
        text: '{"merchant":"Cafe","amount":4,"location":"Shibuya 1-2-3"}',
        truncated: false,
      };

      const receipt = await provider.parseReceipt('img');

      expect(receipt.location).toBe('Shibuya 1-2-3');
    });

    it('reports no location when the receipt printed none', async () => {
      provider.response = {
        text: '{"merchant":"Cafe","amount":4,"location":""}',
        truncated: false,
      };

      const receipt = await provider.parseReceipt('img');

      expect(receipt.location).toBeUndefined();
    });

    it('wraps a statement row location into the row slot and leaves it out otherwise', async () => {
      provider.response = {
        text: JSON.stringify([
          { date: '2026-07-01', description: 'CAFE', amount: 4.5, type: 'expense',
            currency: 'USD', merchant: 'Cafe', location: 'Shibuya 1-2-3' },
          { date: '2026-07-01', description: 'SHOP', amount: 9, type: 'expense',
            currency: 'USD', merchant: 'Shop' },
        ]),
        truncated: false,
      };

      const rows = await provider.extractStatementTransactions('img');

      expect(rows[0].location).toEqual({ name: 'Shibuya 1-2-3' });
      expect('location' in rows[1]).toBeFalse();
    });

    it('wraps a multi-image row location the same way', async () => {
      provider.response = {
        text: JSON.stringify([
          { date: '2026-07-01', description: 'A', amount: 5, type: 'expense', currency: 'USD',
            merchant: 'Cafe', location: '渋谷店 東京都渋谷区 1-2-3', imageIndex: 0,
            confidence: 0.9, receiptId: 1 },
          { date: '2026-07-01', description: 'B', amount: 6, type: 'expense', currency: 'USD',
            merchant: 'Cafe', imageIndex: 0, confidence: 0.9, receiptId: 1 },
        ]),
        truncated: false,
      };

      const rows = await provider.extractTransactionsFromMultipleImages(['img']);

      expect(rows[0].location).toEqual({ name: '渋谷店 東京都渋谷区 1-2-3' });
      expect('location' in rows[1]).toBeFalse();
    });

    it('drops a location that is only the merchant name repeated', async () => {
      // The prompt forbids inferring a place from the name. A model that did
      // it anyway has not said where the receipt was issued, and the repeat
      // would be indistinguishable downstream from a branch actually printed.
      provider.response = {
        text: JSON.stringify([
          { date: '2026-07-01', description: 'CAFE', amount: 4.5, type: 'expense',
            currency: 'USD', merchant: 'Cafe Tokyo', location: 'cafe tokyo' },
        ]),
        truncated: false,
      };

      const rows = await provider.extractStatementTransactions('img');

      expect('location' in rows[0]).toBeFalse();
    });

    it('carries the issuing country out of a receipt, and the country onto a row location', async () => {
      provider.response = {
        text: '{"merchant":"Cafe","amount":4,"location":"Shibuya 1-2-3","country":"jp"}',
        truncated: false,
      };
      const receipt = await provider.parseReceipt('img');
      expect(receipt.receiptCountry).toBe('JP');

      provider.response = {
        text: JSON.stringify([
          { date: '2026-07-01', description: 'CAFE', amount: 4.5, type: 'expense',
            currency: 'JPY', merchant: 'Cafe', location: 'Shibuya 1-2-3', country: 'JP' },
          { date: '2026-07-01', description: 'SHOP', amount: 9, type: 'expense',
            currency: 'JPY', merchant: 'Shop', country: 'JP' },
          { date: '2026-07-01', description: 'BAR', amount: 9, type: 'expense',
            currency: 'JPY', merchant: 'Bar', country: 'Japan' },
        ]),
        truncated: false,
      };
      const rows = await provider.extractStatementTransactions('img');
      expect(rows[0].location).toEqual({ name: 'Shibuya 1-2-3', country: 'JP' });
      expect(rows[0].receiptCountry).toBe('JP');
      // No address: since 0068 the country is a location in its own right,
      // and still a mark on the row for the currency ladder to read.
      expect(rows[1].location).toEqual({ country: 'JP' });
      expect(rows[1].receiptCountry).toBe('JP');
      // A name is not a code.
      expect('receiptCountry' in rows[2]).toBeFalse();
    });

    it('carries the country on a multi-image row the same way', async () => {
      provider.response = {
        text: JSON.stringify([
          { date: '2026-07-01', description: 'A', amount: 5, type: 'expense', currency: 'KRW',
            merchant: 'Cafe', imageIndex: 0, confidence: 0.9, receiptId: 1 },
          { date: '2026-07-01', description: 'B', amount: 6, type: 'expense', currency: 'KRW',
            merchant: 'Cafe', imageIndex: 0, confidence: 0.9, receiptId: 1,
            location: '서울 강남구', country: 'KR' },
        ]),
        truncated: false,
      };
      const rows = await provider.extractTransactionsFromMultipleImages(['img']);
      expect('receiptCountry' in rows[0]).toBeFalse();
      expect(rows[1].receiptCountry).toBe('KR');
      expect(rows[1].location).toEqual({ name: '서울 강남구', country: 'KR' });
    });
  });

  describe('translateText', () => {
    const answer = (translation: string, sourceLanguage = 'Japanese') =>
      JSON.stringify({ translation, sourceLanguage });

    it('sends the note and the app language through the registered prompt', async () => {
      provider.response = { text: answer('Rice ball 150'), truncated: false };

      await provider.translateText('おにぎり 150');

      expect(provider.sent).toEqual(['translateNote']);
      expect(provider.renderedSent[0].user).toContain('おにぎり 150');
      expect(provider.renderedSent[0].user).toContain('Respond in English.');
    });

    it('reads the translation and the language it was written in', async () => {
      provider.response = { text: answer('Rice ball 150\nTotal 480'), truncated: false };

      const translated = await provider.translateText('おにぎり 150\n合計 480');

      expect(translated.text).toBe('Rice ball 150\nTotal 480');
      expect(translated.sourceLanguage).toBe('Japanese');
    });

    it('reads a fenced answer', async () => {
      provider.response = {
        text: `\`\`\`json\n${answer('Rice ball 150')}\n\`\`\``,
        truncated: false,
      };

      expect((await provider.translateText('おにぎり 150')).text).toBe('Rice ball 150');
    });

    it('refuses a cut-off answer instead of showing what arrived', async () => {
      // Every other salvage keeps the rows that arrived whole. A translation
      // has no rows: what arrives is a shorter note the reader cannot check
      // against the original, which is a wrong translation rather than a
      // partial one.
      provider.response = { text: answer('Rice ball 150'), truncated: true };

      await expectAsync(provider.translateText('おにぎり 150')).toBeRejectedWithError(
        AI_ANSWER_INCOMPLETE
      );
    });

    it('refuses an answer with no translation in it', async () => {
      provider.response = { text: '{"sourceLanguage":"Japanese"}', truncated: false };

      await expectAsync(provider.translateText('おにぎり 150')).toBeRejectedWithError(
        AI_ANSWER_INCOMPLETE
      );
    });

    it('stops processing whether it answered or threw', async () => {
      provider.response = { text: answer('Rice ball 150'), truncated: false };
      await provider.translateText('おにぎり 150');
      expect(provider.isProcessing()).toBeFalse();

      provider.failWith = new Error('model unavailable');
      await expectAsync(provider.translateText('おにぎり 150')).toBeRejected();
      expect(provider.isProcessing()).toBeFalse();
    });
  });

  describe('translateReceiptImage', () => {
    const answer = (translation: string, sourceLanguage = 'Japanese') =>
      JSON.stringify({ translation, sourceLanguage });

    it('asserts the vision transport, then sends the one image', async () => {
      provider.response = { text: answer('Rice ball 150'), truncated: false };

      await provider.translateReceiptImage('img');

      expect(provider.visionAsserted).toEqual(['translateReceiptImage']);
      expect(provider.sent).toEqual(['translateReceiptImage']);
      expect(provider.imagesSent).toEqual([['img']]);
    });

    it('reads the translation and the language it was printed in', async () => {
      provider.response = { text: answer('Rice ball 150\nTotal 480'), truncated: false };

      const translated = await provider.translateReceiptImage('img');

      expect(translated.text).toBe('Rice ball 150\nTotal 480');
      expect(translated.sourceLanguage).toBe('Japanese');
    });

    it('refuses a cut-off answer instead of showing what arrived', async () => {
      provider.response = { text: answer('Rice ball 150'), truncated: true };

      await expectAsync(provider.translateReceiptImage('img')).toBeRejectedWithError(
        AI_ANSWER_INCOMPLETE
      );
    });

    it('refuses an answer with no translation in it', async () => {
      provider.response = { text: '{"sourceLanguage":"Japanese"}', truncated: false };

      await expectAsync(provider.translateReceiptImage('img')).toBeRejectedWithError(
        AI_ANSWER_INCOMPLETE
      );
    });
  });
});
