// Import the Firebase SDK through @angular/fire (not the root `firebase/*`
// packages) for the same compatibility reason as the FirestoreService suite.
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
import { AuthService } from './auth.service';
import { TranslationService, SupportedLocale } from './translation.service';
import { ThemeService } from './theme.service';
import { AccessibilityService } from './accessibility.service';
import { SecurityLogService } from './security-log.service';
import { NotificationService } from './notification.service';
import { PwaService } from './pwa.service';
import { PAGE_RELOAD } from './page-reload';
import { DEFAULT_USER_PREFERENCES, DashboardLayout } from '../../models';
import { emulatorCustomToken } from './testing/emulator-custom-token';
import { silenceFirebaseWarnings } from './testing/silence-firebase-warnings';
silenceFirebaseWarnings();

/**
 * Integration smoke test for AuthService against the auth and Firestore
 * emulators: the create and existing branches of the profile load, the
 * profile-load failure path (a signed-in auth user whose Firestore is
 * unreachable must stay signed in on a degraded fallback profile, not be
 * bounced to login), and the profile/preference write paths with their
 * exact written shapes.
 *
 * The module-level @angular/fire calls the service makes cannot be spied on,
 * which is why this coverage runs against the emulator rather than in the
 * unit spec (which covers the pure seam and the signal contracts).
 */
describe('AuthService (emulator smoke test)', () => {
  const FIRESTORE_HOST = '127.0.0.1';
  const FIRESTORE_PORT = 8080;
  const AUTH_URL = 'http://127.0.0.1:9099';

  // The locale the app is speaking, and — separately — the one the device
  // asked for. They agree on an ordinary page load, which is why `detected`
  // defaults to `locale`; the create path reads only the second, so a case
  // that needs them to disagree passes both. 'en' keeps the written defaults
  // comparable with DEFAULT_USER_PREFERENCES below; a case that needs a
  // non-default seed passes its own locale in, including to override the
  // provider mid-test.
  function translationStub(
    locale: SupportedLocale = 'en',
    detected: SupportedLocale | null = locale
  ) {
    return {
      syncFromDatabase: jasmine.createSpy('syncFromDatabase'),
      t: jasmine.createSpy('t').and.callFake((k: string) => k),
      currentLocale: signal<SupportedLocale>(locale),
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
      // Offline by default so the profile-retry effect only runs when a
      // spec flips it deliberately.
      { provide: PwaService, useValue: { isOnline: signal(false) } },
      // A real reload would abort the whole Karma run. Every block spreads
      // these providers, so none falls back to the real token.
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
      // An anonymous sign-in names nobody: the key is stored (the rules require
      // it on create) and holds '', not an English word.
      expect('displayName' in written).toBeTrue();
      expect(written['displayName']).toBe('');
      expect(written['preferences']).toEqual(DEFAULT_USER_PREFERENCES as unknown as Record<string, unknown>);
      // An anonymous account has no photo; the key must be absent, not null.
      expect('photoURL' in written).toBeFalse();
    });

    it('seeds preferences.language from the detected locale on first sign-in', async () => {
      await deleteDoc(userRef());
      // A device that asked for a non-default locale, so the assertion below
      // fails if the create path ever falls back to DEFAULT_USER_PREFERENCES's
      // 'en' instead of reading `detectedBrowserLocale` off the stub. The
      // shared beforeEach registers the 'en' stub first; this override
      // replaces it before AuthService (and its onAuthStateChanged listener)
      // is constructed by authedService() below.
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
      // An in-session account switch: sign-out is an SPA navigation and
      // nothing resets the locale, so the departing user leaves the app
      // speaking Japanese while this device never named a language we ship.
      // Seeding from currentLocale() here would write the previous person's
      // choice into a brand-new account and keep it there — there is no
      // migration — and would disagree with the Google heal's second guard,
      // which asks detectedBrowserLocale.
      TestBed.overrideProvider(TranslationService, {
        useValue: translationStub('ja', null)
      });

      const service = await authedService();

      const written = (await getDoc(userRef())).data()!;
      const writtenPreferences = written['preferences'] as Record<string, unknown>;
      expect(writtenPreferences['language']).toBe('en');
      expect(service.currentUser()!.preferences.language).toBe('en');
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

      // The stored document won, rather than a fresh default profile.
      expect(service.currentUser()!.displayName).toBe('Seeded Name');
      expect(service.currentUser()!.email).toBe('seeded@example.com');

      // The lastLoginAt bump is deliberately not awaited by the service (an
      // offline launch must not block on it), so poll for it here.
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

      // An edit from "another device", landing after this session read its
      // snapshot. The whole-map rewrite this method used to do would revert
      // it; the per-field write must not.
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

      // An edit from "another device", landing after the layout write above.
      await updateDoc(userRef(), { 'preferences.theme': 'dark' });

      await service.clearUserPreferences(['dashboardLayout']);

      const written = (await getDoc(userRef())).data()!['preferences'] as Record<string, unknown>;
      expect('dashboardLayout' in written).toBeFalse();
      expect(written['theme']).toBe('dark');

      // The service has no document listener, so the signal never picks up
      // the other device's theme — only the field this call itself deleted.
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
      // Earlier cases run in random order and may leave a layout behind.
      await service.clearUserPreferences(['dashboardLayout']);

      await service.updatePreferenceFields('dashboardLayout', { hidden: { set: ['insights'] } });

      // The SDK made the absent parent map for the nested path.
      const stored = storedLayout((await getDoc(userRef())).data()!) as Record<string, unknown>;
      expect(stored).toEqual({ hidden: ['insights'] });
      expect('order' in stored).toBeFalse();
      expect(service.currentUser()!.preferences.dashboardLayout).toEqual({ hidden: ['insights'] });
    });

    it('updatePreferenceFields leaves the order another device wrote, and deleting hidden leaves it too', async () => {
      const service = await authedService();
      const sessionOrder = ['budgets', 'chart', 'recent', 'upcoming', 'insights'];
      await service.updateUserPreferences({ dashboardLayout: { order: sessionOrder } });
      // Another device's raw write, carrying a card this build does not know.
      const otherOrder = ['chart', 'future-card', 'recent', 'budgets', 'upcoming', 'insights'];
      await updateDoc(userRef(), { 'preferences.dashboardLayout.order': otherOrder });

      await service.updatePreferenceFields('dashboardLayout', { hidden: { set: ['recent'] } });

      expect(storedLayout((await getDoc(userRef())).data()!)).toEqual({
        order: otherOrder,
        hidden: ['recent']
      });
      // No document listener: the signal is this session's view plus the field it wrote.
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
      // A self-contained existing document, independent of whatever earlier
      // specs left at this uid: the point is the write, not a prior state.
      await setDoc(userRef(), {
        email: 'heal@example.com',
        displayName: 'Heal Target',
        createdAt: Timestamp.now(),
        lastLoginAt: Timestamp.now(),
        preferences: DEFAULT_USER_PREFERENCES
      });

      const service = await authedService();

      // healLanguageFromGoogleProfile itself cannot be reached from here — it
      // hangs off signInWithPopup, a module-level @angular/fire function that
      // cannot be spied — so this drives the one call it makes, rather than
      // hand-copying the shape that call produces. Break the field-path
      // construction in updateUserPreferences and this case fails.
      await service.updateUserPreferences({ language: 'tc' });

      const written = (await getDoc(userRef())).data()!['preferences'] as Record<string, unknown>;
      expect(written['language']).toBe('tc');
      // The other half of the adoption: the signal write is what the
      // preferences-sync effect watches, and it is the only thing that moves
      // the UI — the heal deliberately does not wait for the document.
      expect(service.currentUser()!.preferences.language).toBe('tc');
    });

    it('clearStoredProviderApiKeys deletes the legacy fields without clobbering the map', async () => {
      // A self-contained existing document first, as the heal case writes:
      // this block runs in random order, and when this case comes first
      // nothing has created the profile yet, so the update below would be
      // refused by the rules (an update with no document to compare against).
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
      // Anti-vacuity: the session loaded the keys it is about to clear, so the
      // local assertion below cannot pass on a profile that never held them.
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
      // Every Firestore call from here on rejects immediately: a signed-in
      // auth user whose profile cannot be loaded.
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

      // The Firebase session is valid; only the profile read failed. Nulling
      // the user here used to make isAuthenticated false and the guard
      // bounce a signed-in user to /login with no explanation.
      expect(service.firebaseUser()).not.toBeNull();
      expect(service.currentUser()).not.toBeNull();
      expect(service.currentUser()!.id).toBe(auth.currentUser!.uid);
      expect(service.isAuthenticated()).toBeTrue();
      expect(service.profileDegraded()).toBeTrue();

      // The cause is logged and the user is told (AC: explanation + retry).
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
      // Give the failed re-read a moment to settle.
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
      // The SDK's own state is null here, and the listener has already been
      // handed the sign-out: the SDK notifies its listeners before signOut
      // resolves. What the session-identity guard rests on is the window
      // across a profile read's await: auth.currentUser moves the moment the
      // session does, while the firebaseUser signal is written only once the
      // listener runs, so only the SDK can answer "is this still the session
      // that started the read" in time.
      expect(auth.currentUser).toBeNull();
      expect(service.firebaseUser()).toBeNull();
    });
  });

  /**
   * The SDK transitions another tab makes, driven on this page's own Auth
   * instance: a suite cannot open a second tab, and the storage event that
   * carries a change between tabs is handled by the SDK itself
   * (app.config.smoke.spec.ts shows the app's Auth hearing one). Once its
   * first state has been delivered, a page reloads on any account change it
   * did not start (ADR 0163). The reload is the stubProviders() spy, so
   * nothing really reloads.
   *
   * Each case reads the spy as soon as the SDK call resolves, with no wait:
   * the SDK hands a change to its listeners before the call's own promise
   * settles, and that ordering is pinned here too.
   */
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
      // The cases run in random order, and some of them end signed out.
      if (!auth.currentUser) await signInAnonymously(auth);
      reload = TestBed.inject(PAGE_RELOAD) as jasmine.Spy;
    });

    it('reloads once when the account moves to another with no sign-out between, the signals staying on the first', async () => {
      const service = TestBed.inject(AuthService);
      await waitFor(() => service.isAuthenticated(), 'the profile load');
      const first = auth.currentUser!.uid;

      // Another tab's sign-in reaches this page with no signed-out state
      // between; the emulator takes an unsigned custom token for any uid.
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

      // No wait: the listener has already run its null branch by now.
      expect(service.firebaseUser()).toBeNull();
      expect(reload).not.toHaveBeenCalled();
    });

    it('reloads once on a sign-out it did not start', async () => {
      const service = TestBed.inject(AuthService);
      await waitFor(() => service.isAuthenticated(), 'the profile load');

      // A raw SDK sign-out stands for another tab's, or for a session the SDK
      // ended itself (a revoked token).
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

  /**
   * The retry effect's SUCCESS path, which nothing else reaches: the
   * profile-load failure block above terminates its Firestore, so every read
   * there rejects and its retry can only ever land in .catch — the one branch
   * the session-identity guard does not sit on.
   *
   * The degraded state is armed through the public signal rather than induced
   * by a real failure. Inducing one is not reliable here: this block's one
   * client has read the profile online by the time a case could disable its
   * network, so an offline read is answered from its cache. A client whose
   * network is down before its first read does fail it, with `unavailable`,
   * which is how degraded-profile-lock.smoke.spec.ts induces one (ADR 0184).
   * What matters is that everything after the arming is real — a real
   * Firestore read, a real effect, and the real guard deciding whether its
   * answer may be written.
   */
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
      // Out of the current turn: Firestore's callbacks run inside the Angular
      // zone, so a tick issued here can land inside one already in progress.
      await new Promise(resolve => setTimeout(resolve, 0));
      TestBed.tick();

      await waitFor(() => !service.profileDegraded(), 'the retry to swap in the real profile');
      // The stored document, not the in-memory fallback it replaced.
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

      // Signing back in on this page is its own change: signInWithGoogle runs
      // its SDK call inside the same marker, and the popup it stands for
      // cannot complete in Karma. A raw sign-in here would be one from
      // elsewhere, which reloads the page instead (ADR 0163).
      await (
        service as unknown as { ownAccountChange: <T>(change: () => Promise<T>) => Promise<T> }
      ).ownAccountChange(() => signInAnonymously(auth));
      await waitFor(() => service.isAuthenticated(), 'the new session to load its profile');

      expect(service.profileDegraded()).toBeFalse();
      expect(service.currentUser()!.id).toBe(auth.currentUser!.uid);
    });
  });

  /**
   * The ghost session: a profile read that resolves after the session that
   * asked for it has ended. On the unfixed build the retry's .then writes the
   * profile back and the app holds a signed-in identity with no Firebase
   * session behind it.
   *
   * Two things are arranged rather than waited for, and both are deliberate.
   *
   * The network is disabled so the read RESOLVES: offline, a cached document
   * is served from the local cache, while an uncached one rejects. The guard
   * only exists on the resolving branch — with the network up, a read issued
   * after sign-out is denied by the rules and lands in .catch, the one branch
   * that cannot install a ghost. The spec proves the cache serves the read
   * rather than assuming it.
   *
   * And the stale signal is written back by hand. The natural race cannot be
   * won reliably: firebaseSignOut nulls auth.currentUser and runs the
   * listener's synchronous null branch before its promise resolves, so by the
   * time a spec regains control the effect can no longer start. What is
   * reconstructed is only the signal value that window leaves behind; the
   * emulator, the auth SDK, the Firestore read and the effect are all real.
   * The exact interleavings live in auth.service.spec.ts, which drives them.
   *
   * What this case actually holds is the pair of retry guards together — it
   * fails with both removed, and the start gate alone is enough to satisfy
   * it, because a gate that refuses to read never reaches the write. Do not
   * read a green here as cover for the guard inside .then; that one is pinned
   * case by case in the unit spec, where the read is already in flight before
   * the session ends.
   */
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
      // Offline, this document is answered from the local cache — which is
      // what makes the retry below resolve instead of rejecting.
      expect((await getDoc(doc(firestore, 'users', uid))).exists())
        .withContext('offline, the cached document answers, so the retry resolves rather than being denied into .catch')
        .toBeTrue();

      await service.signOut();
      await waitFor(() => service.firebaseUser() === null, 'the listener to observe the sign-out');

      // The state the race leaves behind: an ended session still named by the
      // signal the effect reads, with the retry armed.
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
});
