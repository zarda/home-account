import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideRouter } from '@angular/router';
import { initializeApp, deleteApp, FirebaseApp } from '@angular/fire/app';
import { getAuth, connectAuthEmulator, signInAnonymously, Auth } from '@angular/fire/auth';
import { getFirestore, connectFirestoreEmulator, Firestore } from '@angular/fire/firestore';

import { AuthService } from './auth.service';
import { CloudLLMProviderBase } from './cloud-llm-provider.base';
import { CloudLLMProviderService } from './cloud-llm-provider.service';
import { GeminiService } from './gemini.service';
import { OpenAIService } from './openai.service';
import { ClaudeService } from './claude.service';
import { OpenRouterService } from './openrouter.service';
import { FirestoreService } from './firestore.service';
import { NoteTranslationService } from './note-translation.service';
import { ProviderKeyService } from './provider-key.service';
import { AIStrategyService } from './ai-strategy.service';
import {
  AIModelOption,
  CLAUDE_MODELS,
  DEFAULT_TEXT_MODEL,
  DEFAULT_VISION_MODEL,
  OPENAI_MODELS,
  OPENROUTER_MODELS,
  acceptsSampling,
} from '../config/ai-models';
import { LLM_PROVIDERS } from '../config/llm-providers';
import { languageInstruction, renderPrompt } from '../prompts';
import { silenceFirebaseWarnings } from './testing/silence-firebase-warnings';
import { stripProviderKeys } from './testing/provider-keys';
silenceFirebaseWarnings();
stripProviderKeys();

describe('cloud LLM providers (emulator smoke test)', () => {
  const FIRESTORE_HOST = '127.0.0.1';
  const FIRESTORE_PORT = 8080;
  const AUTH_URL = 'http://127.0.0.1:9099';
  const RATES_CACHE_KEY = 'home-account.exchangeRates';

  let app: FirebaseApp;
  let auth: Auth;
  let firestore: Firestore;
  let uid: string;

  let facade: CloudLLMProviderService;
  let gemini: GeminiService;
  let openai: OpenAIService;
  let claude: ClaudeService;
  let openrouter: OpenRouterService;

  beforeAll(async () => {
    localStorage.setItem(
      RATES_CACHE_KEY,
      JSON.stringify({ rates: { USD: 1, EUR: 0.9, JPY: 150 }, lastUpdatedMs: Date.now() })
    );

    app = initializeApp(
      { apiKey: 'fake-api-key', projectId: 'demo-home-account' },
      `cloud-llm-smoke-${Date.now()}`
    );

    auth = getAuth(app);
    connectAuthEmulator(auth, AUTH_URL, { disableWarnings: true });

    firestore = getFirestore(app);
    connectFirestoreEmulator(firestore, FIRESTORE_HOST, FIRESTORE_PORT);

    const credential = await signInAnonymously(auth);
    uid = credential.user.uid;
  });

  afterAll(async () => {
    localStorage.removeItem(RATES_CACHE_KEY);
    await deleteApp(app).catch(() => undefined);
  });

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideRouter([]),
        { provide: Firestore, useValue: firestore },
        { provide: Auth, useValue: auth },
        {
          provide: AuthService,
          useValue: { userId: () => uid, currentUser: () => null },
        },
      ],
    });

    facade = TestBed.inject(CloudLLMProviderService);
    gemini = TestBed.inject(GeminiService);
    openai = TestBed.inject(OpenAIService);
    claude = TestBed.inject(ClaudeService);
    openrouter = TestBed.inject(OpenRouterService);

    await facade.resetProviders();
  });

  it('constructs every provider on the shared base', () => {
    expect(facade).toBeTruthy();

    for (const provider of [gemini, openai, claude, openrouter]) {
      expect(provider instanceof CloudLLMProviderBase).toBeTrue();
      expect(provider.isProcessing()).toBeFalse();
      expect(provider.lastError()).toBeNull();
    }
  });

  it('reports every provider unconfigured until a key is supplied', () => {
    for (const provider of [gemini, openai, claude, openrouter]) {
      expect(provider.isAvailable()).toBeFalse();
      expect(provider.isAvailableSignal()).toBeFalse();
    }

    expect(facade.hasAnyCloudProvider()).toBeFalse();
    expect(facade.availableProviders()).toEqual([]);
  });

  it('flips availability when a key arrives, and records no error doing it', async () => {
    for (const name of LLM_PROVIDERS) {
      await facade.updateProviderApiKey(name, 'fake-key-for-the-smoke');
    }

    for (const provider of [gemini, openai, claude, openrouter]) {
      expect(provider.isAvailable()).toBeTrue();
      expect(provider.isAvailableSignal()).toBeTrue();
      expect(provider.lastError()).toBeNull();
    }

    expect(facade.availableProviders()).toEqual([...LLM_PROVIDERS]);
    expect(facade.hasAnyCloudProvider()).toBeTrue();
  });

  it('tears every provider down on reset, through the paths the façade uses', async () => {
    for (const name of LLM_PROVIDERS) {
      await facade.updateProviderApiKey(name, 'fake-key-for-the-smoke');
    }
    expect(facade.availableProviders().length).toBe(LLM_PROVIDERS.length);

    await facade.resetProviders();

    for (const provider of [gemini, openai, claude, openrouter]) {
      expect(provider.isAvailable()).toBeFalse();
      expect(provider.isAvailableSignal()).toBeFalse();
    }
    expect(facade.hasAnyCloudProvider()).toBeFalse();
  });

  it('offers the note translation on every real adapter', async () => {
    for (const provider of [gemini, openai, claude, openrouter]) {
      expect(typeof provider.translateText).toBe('function');
    }

    await expectAsync(facade.translateText('おにぎり 150')).toBeRejectedWithError(
      /No cloud AI provider available for translation/
    );

    expect(TestBed.inject(NoteTranslationService).available()).toBeFalse();
  });

  it('keeps the model switches reachable through the façade, which the adapter interface does not name', () => {
    expect(() => facade.setOpenAIModel('gpt-smoke-test')).not.toThrow();
    expect(() => facade.setClaudeModel('claude-smoke-test')).not.toThrow();
    expect(() => facade.setOpenRouterModel('vendor/smoke-test')).not.toThrow();
  });

  describe('model catalog sweep', () => {
    interface Armable {
      client: unknown;
      available: { set(value: boolean): void };
    }
    /**
     * A provider's client and availability signal, reached through a cast so
     * each is armed by hand with a fake. Not through updateProviderApiKey,
     * which would build the vendor's real SDK client around the fake key, one
     * request away from a vendor host.
     */
    const internals = (provider: OpenAIService | ClaudeService | OpenRouterService): Armable =>
      provider as unknown as Armable;

    const NOTE = 'おにぎり 150';
    const ANSWER = JSON.stringify({ translation: 'Rice ball 150', sourceLanguage: 'Japanese' });
    const NEVER_SENT = ['reasoning', 'thinking', 'output_config'];

    /** The temperature the registry declares for the prompt the sweep sends. */
    const declaredTemperature = () =>
      renderPrompt('translateNote', {
        text: NOTE,
        languageInstruction: languageInstruction('en'),
      }).temperature;

    interface Sweep {
      provider: 'openai' | 'claude' | 'openrouter';
      swept: OpenAIService | ClaudeService | OpenRouterService;
      other: OpenAIService | ClaudeService | OpenRouterService;
      models: AIModelOption[];
      select: (modelId: string) => void;
      /** The swept fake's request method, and the client around it. */
      request: jasmine.Spy;
      sweptClient: unknown;
      /** The same for the provider that must stay out of it. */
      tripwire: jasmine.Spy;
      otherClient: unknown;
    }

    async function sweepCatalog(sweep: Sweep): Promise<void> {
      await sweep.other.reinitialize();
      internals(sweep.other).client = sweep.otherClient;

      internals(sweep.swept).client = sweep.sweptClient;
      internals(sweep.swept).available.set(true);

      expect(facade.availableProviders()).toEqual([sweep.provider]);
      expect(facade.resolveProvider('translation')).toBe(sweep.provider);

      for (const { id } of sweep.models) {
        sweep.request.calls.reset();
        sweep.select(id);

        const translated = await facade.translateText(NOTE);

        expect(translated).withContext(id).toEqual({
          text: 'Rice ball 150',
          sourceLanguage: 'Japanese',
        });
        expect(sweep.request.calls.count()).withContext(id).toBe(1);

        const envelope = sweep.request.calls.mostRecent().args[0] as Record<string, unknown>;
        expect(envelope['model']).withContext(id).toBe(id);
        expect('temperature' in envelope)
          .withContext(`${id}: temperature present`)
          .toBe(acceptsSampling(id));
        if (acceptsSampling(id)) {
          expect(envelope['temperature']).withContext(id).toBe(declaredTemperature());
        }
        for (const key of NEVER_SENT) {
          expect(key in envelope).withContext(`${id}: ${key}`).toBeFalse();
        }
      }

      expect(sweep.tripwire).not.toHaveBeenCalled();
    }

    it('sends every OpenAI id as its own model, with no sampling, reasoning or effort key', async () => {
      const request = jasmine.createSpy('responses.create').and.resolveTo({ output_text: ANSWER });
      const tripwire = jasmine
        .createSpy('messages.create')
        .and.rejectWith(new Error('routed to Claude'));

      await sweepCatalog({
        provider: 'openai',
        swept: openai,
        other: claude,
        models: OPENAI_MODELS,
        select: id => facade.setOpenAIModel(id),
        request,
        sweptClient: { responses: { create: request } },
        tripwire,
        otherClient: { messages: { create: tripwire } },
      });
    });

    it('sends every Claude id as its own model, with temperature only where the catalog accepts it', async () => {
      const request = jasmine.createSpy('messages.create').and.resolveTo({
        content: [{ type: 'text', text: ANSWER }],
      });
      const tripwire = jasmine
        .createSpy('responses.create')
        .and.rejectWith(new Error('routed to OpenAI'));

      await sweepCatalog({
        provider: 'claude',
        swept: claude,
        other: openai,
        models: CLAUDE_MODELS,
        select: id => facade.setClaudeModel(id),
        request,
        sweptClient: { messages: { create: request } },
        tripwire,
        otherClient: { responses: { create: tripwire } },
      });
    });

    it('sends every OpenRouter id as its own model on chat completions, with its temperature and no reasoning key', async () => {
      const request = jasmine.createSpy('chat.completions.create').and.resolveTo({
        choices: [{ finish_reason: 'stop', message: { role: 'assistant', content: ANSWER } }],
      });
      const tripwire = jasmine
        .createSpy('responses.create')
        .and.rejectWith(new Error('routed to OpenAI'));

      await sweepCatalog({
        provider: 'openrouter',
        swept: openrouter,
        other: openai,
        models: OPENROUTER_MODELS,
        select: id => facade.setOpenRouterModel(id),
        request,
        sweptClient: { chat: { completions: { create: request } } },
        tripwire,
        otherClient: { responses: { create: tripwire } },
      });

      expect(OPENROUTER_MODELS.every(model => acceptsSampling(model.id))).toBeTrue();
      const envelope = request.calls.mostRecent().args[0] as Record<string, unknown>;
      expect(Object.keys(envelope).sort()).toEqual(['max_tokens', 'messages', 'model', 'temperature']);
    });
  });

  it('arms Gemini on the catalog defaults the app actually boots with', async () => {
    const keys = TestBed.inject(ProviderKeyService);
    await keys.setKey('gemini', 'fake-key-for-the-smoke');
    try {
      await expectAsync(
        facade.reinitializeGemini(DEFAULT_TEXT_MODEL, DEFAULT_VISION_MODEL),
      ).toBeResolved();

      expect(gemini.isAvailable()).toBeTrue();
      expect(gemini.capabilities.vision).toBeTrue();
      expect(gemini.lastError()).toBeNull();
    } finally {
      await keys.setKey('gemini', undefined);
    }
  });

  it('says the providers are ready only once a stored key has armed Gemini', async () => {
    const keys = TestBed.inject(ProviderKeyService);
    await keys.setKey('gemini', 'fake-key-for-the-smoke');
    try {
      await facade.resetProviders();
      expect(gemini.isAvailable()).toBeFalse();

      const strategy = TestBed.inject(AIStrategyService);
      const ready = await strategy.cloudProvidersReady();
      const armed = gemini.isAvailable();

      expect(ready).toBeTrue();
      expect(armed).toBeTrue();
      expect(facade.availableProviders()).toEqual(['gemini']);
    } finally {
      await keys.setKey('gemini', undefined);
    }
  });

  it('says the providers are ready, with none up, when the account stores no key', async () => {
    const strategy = TestBed.inject(AIStrategyService);

    await expectAsync(strategy.cloudProvidersReady()).toBeResolvedTo(true);

    expect(TestBed.inject(ProviderKeyService).keys()).toEqual({});
    expect(facade.hasAnyCloudProvider()).toBeFalse();
  });

  it('waits for a key saved through the strategy', async () => {
    const strategy = TestBed.inject(AIStrategyService);
    const keys = TestBed.inject(ProviderKeyService);
    await expectAsync(strategy.cloudProvidersReady()).toBeResolvedTo(true);
    expect(gemini.isAvailable()).toBeFalse();

    try {
      const save = strategy.applyProviderKey('gemini', 'fake-key-for-the-smoke');
      const ready = await strategy.cloudProvidersReady();
      const armed = gemini.isAvailable();

      expect(ready).toBeTrue();
      expect(armed).toBeTrue();

      await save;
      expect(keys.keys()).toEqual({ gemini: 'fake-key-for-the-smoke' });
    } finally {
      await strategy.applyProviderKey('gemini', undefined);
    }

    expect(keys.keys()).toEqual({});
    expect(gemini.isAvailable()).toBeFalse();
  });

  it('reads the keys once more when the wait ends online after a failed read', async () => {
    const keys = TestBed.inject(ProviderKeyService);
    await keys.setKey('gemini', 'fake-key-for-the-smoke');
    try {
      await facade.resetProviders();
      expect(gemini.isAvailable()).toBeFalse();

      const secrets = `users/${uid}/secrets/providers`;
      const firestoreService = TestBed.inject(FirestoreService);
      const callThrough = firestoreService.getDocument.bind(firestoreService);
      let refused = false;
      const read = spyOn(firestoreService, 'getDocument').and.callFake(
        <T>(path: string): Promise<T | null> => {
          if (path === secrets && !refused) {
            refused = true;
            return Promise.reject(new Error('Failed to get document because the client is offline.'));
          }
          return callThrough<T>(path);
        }
      );
      const warn = spyOn(console, 'warn');

      const strategy = TestBed.inject(AIStrategyService);
      const ready = await strategy.cloudProvidersReady();
      const armed = gemini.isAvailable();

      expect(ready).toBeTrue();
      expect(armed).toBeTrue();
      expect(read.calls.allArgs()).toEqual([[secrets], [secrets]]);
      expect(warn).toHaveBeenCalledOnceWith('[ProviderKey] Keys unavailable:', jasmine.any(Error));
    } finally {
      await keys.setKey('gemini', undefined);
    }
  });
});

describe('cloud LLM providers across an account switch', () => {
  const FIRESTORE_HOST = '127.0.0.1';
  const FIRESTORE_PORT = 8080;
  const AUTH_URL = 'http://127.0.0.1:9099';
  const RATES_CACHE_KEY = 'home-account.exchangeRates';

  /**
   * Its own app and its own rates-cache seed, not the suite above's: this
   * describe signs accounts in and out, and jasmine runs describes in a random
   * order.
   */
  let app: FirebaseApp;
  let auth: Auth;
  let firestore: Firestore;
  /**
   * The account the AuthService double reports: a signal, so the strategy's
   * effect sees each switch the way it sees one in the app.
   */
  const signedInAs = signal<string | null>(null);

  beforeAll(() => {
    localStorage.setItem(
      RATES_CACHE_KEY,
      JSON.stringify({ rates: { USD: 1, EUR: 0.9, JPY: 150 }, lastUpdatedMs: Date.now() })
    );

    app = initializeApp(
      { apiKey: 'fake-api-key', projectId: 'demo-home-account' },
      `cloud-llm-switch-smoke-${Date.now()}`
    );

    auth = getAuth(app);
    connectAuthEmulator(auth, AUTH_URL, { disableWarnings: true });

    firestore = getFirestore(app);
    connectFirestoreEmulator(firestore, FIRESTORE_HOST, FIRESTORE_PORT);
  });

  afterAll(async () => {
    localStorage.removeItem(RATES_CACHE_KEY);
    await auth.signOut().catch(() => undefined);
    await deleteApp(app).catch(() => undefined);
  });

  beforeEach(() => {
    signedInAs.set(null);
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideRouter([]),
        { provide: Firestore, useValue: firestore },
        { provide: Auth, useValue: auth },
        { provide: AuthService, useValue: { userId: signedInAs.asReadonly(), currentUser: () => null } },
      ],
    });
  });

  /**
   * A new anonymous account, signed out first because signInAnonymously
   * reuses a signed-in anonymous user. A real one rather than a stub id,
   * because the key document is readable by its owner only.
   */
  async function freshUser(): Promise<string> {
    await auth.signOut().catch(() => undefined);
    const credential = await signInAnonymously(auth);
    return credential.user.uid;
  }

  async function waitFor(predicate: () => boolean, what: string, timeoutMs = 10000): Promise<void> {
    const start = Date.now();
    while (!predicate()) {
      if (Date.now() - start > timeoutMs) throw new Error(`timed out waiting for ${what}`);
      await new Promise(resolve => setTimeout(resolve, 25));
    }
  }

  const keyedProviders = [
    { name: 'openai', label: 'OpenAI', service: OpenAIService },
    { name: 'openrouter', label: 'OpenRouter', service: OpenRouterService },
  ] as const;

  for (const { name, label, service } of keyedProviders) {
    it(`arms nothing on the departing account's ${label} key once the next account is signed in`, async () => {
      const a = await freshUser();
      signedInAs.set(a);
      const keys = TestBed.inject(ProviderKeyService);
      await keys.setKey(name, 'fake-key-for-the-smoke');
      let keysDeleted = false;

      const facade = TestBed.inject(CloudLLMProviderService);
      const provider = TestBed.inject<OpenAIService | OpenRouterService>(service);

      const svc = provider as unknown as { loadSdk(): Promise<unknown> };
      const real = svc.loadSdk.bind(svc);
      let release!: () => void;
      const gate = new Promise<void>(resolve => { release = resolve; });
      const loadSdk = spyOn(svc, 'loadSdk').and.callFake(() => gate.then(real));
      /** Spied before the strategy is built, since its constructor starts the first bring-up. */
      const bringUps = spyOn(facade, 'initializeProviders').and.callThrough();

      try {
        const strategy = TestBed.inject(AIStrategyService);
        TestBed.tick();
        await waitFor(() => loadSdk.calls.count() > 0, `${label}'s import for A's key`);

        await keys.deleteAll();
        keysDeleted = true;

        await auth.signOut();
        signedInAs.set(null);
        TestBed.tick();

        const b = await freshUser();
        signedInAs.set(b);
        TestBed.tick();

        expect(await strategy.cloudProvidersReady()).toBeTrue();
        expect(facade.hasAnyCloudProvider()).toBeFalse();
      } finally {
        release();
        if (!keysDeleted && auth.currentUser?.uid === a && signedInAs() === a) {
          await keys.deleteAll().catch(() => undefined);
        }
      }

      await Promise.all(loadSdk.calls.all().map(call => call.returnValue));
      await Promise.all(bringUps.calls.all().map(call => call.returnValue));

      expect(provider.isAvailable()).toBeFalse();
      expect(facade.availableProviders()).toEqual([]);
      expect(keys.keys()).toEqual({});
    });
  }

  it("starts no further arm on the departing account's keys once its Gemini import lands", async () => {
    const a = await freshUser();
    signedInAs.set(a);
    const keys = TestBed.inject(ProviderKeyService);
    await keys.setKey('gemini', 'fake-key-for-the-smoke');
    await keys.setKey('openai', 'fake-key-for-the-smoke');
    let keysDeleted = false;

    const facade = TestBed.inject(CloudLLMProviderService);
    const gemini = TestBed.inject(GeminiService);
    const openai = TestBed.inject(OpenAIService);
    const claude = TestBed.inject(ClaudeService);

    const svc = gemini as unknown as { loadSdk(): Promise<unknown> };
    const real = svc.loadSdk.bind(svc);
    let release!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    const geminiLoadSdk = spyOn(svc, 'loadSdk').and.callFake(() => gate.then(real));
    const openaiLoadSdk = spyOn(
      openai as unknown as { loadSdk(): Promise<unknown> },
      'loadSdk'
    ).and.callThrough();
    /** Spied before the strategy is built, since its constructor starts the first bring-up. */
    const bringUps = spyOn(facade, 'initializeProviders').and.callThrough();

    try {
      const strategy = TestBed.inject(AIStrategyService);
      TestBed.tick();
      await waitFor(() => geminiLoadSdk.calls.count() > 0, "Gemini's import for A's key");

      await keys.deleteAll();
      keysDeleted = true;

      await auth.signOut();
      signedInAs.set(null);
      TestBed.tick();

      const b = await freshUser();
      signedInAs.set(b);
      TestBed.tick();

      expect(await strategy.cloudProvidersReady()).toBeTrue();
      expect(facade.hasAnyCloudProvider()).toBeFalse();
    } finally {
      release();
      if (!keysDeleted && auth.currentUser?.uid === a && signedInAs() === a) {
        await keys.deleteAll().catch(() => undefined);
      }
    }

    await Promise.all(geminiLoadSdk.calls.all().map(call => call.returnValue));
    await Promise.all(bringUps.calls.all().map(call => call.returnValue));

    expect(gemini.isAvailable()).withContext('Gemini').toBeFalse();
    expect(openai.isAvailable()).withContext('OpenAI').toBeFalse();
    expect(claude.isAvailable()).withContext('Claude').toBeFalse();
    expect(TestBed.inject(OpenRouterService).isAvailable()).withContext('OpenRouter').toBeFalse();
    expect(facade.availableProviders()).toEqual([]);
    expect(openaiLoadSdk.calls.count()).withContext("OpenAI's imports").toBe(0);
    expect(keys.keys()).toEqual({});
  });
});
