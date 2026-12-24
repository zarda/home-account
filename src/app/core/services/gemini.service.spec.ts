import { TestBed } from '@angular/core/testing';
import { GeminiService } from './gemini.service';
import { isRateLimitMessage } from './llm-provider.interface';
import { CategoryService } from './category.service';
import { CurrencyService } from './currency.service';
import { TranslationService, SupportedLocale } from './translation.service';
import { Category, Transaction, MonthlyTotal, Budget, currencyDecimalPlaces } from '../../models';
import { createTransaction, createCategory } from './testing/test-data';
import { environment } from '../../../environments/environment';
import { DEFAULT_TEXT_MODEL, DEFAULT_VISION_MODEL } from '../config/ai-models';
import { MODEL_INCOME_GRADE } from '../utils/receipt-extraction.utils';
import { defaultCategories } from '../utils/category-merge.utils';

/**
 * A fake generative model that records the request it was called with and
 * returns a caller-supplied response. Keeps every test fully offline — no
 * real @google/generative-ai network traffic is ever generated.
 */
interface FakeModel {
  generateContent: jasmine.Spy;
}

function makeResult(text: string, finishReason?: string) {
  return {
    response: {
      text: () => text,
      candidates: finishReason
        ? [{ finishReason }]
        : [{ finishReason: 'STOP' }],
    },
  };
}

/**
 * The two sides of the `includes('gemma')` branch this service filters its
 * responses on. Several suites below only need "a model on this side of that
 * branch", and naming them says so — a bare model id reads as though the
 * version mattered, and left every retirement to be chased through eight call
 * sites.
 *
 * The Gemma id stays a literal because the branch matches that substring. The
 * other side only has to avoid it, so it tracks the catalog; ai-models.spec.ts
 * asserts no default is ever a Gemma model, which is what keeps that true.
 */
const GEMMA_MODEL = 'gemma-4-26b-a4b-it';
const GEMMA_VISION_MODEL = 'gemma-4-31b-it';
const NON_GEMMA_MODEL = DEFAULT_TEXT_MODEL;

describe('GeminiService', () => {
  let service: GeminiService;
  let categoryService: jasmine.SpyObj<CategoryService>;
  let currencyService: jasmine.SpyObj<CurrencyService>;
  let translationService: jasmine.SpyObj<TranslationService>;

  let textModel: FakeModel;
  let visionModel: FakeModel;
  let consoleWarnSpy: jasmine.Spy;

  const env = environment as { geminiApiKey?: string };
  let savedGeminiApiKey: string | undefined;
  let hadGeminiApiKey = false;

  beforeAll(() => {
    hadGeminiApiKey = 'geminiApiKey' in env;
    savedGeminiApiKey = env.geminiApiKey;
    delete env.geminiApiKey;
  });

  afterAll(() => {
    if (hadGeminiApiKey) {
      env.geminiApiKey = savedGeminiApiKey;
    }
  });

  const categories: Category[] = [
    createCategory({ id: 'food_groceries', name: 'Groceries', type: 'expense' }),
    createCategory({ id: 'food_restaurants', name: 'Restaurants', type: 'expense' }),
    createCategory({ id: 'transport_fuelAndGas', name: 'Fuel & Gas', type: 'expense' }),
    createCategory({ id: 'inactive_cat', name: 'Inactive', type: 'expense', isActive: false }),
    createCategory({ id: 'child_cat', name: 'Child', type: 'expense', parentId: 'food_groceries' }),
  ];

  /** Inject fake spy models so generateContent never hits the network. */
  function installFakeModels(s: GeminiService): { text: FakeModel; vision: FakeModel } {
    const text: FakeModel = { generateContent: jasmine.createSpy('textGenerate') };
    const vision: FakeModel = { generateContent: jasmine.createSpy('visionGenerate') };
    const internal = s as unknown as {
      genAI: unknown;
      textModel: FakeModel | null;
      visionModel: FakeModel | null;
    };
    internal.genAI = {};
    internal.textModel = text;
    internal.visionModel = vision;
    return { text, vision };
  }

  beforeEach(() => {
    categoryService = jasmine.createSpyObj<CategoryService>('CategoryService', [
      'categories',
      'categoriesOrDefaults',
    ]);
    categoryService.categories.and.returnValue(categories);
    categoryService.categoriesOrDefaults.and.callFake(() => {
      const list = categoryService.categories();
      return list.length ? list : defaultCategories();
    });

    currencyService = jasmine.createSpyObj<CurrencyService>('CurrencyService', [
      'convert',
      'formatAmount',
      'amountInBase',
    ]);
    currencyService.formatAmount.and.callFake(
      (amount: number, code: string) => amount.toFixed(currencyDecimalPlaces(code)));
    currencyService.convert.and.callFake((amount: number) => amount);
    currencyService.amountInBase.and.callFake(
      (t: { amount: number; amountInBaseCurrency?: number }) => t.amountInBaseCurrency ?? t.amount
    );

    translationService = jasmine.createSpyObj<TranslationService>(
      'TranslationService',
      ['t', 'currentLocale']
    );
    translationService.t.and.callFake((key: string) => key);
    translationService.currentLocale.and.returnValue('en');

    TestBed.configureTestingModule({
      providers: [
        GeminiService,
        { provide: CategoryService, useValue: categoryService },
        { provide: CurrencyService, useValue: currencyService },
        { provide: TranslationService, useValue: translationService },
      ],
    });

    consoleWarnSpy = spyOn(console, 'warn');
    service = TestBed.inject(GeminiService);
    const fakes = installFakeModels(service);
    textModel = fakes.text;
    visionModel = fakes.vision;
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });

  it('says nothing at construction without a key', () => {
    expect(consoleWarnSpy)
      .withContext('the spy is attached before inject: the no-key check runs synchronously in the constructor')
      .not.toHaveBeenCalled();
  });

  describe('isRateLimitMessage', () => {
    it('returns true for known rate-limit phrasings', () => {
      expect(isRateLimitMessage('Error 429: too much')).toBeTrue();
      expect(isRateLimitMessage('RESOURCE_EXHAUSTED')).toBeTrue();
      expect(isRateLimitMessage('hit the rate limit')).toBeTrue();
      expect(isRateLimitMessage('quota exceeded for project')).toBeTrue();
      expect(isRateLimitMessage('Too Many Requests')).toBeTrue();
    });

    it('returns false for unrelated errors', () => {
      expect(isRateLimitMessage('network unreachable')).toBeFalse();
      expect(isRateLimitMessage('')).toBeFalse();
    });
  });

  describe('initialization', () => {
    it('isAvailable reflects whether a client and text model exist', () => {
      expect(service.isAvailable()).toBeTrue();
      const internal = service as unknown as { genAI: unknown; textModel: unknown };
      internal.textModel = null;
      expect(service.isAvailable()).toBeFalse();
      internal.genAI = null;
      expect(service.isAvailable()).toBeFalse();
    });

    it('does not initialize when no API key is provided', async () => {
      const fresh = TestBed.inject(GeminiService);
      await fresh.reinitialize(undefined);
      expect(fresh.isAvailable()).toBeFalse();
      expect(fresh.isAvailableSignal()).toBeFalse();
    });

    it('treats an unresolved ${...} placeholder key as missing', async () => {
      await service.reinitialize('${GEMINI_API_KEY}');
      expect(service.isAvailable()).toBeFalse();
    });

    describe('with an environment key present', () => {
      beforeEach(() => { env.geminiApiKey = 'env-key-from-build'; });
      afterEach(() => { delete env.geminiApiKey; });

      it('clear() leaves the client unavailable despite the environment key', async () => {
        await service.reinitialize('account-key');
        expect(service.isAvailable()).toBeTrue();

        service.clear();

        expect(service.isAvailable()).toBeFalse();
        expect(service.isAvailableSignal()).toBeFalse();
      });

      it('reinitialize with no key still falls back to the environment key', async () => {
        service.clear();

        await service.reinitialize(undefined);

        expect(service.isAvailable()).toBeTrue();
      });
    });

    it('initializes a real client when given a key (offline, no network)', async () => {
      await service.reinitialize('fake-api-key-123');
      expect(service.isAvailable()).toBeTrue();
      expect(service.isAvailableSignal()).toBeTrue();
    });

    it('loads its SDK through the loadSdk seam and arms the key it was given', async () => {
      const keys: string[] = [];
      const model = { generateContent: jasmine.createSpy('generateContent') };
      class FakeGoogleGenerativeAI {
        constructor(key: string) { keys.push(key); }
        getGenerativeModel(): typeof model { return model; }
      }
      const loadSpy = spyOn(
        service as unknown as { loadSdk: () => Promise<unknown> },
        'loadSdk'
      ).and.resolveTo({ GoogleGenerativeAI: FakeGoogleGenerativeAI });

      await service.reinitialize('k');

      expect(loadSpy).toHaveBeenCalledTimes(1);
      expect(keys).toEqual(['k']);
      const internal = service as unknown as { currentApiKey: string | null; textModel: unknown };
      expect(internal.currentApiKey).toBe('k');
      expect(internal.textModel).toBe(model);
      expect(service.isAvailable()).toBeTrue();
      expect(service.isAvailableSignal()).toBeTrue();
    });

    it('switches models when the same key is reused with new model ids', async () => {
      await service.reinitialize('same-key');
      const internal = service as unknown as { textModel: { model?: unknown } };
      const firstModel = internal.textModel;
      await service.reinitialize('same-key', GEMMA_MODEL, GEMMA_VISION_MODEL);
      expect(service.isAvailable()).toBeTrue();
      expect(internal.textModel).not.toBe(firstModel);
    });

    it('keeps the same models when the same key and model ids are reused', async () => {
      await service.reinitialize('same-key-2', DEFAULT_TEXT_MODEL, DEFAULT_VISION_MODEL);
      const internal = service as unknown as { textModel: unknown };
      const firstModel = internal.textModel;
      await service.reinitialize('same-key-2', DEFAULT_TEXT_MODEL, DEFAULT_VISION_MODEL);
      expect(internal.textModel).toBe(firstModel);
    });

    it('only switches models, not the client, when the same key is reused', async () => {
      await service.reinitialize('key-stable');
      const internal = service as unknown as { genAI: unknown };
      const client = internal.genAI;
      await service.reinitialize('key-stable', GEMMA_MODEL);
      expect(internal.genAI).toBe(client);
    });

    it('initializes and switches models without narrating either', async () => {
      const logSpy = spyOn(console, 'log');

      await service.reinitialize('quiet-key');
      await service.reinitialize('quiet-key', GEMMA_MODEL, GEMMA_VISION_MODEL);

      expect(service.isAvailable()).toBeTrue();
      expect(logSpy).not.toHaveBeenCalled();
    });
  });

  describe('an arm superseded while its SDK loads', () => {
    afterEach(() => { delete env.geminiApiKey; });

    /** An SDK import the case holds open, then lands or fails when it chooses. */
    function holdImport(): { promise: Promise<unknown>; land(module: unknown): void; fail(error: Error): void } {
      let land!: (module: unknown) => void;
      let fail!: (error: Error) => void;
      const promise = new Promise<unknown>((resolve, reject) => {
        land = resolve;
        fail = reject;
      });
      return { promise, land, fail };
    }

    /** The seam's fake module; each client records the key it was built with. */
    function fakeSdk(): { sdk: unknown; keys: string[] } {
      const keys: string[] = [];
      const model = { generateContent: jasmine.createSpy('generateContent') };
      class FakeGoogleGenerativeAI {
        readonly apiKey: string;
        constructor(key: string) {
          this.apiKey = key;
          keys.push(key);
        }
        getGenerativeModel(): typeof model { return model; }
      }
      return { sdk: { GoogleGenerativeAI: FakeGoogleGenerativeAI }, keys };
    }

    const internals = (s: GeminiService) =>
      s as unknown as { genAI: { apiKey?: string } | null; currentApiKey: string | null };

    function spyLoadSdk(): jasmine.Spy {
      return spyOn(service as unknown as { loadSdk: () => Promise<unknown> }, 'loadSdk');
    }

    it('a clear() while the import is in flight leaves Gemini down', async () => {
      const errorSpy = spyOn(console, 'error');
      const { sdk, keys } = fakeSdk();
      const held = holdImport();
      const loadSpy = spyLoadSdk().and.returnValue(held.promise);

      const arming = service.reinitialize('gem-a');
      try {
        service.clear();
      } finally {
        held.land(sdk);
      }
      await arming;

      expect(loadSpy).toHaveBeenCalledTimes(1);
      expect(service.isAvailable()).toBeFalse();
      expect(service.isAvailableSignal()).toBeFalse();
      expect(service.capabilities.vision).toBeFalse();
      expect(internals(service).currentApiKey).toBeNull();
      expect(errorSpy).not.toHaveBeenCalled();

      await service.reinitialize('gem-a');
      expect(keys).toEqual(['gem-a']);
      expect(service.isAvailable()).toBeTrue();
    });

    it('the later key wins when the earlier import lands last', async () => {
      const { sdk, keys } = fakeSdk();
      const heldA = holdImport();
      const heldB = holdImport();
      spyLoadSdk().and.returnValues(heldA.promise, heldB.promise);

      const armingA = service.reinitialize('gem-a');
      const armingB = service.reinitialize('gem-b');
      try {
        heldB.land(sdk);
        await armingB;
        heldA.land(sdk);
        await armingA;
      } finally {
        heldA.land(sdk);
        heldB.land(sdk);
      }

      expect(keys).withContext('clients built').toEqual(['gem-b']);
      expect(internals(service).genAI?.apiKey).toBe('gem-b');
      expect(internals(service).currentApiKey).toBe('gem-b');
      expect(service.isAvailable()).toBeTrue();
      expect(service.isAvailableSignal()).toBeTrue();
      expect(service.capabilities.vision).toBeTrue();
    });

    it('a superseded import that fails touches nothing and logs nothing', async () => {
      const errorSpy = spyOn(console, 'error');
      const { sdk } = fakeSdk();
      const heldA = holdImport();
      spyLoadSdk().and.returnValues(heldA.promise, Promise.resolve(sdk));

      const armingA = service.reinitialize('gem-a');
      try {
        await service.reinitialize('gem-b');
        expect(internals(service).currentApiKey).withContext('armed before the failure').toBe('gem-b');
        heldA.fail(new Error('chunk load failed'));
        await armingA;
      } finally {
        heldA.land(sdk);
      }

      expect(internals(service).genAI?.apiKey).toBe('gem-b');
      expect(internals(service).currentApiKey).toBe('gem-b');
      expect(service.isAvailable()).toBeTrue();
      expect(service.isAvailableSignal()).toBeTrue();
      expect(service.capabilities.vision).toBeTrue();
      expect(errorSpy).not.toHaveBeenCalled();
    });

    it("a clear() while the constructor's environment arm loads leaves the instance down", async () => {
      env.geminiApiKey = 'env-key-from-build';
      const { sdk } = fakeSdk();
      const held = holdImport();
      const loadSdkSpy = spyOn(
        GeminiService.prototype as unknown as { loadSdk(): Promise<unknown> },
        'loadSdk'
      ).and.returnValue(held.promise);
      const errorSpy = spyOn(console, 'error');

      const fresh = TestBed.runInInjectionContext(() => new GeminiService());
      try {
        fresh.clear();
      } finally {
        held.land(sdk);
      }
      await new Promise(resolve => setTimeout(resolve, 0));

      expect(loadSdkSpy)
        .withContext("a fresh instance's constructor arm: the suite's own was built with the key blanked, its arm long finished")
        .toHaveBeenCalledTimes(1);
      expect(fresh.isAvailable()).toBeFalse();
      expect(fresh.isAvailableSignal()).toBeFalse();
      expect(fresh.capabilities.vision).toBeFalse();
      expect(internals(fresh).currentApiKey).toBeNull();
      expect(errorSpy).not.toHaveBeenCalled();
    });
  });

  describe('parseReceipt', () => {
    it('throws when no model is available', async () => {
      const internal = service as unknown as { textModel: unknown; visionModel: unknown };
      internal.textModel = null;
      internal.visionModel = null;
      await expectAsync(service.parseReceipt('data:image/jpeg;base64,abc'))
        .toBeRejectedWithError('Gemini model not available');
    });

    it('parses a receipt and maps the suggested category', async () => {
      textModel.generateContent.and.resolveTo(makeResult(JSON.stringify({
        merchant: 'Store A',
        amount: 42.5,
        currency: 'EUR',
        date: '2024-03-01',
        items: [{ name: 'Milk', amount: 2.5 }],
        receiptDetails: 'Milk 2.5',
        suggestedCategory: 'Groceries',
      })));

      const result = await service.parseReceipt('data:image/jpeg;base64,abc123');

      expect(result.merchant).toBe('Store A');
      expect(result.amount).toBe(42.5);
      expect(result.currency).toBe('EUR');
      expect(result.date).toEqual(new Date(2024, 2, 1));
      expect(result.suggestedCategory).toBe('food_groceries');
      expect(result.confidence).toBe(0.85);
      expect(service.isProcessing()).toBeFalse();
      const sent = textModel.generateContent.calls.mostRecent().args[0];
      expect(sent.contents[0].parts[1].inlineData.data)
        .withContext('the data: prefix stripped before sending')
        .toBe('abc123');
    });

    it('strips an octet-stream data URL prefix before sending', async () => {
      textModel.generateContent.and.resolveTo(makeResult(JSON.stringify({
        suggestedCategory: 'Groceries',
      })));

      await service.parseReceipt('data:application/octet-stream;base64,abc123');

      const sent = textModel.generateContent.calls.mostRecent().args[0];
      expect(sent.contents[0].parts[1].inlineData.data)
        .withContext('a prefix of any media type stripped: one anchored on data:image/ would send the whole URL as the payload')
        .toBe('abc123');
    });

    it('applies defaults for missing fields and lower confidence', async () => {
      textModel.generateContent.and.resolveTo(makeResult(JSON.stringify({
        suggestedCategory: 'Groceries',
      })));

      const result = await service.parseReceipt('abc');
      expect(result.merchant).toBe('Unknown');
      expect(result.amount).toBe(0);
      expect(result.currency).toBe('');
      expect(result.date instanceof Date).toBeTrue();
      expect(result.items).toEqual([]);
      expect(result.confidence).toBe(0.5);
    });

    it('falls back to the vision model on a rate-limit error', async () => {
      textModel.generateContent.and.rejectWith(new Error('429 rate limit'));
      visionModel.generateContent.and.resolveTo(makeResult(JSON.stringify({
        merchant: 'Fallback Store',
        amount: 10,
        currency: 'USD',
        suggestedCategory: 'Restaurants',
      })));

      const result = await service.parseReceipt('abc');
      expect(result.merchant).toBe('Fallback Store');
      expect(visionModel.generateContent).toHaveBeenCalled();
    });

    it('does not fall back on a non-rate-limit error and rethrows', async () => {
      textModel.generateContent.and.rejectWith(new Error('invalid request'));
      await expectAsync(service.parseReceipt('abc')).toBeRejectedWithError('invalid request');
      expect(visionModel.generateContent).not.toHaveBeenCalled();
      expect(service.lastError()).toBe('invalid request');
    });

    it('rethrows a non-Error rejection with an Unknown error message', async () => {
      const internal = service as unknown as { textModel: unknown; visionModel: unknown };
      internal.visionModel = null;
      textModel.generateContent.and.callFake(() => Promise.reject('weird'));
      await expectAsync(service.parseReceipt('abc')).toBeRejected();
      expect(service.lastError()).toBe('Unknown error');
    });

    it("hands the caller's signal to generateContent as its options", async () => {
      textModel.generateContent.and.resolveTo(makeResult(JSON.stringify({
        suggestedCategory: 'Groceries',
      })));
      const { signal } = new AbortController();

      await service.parseReceipt('abc', { signal });

      const options = textModel.generateContent.calls.mostRecent().args[1];
      expect(options).toEqual({ signal });
      expect(options.signal).toBe(signal);
    });

    it('passes generateContent no options when there is no signal', async () => {
      textModel.generateContent.and.resolveTo(makeResult(JSON.stringify({
        suggestedCategory: 'Groceries',
      })));

      await service.parseReceipt('abc');

      expect(textModel.generateContent.calls.mostRecent().args[1]).toBeUndefined();
    });
  });

  describe('parseReceipt receiptCount', () => {
    it('maps a reported multi-receipt count and defaults a missing one to 1', async () => {
      textModel.generateContent.and.resolveTo(makeResult(JSON.stringify({
        merchant: 'Store A', amount: 10, currency: 'USD', date: '2026-07-01',
        suggestedCategory: 'Groceries', receiptCount: 3,
      })));
      expect((await service.parseReceipt('AAA')).receiptCount).toBe(3);

      textModel.generateContent.and.resolveTo(makeResult(JSON.stringify({
        merchant: 'Store B', amount: 5, currency: 'USD', date: '2026-07-01',
        suggestedCategory: 'Groceries',
      })));
      expect((await service.parseReceipt('AAA')).receiptCount).toBe(1);
    });
  });

  describe('extractTransactionsFromMultipleImages (single image)', () => {
    it('normalizes a missing receiptId to 1 and keeps explicit ids', async () => {
      visionModel.generateContent.and.resolveTo(makeResult(JSON.stringify([
        { date: '2026-07-01', description: 'Coffee', amount: 3.5, type: 'expense', currency: 'USD', confidence: 0.9 },
        { date: '2026-07-01', description: 'Bread', amount: 2, type: 'expense', currency: 'USD', confidence: 0.9, receiptId: 2 },
      ])));

      const result = await service.extractTransactionsFromMultipleImages(['AAA']);

      expect(result.length).toBe(2);
      expect(result[0].receiptId).toBe(1);
      expect(result[1].receiptId).toBe(2);
      expect(result[0].imageIndex).toBe(0);
    });

    it('carries a printed location onto the row that reported it', async () => {
      visionModel.generateContent.and.resolveTo(makeResult(JSON.stringify([
        { date: '2026-07-01', description: 'Coffee', amount: 3.5, type: 'expense', currency: 'USD',
          confidence: 0.9, merchant: 'Cafe' },
        { date: '2026-07-01', description: 'Bread', amount: 2, type: 'expense', currency: 'USD',
          confidence: 0.9, merchant: 'Cafe', location: 'Shibuya 1-2-3' },
      ])));

      const result = await service.extractTransactionsFromMultipleImages(['AAA']);

      expect('location' in result[0]).toBeFalse();
      expect(result[1].location).toEqual({ name: 'Shibuya 1-2-3' });
    });

    it('carries the issuing country onto the row that reported it', async () => {
      visionModel.generateContent.and.resolveTo(makeResult(JSON.stringify([
        { date: '2026-07-01', description: 'Coffee', amount: 3.5, type: 'expense', currency: 'USD',
          confidence: 0.9, merchant: 'Cafe' },
        { date: '2026-07-01', description: 'Bread', amount: 2, type: 'expense', currency: 'USD',
          confidence: 0.9, merchant: 'Cafe', location: 'Shibuya 1-2-3', country: 'JP' },
      ])));

      const result = await service.extractTransactionsFromMultipleImages(['AAA']);

      expect('receiptCountry' in result[0]).toBeFalse();
      expect(result[1].receiptCountry).toBe('JP');
      expect(result[1].location).toEqual({ name: 'Shibuya 1-2-3', country: 'JP' });
    });

    it('files a row as income only when the model answered exactly "income"', async () => {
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
      visionModel.generateContent.and.resolveTo(makeResult(JSON.stringify(
        answers.map(([type], index) => ({
          date: '2026-07-01', description: `Row ${index}`, amount: 3.5, type, currency: 'USD', confidence: 0.9,
        }))
      )));

      const result = await service.extractTransactionsFromMultipleImages(['AAA']);

      expect(result.map(row => row.type)).toEqual(answers.map(([, filed]) => filed));
    });

    it('tells the model a single photo may contain several receipts', async () => {
      visionModel.generateContent.and.resolveTo(makeResult('[]'));
      await service.extractTransactionsFromMultipleImages(['AAA']);

      const sent = JSON.stringify(visionModel.generateContent.calls.mostRecent().args[0]);
      expect(sent).toContain('MORE THAN ONE receipt');
      expect(sent).toContain('receiptId');
    });
  });

  describe('suggestCategory', () => {
    it('throws when the text model is not available', async () => {
      (service as unknown as { textModel: unknown }).textModel = null;
      await expectAsync(service.suggestCategory('coffee', categories))
        .toBeRejectedWithError('Gemini text model not available');
    });

    it('returns a valid category id suggested by the model', async () => {
      textModel.generateContent.and.resolveTo(makeResult('food_groceries'));
      const id = await service.suggestCategory('milk and bread', categories);
      expect(id).toBe('food_groceries');
      expect(service.isProcessing()).toBeFalse();
    });

    it('falls back to other_expense when the suggested id is unknown', async () => {
      textModel.generateContent.and.resolveTo(makeResult('not_a_real_id'));
      const id = await service.suggestCategory('mystery', categories);
      expect(id).toBe('other_expense');
    });

    it('returns other_expense on error', async () => {
      textModel.generateContent.and.rejectWith(new Error('boom'));
      const id = await service.suggestCategory('x', categories);
      expect(id).toBe('other_expense');
    });
  });

  describe('categorizeTransactions', () => {
    it('throws when the text model is not available', async () => {
      (service as unknown as { textModel: unknown }).textModel = null;
      await expectAsync(service.categorizeTransactions([]))
        .toBeRejectedWithError('Gemini text model not available');
    });

    it('maps categorizations back onto transactions', async () => {
      textModel.generateContent.and.resolveTo(makeResult(JSON.stringify([
        { index: 0, categoryId: 'food_groceries' },
      ])));

      const txns = [
        { description: 'Milk', amount: 3, date: new Date() },
        { description: 'Unknown thing', amount: 9, date: new Date() },
      ];
      const result = await service.categorizeTransactions(txns);

      expect(result[0].suggestedCategoryId).toBe('food_groceries');
      expect(result[0].confidence).toBe(0.8);
      expect(result[1].suggestedCategoryId).toBe('other_expense');
      expect(result[1].confidence).toBe(0.3);
    });

    it('passes a model-reported confidence from 0 to 1 through, and gives 0.8 to one off that scale', async () => {
      textModel.generateContent.and.resolveTo(makeResult(JSON.stringify([
        { index: 0, categoryId: 'food_groceries', confidence: 0.55 },
        { index: 1, categoryId: 'food_restaurants', confidence: 1.7 },
      ])));

      const txns = [
        { description: 'Milk', amount: 3, date: new Date() },
        { description: 'Dinner', amount: 40, date: new Date() },
      ];
      const result = await service.categorizeTransactions(txns);

      expect(result[0].confidence).toBe(0.55);
      expect(result[1].confidence).toBe(0.8);
    });

    it('reads a confidence off the 0 to 1 scale as no number', async () => {
      textModel.generateContent.and.resolveTo(makeResult(JSON.stringify([
        { index: 0, categoryId: 'food_groceries', confidence: 72 },
        { index: 1, categoryId: 'food_restaurants', confidence: 1.7 },
      ])));

      const result = await service.categorizeTransactions([
        { description: 'Milk', amount: 3, date: new Date() },
        { description: 'Dinner', amount: 40, date: new Date() },
      ]);

      expect(result.map(r => [r.confidence, r.categorySource])).toEqual([[0.8, 'model'], [0.8, 'model']]);
    });

    it('coerces a category ID missing from the catalog to other_expense', async () => {
      textModel.generateContent.and.resolveTo(makeResult(JSON.stringify([
        { index: 0, categoryId: 'dining_out', confidence: 0.9 },
      ])));

      const txns = [{ description: 'Dinner', amount: 40, date: new Date() }];
      const result = await service.categorizeTransactions(txns);

      expect(result[0].suggestedCategoryId).toBe('other_expense');
      expect(result[0].confidence).toBe(0.3);
    });

    it('accepts a sub-category as the chosen target', async () => {
      textModel.generateContent.and.resolveTo(makeResult(JSON.stringify([
        { index: 0, categoryId: 'child_cat', confidence: 0.85 },
      ])));

      const txns = [{ description: 'Something specific', amount: 5, date: new Date() }];
      const result = await service.categorizeTransactions(txns);

      expect(result[0].suggestedCategoryId).toBe('child_cat');
      expect(result[0].confidence).toBe(0.85);
    });

    it('offers sub-categories and asks for confidence in the prompt', async () => {
      textModel.generateContent.and.resolveTo(makeResult('[]'));

      await service.categorizeTransactions([
        { description: 'Milk', amount: 3, date: new Date() },
      ]);

      const request = textModel.generateContent.calls.mostRecent().args[0] as {
        contents: { parts: { text: string }[] }[];
      };
      const prompt = request.contents[0].parts[0].text;
      expect(prompt).toContain('child_cat: Groceries / Child');
      expect(prompt).toContain('"confidence"');
      expect(prompt).not.toContain('inactive_cat');
    });

    it('returns defaults for every transaction on error', async () => {
      textModel.generateContent.and.rejectWith(new Error('boom'));
      const txns = [{ description: 'A', amount: 1, date: new Date() }];
      const result = await service.categorizeTransactions(txns);
      expect(result[0].suggestedCategoryId).toBe('other_expense');
      expect(result[0].confidence).toBe(0.1);
    });
  });

  describe('interpretSearchQuery', () => {
    const context = {
      today: '2026-07-24',
      baseCurrency: 'USD',
      categories: [{ id: 'food_groceries', name: 'Groceries', type: 'expense' as const }],
      goals: [],
      budgets: [],
    };

    it('throws when the text model is not available', async () => {
      (service as unknown as { textModel: unknown }).textModel = null;
      await expectAsync(service.interpretSearchQuery('coffee', context))
        .toBeRejectedWithError('Gemini text model not available');
    });

    it('parses a fenced model response into a validated intent', async () => {
      textModel.generateContent.and.resolveTo(makeResult(
        '```json\n{"kind":"filter","filters":{"categoryId":"food_groceries","startDate":"2026-06-01"}}\n```'));

      const intent = await service.interpretSearchQuery('groceries in june', context);

      expect(intent.kind).toBe('filter');
      expect(intent.filters.categoryId).toBe('food_groceries');
      expect(intent.filters.startDate).toEqual(new Date(2026, 5, 1));
      const request = textModel.generateContent.calls.mostRecent().args[0] as {
        contents: { parts: { text: string }[] }[];
      };
      expect(request.contents[0].parts[0].text).toContain('"groceries in june"');
    });

    it('rejects when the response is not usable JSON', async () => {
      textModel.generateContent.and.resolveTo(makeResult('cannot help with that'));
      await expectAsync(service.interpretSearchQuery('x', context)).toBeRejected();
    });
  });

  describe('generateSpendingSummary', () => {
    const txns: Transaction[] = [
      createTransaction({ type: 'expense', amount: 100, currency: 'USD', categoryId: 'food_groceries', description: 'Big shop' }),
      createTransaction({ type: 'expense', amount: 50, currency: 'USD', categoryId: 'food_restaurants', description: 'Dinner' }),
      createTransaction({ type: 'income', amount: 1000, currency: 'USD', categoryId: 'employment_salary', description: 'Pay' }),
    ];

    it('throws when the text model is not available', async () => {
      (service as unknown as { textModel: unknown }).textModel = null;
      await expectAsync(service.generateSpendingSummary(txns, 'June', 'USD'))
        .toBeRejectedWithError('Gemini text model not available');
    });

    it('generates a summary from transactions', async () => {
      textModel.generateContent.and.resolveTo(makeResult('## Spending Pattern\nYou spent a lot.'));
      const result = await service.generateSpendingSummary(txns, 'June 2024', 'USD');
      expect(result).toContain('Spending Pattern');
      expect(service.isProcessing()).toBeFalse();
    });

    it('includes historical, budget and RAG sections when provided', async () => {
      textModel.generateContent.and.resolveTo(makeResult('## Spending Pattern\nDetails here.'));
      const budgets: Budget[] = [{
        id: 'b1', userId: 'u', categoryId: 'food_groceries', name: 'Groceries Budget',
        amount: 80, currency: 'USD', period: 'monthly',
        startDate: { toDate: () => new Date() } as unknown as Budget['startDate'],
        spent: 0, isActive: true, alertThreshold: 80,
        createdAt: { toDate: () => new Date() } as unknown as Budget['createdAt'],
        updatedAt: { toDate: () => new Date() } as unknown as Budget['updatedAt'],
      }];
      await service.generateSpendingSummary(
        txns, 'June', 'USD',
        { income: 800, expense: 120 },
        budgets,
        [],
        'Notable: a big grocery run'
      );
      const prompt = textModel.generateContent.calls.mostRecent().args[0].contents[0].parts[0].text;
      expect(prompt).toContain('Previous period comparison');
      expect(prompt).toContain('Active budgets status');
      expect(prompt).toContain('Notable activity');
    });

    it('handles zero previous-period values without dividing by zero', async () => {
      textModel.generateContent.and.resolveTo(makeResult('## Spending Pattern\nText.'));
      await service.generateSpendingSummary(
        txns, 'June', 'USD',
        { income: 0, expense: 0 }
      );
      const prompt = textModel.generateContent.calls.mostRecent().args[0].contents[0].parts[0].text;
      expect(prompt).not.toContain('Previous period comparison');
    });

    it('uses N/A for change when a previous value is zero', async () => {
      textModel.generateContent.and.resolveTo(makeResult('## Spending Pattern\nText.'));
      await service.generateSpendingSummary(
        txns, 'June', 'USD',
        { income: 0, expense: 100 }
      );
      const prompt = textModel.generateContent.calls.mostRecent().args[0].contents[0].parts[0].text;
      expect(prompt).toContain('Income change: N/A%');
    });

    it('writes whole amounts for zero-decimal base currencies', async () => {
      textModel.generateContent.and.resolveTo(makeResult('## Spending Pattern\nText.'));
      await service.generateSpendingSummary(txns, 'June', 'JPY');
      const prompt = textModel.generateContent.calls.mostRecent().args[0].contents[0].parts[0].text;
      expect(prompt).toContain('Total Expenses: 150 JPY');
      expect(prompt).not.toMatch(/\.\d{2} JPY/);
    });

    it('drops a truncated trailing line when the token limit was hit', async () => {
      textModel.generateContent.and.resolveTo(makeResult(
        '## Spending Pattern\n- Complete point.\n- Truncated mid sen',
        'MAX_TOKENS'
      ));
      const result = await service.generateSpendingSummary(txns, 'June', 'USD');
      expect(result).not.toContain('Truncated mid sen');
    });

    it('applies Gemma 4 reasoning filtering for gemma models', async () => {
      (service as unknown as { currentTextModelId: string }).currentTextModelId = GEMMA_MODEL;
      textModel.generateContent.and.resolveTo(makeResult(
        'Reasoning: let me think about this draft.\n## Spending Pattern\nFinal text.'
      ));
      const result = await service.generateSpendingSummary(txns, 'June', 'USD');
      expect(result).toContain('Spending Pattern');
      expect(result).not.toContain('Reasoning: let me think');
    });

    it('rethrows errors from the model', async () => {
      textModel.generateContent.and.rejectWith(new Error('summary failed'));
      await expectAsync(service.generateSpendingSummary(txns, 'June', 'USD'))
        .toBeRejectedWithError('summary failed');
    });
  });

  describe('getFinancialAdvice', () => {
    const summary: MonthlyTotal = {
      income: 1000, expense: 600, balance: 400, transactionCount: 5, byCategory: [],
    };

    it('throws when the text model is not available', async () => {
      (service as unknown as { textModel: unknown }).textModel = null;
      await expectAsync(service.getFinancialAdvice(summary, 'USD'))
        .toBeRejectedWithError('Gemini text model not available');
    });

    it('generates advice for a healthy savings rate', async () => {
      textModel.generateContent.and.resolveTo(makeResult('You are doing well. Keep saving.'));
      const result = await service.getFinancialAdvice(summary, 'USD', 'this month');
      expect(result).toContain('Keep saving');
    });

    it('writes whole amounts for zero-decimal base currencies', async () => {
      textModel.generateContent.and.resolveTo(makeResult('Advice.'));
      await service.getFinancialAdvice(summary, 'JPY', 'this month');
      const prompt = textModel.generateContent.calls.mostRecent().args[0].contents[0].parts[0].text;
      expect(prompt).toContain('Income: 1000 JPY');
      expect(prompt).not.toMatch(/\.\d{2} JPY/);
    });

    it('generates advice for a deficit (low savings) scenario', async () => {
      const deficit: MonthlyTotal = {
        income: 500, expense: 700, balance: -200, transactionCount: 3, byCategory: [],
      };
      textModel.generateContent.and.resolveTo(makeResult('Cut spending now. Find more income.'));
      const result = await service.getFinancialAdvice(deficit, 'USD');
      expect(result).toContain('Cut spending');
      const prompt = textModel.generateContent.calls.mostRecent().args[0].contents[0].parts[0].text;
      expect(prompt).toContain('stop deficit spending');
    });

    it('handles zero income (savings rate 0)', async () => {
      const noIncome: MonthlyTotal = {
        income: 0, expense: 100, balance: -100, transactionCount: 1, byCategory: [],
      };
      textModel.generateContent.and.resolveTo(makeResult('Find income sources today.'));
      const result = await service.getFinancialAdvice(noIncome, 'USD');
      expect(result).toBeTruthy();
    });

    it('drops non-CJK draft sentences in Japanese locale', async () => {
      translationService.currentLocale.and.returnValue('ja');
      textModel.generateContent.and.resolveTo(makeResult(
        'Let me try to keep it tight. 支出を減らしましょう。貯蓄を増やしてください。'
      ));
      const result = await service.getFinancialAdvice(summary, 'USD');
      expect(result).toContain('支出を減らしましょう');
      expect(result).not.toContain('Let me try');
    });

    it('applies Gemma 4 advice filtering for gemma models', async () => {
      (service as unknown as { currentTextModelId: string }).currentTextModelId = GEMMA_MODEL;
      textModel.generateContent.and.resolveTo(makeResult(
        'Draft 1: blah blah. Prioritize building an emergency fund now. Keep going steadily.'
      ));
      const result = await service.getFinancialAdvice(summary, 'USD');
      expect(result).toContain('Prioritize');
    });

    it('rethrows errors from the model', async () => {
      textModel.generateContent.and.rejectWith(new Error('advice failed'));
      await expectAsync(service.getFinancialAdvice(summary, 'USD'))
        .toBeRejectedWithError('advice failed');
    });
  });

  describe('extractTransactionsFromImage', () => {
    it('throws when the vision model is not available', async () => {
      (service as unknown as { visionModel: unknown }).visionModel = null;
      await expectAsync(service.extractTransactionsFromImage('abc'))
        .toBeRejectedWithError('Gemini Vision model not available');
    });

    it('extracts a single transaction from a receipt image', async () => {
      visionModel.generateContent.and.resolveTo(makeResult(JSON.stringify({
        date: '2024-05-10',
        merchant: 'Cafe',
        totalAmount: -25.5,
        currency: 'JPY',
        receiptDetails: 'Coffee 25.5',
        suggestedCategory: 'Restaurants',
      })));

      const result = await service.extractTransactionsFromImage('data:image/png;base64,xyz');
      expect(result.length).toBe(1);
      expect(result[0].description).toBe('Cafe');
      expect(result[0].amount).toBe(25.5);
      expect(result[0].currency).toBe('JPY');
      expect(result[0].type).toBe('expense');
      expect(result[0].category).toBe('food_restaurants');
      expect(result[0].details).toBe('Coffee 25.5');
    });

    it('files a summary the model read as a refund as income, graded for review', async () => {
      visionModel.generateContent.and.resolveTo(makeResult(JSON.stringify({
        date: '2024-05-10',
        merchant: 'Outfitter',
        totalAmount: -25.5,
        type: 'income',
        currency: 'JPY',
        receiptDetails: 'Returned jacket 25.5',
      })));

      const result = await service.extractTransactionsFromImage('data:image/png;base64,xyz');

      expect(result[0].type).toBe('income');
      expect(result[0].amount).toBe(25.5);
      expect(result[0].typeConfidence).toBe(MODEL_INCOME_GRADE);
    });

    it('reads anything but exactly "income" as a purchase with no type grade', async () => {
      const answers: unknown[] = ['INCOME', ' income', 'Income', 'refund', 'expense', 1, true, null, undefined];
      for (const answer of answers) {
        visionModel.generateContent.and.resolveTo(makeResult(JSON.stringify({
          date: '2024-05-10',
          merchant: 'Cafe',
          totalAmount: -25.5,
          type: answer,
          currency: 'JPY',
        })));

        const [row] = await service.extractTransactionsFromImage('abc');

        expect(row.type).withContext(`type answer ${String(answer)}`).toBe('expense');
        expect(Object.keys(row)).withContext(`type answer ${String(answer)}`).not.toContain('typeConfidence');
      }
    });

    it('applies defaults when fields are missing', async () => {
      visionModel.generateContent.and.resolveTo(makeResult('{}'));
      const result = await service.extractTransactionsFromImage('abc');
      expect(result[0].description).toBe('Receipt');
      expect(result[0].amount).toBe(0);
      expect(result[0].currency).toBe('');
      expect(result[0].category).toBeUndefined();
    });

    it('carries the address the receipt printed, and nothing when it printed none', async () => {
      visionModel.generateContent.and.resolveTo(makeResult(JSON.stringify({
        date: '2024-05-10',
        merchant: 'Cafe',
        totalAmount: 25.5,
        currency: 'JPY',
        location: '渋谷店 東京都渋谷区 1-2-3',
      })));
      expect((await service.extractTransactionsFromImage('abc'))[0].location)
        .toEqual({ name: '渋谷店 東京都渋谷区 1-2-3' });

      visionModel.generateContent.and.resolveTo(makeResult(JSON.stringify({
        date: '2024-05-10', merchant: 'Cafe', totalAmount: 25.5, currency: 'JPY', location: '',
      })));
      expect('location' in (await service.extractTransactionsFromImage('abc'))[0]).toBeFalse();
    });

    it('carries the issuing country as a mark, and nothing when the model could not say', async () => {
      visionModel.generateContent.and.resolveTo(makeResult(JSON.stringify({
        date: '2024-05-10', merchant: 'Cafe', totalAmount: 25.5, currency: 'JPY', country: 'JP',
      })));
      expect((await service.extractTransactionsFromImage('abc'))[0].receiptCountry).toBe('JP');

      visionModel.generateContent.and.resolveTo(makeResult(JSON.stringify({
        date: '2024-05-10', merchant: 'Cafe', totalAmount: 25.5, currency: 'JPY', country: '',
      })));
      expect('receiptCountry' in (await service.extractTransactionsFromImage('abc'))[0]).toBeFalse();
    });

    it('leaves an unrecognized suggested category undefined', async () => {
      visionModel.generateContent.and.resolveTo(makeResult(JSON.stringify({
        date: '2024-05-10',
        merchant: 'Cafe',
        totalAmount: -25.5,
        currency: 'JPY',
        suggestedCategory: 'Zeugs',
      })));

      const result = await service.extractTransactionsFromImage('abc');

      expect(result[0].category).toBeUndefined();
    });

    it('zeroes the date confidence when the model names no date, and leaves it unset when neither is reported', async () => {
      visionModel.generateContent.and.resolveTo(makeResult(JSON.stringify({
        merchant: 'Cafe', totalAmount: 25.5, currency: 'JPY',
      })));
      const [row] = await service.extractTransactionsFromImage('abc');
      expect(row.dateConfidence).toBe(0);
      expect(row.dateUnread).toBeTrue();

      visionModel.generateContent.and.resolveTo(makeResult(JSON.stringify({
        date: '2024-05-10', merchant: 'Cafe', totalAmount: 25.5, currency: 'JPY',
      })));
      expect('dateConfidence' in (await service.extractTransactionsFromImage('abc'))[0]).toBeFalse();
    });

    it("forwards the model's date and amount grades", async () => {
      visionModel.generateContent.and.resolveTo(makeResult(JSON.stringify({
        date: '2024-05-10', merchant: 'Cafe', totalAmount: 25.5, currency: 'JPY',
        dateConfidence: 0.82, amountConfidence: 0.64,
      })));
      const result = await service.extractTransactionsFromImage('abc');
      expect(result[0].dateConfidence).toBe(0.82);
      expect(result[0].amountConfidence).toBe(0.64);
    });

    it('grades a missing date 0 whatever the model said', async () => {
      visionModel.generateContent.and.resolveTo(makeResult(JSON.stringify({
        merchant: 'Cafe', totalAmount: 25.5, currency: 'JPY', dateConfidence: 0.9,
      })));
      const [row] = await service.extractTransactionsFromImage('abc');
      expect(row.dateConfidence).toBe(0);
      expect(row.dateUnread).toBeTrue();
    });

    it('rethrows on error and records lastError', async () => {
      visionModel.generateContent.and.rejectWith(new Error('vision boom'));
      await expectAsync(service.extractTransactionsFromImage('abc'))
        .toBeRejectedWithError('vision boom');
      expect(service.lastError()).toBe('vision boom');
    });

    it('records an Unknown error for non-Error rejections', async () => {
      visionModel.generateContent.and.callFake(() => Promise.reject('nope'));
      await expectAsync(service.extractTransactionsFromImage('abc')).toBeRejected();
      expect(service.lastError()).toBe('Unknown error');
    });
  });

  describe('extractTransactionsFromMultipleImages', () => {
    it('throws when no model is available', async () => {
      const internal = service as unknown as { textModel: unknown; visionModel: unknown };
      internal.textModel = null;
      internal.visionModel = null;
      await expectAsync(service.extractTransactionsFromMultipleImages(['a']))
        .toBeRejectedWithError('Gemini model not available');
    });

    it('returns an empty array for no images', async () => {
      const result = await service.extractTransactionsFromMultipleImages([]);
      expect(result).toEqual([]);
    });

    it('uses single-image itemization for one image', async () => {
      visionModel.generateContent.and.resolveTo(makeResult(JSON.stringify([
        { date: '2024-04-11', description: 'Onigiri', amount: 151, type: 'expense', currency: 'JPY', confidence: 0.95, category: 'Groceries', receiptTotal: 130 },
        { description: 'Coffee', amount: 330 },
      ])));

      const result = await service.extractTransactionsFromMultipleImages(['data:image/jpeg;base64,one']);
      expect(result.length).toBe(2);
      expect(result[0].imageIndex).toBe(0);
      expect(result[0].category).toBe('food_groceries');
      expect(result[0].receiptTotal).toBe(130);
      expect(result[1].description).toBe('Coffee');
      expect(result[1].amount).toBe(330);
      expect(result[1].currency).toBe('');
      expect(result[1].confidence).toBe(0.7);
      expect(result[1].wasMerged).toBeFalse();
      expect(result[1].receiptTotal).toBeUndefined();
    });

    it('grades the date confidence: zero with no date, forwarded verbatim when reported, unset when not', async () => {
      visionModel.generateContent.and.resolveTo(makeResult(JSON.stringify([
        { description: 'Coffee', amount: 3.5, type: 'expense', currency: 'USD', confidence: 0.9 },
      ])));
      const noDate = await service.extractTransactionsFromMultipleImages(['data:image/jpeg;base64,one']);
      expect(noDate[0].dateConfidence).toBe(0);

      visionModel.generateContent.and.resolveTo(makeResult(JSON.stringify([
        { date: '2024-04-11', description: 'Onigiri', amount: 151, type: 'expense', currency: 'JPY', confidence: 0.95, dateConfidence: 0.4 },
      ])));
      const graded = await service.extractTransactionsFromMultipleImages(['data:image/jpeg;base64,one']);
      expect(graded[0].dateConfidence).toBe(0.4);

      visionModel.generateContent.and.resolveTo(makeResult(JSON.stringify([
        { date: '2024-04-11', description: 'Onigiri', amount: 151, type: 'expense', currency: 'JPY', confidence: 0.95 },
      ])));
      const withDate = await service.extractTransactionsFromMultipleImages(['data:image/jpeg;base64,one']);
      expect('dateConfidence' in withDate[0]).toBeFalse();
    });

    it('leaves an unrecognized category name undefined', async () => {
      visionModel.generateContent.and.resolveTo(makeResult(JSON.stringify([
        { date: '2024-04-11', description: 'Onigiri', amount: 151, type: 'expense', currency: 'JPY',
          confidence: 0.95, category: 'Zeugs' },
      ])));

      const result = await service.extractTransactionsFromMultipleImages(['data:image/jpeg;base64,one']);

      expect(result[0].category).toBeUndefined();
    });

    it('extracts and normalizes items from multiple images', async () => {
      textModel.generateContent.and.resolveTo(makeResult(JSON.stringify([
        { date: '2024-01-15', description: 'Item A', amount: -100, type: 'expense', currency: 'JPY', receiptId: 1, imageIndex: 0, confidence: 0.9, category: 'Groceries', wasMerged: true, mergedFromImages: [0, 1], receiptTotal: 130 },
        { description: 'Item B', amount: 50 },
      ])));

      const result = await service.extractTransactionsFromMultipleImages([
        'data:image/jpeg;base64,one',
        'data:image/jpeg;base64,two',
      ]);
      expect(result.length).toBe(2);
      expect(result[0].amount).toBe(100);
      expect(result[0].category).toBe('food_groceries');
      expect(result[0].wasMerged).toBeFalse();
      expect(result[0].mergedFromImages).toEqual([0, 1]);
      expect(result[0].receiptTotal).toBe(130);
      expect(result[1].receiptId).toBe(1);
      expect(result[1].imageIndex).toBe(0);
      expect(result[1].currency).toBe('');
      expect(result[1].category).toBeUndefined();
      expect(result[1].receiptTotal).toBeUndefined();
    });

    it('falls back to the vision model on a rate-limit error for multi-image', async () => {
      textModel.generateContent.and.rejectWith(new Error('429 too many requests'));
      visionModel.generateContent.and.resolveTo(makeResult(JSON.stringify([
        { description: 'Fallback item', amount: 5, currency: 'USD' },
      ])));

      const result = await service.extractTransactionsFromMultipleImages([
        'a', 'b',
      ]);
      expect(result[0].description).toBe('Fallback item');
      expect(visionModel.generateContent).toHaveBeenCalled();
    });

    it('rethrows a non-rate-limit error for multi-image', async () => {
      textModel.generateContent.and.rejectWith(new Error('bad input'));
      await expectAsync(service.extractTransactionsFromMultipleImages(['a', 'b']))
        .toBeRejectedWithError('bad input');
      expect(visionModel.generateContent).not.toHaveBeenCalled();
      expect(service.lastError()).toBe('bad input');
    });

    it('records an Unknown error for non-Error multi-image rejection', async () => {
      const internal = service as unknown as { visionModel: unknown };
      internal.visionModel = null;
      textModel.generateContent.and.callFake(() => Promise.reject('weird'));
      await expectAsync(service.extractTransactionsFromMultipleImages(['a', 'b'])).toBeRejected();
      expect(service.lastError()).toBe('Unknown error');
    });

    it('rethrows when single-image itemization fails', async () => {
      visionModel.generateContent.and.rejectWith(new Error('single boom'));
      await expectAsync(service.extractTransactionsFromMultipleImages(['only']))
        .toBeRejectedWithError('single boom');
      expect(service.lastError()).toBe('single boom');
    });

    it('throws from single-image path when vision model is missing', async () => {
      (service as unknown as { visionModel: unknown }).visionModel = null;
      await expectAsync(service.extractTransactionsFromMultipleImages(['only']))
        .toBeRejectedWithError('Gemini Vision model not available');
    });
  });

  describe('detectCSVMapping', () => {
    it('throws when the text model is not available', async () => {
      (service as unknown as { textModel: unknown }).textModel = null;
      await expectAsync(service.detectCSVMapping(['Date'], [['2024-01-01']]))
        .toBeRejectedWithError('Gemini text model not available');
    });

    it('returns the parsed mapping from the model', async () => {
      textModel.generateContent.and.resolveTo(makeResult(JSON.stringify({
        dateColumn: 'Date',
        descriptionColumn: 'Memo',
        amountColumn: 'Amount',
        dateFormat: 'YYYY-MM-DD',
        hasHeader: true,
      })));

      const result = await service.detectCSVMapping(
        ['Date', 'Memo', 'Amount'],
        [['2024-01-01', 'Coffee', '3.50'], ['2024-01-02', 'Lunch', '12']]
      );
      expect(result.dateColumn).toBe('Date');
      expect(result.descriptionColumn).toBe('Memo');
    });

    it('returns a default mapping on error', async () => {
      textModel.generateContent.and.rejectWith(new Error('boom'));
      const result = await service.detectCSVMapping(
        ['ColA', 'ColB', 'ColC'],
        [['x', 'y', 'z']]
      );
      expect(result.dateColumn).toBe('ColA');
      expect(result.descriptionColumn).toBe('ColB');
      expect(result.amountColumn).toBe('ColC');
      expect(result.dateFormat).toBe('MM/DD/YYYY');
      expect(result.hasHeader).toBeTrue();
    });

    it('uses literal fallbacks when headers are empty on error', async () => {
      textModel.generateContent.and.rejectWith(new Error('boom'));
      const result = await service.detectCSVMapping([], []);
      expect(result.dateColumn).toBe('date');
      expect(result.descriptionColumn).toBe('description');
      expect(result.amountColumn).toBe('amount');
    });
  });

  describe('generateTextWithRetry', () => {
    const summary: MonthlyTotal = {
      income: 1000, expense: 600, balance: 400, transactionCount: 5, byCategory: [],
    };

    it('retries once after a rate-limit error then succeeds', async () => {
      let calls = 0;
      textModel.generateContent.and.callFake(() => {
        calls += 1;
        if (calls === 1) {
          return Promise.reject(new Error('429 rate limit'));
        }
        return Promise.resolve(makeResult('Recovered advice. All good.'));
      });
      spyOn(window, 'setTimeout').and.callFake(((fn: () => void) => {
        fn();
        return 0 as unknown as ReturnType<typeof setTimeout>;
      }) as typeof setTimeout);

      const result = await service.getFinancialAdvice(summary, 'USD');
      expect(result).toContain('Recovered advice');
      expect(calls).toBe(2);
    });

    it('rethrows immediately on a non-rate-limit error (no retry)', async () => {
      let calls = 0;
      textModel.generateContent.and.callFake(() => {
        calls += 1;
        return Promise.reject(new Error('fatal'));
      });
      await expectAsync(service.getFinancialAdvice(summary, 'USD'))
        .toBeRejectedWithError('fatal');
      expect(calls).toBe(1);
    });

    it('throws when the text model disappears before retry', async () => {
      const internal = service as unknown as {
        generateTextWithRetry: (req: unknown) => Promise<unknown>;
        textModel: unknown;
      };
      internal.textModel = null;
      await expectAsync(internal.generateTextWithRetry({ contents: [] }))
        .toBeRejectedWithError('Gemini text model not available');
    });
  });

  describe('private helpers', () => {
    interface Internal {
      getLanguageInstruction: () => string;
      extractJson: (t: string) => string;
      extractJsonStrict: (t: string) => string;
      filterReasoningContext: (t: string) => string;
      filterReasoningContextForAdvice: (t: string) => string;
      translateCategoryName: (n?: string) => string;
      mapCategoryNameToId: (n: string) => string;
      hitTokenLimit: (r: unknown) => boolean;
      currentTextModelId: string;
    }
    let api: Internal;

    beforeEach(() => {
      api = service as unknown as Internal;
    });

    describe('getLanguageInstruction', () => {
      it('returns the instruction for each supported locale', () => {
        translationService.currentLocale.and.returnValue('en');
        expect(api.getLanguageInstruction()).toContain('English');
        translationService.currentLocale.and.returnValue('tc');
        expect(api.getLanguageInstruction()).toContain('Traditional Chinese');
        translationService.currentLocale.and.returnValue('ja');
        expect(api.getLanguageInstruction()).toContain('Japanese');
      });

      it('falls back to English for an unknown locale', () => {
        translationService.currentLocale.and.returnValue('xx' as SupportedLocale);
        expect(api.getLanguageInstruction()).toContain('English');
      });
    });

    describe('extractJson', () => {
      it('extracts a plain JSON object', () => {
        expect(api.extractJson('{"a":1}')).toBe('{"a":1}');
      });

      it('strips markdown code fences', () => {
        expect(api.extractJson('```json\n{"a":1}\n```')).toBe('{"a":1}');
      });

      it('extracts an array with nested objects', () => {
        const input = 'noise [{"x":[1,2]}] trailing';
        expect(api.extractJson(input)).toBe('[{"x":[1,2]}]');
      });

      it('handles strings containing brackets', () => {
        const input = '{"text":"a [bracket] and \\"quote\\""}';
        expect(JSON.parse(api.extractJson(input)).text).toBe('a [bracket] and "quote"');
      });

      it('returns trimmed text when no JSON bracket is present', () => {
        expect(api.extractJson('  no json here  ')).toBe('no json here');
      });

      it('falls back to a greedy match for unbalanced brackets', () => {
        const input = '{"a": [1, 2]';
        const out = api.extractJson(input);
        expect(out).toContain('[1, 2]');
      });

      it('applies aggressive Gemma 4 filtering when selected', () => {
        api.currentTextModelId = GEMMA_MODEL;
        const input = '<thought>thinking</thought>{"a":1}';
        expect(api.extractJson(input)).toBe('{"a":1}');
      });

      it('strips thinking tokens for non-gemma models', () => {
        api.currentTextModelId = NON_GEMMA_MODEL;
        const input = '<|think|>secret<|/think|>{"a":1}';
        expect(api.extractJson(input)).toBe('{"a":1}');
      });
    });

    describe('extractJsonStrict', () => {
      it('extracts an object and strips fences and thinking tokens', () => {
        const input = '```json\n<thought>x</thought>{"a":1}\n```';
        expect(api.extractJsonStrict(input)).toBe('{"a":1}');
      });

      it('throws when no JSON is found', () => {
        expect(() => api.extractJsonStrict('totally not json')).toThrowError('No JSON found in response');
      });

      it('throws when brackets are never closed', () => {
        expect(() => api.extractJsonStrict('{"a": 1')).toThrowError(/Malformed JSON/);
      });

      it('handles escaped characters inside strings', () => {
        const input = '{"a":"line\\nbreak [x]"}';
        expect(JSON.parse(api.extractJsonStrict(input)).a).toBe('line\nbreak [x]');
      });
    });

    describe('filterReasoningContext', () => {
      it('strips reasoning before the first markdown header', () => {
        const input = 'Some reasoning here\nmore drafting\n## Spending Pattern\nReal content.';
        const out = api.filterReasoningContext(input);
        expect(out.startsWith('## Spending Pattern')).toBeTrue();
      });

      it('removes thinking tokens', () => {
        const input = '<|think|>secret<|/think|>## Header\nBody.';
        expect(api.filterReasoningContext(input)).not.toContain('secret');
      });

      it('applies aggressive filtering when no markdown header exists', () => {
        const input = 'Reasoning: I will think first.\n\nActual sentence stands on its own here.';
        const out = api.filterReasoningContext(input);
        expect(out.length).toBeGreaterThan(0);
      });

      it('falls back to original text when filtering empties the result', () => {
        const input = '## ';
        const out = api.filterReasoningContext(input);
        expect(out).toBe('##');
      });

      it('strips trailing check markers', () => {
        const input = '## Header\nGood content here.\nCheck:* verifying things';
        const out = api.filterReasoningContext(input);
        expect(out).not.toContain('verifying things');
      });
    });

    describe('filterReasoningContextForAdvice', () => {
      it('light-filters Gemini output', () => {
        api.currentTextModelId = NON_GEMMA_MODEL;
        const input = 'Save more money now. Build an emergency fund.';
        const out = api.filterReasoningContextForAdvice(input);
        expect(out).toContain('Save more money');
      });

      it('extracts advice from the last marker for Gemma 4', () => {
        api.currentTextModelId = GEMMA_MODEL;
        const input = 'Draft 1: something. Prioritize cutting subscriptions. Then save the rest.';
        const out = api.filterReasoningContextForAdvice(input);
        expect(out).toContain('Prioritize');
      });

      it('deduplicates near-identical repeated sentences', () => {
        api.currentTextModelId = NON_GEMMA_MODEL;
        const input = 'You should save more money. You should save more money. Build a fund.';
        const out = api.filterReasoningContextForAdvice(input);
        const occurrences = out.split('save more money').length - 1;
        expect(occurrences).toBe(1);
      });

      it('caps the result at three sentences', () => {
        api.currentTextModelId = NON_GEMMA_MODEL;
        const input = 'One sentence here. Two sentence here. Three sentence here. Four sentence here.';
        const out = api.filterReasoningContextForAdvice(input);
        expect(out).not.toContain('Four sentence');
      });

      it('protects decimal points so amounts are not split', () => {
        api.currentTextModelId = NON_GEMMA_MODEL;
        const input = 'Your balance is 16,875.00 TWD this month and growing nicely overall here.';
        const out = api.filterReasoningContextForAdvice(input);
        expect(out).toContain('16,875.00');
      });

      it('falls back to original text when no full sentences remain', () => {
        api.currentTextModelId = NON_GEMMA_MODEL;
        const input = 'no terminator just a short fragment';
        const out = api.filterReasoningContextForAdvice(input);
        expect(out).toBe('no terminator just a short fragment');
      });
    });

    describe('translateCategoryName', () => {
      it('translates a provided name', () => {
        translationService.t.and.returnValue('Groceries');
        expect(api.translateCategoryName('categoryNames.groceries')).toBe('Groceries');
      });

      it('returns Other for an undefined name', () => {
        expect(api.translateCategoryName(undefined)).toBe('Other');
      });
    });

    describe('hitTokenLimit', () => {
      it('is true when finishReason is MAX_TOKENS', () => {
        expect(api.hitTokenLimit(makeResult('x', 'MAX_TOKENS'))).toBeTrue();
      });

      it('is false otherwise', () => {
        expect(api.hitTokenLimit(makeResult('x', 'STOP'))).toBeFalse();
      });
    });

    describe('mapCategoryNameToId', () => {
      it('matches by exact (translated) name', () => {
        expect(api.mapCategoryNameToId('Groceries')).toBe('food_groceries');
      });

      it('matches by partial name', () => {
        expect(api.mapCategoryNameToId('Fuel')).toBe('transport_fuelAndGas');
      });

      it('maps known keywords when no category name matches', () => {
        categoryService.categories.and.returnValue([
          createCategory({ id: 'food_coffeeAndDrinks', name: 'Hot Beverages' }),
          createCategory({ id: 'transport_fuelAndGas', name: 'Petrol' }),
        ]);
        expect(api.mapCategoryNameToId('some coffee shop')).toBe('food_coffeeAndDrinks');
        expect(api.mapCategoryNameToId('gas station')).toBe('transport_fuelAndGas');
        expect(api.mapCategoryNameToId('pharmacy run')).toBe('other_expense');
      });

      it('returns other_expense when nothing matches', () => {
        categoryService.categories.and.returnValue([]);
        expect(api.mapCategoryNameToId('zzz unmatched zzz')).toBe('other_expense');
      });
    });
  });
});
