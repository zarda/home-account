import { TestBed } from '@angular/core/testing';
import type OpenAI from 'openai';
import { OPENROUTER_BASE_URL, OpenRouterService } from './openrouter.service';
import { CategoryService } from './category.service';
import { CurrencyService } from './currency.service';
import { TranslationService } from './translation.service';
import { ProviderResponse } from './cloud-llm-provider.base';
import { AIRequestOptions } from './llm-provider.interface';
import { PromptId, RenderedPrompt, languageInstruction, renderPrompt } from '../prompts';
import { AI_ANSWER_INCOMPLETE, parseAIError } from '../utils/ai-error.utils';
import { defaultCategories } from '../utils/category-merge.utils';
import { DEFAULT_OPENROUTER_MODEL, OPENROUTER_MODELS } from '../config/ai-models';

type ChatCompletion = OpenAI.Chat.Completions.ChatCompletion;
type FinishReason = ChatCompletion['choices'][number]['finish_reason'];

/** The one call the service makes on its client. */
interface FakeChatClient {
  chat: { completions: { create: jasmine.Spy } };
}

function makeFakeClient(): FakeChatClient {
  return { chat: { completions: { create: jasmine.createSpy('create') } } };
}

/** A chat completion, as much of it as the transport reads. */
function completion(text: string | null, finishReason: FinishReason = 'stop'): Pick<ChatCompletion, 'choices'> {
  return {
    choices: [{
      index: 0,
      finish_reason: finishReason,
      logprobs: null,
      message: { role: 'assistant', content: text, refusal: null },
    }],
  };
}

/** An SDK import the case holds open, then lands or fails when it chooses. */
interface HeldImport {
  promise: Promise<unknown>;
  land(module: unknown): void;
  fail(error: Error): void;
}

function holdImport(): HeldImport {
  let land!: (module: unknown) => void;
  let fail!: (error: Error) => void;
  const promise = new Promise<unknown>((resolve, reject) => {
    land = resolve;
    fail = reject;
  });
  return { promise, land, fail };
}

/** The two transports, reached past their protection the way the parity spec does. */
interface Transport {
  sendText(promptId: PromptId, rendered: RenderedPrompt): Promise<ProviderResponse>;
  sendVision(
    promptId: PromptId,
    rendered: RenderedPrompt,
    imagesBase64: string[],
    options?: AIRequestOptions
  ): Promise<ProviderResponse>;
}

const RECEIPT = '{"suggestedCategory":"Other"}';

describe('OpenRouterService', () => {
  let service: OpenRouterService;

  function setClient(client: FakeChatClient | null): void {
    (service as unknown as { client: unknown }).client = client;
  }

  function transport(): Transport {
    return service as unknown as Transport;
  }

  function spyLoadSdk(): jasmine.Spy {
    return spyOn(service as unknown as { loadSdk: () => Promise<unknown> }, 'loadSdk');
  }

  /** A prompt no registry entry renders today: one with a system text of its own. */
  function rendered(overrides: Partial<RenderedPrompt> = {}): RenderedPrompt {
    return { user: 'What is this?', expects: 'plainText', maxOutputTokens: 321, temperature: 0.2, ...overrides };
  }

  beforeEach(() => {
    const categoryService = jasmine.createSpyObj<CategoryService>('CategoryService', [
      'categories',
      'categoriesOrDefaults',
    ]);
    categoryService.categories.and.returnValue([]);
    categoryService.categoriesOrDefaults.and.callFake(() => defaultCategories());
    const currencyService = jasmine.createSpyObj<CurrencyService>('CurrencyService', [
      'convert',
      'formatAmount',
      'amountInBase',
    ]);
    const translationService = jasmine.createSpyObj<TranslationService>('TranslationService', [
      't',
      'currentLocale',
    ]);
    translationService.t.and.callFake((key: string) => key);
    translationService.currentLocale.and.returnValue('en');

    TestBed.configureTestingModule({
      providers: [
        OpenRouterService,
        { provide: CategoryService, useValue: categoryService },
        { provide: CurrencyService, useValue: currencyService },
        { provide: TranslationService, useValue: translationService },
      ],
    });
    service = TestBed.inject(OpenRouterService);
  });

  describe('before a key is supplied', () => {
    it('is not available, by its handle or by its signal', () => {
      expect(service.isAvailable()).toBeFalse();
      expect(service.isAvailableSignal()).toBeFalse();
    });

    it('says it can read images, every model in its list taking them', () => {
      expect(service.capabilities).toEqual({ vision: true });
    });

    it('refuses a request in its own name', async () => {
      await expectAsync(service.translateText('hello')).toBeRejectedWithError('OpenRouter client not available');
    });
  });

  describe('reinitialize', () => {
    /** Records what each client was built with. */
    class FakeOpenAI {
      constructor(readonly options: { apiKey: string; baseURL?: string; dangerouslyAllowBrowser?: boolean }) {}
    }
    const sdk = { default: FakeOpenAI };

    const internals = () =>
      service as unknown as { client: FakeOpenAI | null; currentApiKey: string | null };

    it('builds its client at OpenRouter\'s address, for a browser, on the key it was given', async () => {
      spyLoadSdk().and.resolveTo(sdk);

      await service.reinitialize('made-up-key');

      expect(internals().client?.options).toEqual({
        apiKey: 'made-up-key',
        baseURL: 'https://openrouter.ai/api/v1',
        dangerouslyAllowBrowser: true,
      });
      expect(OPENROUTER_BASE_URL).toBe('https://openrouter.ai/api/v1');
      expect(service.isAvailable()).toBeTrue();
      expect(service.isAvailableSignal()).toBeTrue();
    });

    it('stays down, without a word, when called with no key', async () => {
      const warnSpy = spyOn(console, 'warn');
      const loadSpy = spyLoadSdk().and.resolveTo(sdk);

      await service.reinitialize();

      expect(service.isAvailable()).toBeFalse();
      expect(loadSpy).not.toHaveBeenCalled();
      expect(warnSpy).not.toHaveBeenCalled();
    });

    it('tears a standing client down when the key is taken away', async () => {
      spyLoadSdk().and.resolveTo(sdk);
      await service.reinitialize('made-up-key');

      await service.reinitialize();

      expect(internals().client).toBeNull();
      expect(internals().currentApiKey).toBeNull();
      expect(service.isAvailableSignal()).toBeFalse();
    });

    it('keeps the client it has when the same key arrives again', async () => {
      const loadSpy = spyLoadSdk().and.resolveTo(sdk);
      await service.reinitialize('made-up-key');
      const first = internals().client;

      await service.reinitialize('made-up-key');

      expect(internals().client).toBe(first);
      expect(loadSpy).toHaveBeenCalledTimes(1);
    });

    it('reports a load that failed and stays down', async () => {
      const errorSpy = spyOn(console, 'error');
      spyLoadSdk().and.rejectWith(new Error('chunk load failed'));

      await service.reinitialize('made-up-key');

      expect(service.isAvailable()).toBeFalse();
      expect(service.isAvailableSignal()).toBeFalse();
      expect(errorSpy).toHaveBeenCalledTimes(1);
    });

    it('a clear while the import is in flight leaves OpenRouter down', async () => {
      const errorSpy = spyOn(console, 'error');
      const held = holdImport();
      spyLoadSdk().and.returnValue(held.promise);

      const arming = service.reinitialize('key-a');
      try {
        await service.reinitialize();
      } finally {
        held.land(sdk);
      }
      await arming;

      expect(service.isAvailable()).toBeFalse();
      expect(service.isAvailableSignal()).toBeFalse();
      expect(internals().client).toBeNull();
      expect(errorSpy).not.toHaveBeenCalled();
    });

    it('the later key wins when the earlier import lands last', async () => {
      const heldA = holdImport();
      const heldB = holdImport();
      spyLoadSdk().and.returnValues(heldA.promise, heldB.promise);

      const armingA = service.reinitialize('key-a');
      const armingB = service.reinitialize('key-b');
      try {
        heldB.land(sdk);
        await armingB;
        heldA.land(sdk);
        await armingA;
      } finally {
        heldA.land(sdk);
        heldB.land(sdk);
      }

      expect(internals().client?.options.apiKey).toBe('key-b');
      expect(internals().currentApiKey).toBe('key-b');
      expect(service.isAvailableSignal()).toBeTrue();
    });

    it('a superseded import that fails touches nothing and logs nothing', async () => {
      const errorSpy = spyOn(console, 'error');
      const heldA = holdImport();
      spyLoadSdk().and.returnValues(heldA.promise, Promise.resolve(sdk));

      const armingA = service.reinitialize('key-a');
      try {
        await service.reinitialize('key-b');
        heldA.fail(new Error('chunk load failed'));
        await armingA;
      } finally {
        heldA.land(sdk);
      }

      expect(internals().client?.options.apiKey).toBe('key-b');
      expect(service.isAvailableSignal()).toBeTrue();
      expect(errorSpy).not.toHaveBeenCalled();
    });
  });

  describe('the text request', () => {
    let fake: FakeChatClient;

    beforeEach(() => {
      fake = makeFakeClient();
      fake.chat.completions.create.and.resolveTo(completion('An answer.'));
      setClient(fake);
    });

    it('sends the default model, one user message, the prompt\'s token ceiling and its temperature', async () => {
      await transport().sendText('translateNote', rendered());

      expect(fake.chat.completions.create).toHaveBeenCalledOnceWith({
        model: DEFAULT_OPENROUTER_MODEL,
        messages: [{ role: 'user', content: 'What is this?' }],
        max_tokens: 321,
        temperature: 0.2,
      });
    });

    it('sends a prompt\'s system text as a system message ahead of the user\'s', async () => {
      await transport().sendText('translateNote', rendered({ system: 'Answer in one line.' }));

      expect(fake.chat.completions.create.calls.mostRecent().args[0].messages).toEqual([
        { role: 'system', content: 'Answer in one line.' },
        { role: 'user', content: 'What is this?' },
      ]);
    });

    it('sends no reasoning, thinking or effort setting and no top_p', async () => {
      await transport().sendText('translateNote', rendered({ topP: 0.9 }));

      const body = fake.chat.completions.create.calls.mostRecent().args[0];
      expect(Object.keys(body).sort()).toEqual(['max_tokens', 'messages', 'model', 'temperature']);
    });

    it('sends a temperature for every model in its list', async () => {
      for (const model of OPENROUTER_MODELS) {
        service.setModel(model.id);
        await transport().sendText('translateNote', rendered());

        const body = fake.chat.completions.create.calls.mostRecent().args[0];
        expect(body.model).withContext(model.id).toBe(model.id);
        expect(body.temperature).withContext(model.id).toBe(0.2);
      }
    });

    it('leaves the temperature out for a model id the list does not carry', async () => {
      service.setModel('somevendor/unlisted-model');

      await transport().sendText('translateNote', rendered());

      const body = fake.chat.completions.create.calls.mostRecent().args[0];
      expect(body.model).toBe('somevendor/unlisted-model');
      expect('temperature' in body).toBeFalse();
    });

    it('ignores an empty model id', async () => {
      service.setModel('qwen/qwen3.8-flash');
      service.setModel('');

      await transport().sendText('translateNote', rendered());

      expect(fake.chat.completions.create.calls.mostRecent().args[0].model).toBe('qwen/qwen3.8-flash');
    });

    it('takes no request options, as the other providers\' text requests take none', async () => {
      await transport().sendText('translateNote', rendered());

      expect(fake.chat.completions.create.calls.mostRecent().args.length).toBe(1);
    });
  });

  describe('the image request', () => {
    let fake: FakeChatClient;

    beforeEach(() => {
      fake = makeFakeClient();
      fake.chat.completions.create.and.resolveTo(completion(RECEIPT));
      setClient(fake);
    });

    function contentOf(call = fake.chat.completions.create.calls.mostRecent()): OpenAI.Chat.Completions.ChatCompletionContentPart[] {
      return call.args[0].messages.at(-1).content;
    }

    it('sends the prompt text first, then every image as a data URL, in one user message', async () => {
      await transport().sendVision('receiptParse', rendered(), ['data:image/png;base64,AAAA', 'data:image/jpeg;base64,BBBB']);

      const body = fake.chat.completions.create.calls.mostRecent().args[0];
      expect(body.messages.length).toBe(1);
      expect(body.messages[0].role).toBe('user');
      expect(contentOf()).toEqual([
        { type: 'text', text: 'What is this?' },
        { type: 'image_url', image_url: { url: 'data:image/png;base64,AAAA' } },
        { type: 'image_url', image_url: { url: 'data:image/jpeg;base64,BBBB' } },
      ]);
      expect(body.max_tokens).toBe(321);
      expect(body.temperature).toBe(0.2);
    });

    it('declares a bare base64 string a JPEG', async () => {
      await service.parseReceipt('rawbase64');

      expect(contentOf()[1]).toEqual({ type: 'image_url', image_url: { url: 'data:image/jpeg;base64,rawbase64' } });
    });

    it('declares a data URL that is not an image a JPEG, keeping its payload', async () => {
      await service.parseReceipt('data:application/octet-stream;base64,CCCC');

      expect(contentOf()[1]).toEqual({ type: 'image_url', image_url: { url: 'data:image/jpeg;base64,CCCC' } });
    });

    it('hands the caller\'s signal to the request as its options', async () => {
      const { signal } = new AbortController();

      await service.parseReceipt('img', { signal });

      const options = fake.chat.completions.create.calls.mostRecent().args[1];
      expect(options).toEqual({ signal });
      expect(options.signal).toBe(signal);
    });

    it('passes the request no options when there is no signal', async () => {
      await service.parseReceipt('img');

      expect(fake.chat.completions.create.calls.mostRecent().args[1]).toBeUndefined();
    });

    it('records the failure and rethrows it, so a refused key reaches the reader', async () => {
      spyOn(console, 'error');
      fake.chat.completions.create.and.rejectWith(new Error('401 User not found.'));

      await expectAsync(service.parseReceipt('img')).toBeRejectedWithError('401 User not found.');
      expect(service.lastError()).toBe('401 User not found.');
    });
  });

  describe('what comes back', () => {
    let fake: FakeChatClient;
    const ANSWER = JSON.stringify({ translation: 'Rice ball 150', sourceLanguage: 'Japanese' });

    beforeEach(() => {
      fake = makeFakeClient();
      setClient(fake);
    });

    it('reads the first choice\'s text', async () => {
      fake.chat.completions.create.and.resolveTo(completion('An answer.'));

      expect(await transport().sendText('translateNote', rendered())).toEqual({ text: 'An answer.', truncated: false });
    });

    it('reads an answer with no text as empty, not as a failure', async () => {
      fake.chat.completions.create.and.resolveTo(completion(null));

      expect(await transport().sendText('translateNote', rendered())).toEqual({ text: '', truncated: false });
    });

    it('says an answer stopped at the token ceiling was cut', async () => {
      fake.chat.completions.create.and.resolveTo(completion('Half an ans', 'length'));

      expect(await transport().sendText('translateNote', rendered())).toEqual({ text: 'Half an ans', truncated: true });
    });

    it('does not call an answer the content filter ended cut', async () => {
      fake.chat.completions.create.and.resolveTo(completion(ANSWER, 'content_filter'));

      expect(await service.translateText('おにぎり 150')).toEqual({ text: 'Rice ball 150', sourceLanguage: 'Japanese' });
    });

    for (const name of ['translateText', 'translateReceiptImage'] as const) {
      it(`refuses an answer cut off at the token ceiling through ${name}, though what arrived parses`, async () => {
        fake.chat.completions.create.and.resolveTo(completion(ANSWER, 'length'));
        const translate = name === 'translateText'
          ? () => service.translateText('おにぎり 150')
          : () => service.translateReceiptImage('data:image/jpeg;base64,AAAA');

        await expectAsync(translate()).toBeRejectedWithError(AI_ANSWER_INCOMPLETE);
      });
    }

    it('throws an error object that arrived in place of choices, code first, so it is sorted as its status would be', async () => {
      const cases: { code: number; message: string; type: string }[] = [
        { code: 401, message: 'User not found.', type: 'auth' },
        { code: 402, message: 'Insufficient credits', type: 'quota' },
        { code: 429, message: 'Rate limit exceeded', type: 'rate_limit' },
        { code: 502, message: 'Provider returned error', type: 'server' },
      ];
      for (const { code, message, type } of cases) {
        fake.chat.completions.create.and.resolveTo({ error: { code, message } });

        let thrown: unknown;
        try {
          await transport().sendText('translateNote', rendered());
        } catch (error) {
          thrown = error;
        }

        expect((thrown as Error).message).withContext(String(code)).toBe(`${code} ${message}`);
        expect(parseAIError(thrown).type).withContext(String(code)).toBe(type);
      }
    });

    it('reads a body with neither choices nor an error as an empty answer', async () => {
      fake.chat.completions.create.and.resolveTo({});

      expect(await transport().sendText('translateNote', rendered())).toEqual({ text: '', truncated: false });
    });
  });

  describe('on the wire, through the real SDK', () => {
    async function armWith(fakeFetch: jasmine.Spy): Promise<void> {
      const { default: RealOpenAI } = await import('openai');
      spyLoadSdk().and.resolveTo({
        default: class extends RealOpenAI {
          constructor(options?: ConstructorParameters<typeof RealOpenAI>[0]) {
            super({ ...options, fetch: fakeFetch, maxRetries: 0 });
          }
        },
      });
      await service.reinitialize('made-up-key');
    }

    function answering(status: number, body: unknown): jasmine.Spy {
      return jasmine.createSpy('fetch').and.callFake(() =>
        Promise.resolve(
          new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
        )
      );
    }

    function note(): RenderedPrompt {
      return renderPrompt('translateNote', { text: 'おにぎり 150', languageInstruction: languageInstruction('en') });
    }

    it('posts to OpenRouter\'s chat completions with the key as a bearer and no header naming the app', async () => {
      const fakeFetch = answering(200, { id: 'gen-1', object: 'chat.completion', ...completion('Rice ball 150') });
      await armWith(fakeFetch);

      const response = await transport().sendText('translateNote', note());

      expect(response).toEqual({ text: 'Rice ball 150', truncated: false });
      expect(fakeFetch).toHaveBeenCalledTimes(1);
      const [url, init] = fakeFetch.calls.mostRecent().args as [string, RequestInit];
      expect(String(url)).toBe('https://openrouter.ai/api/v1/chat/completions');
      expect(init.method?.toUpperCase()).toBe('POST');
      const headers = new Headers(init.headers);
      expect(headers.get('authorization')).toBe('Bearer made-up-key');
      for (const name of ['http-referer', 'x-title', 'x-openrouter-title', 'x-openrouter-categories']) {
        expect(headers.has(name)).withContext(name).toBeFalse();
      }
      const sent = JSON.parse(String(init.body));
      expect(Object.keys(sent).sort()).toEqual(['max_tokens', 'messages', 'model', 'temperature']);
      expect(sent.model).toBe(DEFAULT_OPENROUTER_MODEL);
    });

    it('turns a refused key into an error the reader sorts as a key problem', async () => {
      spyOn(console, 'error');
      await armWith(answering(401, { error: { message: 'User not found.', code: 401 } }));

      let thrown: unknown;
      try {
        await service.translateText('おにぎり 150');
      } catch (error) {
        thrown = error;
      }

      expect(parseAIError(thrown).type).toBe('auth');
    });
  });
});
