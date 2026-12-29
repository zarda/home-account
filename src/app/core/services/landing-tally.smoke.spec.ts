import source from '../../../../landing/analytics.js' with { loader: 'text' };

const PROJECT = 'demo-home-account';
const DOCUMENTS = `http://127.0.0.1:8080/v1/projects/${PROJECT}/databases/(default)/documents`;
const NAME = `projects/${PROJECT}/databases/(default)/documents`;
const AUTH_URL = 'http://127.0.0.1:9099';

/** The UTC day as the page's script names it: no leading zeros. */
function dayOf(date: Date): string {
  return `${date.getUTCFullYear()}-${date.getUTCMonth() + 1}-${date.getUTCDate()}`;
}

const today = () => dayOf(new Date());

type Write = Record<string, unknown>;

/** The one write the page sends: raise a language's count on a day's document by a step. */
function raise(lang: string, day: string = today(), step = '1'): Write {
  return {
    update: { name: `${NAME}/landingTally/${day}`, fields: {} },
    updateMask: { fieldPaths: [] },
    updateTransforms: [{ fieldPath: lang, increment: { integerValue: step } }],
  };
}

/** Commits as a client with no sign-in, or with the token given, and answers the status. */
async function commit(writes: Write[], token?: string): Promise<number> {
  const response = await fetch(`${DOCUMENTS}:commit`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify({ writes }),
  });
  await response.text();
  return response.status;
}

async function counts(day: string = today()): Promise<Record<string, number> | null> {
  const response = await fetch(`${DOCUMENTS}/landingTally/${day}`, { headers: { Authorization: 'Bearer owner' } });
  if (response.status === 404) return null;
  const body = (await response.json()) as { fields?: Record<string, { integerValue?: string }> };
  return Object.fromEntries(Object.entries(body.fields ?? {}).map(([key, value]) => [key, Number(value.integerValue)]));
}

async function clear(day: string): Promise<void> {
  await fetch(`${DOCUMENTS}/landingTally/${day}`, { method: 'DELETE', headers: { Authorization: 'Bearer owner' } });
}

async function signedInToken(): Promise<string> {
  const response = await fetch(`${AUTH_URL}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-api-key`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ returnSecureToken: true }),
  });
  return ((await response.json()) as { idToken: string }).idToken;
}

describe('firestore.rules, the introduction\'s tally (emulator smoke test)', () => {
  const OLD_DAY = '2020-1-1';

  beforeEach(async () => {
    await clear(today());
    await clear(OLD_DAY);
  });

  afterAll(async () => {
    await clear(today());
    await clear(OLD_DAY);
  });

  describe('a client with no sign-in', () => {
    it('starts today\'s count for a language at one, and raises it by one', async () => {
      expect(await commit([raise('en')])).toBe(200);
      expect(await counts()).toEqual({ en: 1 });

      expect(await commit([raise('en')])).toBe(200);
      expect(await commit([raise('ja')])).toBe(200);
      expect(await commit([raise('tc')])).toBe(200);
      expect(await counts()).toEqual({ en: 2, ja: 1, tc: 1 });
    });

    it('is counted by the page\'s own script, as the page sends it', async () => {
      const tag = document.createElement('script');
      tag.dataset['tally'] = DOCUMENTS;
      tag.dataset['lang'] = 'tc';
      const stored = new Map<string, string>();
      let settled: Promise<unknown> = Promise.resolve();
      new Function('window', 'document', 'navigator', 'sessionStorage', 'location', 'fetch', source)(
        { doNotTrack: null, addEventListener: () => undefined },
        { currentScript: tag, readyState: 'complete', addEventListener: () => undefined },
        { globalPrivacyControl: true, doNotTrack: null },
        { getItem: (key: string) => stored.get(key) ?? null, setItem: (key: string, value: string) => stored.set(key, value) },
        { origin: 'http://localhost', pathname: '/welcome/zh-hant/', search: '' },
        (url: string, init: RequestInit) => (settled = fetch(url, { ...init, keepalive: false })),
      );
      await settled;

      expect(await counts()).toEqual({ tc: 1 });
    });

    it('cannot raise a count by more than one, or lower it', async () => {
      expect(await commit([raise('en', today(), '2')])).toBe(403);
      await commit([raise('en')]);
      expect(await commit([raise('en', today(), '2')])).toBe(403);
      expect(await commit([raise('en', today(), '-1')])).toBe(403);
      expect(await counts()).toEqual({ en: 1 });
    });

    it('cannot set a count', async () => {
      const set = (value: Record<string, unknown>): Write => ({
        update: { name: `${NAME}/landingTally/${today()}`, fields: { en: value } },
      });
      expect(await commit([set({ integerValue: '500' })])).toBe(403);
      expect(await commit([set({ stringValue: 'x' })])).toBe(403);
      await commit([raise('en')]);
      expect(await commit([set({ integerValue: '0' })])).toBe(403);
      expect(await commit([set({ integerValue: '2' })])).toBe(200);
      expect(await counts()).toEqual({ en: 2 });
    });

    it('cannot raise two languages in one write', async () => {
      const both: Write = {
        update: { name: `${NAME}/landingTally/${today()}`, fields: {} },
        updateMask: { fieldPaths: [] },
        updateTransforms: [
          { fieldPath: 'en', increment: { integerValue: '1' } },
          { fieldPath: 'ja', increment: { integerValue: '1' } },
        ],
      };
      expect(await commit([both])).toBe(403);
      await commit([raise('en')]);
      expect(await commit([both])).toBe(403);
    });

    it('cannot count under a name that is no language of the page', async () => {
      expect(await commit([raise('fr')])).toBe(403);
      expect(await commit([raise('userId')])).toBe(403);
      await commit([raise('en')]);
      expect(await commit([raise('fr')])).toBe(403);
      expect(await counts()).toEqual({ en: 1 });
    });

    it('cannot write another day\'s document', async () => {
      expect(await commit([raise('en', OLD_DAY)])).toBe(403);
      expect(await commit([raise('en', 'anything')])).toBe(403);
      expect(await counts(OLD_DAY)).toBeNull();
    });

    it('cannot delete a day', async () => {
      await commit([raise('en')]);
      expect(await commit([{ delete: `${NAME}/landingTally/${today()}` }])).toBe(403);
      expect(await counts()).toEqual({ en: 1 });
    });

    it('cannot read a day or list the days', async () => {
      await commit([raise('en')]);
      expect((await fetch(`${DOCUMENTS}/landingTally/${today()}`)).status).toBe(403);
      expect((await fetch(`${DOCUMENTS}/landingTally`)).status).toBe(403);
    });
  });

  describe('a signed-in client', () => {
    it('cannot read a day or list the days either, and cannot delete one', async () => {
      const token = await signedInToken();
      await commit([raise('en')]);
      const headers = { Authorization: `Bearer ${token}` };

      expect((await fetch(`${DOCUMENTS}/landingTally/${today()}`, { headers })).status).toBe(403);
      expect((await fetch(`${DOCUMENTS}/landingTally`, { headers })).status).toBe(403);
      expect(await commit([{ delete: `${NAME}/landingTally/${today()}` }], token)).toBe(403);
      expect(await commit([raise('en', today(), '2')], token)).toBe(403);
    });
  });
});
