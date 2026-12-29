/**
 * The app lock switch over a save the real client refuses: the real
 * AuthService holds the profile the emulator answered with, the real
 * AppLockService reads the setting from it, and the case's own client is
 * terminated before the press, so the write fails as it does once the site's
 * storage is cleared under the open page. A terminated client cannot be
 * brought back, so each case signs in on a client of its own, which afterEach
 * deletes.
 *
 * Runs only under the emulators: `npm run smoke`.
 */
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { initializeApp, deleteApp, FirebaseApp } from '@angular/fire/app';
import { getAuth, connectAuthEmulator, signInAnonymously, Auth } from '@angular/fire/auth';
import {
  getFirestore,
  connectFirestoreEmulator,
  doc,
  setDoc,
  terminate,
  Firestore,
  Timestamp,
} from '@angular/fire/firestore';

import { AppLockService } from '../../../core/services/app-lock.service';
import { AuthService } from '../../../core/services/auth.service';
import { NotificationService } from '../../../core/services/notification.service';
import { PAGE_RELOAD } from '../../../core/services/page-reload';
import { SecurityLogService } from '../../../core/services/security-log.service';
import { ThemeService } from '../../../core/services/theme.service';
import { TranslationService } from '../../../core/services/translation.service';
import { createTranslationStub, getDocumentAsOwner, provideNoMotion, saveFailedKeyed } from '../../../core/services/testing';
import { silenceFirebaseWarnings } from '../../../core/services/testing/silence-firebase-warnings';
import { DEFAULT_USER_PREFERENCES } from '../../../models';
import { SecuritySettingsComponent } from './security-settings.component';

silenceFirebaseWarnings();

describe('Security settings over a client that has shut down (emulator smoke test)', () => {
  let caseApp: FirebaseApp | undefined;

  async function settled(label: string, holds: () => boolean): Promise<void> {
    const deadline = Date.now() + 10000;
    while (!holds()) {
      if (Date.now() > deadline) throw new Error(`Timed out waiting for: ${label}`);
      await new Promise(resolve => setTimeout(resolve, 25));
    }
  }

  afterEach(async () => {
    TestBed.resetTestingModule();
    const closing = caseApp;
    caseApp = undefined;
    if (closing) await deleteApp(closing).catch(() => undefined);
    await new Promise(resolve => setTimeout(resolve));
  });

  it('puts the app lock switch back to the stored choice when its save fails, and names Require a PIN in one notice', async () => {
    const client = initializeApp(
      { apiKey: 'demo-key', projectId: 'demo-home-account', appId: 'demo-app' },
      `security-settings-smoke-${Date.now()}`
    );
    caseApp = client;
    const auth = getAuth(client);
    connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
    const firestore = getFirestore(client);
    connectFirestoreEmulator(firestore, '127.0.0.1', 8080);
    const uid = (await signInAnonymously(auth)).user.uid;
    const now = Timestamp.now();
    await setDoc(doc(firestore, `users/${uid}`), {
      email: '',
      displayName: 'Security Smoke',
      createdAt: now,
      lastLoginAt: now,
      preferences: { ...DEFAULT_USER_PREFERENCES, enableAppLock: true },
    });

    const notifications = jasmine.createSpyObj<NotificationService>('NotificationService', ['success', 'info', 'error']);
    TestBed.configureTestingModule({
      imports: [SecuritySettingsComponent],
      providers: [
        provideRouter([]),
        provideNoMotion(),
        { provide: Auth, useValue: auth },
        { provide: Firestore, useValue: firestore },
        {
          provide: TranslationService,
          useValue: { ...createTranslationStub(), syncFromDatabase: () => undefined },
        },
        { provide: NotificationService, useValue: notifications },
        { provide: ThemeService, useValue: { init: () => undefined } },
        { provide: SecurityLogService, useValue: { record: () => Promise.resolve() } },
        { provide: PAGE_RELOAD, useValue: () => undefined },
      ],
    });
    const account = TestBed.inject(AuthService);
    await settled("the account's profile, loaded from the emulator", () => !account.isLoading());
    expect(account.profileDegraded()).withContext('a profile made up because its read failed').toBeFalse();
    expect(TestBed.inject(AppLockService).isEnabled()).withContext('the lock, as the stored profile asks for it').toBeTrue();

    const fixture = TestBed.createComponent(SecuritySettingsComponent);
    fixture.detectChanges();
    const control = (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('button[role="switch"]')!;
    expect(control.getAttribute('aria-checked')).withContext('the switch, at the stored choice').toBe('true');

    await terminate(firestore);
    control.click();
    fixture.detectChanges();
    expect(control.getAttribute('aria-checked')).withContext('the switch, moved by the press').toBe('false');

    await settled('the notice of the failed save', () => notifications.error.calls.any());
    await fixture.whenStable();
    fixture.detectChanges();

    expect(control.getAttribute('aria-checked')).withContext('the switch, back at the stored choice').toBe('true');
    expect(notifications.error.calls.allArgs())
      .withContext('the error notices')
      .toEqual([[saveFailedKeyed('appLock.enable')]]);
    const stored = await getDocumentAsOwner(`users/${uid}`);
    expect(stored?.['preferences'])
      .withContext('the choice on the server, which the failed save left as it was')
      .toEqual(jasmine.objectContaining({
        mapValue: { fields: jasmine.objectContaining({ enableAppLock: { booleanValue: true } }) },
      }));
  }, 30000);
});
