import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';

import { ProviderKeyService, pickProviderSecrets } from './provider-key.service';
import { FirestoreService } from './firestore.service';
import { LLM_PROVIDERS } from '../config/llm-providers';
import { AuthService } from './auth.service';
import { User, UserPreferences, LegacyProviderApiKeys } from '../../models';
import { createMockUser } from './testing/mock-auth.service';
import { silenceFirebaseWarnings } from './testing/silence-firebase-warnings';

silenceFirebaseWarnings();

describe('ProviderKeyService', () => {
  let service: ProviderKeyService;
  let firestore: jasmine.SpyObj<FirestoreService>;
  let auth: jasmine.SpyObj<AuthService>;
  let userId: ReturnType<typeof signal<string | null>>;
  let currentUser: ReturnType<typeof signal<User | null>>;

  const SECRETS_PATH = 'users/user-1/secrets/providers';

  function withPreferences(prefs: Partial<UserPreferences & LegacyProviderApiKeys>): void {
    currentUser.set(
      createMockUser('user-1', { preferences: prefs as UserPreferences })
    );
  }

  beforeEach(() => {
    userId = signal<string | null>('user-1');
    currentUser = signal<User | null>(
      createMockUser('user-1', { preferences: {} as UserPreferences })
    );

    firestore = jasmine.createSpyObj<FirestoreService>('FirestoreService', [
      'getDocument',
      'setDocument',
      'deleteDocument',
    ]);
    firestore.getDocument.and.resolveTo(null);
    firestore.setDocument.and.resolveTo(undefined);
    firestore.deleteDocument.and.resolveTo(undefined);

    auth = jasmine.createSpyObj<AuthService>(
      'AuthService',
      ['clearStoredProviderApiKeys'],
      { userId, currentUser }
    );
    auth.clearStoredProviderApiKeys.and.resolveTo(undefined);

    TestBed.configureTestingModule({
      providers: [
        ProviderKeyService,
        { provide: FirestoreService, useValue: firestore },
        { provide: AuthService, useValue: auth },
      ],
    });

    service = TestBed.inject(ProviderKeyService);
  });

  describe('pickProviderSecrets', () => {
    it('keeps only the provider fields', () => {
      expect(
        pickProviderSecrets({ gemini: 'g', openai: 'o', id: 'providers', updatedAt: 'x' })
      ).toEqual({ gemini: 'g', openai: 'o' });
    });

    it('drops blank and non-string values', () => {
      expect(pickProviderSecrets({ gemini: '   ', openai: 42, claude: 'c' })).toEqual({
        claude: 'c',
      });
    });

    it('returns an empty object for a missing document', () => {
      expect(pickProviderSecrets(null)).toEqual({});
    });

    it('keeps a key for every provider in the list, OpenRouter\'s included', () => {
      const stored = Object.fromEntries(LLM_PROVIDERS.map(provider => [provider, `${provider}-key`]));

      expect(pickProviderSecrets({ ...stored, id: 'providers' })).toEqual(stored);
      expect(pickProviderSecrets({ openrouter: 'made-up-key' })).toEqual({ openrouter: 'made-up-key' });
    });
  });

  describe('resolve', () => {
    it('reads the keys from the secrets document', async () => {
      firestore.getDocument.and.resolveTo({ gemini: 'g-key' });

      await expectAsync(service.resolve()).toBeResolvedTo({ gemini: 'g-key' });
      expect(firestore.getDocument).toHaveBeenCalledWith(SECRETS_PATH);
    });

    it('reads once per session and serves the rest from cache', async () => {
      firestore.getDocument.and.resolveTo({ gemini: 'g-key' });

      await service.resolve();
      await service.resolve();
      await service.getKey('gemini');

      expect(firestore.getDocument).toHaveBeenCalledTimes(1);
    });

    it('caches the empty result so users with no keys do not re-read', async () => {
      await service.resolve();
      await service.resolve();

      expect(firestore.getDocument).toHaveBeenCalledTimes(1);
    });

    it('dedupes concurrent callers racing a cold cache', async () => {
      firestore.getDocument.and.resolveTo({ gemini: 'g-key' });

      await Promise.all([service.resolve(), service.resolve(), service.resolve()]);

      expect(firestore.getDocument).toHaveBeenCalledTimes(1);
    });

    it('returns nothing when no one is signed in', async () => {
      userId.set(null);

      await expectAsync(service.resolve()).toBeResolvedTo({});
      expect(firestore.getDocument).not.toHaveBeenCalled();
    });

    it('degrades to no keys when the read fails', async () => {
      spyOn(console, 'warn');
      firestore.getDocument.and.rejectWith(new Error('unavailable'));

      await expectAsync(service.resolve()).toBeResolvedTo({});
      expect(service.loadFailed()).toBe(true);
    });

    it('retries after a failed read instead of caching the failure', async () => {
      spyOn(console, 'warn');
      firestore.getDocument.and.rejectWith(new Error('unavailable'));
      await service.resolve();

      firestore.getDocument.and.resolveTo({ gemini: 'g-key' });
      await expectAsync(service.resolve()).toBeResolvedTo({ gemini: 'g-key' });
      expect(service.loadFailed()).toBe(false);
    });

    it('does not hand an in-flight load to a different account', async () => {
      let releaseFirst: (value: Record<string, unknown>) => void = () => undefined;
      firestore.getDocument.and.returnValue(
        new Promise(resolve => {
          releaseFirst = resolve as (value: Record<string, unknown>) => void;
        })
      );

      const firstUserLoad = service.resolve();

      userId.set('user-2');
      currentUser.set(createMockUser('user-2', { preferences: {} as UserPreferences }));
      firestore.getDocument.and.resolveTo({ gemini: 'user-2-key' });

      await expectAsync(service.resolve()).toBeResolvedTo({ gemini: 'user-2-key' });

      releaseFirst({ gemini: 'user-1-key' });
      await firstUserLoad;
    });

    it('does not serve one account keys to the next', async () => {
      firestore.getDocument.and.resolveTo({ gemini: 'g-key' });
      await service.resolve();

      userId.set('user-2');
      expect(service.keys()).toBeNull();
    });
  });

  describe('setKey', () => {
    it('merge-writes a single provider key', async () => {
      await service.setKey('openai', 'o-key');

      expect(firestore.setDocument).toHaveBeenCalledWith(
        SECRETS_PATH,
        { openai: 'o-key' },
        true
      );
    });

    it('writes an OpenRouter key under its own field, and clears it by deleting that field', async () => {
      await service.setKey('openrouter', 'made-up-key');
      expect(firestore.setDocument).toHaveBeenCalledWith(SECRETS_PATH, { openrouter: 'made-up-key' }, true);

      await service.setKey('openrouter', undefined);
      const cleared = firestore.setDocument.calls.mostRecent().args[1] as Record<string, unknown>;
      expect(Object.keys(cleared)).toEqual(['openrouter']);
      expect(typeof cleared['openrouter']).toBe('object');
    });

    it('trims the stored value', async () => {
      await service.setKey('openai', '  o-key  ');

      const written = firestore.setDocument.calls.mostRecent().args[1] as Record<string, unknown>;
      expect(written['openai']).toBe('o-key');
    });

    it('writes through to the cache so saving never triggers a read', async () => {
      await service.resolve();
      firestore.getDocument.calls.reset();

      await service.setKey('claude', 'c-key');

      await expectAsync(service.getKey('claude')).toBeResolvedTo('c-key');
      expect(firestore.getDocument).not.toHaveBeenCalled();
    });

    it('removes the key from the cache when cleared', async () => {
      firestore.getDocument.and.resolveTo({ claude: 'c-key' });
      await service.resolve();

      await service.setKey('claude', '');

      await expectAsync(service.getKey('claude')).toBeResolvedTo(undefined);
    });

    it('rejects when no one is signed in', async () => {
      userId.set(null);

      await expectAsync(service.setKey('gemini', 'g')).toBeRejected();
    });

    it('does not fabricate a cache when the keys were never read', async () => {
      spyOn(console, 'warn');
      firestore.getDocument.and.rejectWith(new Error('unavailable'));
      await service.resolve();
      expect(service.keys()).toBeNull();

      await service.setKey('gemini', 'g-key');

      expect(service.keys()).toBeNull();

      firestore.getDocument.calls.reset();
      firestore.getDocument.and.resolveTo({ gemini: 'g-key', openai: 'o-key' });
      await expectAsync(service.resolve()).toBeResolvedTo({ gemini: 'g-key', openai: 'o-key' });
      expect(firestore.getDocument).toHaveBeenCalled();
    });
  });

  describe('migration from preferences', () => {
    it('moves keys left on the preferences map into the secrets document', async () => {
      withPreferences({ geminiApiKey: 'old-g', claudeApiKey: 'old-c' });

      await expectAsync(service.resolve()).toBeResolvedTo({ gemini: 'old-g', claude: 'old-c' });
      expect(firestore.setDocument).toHaveBeenCalledWith(
        SECRETS_PATH,
        { gemini: 'old-g', claude: 'old-c' },
        true
      );
    });

    it('writes the secrets document before clearing preferences', async () => {
      withPreferences({ geminiApiKey: 'old-g' });
      const order: string[] = [];
      firestore.setDocument.and.callFake(async () => {
        order.push('write-secrets');
      });
      auth.clearStoredProviderApiKeys.and.callFake(async () => {
        order.push('clear-preferences');
      });

      await service.resolve();

      expect(order).toEqual(['write-secrets', 'clear-preferences']);
    });

    it('keeps the key when clearing preferences fails', async () => {
      withPreferences({ geminiApiKey: 'old-g' });
      auth.clearStoredProviderApiKeys.and.rejectWith(new Error('offline'));
      spyOn(console, 'warn');

      await expectAsync(service.resolve()).toBeResolvedTo({});
      expect(firestore.setDocument).toHaveBeenCalled();
    });

    it('lets the stored key win over a stale preferences copy, so another device cannot overwrite a rotated key', async () => {
      firestore.getDocument.and.resolveTo({ gemini: 'new-g' });
      withPreferences({ geminiApiKey: 'old-g' });

      await expectAsync(service.resolve()).toBeResolvedTo({ gemini: 'new-g' });
    });

    it('abandons the migration when the account switches during the secrets read', async () => {
      withPreferences({ geminiApiKey: 'a-key' });
      firestore.getDocument.and.callFake(async () => {
        userId.set('user-2');
        currentUser.set(
          createMockUser('user-2', {
            preferences: { geminiApiKey: 'b-key' } as unknown as UserPreferences
          })
        );
        return null;
      });

      await service.resolve();

      expect(firestore.setDocument)
        .withContext('the keys of user-1 are not merged with the preferences of user-2 and written into its secrets')
        .not.toHaveBeenCalled();
      expect(auth.clearStoredProviderApiKeys).not.toHaveBeenCalled();
    });

    it('abandons the preference clear when the account switches during the write', async () => {
      withPreferences({ geminiApiKey: 'a-key' });
      firestore.setDocument.and.callFake(async () => {
        userId.set('user-2');
      });

      await service.resolve();

      expect(firestore.setDocument).toHaveBeenCalled();
      expect(auth.clearStoredProviderApiKeys).not.toHaveBeenCalled();
    });

    it('does nothing when preferences hold no keys', async () => {
      withPreferences({ baseCurrency: 'USD' });

      await service.resolve();

      expect(firestore.setDocument).not.toHaveBeenCalled();
      expect(auth.clearStoredProviderApiKeys).not.toHaveBeenCalled();
    });

    it('ignores blank leftovers', async () => {
      withPreferences({ geminiApiKey: '   ' });

      await service.resolve();

      expect(auth.clearStoredProviderApiKeys).not.toHaveBeenCalled();
    });
  });

  describe('clearCache', () => {
    it('forces the next resolve to re-read', async () => {
      firestore.getDocument.and.resolveTo({ gemini: 'g-key' });
      await service.resolve();

      service.clearCache();
      await service.resolve();

      expect(firestore.getDocument).toHaveBeenCalledTimes(2);
    });
  });

  describe('deleteAll', () => {
    it('deletes the key document and forgets the cache', async () => {
      firestore.getDocument.and.resolveTo({ gemini: 'g-key' });
      await service.resolve();
      expect(service.keys()).toEqual({ gemini: 'g-key' });

      await service.deleteAll();

      expect(firestore.deleteDocument).toHaveBeenCalledWith(SECRETS_PATH);
      expect(service.keys()).toBeNull();
    });

    it('does nothing while signed out', async () => {
      userId.set(null);

      await service.deleteAll();

      expect(firestore.deleteDocument).not.toHaveBeenCalled();
    });
  });

  describe('a read or write that lands after an account change', () => {
    function signIn(id: string, prefs: Partial<UserPreferences & LegacyProviderApiKeys> = {}): void {
      userId.set(id);
      currentUser.set(createMockUser(id, { preferences: prefs as UserPreferences }));
    }

    function deferred<T>() {
      let resolve!: (value: T) => void;
      let reject!: (reason?: unknown) => void;
      const promise = new Promise<T>((res, rej) => {
        resolve = res;
        reject = rej;
      });
      return { promise, resolve, reject };
    }

    it('(a) a departed account\'s save leaves the next account\'s keys in the cache', async () => {
      signIn('user-a');
      firestore.getDocument.and.resolveTo({ openai: 'a-openai' });
      await service.resolve();
      const ack = deferred<void>();
      firestore.setDocument.and.returnValue(ack.promise);

      try {
        const aSave = service.setKey('gemini', 'a-val');

        signIn('user-b');
        firestore.getDocument.and.resolveTo({ claude: 'b-claude' });
        await expectAsync(service.resolve()).toBeResolvedTo({ claude: 'b-claude' });

        ack.resolve();
        await aSave;

        expect(firestore.setDocument).toHaveBeenCalledOnceWith(
          'users/user-a/secrets/providers',
          { gemini: 'a-val' },
          true
        );
        expect(service.keys()).toEqual({ claude: 'b-claude' });
      } finally {
        ack.resolve();
      }
    });

    it('(a′) a departed account\'s save leaves the next account\'s failed read flagged', async () => {
      signIn('user-a');
      const ack = deferred<void>();
      firestore.setDocument.and.returnValue(ack.promise);

      try {
        const aSave = service.setKey('gemini', 'a-val');

        signIn('user-b');
        spyOn(console, 'warn');
        firestore.getDocument.and.rejectWith(new Error('unavailable'));
        await service.resolve();
        expect(service.loadFailed()).toBe(true);

        ack.resolve();
        await aSave;

        expect(service.loadFailed()).toBe(true);
      } finally {
        ack.resolve();
      }
    });

    it('(a″) a departed account\'s save keeps the next account\'s read in flight', async () => {
      signIn('user-a');
      const ack = deferred<void>();
      firestore.setDocument.and.returnValue(ack.promise);
      const bRead = deferred<Record<string, unknown> | null>();

      try {
        const aSave = service.setKey('gemini', 'a-val');

        signIn('user-b');
        firestore.getDocument.and.returnValue(bRead.promise);
        const firstB = service.resolve();

        ack.resolve();
        await aSave;

        const secondB = service.resolve();
        expect(firestore.getDocument.calls.allArgs()).toEqual([
          ['users/user-b/secrets/providers'],
        ]);

        bRead.resolve({ gemini: 'b-gemini' });
        await expectAsync(firstB).toBeResolvedTo({ gemini: 'b-gemini' });
        await expectAsync(secondB).toBeResolvedTo({ gemini: 'b-gemini' });
        expect(service.keys()).toEqual({ gemini: 'b-gemini' });
      } finally {
        ack.resolve();
        bRead.resolve(null);
      }
    });

    it('(b) a departed account\'s late read leaves the next account\'s keys in the cache', async () => {
      signIn('user-a');
      const aRead = deferred<Record<string, unknown> | null>();
      firestore.getDocument.and.returnValue(aRead.promise);

      try {
        const aLoad = service.resolve();

        signIn('user-b');
        firestore.getDocument.and.resolveTo({ gemini: 'b-gemini' });
        await expectAsync(service.resolve()).toBeResolvedTo({ gemini: 'b-gemini' });

        aRead.resolve({ gemini: 'a-gemini' });

        await expectAsync(aLoad).toBeResolvedTo({});
        expect(service.keys()).toEqual({ gemini: 'b-gemini' });
      } finally {
        aRead.resolve(null);
      }
    });

    it('(c) a departed account\'s failed read leaves the next account\'s good read unflagged', async () => {
      signIn('user-a');
      spyOn(console, 'warn');
      const aRead = deferred<Record<string, unknown> | null>();
      firestore.getDocument.and.returnValue(aRead.promise);

      try {
        const aLoad = service.resolve();

        signIn('user-b');
        firestore.getDocument.and.resolveTo({ gemini: 'b-gemini' });
        await expectAsync(service.resolve()).toBeResolvedTo({ gemini: 'b-gemini' });
        expect(service.loadFailed()).toBe(false);

        aRead.reject(new Error('unavailable'));

        await expectAsync(aLoad).toBeResolvedTo({});
        expect(service.loadFailed()).toBe(false);
        expect(service.keys()).toEqual({ gemini: 'b-gemini' });
      } finally {
        aRead.resolve(null);
      }
    });

    it('(c′) a departed account\'s good read leaves the next account\'s failed read flagged', async () => {
      signIn('user-a');
      spyOn(console, 'warn');
      const aRead = deferred<Record<string, unknown> | null>();
      firestore.getDocument.and.returnValue(aRead.promise);

      try {
        const aLoad = service.resolve();

        signIn('user-b');
        firestore.getDocument.and.rejectWith(new Error('unavailable'));
        await service.resolve();
        expect(service.loadFailed()).toBe(true);

        aRead.resolve({ gemini: 'a-gemini' });

        await expectAsync(aLoad).toBeResolvedTo({});
        expect(service.loadFailed()).toBe(true);
        expect(service.keys()).toBeNull();
      } finally {
        aRead.resolve(null);
      }
    });

    it('(d) a migration write that lands after an account change leaves the next account\'s keys in the cache', async () => {
      withPreferences({ geminiApiKey: 'old-g' });
      let enter: () => void = () => undefined;
      const reached = new Promise<void>(resolve => (enter = resolve));
      const ack = deferred<void>();
      firestore.setDocument.and.callFake(() => {
        enter();
        return ack.promise;
      });

      try {
        const aLoad = service.resolve();
        await reached;

        signIn('user-2');
        firestore.getDocument.and.resolveTo({ gemini: 'user-2-key' });
        await expectAsync(service.resolve()).toBeResolvedTo({ gemini: 'user-2-key' });

        ack.resolve();

        await expectAsync(aLoad).toBeResolvedTo({});
        expect(firestore.setDocument)
          .withContext('the switch waits for this write to start: before it, the migration would bail at its own first check and the case would prove nothing about the cache')
          .toHaveBeenCalledOnceWith(SECRETS_PATH, { gemini: 'old-g' }, true);
        expect(service.keys()).toEqual({ gemini: 'user-2-key' });
        expect(auth.clearStoredProviderApiKeys).not.toHaveBeenCalled();
      } finally {
        ack.resolve();
      }
    });
  });
});
