import { TestBed } from '@angular/core/testing';
import {
  OPENROUTER_AUTH_URL,
  OPENROUTER_CONNECT_STORAGE_KEY,
  OPENROUTER_KEY_EXCHANGE_URL,
  OpenRouterConnectService,
} from './openrouter-connect.service';

/** base64url of the SHA-256 of `text`, worked out apart from the service. */
async function challengeOf(text: string): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return btoa(String.fromCharCode(...new Uint8Array(hash)))
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function stored(): { verifier: string; state: string; startedAt: number } | null {
  const raw = sessionStorage.getItem(OPENROUTER_CONNECT_STORAGE_KEY);
  return raw ? JSON.parse(raw) : null;
}

function answering(status: number, body: unknown): jasmine.Spy {
  return jasmine.createSpy('fetch').and.callFake(() =>
    Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })));
}

describe('OpenRouterConnectService', () => {
  let service: OpenRouterConnectService;

  beforeEach(() => {
    sessionStorage.removeItem(OPENROUTER_CONNECT_STORAGE_KEY);
    TestBed.configureTestingModule({ providers: [OpenRouterConnectService] });
    service = TestBed.inject(OpenRouterConnectService);
  });

  afterEach(() => sessionStorage.removeItem(OPENROUTER_CONNECT_STORAGE_KEY));

  describe('begin', () => {
    it('answers OpenRouter\'s sign-in address with the way back, an S256 challenge, a state and the key\'s label', async () => {
      const url = new URL(await service.begin('https://example.test/ai'));

      expect(url.origin + url.pathname).toBe(OPENROUTER_AUTH_URL);
      expect(OPENROUTER_AUTH_URL).toBe('https://openrouter.ai/auth');
      expect(url.searchParams.get('callback_url')).toBe('https://example.test/ai');
      expect(url.searchParams.get('code_challenge_method')).toBe('S256');
      expect(url.searchParams.get('key_label')).toBe('Home Account');
      expect(url.searchParams.get('state')).toBe(stored()!.state);
      expect([...url.searchParams.keys()].sort())
        .toEqual(['callback_url', 'code_challenge', 'code_challenge_method', 'key_label', 'state']);
    });

    it('sends the challenge of the verifier it keeps, and never the verifier', async () => {
      const url = await service.begin('https://example.test/ai');
      const { verifier } = stored()!;

      expect(verifier).toMatch(/^[A-Za-z0-9_-]{43}$/);
      expect(new URL(url).searchParams.get('code_challenge')).toBe(await challengeOf(verifier));
      expect(url).not.toContain(verifier);
    });

    it('makes a new verifier and a new state for every request', async () => {
      await service.begin('https://example.test/ai');
      const first = stored()!;
      await service.begin('https://example.test/ai');
      const second = stored()!;

      expect(second.verifier).not.toBe(first.verifier);
      expect(second.state).not.toBe(first.state);
    });

    it('leaves the way back out for a device that cannot be returned to, so OpenRouter shows the code', async () => {
      const url = new URL(await service.begin());

      expect(url.searchParams.has('callback_url')).toBeFalse();
      expect(url.searchParams.has('state')).toBeFalse();
      expect(url.searchParams.get('code_challenge')).toBe(await challengeOf(stored()!.verifier));
    });

    it('says a request is pending until it is completed or given up', async () => {
      expect(service.pending()).toBeFalse();

      await service.begin('https://example.test/ai');
      expect(service.pending()).toBeTrue();

      service.cancel();
      expect(service.pending()).toBeFalse();
      expect(stored()).toBeNull();
    });

    it('lets a request older than the code\'s ten minutes lapse', async () => {
      await service.begin('https://example.test/ai');
      const kept = stored()!;
      sessionStorage.setItem(OPENROUTER_CONNECT_STORAGE_KEY, JSON.stringify({ ...kept, startedAt: Date.now() - 11 * 60 * 1000 }));

      expect(service.pending()).toBeFalse();
    });
  });

  describe('complete', () => {
    it('exchanges the code and the verifier for the key, and forgets the verifier', async () => {
      const fetchSpy = answering(200, { key: 'made-up-key' });
      spyOn(window, 'fetch').and.callFake(fetchSpy);
      await service.begin('https://example.test/ai');
      const { verifier, state } = stored()!;

      const key = await service.complete(' the-code ', state);

      expect(key).toBe('made-up-key');
      expect(fetchSpy).toHaveBeenCalledTimes(1);
      const [url, init] = fetchSpy.calls.mostRecent().args as [string, RequestInit];
      expect(url).toBe(OPENROUTER_KEY_EXCHANGE_URL);
      expect(OPENROUTER_KEY_EXCHANGE_URL).toBe('https://openrouter.ai/api/v1/auth/keys');
      expect(init.method).toBe('POST');
      expect(JSON.parse(String(init.body))).toEqual({
        code: 'the-code', code_verifier: verifier, code_challenge_method: 'S256',
      });
      expect(new Headers(init.headers).has('authorization')).toBeFalse();
      expect(stored()).toBeNull();
    });

    it('refuses a return whose state is not the one it sent, and asks OpenRouter nothing', async () => {
      const fetchSpy = spyOn(window, 'fetch');
      await service.begin('https://example.test/ai');

      await expectAsync(service.complete('the-code', 'someone-elses-state'))
        .toBeRejectedWithError('OPENROUTER_CONNECT_STATE');
      expect(fetchSpy).not.toHaveBeenCalled();
      expect(stored()).withContext('the request is spent').toBeNull();
    });

    it('takes a pasted code with no state when the request was sent with no way back', async () => {
      spyOn(window, 'fetch').and.callFake(answering(200, { key: 'made-up-key' }));
      await service.begin();

      expect(await service.complete('the-code')).toBe('made-up-key');
    });

    it('refuses a code with no request of its own behind it', async () => {
      const fetchSpy = spyOn(window, 'fetch');

      await expectAsync(service.complete('the-code', 'any')).toBeRejectedWithError('OPENROUTER_CONNECT_NOT_STARTED');
      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it('refuses an empty code', async () => {
      const fetchSpy = spyOn(window, 'fetch');
      await service.begin();

      await expectAsync(service.complete('   ')).toBeRejectedWithError('OPENROUTER_CONNECT_NOT_STARTED');
      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it('rejects, with the verifier spent, when OpenRouter refuses the code', async () => {
      spyOn(window, 'fetch').and.callFake(answering(400, { error: { message: 'Invalid code', code: 400 } }));
      await service.begin();

      await expectAsync(service.complete('the-code')).toBeRejectedWithError('OPENROUTER_CONNECT_REFUSED');
      expect(stored()).toBeNull();
    });

    it('rejects an answer that carries no key', async () => {
      spyOn(window, 'fetch').and.callFake(answering(200, {}));
      await service.begin();

      await expectAsync(service.complete('the-code')).toBeRejectedWithError('OPENROUTER_CONNECT_REFUSED');
    });
  });
});
