import { ComponentFixture, TestBed, discardPeriodicTasks, fakeAsync, flushMicrotasks, tick } from '@angular/core/testing';
import { ChangeDetectionStrategy, Component, NO_ERRORS_SCHEMA, signal } from '@angular/core';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';

import { AppLockComponent } from './app-lock.component';
import { AnnouncerService } from '../../../core/services/announcer.service';
import { AppLockMethod, AppLockService } from '../../../core/services/app-lock.service';
import { AuthService } from '../../../core/services/auth.service';
import { PendingDeleteService } from '../../../core/services/pending-delete.service';
import {
  BiometricAuthService,
  BiometricOutcome,
} from '../../../core/services/biometric-auth.service';
import { TranslationService } from '../../../core/services/translation.service';
import { provideAppRouting } from '../../../core/services/app-title.strategy';
import {
  AUDIT_SCHEMES,
  createTranslationStub,
  expectPageHeadingsInOrder,
  provideNoMotion,
  runAxe,
  summarizeViolations,
  withTheme,
} from '../../../core/services/testing';

describe('AppLockComponent', () => {
  let component: AppLockComponent;
  let fixture: ComponentFixture<AppLockComponent>;
  let appLock: jasmine.SpyObj<AppLockService>;
  let auth: jasmine.SpyObj<AuthService>;
  let pendingDelete: { flushBeforeSignOut: jasmine.Spy };
  let router: jasmine.SpyObj<Router>;
  let biometricAuth: jasmine.SpyObj<BiometricAuthService>;
  let attemptsExhausted: ReturnType<typeof signal<boolean>>;
  let method: ReturnType<typeof signal<AppLockMethod>>;
  let lastBiometricOutcome: ReturnType<typeof signal<BiometricOutcome | null>>;
  let biometry: ReturnType<typeof signal<'faceId' | 'touchId' | 'none'>>;
  let announcer: jasmine.SpyObj<AnnouncerService>;

  beforeEach(async () => {
    announcer = jasmine.createSpyObj<AnnouncerService>('AnnouncerService', ['announce']);
    attemptsExhausted = signal(false);
    method = signal<AppLockMethod>('pin');
    lastBiometricOutcome = signal<BiometricOutcome | null>(null);

    appLock = jasmine.createSpyObj<AppLockService>(
      'AppLockService',
      ['unlockWithPin', 'unlockWithBiometrics', 'consumeRedirect', 'blockedForMs', 'clearCredential'],
      { attemptsExhausted, method, lastBiometricOutcome }
    );
    appLock.unlockWithPin.and.resolveTo(true);
    appLock.unlockWithBiometrics.and.resolveTo(false);
    appLock.consumeRedirect.and.returnValue('/transactions');
    appLock.blockedForMs.and.returnValue(0);

    auth = jasmine.createSpyObj<AuthService>('AuthService', ['signOut']);
    auth.signOut.and.resolveTo(undefined);
    pendingDelete = { flushBeforeSignOut: jasmine.createSpy('flushBeforeSignOut').and.resolveTo(undefined) };

    router = jasmine.createSpyObj<Router>('Router', ['navigate', 'navigateByUrl']);
    router.navigate.and.resolveTo(true);
    router.navigateByUrl.and.resolveTo(true);

    biometry = signal<'faceId' | 'touchId' | 'none'>('faceId');
    biometricAuth = jasmine.createSpyObj<BiometricAuthService>('BiometricAuthService', [], {
      biometry,
    });

    const translation = jasmine.createSpyObj<TranslationService>('TranslationService', ['t']);
    translation.t.and.callFake((key: string, params?: Record<string, string | number>) =>
      params ? `${key}|${JSON.stringify(params)}` : key
    );

    await TestBed.configureTestingModule({
      imports: [AppLockComponent],
      providers: [
        { provide: AppLockService, useValue: appLock },
        { provide: AuthService, useValue: auth },
        { provide: PendingDeleteService, useValue: pendingDelete },
        { provide: BiometricAuthService, useValue: biometricAuth },
        { provide: TranslationService, useValue: translation },
        { provide: Router, useValue: router },
        { provide: AnnouncerService, useValue: announcer },
        provideNoMotion(),
      ],
      schemas: [NO_ERRORS_SCHEMA],
    }).compileComponents();

    fixture = TestBed.createComponent(AppLockComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => {
    fixture.destroy();
  });

  /**
   * fixture.whenStable() waits on NgZone's periodic-timer flag, which the
   * 250ms countdown interval from ngOnInit never clears — it would hang
   * every biometric test for the full Jasmine timeout. The pending
   * unlockWithBiometrics/navigateByUrl chain is flushed by hand instead.
   */
  async function flushBiometricPrompt(): Promise<void> {
    for (let i = 0; i < 5; i++) {
      await Promise.resolve();
    }
  }

  it('creates', () => {
    expect(component).toBeTruthy();
  });

  it('refuses to submit an incomplete PIN', async () => {
    component.pin.set('123');

    expect(component.canSubmit).toBe(false);
    await component.submit();

    expect(appLock.unlockWithPin).not.toHaveBeenCalled();
  });

  it('returns the user to where they were headed on success', async () => {
    component.pin.set('123456');

    await component.submit();

    expect(appLock.unlockWithPin).toHaveBeenCalledWith('123456');
    expect(router.navigateByUrl).toHaveBeenCalledWith('/transactions');
  });

  it('clears the field and reports a wrong PIN', async () => {
    appLock.unlockWithPin.and.resolveTo(false);
    component.pin.set('000000');

    await component.submit();

    expect(component.pin()).toBe('');
    expect(component.errorKey()).toBe('appLock.wrongPin');
    expect(router.navigateByUrl).not.toHaveBeenCalled();
  });

  it('says so once the attempts are used up', async () => {
    appLock.unlockWithPin.and.resolveTo(false);
    attemptsExhausted.set(true);
    component.pin.set('000000');

    await component.submit();

    expect(component.errorKey()).toBe('appLock.tooManyAttempts');
  });

  it('always offers a way out via sign-out', async () => {
    await component.signOut();

    expect(auth.signOut).toHaveBeenCalled();
    expect(router.navigate).toHaveBeenCalledWith(['/login']);
  });

  it('clears the device credential when signing out', async () => {
    await component.signOut();

    expect(appLock.clearCredential).toHaveBeenCalled();
  });

  it('still clears the credential and leaves when sign-out fails', async () => {
    spyOn(console, 'error');
    auth.signOut.and.rejectWith(new Error('offline'));

    await component.signOut();

    expect(appLock.clearCredential).toHaveBeenCalled();
    expect(router.navigate).toHaveBeenCalledWith(['/login']);
  });

  it('signs out only once a waiting transaction delete is made real and has settled', async () => {
    let settled!: () => void;
    pendingDelete.flushBeforeSignOut.and.returnValue(new Promise<void>(resolve => (settled = resolve)));

    const done = component.signOut();
    for (let i = 0; i < 5; i++) await Promise.resolve();
    expect(appLock.clearCredential).withContext('cleared first, whatever follows').toHaveBeenCalled();
    expect(pendingDelete.flushBeforeSignOut).toHaveBeenCalledTimes(1);
    expect(auth.signOut).withContext('while the delete settles').not.toHaveBeenCalled();
    expect(router.navigate).not.toHaveBeenCalled();

    settled();
    await done;
    expect(auth.signOut).toHaveBeenCalledTimes(1);
    expect(router.navigate).toHaveBeenCalledWith(['/login']);
  });

  describe("the PIN field as the screen opens, the screen's one field (real template)", () => {
    /** Opens the screen afresh and lets its first render settle. */
    function openAfresh(): HTMLInputElement {
      fixture.destroy();
      fixture = TestBed.createComponent(AppLockComponent);
      component = fixture.componentInstance;
      fixture.detectChanges();
      TestBed.tick();
      return (fixture.nativeElement as HTMLElement).querySelector('input[name="pin"]') as HTMLInputElement;
    }

    it('has focus, so the digits typed on arrival go into it', () => {
      const field = openAfresh();

      expect(document.activeElement).withContext('focus once the screen has rendered').toBe(field);
    });

    it('has focus with Face ID offered beside it too, the prompt not taking it', async () => {
      method.set('biometric');
      const field = openAfresh();
      await flushBiometricPrompt();

      expect(appLock.unlockWithBiometrics).withContext('the prompt, offered on its own').toHaveBeenCalledTimes(1);
      expect(document.activeElement).withContext('focus once the screen has rendered').toBe(field);
    });
  });

  describe('the screen\'s edges on a device with a notch and a home indicator (real styles, #621)', () => {
    const screen = (): HTMLElement => (fixture.nativeElement as HTMLElement).querySelector('.app-lock') as HTMLElement;
    const padding = (side: 'Top' | 'Right' | 'Bottom' | 'Left'): number =>
      parseFloat(getComputedStyle(screen())[`padding${side}` as 'paddingTop']);

    it('pads each edge by the larger of its 24px gutter and that edge\'s inset, never their sum', () => {
      const host = fixture.nativeElement as HTMLElement;
      host.style.setProperty('--safe-top', '59px');
      host.style.setProperty('--safe-bottom', '34px');
      host.style.setProperty('--safe-left', '8px');
      host.style.setProperty('--safe-right', '0px');

      expect(padding('Top')).withContext('under a 59px notch').toBeCloseTo(59, 0);
      expect(padding('Bottom')).withContext('over a 34px home indicator').toBeCloseTo(34, 0);
      expect(padding('Left')).withContext('an 8px inset, inside the gutter').toBeCloseTo(24, 0);
      expect(padding('Right')).withContext('no inset').toBeCloseTo(24, 0);
    });

    it('keeps its card clear of the insets: the card\'s top stands below the notch', () => {
      const host = fixture.nativeElement as HTMLElement;
      host.style.setProperty('--safe-top', '400px');
      host.style.setProperty('--safe-bottom', '0px');
      host.style.setProperty('--safe-left', '0px');
      host.style.setProperty('--safe-right', '0px');

      const card = host.querySelector('.lock-card') as HTMLElement;
      expect(card.getBoundingClientRect().top - screen().getBoundingClientRect().top)
        .withContext('the card\'s top, px below the screen\'s, under a 400px inset')
        .toBeGreaterThanOrEqual(400);
    });
  });

  describe('axe over the screen, which no walkthrough reaches (real template, #621)', () => {
    const EIGHT_AXE_PASSES_TIMEOUT_MS = 40_000;
    const host = (): HTMLElement => fixture.nativeElement as HTMLElement;

    it('finds nothing as it opens, with Face ID offered, after a wrong PIN and during the wait, in both schemes', async () => {
      const states: readonly (readonly [state: string, drawn: string, enter: () => Promise<void> | void])[] = [
        ['as it opens', 'input[name="pin"]', () => undefined],
        ['with Face ID offered', 'button.biometric-button', async () => {
          method.set('biometric');
          fixture.detectChanges();
          await flushBiometricPrompt();
        }],
        ['after a wrong PIN', '.lock-error', async () => {
          appLock.unlockWithPin.and.resolveTo(false);
          component.pin.set('000000');
          await component.submit();
        }],
        ['during the wait', '.lock-blocked', () => {
          appLock.blockedForMs.and.returnValue(8_000);
          component.blockedSeconds.set(8);
        }],
      ];

      for (const [state, drawn, enter] of states) {
        await enter();
        fixture.detectChanges();
        expect(host().querySelector(drawn)).withContext(`the lock screen ${state} draws ${drawn}`).not.toBeNull();
        for (const scheme of AUDIT_SCHEMES) {
          await withTheme(scheme, async () => {
            const results = await runAxe(host());
            expect(results.passes.map(rule => rule.id))
              .withContext(`the rules axe scored on the lock screen ${state} in the ${scheme} scheme hold its buttons' names`)
              .toContain('button-name');
            expect(summarizeViolations(results))
              .withContext(`axe-core (wcag2a, wcag2aa) violations on the lock screen ${state} in the ${scheme} scheme`)
              .toEqual([]);
          });
        }
      }
      await expectPageHeadingsInOrder(host(), 'the lock screen');
    }, EIGHT_AXE_PASSES_TIMEOUT_MS);
  });

  it('blocks submission while throttled', () => {
    appLock.blockedForMs.and.returnValue(8_000);
    component.pin.set('123456');
    component.blockedSeconds.set(8);

    expect(component.isBlocked()).toBe(true);
    expect(component.canSubmit).toBe(false);
  });

  describe('the wait after a wrong PIN, on the fake clock, each case opening the screen afresh so its countdown runs there (real template)', () => {
    /** What the service says is left of the wait, in milliseconds. */
    let remaining: number;
    const host = () => fixture.nativeElement as HTMLElement;
    const pinField = () => host().querySelector('input[name="pin"]') as HTMLInputElement;
    const waitWords = (seconds: number) => `appLock.tryAgainIn|{"seconds":${seconds}}`;
    /** The wait as it is said: its unit in words, where en's shown "10s" is read aloud as a plural number. */
    const saidWords = (seconds: number) => `appLock.tryAgainInAnnounced|{"seconds":${seconds}}`;

    beforeEach(() => {
      remaining = 0;
      appLock.blockedForMs.and.callFake(() => remaining);
    });

    /**
     * Opens the screen inside the fake clock, so its countdown's interval runs on it. The form takes
     * its field's control in a microtask, and the field answers no typing before that.
     */
    function openOnTheFakeClock(): void {
      fixture.destroy();
      fixture = TestBed.createComponent(AppLockComponent);
      component = fixture.componentInstance;
      fixture.detectChanges();
      flushMicrotasks();
      TestBed.tick();
    }

    /** Closes the screen inside the fake clock, which clears its countdown's interval there. */
    function closeOnTheFakeClock(): void {
      fixture.destroy();
      discardPeriodicTasks();
    }

    /** Types a wrong PIN into the field, which takes focus, and submits it as Enter there does; the service answers with a wait of `ms`. */
    function enterWrongPin(ms: number): void {
      appLock.unlockWithPin.and.callFake(async () => {
        remaining = ms;
        return false;
      });
      const field = pinField();
      field.focus();
      field.value = '000000';
      field.dispatchEvent(new Event('input'));
      (field.form as HTMLFormElement).requestSubmit();
      flushMicrotasks();
      fixture.detectChanges();
      TestBed.tick();
    }

    /** Lets `ms` of the wait pass a countdown step at a time, rendering after each and then calling `onStep`. */
    function waitFor(ms: number, onStep: () => void = () => undefined): void {
      for (let passed = 0; passed < ms; passed += 250) {
        remaining = Math.max(0, remaining - 250);
        tick(250);
        fixture.detectChanges();
        TestBed.tick();
        onStep();
      }
    }

    /**
     * What a screen reader is given while `listen` is called: each new text a live region in the
     * screen takes, and each message handed to the announcer, in the order they came.
     */
    function hearing(): { listen: () => void; heard: string[] } {
      const last = new Map<Element, string>();
      const heard: string[] = [];
      let announced = 0;
      const listen = () => {
        const regions = host().querySelectorAll('[role="status"], [role="alert"], [role="log"], [aria-live]:not([aria-live="off"]), output');
        for (const region of Array.from(regions)) {
          const text = (region.textContent ?? '').trim();
          if (text && text !== last.get(region)) heard.push(text);
          last.set(region, text);
        }
        const calls = announcer.announce.calls.all().slice(announced);
        announced += calls.length;
        heard.push(...calls.map(call => call.args[0]));
      };
      return { listen, heard };
    }

    it('says the wait once, as a wrong PIN starts it, and not each second its line counts down', fakeAsync(() => {
      openOnTheFakeClock();
      const { listen, heard } = hearing();
      const shown: string[] = [];
      listen();

      enterWrongPin(10_000);
      listen();
      waitFor(10_000, () => {
        listen();
        const line = host().querySelector('.lock-blocked')?.textContent?.trim();
        if (line && line !== shown[shown.length - 1]) shown.push(line);
      });

      expect(heard.filter(words => words.startsWith('appLock.tryAgainIn')))
        .withContext('the wait, as a screen reader is given it over its ten seconds')
        .toEqual([saidWords(10)]);
      expect(heard.filter(words => words.startsWith('appLock.wrongPin')).length)
        .withContext('the wrong PIN, said once as before')
        .toBe(1);
      expect(shown)
        .withContext("the wait's line on screen, which still counts down a second at a time")
        .toEqual([10, 9, 8, 7, 6, 5, 4, 3, 2, 1].map(waitWords));
      expect(host().querySelector('.lock-blocked')).withContext('the line, once the wait is over').toBeNull();
      closeOnTheFakeClock();
    }));

    it('says a second wait once too, as the next wrong PIN starts it', fakeAsync(() => {
      openOnTheFakeClock();
      const { listen, heard } = hearing();
      enterWrongPin(5_000);
      waitFor(5_000, listen);
      enterWrongPin(10_000);
      waitFor(10_000, listen);

      expect(heard.filter(words => words.startsWith('appLock.tryAgainIn')))
        .withContext('each wait, as a screen reader is given it')
        .toEqual([saidWords(5), saidWords(10)]);
      closeOnTheFakeClock();
    }));

    it('says a wait the screen opens on with a second left in the singular, its unit in words', fakeAsync(() => {
      remaining = 800;
      openOnTheFakeClock();
      const { listen, heard } = hearing();
      waitFor(1_000, listen);

      expect(heard.filter(words => words.startsWith('appLock.tryAgainIn')))
        .withContext('the last second of a wait, as a screen reader is given it')
        .toEqual(['appLock.tryAgainInOneSecondAnnounced']);
      closeOnTheFakeClock();
    }));
  });

  describe('focus as the wait after a wrong PIN ends, on the real clock, where the browser takes focus from a disabled field in a task of its own (real template)', () => {
    /** When the service's wait ends, by `Date.now()`. */
    let until: number;
    const host = () => fixture.nativeElement as HTMLElement;
    const pinField = () => host().querySelector('input[name="pin"]') as HTMLInputElement;

    beforeEach(() => {
      until = 0;
      appLock.blockedForMs.and.callFake(() => Math.max(0, until - Date.now()));
    });

    /** Lets `ms` pass in real tasks, rendering after each as the app does after its countdown's. */
    async function letPass(ms: number): Promise<void> {
      const end = Date.now() + ms;
      do {
        await new Promise(resolve => setTimeout(resolve, 25));
        fixture.detectChanges();
        TestBed.tick();
      } while (Date.now() < end);
    }

    /** Types a wrong PIN into the field, which takes focus, and submits it as Enter there does; the service answers with a wait of `ms`. */
    async function enterWrongPin(ms: number): Promise<void> {
      appLock.unlockWithPin.and.callFake(async () => {
        until = Date.now() + ms;
        return false;
      });
      const field = pinField();
      field.focus();
      field.value = '000000';
      field.dispatchEvent(new Event('input'));
      (field.form as HTMLFormElement).requestSubmit();
      await letPass(0);
    }

    it('hands focus back to the PIN field as the wait ends, the wait having taken it from the disabled field', async () => {
      await letPass(0);
      await enterWrongPin(1_000);
      await letPass(500);
      expect(pinField().disabled).withContext('the field, while the wait runs').toBeTrue();
      expect(document.activeElement).withContext('focus, while the wait runs').toBe(document.body);

      await letPass(1_000);

      expect(pinField().disabled).withContext('the field, once the wait is over').toBeFalse();
      expect(document.activeElement).withContext('focus, once the wait is over, so the next PIN is typed at once').toBe(pinField());
    });

    it('leaves focus on Sign out instead, where the reader put it during the wait', async () => {
      await letPass(0);
      await enterWrongPin(1_000);
      await letPass(500);
      const signOut = host().querySelector('button.signout-button') as HTMLButtonElement;
      signOut.focus();

      await letPass(1_000);

      expect(pinField().disabled).withContext('the field, once the wait is over').toBeFalse();
      expect(document.activeElement).withContext('focus, once the wait is over').toBe(signOut);
    });
  });

  describe('biometric unlock', () => {
    it('offers no biometric button and prompts nothing when the method is pin', () => {
      expect(fixture.nativeElement.querySelector('button.biometric-button')).toBeNull();
      expect(appLock.unlockWithBiometrics).not.toHaveBeenCalled();
    });

    it('renders a labelled button with the Face ID icon when the method is biometric', async () => {
      method.set('biometric');

      fixture.detectChanges();
      await flushBiometricPrompt();

      const button = fixture.nativeElement.querySelector('button.biometric-button');
      expect(button).not.toBeNull();
      expect(button.textContent).toContain(
        'appLock.unlockWithBiometry|{"biometry":"appLock.faceId"}'
      );
      expect(button.querySelector('mat-icon').textContent.trim()).toBe('face');
    });

    it('shows the fingerprint icon and Touch ID label when biometry is touchId', async () => {
      biometry.set('touchId');
      method.set('biometric');

      fixture.detectChanges();
      await flushBiometricPrompt();

      const button = fixture.nativeElement.querySelector('button.biometric-button');
      expect(button.textContent).toContain(
        'appLock.unlockWithBiometry|{"biometry":"appLock.touchId"}'
      );
      expect(button.querySelector('mat-icon').textContent.trim()).toBe('fingerprint');
    });

    it('prompts once on its own and navigates to the consumed redirect on success', async () => {
      appLock.unlockWithBiometrics.and.resolveTo(true);
      method.set('biometric');

      fixture.detectChanges();
      await flushBiometricPrompt();

      expect(appLock.unlockWithBiometrics).toHaveBeenCalledWith('appLock.biometricReason');
      expect(router.navigateByUrl).toHaveBeenCalledWith('/transactions');
    });

    it('does not auto-prompt a second time on the same instance', async () => {
      method.set('biometric');
      fixture.detectChanges();
      await flushBiometricPrompt();
      expect(appLock.unlockWithBiometrics).toHaveBeenCalledTimes(1);

      method.set('pin');
      fixture.detectChanges();
      method.set('biometric');
      fixture.detectChanges();
      await flushBiometricPrompt();

      expect(appLock.unlockWithBiometrics).toHaveBeenCalledTimes(1);
    });

    it('defers the auto-prompt while a pin submit is in flight, then prompts once it releases', async () => {
      let resolvePin!: (unlocked: boolean) => void;
      appLock.unlockWithPin.and.returnValue(
        new Promise<boolean>((resolve) => {
          resolvePin = resolve;
        })
      );
      component.pin.set('123456');
      const submitDone = component.submit();

      method.set('biometric');
      fixture.detectChanges();
      await flushBiometricPrompt();

      expect(appLock.unlockWithBiometrics).not.toHaveBeenCalled();

      resolvePin(false);
      await submitDone;
      fixture.detectChanges();
      await flushBiometricPrompt();

      expect(appLock.unlockWithBiometrics).toHaveBeenCalledTimes(1);
    });

    it('prompts again when the button is clicked', async () => {
      method.set('biometric');
      fixture.detectChanges();
      await flushBiometricPrompt();
      fixture.detectChanges();
      appLock.unlockWithBiometrics.calls.reset();

      fixture.nativeElement.querySelector('button.biometric-button').click();
      await flushBiometricPrompt();

      expect(appLock.unlockWithBiometrics).toHaveBeenCalledTimes(1);
    });

    it('shows no error and leaves the PIN field enabled when the prompt is cancelled', async () => {
      lastBiometricOutcome.set('cancelled');
      appLock.unlockWithBiometrics.and.resolveTo(false);
      method.set('biometric');

      fixture.detectChanges();
      await flushBiometricPrompt();

      expect(component.errorKey()).toBeNull();
      const pinInput = fixture.nativeElement.querySelector('input[name="pin"]');
      expect(pinInput.disabled).toBe(false);
    });

    it('renders the locked-out copy when the outcome is lockedOut', async () => {
      lastBiometricOutcome.set('lockedOut');
      appLock.unlockWithBiometrics.and.resolveTo(false);
      method.set('biometric');

      fixture.detectChanges();
      await flushBiometricPrompt();

      expect(component.errorKey()).toBe('appLock.biometricLockedOut');
    });

    it('renders the failed copy when the outcome is failed', async () => {
      lastBiometricOutcome.set('failed');
      appLock.unlockWithBiometrics.and.resolveTo(false);
      method.set('biometric');

      fixture.detectChanges();
      await flushBiometricPrompt();

      expect(component.errorKey()).toBe('appLock.biometricFailed');
    });

    it('leaves the PIN path untouched when the outcome is unavailable', async () => {
      lastBiometricOutcome.set('unavailable');
      appLock.unlockWithBiometrics.and.resolveTo(false);
      method.set('biometric');

      fixture.detectChanges();
      await flushBiometricPrompt();

      expect(component.errorKey()).toBeNull();
      expect(component.pin()).toBe('');
    });
  });
});

@Component({
  selector: 'app-lock-arrival-page',
  standalone: true,
  template: '<h1 class="page-title" tabindex="-1">Budgets</h1>',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class ShellPageStub {}

describe('AppLockComponent arrived at through the router, with the page arrival running', () => {
  let harness: RouterTestingHarness;
  let announcer: jasmine.SpyObj<AnnouncerService>;

  /** Moves to `url` and lets the render after it run its after-render hooks; no whenStable, which the countdown's interval would hold. */
  async function open(url: string): Promise<void> {
    await harness.navigateByUrl(url);
    harness.fixture.detectChanges();
    TestBed.tick();
  }

  beforeEach(async () => {
    announcer = jasmine.createSpyObj<AnnouncerService>('AnnouncerService', ['announce']);
    const appLock = jasmine.createSpyObj<AppLockService>(
      'AppLockService',
      ['unlockWithPin', 'unlockWithBiometrics', 'consumeRedirect', 'blockedForMs', 'clearCredential'],
      {
        attemptsExhausted: signal(false),
        method: signal<AppLockMethod>('pin'),
        lastBiometricOutcome: signal<BiometricOutcome | null>(null),
      }
    );
    appLock.blockedForMs.and.returnValue(0);

    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'budgets', title: 'budget.title', component: ShellPageStub },
          { path: 'lock', title: 'appLock.title', component: AppLockComponent },
        ]),
        provideAppRouting(),
        { provide: AppLockService, useValue: appLock },
        { provide: AuthService, useValue: jasmine.createSpyObj<AuthService>('AuthService', ['signOut']) },
        { provide: PendingDeleteService, useValue: { flushBeforeSignOut: jasmine.createSpy('flushBeforeSignOut') } },
        {
          provide: BiometricAuthService,
          useValue: jasmine.createSpyObj<BiometricAuthService>('BiometricAuthService', [], { biometry: signal('none') }),
        },
        { provide: TranslationService, useValue: createTranslationStub() },
        { provide: AnnouncerService, useValue: announcer },
        provideNoMotion(),
      ],
    });
    harness = await RouterTestingHarness.create();
  });

  it('keeps focus in the PIN field, the screen named and no heading taking it', async () => {
    await open('/budgets');
    (document.querySelector('h1.page-title') as HTMLElement).focus();

    await open('/lock');

    expect(announcer.announce).toHaveBeenCalledWith('appLock.title', 'polite', 'queue');
    expect(document.activeElement).toBe(document.querySelector('input[name="pin"]'));
  });
});
