import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  OnDestroy,
  OnInit,
  afterNextRender,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';

import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';

import { AnnouncerService } from '../../../core/services/announcer.service';
import { AppLockService } from '../../../core/services/app-lock.service';
import { AuthService } from '../../../core/services/auth.service';
import { PendingDeleteService } from '../../../core/services/pending-delete.service';
import { BiometricAuthService } from '../../../core/services/biometric-auth.service';
import { TranslationService } from '../../../core/services/translation.service';
import { PIN_LENGTH, isValidPin } from '../../../core/utils/pin-hash.utils';
import { TranslatePipe } from '../../../shared/pipes/translate.pipe';
import { FocusContext, focusWhenRendered } from '../../../shared/utils/focus-when-rendered';

@Component({
  selector: 'app-app-lock',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    TranslatePipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './app-lock.component.html',
  styleUrl: './app-lock.component.scss',
})
export class AppLockComponent implements OnInit, OnDestroy {
  private appLock = inject(AppLockService);
  private authService = inject(AuthService);
  private pendingDelete = inject(PendingDeleteService);
  private biometric = inject(BiometricAuthService);
  private translation = inject(TranslationService);
  private router = inject(Router);
  private announcer = inject(AnnouncerService);
  private readonly focus: FocusContext = {
    host: inject<ElementRef<HTMLElement>>(ElementRef).nativeElement,
    injector: inject(Injector),
    destroyRef: inject(DestroyRef),
  };

  readonly pinLength = PIN_LENGTH;

  pin = signal('');
  isChecking = signal(false);
  errorKey = signal<string | null>(null);
  blockedSeconds = signal(0);

  readonly attemptsExhausted = computed(() => this.appLock.attemptsExhausted());
  readonly isBlocked = computed(() => this.blockedSeconds() > 0);
  readonly showBiometricButton = computed(() => this.appLock.method() === 'biometric');
  readonly biometryKey = computed(() =>
    this.biometric.biometry() === 'faceId' ? 'appLock.faceId' : 'appLock.touchId'
  );
  readonly biometryIcon = computed(() =>
    this.biometric.biometry() === 'faceId' ? 'face' : 'fingerprint'
  );

  private countdown?: ReturnType<typeof setInterval>;
  private biometricPrompted = false;

  /**
   * Raises the biometric prompt once, as soon as the screen can use it, with the PIN field beside it
   * as the fallback. The `biometricPrompted` flag keeps the 250 ms countdown and a credentialVersion
   * bump from raising it again, and the `isChecking()` read holds it back until a PIN check in flight
   * releases, since the probe can turn `method()` biometric up to 1.5 s after the screen mounts.
   */
  constructor() {
    // Offers the shortcut as soon as the screen can use it, without waiting
    // for a tap — the PIN field is already there as a fallback. Guarded so a
    // later change-detection pass on this same instance (the 250ms countdown
    // ticking, a credentialVersion bump that leaves method() unchanged) can
    // never re-issue the prompt; only the button's own click does that.
    // Also gated on !isChecking(): the probe behind method() can resolve to
    // 'biometric' up to 1.5s after this screen mounts, which is long enough
    // for a PIN submit() to already be mid-flight on the same isChecking —
    // reading it here re-runs the effect once submit() releases it, instead
    // of racing a second unlock onto the one in progress.
    effect(() => {
      if (this.showBiometricButton() && !this.isChecking() && !this.biometricPrompted) {
        this.biometricPrompted = true;
        void this.promptBiometric();
      }
    });
  }

  /**
   * Starts the countdown, and puts focus in the PIN field once the screen has rendered: it is the
   * screen's one field, so the digits typed on arrival go into it, and Face ID's prompt beside it
   * takes no focus of the page's.
   */
  ngOnInit(): void {
    // Drives the "try again in Ns" copy while the backoff runs.
    this.countdown = setInterval(() => this.followBackoff(), 250);
    focusWhenRendered(this.focus, 'input[name="pin"]', { onlyIfDropped: true });
  }

  /**
   * Reads what is left of the backoff into the line that counts it down. The wait is said once, as
   * it begins, through the announcer: the line is no live region, since one rewritten each second
   * would be read out each second of the wait.
   */
  private followBackoff(): void {
    const seconds = Math.ceil(this.appLock.blockedForMs() / 1000);
    if (seconds > 0 && !this.isBlocked()) {
      this.announcer.announce(this.saidWait(seconds), 'polite');
    }
    if (seconds === 0 && this.isBlocked()) this.refocusAfterWait();
    this.blockedSeconds.set(seconds);
  }

  /**
   * The wait as it is said: its unit in words, since a speech engine reads en's shown "10s" as a
   * plural number, and in the singular for the one second a screen opened late in a wait can meet.
   */
  private saidWait(seconds: number): string {
    return seconds === 1
      ? this.t('appLock.tryAgainInOneSecondAnnounced')
      : this.t('appLock.tryAgainInAnnounced', { seconds });
  }

  /**
   * Hands focus back to the PIN field as a wait ends, unless the reader has put it somewhere since:
   * the wait disabled the field under focus, and the browser left focus on the page. NgModel enables
   * the field in a microtask the render that ends the wait queues, and marks the view for the render
   * after, so the hand-off is armed from a microtask queued after NgModel's and lands in that render.
   */
  private refocusAfterWait(): void {
    if (this.focus.destroyRef.destroyed) return;
    afterNextRender(
      () => {
        void Promise.resolve().then(() =>
          focusWhenRendered(this.focus, 'input[name="pin"]', { onlyIfDropped: true })
        );
      },
      { injector: this.focus.injector }
    );
  }

  ngOnDestroy(): void {
    if (this.countdown) clearInterval(this.countdown);
  }

  get canSubmit(): boolean {
    return isValidPin(this.pin()) && !this.isChecking() && !this.isBlocked();
  }

  async submit(): Promise<void> {
    if (!this.canSubmit) return;

    this.isChecking.set(true);
    this.errorKey.set(null);
    try {
      const unlocked = await this.appLock.unlockWithPin(this.pin());
      if (unlocked) {
        await this.router.navigateByUrl(this.appLock.consumeRedirect());
        return;
      }
      this.pin.set('');
      this.errorKey.set(
        this.appLock.attemptsExhausted() ? 'appLock.tooManyAttempts' : 'appLock.wrongPin'
      );
    } finally {
      this.isChecking.set(false);
    }
  }

  /**
   * Fires from the auto-prompt effect and from the button's own click, and
   * returns at once while a check is in flight: the effect's call does not
   * pass through the button's disabled state, and a second unlock must never
   * overlap one under way.
   * Silent on 'cancelled' and 'unavailable' — the PIN field is already the
   * fallback — because the OS owns biometric lockout, not this screen: a
   * failed or cancelled prompt never touches the PIN input or its attempts.
   */
  async promptBiometric(): Promise<void> {
    // The button disables on isChecking(), but the auto-prompt effect calls
    // this programmatically — guard here too so a PIN check already in
    // flight can never be joined by a second, overlapping unlock attempt.
    if (this.isChecking()) return;
    this.isChecking.set(true);
    try {
      const unlocked = await this.appLock.unlockWithBiometrics(
        this.t('appLock.biometricReason')
      );
      if (unlocked) {
        await this.router.navigateByUrl(this.appLock.consumeRedirect());
        return;
      }

      const outcome = this.appLock.lastBiometricOutcome();
      if (outcome === 'lockedOut') {
        this.errorKey.set('appLock.biometricLockedOut');
      } else if (outcome === 'failed') {
        this.errorKey.set('appLock.biometricFailed');
      }
    } finally {
      this.isChecking.set(false);
    }
  }

  /** biometricLockedOut/biometricFailed interpolate this; every other errorKey ignores it. */
  errorParams(): Record<string, string> {
    return { biometry: this.t(this.biometryKey()) };
  }

  /**
   * Always available: the lock must never become a state the user cannot leave.
   *
   * Clearing the device credential is what makes that true. Neither the stored
   * PIN nor the enableAppLock preference is touched by signing out, so without
   * this the user signs back in and lands straight back here with the same
   * forgotten PIN — and the settings screen that could remove it sits behind
   * the very lock they cannot pass. Recovery has to happen from this screen.
   */
  async signOut(): Promise<void> {
    // Order matters: clearing first means a sign-out that fails still leaves
    // the device recoverable. Navigation runs either way, so a rejected
    // sign-out cannot strand the user on this screen. A transaction delete
    // still inside its Undo window is made real before the sign-out, which
    // waits for it only so long (flushBeforeSignOut), never for good.
    this.appLock.clearCredential();
    await this.pendingDelete.flushBeforeSignOut();
    try {
      await this.authService.signOut();
    } catch (error) {
      console.error('Sign-out from the lock screen failed:', error);
    }
    await this.router.navigate(['/login']);
  }

  t(key: string, params?: Record<string, string | number>): string {
    return this.translation.t(key, params);
  }
}
