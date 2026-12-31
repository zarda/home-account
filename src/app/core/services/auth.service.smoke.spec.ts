import { TestBed } from '@angular/core/testing';
import { initializeApp, deleteApp, FirebaseApp } from '@angular/fire/app';
import {
  getAuth,
  connectAuthEmulator,
  signInAnonymously,
  signInWithCustomToken,
  signOut,
  Auth
} from '@angular/fire/auth';
import {
  getFirestore,
  connectFirestoreEmulator,
  terminate,
  disableNetwork,
  enableNetwork,
  doc,
  getDoc,
  setDoc,
  deleteDoc,
  updateDoc,
  Firestore,
  Timestamp
} from '@angular/fire/firestore';
import { signal } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { AuthService } from './auth.service';
import { ClientGoneService } from './client-gone.service';
import { TranslationService, SupportedLocale } from './translation.service';
import { ThemeService } from './theme.service';
import { AccessibilityService } from './accessibility.service';
import { SecurityLogService } from './security-log.service';
import { NotificationService } from './notification.service';
import { PwaService } from './pwa.service';
import { PAGE_RELOAD } from './page-reload';
import { DEFAULT_USER_PREFERENCES, DashboardLayout } from '../../models';
import { emulatorCustomToken } from './testing/emulator-custom-token';
import { CATALOGS } from './testing/catalog-translator';
import { silenceFirebaseWarnings } from './testing/silence-firebase-warnings';
silenceFirebaseWarnings();

describe('AuthService (emulator smoke test)', () => {
  const FIRESTORE_HOST = '127.0.0.1';
  const FIRESTORE_PORT = 8080;
  const AUTH_URL = 'http://127.0.0.1:9099';

  function translationStub(
    locale: SupportedLocale = 'en',
    detected: SupportedLocale | null = locale
  ) {
    return {
      syncFromDatabase: jasmine.createSpy('syncFromDatabase'),
      t: jasmine.createSpy('t').and.callFake((k: string) => k),
      currentLocale: signal<SupportedLocale>(locale),
      requestedLocale: signal<SupportedLocale>(locale),
      detectedBrowserLocale: detected
    };
  }

  function stubProviders(locale: SupportedLocale = 'en') {
    return [
      { provide: TranslationService, useValue: translationStub(locale) },
      { provide: ThemeService, useValue: { init: jasmine.createSpy('init') } },
      { provide: AccessibilityService, useValue: { init: jasmine.createSpy('init') } },
      {
        provide: SecurityLogService,
        useValue: { record: jasmine.createSpy('record').and.resolveTo() }
      },
      {
        provide: NotificationService,
        useValue: jasmine.createSpyObj('NotificationService', ['success', 'error', 'info'])
      },
      { provide: PwaService, useValue: { isOnline: signal(false) } },
      { provide: PAGE_RELOAD, useValue: jasmine.createSpy('reload') }
    ];
  }

  async function waitFor(predicate: () => boolean, what: string, timeoutMs = 5000): Promise<void> {
    const start = Date.now();
    while (!predicate()) {
      if (Date.now() - start > timeoutMs) throw new Error(`timed out waiting for ${what}`);
      await new Promise(resolve => setTimeout(resolve, 25));
    }
  }

  describe('profile load and writes', () => {
    let app: FirebaseApp;
    let auth: Auth;
    let firestore: ReturnType<typeof getFirestore>;
    let uid: string;

    beforeAll(async () => {
      app = initializeApp(
        { apiKey: 'fake-api-key', projectId: 'demo-home-account' },
        `auth-smoke-${Date.now()}`
      );
      auth = getAuth(app);
      connectAuthEmulator(auth, AUTH_URL, { disableWarnings: true });
      firestore = getFirestore(app);
      connectFirestoreEmulator(firestore, FIRESTORE_HOST, FIRESTORE_PORT);
      uid = (await signInAnonymously(auth)).user.uid;
    });

    afterAll(async () => {
      await deleteApp(app).catch(() => undefined);
    });

    beforeEach(() => {
      TestBed.configureTestingModule({
        providers: [
          AuthService,
          { provide: Auth, useValue: auth },
          { provide: Firestore, useValue: firestore },
          ...stubProviders()
        ]
      });
    });

    function userRef() {
      return doc(firestore, 'users', uid);
    }

    async function authedService(): Promise<AuthService> {
      const service = TestBed.inject(AuthService);
      await waitFor(() => service.isAuthenticated(), 'the profile load');
      return service;
    }

    it('creates the profile document with defaults on first sign-in', async () => {
      await deleteDoc(userRef());

      const service = await authedService();

      expect(service.currentUser()!.id).toBe(uid);
      expect(service.userId()).toBe(uid);
      expect(service.isLoading()).toBeFalse();
      expect(service.firebaseUser()!.uid).toBe(uid);

      const written = (await getDoc(userRef())).data()!;
      expect(written['email']).toBe('');
      expect('displayName' in written).toBeTrue();
      expect(written['displayName']).toBe('');
      expect(written['preferences']).toEqual(DEFAULT_USER_PREFERENCES as unknown as Record<string, unknown>);
      expect('photoURL' in written).toBeFalse();
    });

    it('writes no profile when the client goes between the read that found none and the write', async () => {
      await authedService();
      await deleteDoc(userRef());
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        providers: [
          AuthService,
          { provide: Auth, useValue: auth },
          { provide: Firestore, useValue: firestore },
          ...stubProviders()
        ]
      });
      const client = TestBed.inject(ClientGoneService);
      const read = spyOn(
        AuthService.prototype as unknown as { stillSignedInAs: (uid: string) => boolean },
        'stillSignedInAs'
      ).and.callFake(() => {
        client.mark();
        return true;
      });
      spyOn(console, 'error');

      const service = TestBed.inject(AuthService);
      await waitFor(() => service.profileDegraded(), 'the refused profile write');

      expect(read).toHaveBeenCalled();
      const { error } = TestBed.inject(NotificationService) as jasmine.SpyObj<NotificationService>;
      expect(error.calls.allArgs()).withContext('the notices').toEqual([['insights.clientGoneTitle']]);
      expect((await getDoc(userRef())).exists()).withContext('a profile on the emulator').toBeFalse();
    });

    it('seeds preferences.language from the detected locale on first sign-in', async () => {
      await deleteDoc(userRef());
      TestBed.overrideProvider(TranslationService, { useValue: translationStub('ja') });

      const service = await authedService();

      const written = (await getDoc(userRef())).data()!;
      const writtenPreferences = written['preferences'] as Record<string, unknown>;
      expect(writtenPreferences['language'])
        .withContext("a non-default seed, so a create path that fell back to DEFAULT_USER_PREFERENCES's 'en' fails here")
        .toBe('ja');
      expect(service.currentUser()!.preferences.language).toBe('ja');
    });

    it('seeds from the device, not from the language the session is already speaking', async () => {
      await deleteDoc(userRef());
      TestBed.overrideProvider(TranslationService, {
        useValue: translationStub('ja', null)
      });

      const service = await authedService();

      const written = (await getDoc(userRef())).data()!;
      const writtenPreferences = written['preferences'] as Record<string, unknown>;
      expect(writtenPreferences['language']).toBe('en');
      expect(service.currentUser()!.preferences.language).toBe('en');
    });

    it('answers once that it wrote the account its profile, and to that account alone', async () => {
      await deleteDoc(userRef());

      const service = await authedService();

      expect(service.takeCreatedProfile('someone-else')).toBeFalse();
      expect(service.takeCreatedProfile(uid)).toBeTrue();
      expect(service.takeCreatedProfile(uid)).toBeFalse();
    });

    it('does not call an account new when its profile was already there', async () => {
      await setDoc(userRef(), {
        email: 'seeded@example.com',
        displayName: 'Seeded Name',
        createdAt: Timestamp.fromMillis(1_000),
        lastLoginAt: Timestamp.fromMillis(1_000),
        preferences: DEFAULT_USER_PREFERENCES
      });

      const service = await authedService();

      expect(service.takeCreatedProfile(uid)).toBeFalse();
    });

    it('returns the stored profile and bumps lastLoginAt when one exists', async () => {
      await setDoc(userRef(), {
        email: 'seeded@example.com',
        displayName: 'Seeded Name',
        createdAt: Timestamp.fromMillis(1_000),
        lastLoginAt: Timestamp.fromMillis(1_000),
        preferences: DEFAULT_USER_PREFERENCES
      });

      const service = await authedService();

      expect(service.currentUser()!.displayName).toBe('Seeded Name');
      expect(service.currentUser()!.email).toBe('seeded@example.com');

      let stored = (await getDoc(userRef())).data()!;
      const start = Date.now();
      while ((stored['lastLoginAt'] as Timestamp).toMillis() <= 1_000) {
        if (Date.now() - start > 5000) break;
        await new Promise(resolve => setTimeout(resolve, 25));
        stored = (await getDoc(userRef())).data()!;
      }
      expect((stored['lastLoginAt'] as Timestamp).toMillis()).toBeGreaterThan(1_000);
      expect((stored['createdAt'] as Timestamp).toMillis()).toBe(1_000);
    });

    it('updateUserPreferences sends only the touched key, so concurrent edits survive', async () => {
      const service = await authedService();
      const before = service.currentUser()!.preferences;

      await updateDoc(userRef(), { 'preferences.theme': 'dark' });

      await service.updateUserPreferences({ baseCurrency: 'EUR' });

      const written = (await getDoc(userRef())).data()!['preferences'] as Record<string, unknown>;
      expect(written['baseCurrency']).toBe('EUR');
      expect(written['theme']).toBe('dark');
      expect(service.currentUser()!.preferences).toEqual({ ...before, baseCurrency: 'EUR' });
    });

    it('clearUserPreferences deletes the dashboard layout without clobbering a concurrent write, and the signal only drops the cleared key', async () => {
      const service = await authedService();
      const dashboardLayout: DashboardLayout = {
        order: ['budgets', 'chart', 'recent', 'upcoming', 'insights'],
        hidden: ['insights'],
      };
      await service.updateUserPreferences({ dashboardLayout });
      const before = service.currentUser()!.preferences;

      await updateDoc(userRef(), { 'preferences.theme': 'dark' });

      await service.clearUserPreferences(['dashboardLayout']);

      const written = (await getDoc(userRef())).data()!['preferences'] as Record<string, unknown>;
      expect('dashboardLayout' in written).toBeFalse();
      expect(written['theme']).toBe('dark');

      // eslint-disable-next-line @typescript-eslint/no-unused-vars -- _removed only names the key the rest leaves out
      const { dashboardLayout: _removed, ...rest } = before as unknown as Record<string, unknown>;
      expect(service.currentUser()!.preferences)
        .withContext("the session's view less the cleared key: the service holds no document listener, so the other device's theme never reaches the signal")
        .toEqual(rest as unknown as typeof before);
    });

    function storedLayout(snapshot: Record<string, unknown>): unknown {
      return (snapshot['preferences'] as Record<string, unknown>)['dashboardLayout'];
    }

    it('updatePreferenceFields stores a hide as hidden alone, with no order (AC 2)', async () => {
      const service = await authedService();
      await service.clearUserPreferences(['dashboardLayout']);

      await service.updatePreferenceFields('dashboardLayout', { hidden: { set: ['insights'] } });

      const stored = storedLayout((await getDoc(userRef())).data()!) as Record<string, unknown>;
      expect(stored).toEqual({ hidden: ['insights'] });
      expect('order' in stored).toBeFalse();
      expect(service.currentUser()!.preferences.dashboardLayout).toEqual({ hidden: ['insights'] });
    });

    it('updatePreferenceFields leaves the order another device wrote, and deleting hidden leaves it too', async () => {
      const service = await authedService();
      const sessionOrder = ['budgets', 'chart', 'recent', 'upcoming', 'insights'];
      await service.updateUserPreferences({ dashboardLayout: { order: sessionOrder } });
      const otherOrder = ['chart', 'future-card', 'recent', 'budgets', 'upcoming', 'insights'];
      await updateDoc(userRef(), { 'preferences.dashboardLayout.order': otherOrder });

      await service.updatePreferenceFields('dashboardLayout', { hidden: { set: ['recent'] } });

      expect(storedLayout((await getDoc(userRef())).data()!)).toEqual({
        order: otherOrder,
        hidden: ['recent']
      });
      expect(service.currentUser()!.preferences.dashboardLayout).toEqual({
        order: sessionOrder,
        hidden: ['recent']
      });

      await service.updatePreferenceFields('dashboardLayout', { hidden: { delete: true } });

      expect(storedLayout((await getDoc(userRef())).data()!)).toEqual({ order: otherOrder });
      expect(service.currentUser()!.preferences.dashboardLayout).toEqual({ order: sessionOrder });
    });

    it('updatePreferenceFields replaces a stored value that is not a map, in the document as in the signal', async () => {
      const service = await authedService();
      await service.updateUserPreferences({ dashboardLayout: 'not-a-map' as never });

      await service.updatePreferenceFields('dashboardLayout', { hidden: { set: ['insights'] } });

      expect(storedLayout((await getDoc(userRef())).data()!)).toEqual({ hidden: ['insights'] });
      expect(service.currentUser()!.preferences.dashboardLayout).toEqual({ hidden: ['insights'] });
    });

    it('lands the language write the Google heal issues, in the document and in the signal', async () => {
      await setDoc(userRef(), {
        email: 'heal@example.com',
        displayName: 'Heal Target',
        createdAt: Timestamp.now(),
        lastLoginAt: Timestamp.now(),
        preferences: DEFAULT_USER_PREFERENCES
      });

      const service = await authedService();

      await service.updateUserPreferences({ language: 'tc' });

      const written = (await getDoc(userRef())).data()!['preferences'] as Record<string, unknown>;
      expect(written['language']).toBe('tc');
      expect(service.currentUser()!.preferences.language).toBe('tc');
    });

    it('clearStoredProviderApiKeys deletes the legacy fields without clobbering the map', async () => {
      await setDoc(userRef(), {
        email: 'legacy@example.com',
        displayName: 'Legacy Keys',
        createdAt: Timestamp.now(),
        lastLoginAt: Timestamp.now(),
        preferences: DEFAULT_USER_PREFERENCES
      });
      await updateDoc(userRef(), {
        'preferences.geminiApiKey': 'legacy-g',
        'preferences.openaiApiKey': 'legacy-o',
        'preferences.claudeApiKey': 'legacy-c'
      });
      const service = await authedService();
      expect('geminiApiKey' in service.currentUser()!.preferences)
        .withContext('the session loaded the keys it is about to clear, so the local check below cannot pass on a profile that never held them')
        .toBeTrue();

      await service.clearStoredProviderApiKeys();

      const written = (await getDoc(userRef())).data()!['preferences'] as Record<string, unknown>;
      expect('geminiApiKey' in written).toBeFalse();
      expect('openaiApiKey' in written).toBeFalse();
      expect('claudeApiKey' in written).toBeFalse();
      expect(written['language']).toBeDefined();
      const local = service.currentUser()!.preferences as unknown as Record<string, unknown>;
      expect('geminiApiKey' in local).toBeFalse();
    });

    it('updateUserProfile patches the named fields in place', async () => {
      const service = await authedService();

      await service.updateUserProfile({ displayName: 'Renamed' });

      expect((await getDoc(userRef())).data()!['displayName']).toBe('Renamed');
      expect(service.currentUser()!.displayName).toBe('Renamed');
    });
  });

  describe('profile-load failure', () => {
    let app: FirebaseApp;
    let auth: Auth;
    let firestore: ReturnType<typeof getFirestore>;

    beforeAll(async () => {
      app = initializeApp(
        { apiKey: 'fake-api-key', projectId: 'demo-home-account' },
        `auth-smoke-broken-${Date.now()}`
      );
      auth = getAuth(app);
      connectAuthEmulator(auth, AUTH_URL, { disableWarnings: true });
      firestore = getFirestore(app);
      connectFirestoreEmulator(firestore, FIRESTORE_HOST, FIRESTORE_PORT);
      await signInAnonymously(auth);
      await terminate(firestore);
    });

    afterAll(async () => {
      await deleteApp(app).catch(() => undefined);
    });

    beforeEach(() => {
      TestBed.configureTestingModule({
        providers: [
          AuthService,
          { provide: Auth, useValue: auth },
          { provide: Firestore, useValue: firestore },
          ...stubProviders()
        ]
      });
    });

    it('stays signed in on a degraded fallback profile instead of bouncing to login', async () => {
      spyOn(console, 'error');
      const service = TestBed.inject(AuthService);

      await waitFor(() => !service.isLoading(), 'the listener to settle');

      expect(service.firebaseUser()).not.toBeNull();
      expect(service.currentUser()).not.toBeNull();
      expect(service.currentUser()!.id).toBe(auth.currentUser!.uid);
      expect(service.isAuthenticated()).toBeTrue();
      expect(service.profileDegraded()).toBeTrue();

      expect(console.error).toHaveBeenCalled();
      const notifications = TestBed.inject(NotificationService) as jasmine.SpyObj<NotificationService>;
      expect(notifications.error).toHaveBeenCalledWith('auth.profileLoadDegraded');
    });

    it('a reconnect retry against still-broken Firestore stays safely degraded', async () => {
      spyOn(console, 'error');
      const service = TestBed.inject(AuthService);
      await waitFor(() => !service.isLoading(), 'the listener to settle');
      expect(service.profileDegraded()).toBeTrue();

      const pwa = TestBed.inject(PwaService) as unknown as {
        isOnline: ReturnType<typeof signal<boolean>>;
      };
      pwa.isOnline.set(true);
      TestBed.tick();
      await new Promise(resolve => setTimeout(resolve, 100));

      expect(service.isAuthenticated()).toBeTrue();
      expect(service.profileDegraded()).toBeTrue();
    });

  });

  describe('sign-out', () => {
    let app: FirebaseApp;
    let auth: Auth;
    let firestore: ReturnType<typeof getFirestore>;

    beforeAll(async () => {
      app = initializeApp(
        { apiKey: 'fake-api-key', projectId: 'demo-home-account' },
        `auth-smoke-signout-${Date.now()}`
      );
      auth = getAuth(app);
      connectAuthEmulator(auth, AUTH_URL, { disableWarnings: true });
      firestore = getFirestore(app);
      connectFirestoreEmulator(firestore, FIRESTORE_HOST, FIRESTORE_PORT);
      await signInAnonymously(auth);
    });

    afterAll(async () => {
      await deleteApp(app).catch(() => undefined);
    });

    it('clears the user signals', async () => {
      TestBed.configureTestingModule({
        providers: [
          AuthService,
          { provide: Auth, useValue: auth },
          { provide: Firestore, useValue: firestore },
          ...stubProviders()
        ]
      });
      const service = TestBed.inject(AuthService);
      await waitFor(() => service.isAuthenticated(), 'the profile load');

      await service.signOut();

      expect(service.currentUser()).toBeNull();
      expect(service.isAuthenticated()).toBeFalse();
      expect(auth.currentUser).toBeNull();
      expect(service.firebaseUser()).toBeNull();
    });
  });

  describe('an account change this page did not start', () => {
    let app: FirebaseApp;
    let auth: Auth;
    let firestore: ReturnType<typeof getFirestore>;
    let reload: jasmine.Spy;

    beforeAll(async () => {
      app = initializeApp(
        { apiKey: 'fake-api-key', projectId: 'demo-home-account' },
        `auth-smoke-switch-${Date.now()}`
      );
      auth = getAuth(app);
      connectAuthEmulator(auth, AUTH_URL, { disableWarnings: true });
      firestore = getFirestore(app);
      connectFirestoreEmulator(firestore, FIRESTORE_HOST, FIRESTORE_PORT);
      await signInAnonymously(auth);
    });

    afterAll(async () => {
      await deleteApp(app).catch(() => undefined);
    });

    beforeEach(async () => {
      TestBed.configureTestingModule({
        providers: [
          AuthService,
          { provide: Auth, useValue: auth },
          { provide: Firestore, useValue: firestore },
          ...stubProviders()
        ]
      });
      if (!auth.currentUser) await signInAnonymously(auth);
      reload = TestBed.inject(PAGE_RELOAD) as jasmine.Spy;
    });

    it('reloads once when the account moves to another with no sign-out between, the signals staying on the first', async () => {
      const service = TestBed.inject(AuthService);
      await waitFor(() => service.isAuthenticated(), 'the profile load');
      const first = auth.currentUser!.uid;

      await signInWithCustomToken(auth, emulatorCustomToken(`switch-${Date.now()}`));

      expect(reload).toHaveBeenCalledTimes(1);
      expect(auth.currentUser!.uid).not.toBe(first);
      expect(service.firebaseUser()!.uid).toBe(first);
      expect(service.currentUser()!.id).toBe(first);
    });

    it('reloads nothing for its own sign-out', async () => {
      const service = TestBed.inject(AuthService);
      await waitFor(() => service.isAuthenticated(), 'the profile load');

      await service.signOut();

      expect(service.firebaseUser()).toBeNull();
      expect(reload).not.toHaveBeenCalled();
    });

    it('reloads once on a sign-out it did not start', async () => {
      const service = TestBed.inject(AuthService);
      await waitFor(() => service.isAuthenticated(), 'the profile load');

      await signOut(auth);

      expect(reload).toHaveBeenCalledTimes(1);
      expect(service.currentUser()).not.toBeNull();
    });

    it('reloads once on a sign-in it did not start, onto a page that started signed out', async () => {
      await signOut(auth);
      const service = TestBed.inject(AuthService);
      await waitFor(() => !service.isLoading(), 'the signed-out first state');

      await signInAnonymously(auth);

      expect(reload).toHaveBeenCalledTimes(1);
      expect(service.isAuthenticated()).toBeFalse();
    });
  });

  describe('degraded recovery', () => {
    let app: FirebaseApp;
    let auth: Auth;
    let firestore: ReturnType<typeof getFirestore>;

    beforeAll(async () => {
      app = initializeApp(
        { apiKey: 'fake-api-key', projectId: 'demo-home-account' },
        `auth-smoke-recovery-${Date.now()}`
      );
      auth = getAuth(app);
      connectAuthEmulator(auth, AUTH_URL, { disableWarnings: true });
      firestore = getFirestore(app);
      connectFirestoreEmulator(firestore, FIRESTORE_HOST, FIRESTORE_PORT);
      await signInAnonymously(auth);
    });

    afterAll(async () => {
      await deleteApp(app).catch(() => undefined);
    });

    beforeEach(() => {
      TestBed.configureTestingModule({
        providers: [
          AuthService,
          { provide: Auth, useValue: auth },
          { provide: Firestore, useValue: firestore },
          ...stubProviders()
        ]
      });
    });

    it('a reconnect retry swaps the real profile in for the session that is still live', async () => {
      const service = TestBed.inject(AuthService);
      await waitFor(() => service.isAuthenticated(), 'the profile load');
      const uid = auth.currentUser!.uid;
      await setDoc(doc(firestore, 'users', uid), { displayName: 'Recovered' }, { merge: true });

      service.currentUser.set({ id: uid, displayName: 'Fallback' } as never);
      service.profileDegraded.set(true);
      (TestBed.inject(PwaService) as unknown as {
        isOnline: ReturnType<typeof signal<boolean>>;
      }).isOnline.set(true);
      await new Promise(resolve => setTimeout(resolve, 0));
      TestBed.tick();

      await waitFor(() => !service.profileDegraded(), 'the retry to swap in the real profile');
      expect(service.currentUser()!.displayName)
        .withContext('the stored document, read for real once the flag was armed by hand: this client read the profile online, so a disabled network would be answered from its cache')
        .toBe('Recovered');
      expect(service.currentUser()!.id).toBe(uid);
      expect(service.isAuthenticated()).toBeTrue();
    });

    it('signing back in leaves no stale degraded flag behind', async () => {
      const service = TestBed.inject(AuthService);
      await waitFor(() => service.isAuthenticated(), 'the profile load');

      await service.signOut();
      await waitFor(() => service.firebaseUser() === null, 'the listener to observe the sign-out');

      await (
        service as unknown as { ownAccountChange: <T>(change: () => Promise<T>) => Promise<T> }
      ).ownAccountChange(() => signInAnonymously(auth));
      await waitFor(() => service.isAuthenticated(), 'the new session to load its profile');

      expect(service.profileDegraded()).toBeFalse();
      expect(service.currentUser()!.id).toBe(auth.currentUser!.uid);
    });
  });

  describe('sign-out during a profile retry', () => {
    let app: FirebaseApp;
    let auth: Auth;
    let firestore: ReturnType<typeof getFirestore>;
    let uid: string;

    beforeAll(async () => {
      app = initializeApp(
        { apiKey: 'fake-api-key', projectId: 'demo-home-account' },
        `auth-smoke-ghost-${Date.now()}`
      );
      auth = getAuth(app);
      connectAuthEmulator(auth, AUTH_URL, { disableWarnings: true });
      firestore = getFirestore(app);
      connectFirestoreEmulator(firestore, FIRESTORE_HOST, FIRESTORE_PORT);
      uid = (await signInAnonymously(auth)).user.uid;
    });

    afterAll(async () => {
      await enableNetwork(firestore).catch(() => undefined);
      await deleteApp(app).catch(() => undefined);
    });

    beforeEach(() => {
      TestBed.configureTestingModule({
        providers: [
          AuthService,
          { provide: Auth, useValue: auth },
          { provide: Firestore, useValue: firestore },
          ...stubProviders()
        ]
      });
    });

    it('a retry that resolves after sign-out does not resurrect the session', async () => {
      const service = TestBed.inject(AuthService);
      await waitFor(() => service.isAuthenticated(), 'the profile load');
      const endedSession = service.firebaseUser()!;

      await disableNetwork(firestore);
      expect((await getDoc(doc(firestore, 'users', uid))).exists())
        .withContext('offline, the cached document answers, so the retry resolves rather than being denied into .catch')
        .toBeTrue();

      await service.signOut();
      await waitFor(() => service.firebaseUser() === null, 'the listener to observe the sign-out');

      service.firebaseUser.set(endedSession);
      service.profileDegraded.set(true);
      (TestBed.inject(PwaService) as unknown as {
        isOnline: ReturnType<typeof signal<boolean>>;
      }).isOnline.set(true);
      await new Promise(resolve => setTimeout(resolve, 0));
      TestBed.tick();
      await new Promise(resolve => setTimeout(resolve, 200));

      expect(auth.currentUser).toBeNull();
      expect(service.currentUser())
        .withContext('held by the two retry guards together: the start gate alone satisfies it, so the guard inside .then is pinned in the unit spec')
        .toBeNull();
      expect(service.isAuthenticated()).toBeFalse();
      expect(service.profileDegraded()).toBeTrue();
    });
  });

  describe('the first load, with the real TranslationService', () => {
    let app: FirebaseApp;
    let auth: Auth;
    let firestore: ReturnType<typeof getFirestore>;
    let uid: string;
    let foundLang = '';

    beforeAll(async () => {
      app = initializeApp(
        { apiKey: 'fake-api-key', projectId: 'demo-home-account' },
        `auth-smoke-first-load-${Date.now()}`
      );
      auth = getAuth(app);
      connectAuthEmulator(auth, AUTH_URL, { disableWarnings: true });
      firestore = getFirestore(app);
      connectFirestoreEmulator(firestore, FIRESTORE_HOST, FIRESTORE_PORT);
      uid = `auth-smoke-first-load-${Date.now()}`;
    });

    afterAll(async () => {
      await deleteApp(app).catch(() => undefined);
    });

    beforeEach(() => {
      foundLang = document.documentElement.lang;
      TestBed.configureTestingModule({
        providers: [
          AuthService,
          TranslationService,
          provideHttpClient(),
          provideHttpClientTesting(),
          { provide: Auth, useValue: auth },
          { provide: Firestore, useValue: firestore },
          ...stubProviders().filter(provider => provider.provide !== TranslationService)
        ]
      });
    });

    afterEach(async () => {
      await signOut(auth).catch(() => undefined);
      document.documentElement.lang = foundLang;
    });

    /** Waits, rendering effects, until the catalog for `locale` has been asked for, and holds that request. */
    async function requestFor(http: HttpTestingController, locale: SupportedLocale): Promise<TestRequest> {
      let held: TestRequest | undefined;
      await waitFor(() => {
        TestBed.tick();
        held ??= http.match(`/assets/i18n/${locale}.json`)[0];
        return !!held;
      }, `the ${locale} catalog to be asked for`);
      return held!;
    }

    const cases: readonly { browser: string; browserLocale: SupportedLocale; stored: SupportedLocale }[] = [
      { browser: 'ja-JP', browserLocale: 'ja', stored: 'en' },
      { browser: 'en-US', browserLocale: 'en', stored: 'ja' }
    ];

    for (const { browser, browserLocale, stored } of cases) {
      it(`ends in the stored ${stored} under a ${browser} browser when the ${browserLocale} catalog lands last`, async () => {
        await signInWithCustomToken(auth, emulatorCustomToken(uid));
        await setDoc(doc(firestore, 'users', uid), {
          email: '',
          displayName: 'First Load',
          createdAt: Timestamp.now(),
          lastLoginAt: Timestamp.now(),
          preferences: { ...DEFAULT_USER_PREFERENCES, language: stored, onboardingCompleted: true }
        });
        await signOut(auth);
        spyOnProperty(navigator, 'language', 'get').and.returnValue(browser);

        const http = TestBed.inject(HttpTestingController);
        const translation = TestBed.inject(TranslationService);
        const starting = translation.init();
        const browserCatalog = await requestFor(http, browserLocale);

        const service = TestBed.inject(AuthService);
        await waitFor(() => !service.isLoading(), 'the signed-out session to settle');
        await (
          service as unknown as { ownAccountChange: <T>(change: () => Promise<T>) => Promise<T> }
        ).ownAccountChange(() => signInWithCustomToken(auth, emulatorCustomToken(uid)));
        await waitFor(() => service.currentUser()?.id === uid, 'the stored profile to load');
        expect(service.currentUser()!.preferences.language).toBe(stored);

        const storedCatalog = await requestFor(http, stored);
        storedCatalog.flush(CATALOGS[stored]);
        browserCatalog.flush(CATALOGS[browserLocale]);
        await starting;
        TestBed.tick();

        expect(translation.currentLocale())
          .withContext(`the stored language, though the ${browserLocale} catalog landed after it`)
          .toBe(stored);
        expect(translation.requestedLocale()).toBe(stored);
        expect(document.documentElement.lang).toBe(stored);
        expect(translation.t('common.shareUnderOne'))
          .withContext(`the ${stored} catalog's words`)
          .toBe(CATALOGS[stored].common.shareUnderOne);
        http.verify();
      }, 20000);
    }
  });
});
