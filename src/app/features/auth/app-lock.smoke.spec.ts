/**
 * The real BiometricAuthService, AppLockService, route guards and lock screen
 * against the emulators, with only the native bridge faked: the unit specs spy
 * both services, so only here does the real graph decide when the biometric
 * button appears, and show that the device-only opt-in never reaches the
 * account's document.
 *
 * No module is torn down after a case, since a Firestore timer firing into a
 * destroyed injector fails the run with NG0205. The last case deletes the
 * Firebase app while its injector lives, so the cases run in declaration
 * order, and the afterAll deletes it again for a run that failed first.
 */
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideAppDatepicker } from '../../core/config/datepicker.config';
import { Capacitor } from '@capacitor/core';
import { provideAppCharts } from '../../core/config/chart.config';
import { initializeApp, deleteApp, FirebaseApp } from '@angular/fire/app';
import { getAuth, connectAuthEmulator, signInAnonymously, Auth } from '@angular/fire/auth';
import {
  getFirestore,
  connectFirestoreEmulator,
  doc,
  getDoc,
  setDoc,
  Firestore,
  Timestamp
} from '@angular/fire/firestore';
import { getStorage, connectStorageEmulator, Storage } from '@angular/fire/storage';
import { routes } from '../../app.routes';
import { CurrencyService } from '../../core/services/currency.service';
import { AuthService } from '../../core/services/auth.service';
import { AppLockService } from '../../core/services/app-lock.service';
import { BiometricAuthService } from '../../core/services/biometric-auth.service';
import { NotificationTapService } from '../../core/services/notification-tap.service';
import {
  BIOMETRIC_AUTH_PLUGIN,
  Biometry,
  BiometricAuthPlugin
} from '../../core/plugins/biometric-auth.plugin';
import { WIDGET_SNAPSHOT_PLUGIN, WidgetSnapshotPlugin } from '../../core/plugins/widget-snapshot.plugin';
import { APP_LOCK_STORAGE_PREFIX } from '../../core/utils/app-lock.utils';
import { DEFAULT_USER_PREFERENCES } from '../../models';
import { ThemeService } from '../../core/services/theme.service';
import {
  AUDIT_SCHEMES,
  MockAuthService,
  createMockUser,
  expectPageHeadingsInOrder,
  provideNoMotion,
  runAxe,
  unexpectedViolations,
  withScheme,
} from '../../core/services/testing';
import { silenceFirebaseWarnings } from '../../core/services/testing/silence-firebase-warnings';
import { stripProviderKeys } from '../../core/services/testing/provider-keys';

jasmine.getEnv().configure({ random: false });
silenceFirebaseWarnings();
stripProviderKeys();

describe('App lock biometric door (emulator smoke test)', () => {
  const AUTH_URL = 'http://127.0.0.1:9099';
  const SPEC_TIMEOUT = 30000;
  const PIN = '123456';

  let app: FirebaseApp;
  let auth: Auth;
  let firestore: Firestore;
  let storage: ReturnType<typeof getStorage>;
  let uid: string;
  let mockAuth: MockAuthService;
  let authenticateSpy: jasmine.Spy;
  /**
   * Capacitor.isNativePlatform, true as each case starts so the real
   * BiometricAuthService probes the fake plugin. A case sets it false before it
   * routes, once no probe or tap listener is left to arm, since other root
   * services the app builds past /lock, AnalyticsService among them, branch on
   * it and reach a Capacitor plugin with no web implementation.
   */
  let isNativeSpy: jasmine.Spy;

  async function waitFor(
    label: string,
    predicate: () => boolean,
    flush?: () => void,
    timeoutMs = 15000
  ): Promise<void> {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      flush?.();
      if (predicate()) return;
      if (Date.now() > deadline) {
        throw new Error(`Timed out waiting for: ${label}`);
      }
      await new Promise(resolve => setTimeout(resolve, 100));
    }
  }

  function isDisabled(selector: string): boolean {
    return document.querySelector<HTMLButtonElement>(selector)?.disabled !== false;
  }

  /**
   * Locks the mock account with a PIN and the biometric shortcut opted in,
   * probes the fake plugin so `available()` is true before the screen ever
   * reads it, then navigates to /lock — the same order a real cold start
   * follows (the probe settles before the first guarded navigation).
   */
  async function openLockedScreen(): Promise<RouterTestingHarness> {
    mockAuth.setMockUser(
      createMockUser(uid, {
        preferences: { ...DEFAULT_USER_PREFERENCES, onboardingCompleted: true, enableAppLock: true }
      })
    );

    await TestBed.inject(BiometricAuthService).detectAvailability();
    isNativeSpy.and.returnValue(false);
    const appLock = TestBed.inject(AppLockService);
    await appLock.setPin(PIN);
    appLock.setBiometricOptIn(true);
    appLock.lockNow();

    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/lock');
    await waitFor(
      'lock screen with the biometric button',
      () => document.querySelector('button.biometric-button') !== null,
      () => harness.detectChanges()
    );
    return harness;
  }

  /**
   * Opens `path` on a device that is already unlocked: the mock account
   * opts in to the lock, the PIN marks the device unlocked, and the harness
   * navigates there. The caller decides how the platform reads (native only
   * while a probe or the tap listener is being armed). The account effect,
   * which clears the unlocked state, is flushed before the PIN marks the
   * device unlocked, or the first navigation would meet the lock.
   */
  async function openUnlockedOn(
    path: string
  ): Promise<{ appLock: AppLockService; router: Router; harness: RouterTestingHarness }> {
    mockAuth.setMockUser(
      createMockUser(uid, {
        preferences: { ...DEFAULT_USER_PREFERENCES, onboardingCompleted: true, enableAppLock: true }
      })
    );
    const appLock = TestBed.inject(AppLockService);
    TestBed.tick();
    await appLock.setPin(PIN);

    const router = TestBed.inject(Router);
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(path);
    expect(router.url).withContext('unlocked, the page opens').toBe(path);
    return { appLock, router, harness };
  }

  /** Types the PIN on the lock screen, presses unlock and waits for the router to leave /lock. */
  async function unlockWithPinFromLockScreen(harness: RouterTestingHarness): Promise<void> {
    const pinInput = document.querySelector<HTMLInputElement>('input[name="pin"]')!;
    pinInput.value = PIN;
    pinInput.dispatchEvent(new Event('input'));
    await waitFor(
      'the unlock button to enable once the PIN is valid',
      () => !isDisabled('button.unlock-button'),
      () => harness.detectChanges()
    );

    document.querySelector<HTMLButtonElement>('button.unlock-button')!.click();
    await waitFor(
      'the PIN path to leave /lock',
      () => TestBed.inject(Router).url !== '/lock',
      () => harness.detectChanges()
    );
  }

  /** Drains the exchange-rate chain a routed dashboard kicks off (same rationale as app.smoke.spec.ts). */
  async function settleDashboard(harness: RouterTestingHarness): Promise<void> {
    await TestBed.inject(CurrencyService).ensureRatesLoaded();
    await new Promise(resolve => setTimeout(resolve, 300));
    harness.fixture.destroy();
    await new Promise(resolve => setTimeout(resolve, 300));
  }

  beforeAll(async () => {
    app = initializeApp(
      {
        apiKey: 'fake-api-key',
        projectId: 'demo-home-account',
        storageBucket: 'demo-home-account.appspot.com'
      },
      `app-lock-smoke-${Date.now()}`
    );

    auth = getAuth(app);
    connectAuthEmulator(auth, AUTH_URL, { disableWarnings: true });
    firestore = getFirestore(app);
    connectFirestoreEmulator(firestore, '127.0.0.1', 8080);
    storage = getStorage(app);
    connectStorageEmulator(storage, '127.0.0.1', 9199);

    const credential = await signInAnonymously(auth);
    uid = credential.user.uid;

    const now = Timestamp.now();
    await setDoc(doc(firestore, 'users', uid), {
      email: 'test@example.com',
      displayName: 'Test User',
      createdAt: now,
      lastLoginAt: now,
      preferences: { ...DEFAULT_USER_PREFERENCES, enableAppLock: true }
    });
  });

  afterAll(async () => {
    await deleteApp(app).catch(() => undefined);
  });

  beforeEach(() => {
    mockAuth = new MockAuthService();
    authenticateSpy = jasmine.createSpy('authenticate');
    const fakePlugin: BiometricAuthPlugin = {
      isAvailable: (): Promise<{ available: boolean; biometry: Biometry; reason: string }> =>
        Promise.resolve({ available: true, biometry: 'faceId', reason: '' }),
      authenticate: authenticateSpy
    };

    isNativeSpy = spyOn(Capacitor, 'isNativePlatform').and.returnValue(true);

    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes),
        provideNoMotion(),
        provideHttpClient(),
        provideAppDatepicker(),
        provideAppCharts(),
        { provide: Firestore, useValue: firestore },
        { provide: Auth, useValue: auth },
        { provide: Storage, useValue: storage },
        { provide: AuthService, useValue: mockAuth },
        { provide: BIOMETRIC_AUTH_PLUGIN, useValue: fakePlugin }
      ],
      teardown: { destroyAfterEach: false }
    });
  });

  afterEach(() => {
    Object.keys(localStorage)
      .filter(key => key.startsWith(APP_LOCK_STORAGE_PREFIX))
      .forEach(key => localStorage.removeItem(key));
  });

  it(
    'renders the biometric button and the PIN field, and auto-prompts exactly once',
    async () => {
      authenticateSpy.and.returnValue(new Promise<never>(() => undefined));

      const harness = await openLockedScreen();

      expect(document.querySelector('button.biometric-button')?.textContent)
        .withContext('raw key, since the i18n catalog is not served here')
        .toContain('appLock.unlockWithBiometry');
      expect(document.querySelector('input[name="pin"]'))
        .withContext('the PIN field stays as the fallback')
        .not.toBeNull();

      await waitFor(
        'the auto-prompt to fire',
        () => authenticateSpy.calls.count() === 1,
        () => harness.detectChanges()
      );

      expect(authenticateSpy.calls.count()).toBe(1);
      const reason = authenticateSpy.calls.argsFor(0)[0]?.reason;
      expect(typeof reason).withContext('a reason string is passed to the prompt').toBe('string');
      expect(reason).withContext('a non-empty reason').toBeTruthy();
      expect(TestBed.inject(Router).url).toBe('/lock');

      harness.fixture.destroy();
    },
    SPEC_TIMEOUT
  );

  it(
    'passes axe on the lock screen the guard opened, in both schemes, its headings in order (#621)',
    async () => {
      authenticateSpy.and.rejectWith(Object.assign(new Error('cancelled'), { code: 'cancelled' }));

      const harness = await openLockedScreen();
      await waitFor(
        'the cancelled prompt to settle',
        () => !isDisabled('button.biometric-button'),
        () => harness.detectChanges()
      );
      const screen = harness.routeNativeElement;
      if (!screen) throw new Error('No routed element to audit for /lock');
      expect(screen.querySelector('.app-lock')).withContext('the lock screen, as the routed page').not.toBeNull();

      for (const scheme of AUDIT_SCHEMES) {
        await withScheme(TestBed.inject(ThemeService), scheme, async () => {
          await new Promise(resolve => setTimeout(resolve));
          harness.detectChanges();

          const results = await runAxe(screen);

          expect(unexpectedViolations(results, '/lock'))
            .withContext(`axe-core (wcag2a, wcag2aa) violations on /lock in the ${scheme} scheme`)
            .toEqual([]);
        });
      }
      await expectPageHeadingsInOrder(screen, '/lock');

      harness.fixture.destroy();
    },
    SPEC_TIMEOUT
  );

  it(
    'lands on the consumed redirect once the auto-prompt succeeds',
    async () => {
      authenticateSpy.and.resolveTo({ success: true });

      const harness = await openLockedScreen();

      await waitFor(
        'the router to leave /lock on biometric success',
        () => TestBed.inject(Router).url !== '/lock',
        () => harness.detectChanges()
      );
      expect(TestBed.inject(Router).url).toBe('/dashboard');
      expect(document.querySelector('app-onboarding-dialog'))
        .withContext('the mock user is already onboarded')
        .toBeNull();

      await settleDashboard(harness);
    },
    SPEC_TIMEOUT
  );

  it(
    'stays on the lock screen with no error line when the prompt is cancelled, and the PIN still unlocks',
    async () => {
      authenticateSpy.and.rejectWith(Object.assign(new Error('cancelled'), { code: 'cancelled' }));

      const harness = await openLockedScreen();

      await waitFor(
        'the cancelled prompt to settle',
        () => !isDisabled('button.biometric-button'),
        () => harness.detectChanges()
      );

      expect(TestBed.inject(Router).url).toBe('/lock');
      expect(document.querySelector('.lock-error'))
        .withContext('no error line for a cancelled prompt')
        .toBeNull();

      await unlockWithPinFromLockScreen(harness);
      expect(TestBed.inject(Router).url).toBe('/dashboard');
      expect(document.querySelector('app-onboarding-dialog'))
        .withContext('the mock user is already onboarded')
        .toBeNull();

      await settleDashboard(harness);
    },
    SPEC_TIMEOUT
  );

  it(
    'opens the dashboard once unlocked when the widget is tapped on the lock screen, not the page the relock left',
    async () => {
      const taps: (() => void)[] = [];
      const widget: WidgetSnapshotPlugin = {
        write: jasmine.createSpy<WidgetSnapshotPlugin['write']>('write').and.resolveTo(),
        addListener: jasmine
          .createSpy<WidgetSnapshotPlugin['addListener']>('addListener')
          .and.callFake((_event, listener) => {
            taps.push(listener);
            return Promise.resolve({ remove: () => Promise.resolve() });
          })
      };
      TestBed.overrideProvider(WIDGET_SNAPSHOT_PLUGIN, { useValue: widget });

      await TestBed.inject(NotificationTapService).arm();
      expect(widget.addListener).toHaveBeenCalledOnceWith('tapped', jasmine.any(Function));
      isNativeSpy.and.returnValue(false);

      const { appLock, router, harness } = await openUnlockedOn('/transactions');

      appLock.lockNow();
      await waitFor('the relock to open /lock', () => router.url === '/lock', () => harness.detectChanges());

      taps.forEach(tap => tap());

      await unlockWithPinFromLockScreen(harness);
      expect(router.url).withContext('the tap, not the page the relock left').toBe('/dashboard');

      await settleDashboard(harness);
    },
    SPEC_TIMEOUT
  );

  it(
    'resumes to the page a tap was opening when the app relocked, not the page it left',
    async () => {
      isNativeSpy.and.returnValue(false);

      const { appLock, router, harness } = await openUnlockedOn('/transactions');

      const tap = router.navigateByUrl('/budgets?from=tap');
      expect(router.url).withContext('the tap has not committed').toBe('/transactions');
      expect(router.currentNavigation()?.extractedUrl.toString())
        .withContext('the tap is the navigation in flight')
        .toBe('/budgets?from=tap');

      appLock.lockNow();
      TestBed.tick();
      await waitFor('the relock to open /lock', () => router.url === '/lock', () => harness.detectChanges());
      expect(await tap)
        .withContext("the relock, landing in the same task as the tap and before the tap's guards ran, cancelled it")
        .toBe(false);

      await unlockWithPinFromLockScreen(harness);
      expect(router.url)
        .withContext('the page the tap was opening, neither the page the relock left nor the default')
        .toBe('/budgets?from=tap');

      await settleDashboard(harness);
    },
    SPEC_TIMEOUT
  );

  it(
    'leaves the Firestore user document unchanged by the biometric opt-in',
    async () => {
      mockAuth.setMockUser(
        createMockUser(uid, {
          preferences: { ...DEFAULT_USER_PREFERENCES, onboardingCompleted: true, enableAppLock: true }
        })
      );
      const appLock = TestBed.inject(AppLockService);
      await appLock.setPin(PIN);

      const userRef = doc(firestore, 'users', uid);
      const before = (await getDoc(userRef)).data();

      appLock.setBiometricOptIn(true);

      const after = (await getDoc(userRef)).data();
      expect(JSON.stringify(after))
        .withContext('the user document beforeAll seeded, which the device-only opt-in never reaches')
        .toBe(JSON.stringify(before));

      await deleteApp(app);
      await new Promise(resolve => setTimeout(resolve, 300));
    },
    SPEC_TIMEOUT
  );
});
