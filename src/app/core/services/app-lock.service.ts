import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { Router } from '@angular/router';

import { AuthService } from './auth.service';
import { BiometricAuthService, BiometricOutcome } from './biometric-auth.service';
import {
  APP_LOCK_STORAGE_PREFIX,
  MAX_PIN_ATTEMPTS,
  clearAttemptState,
  clearBiometricOptIn,
  clearPinRecord,
  readAttemptState,
  readBiometricOptIn,
  readPinRecord,
  shouldRelock,
  unlockBackoffMs,
  writeAttemptState,
  writeBiometricOptIn,
  writePinRecord
} from '../utils/app-lock.utils';
import { isLostShareArrival, lostShareNoted, noteLostShare } from '../utils/lost-share.utils';
import { safeAppRoute } from '../utils/notification-route.utils';
import { derivePinRecord, verifyPin } from '../utils/pin-hash.utils';
import { appLockEnabled, effectiveAppLockTimeoutMinutes } from '../../models';

/**
 * How this device can satisfy the lock: a biometric prompt when the device
 * offers one and the account has opted in, the PBKDF2 PIN otherwise, or
 * 'none' when this device has no PIN at all.
 */
export type AppLockMethod = 'biometric' | 'pin' | 'none';

const DEFAULT_REDIRECT = '/dashboard';

/**
 * Gates the app behind a device credential when the account asks for one.
 *
 * The unlocked timestamp lives in memory and starts null, so a cold start is
 * locked by construction — there is no separate "locked" flag to keep in sync,
 * and nothing an attacker could edit on disk to widen the grace window.
 */
@Injectable({ providedIn: 'root' })
export class AppLockService {
  private auth = inject(AuthService);
  private router = inject(Router);
  private biometric = inject(BiometricAuthService);

  private credentialVersion = signal(0);
  private unlockedAt = signal<number | null>(null);
  private failed = signal(0);
  private blockedUntil = signal(0);
  private lastOutcome = signal<BiometricOutcome | null>(null);

  private backgroundedAt: number | null = null;
  private redirectUrl: string | null = null;
  private lifecycleAttached = false;
  /** `profileDegraded` as the stand-down effect last saw it, to tell it settling. */
  private wasDegraded = false;
  /** The profile settled while a navigation was under way; decided when it ends. */
  private standDownPending = false;

  readonly failedAttempts = this.failed.asReadonly();
  readonly attemptsExhausted = computed(() => this.failed() >= MAX_PIN_ATTEMPTS);
  /** The most recent biometric prompt result, so the lock screen can word a lockout. */
  readonly lastBiometricOutcome = this.lastOutcome.asReadonly();

  readonly isEnabled = computed(() => appLockEnabled(this.auth.currentUser()?.preferences));
  readonly timeoutMinutes = computed(() =>
    effectiveAppLockTimeoutMinutes(this.auth.currentUser()?.preferences)
  );

  /**
   * 'none' means the account wants a lock but this device has no credential to
   * satisfy it. The app then stays open and settings shows a warning: failing
   * closed would strand the user with nothing to unlock with.
   */
  readonly method = computed<AppLockMethod>(() => {
    this.credentialVersion();
    const userId = this.auth.userId();
    if (!userId || !readPinRecord(userId)) return 'none';
    if (readBiometricOptIn(userId) && this.biometric.available()) return 'biometric';
    return 'pin';
  });

  /**
   * A profile that could not be read (`AuthService.profileDegraded`) is the
   * in-memory fallback, which never names a lock, so nobody knows whether the
   * account asked for one: it is treated as asked, until the real profile
   * arrives to say. The device rule is unchanged — with no PIN here there is
   * nothing to unlock with, and the app stays open as it does for a loaded
   * profile. `isEnabled` keeps reporting only what the account asked for.
   */
  readonly canEngage = computed(
    () => (this.isEnabled() || this.auth.profileDegraded()) && this.method() !== 'none'
  );
  readonly isLocked = computed(() => this.canEngage() && this.unlockedAt() === null);

  /**
   * On each account change the unlocked state starts over and the throttle is
   * read back from that account's stored attempts rather than reset, so a
   * reload cannot clear it; the remembered biometric outcome has no stored
   * record and is cleared.
   *
   * The lock screen is a history entry of its own over the page it covers,
   * so Back from it reaches that page and the guard remembers it again. A
   * lost share is the exception, by the guard's own rule: from its arrival
   * until it is said, the lock screen takes the place of the entry it
   * covers, whose address would say the share was lost a second time on
   * Back. An arrival overtaken here never reaches its guard, so it is noted
   * here as the guard notes one it turns away.
   */
  constructor() {
    effect(() => {
      if (!this.isLocked()) return;
      const url = this.relockTarget();
      if (url.startsWith('/lock') || url.startsWith('/login')) return;
      this.rememberRedirect(url);
      const lost = isLostShareArrival(this.router.parseUrl(url).queryParamMap);
      if (lost) noteLostShare(untracked(() => this.auth.userId()));
      if (lost || lostShareNoted()) {
        void this.router.navigate(['/lock'], { replaceUrl: true });
      } else {
        void this.router.navigate(['/lock']);
      }
    });

    effect(() => {
      const degraded = this.auth.profileDegraded();
      if (this.wasDegraded && !degraded) this.standDownPending = true;
      this.wasDegraded = degraded;
      if (!this.standDownPending || this.router.currentNavigation()) return;
      this.standDownPending = false;
      untracked(() => {
        if (this.isEnabled() || this.isLocked() || !this.auth.userId()) return;
        if (!this.router.url.startsWith('/lock')) return;
        void this.router.navigateByUrl(this.consumeRedirect());
      });
    });

    effect(() => {
      const userId = this.auth.userId();
      this.unlockedAt.set(null);
      this.lastOutcome.set(null);

      const attempts = userId ? readAttemptState(userId) : { failed: 0, blockedUntil: 0 };
      this.failed.set(attempts.failed);
      this.blockedUntil.set(attempts.blockedUntil);
    });
  }

  /**
   * Attach lifecycle listeners and kick off the biometric probe: fired and
   * forgotten from the app initializer — the lock state is settled
   * synchronously, and the probe races its own deadline rather than being
   * allowed to delay the first guarded navigation.
   */
  init(): void {
    this.attachLifecycle();
    void this.biometric.detectAvailability();
  }

  private attachLifecycle(): void {
    if (this.lifecycleAttached || typeof document === 'undefined') return;
    this.lifecycleAttached = true;

    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        this.onBackground();
      } else {
        this.onForeground();
      }
    });

    if (typeof window === 'undefined') return;

    window.addEventListener('storage', event => {
      if (event.key === null || event.key.startsWith(APP_LOCK_STORAGE_PREFIX)) {
        this.credentialVersion.update(v => v + 1);
      }
    });
  }

  private onBackground(): void {
    this.backgroundedAt = Date.now();
  }

  private onForeground(): void {
    if (shouldRelock(this.backgroundedAt, Date.now(), this.timeoutMinutes())) {
      this.lockNow();
    }
    this.backgroundedAt = null;
  }

  lockNow(): void {
    this.unlockedAt.set(null);
    this.lastOutcome.set(null);
  }

  private markUnlocked(): void {
    this.unlockedAt.set(Date.now());
    this.failed.set(0);
    this.blockedUntil.set(0);

    const userId = this.auth.userId();
    if (userId) clearAttemptState(userId);
  }

  /** Remaining backoff in milliseconds, for the lock screen countdown. */
  blockedForMs(): number {
    return Math.max(0, this.blockedUntil() - Date.now());
  }

  async unlockWithPin(pin: string): Promise<boolean> {
    if (this.blockedForMs() > 0) return false;

    const userId = this.auth.userId();
    if (!userId) return false;

    const record = readPinRecord(userId);
    if (!record) return false;

    if (await verifyPin(pin, record)) {
      this.markUnlocked();
      return true;
    }

    const attempts = this.failed() + 1;
    const blockedUntil = Date.now() + unlockBackoffMs(attempts);
    this.failed.set(attempts);
    this.blockedUntil.set(blockedUntil);
    writeAttemptState(userId, { failed: attempts, blockedUntil });
    return false;
  }

  /**
   * A cancelled or failed prompt is not a wrong PIN attempt — the OS owns
   * biometric lockout — so this never touches `failedAttempts` or the
   * backoff, only the PIN path does.
   */
  async unlockWithBiometrics(reason: string): Promise<boolean> {
    if (this.method() !== 'biometric') return false;

    const outcome = await this.biometric.authenticate(reason);
    this.lastOutcome.set(outcome);

    if (outcome !== 'success') return false;

    this.markUnlocked();
    return true;
  }

  /** Store a new PIN for this device. False when storage refused the write. */
  async setPin(pin: string): Promise<boolean> {
    const userId = this.auth.userId();
    if (!userId) return false;

    const record = await derivePinRecord(pin);
    if (!writePinRecord(userId, record)) return false;

    this.credentialVersion.update(v => v + 1);
    this.markUnlocked();
    return true;
  }

  clearCredential(): void {
    const userId = this.auth.userId();
    if (userId) {
      clearPinRecord(userId);
      clearAttemptState(userId);
      clearBiometricOptIn(userId);
    }
    this.failed.set(0);
    this.blockedUntil.set(0);
    this.credentialVersion.update(v => v + 1);
  }

  /** Opt this device's PIN in or out of the biometric shortcut. */
  setBiometricOptIn(on: boolean): void {
    const userId = this.auth.userId();
    if (userId) writeBiometricOptIn(userId, on);
    this.credentialVersion.update(v => v + 1);
  }

  /**
   * Where the person was headed when the lock engaged. A navigation that has
   * not committed yet (a tap arriving as the app relocks) leaves `router.url`
   * on the page it started from, and /lock would cancel it: its target is
   * what to come back to. Read untracked, so only a lock transition runs the
   * effect, never a navigation starting or ending.
   */
  private relockTarget(): string {
    const pending = untracked(() => this.router.currentNavigation())?.extractedUrl;
    const target = pending ? safeAppRoute(this.router.serializeUrl(pending)) : null;
    return target ?? this.router.url;
  }

  rememberRedirect(url: string): void {
    this.redirectUrl = url;
  }

  consumeRedirect(): string {
    const url = this.redirectUrl ?? DEFAULT_REDIRECT;
    this.redirectUrl = null;
    return url.startsWith('/lock') ? DEFAULT_REDIRECT : url;
  }
}
