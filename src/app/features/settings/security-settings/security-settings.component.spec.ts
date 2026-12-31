import { ComponentFixture, TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { MatSelect, MatSelectChange } from '@angular/material/select';
import { MatSlideToggle } from '@angular/material/slide-toggle';
import { By } from '@angular/platform-browser';

import { SecuritySettingsComponent } from './security-settings.component';
import { AppLockMethod, AppLockService } from '../../../core/services/app-lock.service';
import { AuthService } from '../../../core/services/auth.service';
import { BiometricAuthService } from '../../../core/services/biometric-auth.service';
import { NotificationService } from '../../../core/services/notification.service';
import { TranslationService } from '../../../core/services/translation.service';
import { User, UserPreferences } from '../../../models';
import {
  accessibleName,
  atExtraLarge,
  catalogTranslator,
  expectGlyphSquare,
  expectIconHeld,
  headingOutline,
  holdsShownWords,
  provideNoMotion,
  runAxe,
  summarizeViolations,
  tokenValue,
} from '../../../core/services/testing';
import { saveFailed } from '../../../core/services/testing/save-failed';
import { ClientShutDownError } from '../../../core/utils/firebase-error.utils';


describe('SecuritySettingsComponent', () => {
  let fixture: ComponentFixture<SecuritySettingsComponent>;
  let component: SecuritySettingsComponent;
  let appLock: jasmine.SpyObj<AppLockService>;
  let authService: jasmine.SpyObj<AuthService>;
  let notifications: jasmine.SpyObj<NotificationService>;
  let biometricAuth: jasmine.SpyObj<BiometricAuthService>;
  let currentUser: ReturnType<typeof signal<User | null>>;
  let isEnabled: ReturnType<typeof signal<boolean>>;
  let method: ReturnType<typeof signal<AppLockMethod>>;
  let available: ReturnType<typeof signal<boolean>>;
  let biometry: ReturnType<typeof signal<'faceId' | 'touchId' | 'none'>>;
  let translation: jasmine.SpyObj<TranslationService>;

  const userWith = (preferences: Partial<UserPreferences>): User =>
    ({ id: 'user-1', preferences }) as User;

  function biometricToggleEl(): HTMLElement | null {
    return fixture.nativeElement.querySelector('mat-slide-toggle.biometric-toggle');
  }

  beforeEach(async () => {
    currentUser = signal<User | null>(userWith({ enableAppLock: true }));
    isEnabled = signal(true);
    method = signal<AppLockMethod>('pin');
    available = signal(true);
    biometry = signal<'faceId' | 'touchId' | 'none'>('faceId');

    appLock = jasmine.createSpyObj<AppLockService>(
      'AppLockService',
      ['setBiometricOptIn', 'clearCredential', 'setPin'],
      { isEnabled, method }
    );
    appLock.setPin.and.resolveTo(true);
    appLock.clearCredential.and.callFake(() => method.set('none'));

    authService = jasmine.createSpyObj<AuthService>('AuthService', ['updateUserPreferences'], {
      currentUser,
    });
    authService.updateUserPreferences.and.resolveTo(undefined);

    notifications = jasmine.createSpyObj<NotificationService>('NotificationService', [
      'success',
      'info',
      'error',
    ]);

    translation = jasmine.createSpyObj<TranslationService>('TranslationService', ['t']);
    translation.t.and.callFake((key: string, params?: Record<string, string | number>) =>
      params ? `${key}|${JSON.stringify(params)}` : key
    );

    biometricAuth = jasmine.createSpyObj<BiometricAuthService>('BiometricAuthService', [], {
      available,
      biometry,
    });

    await TestBed.configureTestingModule({
      imports: [SecuritySettingsComponent],
      providers: [
        provideNoMotion(),
        { provide: AppLockService, useValue: appLock },
        { provide: AuthService, useValue: authService },
        { provide: NotificationService, useValue: notifications },
        { provide: TranslationService, useValue: translation },
        { provide: BiometricAuthService, useValue: biometricAuth },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(SecuritySettingsComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  describe('a failed save, in the words of its control', () => {
    beforeEach(() => {
      authService.updateUserPreferences.and.rejectWith(new Error('offline'));
      translation.t.and.callFake(catalogTranslator('en', { strict: true }));
    });

    it('names Require a PIN when the switch cannot be saved', async () => {
      (fixture.nativeElement as HTMLElement)
        .querySelector<HTMLElement>('mat-slide-toggle:not(.biometric-toggle) button[role="switch"]')!
        .click();
      await fixture.whenStable();

      expect(authService.updateUserPreferences).toHaveBeenCalledOnceWith({ enableAppLock: false });
      expect(notifications.error).toHaveBeenCalledOnceWith(saveFailed('Require a PIN'));
    });

    it('names Lock after when the timeout cannot be saved', async () => {
      const select = fixture.debugElement.query(By.directive(MatSelect)).componentInstance as MatSelect;

      select.selectionChange.emit(new MatSelectChange(select, 15));
      await fixture.whenStable();

      expect(authService.updateUserPreferences).toHaveBeenCalledOnceWith({ appLockTimeoutMinutes: 15 });
      expect(notifications.error).toHaveBeenCalledOnceWith(saveFailed('Lock after'));
    });

    it('names Require a PIN when Remove PIN cannot turn the lock off on the account', async () => {
      await component.removePin();

      expect(authService.updateUserPreferences).toHaveBeenCalledOnceWith({ enableAppLock: false });
      expect(notifications.error).toHaveBeenCalledOnceWith(
        `PIN removed. ${saveFailed('Require a PIN')}`, { durationMs: 7000 }
      );
    });
  });

  describe('on a client that shut down', () => {
    beforeEach(() => authService.updateUserPreferences.and.rejectWith(new ClientShutDownError()));

    it('says to reload when the client refuses the time to lock after', async () => {
      const select = fixture.debugElement.query(By.directive(MatSelect)).componentInstance as MatSelect;

      select.selectionChange.emit(new MatSelectChange(select, 15));
      await fixture.whenStable();

      expect(notifications.error.calls.allArgs()).toEqual([['insights.clientGoneTitle']]);
    });

    it('says the PIN was removed and then to reload when the account did not hear of it', async () => {
      translation.t.and.callFake(catalogTranslator('en', { strict: true }));

      await component.removePin();

      expect(notifications.error).toHaveBeenCalledOnceWith(
        'PIN removed. This page lost its connection to your data. Reload to carry on.', { durationMs: 9000 }
      );
    });
  });

  it('heads its section as an h2', () => {
    const root = fixture.nativeElement as HTMLElement;
    const label = root.querySelector('#app-lock-label') as HTMLElement;

    expect(headingOutline(root)).toEqual(['h2 appLock.settingsTitle']);
    expect(label.tagName).withContext('the label the group names itself by').toBe('H2');
    expect(accessibleName(root.querySelector('[role="group"]')!)).withContext("the group's name").toBe('appLock.settingsTitle');

    const style = getComputedStyle(label);
    const size = tokenValue('--text-sm', 'font-size');
    expect(style.fontSize).withContext('size').toBe(size);
    expect(style.fontWeight).withContext('weight').toBe('500');
    expect(style.lineHeight).withContext('line height, inherited as the span it was').toBe(`${parseFloat(size) * 1.5}px`);
    expect(style.margin).withContext('margin').toBe('0px');
    expect(style.color).withContext('colour').toBe(tokenValue('--text-secondary'));
  });

  it('renders the biometric toggle when the device offers biometry and a credential exists', () => {
    const toggle = biometricToggleEl();
    expect(toggle).not.toBeNull();
    expect(toggle!.textContent).toContain('appLock.useBiometry|{"biometry":"appLock.faceId"}');
  });

  it('renders the toggle checked when biometric is already the opted-in method', () => {
    method.set('biometric');
    fixture.detectChanges();

    const toggleButton = biometricToggleEl()!.querySelector('button[role="switch"]')!;
    expect(toggleButton.getAttribute('aria-checked')).toBe('true');
  });

  it('hides the biometric toggle on a device with no biometry (the web case)', () => {
    available.set(false);
    fixture.detectChanges();

    expect(biometricToggleEl()).toBeNull();
  });

  it('hides the biometric toggle when this device has no credential', () => {
    method.set('none');
    fixture.detectChanges();

    expect(biometricToggleEl()).toBeNull();
  });

  it('flipping the toggle opts the device in without writing a stored preference', () => {
    biometricToggleEl()!.querySelector('button[role="switch"]')!.dispatchEvent(new Event('click'));
    fixture.detectChanges();

    expect(appLock.setBiometricOptIn).toHaveBeenCalledWith(true);
    expect(authService.updateUserPreferences).not.toHaveBeenCalled();
  });

  it('flipping a checked toggle off opts the device back out', () => {
    method.set('biometric');
    fixture.detectChanges();

    biometricToggleEl()!.querySelector('button[role="switch"]')!.dispatchEvent(new Event('click'));
    fixture.detectChanges();

    expect(appLock.setBiometricOptIn).toHaveBeenCalledWith(false);
  });

  it('hides the toggle after removing the PIN', async () => {
    await component.removePin();
    fixture.detectChanges();

    expect(biometricToggleEl()).toBeNull();
  });

  describe('the PIN form, saying what Save PIN waits for', () => {
    const root = (): HTMLElement => fixture.nativeElement as HTMLElement;
    const field = (name: 'newPin' | 'confirmPin'): HTMLInputElement =>
      root().querySelector(`input[name="${name}"]`) as HTMLInputElement;
    const formField = (name: 'newPin' | 'confirmPin'): HTMLElement =>
      field(name).closest('mat-form-field') as HTMLElement;
    const describedBy = (input: HTMLInputElement): string[] =>
      (input.getAttribute('aria-describedby') ?? '')
        .split(' ')
        .filter(Boolean)
        .map(id => root().querySelector(`#${id}`)?.textContent?.trim() ?? '');
    const savePin = (): HTMLButtonElement =>
      Array.from(root().querySelectorAll<HTMLButtonElement>('.pin-setup button')).find(b =>
        (b.textContent ?? '').includes('appLock.savePin')
      ) as HTMLButtonElement;

    function type(name: 'newPin' | 'confirmPin', value: string): void {
      field(name).value = value;
      field(name).dispatchEvent(new Event('input'));
      fixture.detectChanges();
    }

    /** Opens the form and waits a turn: a field inside a form takes its first keystroke once the form has registered it. */
    async function openTheForm(): Promise<void> {
      component.startPinSetup();
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
    }

    beforeEach(openTheForm);

    it('states the length a PIN takes under New PIN, and describes the field by it', () => {
      expect(formField('newPin').querySelector('mat-hint')?.textContent?.trim()).toBe('appLock.pinHint|{"length":6}');
      expect(describedBy(field('newPin'))).toEqual(['appLock.pinHint|{"length":6}']);
    });

    it('says the two PINs differ under Confirm PIN once it holds as many digits as the new one', () => {
      type('newPin', '123456');
      type('confirmPin', '123457');

      expect(formField('confirmPin').querySelector('mat-error')?.textContent?.trim()).toBe('appLock.pinMismatch');
      expect(field('confirmPin').getAttribute('aria-invalid')).toBe('true');
      expect(describedBy(field('confirmPin'))).toEqual(['appLock.pinMismatch']);
      expect(savePin().disabled).withContext('Save PIN').toBeTrue();
    });

    it('says the two PINs differ when Confirm PIN is left holding fewer digits than the new one', () => {
      type('newPin', '123456');
      type('confirmPin', '123');
      field('confirmPin').dispatchEvent(new Event('blur'));
      fixture.detectChanges();

      expect(formField('confirmPin').querySelector('mat-error')?.textContent?.trim()).toBe('appLock.pinMismatch');
    });

    it('says nothing of a difference while Confirm PIN is still being typed', () => {
      type('newPin', '123456');
      type('confirmPin', '123');

      expect(formField('confirmPin').querySelector('mat-error')).toBeNull();
      expect(field('confirmPin').getAttribute('aria-invalid')).toBe('false');
    });

    it('says nothing once the two PINs match, and Save PIN is on', () => {
      type('newPin', '123456');
      type('confirmPin', '123456');

      expect(formField('confirmPin').querySelector('mat-error')).toBeNull();
      expect(savePin().disabled).withContext('Save PIN').toBeFalse();
    });
  });

  describe('focus as the PIN form opens and shuts, the button that did it leaving with its branch', () => {
    const root = (): HTMLElement => fixture.nativeElement as HTMLElement;
    const button = (label: string): HTMLButtonElement =>
      Array.from(root().querySelectorAll<HTMLButtonElement>('button')).find(b =>
        (b.textContent ?? '').trim() === label
      ) as HTMLButtonElement;
    const field = (name: 'newPin' | 'confirmPin'): HTMLInputElement =>
      root().querySelector(`input[name="${name}"]`) as HTMLInputElement;

    async function press(label: string): Promise<void> {
      const target = button(label);
      expect(target).withContext(label).toBeTruthy();
      target.focus();
      target.click();
      await fixture.whenStable();
      fixture.detectChanges();
      TestBed.tick();
    }

    function type(name: 'newPin' | 'confirmPin', value: string): void {
      field(name).value = value;
      field(name).dispatchEvent(new Event('input'));
      fixture.detectChanges();
    }

    it('lands in New PIN when Change PIN opens the form', async () => {
      await press('appLock.changePin');

      expect(document.activeElement).toBe(field('newPin'));
    });

    it('lands in New PIN when Set a PIN opens the form on a device with no PIN', async () => {
      method.set('none');
      fixture.detectChanges();

      await press('appLock.setPin');

      expect(document.activeElement).toBe(field('newPin'));
    });

    it('goes back to Change PIN when Cancel shuts the form', async () => {
      await press('appLock.changePin');
      await press('common.cancel');

      expect(document.activeElement).toBe(button('appLock.changePin'));
    });

    it('goes back to Change PIN when Save PIN has saved and shut the form', async () => {
      await press('appLock.changePin');
      type('newPin', '123456');
      type('confirmPin', '123456');
      await press('appLock.savePin');

      expect(appLock.setPin).toHaveBeenCalledOnceWith('123456');
      expect(document.activeElement).toBe(button('appLock.changePin'));
    });

    it('goes to Set a PIN when Remove PIN has taken itself away with the PIN', async () => {
      await press('appLock.removePin');

      expect(button('appLock.removePin')).withContext('Remove PIN').toBeUndefined();
      expect(document.activeElement).toBe(button('appLock.setPin'));
    });

    it('leaves focus on the switch when turning the lock on opens the form, as a change of setting moves nothing', async () => {
      isEnabled.set(false);
      method.set('none');
      fixture.destroy();
      (fixture.nativeElement as HTMLElement).remove();
      fixture = TestBed.createComponent(SecuritySettingsComponent);
      component = fixture.componentInstance;
      fixture.detectChanges();
      const toggle = root().querySelector('mat-slide-toggle:not(.biometric-toggle) button[role="switch"]') as HTMLButtonElement;

      toggle.focus();
      toggle.click();
      await fixture.whenStable();
      fixture.detectChanges();
      TestBed.tick();

      expect(field('newPin')).withContext('the form the switch opened').toBeTruthy();
      expect(document.activeElement).toBe(toggle);
    });
  });

  describe('the PIN form, submitted as Enter in one of its fields submits it', () => {
    const root = (): HTMLElement => fixture.nativeElement as HTMLElement;
    const form = (): HTMLFormElement | null => root().querySelector<HTMLFormElement>('form.pin-setup');
    const button = (label: string): HTMLButtonElement =>
      Array.from(root().querySelectorAll<HTMLButtonElement>('button')).find(b =>
        (b.textContent ?? '').trim() === label
      ) as HTMLButtonElement;
    const field = (name: 'newPin' | 'confirmPin'): HTMLInputElement =>
      root().querySelector(`input[name="${name}"]`) as HTMLInputElement;

    function type(name: 'newPin' | 'confirmPin', value: string): void {
      field(name).value = value;
      field(name).dispatchEvent(new Event('input'));
      fixture.detectChanges();
    }

    async function settle(): Promise<void> {
      await fixture.whenStable();
      fixture.detectChanges();
      TestBed.tick();
    }

    /** The form's own submit event, as the browser sends it for Enter in a field; true when the page kept it from navigating. */
    function sendSubmit(): boolean {
      const target = form();
      if (!target) throw new Error('the PIN fields stand in no form');
      const event = new SubmitEvent('submit', { bubbles: true, cancelable: true, submitter: button('appLock.savePin') });
      target.dispatchEvent(event);
      return event.defaultPrevented;
    }

    /** The browser's own submission of the form, validation and submit event included. */
    function requestSubmit(): void {
      const target = form();
      if (!target) throw new Error('the PIN fields stand in no form');
      target.requestSubmit();
    }

    beforeEach(async () => {
      button('appLock.changePin').click();
      await settle();
    });

    it('holds both fields and both buttons in one form, Save PIN its submit button and Cancel a plain one', () => {
      const pinForm = form();
      expect(pinForm).withContext('the form').not.toBeNull();
      expect(field('newPin').form).withContext("New PIN's form").toBe(pinForm);
      expect(field('confirmPin').form).withContext("Confirm PIN's form").toBe(pinForm);
      expect(button('appLock.savePin').form).withContext("Save PIN's form").toBe(pinForm);
      expect(button('appLock.savePin').type).withContext('Save PIN').toBe('submit');
      expect(button('common.cancel').form).withContext("Cancel's form").toBe(pinForm);
      expect(button('common.cancel').type).withContext('Cancel').toBe('button');
      expect(Array.from(pinForm?.querySelectorAll('button[type="submit"]') ?? []))
        .withContext('the one submit button')
        .toEqual([button('appLock.savePin')]);
    });

    it('saves matching PINs once on the submit event, shuts the form and returns focus to Change PIN', async () => {
      type('newPin', '123456');
      type('confirmPin', '123456');
      field('confirmPin').focus();

      expect(sendSubmit()).withContext('the submit kept from leaving the page').toBeTrue();
      await settle();

      expect(appLock.setPin).toHaveBeenCalledOnceWith('123456');
      expect(form()).withContext('the form, once saved').toBeNull();
      expect(notifications.success).toHaveBeenCalledOnceWith('appLock.pinSaved');
      expect(document.activeElement).toBe(button('appLock.changePin'));
    });

    it("saves matching PINs once on the browser's own submission, shuts the form and returns focus to Change PIN", async () => {
      type('newPin', '123456');
      type('confirmPin', '123456');
      field('newPin').focus();

      requestSubmit();
      await settle();

      expect(appLock.setPin).toHaveBeenCalledOnceWith('123456');
      expect(form()).withContext('the form, once saved').toBeNull();
      expect(document.activeElement).toBe(button('appLock.changePin'));
    });

    const unready: readonly [string, string, string][] = [
      ['a PIN shorter than it takes', '123', '123'],
      ['a new PIN with nothing to confirm it', '123456', ''],
      ['two PINs that differ', '123456', '123457'],
    ];

    for (const [state, newPin, confirmPin] of unready) {
      it(`saves nothing on a submit with ${state}, and leaves the form open with what was typed`, async () => {
        type('newPin', newPin);
        type('confirmPin', confirmPin);
        field('confirmPin').focus();
        expect(button('appLock.savePin').disabled).withContext('precondition: Save PIN is off').toBeTrue();

        expect(sendSubmit()).withContext('the submit kept from leaving the page').toBeTrue();
        await settle();
        requestSubmit();
        await settle();

        expect(appLock.setPin).not.toHaveBeenCalled();
        expect(notifications.success).not.toHaveBeenCalled();
        expect(notifications.error).not.toHaveBeenCalled();
        expect(form()).withContext('the form').not.toBeNull();
        expect(field('newPin').value).toBe(newPin);
        expect(field('confirmPin').value).toBe(confirmPin);
        expect(document.activeElement).withContext('focus stays in the field').toBe(field('confirmPin'));
      });
    }

    it('saves nothing when Cancel is pressed over matching PINs', async () => {
      type('newPin', '123456');
      type('confirmPin', '123456');

      button('common.cancel').click();
      await settle();

      expect(appLock.setPin).not.toHaveBeenCalled();
      expect(form()).withContext('the form, once cancelled').toBeNull();
    });

    it('keeps the form open, with what was typed, when the PIN could not be saved', async () => {
      appLock.setPin.and.resolveTo(false);
      type('newPin', '123456');
      type('confirmPin', '123456');

      requestSubmit();
      await settle();

      expect(appLock.setPin).toHaveBeenCalledOnceWith('123456');
      expect(notifications.error).toHaveBeenCalledOnceWith('appLock.pinSaveFailed');
      expect(form()).withContext('the form').not.toBeNull();
      expect(field('confirmPin').value).toBe('123456');
      expect(field('confirmPin').closest('mat-form-field')?.querySelector('mat-error'))
        .withContext('no mismatch said of two PINs that match')
        .toBeNull();
    });

    it('saves once and says so once when the form is submitted again while the PIN is being saved, Save PIN off meanwhile', async () => {
      let finish: (saved: boolean) => void = () => undefined;
      appLock.setPin.and.returnValue(new Promise<boolean>(resolve => (finish = resolve)));
      type('newPin', '123456');
      type('confirmPin', '123456');

      sendSubmit();
      fixture.detectChanges();
      expect(button('appLock.savePin').disabled).withContext('Save PIN, with the save on its way').toBeTrue();
      sendSubmit();
      requestSubmit();
      finish(true);
      await settle();

      expect(appLock.setPin).toHaveBeenCalledOnceWith('123456');
      expect(notifications.success).toHaveBeenCalledOnceWith('appLock.pinSaved');
      expect(notifications.error).not.toHaveBeenCalled();
      expect(form()).withContext('the form, once saved').toBeNull();
    });

    it('can be submitted again after a PIN that could not be saved', async () => {
      appLock.setPin.and.resolveTo(false);
      type('newPin', '123456');
      type('confirmPin', '123456');
      sendSubmit();
      await settle();
      expect(button('appLock.savePin').disabled).withContext('Save PIN, after the save failed').toBeFalse();

      appLock.setPin.and.resolveTo(true);
      sendSubmit();
      await settle();

      expect(appLock.setPin).toHaveBeenCalledTimes(2);
      expect(notifications.error).toHaveBeenCalledOnceWith('appLock.pinSaveFailed');
      expect(notifications.success).toHaveBeenCalledOnceWith('appLock.pinSaved');
      expect(form()).withContext('the form, once saved').toBeNull();
    });

    it('can be submitted again after a save that threw', async () => {
      appLock.setPin.and.rejectWith(new Error('storage refused'));
      type('newPin', '123456');
      type('confirmPin', '123456');
      await expectAsync(fixture.componentInstance.savePin()).toBeRejected();

      appLock.setPin.and.resolveTo(true);
      sendSubmit();
      await settle();

      expect(appLock.setPin).toHaveBeenCalledTimes(2);
      expect(notifications.success).toHaveBeenCalledOnceWith('appLock.pinSaved');
    });
  });

  describe("the lock notice's glyph, as the text size grows", () => {
    it('draws it in an 18px square at the default text size and 1.3 times it at Extra large, inside the notice it leads', () => {
      method.set('none');
      fixture.detectChanges();
      const notice = (fixture.nativeElement as HTMLElement).querySelector('.lock-warning') as HTMLElement | null;
      const glyph = notice?.querySelector<HTMLElement>('.warning-icon') ?? null;
      expect(glyph).withContext('the notice of a lock with no PIN, and its glyph').not.toBeNull();
      if (!notice || !glyph) return;
      expectGlyphSquare(glyph, 18, 'default text size');

      atExtraLarge(fixture);

      expectGlyphSquare(glyph, 23.4, 'Extra large');
      expectIconHeld(notice, glyph, 'Extra large');
    });
  });

  describe("the switches' names (real template)", () => {
    for (const l of ['en', 'ja', 'tc'] as const) {
      it(`names the lock's switch by the words it shows, in a group named by the section, in ${l}`, async () => {
        const t = catalogTranslator(l, { strict: true });
        fixture.destroy();
        (fixture.nativeElement as HTMLElement).remove();
        translation.t.and.callFake(catalogTranslator(l));
        fixture = TestBed.createComponent(SecuritySettingsComponent);
        fixture.detectChanges();
        const root = fixture.nativeElement as HTMLElement;
        const lock = root.querySelector('mat-slide-toggle:not(.biometric-toggle)') as HTMLElement;
        const control = lock.querySelector('button[role="switch"]') as HTMLButtonElement;
        const shown = lock.querySelector('label')?.textContent?.trim() ?? '';

        expect(shown).withContext('the words beside the switch').toBe(t('appLock.enable'));
        expect(accessibleName(control)).withContext("the switch's name").toBe(t('appLock.enable'));
        expect(holdsShownWords(accessibleName(control), shown, l)).withContext('the name holds the shown words').toBeTrue();
        const group = control.closest('[role="group"]');
        expect(group).withContext('the group the switch stands in').not.toBeNull();
        expect(accessibleName(group!)).withContext("the group's name").toBe(t('appLock.settingsTitle'));

        const biometric = biometricToggleEl()!.querySelector('button[role="switch"]') as HTMLButtonElement;
        expect(accessibleName(biometric))
          .withContext("the biometric switch's name")
          .toBe(t('appLock.useBiometry', { biometry: t('appLock.faceId') }));

        const names = summarizeViolations(await runAxe(root))
          .filter(line => line.startsWith('button-name') || line.startsWith('aria-toggle-field-name'));
        expect(names).withContext('the name rules of the shared pass').toEqual([]);
      });
    }
  });

  describe('a refused save, on the control itself', () => {
    const root = (): HTMLElement => fixture.nativeElement as HTMLElement;
    const lock = (): MatSlideToggle =>
      fixture.debugElement.query(By.css('mat-slide-toggle:not(.biometric-toggle)')).componentInstance as MatSlideToggle;
    const lockButton = (): HTMLButtonElement =>
      root().querySelector<HTMLButtonElement>('mat-slide-toggle:not(.biometric-toggle) button[role="switch"]')!;
    const timeout = (): MatSelect =>
      fixture.debugElement.query(By.directive(MatSelect)).componentInstance as MatSelect;
    const pinForm = (): Element | null => root().querySelector('form.pin-setup');

    const MOMENTS = [
      ['before the page has drawn the pick', false],
      ['once the page has drawn the pick', true],
    ] as const;

    function holdSave(): () => void {
      let refuse: (reason: Error) => void = () => undefined;
      authService.updateUserPreferences.and.returnValue(new Promise<void>((_, reject) => (refuse = reject)));
      return () => refuse(new Error('offline'));
    }

    async function settle(): Promise<void> {
      await new Promise(resolve => setTimeout(resolve));
      fixture.detectChanges();
      await fixture.whenStable();
    }

    function recreate(): void {
      fixture.destroy();
      root().remove();
      fixture = TestBed.createComponent(SecuritySettingsComponent);
      component = fixture.componentInstance;
      fixture.detectChanges();
    }

    for (const [moment, drawn] of MOMENTS) {
      it(`turns the lock's switch back on when the refusal arrives ${moment}`, async () => {
        const refuse = holdSave();

        lockButton().click();
        if (drawn) fixture.detectChanges();
        refuse();
        await settle();

        expect(lock().checked).withContext('the switch').toBeTrue();
        expect(lockButton().getAttribute('aria-checked')).toBe('true');
        expect(component.enabled()).toBeTrue();
        expect(pinForm()).withContext('no PIN form').toBeNull();
      });

      it(`turns the switch back off and opens no PIN form when turning the lock on is refused ${moment}`, async () => {
        isEnabled.set(false);
        method.set('none');
        recreate();
        const refuse = holdSave();

        lockButton().click();
        if (drawn) fixture.detectChanges();
        refuse();
        await settle();

        expect(lock().checked).withContext('the switch').toBeFalse();
        expect(lockButton().getAttribute('aria-checked')).toBe('false');
        expect(component.enabled()).toBeFalse();
        expect(component.isSettingPin()).toBeFalse();
        expect(pinForm()).withContext('no PIN form').toBeNull();
        expect(root().querySelector('.lock-warning')).withContext('no warning of a lock the account never took').toBeNull();
      });

      it(`puts the timeout back to the account's when the refusal arrives ${moment}`, async () => {
        currentUser.set(userWith({ enableAppLock: true, appLockTimeoutMinutes: 5 }));
        recreate();
        const refuse = holdSave();
        const stored = drawn ? 1 : 5;

        timeout().options.find(option => option.value === 15)!._selectViaInteraction();
        if (drawn) {
          fixture.detectChanges();
          currentUser.set(userWith({ enableAppLock: true, appLockTimeoutMinutes: stored }));
        }
        refuse();
        await settle();

        expect(timeout().value).withContext("the select's value").toBe(stored);
        expect(timeout().triggerValue).withContext('the words it shows').toBe(component.timeoutLabel(stored));
        expect(component.timeoutMinutes()).toBe(stored);
      });

      it(`says PIN removed and the failure in one notice, the switch back on, when the refusal arrives ${moment}`, async () => {
        translation.t.and.callFake(catalogTranslator('en', { strict: true }));
        recreate();
        const refuse = holdSave();

        Array.from(root().querySelectorAll<HTMLButtonElement>('.pin-actions button'))
          .find(button => button.textContent?.trim() === 'Remove PIN')!
          .click();
        if (drawn) fixture.detectChanges();
        refuse();
        await settle();

        expect(appLock.clearCredential).toHaveBeenCalledTimes(1);
        expect(notifications.error).toHaveBeenCalledOnceWith(
          `PIN removed. ${saveFailed('Require a PIN')}`, { durationMs: 7000 }
        );
        expect(notifications.success).not.toHaveBeenCalled();
        expect(notifications.info).not.toHaveBeenCalled();
        expect(lock().checked).withContext('the switch').toBeTrue();
        expect(lockButton().getAttribute('aria-checked')).toBe('true');
        expect(component.needsCredential()).toBeTrue();
        expect(root().querySelector('.lock-warning[role="alert"]')?.textContent)
          .toContain(catalogTranslator('en', { strict: true })('appLock.noCredentialWarning'));
      });
    }

    describe('picks made one after the other, their saves out at once', () => {
      function holdEachSave(): { land: () => void; refuse: () => void }[] {
        const saves: { land: () => void; refuse: () => void }[] = [];
        authService.updateUserPreferences.and.callFake(() => new Promise<void>((resolve, reject) => {
          saves.push({ land: resolve, refuse: () => reject(new Error('offline')) });
        }));
        return saves;
      }

      it('leaves the switch on the third flip, which the account then takes, when the first is refused while the third is still out', async () => {
        const saves = holdEachSave();

        lockButton().click();
        fixture.detectChanges();
        lockButton().click();
        fixture.detectChanges();
        lockButton().click();
        fixture.detectChanges();
        expect(saves.length).withContext('saves out').toBe(3);
        expect(lock().checked).withContext('the switch after three flips from on').toBeFalse();

        saves[0].refuse();
        await settle();
        expect(lock().checked).withContext('the switch once the first refusal is in').toBeFalse();
        expect(component.enabled()).toBeFalse();

        isEnabled.set(false);
        saves[2].land();
        await settle();

        expect(lock().checked).withContext('the switch once the third save has landed').toBeFalse();
        expect(lockButton().getAttribute('aria-checked')).toBe('false');
        expect(component.enabled()).toBeFalse();
        expect(notifications.error.calls.count()).withContext('error notices').toBe(1);
      });

      it('opens no PIN form on a device with no PIN when the save of turning the lock on lands after it was turned off again', async () => {
        isEnabled.set(false);
        method.set('none');
        recreate();
        const saves = holdEachSave();

        lockButton().click();
        fixture.detectChanges();
        lockButton().click();
        fixture.detectChanges();
        expect(saves.length).withContext('saves out').toBe(2);

        isEnabled.set(true);
        saves[0].land();
        await settle();

        expect(component.isSettingPin()).withContext('the PIN form, for a lock the switch no longer asks for').toBeFalse();
        expect(pinForm()).withContext('no PIN form').toBeNull();
        expect(lock().checked).withContext('the switch, on the newer flip').toBeFalse();

        isEnabled.set(false);
        saves[1].land();
        await settle();

        expect(pinForm()).withContext('no PIN form once the newer save has landed').toBeNull();
        expect(lock().checked).toBeFalse();
      });

      it('opens the PIN form when the newest flip turned the lock on and its save lands', async () => {
        isEnabled.set(false);
        method.set('none');
        recreate();
        const saves = holdEachSave();

        lockButton().click();
        fixture.detectChanges();
        isEnabled.set(true);
        saves[0].land();
        await settle();

        expect(component.isSettingPin()).toBeTrue();
      });

      const ORDERS = [
        ['while the second is still out, which then lands', 'refused-then-landed', 1],
        ['late, after the second has landed', 'landed-then-refused', 1],
        ['and the second is refused after it', 'both-refused', 5],
      ] as const;

      for (const [when, order, shown] of ORDERS) {
        it(`shows ${shown === 1 ? 'the second timeout, which the account took' : "the account's timeout"} when the first is refused ${when}`, async () => {
          currentUser.set(userWith({ enableAppLock: true, appLockTimeoutMinutes: 5 }));
          recreate();
          const saves = holdEachSave();
          timeout().options.find(option => option.value === 15)!._selectViaInteraction();
          fixture.detectChanges();
          timeout().options.find(option => option.value === 1)!._selectViaInteraction();
          fixture.detectChanges();
          const land = (): void => {
            currentUser.set(userWith({ enableAppLock: true, appLockTimeoutMinutes: 1 }));
            saves[1].land();
          };

          if (order === 'landed-then-refused') land();
          saves[0].refuse();
          await settle();
          expect(timeout().value).withContext('the select once the first refusal is in').toBe(1);
          if (order === 'refused-then-landed') land();
          if (order === 'both-refused') saves[1].refuse();
          await settle();

          expect(timeout().value).withContext("the select's value").toBe(shown);
          expect(timeout().triggerValue).withContext('the words it shows').toBe(component.timeoutLabel(shown));
          expect(component.timeoutMinutes()).toBe(shown);
        });
      }
    });

    it('says only that the PIN is removed when the account takes the change', async () => {
      await component.removePin();

      expect(notifications.success).toHaveBeenCalledOnceWith('appLock.pinRemoved');
      expect(notifications.error).not.toHaveBeenCalled();
    });
  });
});
