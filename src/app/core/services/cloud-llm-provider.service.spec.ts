import { WritableSignal, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { CloudLLMProviderService, AIFeatureType } from './cloud-llm-provider.service';
import { GeminiService, ParsedReceipt, CategorizedTransaction, MultiImageExtractedTransaction, CSVColumnMapping } from './gemini.service';
import { OpenAIService } from './openai.service';
import { ClaudeService } from './claude.service';
import { OpenRouterService } from './openrouter.service';
import { AuthService } from './auth.service';
import { ProviderKeyService } from './provider-key.service';
import { CategoryService } from './category.service';
import { CurrencyService } from './currency.service';
import { TranslationService } from './translation.service';
import {
  Category, Transaction, Budget, MonthlyTotal, LLMProvider, LLMProviderPreferences, ProviderSecrets,
  currencyDecimalPlaces,
} from '../../models';
import { ProviderCapabilities } from './llm-provider.interface';
import { LLM_PROVIDERS } from '../config/llm-providers';
import { createMockUser } from './testing/mock-auth.service';
import { environment } from '../../../environments/environment';

/**
 * Builds a spy provider that mirrors the public surface the
 * CloudLLMProviderService relies on for one of the underlying LLM services.
 */
function makeProviderSpy(name: string): jasmine.SpyObj<GeminiService> {
  const spy = jasmine.createSpyObj<GeminiService>(name, [
    'isAvailableSignal',
    'isAvailable',
    'isProcessing',
    'lastError',
    'reinitialize',
    'parseReceipt',
    'extractTransactionsFromMultipleImages',
    'suggestCategory',
    'categorizeTransactions',
    'detectCSVMapping',
    'interpretSearchQuery',
    'generateSpendingSummary',
    'getFinancialAdvice',
    'translateText',
    'translateReceiptImage',
  ]);
  spy.isAvailableSignal.and.returnValue(false);
  spy.isAvailable.and.returnValue(false);
  spy.isProcessing.and.returnValue(false);
  spy.lastError.and.returnValue(null);
  spy.reinitialize.and.resolveTo(undefined);
  (spy as unknown as { capabilities: ProviderCapabilities }).capabilities = {
    vision: true,
  };
  return spy;
}

/** A promise the case holds open, then releases when it chooses. */
interface Held<T> {
  promise: Promise<T>;
  release(value: T): void;
}

function hold<T>(): Held<T> {
  let release!: (value: T) => void;
  const promise = new Promise<T>(resolve => { release = resolve; });
  return { promise, release };
}

/** One macrotask, so every continuation already due has run. */
function settle(): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, 0));
}

/** The keys the departing account's bring-up read. */
const A_KEYS: ProviderSecrets = { gemini: 'gA', openai: 'oA', claude: 'cA' };

describe('CloudLLMProviderService', () => {
  let service: CloudLLMProviderService;
  let gemini: jasmine.SpyObj<GeminiService>;
  let openai: jasmine.SpyObj<OpenAIService>;
  let claude: jasmine.SpyObj<ClaudeService>;
  let openrouter: jasmine.SpyObj<OpenRouterService>;
  let auth: jasmine.SpyObj<AuthService>;
  let providerKeys: jasmine.SpyObj<ProviderKeyService>;
  let keyReadFailed: WritableSignal<boolean>;

  const sampleReceipt: ParsedReceipt = {
    merchant: 'Shop', amount: 5, type: 'expense', currency: 'USD', date: new Date('2024-01-01'),
    suggestedCategory: 'food_groceries', confidence: 0.85,
  };

  function build(): void {
    TestBed.configureTestingModule({
      providers: [
        CloudLLMProviderService,
        { provide: GeminiService, useValue: gemini },
        { provide: OpenAIService, useValue: openai as unknown as OpenAIService },
        { provide: ClaudeService, useValue: claude as unknown as ClaudeService },
        { provide: OpenRouterService, useValue: openrouter as unknown as OpenRouterService },
        { provide: AuthService, useValue: auth },
        { provide: ProviderKeyService, useValue: providerKeys },
      ],
    });
    service = TestBed.inject(CloudLLMProviderService);
  }

  beforeEach(() => {
    gemini = makeProviderSpy('GeminiService');
    openai = makeProviderSpy('OpenAIService') as unknown as jasmine.SpyObj<OpenAIService>;
    claude = makeProviderSpy('ClaudeService') as unknown as jasmine.SpyObj<ClaudeService>;
    openrouter = makeProviderSpy('OpenRouterService') as unknown as jasmine.SpyObj<OpenRouterService>;
    (gemini as unknown as { clear: jasmine.Spy }).clear = jasmine.createSpy('geminiClear');
    (openai as unknown as { setModel: jasmine.Spy }).setModel = jasmine.createSpy('openaiSetModel');
    (claude as unknown as { setModel: jasmine.Spy }).setModel = jasmine.createSpy('claudeSetModel');
    (openrouter as unknown as { setModel: jasmine.Spy }).setModel = jasmine.createSpy('openrouterSetModel');

    auth = jasmine.createSpyObj<AuthService>('AuthService', ['currentUser']);
    auth.currentUser.and.returnValue(null);

    keyReadFailed = signal(false);
    providerKeys = jasmine.createSpyObj<ProviderKeyService>(
      'ProviderKeyService',
      ['resolve', 'getKey', 'setKey', 'clearCache'],
      { loadFailed: keyReadFailed }
    );
    providerKeys.resolve.and.resolveTo({});
    providerKeys.getKey.and.resolveTo(undefined);
    providerKeys.setKey.and.resolveTo(undefined);

    build();
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });

  describe('provider status', () => {
    it('reflects the availability signals of each provider', () => {
      gemini.isAvailableSignal.and.returnValue(true);
      expect(service.providerStatus()).toEqual({ gemini: true, openai: false, claude: false, openrouter: false });
      expect(service.hasAnyCloudProvider()).toBeTrue();
      expect(service.availableProviders()).toEqual(['gemini']);
    });

    it('reports no provider when all are unavailable', () => {
      expect(service.hasAnyCloudProvider()).toBeFalse();
      expect(service.availableProviders()).toEqual([]);
    });

    it('lists every available provider in order', () => {
      gemini.isAvailableSignal.and.returnValue(true);
      (openai as unknown as jasmine.SpyObj<GeminiService>).isAvailableSignal.and.returnValue(true);
      (claude as unknown as jasmine.SpyObj<GeminiService>).isAvailableSignal.and.returnValue(true);
      expect(service.availableProviders()).toEqual(['gemini', 'openai', 'claude']);
    });

    it('isProviderAvailable checks a single provider', () => {
      gemini.isAvailableSignal.and.returnValue(true);
      expect(service.isProviderAvailable('gemini')).toBeTrue();
      expect(service.isProviderAvailable('openai')).toBeFalse();
    });

    it('hasVisionProvider is false when the only configured provider cannot see', () => {
      gemini.isAvailableSignal.and.returnValue(true);
      (gemini as unknown as { capabilities: ProviderCapabilities }).capabilities = {
        vision: false,
      };
      expect(service.hasAnyCloudProvider()).toBeTrue();
      expect(service.hasVisionProvider()).toBeFalse();
    });
  });

  describe('initializeProviders', () => {
    it('initializes each provider that has an API key', async () => {
      providerKeys.resolve.and.resolveTo({ gemini: 'g-key', openai: 'o-key', claude: 'c-key' });

      await service.initializeProviders('text-model', 'vision-model');

      expect(gemini.reinitialize).toHaveBeenCalledWith('g-key', 'text-model', 'vision-model');
      expect((openai as unknown as jasmine.SpyObj<GeminiService>).reinitialize).toHaveBeenCalledWith('o-key');
      expect((claude as unknown as jasmine.SpyObj<GeminiService>).reinitialize).toHaveBeenCalledWith('c-key');
    });

    it('clears providers the account has no key for', async () => {
      providerKeys.resolve.and.resolveTo({ gemini: 'g-key' });

      await service.initializeProviders();

      expect(gemini.reinitialize).toHaveBeenCalledWith('g-key', undefined, undefined);
      expect((openai as unknown as jasmine.SpyObj<GeminiService>).reinitialize)
        .toHaveBeenCalledWith(undefined);
      expect((claude as unknown as jasmine.SpyObj<GeminiService>).reinitialize)
        .toHaveBeenCalledWith(undefined);
    });

    it('clears every provider when the account has no keys at all', async () => {
      providerKeys.resolve.and.resolveTo({});

      await service.initializeProviders();

      expect((gemini as unknown as { clear: jasmine.Spy }).clear).toHaveBeenCalled();
      expect(gemini.reinitialize).not.toHaveBeenCalled();
      expect((openai as unknown as jasmine.SpyObj<GeminiService>).reinitialize)
        .toHaveBeenCalledWith(undefined);
      expect((claude as unknown as jasmine.SpyObj<GeminiService>).reinitialize)
        .toHaveBeenCalledWith(undefined);
    });

    it('reads keys from the secrets store, not from preferences', async () => {
      providerKeys.resolve.and.resolveTo({ gemini: 'g-key' });

      await service.initializeProviders();

      expect(providerKeys.resolve).toHaveBeenCalled();
      expect(auth.currentUser).not.toHaveBeenCalled();
    });

    it('brings every provider up without narrating it', async () => {
      const logSpy = spyOn(console, 'log');
      providerKeys.resolve.and.resolveTo({ gemini: 'g-key', openai: 'o-key', claude: 'c-key' });

      await service.initializeProviders('text-model', 'vision-model');

      expect(logSpy).not.toHaveBeenCalled();
    });

    it('reports a key read that failed', async () => {
      providerKeys.resolve.and.callFake(async () => {
        keyReadFailed.set(true);
        return {};
      });

      expect(await service.initializeProviders()).toEqual({ keyReadFailed: true });
    });

    it('reports a key read that landed, after an earlier one had failed', async () => {
      keyReadFailed.set(true);
      providerKeys.resolve.and.callFake(async () => {
        keyReadFailed.set(false);
        return { gemini: 'g-key' };
      });

      expect(await service.initializeProviders()).toEqual({ keyReadFailed: false });
      expect(gemini.reinitialize).toHaveBeenCalledOnceWith('g-key', undefined, undefined);
    });
  });

  describe('resetProviders', () => {
    it('tears down every client and forgets the cached keys', async () => {
      await service.resetProviders();

      expect((gemini as unknown as { clear: jasmine.Spy }).clear).toHaveBeenCalled();
      expect((openai as unknown as jasmine.SpyObj<GeminiService>).reinitialize)
        .toHaveBeenCalledWith();
      expect((claude as unknown as jasmine.SpyObj<GeminiService>).reinitialize)
        .toHaveBeenCalledWith();
      expect(providerKeys.clearCache).toHaveBeenCalled();
    });
  });

  describe('the provider list', () => {
    function spies(): Record<LLMProvider, jasmine.SpyObj<GeminiService>> {
      return {
        gemini,
        openai: openai as unknown as jasmine.SpyObj<GeminiService>,
        claude: claude as unknown as jasmine.SpyObj<GeminiService>,
        openrouter: openrouter as unknown as jasmine.SpyObj<GeminiService>,
      };
    }

    function keysFor(each: (provider: LLMProvider) => string): ProviderSecrets {
      return Object.fromEntries(LLM_PROVIDERS.map(provider => [provider, each(provider)]));
    }

    it('has a spy for every provider, so a provider added to the list fails here until it is wired', () => {
      expect(Object.keys(spies()).sort()).toEqual([...LLM_PROVIDERS].sort());
    });

    it('arms every provider on its own key, in the list\'s order', async () => {
      const armed: LLMProvider[] = [];
      for (const provider of LLM_PROVIDERS) {
        spies()[provider].reinitialize.and.callFake(async () => { armed.push(provider); });
      }
      providerKeys.resolve.and.resolveTo(keysFor(provider => `${provider}-key`));

      await service.initializeProviders();

      expect(armed).toEqual([...LLM_PROVIDERS]);
      for (const provider of LLM_PROVIDERS) {
        expect(spies()[provider].reinitialize.calls.mostRecent().args[0])
          .withContext(provider).toBe(`${provider}-key`);
      }
    });

    it('has torn every provider down by the time resetProviders returns its promise', () => {
      void service.resetProviders();

      expect((gemini as unknown as { clear: jasmine.Spy }).clear).toHaveBeenCalledTimes(1);
      for (const provider of LLM_PROVIDERS.filter(each => each !== 'gemini')) {
        expect(spies()[provider].reinitialize).withContext(provider).toHaveBeenCalledOnceWith();
      }
    });

    it('reports every provider in the status object and counts each one that is up', () => {
      expect(Object.keys(service.providerStatus()).sort()).toEqual([...LLM_PROVIDERS].sort());

      for (const provider of LLM_PROVIDERS) {
        for (const each of LLM_PROVIDERS) {
          spies()[each].isAvailableSignal.and.returnValue(each === provider);
        }
        TestBed.resetTestingModule();
        build();

        expect(service.availableProviders()).withContext(provider).toEqual([provider]);
        expect(service.hasAnyCloudProvider()).withContext(provider).toBeTrue();
        expect(service.hasVisionProvider()).withContext(provider).toBeTrue();
        expect(service.isProviderAvailable(provider)).withContext(provider).toBeTrue();
      }
    });

    it('answers a key test for every provider from that provider alone', async () => {
      for (const provider of LLM_PROVIDERS) {
        for (const each of LLM_PROVIDERS) {
          spies()[each].isAvailable.and.returnValue(each === provider);
        }
        for (const each of LLM_PROVIDERS) {
          expect(await service.testProviderApiKey(each))
            .withContext(`${each} while only ${provider} is up`).toBe(each === provider);
        }
      }
    });

    it('reads work in progress and the last error from every provider', () => {
      for (const provider of LLM_PROVIDERS) {
        for (const each of LLM_PROVIDERS) {
          spies()[each].isProcessing.and.returnValue(each === provider);
          spies()[each].lastError.and.returnValue(each === provider ? `${provider} failed` : null);
        }
        expect(service.isProcessing()).withContext(provider).toBeTrue();
        expect(service.getLastError()).withContext(provider).toBe(`${provider} failed`);
      }
    });
  });

  describe('a bring-up superseded by a reset or a newer bring-up', () => {
    const geminiClear = () => (gemini as unknown as { clear: jasmine.Spy }).clear;
    const openaiArm = () => (openai as unknown as jasmine.SpyObj<GeminiService>).reinitialize;
    const claudeArm = () => (claude as unknown as jasmine.SpyObj<GeminiService>).reinitialize;

    /** Every key a provider was asked to arm, the keyless calls left out. */
    function armedKeys(): unknown[] {
      return [gemini.reinitialize, openaiArm(), claudeArm()]
        .flatMap(spy => spy.calls.allArgs().map(args => args[0]))
        .filter(key => key !== undefined);
    }

    /** Forget the reset's own calls, so what follows is what came after it. */
    function forgetCalls(): void {
      gemini.reinitialize.calls.reset();
      openaiArm().calls.reset();
      claudeArm().calls.reset();
      geminiClear().calls.reset();
    }

    it('arms nothing when the key read lands after a reset', async () => {
      const read = hold<ProviderSecrets>();
      providerKeys.resolve.and.returnValue(read.promise);

      const bringUp = service.initializeProviders();
      try {
        await service.resetProviders();
        forgetCalls();
      } finally {
        read.release(A_KEYS);
      }
      await expectAsync(bringUp).toBeResolved();

      expect(armedKeys()).withContext('keys armed after the reset').toEqual([]);
      expect(geminiClear()).not.toHaveBeenCalled();
      expect(gemini.reinitialize).not.toHaveBeenCalled();
      expect(openaiArm()).not.toHaveBeenCalled();
      expect(claudeArm()).not.toHaveBeenCalled();

      providerKeys.resolve.and.resolveTo(A_KEYS);
      await service.initializeProviders();
      expect(armedKeys()).toEqual(['gA', 'oA', 'cA']);
    });

    it('stops after Gemini when a reset lands while Gemini arms', async () => {
      providerKeys.resolve.and.resolveTo(A_KEYS);
      const geminiArming = hold<void>();
      gemini.reinitialize.and.callFake((key?: string) => key ? geminiArming.promise : Promise.resolve());

      const bringUp = service.initializeProviders();
      try {
        await settle();
        expect(gemini.reinitialize).withContext('the bring-up reached Gemini')
          .toHaveBeenCalledWith('gA', undefined, undefined);
        await service.resetProviders();
        forgetCalls();
      } finally {
        geminiArming.release(undefined);
      }
      await expectAsync(bringUp).toBeResolved();

      expect(openaiArm()).not.toHaveBeenCalled();
      expect(claudeArm()).not.toHaveBeenCalled();
      expect(gemini.reinitialize).not.toHaveBeenCalled();
      expect(geminiClear()).not.toHaveBeenCalled();
    });

    it('stops after OpenAI when a reset lands while OpenAI arms', async () => {
      providerKeys.resolve.and.resolveTo(A_KEYS);
      const openaiArming = hold<void>();
      openaiArm().and.callFake((key?: string) => key ? openaiArming.promise : Promise.resolve());

      const bringUp = service.initializeProviders();
      try {
        await settle();
        expect(openaiArm()).withContext('the bring-up reached OpenAI').toHaveBeenCalledWith('oA');
        await service.resetProviders();
        forgetCalls();
      } finally {
        openaiArming.release(undefined);
      }
      await expectAsync(bringUp).toBeResolved();

      expect(claudeArm()).not.toHaveBeenCalled();
      expect(openaiArm()).not.toHaveBeenCalled();
      expect(gemini.reinitialize).not.toHaveBeenCalled();
      expect(geminiClear()).not.toHaveBeenCalled();
    });

    it("arms only the next account's key when the previous read lands after it", async () => {
      const readA = hold<ProviderSecrets>();
      providerKeys.resolve.and.returnValues(readA.promise, Promise.resolve({ openai: 'oB' }));

      const bringUpA = service.initializeProviders();
      try {
        await service.resetProviders();
        forgetCalls();
        await service.initializeProviders();
        expect(openaiArm()).withContext("the next account's bring-up").toHaveBeenCalledWith('oB');
      } finally {
        readA.release(A_KEYS);
      }
      await expectAsync(bringUpA).toBeResolved();

      expect(openaiArm().calls.mostRecent().args).toEqual(['oB']);
      expect(armedKeys()).withContext('every key armed').toEqual(['oB']);
    });

    it('lets only the newer of two bring-ups over one key read arm', async () => {
      const read = hold<ProviderSecrets>();
      providerKeys.resolve.and.returnValue(read.promise);

      const first = service.initializeProviders();
      const second = service.initializeProviders();
      try {
        await settle();
        expect(providerKeys.resolve).toHaveBeenCalledTimes(2);
      } finally {
        read.release(A_KEYS);
      }
      await Promise.all([first, second]);

      expect(gemini.reinitialize).toHaveBeenCalledOnceWith('gA', undefined, undefined);
      expect(openaiArm()).toHaveBeenCalledOnceWith('oA');
      expect(claudeArm()).toHaveBeenCalledOnceWith('cA');
      expect(geminiClear()).not.toHaveBeenCalled();
    });

    it('reports its own failed read when a newer bring-up over the same read supersedes it', async () => {
      const read = hold<ProviderSecrets>();
      providerKeys.resolve.and.callFake(async () => {
        const keys = await read.promise;
        keyReadFailed.set(true);
        return keys;
      });

      const first = service.initializeProviders();
      const second = service.initializeProviders();
      try {
        await settle();
        expect(providerKeys.resolve).toHaveBeenCalledTimes(2);
      } finally {
        read.release({});
      }

      expect(await first).toEqual({ keyReadFailed: true });
      expect(await second).toEqual({ keyReadFailed: true });
      expect(geminiClear()).toHaveBeenCalledTimes(1);
    });

    it('arms no Gemini model switch whose key read lands after a reset', async () => {
      const read = hold<string | undefined>();
      providerKeys.getKey.and.returnValue(read.promise);

      const switching = service.reinitializeGemini('t', 'v');
      try {
        await service.resetProviders();
        forgetCalls();
      } finally {
        read.release('gA');
      }
      await expectAsync(switching).toBeResolved();

      expect(providerKeys.getKey).toHaveBeenCalledOnceWith('gemini');
      expect(gemini.reinitialize).not.toHaveBeenCalled();

      providerKeys.getKey.and.resolveTo('gA');
      await service.reinitializeGemini('t', 'v');
      expect(gemini.reinitialize)
        .withContext('the same switch, with no reset after it, arms')
        .toHaveBeenCalledOnceWith('gA', 't', 'v');
    });

    it('a Gemini model switch during a bring-up does not stop it', async () => {
      const read = hold<ProviderSecrets>();
      providerKeys.resolve.and.returnValue(read.promise);
      providerKeys.getKey.and.resolveTo('gA');

      const bringUp = service.initializeProviders();
      try {
        await service.reinitializeGemini();
        expect(gemini.reinitialize).withContext('the switch').toHaveBeenCalledWith('gA', undefined, undefined);
      } finally {
        read.release(A_KEYS);
      }
      await bringUp;

      expect(claudeArm()).toHaveBeenCalledWith('cA');
    });

    it('a typed key during a bring-up does not stop it', async () => {
      const read = hold<ProviderSecrets>();
      providerKeys.resolve.and.returnValue(read.promise);

      const bringUp = service.initializeProviders();
      try {
        await service.updateProviderApiKey('openai', 'typed');
        expect(openaiArm()).withContext('the typed key').toHaveBeenCalledWith('typed');
      } finally {
        read.release(A_KEYS);
      }
      await bringUp;

      expect(claudeArm()).toHaveBeenCalledWith('cA');
    });
  });

  describe('updateProviderApiKey', () => {
    it('reinitializes gemini', async () => {
      await service.updateProviderApiKey('gemini', 'k');
      expect(gemini.reinitialize).toHaveBeenCalledWith('k');
    });

    it('reinitializes openai', async () => {
      await service.updateProviderApiKey('openai', 'k');
      expect((openai as unknown as jasmine.SpyObj<GeminiService>).reinitialize).toHaveBeenCalledWith('k');
    });

    it('reinitializes claude', async () => {
      await service.updateProviderApiKey('claude', 'k');
      expect((claude as unknown as jasmine.SpyObj<GeminiService>).reinitialize).toHaveBeenCalledWith('k');
    });

    it('clears gemini for an undefined key rather than re-arming it', async () => {
      await service.updateProviderApiKey('gemini', undefined);
      expect((gemini as unknown as { clear: jasmine.Spy }).clear).toHaveBeenCalledTimes(1);
      expect(gemini.reinitialize).not.toHaveBeenCalled();
    });
  });

  describe('model configuration', () => {
    it('setOpenAIModel delegates to the OpenAI service', () => {
      service.setOpenAIModel('gpt-x');
      expect((openai as unknown as { setModel: jasmine.Spy }).setModel).toHaveBeenCalledWith('gpt-x');
    });

    it('setClaudeModel delegates to the Claude service', () => {
      service.setClaudeModel('claude-x');
      expect((claude as unknown as { setModel: jasmine.Spy }).setModel).toHaveBeenCalledWith('claude-x');
    });

    it('setOpenRouterModel delegates to the OpenRouter service', () => {
      service.setOpenRouterModel('qwen/qwen3.8-flash');
      expect((openrouter as unknown as { setModel: jasmine.Spy }).setModel)
        .toHaveBeenCalledWith('qwen/qwen3.8-flash');
    });

    it('reinitializeGemini uses the stored gemini API key', async () => {
      providerKeys.getKey.and.resolveTo('stored-key');
      await service.reinitializeGemini('t', 'v');
      expect(gemini.reinitialize).toHaveBeenCalledWith('stored-key', 't', 'v');
    });

    it('reinitializeGemini clears Gemini when there is no stored key', async () => {
      providerKeys.getKey.and.resolveTo(undefined);
      await service.reinitializeGemini('t', 'v');
      expect((gemini as unknown as { clear: jasmine.Spy }).clear).toHaveBeenCalledTimes(1);
      expect(gemini.reinitialize).not.toHaveBeenCalled();
    });
  });

  describe('getPreferredProvider', () => {
    it('returns defaults when no user preferences exist', () => {
      auth.currentUser.and.returnValue(null);
      expect(service.getPreferredProvider('insights')).toBe('gemini');
    });

    it('returns the user-configured provider per feature', () => {
      const prefs: LLMProviderPreferences = {
        receiptScanning: 'openai', categorization: 'claude', insights: 'gemini', search: 'claude',
        translation: 'openai',
      };
      auth.currentUser.and.returnValue(createMockUser('u', {
        preferences: { ...createMockUser().preferences, llmProviderPreferences: prefs },
      }));
      expect(service.getPreferredProvider('receiptScanning')).toBe('openai');
      expect(service.getPreferredProvider('categorization')).toBe('claude');
      expect(service.getPreferredProvider('insights')).toBe('gemini');
      expect(service.getPreferredProvider('search')).toBe('claude');
    });

    it('merges defaults for stored preference objects that predate a feature', () => {
      const legacyPrefs = {
        receiptScanning: 'openai', categorization: 'openai', insights: 'openai',
      } as LLMProviderPreferences;
      auth.currentUser.and.returnValue(createMockUser('u', {
        preferences: { ...createMockUser().preferences, llmProviderPreferences: legacyPrefs },
      }));
      expect(service.getPreferredProvider('search')).toBe('gemini');
      expect(service.getPreferredProvider('translation')).toBe('gemini');
      expect(service.getPreferredProvider('insights')).toBe('openai');
    });
  });

  describe('resolveVisionProvider', () => {
    it('skips a preferred text-only provider for a vision-capable fallback', () => {
      const prefs: LLMProviderPreferences = {
        receiptScanning: 'gemini', categorization: 'gemini', insights: 'gemini', search: 'gemini',
        translation: 'gemini',
      };
      auth.currentUser.and.returnValue(createMockUser('u', {
        preferences: { ...createMockUser().preferences, llmProviderPreferences: prefs },
      }));
      gemini.isAvailableSignal.and.returnValue(true);
      (gemini as unknown as { capabilities: ProviderCapabilities }).capabilities = {
        vision: false,
      };
      (openai as unknown as jasmine.SpyObj<GeminiService>).isAvailableSignal.and.returnValue(true);

      expect(service.resolveVisionProvider('translation')).toBe('openai');
    });
  });

  describe('interpretSearchQuery', () => {
    const context = { today: '2026-07-24', baseCurrency: 'USD', categories: [], goals: [], budgets: [] };

    it('routes to the preferred provider', async () => {
      gemini.isAvailableSignal.and.returnValue(true);
      (claude as unknown as jasmine.SpyObj<GeminiService>).isAvailableSignal.and.returnValue(true);
      const prefs: LLMProviderPreferences = {
        receiptScanning: 'gemini', categorization: 'gemini', insights: 'gemini', search: 'claude',
        translation: 'gemini',
      };
      auth.currentUser.and.returnValue(createMockUser('u', {
        preferences: { ...createMockUser().preferences, llmProviderPreferences: prefs },
      }));
      const intent = { kind: 'filter' as const, filters: {} };
      (claude as unknown as jasmine.SpyObj<GeminiService>).interpretSearchQuery.and.resolveTo(intent);

      const result = await service.interpretSearchQuery('coffee', context);

      expect(result).toBe(intent);
      expect((claude as unknown as jasmine.SpyObj<GeminiService>).interpretSearchQuery)
        .toHaveBeenCalledWith('coffee', context);
      expect(gemini.interpretSearchQuery).not.toHaveBeenCalled();
    });

    it('falls back through the provider order when the preferred one is down', async () => {
      (openai as unknown as jasmine.SpyObj<GeminiService>).isAvailableSignal.and.returnValue(true);
      const intent = { kind: 'filter' as const, filters: {} };
      (openai as unknown as jasmine.SpyObj<GeminiService>).interpretSearchQuery.and.resolveTo(intent);

      const result = await service.interpretSearchQuery('coffee', context);
      expect(result).toBe(intent);
    });

    it('throws when no provider is available', async () => {
      await expectAsync(service.interpretSearchQuery('coffee', context))
        .toBeRejectedWithError(/No cloud AI provider available for search/);
    });
  });

  describe('testProviderApiKey', () => {
    it('checks gemini availability', async () => {
      gemini.isAvailable.and.returnValue(true);
      expect(await service.testProviderApiKey('gemini')).toBeTrue();
    });

    it('checks openai availability', async () => {
      (openai as unknown as jasmine.SpyObj<GeminiService>).isAvailable.and.returnValue(true);
      expect(await service.testProviderApiKey('openai')).toBeTrue();
    });

    it('checks claude availability', async () => {
      (claude as unknown as jasmine.SpyObj<GeminiService>).isAvailable.and.returnValue(true);
      expect(await service.testProviderApiKey('claude')).toBeTrue();
    });

    it('returns false for an unknown provider', async () => {
      expect(await service.testProviderApiKey('mystery' as LLMProvider)).toBeFalse();
    });
  });

  describe('provider selection and fallback', () => {
    /** Set which providers report as available. */
    function setAvailability(g: boolean, o: boolean, c: boolean): void {
      gemini.isAvailableSignal.and.returnValue(g);
      (openai as unknown as jasmine.SpyObj<GeminiService>).isAvailableSignal.and.returnValue(o);
      (claude as unknown as jasmine.SpyObj<GeminiService>).isAvailableSignal.and.returnValue(c);
    }

    /** Configure user preferences for a feature. */
    function setPreference(feature: AIFeatureType, provider: LLMProvider): void {
      const base = createMockUser().preferences;
      const prefs: LLMProviderPreferences = {
        receiptScanning: 'gemini', categorization: 'gemini', insights: 'gemini', search: 'gemini',
        translation: 'gemini',
        [feature]: provider,
      };
      auth.currentUser.and.returnValue(createMockUser('u', {
        preferences: { ...base, llmProviderPreferences: prefs },
      }));
    }

    it('uses the preferred provider when it is available', async () => {
      setAvailability(false, true, false);
      setPreference('receiptScanning', 'openai');
      (openai as unknown as jasmine.SpyObj<GeminiService>).parseReceipt.and.resolveTo(sampleReceipt);

      await service.parseReceipt('img');
      expect((openai as unknown as jasmine.SpyObj<GeminiService>).parseReceipt).toHaveBeenCalled();
      expect(gemini.parseReceipt).not.toHaveBeenCalled();
    });

    it('falls back through gemini -> openai -> claude when preferred is down', async () => {
      setAvailability(false, true, false);
      setPreference('receiptScanning', 'claude');
      (openai as unknown as jasmine.SpyObj<GeminiService>).parseReceipt.and.resolveTo(sampleReceipt);

      const result = await service.parseReceipt('img');
      expect(result).toBe(sampleReceipt);
      expect((openai as unknown as jasmine.SpyObj<GeminiService>).parseReceipt).toHaveBeenCalled();
    });

    it('falls back to claude when it is the only one available', async () => {
      setAvailability(false, false, true);
      setPreference('receiptScanning', 'gemini');
      (claude as unknown as jasmine.SpyObj<GeminiService>).parseReceipt.and.resolveTo(sampleReceipt);

      await service.parseReceipt('img');
      expect((claude as unknown as jasmine.SpyObj<GeminiService>).parseReceipt).toHaveBeenCalled();
    });

    describe('with OpenRouter', () => {
      const openrouterSpy = () => openrouter as unknown as jasmine.SpyObj<GeminiService>;
      const features: AIFeatureType[] = ['receiptScanning', 'categorization', 'insights', 'search', 'translation'];

      it('serves every feature that prefers it', () => {
        setAvailability(true, true, true);
        openrouterSpy().isAvailableSignal.and.returnValue(true);

        for (const feature of features) {
          setPreference(feature, 'openrouter');
          expect(service.resolveProvider(feature)).withContext(feature).toBe('openrouter');
          expect(service.resolveVisionProvider(feature)).withContext(feature).toBe('openrouter');
        }
      });

      it('serves every feature when it is the only provider up, whatever the feature prefers', async () => {
        setAvailability(false, false, false);
        openrouterSpy().isAvailableSignal.and.returnValue(true);
        openrouterSpy().parseReceipt.and.resolveTo(sampleReceipt);

        for (const feature of features) {
          expect(service.resolveProvider(feature)).withContext(feature).toBe('openrouter');
        }
        expect(await service.parseReceipt('img')).toBe(sampleReceipt);
        expect(service.hasAnyCloudProvider()).toBeTrue();
        expect(service.hasVisionProvider()).toBeTrue();
        expect(service.availableProviders()).toEqual(['openrouter']);
      });

      const behindOthers: { also: string; up: [boolean, boolean, boolean]; serves: LLMProvider }[] = [
        { also: 'Claude', up: [false, false, true], serves: 'claude' },
        { also: 'OpenAI', up: [false, true, false], serves: 'openai' },
        { also: 'OpenAI and Claude', up: [false, true, true], serves: 'openai' },
      ];
      for (const { also, up, serves } of behindOthers) {
        it(`falls back to ${serves}, not to OpenRouter, while ${also} is up too`, () => {
          openrouterSpy().isAvailableSignal.and.returnValue(true);
          setAvailability(...up);
          setPreference('insights', 'gemini');

          expect(service.resolveProvider('insights')).toBe(serves);
        });
      }

      it('gives way to the next provider in order when it is preferred but down', () => {
        setAvailability(false, true, true);
        setPreference('search', 'openrouter');

        expect(service.resolveProvider('search')).toBe('openai');
      });
    });

    it('throws when no provider is available for receipt scanning', async () => {
      setAvailability(false, false, false);
      await expectAsync(service.parseReceipt('img'))
        .toBeRejectedWithError(/No cloud AI provider available for receiptScanning/);
    });
  });

  describe('receipt scanning delegations', () => {
    beforeEach(() => {
      gemini.isAvailableSignal.and.returnValue(true);
      gemini.parseReceipt.and.resolveTo(sampleReceipt);
      gemini.extractTransactionsFromMultipleImages.and.resolveTo([]);
    });

    it('parseReceipt delegates to gemini', async () => {
      const r = await service.parseReceipt('img');
      expect(r).toBe(sampleReceipt);
      expect(gemini.parseReceipt).toHaveBeenCalledWith('img', undefined);
    });

    it('hands the caller\'s cancellation to the provider', async () => {
      const { signal } = new AbortController();

      await service.parseReceipt('img', { signal });

      expect(gemini.parseReceipt).toHaveBeenCalledWith('img', { signal });
    });

    it('parseReceipt delegates to claude when preferred', async () => {
      (claude as unknown as jasmine.SpyObj<GeminiService>).isAvailableSignal.and.returnValue(true);
      (claude as unknown as jasmine.SpyObj<GeminiService>).parseReceipt.and.resolveTo(sampleReceipt);
      auth.currentUser.and.returnValue(createMockUser('u', {
        preferences: {
          ...createMockUser().preferences,
          llmProviderPreferences: { receiptScanning: 'claude', categorization: 'gemini', insights: 'gemini', search: 'gemini', translation: 'gemini' },
        },
      }));
      await service.parseReceipt('img');
      expect((claude as unknown as jasmine.SpyObj<GeminiService>).parseReceipt).toHaveBeenCalled();
    });

    it('extractTransactionsFromMultipleImages delegates', async () => {
      const extracted: MultiImageExtractedTransaction[] = [];
      gemini.extractTransactionsFromMultipleImages.and.resolveTo(extracted);
      const r = await service.extractTransactionsFromMultipleImages(['a', 'b']);
      expect(r).toBe(extracted);
      expect(gemini.extractTransactionsFromMultipleImages).toHaveBeenCalledWith(
        ['a', 'b'],
        undefined
      );
    });

    it('extractTransactionsFromMultipleImages carries the cancellation through', async () => {
      const { signal } = new AbortController();

      await service.extractTransactionsFromMultipleImages(['a', 'b'], { signal });

      expect(gemini.extractTransactionsFromMultipleImages).toHaveBeenCalledWith(['a', 'b'], {
        signal,
      });
    });

    it('extractTransactionsFromMultipleImages throws when no provider', async () => {
      gemini.isAvailableSignal.and.returnValue(false);
      await expectAsync(service.extractTransactionsFromMultipleImages(['a']))
        .toBeRejectedWithError(/No cloud AI provider available for receiptScanning/);
    });

    it('extractTransactionsFromMultipleImages delegates to claude when preferred', async () => {
      gemini.isAvailableSignal.and.returnValue(false);
      (claude as unknown as jasmine.SpyObj<GeminiService>).isAvailableSignal.and.returnValue(true);
      (claude as unknown as jasmine.SpyObj<GeminiService>).extractTransactionsFromMultipleImages.and.resolveTo([]);
      await service.extractTransactionsFromMultipleImages(['a']);
      expect((claude as unknown as jasmine.SpyObj<GeminiService>).extractTransactionsFromMultipleImages).toHaveBeenCalled();
    });
  });

  describe('categorization delegations', () => {
    const categories: Category[] = [];

    beforeEach(() => {
      gemini.isAvailableSignal.and.returnValue(true);
      gemini.suggestCategory.and.resolveTo('food_groceries');
      gemini.categorizeTransactions.and.resolveTo([]);
      gemini.detectCSVMapping.and.resolveTo({} as CSVColumnMapping);
    });

    it('suggestCategory delegates to gemini', async () => {
      const r = await service.suggestCategory('milk', categories);
      expect(r).toBe('food_groceries');
      expect(gemini.suggestCategory).toHaveBeenCalledWith('milk', categories);
    });

    it('suggestCategory throws when no provider', async () => {
      gemini.isAvailableSignal.and.returnValue(false);
      await expectAsync(service.suggestCategory('milk', categories))
        .toBeRejectedWithError(/No cloud AI provider available for categorization/);
    });

    it('suggestCategory delegates to openai when preferred', async () => {
      gemini.isAvailableSignal.and.returnValue(false);
      (openai as unknown as jasmine.SpyObj<GeminiService>).isAvailableSignal.and.returnValue(true);
      (openai as unknown as jasmine.SpyObj<GeminiService>).suggestCategory.and.resolveTo('x');
      await service.suggestCategory('milk', categories);
      expect((openai as unknown as jasmine.SpyObj<GeminiService>).suggestCategory).toHaveBeenCalled();
    });

    it('categorizeTransactions delegates', async () => {
      const result: CategorizedTransaction[] = [];
      gemini.categorizeTransactions.and.resolveTo(result);
      const r = await service.categorizeTransactions([]);
      expect(r).toBe(result);
    });

    it('categorizeTransactions throws when no provider', async () => {
      gemini.isAvailableSignal.and.returnValue(false);
      await expectAsync(service.categorizeTransactions([]))
        .toBeRejectedWithError(/No cloud AI provider available for categorization/);
    });

    it('categorizeTransactions delegates to claude when preferred', async () => {
      gemini.isAvailableSignal.and.returnValue(false);
      (claude as unknown as jasmine.SpyObj<GeminiService>).isAvailableSignal.and.returnValue(true);
      (claude as unknown as jasmine.SpyObj<GeminiService>).categorizeTransactions.and.resolveTo([]);
      await service.categorizeTransactions([]);
      expect((claude as unknown as jasmine.SpyObj<GeminiService>).categorizeTransactions).toHaveBeenCalled();
    });

    it('detectCSVMapping delegates', async () => {
      const mapping = { dateColumn: 'D' } as CSVColumnMapping;
      gemini.detectCSVMapping.and.resolveTo(mapping);
      const r = await service.detectCSVMapping(['D'], [['1']]);
      expect(r).toBe(mapping);
    });

    it('detectCSVMapping throws when no provider', async () => {
      gemini.isAvailableSignal.and.returnValue(false);
      await expectAsync(service.detectCSVMapping(['D'], [['1']]))
        .toBeRejectedWithError(/No cloud AI provider available for categorization/);
    });

    it('detectCSVMapping delegates to openai when preferred', async () => {
      gemini.isAvailableSignal.and.returnValue(false);
      (openai as unknown as jasmine.SpyObj<GeminiService>).isAvailableSignal.and.returnValue(true);
      (openai as unknown as jasmine.SpyObj<GeminiService>).detectCSVMapping.and.resolveTo({} as CSVColumnMapping);
      await service.detectCSVMapping(['D'], [['1']]);
      expect((openai as unknown as jasmine.SpyObj<GeminiService>).detectCSVMapping).toHaveBeenCalled();
    });
  });

  describe('insights delegations', () => {
    const txns: Transaction[] = [];
    const budgets: Budget[] = [];
    const summary: MonthlyTotal = { income: 1, expense: 1, balance: 0, transactionCount: 0, byCategory: [] };

    beforeEach(() => {
      gemini.isAvailableSignal.and.returnValue(true);
      gemini.generateSpendingSummary.and.resolveTo('summary');
      gemini.getFinancialAdvice.and.resolveTo('advice');
    });

    it('generateSpendingSummary delegates to gemini with all args', async () => {
      const r = await service.generateSpendingSummary(txns, 'June', 'USD', { income: 1, expense: 2 }, budgets, [], 'ctx');
      expect(r).toBe('summary');
      expect(gemini.generateSpendingSummary).toHaveBeenCalledWith(txns, 'June', 'USD', { income: 1, expense: 2 }, budgets, [], 'ctx');
    });

    it('generateSpendingSummary throws when no provider', async () => {
      gemini.isAvailableSignal.and.returnValue(false);
      await expectAsync(service.generateSpendingSummary(txns, 'June', 'USD'))
        .toBeRejectedWithError(/No cloud AI provider available for insights/);
    });

    it('generateSpendingSummary delegates to openai when preferred', async () => {
      gemini.isAvailableSignal.and.returnValue(false);
      (openai as unknown as jasmine.SpyObj<GeminiService>).isAvailableSignal.and.returnValue(true);
      (openai as unknown as jasmine.SpyObj<GeminiService>).generateSpendingSummary.and.resolveTo('o');
      await service.generateSpendingSummary(txns, 'June', 'USD');
      expect((openai as unknown as jasmine.SpyObj<GeminiService>).generateSpendingSummary).toHaveBeenCalled();
    });

    it('generateSpendingSummary delegates to claude when preferred', async () => {
      gemini.isAvailableSignal.and.returnValue(false);
      (claude as unknown as jasmine.SpyObj<GeminiService>).isAvailableSignal.and.returnValue(true);
      (claude as unknown as jasmine.SpyObj<GeminiService>).generateSpendingSummary.and.resolveTo('c');
      await service.generateSpendingSummary(txns, 'June', 'USD');
      expect((claude as unknown as jasmine.SpyObj<GeminiService>).generateSpendingSummary).toHaveBeenCalled();
    });

    it('getFinancialAdvice delegates to gemini', async () => {
      const r = await service.getFinancialAdvice(summary, 'USD', 'this month');
      expect(r).toBe('advice');
      expect(gemini.getFinancialAdvice).toHaveBeenCalledWith(summary, 'USD', 'this month');
    });

    it('getFinancialAdvice throws when no provider', async () => {
      gemini.isAvailableSignal.and.returnValue(false);
      await expectAsync(service.getFinancialAdvice(summary, 'USD'))
        .toBeRejectedWithError(/No cloud AI provider available for insights/);
    });

    it('getFinancialAdvice delegates to openai when preferred', async () => {
      gemini.isAvailableSignal.and.returnValue(false);
      (openai as unknown as jasmine.SpyObj<GeminiService>).isAvailableSignal.and.returnValue(true);
      (openai as unknown as jasmine.SpyObj<GeminiService>).getFinancialAdvice.and.resolveTo('o');
      await service.getFinancialAdvice(summary, 'USD');
      expect((openai as unknown as jasmine.SpyObj<GeminiService>).getFinancialAdvice).toHaveBeenCalled();
    });

    it('getFinancialAdvice delegates to claude when preferred', async () => {
      gemini.isAvailableSignal.and.returnValue(false);
      (claude as unknown as jasmine.SpyObj<GeminiService>).isAvailableSignal.and.returnValue(true);
      (claude as unknown as jasmine.SpyObj<GeminiService>).getFinancialAdvice.and.resolveTo('c');
      await service.getFinancialAdvice(summary, 'USD');
      expect((claude as unknown as jasmine.SpyObj<GeminiService>).getFinancialAdvice).toHaveBeenCalled();
    });
  });

  describe('translateText', () => {
    const translated = { text: 'Rice ball 150', sourceLanguage: 'Japanese' };

    it('routes to the provider preferred for translation', async () => {
      gemini.isAvailableSignal.and.returnValue(true);
      (claude as unknown as jasmine.SpyObj<GeminiService>).isAvailableSignal.and.returnValue(true);
      const prefs: LLMProviderPreferences = {
        receiptScanning: 'gemini', categorization: 'gemini', insights: 'gemini', search: 'gemini',
        translation: 'claude',
      };
      auth.currentUser.and.returnValue(createMockUser('u', {
        preferences: { ...createMockUser().preferences, llmProviderPreferences: prefs },
      }));
      (claude as unknown as jasmine.SpyObj<GeminiService>).translateText.and.resolveTo(translated);

      const result = await service.translateText('おにぎり 150');

      expect(result).toBe(translated);
      expect((claude as unknown as jasmine.SpyObj<GeminiService>).translateText)
        .toHaveBeenCalledWith('おにぎり 150');
      expect(gemini.translateText).not.toHaveBeenCalled();
    });

    it('falls back through the provider order when the preferred one is down', async () => {
      (openai as unknown as jasmine.SpyObj<GeminiService>).isAvailableSignal.and.returnValue(true);
      (openai as unknown as jasmine.SpyObj<GeminiService>).translateText.and.resolveTo(translated);

      expect(await service.translateText('おにぎり 150')).toBe(translated);
    });

    it('throws when no provider is available', async () => {
      await expectAsync(service.translateText('おにぎり 150'))
        .toBeRejectedWithError(/No cloud AI provider available for translation/);
    });
  });

  describe('translateReceiptImage', () => {
    it('throws the vision-gate sentence when nothing can see', async () => {
      gemini.isAvailableSignal.and.returnValue(true);
      (gemini as unknown as { capabilities: ProviderCapabilities }).capabilities = {
        vision: false,
      };

      await expectAsync(service.translateReceiptImage('img')).toBeRejectedWithError(
        'Translating a receipt image needs a vision-capable provider'
      );
    });
  });

  describe('status and info', () => {
    it('isProcessing is true when any provider is processing', () => {
      expect(service.isProcessing()).toBeFalse();
      (claude as unknown as jasmine.SpyObj<GeminiService>).isProcessing.and.returnValue(true);
      expect(service.isProcessing()).toBeTrue();
    });

    it('getLastError returns the first non-null error', () => {
      expect(service.getLastError()).toBeNull();
      (openai as unknown as jasmine.SpyObj<GeminiService>).lastError.and.returnValue('oops');
      expect(service.getLastError()).toBe('oops');
    });

    it('getProviderDisplayName returns a label per provider', () => {
      expect(service.getProviderDisplayName('gemini')).toBe('Google Gemini');
      expect(service.getProviderDisplayName('openai')).toBe('OpenAI (ChatGPT)');
      expect(service.getProviderDisplayName('claude')).toBe('Anthropic Claude');
      expect(service.getProviderDisplayName('openrouter')).toBe('OpenRouter');
    });

    it('getProviderApiKeyUrl returns a URL per provider', () => {
      expect(service.getProviderApiKeyUrl('gemini')).toContain('aistudio.google.com');
      expect(service.getProviderApiKeyUrl('openai')).toContain('platform.openai.com');
      expect(service.getProviderApiKeyUrl('claude')).toContain('console.anthropic.com');
      expect(service.getProviderApiKeyUrl('openrouter')).toBe('https://openrouter.ai/keys');
    });
  });
});

describe('CloudLLMProviderService over the real providers', () => {
  let facade: CloudLLMProviderService;
  let gemini: GeminiService;
  let openai: OpenAIService;
  let claude: ClaudeService;
  let providerKeys: jasmine.SpyObj<ProviderKeyService>;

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

  /** Every key a fake client was built with, in order. */
  let built: string[];
  /**
   * Each provider's loadSdk seam, answered through the gate with a fake SDK
   * module. None of the fakes has a transport, so a client built here can send
   * nothing.
   */
  let loads: { gemini: jasmine.Spy; openai: jasmine.Spy; claude: jasmine.Spy };
  let gate: Promise<void>;
  let openGate: () => void;

  beforeEach(() => {
    const categoryService = jasmine.createSpyObj<CategoryService>('CategoryService', ['categories']);
    const currencyService = jasmine.createSpyObj<CurrencyService>('CurrencyService', [
      'convert',
      'formatAmount',
      'amountInBase',
    ]);
    currencyService.formatAmount.and.callFake(
      (amount: number, code: string) => amount.toFixed(currencyDecimalPlaces(code)));
    const translationService = jasmine.createSpyObj<TranslationService>('TranslationService', [
      't',
      'currentLocale',
    ]);
    categoryService.categories.and.returnValue([]);
    currencyService.convert.and.callFake((amount: number) => amount);
    currencyService.amountInBase.and.callFake(
      (t: { amount: number; amountInBaseCurrency?: number }) => t.amountInBaseCurrency ?? t.amount
    );
    translationService.t.and.callFake((key: string) => key);
    translationService.currentLocale.and.returnValue('en');

    const auth = jasmine.createSpyObj<AuthService>('AuthService', ['currentUser']);
    auth.currentUser.and.returnValue(null);

    providerKeys = jasmine.createSpyObj<ProviderKeyService>(
      'ProviderKeyService',
      ['resolve', 'getKey', 'setKey', 'clearCache'],
      { loadFailed: signal(false) }
    );
    providerKeys.resolve.and.resolveTo({});
    providerKeys.getKey.and.resolveTo(undefined);
    providerKeys.setKey.and.resolveTo(undefined);

    TestBed.configureTestingModule({
      providers: [
        CloudLLMProviderService,
        { provide: CategoryService, useValue: categoryService },
        { provide: CurrencyService, useValue: currencyService },
        { provide: TranslationService, useValue: translationService },
        { provide: AuthService, useValue: auth },
        { provide: ProviderKeyService, useValue: providerKeys },
      ],
    });

    facade = TestBed.inject(CloudLLMProviderService);
    gemini = TestBed.inject(GeminiService);
    openai = TestBed.inject(OpenAIService);
    claude = TestBed.inject(ClaudeService);

    built = [];
    const model = { generateContent: jasmine.createSpy('generateContent') };
    class FakeGoogleGenerativeAI {
      readonly apiKey: string;
      constructor(key: string) {
        this.apiKey = key;
        built.push(key);
      }
      getGenerativeModel(): typeof model { return model; }
    }
    class FakeClient {
      readonly apiKey: string;
      constructor(opts: { apiKey: string }) {
        this.apiKey = opts.apiKey;
        built.push(opts.apiKey);
      }
    }

    gate = new Promise<void>(resolve => { openGate = resolve; });
    const through = (module: unknown) => () => gate.then(() => module);
    const seam = (s: object) => s as unknown as { loadSdk(): Promise<unknown> };
    loads = {
      gemini: spyOn(seam(gemini), 'loadSdk').and.callFake(through({ GoogleGenerativeAI: FakeGoogleGenerativeAI })),
      openai: spyOn(seam(openai), 'loadSdk').and.callFake(through({ default: FakeClient })),
      claude: spyOn(seam(claude), 'loadSdk').and.callFake(through({ default: FakeClient })),
    };
  });

  afterEach(() => openGate());

  const keyOf = (s: object) => (s as unknown as { currentApiKey: string | null }).currentApiKey;

  it('leaves every provider down when a reset lands while Gemini imports', async () => {
    providerKeys.resolve.and.resolveTo(A_KEYS);

    const bringUp = facade.initializeProviders();
    try {
      await settle();
      expect(loads.gemini).withContext("the bring-up parked in Gemini's import").toHaveBeenCalledTimes(1);
      await facade.resetProviders();
    } finally {
      openGate();
    }
    await expectAsync(bringUp).toBeResolved();
    await expectAsync(loads.gemini.calls.mostRecent().returnValue).toBeResolved();

    expect(gemini.isAvailable()).withContext('Gemini').toBeFalse();
    expect(openai.isAvailable()).withContext('OpenAI').toBeFalse();
    expect(claude.isAvailable()).withContext('Claude').toBeFalse();
    expect(facade.availableProviders()).toEqual([]);
    expect(built).withContext('clients built').toEqual([]);

    await facade.initializeProviders();
    expect(facade.availableProviders()).toEqual(['gemini', 'openai', 'claude']);
    expect(built).toEqual(['gA', 'oA', 'cA']);
  });

  it("arms only the next account's key when it comes up while the previous one is parked", async () => {
    providerKeys.resolve.and.returnValues(Promise.resolve(A_KEYS), Promise.resolve({ openai: 'oB' }));

    const bringUpA = facade.initializeProviders();
    try {
      await settle();
      expect(loads.gemini).withContext("the bring-up parked in Gemini's import").toHaveBeenCalledTimes(1);
      await facade.resetProviders();
      gate = Promise.resolve();
      await facade.initializeProviders();
      expect(openai.isAvailable()).withContext("the next account's OpenAI").toBeTrue();
    } finally {
      openGate();
    }
    await expectAsync(bringUpA).toBeResolved();

    expect((openai as unknown as { client: { apiKey: string } | null }).client?.apiKey).toBe('oB');
    expect(keyOf(openai)).toBe('oB');
    expect(gemini.isAvailable()).withContext('Gemini').toBeFalse();
    expect(claude.isAvailable()).withContext('Claude').toBeFalse();
    expect(facade.availableProviders()).toEqual(['openai']);
    expect(built).withContext('clients built').toEqual(['oB']);
  });

  it("leaves Claude down when a reset lands while OpenAI imports", async () => {
    providerKeys.resolve.and.resolveTo({ openai: 'oA', claude: 'cA' });

    const bringUp = facade.initializeProviders();
    try {
      await settle();
      expect(loads.openai).withContext("the bring-up parked in OpenAI's import").toHaveBeenCalledTimes(1);
      await facade.resetProviders();
    } finally {
      openGate();
    }
    await expectAsync(bringUp).toBeResolved();
    await expectAsync(loads.openai.calls.mostRecent().returnValue).toBeResolved();

    expect(claude.isAvailable()).withContext('Claude').toBeFalse();
    expect(loads.claude).withContext("Claude's import").not.toHaveBeenCalled();
    expect(keyOf(claude)).withContext("Claude's key").toBeNull();
    expect(openai.isAvailable()).withContext('OpenAI').toBeFalse();
    expect(facade.availableProviders()).toEqual([]);
    expect(built).withContext('clients built').toEqual([]);
  });

  describe('with a build that ships its own Gemini key', () => {
    const ENV_KEY = 'env-key-from-build';

    afterEach(() => {
      delete env.geminiApiKey;
    });

    /** Down everywhere a caller can read it, and never built on the environment key. */
    function expectGeminiDown(): void {
      expect(gemini.isAvailable()).withContext('isAvailable').toBeFalse();
      expect(gemini.isAvailableSignal()).withContext('the signal').toBeFalse();
      expect(facade.providerStatus().gemini).withContext('the façade status').toBeFalse();
      expect(gemini.capabilities.vision).withContext('vision').toBeFalse();
      expect(built).withContext('clients built').not.toContain(ENV_KEY);
    }

    it('a cleared key leaves Gemini down', async () => {
      env.geminiApiKey = ENV_KEY;
      openGate();

      await facade.updateProviderApiKey('gemini', 'gA');
      expect(gemini.isAvailable()).withContext('armed on the typed key').toBeTrue();
      expect(built).toEqual(['gA']);
      built.length = 0;

      await facade.updateProviderApiKey('gemini', undefined);

      expectGeminiDown();
      expect(built).withContext('clients built').toEqual([]);
    });

    it('an empty key leaves Gemini down', async () => {
      env.geminiApiKey = ENV_KEY;
      openGate();

      await facade.updateProviderApiKey('gemini', 'gA');
      expect(gemini.isAvailable()).withContext('armed on the typed key').toBeTrue();
      expect(built).toEqual(['gA']);
      built.length = 0;

      await facade.updateProviderApiKey('gemini', '');

      expectGeminiDown();
      expect(built).withContext('clients built').toEqual([]);
    });

    it('a model switch with no stored key leaves Gemini down', async () => {
      env.geminiApiKey = ENV_KEY;
      openGate();

      providerKeys.getKey.and.resolveTo('gA');
      await facade.reinitializeGemini('t', 'v');
      expect(gemini.isAvailable()).withContext('armed on the stored key').toBeTrue();
      expect(gemini.capabilities.vision).withContext('vision on the stored key').toBeTrue();
      expect(built).toEqual(['gA']);
      built.length = 0;

      providerKeys.getKey.and.resolveTo(undefined);
      await facade.reinitializeGemini('t', 'v');

      expectGeminiDown();
      expect(built).withContext('clients built').toEqual([]);
    });

    it('a keyless bring-up leaves Gemini down', async () => {
      env.geminiApiKey = ENV_KEY;
      openGate();
      providerKeys.resolve.and.resolveTo({});

      await facade.initializeProviders();

      expectGeminiDown();
      expect(facade.availableProviders()).toEqual([]);
      expect(built).withContext('clients built').toEqual([]);
    });
  });
});
