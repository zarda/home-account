/**
 * Theme, Language and Reduce motion after a save the real client refuses and
 * one that lands (#708). The real AuthService holds the profile the emulator
 * answered with and syncs the look from it, and the real ThemeService,
 * TranslationService and AccessibilityService hold what the page is drawn in.
 * A pick that is refused stays on this device; the next save that lands puts
 * the account's look back, and each control shows what its service holds
 * then, where a copy of the pick would go on showing the pick.
 *
 * A client that has shut down refuses every write and cannot be brought
 * back, and the account's one AuthService writes through one client, so the
 * case stands on `AuthService.writeUserFields`, the seam every profile write
 * goes through: while the case says so, the write is sent to a second client
 * of the case's own that it has terminated, and the SDK's own refusal comes
 * back; otherwise it is the service's own write on the client that runs.
 * Both clients are deleted in afterEach.
 *
 * Karma serves no catalog, so each one the page asks for is answered with a
 * catalog of one entry naming its language.
 *
 * Two more cases stand on the same account (#708, #710). One has the
 * emulator's own rules refuse a save: the profile is given, past the rules, a
 * `photoURL` that is no string, which `userOptionalsValid` holds every later
 * update to, so the pick's write comes back `permission-denied` from the
 * server and the control goes back. The other fails the Japanese catalog's
 * request under the page and reads that no profile write was sent.
 *
 * The case of two picks has both saves out at once and the older one
 * refused first (ADR 0307). One client answers its writes in the order they
 * were sent, so a refusal under a newer save still out is staged on the same
 * seam: the older write is sent to a profile the rules refuse this account,
 * and the newer one is held until the refusal has been said.
 *
 * The shut-down case marks the client gone while the emulator still answers
 * it, so a write that got past the refusal would land and be read (#675).
 *
 * Runs only under the emulators: `npm run smoke`.
 */
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { MatButtonToggle, MatButtonToggleGroup } from '@angular/material/button-toggle';
import { MatSelect } from '@angular/material/select';
import { initializeApp, deleteApp, FirebaseApp } from '@angular/fire/app';
import { getAuth, connectAuthEmulator, signInAnonymously, Auth } from '@angular/fire/auth';
import {
  getFirestore,
  connectFirestoreEmulator,
  doc,
  setDoc,
  terminate,
  updateDoc,
  Firestore,
  Timestamp,
} from '@angular/fire/firestore';
import { getStorage, connectStorageEmulator, Storage } from '@angular/fire/storage';

import { AccessibilityService } from '../../../core/services/accessibility.service';
import { AnalyticsService } from '../../../core/services/analytics.service';
import { AuthService } from '../../../core/services/auth.service';
import { ClientGoneService } from '../../../core/services/client-gone.service';
import { NotificationService } from '../../../core/services/notification.service';
import { PAGE_RELOAD } from '../../../core/services/page-reload';
import { ThemeService } from '../../../core/services/theme.service';
import { TranslationService } from '../../../core/services/translation.service';
import {
  getDocumentAsOwner,
  integerField,
  keepTheThemeWhereFound,
  patchFieldsAsOwner,
  provideNoMotion,
} from '../../../core/services/testing';
import { silenceFirebaseWarnings } from '../../../core/services/testing/silence-firebase-warnings';
import { stripProviderKeys } from '../../../core/services/testing/provider-keys';
import { DEFAULT_USER_PREFERENCES } from '../../../models';
import { ProfileSettingsComponent } from './profile-settings.component';

silenceFirebaseWarnings();
stripProviderKeys();

describe('Theme, Language and Reduce motion against their services (emulator smoke test)', () => {
  keepTheThemeWhereFound();

  const RATES_CACHE_KEY = 'home-account.exchangeRates';
  const CONFIG = { apiKey: 'demo-key', projectId: 'demo-home-account', storageBucket: 'demo-home-account.appspot.com' };

  let running: FirebaseApp | undefined;
  let gone: FirebaseApp | undefined;
  let fixture: ComponentFixture<ProfileSettingsComponent> | undefined;
  let langBefore = '';

  /** Answers every catalog the page has asked for and not been given. */
  function serveCatalogs(): void {
    const http = TestBed.inject(HttpTestingController);
    for (const request of http.match(asked => asked.url.startsWith('/assets/i18n/'))) {
      request.flush({ smoke: { catalog: request.request.url } });
    }
  }

  async function settled(label: string, holds: () => boolean): Promise<void> {
    const deadline = Date.now() + 10000;
    for (;;) {
      serveCatalogs();
      fixture?.detectChanges();
      if (holds()) return;
      if (Date.now() > deadline) throw new Error(`Timed out waiting for: ${label}`);
      await new Promise(resolve => setTimeout(resolve, 25));
    }
  }

  /**
   * A client of the case's own, signed in, its profile stored through the
   * rules with a light, English, moving look; the TestBed over it with the
   * real AuthService and the three services that draw the page; and the
   * notices the page raised. Answers once the profile has loaded.
   */
  async function signedInOverTheEmulators(name: string): Promise<{
    uid: string;
    notifications: jasmine.SpyObj<NotificationService>;
    tracked: jasmine.Spy;
    account: AuthService;
  }> {
    running = initializeApp(CONFIG, `${name}-${Date.now()}`);
    const auth = getAuth(running);
    connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
    const firestore = getFirestore(running);
    connectFirestoreEmulator(firestore, '127.0.0.1', 8080);
    const storage = getStorage(running);
    connectStorageEmulator(storage, '127.0.0.1', 9199);
    const uid = (await signInAnonymously(auth)).user.uid;
    const now = Timestamp.now();
    await setDoc(doc(firestore, `users/${uid}`), {
      email: '',
      displayName: 'Settings Smoke',
      createdAt: now,
      lastLoginAt: now,
      preferences: {
        ...DEFAULT_USER_PREFERENCES,
        onboardingCompleted: true,
        theme: 'light',
        language: 'en',
        reducedMotion: false,
        highContrast: false,
      },
    });

    const notifications = jasmine.createSpyObj<NotificationService>('NotificationService', ['success', 'info', 'error']);
    const analytics = jasmine.createSpyObj<AnalyticsService>('AnalyticsService', ['trackSettingsChange']);
    TestBed.configureTestingModule({
      imports: [ProfileSettingsComponent],
      providers: [
        provideRouter([]),
        provideNoMotion(),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: Auth, useValue: auth },
        { provide: Firestore, useValue: firestore },
        { provide: Storage, useValue: storage },
        { provide: NotificationService, useValue: notifications },
        { provide: AnalyticsService, useValue: analytics },
        { provide: PAGE_RELOAD, useValue: () => undefined },
      ],
    });
    const account = TestBed.inject(AuthService);
    await settled("the account's profile, loaded from the emulator", () => !account.isLoading());
    expect(account.profileDegraded()).withContext('a profile made up because its read failed').toBeFalse();
    return { uid, notifications, tracked: analytics.trackSettingsChange, account };
  }

  beforeAll(() => {
    localStorage.setItem(
      RATES_CACHE_KEY,
      JSON.stringify({ rates: { USD: 1, EUR: 0.9, JPY: 150 }, lastUpdatedMs: Date.now() })
    );
  });

  afterAll(() => {
    localStorage.removeItem(RATES_CACHE_KEY);
  });

  beforeEach(() => {
    langBefore = document.documentElement.lang;
  });

  afterEach(async () => {
    fixture?.destroy();
    fixture = undefined;
    await new Promise(resolve => setTimeout(resolve, 300));
    TestBed.resetTestingModule();
    document.documentElement.lang = langBefore;
    const closing = [running, gone];
    running = undefined;
    gone = undefined;
    for (const client of closing) {
      if (client) await deleteApp(client).catch(() => undefined);
    }
    await new Promise(resolve => setTimeout(resolve));
  }, 20000);

  it(
    "shows in each control what its service holds once a save that lands puts the account's look back, after three picks a stand-in on the profile write sent to a client that has shut down",
    async () => {
      const { uid, notifications, account } = await signedInOverTheEmulators('settings-controls-smoke');
      gone = initializeApp(CONFIG, `settings-controls-smoke-gone-${Date.now()}`);
      const shutDown = getFirestore(gone);
      connectFirestoreEmulator(shutDown, '127.0.0.1', 8080);
      await terminate(shutDown);
      const theme = TestBed.inject(ThemeService);
      const translation = TestBed.inject(TranslationService);
      const accessibility = TestBed.inject(AccessibilityService);

      let refusing = false;
      const seam = account as unknown as {
        writeUserFields: (uid: string, fields: Record<string, unknown>) => Promise<void>;
      };
      const ownWrite = seam.writeUserFields.bind(account);
      const writes = spyOn(seam, 'writeUserFields').and.callFake((id, fields) =>
        refusing ? updateDoc(doc(shutDown, 'users', id), fields) : ownWrite(id, fields)
      );

      fixture = TestBed.createComponent(ProfileSettingsComponent);
      const page = fixture.nativeElement as HTMLElement;
      const view = fixture;
      await settled('the page, drawn', () => !!page.querySelector('.theme-toggle') && !!page.querySelector('#reduced-motion-label'));

      const themeGroup = (): MatButtonToggleGroup =>
        view.debugElement
          .queryAll(By.directive(MatButtonToggleGroup))
          .find(group => group.nativeElement.classList.contains('theme-toggle'))!
          .injector.get(MatButtonToggleGroup);
      const themeButton = (value: string): HTMLButtonElement =>
        (view.debugElement
          .queryAll(By.directive(MatButtonToggle))
          .find(toggle => toggle.nativeElement.closest('.theme-toggle') && toggle.componentInstance.value === value)!
          .componentInstance as MatButtonToggle)._buttonElement.nativeElement;
      const languageSelect = (): MatSelect =>
        view.debugElement
          .queryAll(By.directive(MatSelect))
          .find(select => (select.componentInstance as MatSelect).options.some(option => option.value === 'tc'))!
          .componentInstance as MatSelect;
      const switchOf = (labelId: string): HTMLButtonElement =>
        page.querySelector(`#${labelId}`)!.closest('mat-slide-toggle')!.querySelector<HTMLButtonElement>('button[role="switch"]')!;
      const controls = (): { theme: unknown; pressed: string[]; language: unknown; reducedMotion: string | null } => ({
        theme: themeGroup().value,
        pressed: ['light', 'dark', 'system'].filter(value => (themeButton(value).getAttribute('aria-checked') ?? themeButton(value).getAttribute('aria-pressed')) === 'true'),
        language: languageSelect().value,
        reducedMotion: switchOf('reduced-motion-label').getAttribute('aria-checked'),
      });
      const services = (): { theme: unknown; pressed: string[]; language: unknown; reducedMotion: string | null } => ({
        theme: theme.theme(),
        pressed: [theme.theme()],
        language: translation.requestedLocale(),
        reducedMotion: String(accessibility.reducedMotionPreference()),
      });

      expect(services())
        .withContext("what the services hold as the page opens: the account's look")
        .toEqual({ theme: 'light', pressed: ['light'], language: 'en', reducedMotion: 'false' });
      expect(controls()).withContext('the controls as the page opens').toEqual(services());

      refusing = true;
      themeButton('dark').click();
      await settled('the notice of the refused theme', () => notifications.error.calls.count() === 1);
      languageSelect().options.find(option => option.value === 'ja')!._selectViaInteraction();
      await settled('the notice of the refused language', () => notifications.error.calls.count() === 2);
      switchOf('reduced-motion-label').click();
      await settled('the notice of the refused reduced motion', () => notifications.error.calls.count() === 3);
      await view.whenStable();
      view.detectChanges();

      expect(notifications.error.calls.allArgs())
        .withContext('the error notices, one for each refused pick, the keys here as the catalogs served hold no sentence')
        .toEqual([
          ['settings.saveFailed'],
          ['settings.saveFailed'],
          ['settings.saveFailed'],
        ]);
      expect(writes.calls.allArgs().map(([, fields]) => fields))
        .withContext('the writes the stand-in sent to the client that has shut down')
        .toEqual([{ 'preferences.theme': 'dark' }, { 'preferences.language': 'ja' }, { 'preferences.reducedMotion': true }]);
      expect(services())
        .withContext('what the services hold after the refusals: the picks, kept on this device')
        .toEqual({ theme: 'dark', pressed: ['dark'], language: 'ja', reducedMotion: 'true' });
      expect(controls()).withContext('the controls after the refusals').toEqual(services());

      refusing = false;
      switchOf('high-contrast-label').click();
      await settled('the save that landed, merged into the account', () => account.currentUser()?.preferences?.highContrast === true);
      await settled("the account's look, put back in the services", () =>
        theme.theme() === 'light' && translation.requestedLocale() === 'en' && !accessibility.reducedMotionPreference()
      );
      await settled("the account's language, on the page", () => translation.currentLocale() === 'en');
      await view.whenStable();
      view.detectChanges();

      expect(notifications.error.calls.count()).withContext('error notices once the save landed').toBe(3);
      expect(services())
        .withContext('what the services hold once the save landed')
        .toEqual({ theme: 'light', pressed: ['light'], language: 'en', reducedMotion: 'false' });
      expect(controls()).withContext('the controls once the save landed').toEqual(services());
      expect(languageSelect().triggerValue).withContext("the language select's words").toBe('English');
      expect(switchOf('high-contrast-label').getAttribute('aria-checked')).withContext('High contrast, which was saved').toBe('true');

      const stored = await getDocumentAsOwner(`users/${uid}`);
      expect(stored?.['preferences'])
        .withContext('the account on the server: the save that landed, and none of the refused picks')
        .toEqual(jasmine.objectContaining({
          mapValue: {
            fields: jasmine.objectContaining({
              theme: { stringValue: 'light' },
              language: { stringValue: 'en' },
              reducedMotion: { booleanValue: false },
              highContrast: { booleanValue: true },
            }),
          },
        }));
    },
    60000
  );

  it(
    "puts Date Format and its example back to the account's when the emulator's rules refuse the save, names it in one notice, and leaves the account as it was",
    async () => {
      const { uid, notifications, account } = await signedInOverTheEmulators('settings-rules-refusal-smoke');
      const seam = account as unknown as {
        writeUserFields: (uid: string, fields: Record<string, unknown>) => Promise<void>;
      };
      const ownWrite = seam.writeUserFields.bind(account);
      const refusals: unknown[] = [];
      spyOn(seam, 'writeUserFields').and.callFake((id, fields) =>
        ownWrite(id, fields).catch((error: { code?: string }) => {
          refusals.push([fields, error.code]);
          throw error;
        })
      );
      fixture = TestBed.createComponent(ProfileSettingsComponent);
      const view = fixture;
      const page = view.nativeElement as HTMLElement;
      const dateFormat = (): MatSelect =>
        view.debugElement
          .queryAll(By.directive(MatSelect))
          .find(select => (select.componentInstance as MatSelect).options.some(option => option.value === 'YYYY-MM-DD'))!
          .componentInstance as MatSelect;
      const example = (): string =>
        dateFormat()._elementRef.nativeElement.closest('mat-form-field')!.querySelector('mat-hint')!.textContent!.trim();
      await settled('the page, drawn', () => !!page.querySelector('.theme-toggle') && dateFormat().options.length > 0);
      const stored = dateFormat().value;
      const exampleStored = example();
      expect(stored).withContext("the account's date format as the page opens").toBe(DEFAULT_USER_PREFERENCES.dateFormat);

      await patchFieldsAsOwner(`users/${uid}`, { photoURL: integerField(5) });
      dateFormat().options.find(option => option.value === 'YYYY-MM-DD')!._selectViaInteraction();
      view.detectChanges();
      expect(dateFormat().value).withContext('the select, moved by the pick').toBe('YYYY-MM-DD');

      await settled('the notice of the refused save', () => notifications.error.calls.any());
      await view.whenStable();
      view.detectChanges();

      expect(notifications.error.calls.allArgs())
        .withContext('the error notices, the key here as the catalogs served hold no sentence')
        .toEqual([['settings.saveFailed']]);
      expect(refusals)
        .withContext("the profile writes refused, each with the server's own code")
        .toEqual([[{ 'preferences.dateFormat': 'YYYY-MM-DD' }, 'permission-denied']]);
      expect(dateFormat().value).withContext("the select, back at the account's").toBe(stored);
      expect(example()).withContext('the example under it').toBe(exampleStored);
      const server = await getDocumentAsOwner(`users/${uid}`);
      expect(server?.['preferences'])
        .withContext('the account on the server, which the rules kept as it was')
        .toEqual(jasmine.objectContaining({
          mapValue: { fields: jasmine.objectContaining({ dateFormat: { stringValue: stored } }) },
        }));
    },
    60000
  );

  it(
    "leaves Date Format on the newer of two picks when the emulator's rules refuse the older one's save while the newer one's is out, and on it once that lands",
    async () => {
      const { uid, notifications, account } = await signedInOverTheEmulators('settings-two-picks-smoke');
      const seam = account as unknown as {
        writeUserFields: (uid: string, fields: Record<string, unknown>) => Promise<void>;
      };
      const ownWrite = seam.writeUserFields.bind(account);
      const refusals: unknown[] = [];
      let release: () => void = () => undefined;
      const held = new Promise<void>(resolve => (release = resolve));
      const writes = spyOn(seam, 'writeUserFields').and.callFake(async (id, fields) => {
        if (fields['preferences.dateFormat'] === 'YYYY-MM-DD') {
          await ownWrite('another-account', fields).catch((error: { code?: string }) => {
            refusals.push(error.code);
            throw error;
          });
          return;
        }
        await held;
        await ownWrite(id, fields);
      });
      fixture = TestBed.createComponent(ProfileSettingsComponent);
      const view = fixture;
      const page = view.nativeElement as HTMLElement;
      const dateFormat = (): MatSelect =>
        view.debugElement
          .queryAll(By.directive(MatSelect))
          .find(select => (select.componentInstance as MatSelect).options.some(option => option.value === 'YYYY-MM-DD'))!
          .componentInstance as MatSelect;
      const pick = (value: string): void => {
        dateFormat().options.find(option => option.value === value)!._selectViaInteraction();
        view.detectChanges();
      };
      const onServer = async (): Promise<unknown> => (await getDocumentAsOwner(`users/${uid}`))?.['preferences'];
      const holding = (value: string): unknown =>
        jasmine.objectContaining({
          mapValue: { fields: jasmine.objectContaining({ dateFormat: { stringValue: value } }) },
        });
      await settled('the page, drawn', () => !!page.querySelector('.theme-toggle') && dateFormat().options.length > 0);
      const stored = dateFormat().value as string;
      expect(['YYYY-MM-DD', 'DD/MM/YYYY']).withContext('the two picks, neither the stored format').not.toContain(stored);

      pick('YYYY-MM-DD');
      pick('DD/MM/YYYY');
      await settled('the notice of the older pick', () => notifications.error.calls.any());
      await view.whenStable();
      view.detectChanges();

      expect(refusals).withContext("the older save's answer, the server's own code").toEqual(['permission-denied']);
      expect(writes.calls.allArgs().map(([, fields]) => fields))
        .withContext('the two saves, both out before the first answered')
        .toEqual([{ 'preferences.dateFormat': 'YYYY-MM-DD' }, { 'preferences.dateFormat': 'DD/MM/YYYY' }]);
      expect(dateFormat().value).withContext("the select under the older pick's refusal").toBe('DD/MM/YYYY');
      expect(await onServer()).withContext('the account, neither save in it yet').toEqual(holding(stored));

      release();
      await settled('the newer save, landed', () => account.currentUser()?.preferences?.dateFormat === 'DD/MM/YYYY');
      await view.whenStable();
      view.detectChanges();

      expect(dateFormat().value).withContext('the select once the newer save landed').toBe('DD/MM/YYYY');
      expect(await onServer()).withContext('the account, the newer pick in it').toEqual(holding('DD/MM/YYYY'));
      expect(notifications.error.calls.allArgs())
        .withContext('the error notices, the older pick alone')
        .toEqual([['settings.saveFailed']]);
    },
    60000
  );

  it(
    "saves no language whose catalog request fails under the page: the page falls back to English, the select goes back, and the account's language is not written",
    async () => {
      const { uid, notifications, tracked, account } = await signedInOverTheEmulators('settings-failed-catalog-smoke');
      const translation = TestBed.inject(TranslationService);
      const http = TestBed.inject(HttpTestingController);
      const seam = account as unknown as {
        writeUserFields: (uid: string, fields: Record<string, unknown>) => Promise<void>;
      };
      const writes = spyOn(seam, 'writeUserFields').and.callThrough();
      spyOn(console, 'error');
      fixture = TestBed.createComponent(ProfileSettingsComponent);
      const view = fixture;
      const page = view.nativeElement as HTMLElement;
      const languageSelect = (): MatSelect =>
        view.debugElement
          .queryAll(By.directive(MatSelect))
          .find(select => (select.componentInstance as MatSelect).options.some(option => option.value === 'tc'))!
          .componentInstance as MatSelect;
      void translation.setLocale('en');
      await settled('the page, drawn in English', () => !!page.querySelector('.theme-toggle') && translation.currentLocale() === 'en' && translation.isLoaded());

      languageSelect().options.find(option => option.value === 'ja')!._selectViaInteraction();
      view.detectChanges();
      expect(languageSelect().value).withContext('the select, moved by the pick').toBe('ja');
      const asked = http.match(request => request.url === '/assets/i18n/ja.json');
      expect(asked.length).withContext('requests for the Japanese catalog').toBe(1);
      asked[0].error(new ProgressEvent('error'), { status: 0, statusText: 'Unknown Error' });

      await settled('the page, back in English', () => translation.requestedLocale() === 'en' && languageSelect().value === 'en');
      await new Promise(resolve => setTimeout(resolve, 300));
      await view.whenStable();
      view.detectChanges();

      expect(translation.currentLocale()).withContext('the language on the page').toBe('en');
      expect(document.documentElement.lang).withContext('<html lang>').toBe('en');
      expect(languageSelect().value).withContext('the select').toBe('en');
      expect(languageSelect().triggerValue).withContext("the select's words").toBe('English');
      expect(writes.calls.allArgs().map(([, fields]) => fields)).withContext('profile writes sent').toEqual([]);
      expect(tracked).withContext('changes of setting reported').not.toHaveBeenCalled();
      expect(notifications.error).withContext('a failed save, which none was').not.toHaveBeenCalled();
      const server = await getDocumentAsOwner(`users/${uid}`);
      expect(server?.['preferences'])
        .withContext('the account on the server')
        .toEqual(jasmine.objectContaining({
          mapValue: { fields: jasmine.objectContaining({ language: { stringValue: 'en' } }) },
        }));
    },
    60000
  );

  it(
    'refuses a save on a client known gone, in one notice, and sends the running emulator nothing (#675)',
    async () => {
      const { uid, notifications, account } = await signedInOverTheEmulators('settings-gone-smoke');
      const theme = TestBed.inject(ThemeService);
      fixture = TestBed.createComponent(ProfileSettingsComponent);
      const page = fixture.nativeElement as HTMLElement;
      const view = fixture;
      await settled('the page, drawn', () => !!page.querySelector('.theme-toggle'));

      TestBed.inject(ClientGoneService).mark();
      const dark = view.debugElement
        .queryAll(By.directive(MatButtonToggle))
        .find(toggle => toggle.nativeElement.closest('.theme-toggle') && toggle.componentInstance.value === 'dark')!
        .componentInstance as MatButtonToggle;
      dark._buttonElement.nativeElement.click();
      await settled('the notice of the refused theme', () => notifications.error.calls.count() > 0);
      await new Promise(resolve => setTimeout(resolve, 500));

      expect(notifications.error.calls.allArgs()).withContext('the notices').toEqual([['insights.clientGoneTitle']]);
      expect(theme.theme()).withContext('the pick, kept on this device').toBe('dark');
      expect(account.currentUser()?.preferences?.theme).withContext('the profile the page runs on').toBe('light');
      const stored = await getDocumentAsOwner(`users/${uid}`);
      expect(stored?.['preferences'])
        .withContext('the account on the server')
        .toEqual(jasmine.objectContaining({
          mapValue: { fields: jasmine.objectContaining({ theme: { stringValue: 'light' } }) },
        }));
    },
    60000
  );
});
