import { TestBed } from '@angular/core/testing';
import { GeminiService } from './gemini.service';
import { OpenAIService } from './openai.service';
import { ClaudeService } from './claude.service';
import { OpenRouterService } from './openrouter.service';
import { CategoryService } from './category.service';
import { CurrencyService } from './currency.service';
import { TranslationService } from './translation.service';
import { CloudLLMProviderBase } from './cloud-llm-provider.base';
import { Category, MonthlyTotal } from '../../models';
import { createCategory } from './testing/test-data';
import { environment } from '../../../environments/environment';
import { defaultCategories } from '../utils/category-merge.utils';

describe('provider error parity', () => {
  let gemini: GeminiService;
  let openai: OpenAIService;
  let claude: ClaudeService;
  let openrouter: OpenRouterService;

  let geminiModel: { generateContent: jasmine.Spy };
  let openaiClient: { responses: { create: jasmine.Spy } };
  let claudeClient: { messages: { create: jasmine.Spy } };
  let openrouterClient: { chat: { completions: { create: jasmine.Spy } } };

  /** Every provider, with the spy that decides what its SDK does. */
  let providers: { name: string; service: CloudLLMProviderBase; sdk: jasmine.Spy }[];

  const categories: Category[] = [
    createCategory({ id: 'food', name: 'Food', type: 'expense', isActive: true }),
  ];

  const summary: MonthlyTotal = {
    income: 5000,
    expense: 4600,
    balance: 400,
    transactionCount: 12,
    byCategory: [],
  } as MonthlyTotal;

  const env = environment as { geminiApiKey?: string };
  let savedKey: string | undefined;
  let hadKey = false;

  beforeAll(() => {
    hadKey = 'geminiApiKey' in env;
    savedKey = env.geminiApiKey;
    delete env.geminiApiKey;
  });

  afterAll(() => {
    if (hadKey) {
      env.geminiApiKey = savedKey;
    }
  });

  beforeEach(() => {
    spyOn(console, 'error');
    spyOn(console, 'warn');

    const categoryService = jasmine.createSpyObj<CategoryService>('CategoryService', [
      'categories',
      'categoriesOrDefaults',
    ]);
    categoryService.categories.and.returnValue(categories);
    categoryService.categoriesOrDefaults.and.callFake(() => {
      const list = categoryService.categories();
      return list.length ? list : defaultCategories();
    });

    const currencyService = jasmine.createSpyObj<CurrencyService>('CurrencyService', [
      'formatAmount',
      'convert',
      'amountInBase',
    ]);
    currencyService.formatAmount.and.callFake((value: number) => value.toFixed(2));
    currencyService.convert.and.callFake((amount: number) => amount);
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
        GeminiService,
        OpenAIService,
        ClaudeService,
        OpenRouterService,
        { provide: CategoryService, useValue: categoryService },
        { provide: CurrencyService, useValue: currencyService },
        { provide: TranslationService, useValue: translationService },
      ],
    });

    gemini = TestBed.inject(GeminiService);
    openai = TestBed.inject(OpenAIService);
    claude = TestBed.inject(ClaudeService);
    openrouter = TestBed.inject(OpenRouterService);

    geminiModel = { generateContent: jasmine.createSpy('generateContent') };
    const internals = gemini as unknown as {
      genAI: unknown;
      textModel: unknown;
      visionModel: unknown;
    };
    internals.genAI = {};
    internals.textModel = geminiModel;
    internals.visionModel = geminiModel;

    openaiClient = { responses: { create: jasmine.createSpy('create') } };
    (openai as unknown as { client: unknown }).client = openaiClient;

    claudeClient = { messages: { create: jasmine.createSpy('create') } };
    (claude as unknown as { client: unknown }).client = claudeClient;

    openrouterClient = { chat: { completions: { create: jasmine.createSpy('create') } } };
    (openrouter as unknown as { client: unknown }).client = openrouterClient;

    providers = [
      { name: 'Gemini', service: gemini, sdk: geminiModel.generateContent },
      { name: 'OpenAI', service: openai, sdk: openaiClient.responses.create },
      { name: 'Claude', service: claude, sdk: claudeClient.messages.create },
      { name: 'OpenRouter', service: openrouter, sdk: openrouterClient.chat.completions.create },
    ];
  });

  /** Make every SDK reject with the same error. */
  function rejectAll(message: string): void {
    for (const { sdk } of providers) {
      sdk.and.rejectWith(new Error(message));
    }
  }

  /** Make every SDK answer with the same text, in its own response shape. */
  function answerAll(text: string): void {
    geminiModel.generateContent.and.resolveTo({
      response: { text: () => text, candidates: [{ finishReason: 'STOP' }] },
    });
    openaiClient.responses.create.and.resolveTo({ output_text: text });
    claudeClient.messages.create.and.resolveTo({ content: [{ type: 'text', text }] });
    openrouterClient.chat.completions.create.and.resolveTo({
      choices: [{ finish_reason: 'stop', message: { role: 'assistant', content: text } }],
    });
  }

  describe('an authentication failure', () => {
    const message = '401 invalid API key';

    it('reaches the caller from every provider, with the message recorded', async () => {
      rejectAll(message);

      for (const { name, service } of providers) {
        await expectAsync(service.generateSpendingSummary([], 'June', 'USD'))
          .withContext(name)
          .toBeRejectedWithError(message);

        expect(service.lastError()).withContext(name).toBe(message);
        expect(service.isProcessing()).withContext(name).toBeFalse();
      }
    });

    it('reaches the caller from every provider on the image paths too', async () => {
      rejectAll(message);

      for (const { name, service } of providers) {
        await expectAsync(service.parseReceipt('img')).withContext(name).toBeRejectedWithError(
          message
        );

        expect(service.lastError()).withContext(name).toBe(message);
        expect(service.isProcessing()).withContext(name).toBeFalse();
      }
    });
  });

  describe('a rate limit', () => {
    const message = '429 Too Many Requests';

    it('reaches the caller from every provider, with the message recorded', async () => {
      rejectAll(message);

      for (const { name, service } of providers) {
        await expectAsync(service.parseReceipt('img')).withContext(name).toBeRejectedWithError(
          message
        );

        expect(service.lastError()).withContext(name).toBe(message);
        expect(service.isProcessing()).withContext(name).toBeFalse();
      }
    });

    it('is not mistaken for an empty statement on any provider', async () => {
      rejectAll(message);

      for (const { name, service } of providers) {
        await expectAsync(service.extractStatementTransactions('img'))
          .withContext(name)
          .toBeRejectedWithError(message);
        expect(service.lastError()).withContext(name).toBe(message);
      }
    });
  });

  describe('a malformed response', () => {
    const prose = 'I am not able to help with that request.';
    const rows = [{ description: 'STARBUCKS', amount: 4.5, date: new Date('2026-07-01') }];

    it('lands every provider on the same low-confidence fallback', async () => {
      answerAll(prose);

      for (const { name, service } of providers) {
        const categorized = await service.categorizeTransactions(rows);

        expect(categorized.length).withContext(name).toBe(1);
        expect(categorized[0].suggestedCategoryId).withContext(name).toBe('other_expense');
        expect(categorized[0].confidence).withContext(name).toBe(0.1);
        expect(service.isProcessing()).withContext(name).toBeFalse();
        expect(service.lastError()).withContext(name).toBeNull();
      }
    });

    it('reaches the caller on the paths that have no fallback', async () => {
      answerAll(prose);

      for (const { name, service } of providers) {
        await expectAsync(
          service.interpretSearchQuery('coffee', {
            today: '2026-07-24',
            baseCurrency: 'USD',
            categories: [{ id: 'food', name: 'Food', type: 'expense' as const }],
            goals: [],
            budgets: [],
          })
        )
          .withContext(name)
          .toBeRejected();

        expect(service.isProcessing()).withContext(name).toBeFalse();
      }
    });
  });

  describe('an unavailable provider', () => {
    it('refuses before any request is issued, naming the provider', async () => {
      (gemini as unknown as { textModel: unknown; visionModel: unknown }).textModel = null;
      (gemini as unknown as { visionModel: unknown }).visionModel = null;
      (openai as unknown as { client: unknown }).client = null;
      (claude as unknown as { client: unknown }).client = null;
      (openrouter as unknown as { client: unknown }).client = null;

      for (const { name, service, sdk } of providers) {
        await expectAsync(service.getFinancialAdvice(summary, 'USD'))
          .withContext(name)
          .toBeRejectedWithError(/not available$/);
        expect(sdk).withContext(name).not.toHaveBeenCalled();
        expect(service.isProcessing()).withContext(name).toBeFalse();
      }
    });
  });
});
