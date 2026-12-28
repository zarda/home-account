import { TestBed, fakeAsync, tick } from '@angular/core/testing';
import { EnvironmentInjector, runInInjectionContext } from '@angular/core';
import { Router } from '@angular/router';
import { initializeApp, deleteApp, FirebaseApp } from '@angular/fire/app';
import { getAuth, connectAuthEmulator, signInAnonymously, signInWithCustomToken, Auth } from '@angular/fire/auth';
import {
  getFirestore,
  connectFirestoreEmulator,
  doc,
  getDoc,
  setDoc,
  deleteDoc,
  terminate,
  Firestore,
  Timestamp,
} from '@angular/fire/firestore';
import { AnalyticsService } from './analytics.service';
import { AnalyticsEventName } from '../config/analytics-events';
import { AnalyticsParams, AnalyticsTransport } from './analytics-transport';
import { ScreenView } from './analytics-screen-view';
import { AuthService } from './auth.service';
import { NotificationService } from './notification.service';
import { PAGE_RELOAD } from './page-reload';
import { SecurityLogService } from './security-log.service';
import { ThemeService } from './theme.service';
import { TranslationService } from './translation.service';
import { AnalyticsSettingsComponent } from '../../features/settings/analytics-settings/analytics-settings.component';
import { User, UserPreferences, usageAnalyticsEnabled } from '../../models';
import {
  createTranslationStub,
  emulatorCustomToken,
  getDocumentAsOwner,
  mapField,
  patchFieldsAsOwner,
  provideNoMotion,
  stringField,
} from './testing';
import { saveFailedKeyed } from './testing/save-failed';
import { silenceFirebaseWarnings } from './testing/silence-firebase-warnings';
silenceFirebaseWarnings();

describe('Analytics opt-in (emulator smoke test)', () => {
  const FIRESTORE_HOST = '127.0.0.1';
  const FIRESTORE_PORT = 8080;
  const AUTH_URL = 'http://127.0.0.1:9099';

  let app: FirebaseApp;
  let auth: Auth;
  let firestore: Firestore;
  let uid: string;
  let authService: AuthService;
  let transport: RecordingTransport;
  let service: TestAnalyticsService;

  class RecordingTransport implements AnalyticsTransport {
    enabledCalls: boolean[] = [];
    events: { name: string; params: AnalyticsParams }[] = [];
    screens: ScreenView[] = [];

    async setEnabled(enabled: boolean): Promise<void> {
      this.enabledCalls.push(enabled);
    }

    async logEvent(name: string, params: AnalyticsParams): Promise<void> {
      this.events.push({ name, params });
    }

    async logScreenView(screen: ScreenView): Promise<void> {
      this.screens.push(screen);
    }
  }

  class TestAnalyticsService extends AnalyticsService {
    constructor(private readonly fake: AnalyticsTransport) {
      super();
    }

    protected override createTransport(): AnalyticsTransport {
      return this.fake;
    }

    track(name: AnalyticsEventName, params: Record<string, unknown> = {}): void {
      this.send(name, params);
    }
  }

  const seedProfile = async (): Promise<void> => {
    await setDoc(doc(firestore, `users/${uid}`), {
      email: 'analytics-smoke@example.com',
      displayName: 'Analytics Smoke',
      createdAt: Timestamp.now(),
      lastLoginAt: Timestamp.now(),
      preferences: {
        baseCurrency: 'USD',
        language: 'en',
        dateFormat: 'MM/DD/YYYY',
        theme: 'system',
        defaultCategories: [],
      } satisfies UserPreferences,
    });
  };

  /** The stored preferences as a premium account, whose preference is read. */
  const asPremium = (preferences: UserPreferences): User =>
    ({ id: uid, subscription: { tier: 'premium' }, preferences }) as User;

  const storedPreferences = async (): Promise<UserPreferences> => {
    const snapshot = await getDoc(doc(firestore, `users/${uid}`));
    return (snapshot.data() as { preferences: UserPreferences }).preferences;
  };

  beforeAll(async () => {
    app = initializeApp(
      { apiKey: 'demo-key', projectId: 'demo-home-account', appId: 'demo-app' },
      'analytics-smoke'
    );
    auth = getAuth(app);
    connectAuthEmulator(auth, AUTH_URL, { disableWarnings: true });
    firestore = getFirestore(app);
    connectFirestoreEmulator(firestore, FIRESTORE_HOST, FIRESTORE_PORT);

    const credential = await signInAnonymously(auth);
    uid = credential.user.uid;
  });

  afterAll(async () => {
    await deleteDoc(doc(firestore, `users/${uid}`)).catch(() => undefined);
    await deleteApp(app);
  });

  beforeEach(async () => {
    transport = new RecordingTransport();

    TestBed.configureTestingModule({
      providers: [
        { provide: Auth, useValue: auth },
        { provide: Firestore, useValue: firestore },
        { provide: TranslationService, useValue: { syncFromDatabase: () => undefined } },
        { provide: ThemeService, useValue: { init: () => undefined } },
        { provide: SecurityLogService, useValue: { record: () => Promise.resolve() } },
        { provide: PAGE_RELOAD, useValue: () => undefined },
        {
          provide: Router,
          useValue: {
            navigated: false,
            events: { pipe: () => ({ subscribe: () => ({ unsubscribe: () => undefined }) }) },
            routerState: { snapshot: { root: { firstChild: null, pathFromRoot: [] } } },
          },
        },
      ],
    });

    await seedProfile();

    authService = TestBed.inject(AuthService);
    authService.isLoading.set(false);
    authService.currentUser.set({
      id: uid,
      preferences: await storedPreferences(),
    } as User);

    const injector = TestBed.inject(EnvironmentInjector);
    service = runInInjectionContext(injector, () => new TestAnalyticsService(transport));
  });

  it('should persist the opt-in through the whole-map preferences rewrite', async () => {
    await authService.updateUserPreferences({
      ...authService.currentUser()?.preferences,
      enableUsageAnalytics: true,
    });

    const stored = await storedPreferences();
    expect(stored.enableUsageAnalytics).toBeTrue();
    expect(usageAnalyticsEnabled(asPremium(stored))).toBeTrue();
    expect(stored.baseCurrency).toBe('USD');
    expect(stored.theme).toBe('system');
  });

  it('should read back as opted out once the toggle is turned off again', async () => {
    await authService.updateUserPreferences({
      ...authService.currentUser()?.preferences,
      enableUsageAnalytics: true,
    });
    await authService.updateUserPreferences({
      ...authService.currentUser()?.preferences,
      enableUsageAnalytics: false,
    });

    expect(usageAnalyticsEnabled(asPremium(await storedPreferences()))).toBeFalse();
  });

  it('should leave a fresh premium profile opted out', async () => {
    expect(usageAnalyticsEnabled(asPremium(await storedPreferences()))).toBeFalse();
  });

  it('should collect for the seeded free-tier profile', async () => {
    expect(service.collectionEnabled()).toBeTrue();
  });

  it('should enable and disable collection as a premium account changes its mind', fakeAsync(() => {
    const premium = (enableUsageAnalytics?: boolean): User =>
      ({
        id: uid,
        subscription: { tier: 'premium' },
        preferences: {
          ...authService.currentUser()?.preferences,
          ...(enableUsageAnalytics === undefined ? {} : { enableUsageAnalytics }),
        },
      }) as User;

    authService.currentUser.set(premium());
    TestBed.tick();
    tick();
    expect(transport.enabledCalls).toEqual([false]);

    authService.currentUser.set(premium(true));
    TestBed.tick();
    tick();

    expect(transport.enabledCalls).toEqual([false, true]);

    service.track('budget_create');
    tick();
    expect(transport.events.map(event => event.name)).toEqual(['budget_create']);

    authService.currentUser.set(premium(false));
    TestBed.tick();
    tick();

    service.track('budget_create');
    tick();

    expect(transport.enabledCalls).toEqual([false, true, false]);
    expect(transport.events.length).toBe(1);
  }));

  it('should coerce the transaction_add usage params through the real pipeline', fakeAsync(() => {
    authService.currentUser.set({
      id: uid,
      subscription: { tier: 'premium' },
      preferences: {
        ...authService.currentUser()?.preferences,
        enableUsageAnalytics: true,
      },
    } as User);
    TestBed.tick();
    tick();

    service.trackTransactionAdd({
      method: 'manual',
      type: 'expense',
      has_tags: true,
      has_location: false,
      receipt_image_count: 2,
    });
    tick();

    expect(transport.events).toEqual([
      {
        name: 'transaction_add',
        params: {
          method: 'manual',
          type: 'expense',
          has_tags: 'true',
          has_location: 'false',
          receipt_image_count: '2',
        },
      },
    ]);
  }));

  it('should send a receipt confirm\'s buckets through the real pipeline', fakeAsync(() => {
    authService.currentUser.set({
      id: uid,
      subscription: { tier: 'premium' },
      preferences: {
        ...authService.currentUser()?.preferences,
        enableUsageAnalytics: true,
      },
    } as User);
    TestBed.tick();
    tick();

    service.trackReceiptConfirm({ path: 'camera', engine: 'none', type_flagged: 'several', type_flipped: 'one' });
    tick();

    expect(transport.events).toEqual([
      {
        name: 'receipt_confirm',
        params: { path: 'camera', engine: 'none', type_flagged: 'several', type_flipped: 'one' },
      },
    ]);
  }));

  describe('the usage-analytics switch over a client that has shut down', () => {
    let ownApp: FirebaseApp | undefined;

    /**
     * Marks the account premium the way only the operator can. The tier is a
     * field the rules refuse to every client, so it goes in through the
     * emulator's owner path.
     */
    const markedPremiumByTheOperator = () =>
      patchFieldsAsOwner(`users/${uid}`, { subscription: mapField({ tier: stringField('premium') }) });

    /**
     * Takes the tier off again. The suite's own setup overwrites the whole
     * profile as the client, and the rules refuse that while a tier stands.
     */
    const tierRemovedByTheOperator = () => patchFieldsAsOwner(`users/${uid}`, { subscription: null });

    afterEach(async () => {
      TestBed.resetTestingModule();
      const closing = ownApp;
      ownApp = undefined;
      if (closing) await deleteApp(closing).catch(() => undefined);
      await tierRemovedByTheOperator();
      await new Promise(resolve => setTimeout(resolve));
    });

    it('goes back to the stored choice when its save fails, and says so once', async () => {
      const profile = doc(firestore, `users/${uid}`);
      await setDoc(profile, { preferences: { enableUsageAnalytics: true } }, { merge: true });
      await markedPremiumByTheOperator();

      const client = initializeApp(
        { apiKey: 'demo-key', projectId: 'demo-home-account', appId: 'demo-app' },
        `analytics-smoke-switch-${Date.now()}`
      );
      ownApp = client;
      const ownAuth = getAuth(client);
      connectAuthEmulator(ownAuth, AUTH_URL, { disableWarnings: true });
      const ownFirestore = getFirestore(client);
      connectFirestoreEmulator(ownFirestore, FIRESTORE_HOST, FIRESTORE_PORT);
      await signInWithCustomToken(ownAuth, emulatorCustomToken(uid));

      const notifications = jasmine.createSpyObj<NotificationService>('NotificationService', ['error']);
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        imports: [AnalyticsSettingsComponent],
        providers: [
          provideNoMotion(),
          { provide: Auth, useValue: ownAuth },
          { provide: Firestore, useValue: ownFirestore },
          {
            provide: TranslationService,
            useValue: { ...createTranslationStub(), syncFromDatabase: () => undefined },
          },
          { provide: NotificationService, useValue: notifications },
          { provide: ThemeService, useValue: { init: () => undefined } },
          { provide: SecurityLogService, useValue: { record: () => Promise.resolve() } },
          { provide: PAGE_RELOAD, useValue: () => undefined },
          { provide: Router, useValue: {} },
        ],
      });
      const account = TestBed.inject(AuthService);
      const settled = async (label: string, holds: () => boolean): Promise<void> => {
        const deadline = Date.now() + 10000;
        while (!holds()) {
          if (Date.now() > deadline) throw new Error(`Timed out waiting for: ${label}`);
          await new Promise(resolve => setTimeout(resolve, 25));
        }
      };
      await settled("the account's profile, loaded from the emulator", () => !account.isLoading());
      expect(account.profileDegraded()).withContext('a profile made up because its read failed').toBeFalse();

      const fixture = TestBed.createComponent(AnalyticsSettingsComponent);
      fixture.detectChanges();
      const control = (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('button[role="switch"]')!;
      expect(control.disabled).withContext("the switch, which a premium account's tier enables").toBeFalse();
      expect(control.getAttribute('aria-checked')).withContext('the switch, at the stored choice').toBe('true');

      await terminate(ownFirestore);
      control.click();
      fixture.detectChanges();
      expect(control.getAttribute('aria-checked')).withContext('the switch, moved by the press').toBe('false');

      await settled('the notice of the failed save', () => notifications.error.calls.any());
      await fixture.whenStable();
      fixture.detectChanges();

      expect(control.getAttribute('aria-checked')).withContext('the switch, back at the stored choice').toBe('true');
      expect(notifications.error.calls.allArgs()).withContext('the error notices').toEqual([[saveFailedKeyed('analytics.enable')]]);
      const stored = await getDocumentAsOwner(`users/${uid}`);
      expect(stored?.['preferences'])
        .withContext("the choice on the server, which the failed save left as it was")
        .toEqual(jasmine.objectContaining({
          mapValue: { fields: jasmine.objectContaining({ enableUsageAnalytics: { booleanValue: true } }) },
        }));
    }, 30000);
  });
});
