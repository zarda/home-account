import { TestBed } from '@angular/core/testing';
import {
  EnvironmentInjector,
  WritableSignal,
  createEnvironmentInjector,
  signal
} from '@angular/core';
import { Auth, User as FirebaseUser } from '@angular/fire/auth';
import { FieldValue, Firestore, Timestamp, deleteField } from '@angular/fire/firestore';
import { AuthService, buildNewUserProfile } from './auth.service';
import { User, UserPreferences, DEFAULT_USER_PREFERENCES } from '../../models';
import { TranslationService, SupportedLocale } from './translation.service';
import { ThemeService } from './theme.service';
import { AccessibilityService } from './accessibility.service';
import { NotificationService } from './notification.service';
import { PwaService } from './pwa.service';
import { PAGE_RELOAD } from './page-reload';
import { ClientGoneService } from './client-gone.service';
import { ClientShutDownError } from '../utils/firebase-error.utils';
import { silenceFirebaseWarnings } from './testing/silence-firebase-warnings';

silenceFirebaseWarnings();

describe('buildNewUserProfile', () => {
  const firebaseUser = (overrides: Partial<FirebaseUser>): FirebaseUser =>
    ({
      uid: 'user-1',
      email: 'someone@example.com',
      displayName: 'Someone',
      photoURL: 'https://example.com/avatar.png',
      ...overrides
    }) as FirebaseUser;

  it('copies the full profile when every field is present', () => {
    const profile = buildNewUserProfile(firebaseUser({}), 'en');

    expect(profile.email).toBe('someone@example.com');
    expect(profile.displayName).toBe('Someone');
    expect(profile.photoURL).toBe('https://example.com/avatar.png');
    expect(profile.preferences).toBeDefined();
  });

  it('omits photoURL entirely for a photo-less account', () => {
    const profile = buildNewUserProfile(firebaseUser({ photoURL: null }), 'en');

    expect('photoURL' in profile).toBeFalse();
  });

  it('defaults null email and display name to empty strings', () => {
    const profile = buildNewUserProfile(firebaseUser({ email: null, displayName: null }), 'en');

    expect(profile.email).toBe('');
    expect(profile.displayName).toBe('');
    expect('displayName' in profile).toBeTrue();
  });

  it('keeps an empty provider name empty', () => {
    const profile = buildNewUserProfile(firebaseUser({ displayName: '' }), 'en');

    expect(profile.displayName).toBe('');
  });

  it('seeds the language it is handed, leaving the other defaults alone', () => {
    const profile = buildNewUserProfile(firebaseUser({}), 'ja');

    expect(profile.preferences.language).toBe('ja');
    expect(profile.preferences).toEqual({ ...DEFAULT_USER_PREFERENCES, language: 'ja' });
  });

  it('leaves DEFAULT_USER_PREFERENCES itself untouched', () => {
    buildNewUserProfile(firebaseUser({}), 'tc');

    expect(DEFAULT_USER_PREFERENCES.language).toBe('en');
  });

  it('builds a profile with no subscription, which the rules refuse on a create', () => {
    const withPhoto = buildNewUserProfile(firebaseUser({}), 'en');
    const withoutPhoto = buildNewUserProfile(firebaseUser({ photoURL: null }), 'en');

    expect('subscription' in withPhoto).toBeFalse();
    expect(Object.keys(withPhoto).sort()).toEqual([
      'createdAt',
      'displayName',
      'email',
      'lastLoginAt',
      'photoURL',
      'preferences'
    ]);
    expect(Object.keys(withoutPhoto).sort()).toEqual([
      'createdAt',
      'displayName',
      'email',
      'lastLoginAt',
      'preferences'
    ]);
  });
});

describe('AuthService', () => {
  let service: AuthService;
  let mockAuth: jasmine.SpyObj<Auth>;
  let mockFirestore: jasmine.SpyObj<Firestore>;
  let translation: {
    syncFromDatabase: jasmine.Spy;
    t: jasmine.Spy;
    currentLocale: WritableSignal<SupportedLocale>;
    requestedLocale: WritableSignal<SupportedLocale>;
    detectedBrowserLocale: SupportedLocale | null;
  };
  let reload: jasmine.Spy;

  beforeEach(() => {
    mockAuth = jasmine.createSpyObj('Auth', ['onAuthStateChanged', 'signOut'], {
      currentUser: null
    });
    mockAuth.onAuthStateChanged.and.returnValue(() => undefined);
    mockFirestore = jasmine.createSpyObj('Firestore', ['doc']);
    translation = {
      syncFromDatabase: jasmine.createSpy('syncFromDatabase'),
      t: jasmine.createSpy('t').and.callFake((k: string) => k),
      currentLocale: signal<SupportedLocale>('en'),
      requestedLocale: signal<SupportedLocale>('en'),
      detectedBrowserLocale: 'en' as SupportedLocale | null
    };
    reload = jasmine.createSpy('reload');

    TestBed.configureTestingModule({
      providers: [
        AuthService,
        { provide: Auth, useValue: mockAuth },
        { provide: Firestore, useValue: mockFirestore },
        { provide: TranslationService, useValue: translation },
        {
          provide: ThemeService,
          useValue: { init: jasmine.createSpy('init') }
        },
        {
          provide: AccessibilityService,
          useValue: { init: jasmine.createSpy('init') }
        },
        {
          provide: NotificationService,
          useValue: jasmine.createSpyObj('NotificationService', ['success', 'error', 'info'])
        },
        { provide: PwaService, useValue: { isOnline: signal(false) } },
        { provide: PAGE_RELOAD, useValue: reload }
      ]
    });

    service = TestBed.inject(AuthService);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });

  describe('initial state', () => {
    it('should start with null currentUser', () => {
      expect(service.currentUser()).toBeNull();
    });

    it('should start with isLoading true', () => {
      expect(service.isLoading()).toBeTrue();
    });

    it('should start with isAuthenticated false', () => {
      expect(service.isAuthenticated()).toBeFalse();
    });

    it('should start with null userId', () => {
      expect(service.userId()).toBeNull();
    });
  });

  describe('computed signals', () => {
    it('should update isAuthenticated when currentUser changes', () => {
      expect(service.isAuthenticated()).toBeFalse();

      service.currentUser.set({
        id: 'test-user-123',
        email: 'test@example.com',
        displayName: 'Test User',
        createdAt: Timestamp.now(),
        lastLoginAt: Timestamp.now(),
        preferences: {
          baseCurrency: 'USD',
          language: 'en',
          dateFormat: 'MM/DD/YYYY',
          theme: 'system',
          defaultCategories: []
        }
      });

      expect(service.isAuthenticated()).toBeTrue();
    });

    it('should update userId when currentUser changes', () => {
      expect(service.userId()).toBeNull();

      service.currentUser.set({
        id: 'test-user-123',
        email: 'test@example.com',
        displayName: 'Test User',
        createdAt: Timestamp.now(),
        lastLoginAt: Timestamp.now(),
        preferences: {
          baseCurrency: 'USD',
          language: 'en',
          dateFormat: 'MM/DD/YYYY',
          theme: 'system',
          defaultCategories: []
        }
      });

      expect(service.userId()).toBe('test-user-123');
    });
  });

  describe('signOut', () => {
    it('should set currentUser to null after signOut', async () => {
      service.currentUser.set({
        id: 'test-user-123',
        email: 'test@example.com',
        displayName: 'Test User',
        createdAt: Timestamp.now(),
        lastLoginAt: Timestamp.now(),
        preferences: {
          baseCurrency: 'USD',
          language: 'en',
          dateFormat: 'MM/DD/YYYY',
          theme: 'system',
          defaultCategories: []
        }
      });

      expect(service.isAuthenticated()).toBeTrue();

      service.currentUser.set(null);

      expect(service.isAuthenticated()).toBeFalse();
      expect(service.currentUser()).toBeNull();
    });
  });

  describe('isLoading state', () => {
    it('should be able to toggle loading state', () => {
      service.isLoading.set(true);
      expect(service.isLoading()).toBeTrue();

      service.isLoading.set(false);
      expect(service.isLoading()).toBeFalse();
    });
  });

  describe('the preferences sync, when a language is chosen in the page before the profile holds it', () => {
    const profile = (language: SupportedLocale): User => ({
      id: 'user-1',
      email: 'someone@example.com',
      displayName: 'Someone',
      createdAt: Timestamp.now(),
      lastLoginAt: Timestamp.now(),
      preferences: { ...DEFAULT_USER_PREFERENCES, language, theme: 'dark' },
    });

    /**
     * Compares with the language last asked for before it decides, as
     * TranslationService.syncFromDatabase does, and puts the language on screen.
     */
    function syncReadsTheLocale(): void {
      translation.syncFromDatabase.and.callFake((locale: SupportedLocale) => {
        if (locale === translation.requestedLocale()) return;
        translation.requestedLocale.set(locale);
        translation.currentLocale.set(locale);
      });
    }

    /** A language chosen in the page: asked for, and on screen once its catalog lands. */
    function chooseInThePage(locale: SupportedLocale): void {
      translation.requestedLocale.set(locale);
      translation.currentLocale.set(locale);
    }

    it('leaves the chosen language on screen until the profile is written', () => {
      syncReadsTheLocale();
      service.currentUser.set(profile('en'));
      TestBed.tick();
      expect(translation.syncFromDatabase).toHaveBeenCalledOnceWith('en');

      chooseInThePage('ja');
      TestBed.tick();

      expect(translation.currentLocale()).withContext('the language on screen').toBe('ja');
      expect(translation.syncFromDatabase).withContext('the sync').toHaveBeenCalledTimes(1);
    });

    it('runs the theme and accessibility sync again only when the profile changes', () => {
      syncReadsTheLocale();
      const theme = TestBed.inject(ThemeService) as unknown as { init: jasmine.Spy };
      const accessibility = TestBed.inject(AccessibilityService) as unknown as { init: jasmine.Spy };
      service.currentUser.set(profile('en'));
      TestBed.tick();

      chooseInThePage('ja');
      TestBed.tick();
      expect(theme.init).withContext('theme, after the language changed on screen').toHaveBeenCalledTimes(1);
      expect(accessibility.init).withContext('accessibility, after the language changed on screen').toHaveBeenCalledTimes(1);

      service.currentUser.set(profile('ja'));
      TestBed.tick();
      expect(translation.syncFromDatabase).withContext('the sync, after the profile was written').toHaveBeenCalledTimes(2);
      expect(translation.currentLocale()).toBe('ja');
      expect(theme.init).withContext('theme, after the profile was written').toHaveBeenCalledTimes(2);
      expect(accessibility.init).withContext('accessibility, after the profile was written').toHaveBeenCalledTimes(2);
    });
  });

  describe('updateUserPreferences', () => {
    it('should throw when no authenticated user', async () => {
      await expectAsync(
        service.updateUserPreferences({ theme: 'dark' })
      ).toBeRejectedWithError('No authenticated user');
    });
  });

  describe('clearUserPreferences', () => {
    it('rejects when no user is signed in', async () => {
      await expectAsync(
        service.clearUserPreferences(['dashboardLayout'])
      ).toBeRejectedWithError('No authenticated user');
    });

    it('resolves without touching Firestore for an empty key list', async () => {
      service.currentUser.set({
        id: 'test-user-123',
        email: 'test@example.com',
        displayName: 'Test User',
        createdAt: Timestamp.now(),
        lastLoginAt: Timestamp.now(),
        preferences: {
          baseCurrency: 'USD',
          language: 'en',
          dateFormat: 'MM/DD/YYYY',
          theme: 'system',
          defaultCategories: []
        }
      });
      const before = service.currentUser();

      await expectAsync(service.clearUserPreferences([])).toBeResolved();

      expect(service.currentUser()).toEqual(before);
    });
  });

  describe('updatePreferenceFields', () => {
    const UID = 'test-user-123';
    const ORDER = ['budgets', 'chart', 'recent', 'upcoming', 'insights'];
    let write: jasmine.Spy;
    let land: () => void;

    const signIn = (preferences: Record<string, unknown> = {}, id = UID) =>
      service.currentUser.set({
        id,
        email: 'test@example.com',
        displayName: 'Test User',
        createdAt: Timestamp.now(),
        lastLoginAt: Timestamp.now(),
        preferences: { ...DEFAULT_USER_PREFERENCES, ...preferences } as UserPreferences
      });

    const layout = () =>
      service.currentUser()!.preferences.dashboardLayout as unknown as Record<string, unknown>;

    beforeEach(() => {
      write = spyOn(
        service as unknown as {
          writeUserFields: (uid: string, fields: Record<string, unknown>) => Promise<void>;
        },
        'writeUserFields'
      ).and.callFake(() => new Promise<void>(resolve => (land = resolve)));
    });

    it('rejects when no user is signed in', async () => {
      await expectAsync(
        service.updatePreferenceFields('dashboardLayout', { hidden: { set: ['insights'] } })
      ).toBeRejectedWithError('No authenticated user');

      expect(write).not.toHaveBeenCalled();
    });

    it('makes no write for an empty field set', async () => {
      signIn();
      const before = service.currentUser();

      await expectAsync(service.updatePreferenceFields('dashboardLayout', {})).toBeResolved();

      expect(write).not.toHaveBeenCalled();
      expect(service.currentUser()).toBe(before);
    });

    it('writes each field on its own nested path, and a delete as a field delete', async () => {
      signIn();

      const pending = service.updatePreferenceFields('dashboardLayout', {
        hidden: { set: ['insights'] },
        order: { delete: true }
      });

      expect(write).toHaveBeenCalledOnceWith(UID, {
        'preferences.dashboardLayout.hidden': ['insights'],
        'preferences.dashboardLayout.order': jasmine.anything()
      });
      const sent = write.calls.mostRecent().args[1] as Record<string, FieldValue>;
      const fieldDelete = TestBed.runInInjectionContext(() => deleteField());
      expect(sent['preferences.dashboardLayout.order'].isEqual(fieldDelete)).toBeTrue();
      land();
      await pending;
    });

    it('re-reads the signal after the write, so a theme changed meanwhile survives', async () => {
      signIn({ theme: 'system', dashboardLayout: { order: ORDER, hidden: ['chart'] } });

      const pending = service.updatePreferenceFields('dashboardLayout', {
        hidden: { set: ['insights'] }
      });
      service.currentUser.update(user => user && {
        ...user,
        preferences: { ...user.preferences, theme: 'dark' }
      });
      land();
      await pending;

      expect(service.currentUser()!.preferences.theme).toBe('dark');
      expect(layout()).toEqual({ order: ORDER, hidden: ['insights'] });
    });

    it('merges into the map as it stands after the write, keeping a sibling field changed meanwhile', async () => {
      signIn({ dashboardLayout: { hidden: ['chart'] } });

      const pending = service.updatePreferenceFields('dashboardLayout', {
        hidden: { set: ['insights'] }
      });
      service.currentUser.update(user => user && {
        ...user,
        preferences: { ...user.preferences, dashboardLayout: { order: ORDER, hidden: ['chart'] } }
      });
      land();
      await pending;

      expect(layout()).toEqual({ order: ORDER, hidden: ['insights'] });
    });

    it('drops only the deleted field from the signal', async () => {
      signIn({ dashboardLayout: { order: ORDER, hidden: ['chart'] } });

      const pending = service.updatePreferenceFields('dashboardLayout', { hidden: { delete: true } });
      land();
      await pending;

      expect(layout()).toEqual({ order: ORDER });
    });

    it('replaces a local value that is not a map', async () => {
      signIn({ dashboardLayout: 'not-a-map' });

      const pending = service.updatePreferenceFields('dashboardLayout', {
        hidden: { set: ['insights'] }
      });
      land();
      await pending;

      expect(layout()).toEqual({ hidden: ['insights'] });
    });

    it('leaves the signal alone when the session ended during the write', async () => {
      signIn();

      const pending = service.updatePreferenceFields('dashboardLayout', {
        hidden: { set: ['insights'] }
      });
      service.currentUser.set(null);
      land();
      await pending;

      expect(service.currentUser()).toBeNull();
    });

    it('leaves the signal alone when another account signed in during the write', async () => {
      signIn();

      const pending = service.updatePreferenceFields('dashboardLayout', {
        hidden: { set: ['insights'] }
      });
      signIn({}, 'user-2');
      const next = service.currentUser();
      land();
      await pending;

      expect(service.currentUser()).toBe(next);
    });
  });

  describe('a write that lands after the signal moved', () => {
    const UID = 'test-user-123';
    let seam: jasmine.Spy;
    let writes: (() => void)[];

    const signIn = (preferences: Record<string, unknown>, id = UID) =>
      service.currentUser.set({
        id,
        email: 'test@example.com',
        displayName: 'Test User',
        createdAt: Timestamp.now(),
        lastLoginAt: Timestamp.now(),
        preferences: { ...DEFAULT_USER_PREFERENCES, ...preferences } as UserPreferences
      });

    const prefs = () => service.currentUser()!.preferences as unknown as Record<string, unknown>;

    const hideChart = () =>
      service.updatePreferenceFields('dashboardLayout', { hidden: { set: ['chart'] } });

    interface Writer {
      name: string;
      seed: Record<string, unknown>;
      write: () => Promise<void>;
      sends: Record<string, unknown>;
      /** Another write sent after this one, which lands first. */
      meanwhile: () => Promise<void>;
      applied: () => void;
      kept: () => void;
    }

    const writers: Writer[] = [
      {
        name: 'updateUserPreferences',
        seed: { theme: 'light' },
        write: () => service.updateUserPreferences({ theme: 'dark' }),
        sends: { 'preferences.theme': 'dark' },
        meanwhile: hideChart,
        applied: () => expect(prefs()['theme']).toBe('dark'),
        kept: () => expect(prefs()['dashboardLayout']).toEqual({ hidden: ['chart'] })
      },
      {
        name: 'clearUserPreferences',
        seed: { theme: 'light', dashboardLayout: { hidden: ['insights'] } },
        write: () => service.clearUserPreferences(['dashboardLayout']),
        sends: { 'preferences.dashboardLayout': jasmine.anything() },
        meanwhile: () => service.updateUserPreferences({ theme: 'dark' }),
        applied: () => expect('dashboardLayout' in prefs()).toBeFalse(),
        kept: () => expect(prefs()['theme']).toBe('dark')
      },
      {
        name: 'updateUserProfile',
        seed: {},
        write: () => service.updateUserProfile({ displayName: 'Renamed' }),
        sends: { displayName: 'Renamed' },
        meanwhile: hideChart,
        applied: () => expect(service.currentUser()!.displayName).toBe('Renamed'),
        kept: () => expect(prefs()['dashboardLayout']).toEqual({ hidden: ['chart'] })
      },
      {
        name: 'clearStoredProviderApiKeys',
        seed: { geminiApiKey: 'g', openaiApiKey: 'o', claudeApiKey: 'c' },
        write: () => service.clearStoredProviderApiKeys(),
        sends: {
          'preferences.geminiApiKey': jasmine.anything(),
          'preferences.openaiApiKey': jasmine.anything(),
          'preferences.claudeApiKey': jasmine.anything()
        },
        meanwhile: hideChart,
        applied: () =>
          expect(Object.keys(prefs()).filter(key => key.endsWith('ApiKey'))).toEqual([]),
        kept: () => expect(prefs()['dashboardLayout']).toEqual({ hidden: ['chart'] })
      }
    ];

    beforeEach(() => {
      writes = [];
      seam = spyOn(
        service as unknown as {
          writeUserFields: (uid: string, fields: Record<string, unknown>) => Promise<void>;
        },
        'writeUserFields'
      ).and.callFake(() => new Promise<void>(resolve => writes.push(resolve)));
    });

    for (const writer of writers) {
      describe(writer.name, () => {
        it('keeps what another write changed meanwhile, and applies its own change', async () => {
          signIn(writer.seed);

          const pending = writer.write();
          const other = writer.meanwhile();
          writes[1]();
          await other;
          writes[0]();
          await pending;

          expect(seam.calls.first().args).toEqual([UID, writer.sends]);
          writer.applied();
          writer.kept();
        });

        it('leaves the signal alone when the session ended during the write', async () => {
          signIn(writer.seed);

          const pending = writer.write();
          service.currentUser.set(null);
          writes[0]();
          await pending;

          expect(service.currentUser()).toBeNull();
        });

        it('leaves the signal alone when another account signed in during the write', async () => {
          signIn(writer.seed);

          const pending = writer.write();
          signIn(writer.seed, 'user-2');
          const next = service.currentUser();
          writes[0]();
          await pending;

          expect(service.currentUser()).toBe(next);
        });
      });
    }
  });

  describe('signed-out guards', () => {
    it('updateUserProfile rejects when no user is signed in', async () => {
      await expectAsync(
        service.updateUserProfile({ displayName: 'X' })
      ).toBeRejectedWithError('No authenticated user');
    });

    it('clearStoredProviderApiKeys rejects when no user is signed in', async () => {
      await expectAsync(
        service.clearStoredProviderApiKeys()
      ).toBeRejectedWithError('No authenticated user');
    });
  });

  describe('adopting the Google account language on a first sign-in', () => {
    let updatePreferences: jasmine.Spy;

    const created = (language: string): User =>
      ({
        id: 'user-1',
        preferences: { ...DEFAULT_USER_PREFERENCES, language }
      }) as User;

    const heal = (
      user: User,
      additional: { isNewUser: boolean; profile?: Record<string, unknown> | null } | null
    ): Promise<User> =>
      (
        service as unknown as {
          healLanguageFromGoogleProfile: (
            user: User,
            additional: { isNewUser: boolean; profile?: Record<string, unknown> | null } | null
          ) => Promise<User>;
        }
      ).healLanguageFromGoogleProfile(user, additional);

    const googleSays = (locale: unknown, isNewUser = true) => ({
      isNewUser,
      profile: { locale } as Record<string, unknown>
    });

    beforeEach(() => {
      updatePreferences = spyOn(service, 'updateUserPreferences').and.resolveTo();
      translation.detectedBrowserLocale = null;
    });

    it('patches the profile to the Google language when nothing was detected', async () => {
      const healed = await heal(created('en'), googleSays('ja-JP'));

      expect(updatePreferences).toHaveBeenCalledWith({ language: 'ja' });
      expect(healed.preferences.language).toBe('ja');
    });

    it('leaves a browser-detected language alone', async () => {
      translation.detectedBrowserLocale = 'en';

      const healed = await heal(created('en'), googleSays('ja-JP'));

      expect(updatePreferences).not.toHaveBeenCalled();
      expect(healed.preferences.language).toBe('en');
    });

    it('leaves the default alone when the Google language has no catalog', async () => {
      await heal(created('en'), googleSays('fr-FR'));

      expect(updatePreferences).not.toHaveBeenCalled();
    });

    it('ignores a returning user', async () => {
      await heal(created('en'), googleSays('ja-JP', false));

      expect(updatePreferences).not.toHaveBeenCalled();
    });

    it('writes nothing when the Google language is already the profile language', async () => {
      await heal(created('ja'), googleSays('ja'));

      expect(updatePreferences).not.toHaveBeenCalled();
    });

    it('ignores a sign-in that carries no provider information at all', async () => {
      await heal(created('en'), null);

      expect(updatePreferences).not.toHaveBeenCalled();
    });

    it('ignores a provider profile with no locale key', async () => {
      await heal(created('en'), { isNewUser: true, profile: {} });

      expect(updatePreferences).not.toHaveBeenCalled();
    });

    it('does not wait for the write, so a stalled one cannot hang the sign-in', async () => {
      updatePreferences.and.returnValue(new Promise<void>(() => undefined));

      const healed = await heal(created('en'), googleSays('ja-JP'));

      expect(updatePreferences).toHaveBeenCalledWith({ language: 'ja' });
      expect(healed.preferences.language).toBe('ja');
    });

    it('keeps the sign-in whole when the patch cannot be written', async () => {
      spyOn(console, 'error');
      updatePreferences.and.rejectWith(new Error('offline'));

      const healed = await heal(created('en'), googleSays('ja-JP'));
      await new Promise(resolve => setTimeout(resolve, 0));

      expect(healed.preferences.language).toBe('ja');
      expect(console.error)
        .withContext("the heal's own log line, the proof its rejection was caught: an uncaught one would reach console.error bare, and window never hears it")
        .toHaveBeenCalledWith(
          '[Auth] Could not adopt the Google account language:',
          jasmine.any(Error)
        );
    });
  });

  describe('on a client known gone', () => {
    const PROFILE = {
      id: 'user-1',
      displayName: 'Before',
      preferences: { ...DEFAULT_USER_PREFERENCES, theme: 'light' }
    } as User;

    beforeEach(() => {
      service.currentUser.set(PROFILE);
      TestBed.inject(ClientGoneService).mark();
    });

    const WRITES: [string, () => Promise<unknown>][] = [
      ['updateUserProfile', () => service.updateUserProfile({ displayName: 'After' })],
      ['updateUserPreferences', () => service.updateUserPreferences({ theme: 'dark' })],
      ['clearUserPreferences', () => service.clearUserPreferences(['theme'])],
      ['updatePreferenceFields', () => service.updatePreferenceFields('dashboardLayout', { summary: { delete: true } } as never)],
      ['clearStoredProviderApiKeys', () => service.clearStoredProviderApiKeys()]
    ];

    for (const [name, write] of WRITES) {
      it(`refuses ${name} and leaves the profile the page runs on as it was`, async () => {
        await expectAsync(write()).toBeRejectedWithError(ClientShutDownError);

        expect(service.currentUser()).toBe(PROFILE);
      });
    }

    it('refuses the profile read of a session', async () => {
      const read = (service as unknown as { getOrCreateUser: (user: FirebaseUser) => Promise<User> })
        .getOrCreateUser({ uid: 'user-1' } as FirebaseUser);

      await expectAsync(read).toBeRejectedWithError(ClientShutDownError);
    });
  });

  describe('session identity across a profile read', () => {
    const UID = 'user-1';
    const OTHER_UID = 'user-2';

    let liveSession: jasmine.Spy;
    let notifications: jasmine.SpyObj<NotificationService>;
    let pwa: { isOnline: ReturnType<typeof signal<boolean>> };
    let resolveRead: (user: unknown) => void;
    let rejectRead: (error: unknown) => void;
    let readStarted: jasmine.Spy;

    /** The uid the SDK reports as signed in right now; null once signed out. */
    const signedInAs = (uid: string | null) =>
      liveSession.and.returnValue(uid ? ({ uid } as FirebaseUser) : null);

    /** The auth-state callback the listener registered, whatever slot it took. */
    const listenerCallback = () =>
      mockAuth.onAuthStateChanged.calls.mostRecent().args
        .find(arg => typeof arg === 'function') as (user: FirebaseUser | null) => Promise<void>;

    /**
     * Let every .then/.catch/.finally in the chain run. A case that leaves a
     * rejecting read behind settles once more before it ends, or the
     * rejection's handler logs after the console spy is restored, in whichever
     * case runs next.
     */
    const settle = () => new Promise(resolve => setTimeout(resolve, 0));

    const storedProfile = (uid: string) => ({ id: uid, displayName: 'Stored Name' });

    beforeEach(() => {
      spyOn(console, 'error');
      liveSession = Object.getOwnPropertyDescriptor(mockAuth, 'currentUser')!.get as jasmine.Spy;
      notifications = TestBed.inject(NotificationService) as jasmine.SpyObj<NotificationService>;
      pwa = TestBed.inject(PwaService) as unknown as {
        isOnline: ReturnType<typeof signal<boolean>>;
      };

      readStarted = spyOn(
        service as unknown as { getOrCreateUser: (u: FirebaseUser) => Promise<unknown> },
        'getOrCreateUser'
      ).and.returnValue(new Promise((resolve, reject) => {
        resolveRead = resolve;
        rejectRead = reject;
      }));
    });

    /** Put the session on the fallback profile with a retry armed and running. */
    const startRetryFor = (uid: string) => {
      signedInAs(uid);
      service.firebaseUser.set({ uid } as FirebaseUser);
      service.currentUser.set({ id: uid } as never);
      service.profileDegraded.set(true);
      pwa.isOnline.set(true);
      TestBed.tick();
      expect(readStarted).toHaveBeenCalled();
    };

    it('does not install a profile read for a session that has ended', async () => {
      startRetryFor(UID);

      signedInAs(null);
      service.currentUser.set(null);
      resolveRead(storedProfile(UID));
      await settle();

      expect(service.currentUser()).toBeNull();
      expect(service.isAuthenticated()).toBeFalse();
    });

    it('leaves the degraded flag alone when it abandons a stale read', async () => {
      startRetryFor(UID);

      signedInAs(null);
      service.currentUser.set(null);
      resolveRead(storedProfile(UID));
      await settle();

      expect(service.profileDegraded()).toBeTrue();
    });

    it('does not install a profile read for the account that has just been replaced', async () => {
      startRetryFor(UID);

      signedInAs(OTHER_UID);
      resolveRead(storedProfile(UID));
      await settle();

      expect(service.currentUser()?.displayName).toBeUndefined();
      expect(service.profileDegraded()).toBeTrue();
    });

    it('still swaps in the real profile when the session has not changed', async () => {
      startRetryFor(UID);

      resolveRead(storedProfile(UID));
      await settle();

      expect(service.currentUser()?.displayName).toBe('Stored Name');
      expect(service.profileDegraded()).toBeFalse();
    });

    it('treats a refreshed token for the same account as the same session', async () => {
      startRetryFor(UID);

      signedInAs(UID);
      resolveRead(storedProfile(UID));
      await settle();

      expect(service.currentUser()?.displayName).toBe('Stored Name');
      expect(service.profileDegraded()).toBeFalse();
    });

    it('signs back in to the same account without a reload after a sign-out mid-retry', async () => {
      startRetryFor(UID);

      signedInAs(null);
      service.currentUser.set(null);
      resolveRead(storedProfile(UID));
      await settle();
      expect(service.isAuthenticated()).toBeFalse();

      signedInAs(UID);
      readStarted.and.resolveTo(storedProfile(UID));
      await listenerCallback()({ uid: UID } as FirebaseUser);

      expect(service.currentUser()?.displayName).toBe('Stored Name');
      expect(service.profileDegraded()).toBeFalse();
      expect(service.isLoading()).toBeFalse();
    });

    it('does not write a listener read that resolved after the session ended', async () => {
      const pending = listenerCallback()({ uid: UID } as FirebaseUser);
      expect(readStarted).toHaveBeenCalled();

      signedInAs(null);
      resolveRead(storedProfile(UID));
      await pending;

      expect(service.currentUser()).toBeNull();
      expect(service.isAuthenticated()).toBeFalse();
      expect(service.isLoading()).toBeFalse();
    });

    it('raises no degraded profile for a session that has already ended', async () => {
      const pending = listenerCallback()({ uid: UID } as FirebaseUser);
      expect(readStarted).toHaveBeenCalled();

      signedInAs(null);
      rejectRead(new Error('offline'));
      await pending;

      expect(service.currentUser()).toBeNull();
      expect(service.profileDegraded()).toBeFalse();
      expect(notifications.error).not.toHaveBeenCalled();
      expect(service.isLoading()).toBeFalse();
    });

    it('says to reload beside the fallback profile when the read was refused by a shut-down client', async () => {
      signedInAs(UID);

      const pending = listenerCallback()({ uid: UID } as FirebaseUser);
      rejectRead(new ClientShutDownError());
      await pending;

      expect(service.profileDegraded()).toBeTrue();
      expect(notifications.error.calls.allArgs()).toEqual([['insights.clientGoneTitle']]);
    });

    it('seeds the degraded fallback profile from the language on screen once its catalog has landed', async () => {
      translation.currentLocale.set('ja');
      translation.requestedLocale.set('ja');
      translation.detectedBrowserLocale = null;
      signedInAs(UID);

      const pending = listenerCallback()({ uid: UID } as FirebaseUser);
      rejectRead(new Error('offline'));
      await pending;

      expect(service.profileDegraded()).toBeTrue();
      expect(service.currentUser()!.preferences.language).toBe('ja');
    });

    it('seeds the degraded fallback profile under a Japanese browser with ja before any catalog has landed', async () => {
      translation.detectedBrowserLocale = 'ja';
      translation.requestedLocale.set('ja');
      signedInAs(UID);

      const pending = listenerCallback()({ uid: UID } as FirebaseUser);
      rejectRead(new Error('offline'));
      await pending;

      expect(translation.currentLocale()).withContext('nothing has landed yet').toBe('en');
      expect(service.profileDegraded()).toBeTrue();
      expect(service.currentUser()!.preferences.language).toBe('ja');
    });

    it('re-arms for the account that replaced the one whose read it abandoned', async () => {
      startRetryFor(UID);

      signedInAs(OTHER_UID);
      service.firebaseUser.set({ uid: OTHER_UID } as FirebaseUser);
      TestBed.tick();
      expect(readStarted).toHaveBeenCalledTimes(1);

      readStarted.and.returnValue(new Promise(() => undefined));
      resolveRead(storedProfile(UID));
      await settle();
      TestBed.tick();

      expect(readStarted).toHaveBeenCalledTimes(2);
      expect(readStarted.calls.mostRecent().args[0].uid).toBe(OTHER_UID);
      expect(pwa.isOnline()).toBeTrue();
    });

    it('does not re-arm after a failed read', async () => {
      startRetryFor(UID);

      rejectRead(new Error('x'));
      await settle();
      TestBed.tick();

      expect(readStarted).toHaveBeenCalledTimes(1);

      pwa.isOnline.set(false);
      pwa.isOnline.set(true);
      TestBed.tick();

      expect(readStarted).toHaveBeenCalledTimes(2);

      await settle();
    });
  });

  describe('an account change this page did not start', () => {
    let liveSession: jasmine.Spy;
    let readStarted: jasmine.Spy;

    /** The uid the SDK reports as signed in right now; null once signed out. */
    const signedInAs = (uid: string | null) =>
      liveSession.and.returnValue(uid ? ({ uid } as FirebaseUser) : null);

    /** The auth-state callback the listener registered, whatever slot it took. */
    const listenerCallback = () =>
      mockAuth.onAuthStateChanged.calls.mostRecent().args
        .find(arg => typeof arg === 'function') as (user: FirebaseUser | null) => Promise<void>;

    /** The SDK moves to `uid` (null: signed out) and hands that to the listener. */
    const deliver = (uid: string | null) => {
      signedInAs(uid);
      return listenerCallback()(uid ? ({ uid } as FirebaseUser) : null);
    };

    /**
     * One of the page's own SDK calls, run inside the marker the service runs
     * them in. The SDK hands the change to the listener before the call
     * resolves, which is what `deliver` inside it stands for.
     */
    const own = <T>(change: () => Promise<T>): Promise<T> =>
      (
        service as unknown as { ownAccountChange: (change: () => Promise<T>) => Promise<T> }
      ).ownAccountChange(change);

    beforeEach(() => {
      liveSession = Object.getOwnPropertyDescriptor(mockAuth, 'currentUser')!.get as jasmine.Spy;
      readStarted = spyOn(
        service as unknown as { getOrCreateUser: (u: FirebaseUser) => Promise<unknown> },
        'getOrCreateUser'
      ).and.callFake((u: FirebaseUser) => Promise.resolve({ id: u.uid }));
      spyOn(console, 'warn');
    });

    it('reloads nothing for the first state it is handed, signed out', async () => {
      await deliver(null);

      expect(reload).not.toHaveBeenCalled();
      expect(service.isLoading())
        .withContext('the callback ran to its end: a first delivery never returns early')
        .toBeFalse();
    });

    it('reloads nothing for the first state it is handed, signed in', async () => {
      await deliver('alex');

      expect(reload).not.toHaveBeenCalled();
      expect(service.currentUser()?.id).toBe('alex');
    });

    it('reloads once when the account moves to another with no sign-out between', async () => {
      await deliver('alex');
      await deliver('sam');

      expect(reload).toHaveBeenCalledTimes(1);
    });

    it('installs nothing of the incoming account on a page it is about to replace', async () => {
      await deliver('alex');
      await deliver('sam');

      expect(readStarted).toHaveBeenCalledTimes(1);
      expect(readStarted.calls.mostRecent().args[0].uid).toBe('alex');
      expect(service.firebaseUser()?.uid).toBe('alex');
      expect(service.currentUser()?.id).toBe('alex');
    });

    it('reloads once when another tab signs the account out', async () => {
      await deliver('alex');
      await deliver(null);

      expect(reload).toHaveBeenCalledTimes(1);
      expect(service.currentUser()?.id).toBe('alex');
    });

    it('answers stillSignedInAs from the SDK\'s session once another tab moves it, while the signals stay on the account it left', async () => {
      await deliver('alex');
      expect(service.stillSignedInAs('alex')).withContext('signed in').toBeTrue();

      await deliver('sam');
      expect(service.userId()).withContext('the page\'s signal, left for the reload').toBe('alex');
      expect(service.firebaseUser()?.uid).withContext('the listener\'s signal, left for the reload').toBe('alex');
      expect(service.stillSignedInAs('alex')).withContext('moved to another account').toBeFalse();
      expect(service.stillSignedInAs('sam')).toBeTrue();

      await deliver(null);
      expect(service.userId()).toBe('alex');
      expect(service.stillSignedInAs('alex')).withContext('signed out').toBeFalse();
      expect(service.stillSignedInAs('sam')).toBeFalse();
    });

    it('reloads once when another tab signs in on a page that started signed out', async () => {
      await deliver(null);
      await deliver('sam');

      expect(reload).toHaveBeenCalledTimes(1);
      expect(readStarted).not.toHaveBeenCalled();
    });

    it("reloads at most once in a page's life", async () => {
      await deliver('alex');
      await deliver('sam');
      await deliver('kai');

      expect(reload).toHaveBeenCalledTimes(1);
      expect(service.firebaseUser()?.uid).toBe('alex');
    });

    it('does not reload when the same account is handed over again', async () => {
      await deliver('alex');
      await deliver('alex');

      expect(reload).not.toHaveBeenCalled();
      expect(readStarted).toHaveBeenCalledTimes(2);
    });

    it('where the platform has no reload, a foreign sign-out still runs the null branch', async () => {
      const injector = createEnvironmentInjector(
        [AuthService, { provide: PAGE_RELOAD, useValue: null }],
        TestBed.inject(EnvironmentInjector)
      );
      try {
        const device = injector.get(AuthService);
        spyOn(
          device as unknown as { getOrCreateUser: (u: FirebaseUser) => Promise<unknown> },
          'getOrCreateUser'
        ).and.callFake((u: FirebaseUser) => Promise.resolve({ id: u.uid }));

        await deliver('alex');
        expect(device.currentUser()?.id)
          .withContext("the child's listener was handed the first state")
          .toBe('alex');
        await deliver(null);

        expect(device.firebaseUser()).toBeNull();
        expect(device.currentUser()).toBeNull();
        expect(reload).not.toHaveBeenCalled();
      } finally {
        injector.destroy();
      }
    });

    it("settles isLoading when the account changes while the first state's profile read is still out", async () => {
      let resolveRead!: (user: unknown) => void;
      readStarted.and.returnValue(new Promise(resolve => (resolveRead = resolve)));

      const first = deliver('alex');
      const second = deliver('sam');
      expect(reload).toHaveBeenCalledTimes(1);

      resolveRead({ id: 'alex' });
      await Promise.all([first, second]);

      expect(service.isLoading()).toBeFalse();
      expect(service.currentUser()).toBeNull();
      expect(readStarted).toHaveBeenCalledTimes(1);
    });

    it('does not reload for its own sign-out', async () => {
      await deliver('alex');
      mockAuth.signOut.and.callFake(() => deliver(null));

      await service.signOut();

      expect(reload).not.toHaveBeenCalled();
      expect(service.firebaseUser()).toBeNull();
    });

    it('does not reload for its own account deletion', async () => {
      await deliver('alex');
      const remove = jasmine.createSpy('delete').and.callFake(() => deliver(null));
      liveSession.and.returnValue({ uid: 'alex', delete: remove } as unknown as FirebaseUser);

      await service.deleteFirebaseUser();

      expect(remove).toHaveBeenCalledTimes(1);
      expect(reload).not.toHaveBeenCalled();
      expect(service.firebaseUser()).toBeNull();
    });

    it('does not reload for the sign-out a refused deletion ends in', async () => {
      await deliver('alex');
      const remove = jasmine.createSpy('delete').and.callFake(async () => {
        await deliver(null);
        throw new Error('auth/user-token-expired');
      });
      liveSession.and.returnValue({ uid: 'alex', delete: remove } as unknown as FirebaseUser);

      await expectAsync(service.deleteFirebaseUser()).toBeRejectedWithError(
        'auth/user-token-expired'
      );

      expect(reload).not.toHaveBeenCalled();
      expect(service.firebaseUser()).toBeNull();
    });

    it('does not reload for its own sign-in', async () => {
      await deliver(null);

      await own(() => deliver('sam'));

      expect(reload).not.toHaveBeenCalled();
      expect(service.currentUser()?.id).toBe('sam');
    });

    it('leaves nothing armed after its own sign-in fails', async () => {
      await deliver(null);

      await expectAsync(own(() => Promise.reject(new Error('auth/popup-closed-by-user'))))
        .toBeRejectedWithError('auth/popup-closed-by-user');
      await deliver('sam');

      expect(reload).toHaveBeenCalledTimes(1);
    });

    it('hands the popup sign-in to the same marker', async () => {
      let failedInside: unknown;
      const marker = spyOn(
        service as unknown as {
          ownAccountChange: (change: () => Promise<unknown>) => Promise<unknown>;
        },
        'ownAccountChange'
      ).and.callFake(async change => {
        try {
          return await change();
        } catch (error) {
          failedInside = error;
          throw error;
        }
      });

      await expectAsync(service.signInWithGoogle()).toBeRejected();

      expect(marker).toHaveBeenCalledOnceWith(jasmine.any(Function));
      expect(failedInside).withContext('the popup call failed inside the marker').toBeDefined();
      expect(readStarted).not.toHaveBeenCalled();
    });

    it('leaves nothing armed after its own sign-out fails', async () => {
      spyOn(console, 'error');
      await deliver('alex');
      mockAuth.signOut.and.rejectWith(new Error('network'));

      await expectAsync(service.signOut()).toBeRejectedWithError('network');
      await deliver(null);

      expect(reload).toHaveBeenCalledTimes(1);
    });

    it('its own sign-out and sign-in to another account reload nothing', async () => {
      await deliver('alex');
      mockAuth.signOut.and.callFake(() => deliver(null));

      await service.signOut();
      await own(() => deliver('sam'));

      expect(reload).not.toHaveBeenCalled();
      expect(service.currentUser()?.id).toBe('sam');
    });
  });

  describe('auth-state listener disposal', () => {
    const childInjector = () =>
      createEnvironmentInjector([AuthService], TestBed.inject(EnvironmentInjector));

    it('releases the listener when the injector that registered it is destroyed', () => {
      const unsubscribe = jasmine.createSpy('unsubscribe');
      mockAuth.onAuthStateChanged.and.returnValue(unsubscribe);
      const registrations = mockAuth.onAuthStateChanged.calls.count();
      const injector = childInjector();

      injector.get(AuthService);

      expect(mockAuth.onAuthStateChanged.calls.count()).toBe(registrations + 1);
      expect(unsubscribe).not.toHaveBeenCalled();

      injector.destroy();

      expect(unsubscribe).toHaveBeenCalledTimes(1);
    });
  });
});
