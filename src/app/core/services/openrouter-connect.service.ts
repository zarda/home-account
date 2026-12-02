import { Injectable } from '@angular/core';

/** Where a reader signs in to OpenRouter and approves the app. */
export const OPENROUTER_AUTH_URL = 'https://openrouter.ai/auth';

/** Where the code OpenRouter hands back is exchanged for the reader's key. */
export const OPENROUTER_KEY_EXCHANGE_URL = 'https://openrouter.ai/api/v1/auth/keys';

/** The tab's own store for the request in flight; never local storage, never a URL. */
export const OPENROUTER_CONNECT_STORAGE_KEY = 'homeaccount_openrouter_connect';

/** OpenRouter's code lasts ten minutes, so a request older than that has nothing to complete. */
const REQUEST_LIFETIME_MS = 10 * 60 * 1000;

/** The name OpenRouter shows the reader for the key it makes. */
const KEY_LABEL = 'Home Account';

interface PendingRequest {
  verifier: string;
  /** Empty when the request went out with no way back, so no state comes back either. */
  state: string;
  startedAt: number;
}

function base64Url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

function randomToken(): string {
  return base64Url(crypto.getRandomValues(new Uint8Array(32)));
}

/**
 * Connects a reader's OpenRouter account without a key ever being typed.
 *
 * OpenRouter's sign-in flow is OAuth with PKCE: the app sends the reader to
 * OpenRouter with the hash of a secret it keeps, OpenRouter sends them back
 * with a one-time code, and the code and the secret together buy a key on the
 * reader's own account. The code alone buys nothing, which is why a code that
 * leaks through history or a log is harmless.
 *
 * This service holds only the request in flight. What is done with the key
 * is the caller's, and the caller stores it where every provider key is
 * stored. ADR 0208.
 */
@Injectable({ providedIn: 'root' })
export class OpenRouterConnectService {
  /**
   * Start a request and answer the address to send the reader to.
   *
   * With `callbackUrl`, OpenRouter returns the reader there with `code` and
   * `state`. Without one, for a device OpenRouter cannot return to, it shows
   * the code for the reader to paste.
   */
  async begin(callbackUrl?: string): Promise<string> {
    const verifier = randomToken();
    const state = callbackUrl ? randomToken() : '';
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));

    const request: PendingRequest = { verifier, state, startedAt: Date.now() };
    sessionStorage.setItem(OPENROUTER_CONNECT_STORAGE_KEY, JSON.stringify(request));

    const url = new URL(OPENROUTER_AUTH_URL);
    if (callbackUrl) {
      url.searchParams.set('callback_url', callbackUrl);
      url.searchParams.set('state', state);
    }
    url.searchParams.set('code_challenge', base64Url(new Uint8Array(digest)));
    url.searchParams.set('code_challenge_method', 'S256');
    url.searchParams.set('key_label', KEY_LABEL);
    return url.toString();
  }

  /** Whether a request this tab started can still be completed. */
  pending(): boolean {
    return this.read() !== null;
  }

  /** Give the request up. */
  cancel(): void {
    sessionStorage.removeItem(OPENROUTER_CONNECT_STORAGE_KEY);
  }

  /**
   * Exchange the code for the reader's key.
   *
   * The request is spent whatever happens: a code is single-use, so nothing
   * is left to try again with. `state` is what the return carried; it must be
   * the one this tab sent, or the return is not an answer to this request.
   */
  async complete(code: string, state = ''): Promise<string> {
    const request = this.read();
    const trimmed = code.trim();
    if (!request || !trimmed) {
      throw new Error('OPENROUTER_CONNECT_NOT_STARTED');
    }
    this.cancel();
    if (request.state !== state) {
      throw new Error('OPENROUTER_CONNECT_STATE');
    }

    const response = await fetch(OPENROUTER_KEY_EXCHANGE_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        code: trimmed,
        code_verifier: request.verifier,
        code_challenge_method: 'S256',
      }),
    });
    const body: { key?: unknown } | null = response.ok ? await response.json().catch(() => null) : null;
    if (typeof body?.key !== 'string' || body.key.trim() === '') {
      throw new Error('OPENROUTER_CONNECT_REFUSED');
    }
    return body.key;
  }

  private read(): PendingRequest | null {
    const raw = sessionStorage.getItem(OPENROUTER_CONNECT_STORAGE_KEY);
    if (!raw) return null;
    try {
      const request = JSON.parse(raw) as PendingRequest;
      const fresh = typeof request.verifier === 'string'
        && Date.now() - request.startedAt < REQUEST_LIFETIME_MS;
      return fresh ? request : null;
    } catch {
      return null;
    }
  }
}
