import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, Injector, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';

import { MatButtonModule } from '@angular/material/button';
import { ErrorStateMatcher } from '@angular/material/core';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectChange, MatSelectModule } from '@angular/material/select';
import { MatSlideToggleChange, MatSlideToggleModule } from '@angular/material/slide-toggle';

import { AppLockService } from '../../../core/services/app-lock.service';
import { AuthService } from '../../../core/services/auth.service';
import { BiometricAuthService } from '../../../core/services/biometric-auth.service';
import { FailedSaveWordsService } from '../../../core/services/failed-save-words.service';
import {
  NOTICE_MS_PER_EXTRA_SENTENCE, NOTIFICATION_DURATION_MS, NotificationService,
} from '../../../core/services/notification.service';
import { TranslationService } from '../../../core/services/translation.service';
import { countSentences, joinSentences } from '../../../core/utils/import-review.utils';
import { PIN_LENGTH, isValidPin } from '../../../core/utils/pin-hash.utils';
import { APP_LOCK_TIMEOUT_MINUTES, effectiveAppLockTimeoutMinutes } from '../../../models';
import { TranslatePipe } from '../../../shared/pipes/translate.pipe';
import { FocusContext, focusWhenRendered } from '../../../shared/utils/focus-when-rendered';
import { NewestPick } from '../../../core/utils/newest-pick.utils';
import { saveFailedNotice } from '../../../core/utils/save-failed.utils';

@Component({
  selector: 'app-security-settings',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatSelectModule,
    MatSlideToggleModule,
    TranslatePipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './security-settings.component.html',
  styleUrl: './security-settings.component.scss',
})
export class SecuritySettingsComponent {
  private appLock = inject(AppLockService);
  private authService = inject(AuthService);
  private biometric = inject(BiometricAuthService);
  private notifications = inject(NotificationService);
  private failedSave = inject(FailedSaveWordsService);
  private translation = inject(TranslationService);

  /** Which flip of the switch, and which pick of the timeout, is its newest. */
  private readonly picks = new NewestPick<'enabled' | 'timeout'>();
  private readonly focus: FocusContext = {
    host: inject<ElementRef<HTMLElement>>(ElementRef).nativeElement,
    injector: inject(Injector),
    destroyRef: inject(DestroyRef),
  };

  readonly pinLength = PIN_LENGTH;
  readonly timeoutOptions = APP_LOCK_TIMEOUT_MINUTES;

  enabled = signal<boolean>(this.appLock.isEnabled());
  timeoutMinutes = signal<number>(
    effectiveAppLockTimeoutMinutes(this.authService.currentUser()?.preferences)
  );

  isSettingPin = signal(false);
  /** A PIN is on its way to being saved: Save PIN is off and a second submit saves nothing. */
  readonly saving = signal(false);
  newPin = '';
  confirmPin = '';

  readonly hasCredential = computed(() => this.appLock.method() !== 'none');

  /** The account asked for a lock but this device has no PIN to satisfy it. */
  readonly needsCredential = computed(() => this.enabled() && !this.hasCredential());

  /** The toggle itself: web never offers this, since it has no biometry to opt into. */
  readonly biometricAvailable = computed(() => this.biometric.available());
  /**
   * AppLockService exposes no dedicated opt-in read — method() already folds
   * the flag together with device availability, and 'biometric' cannot be
   * true without the opt-in being on.
   */
  readonly biometricOn = computed(() => this.appLock.method() === 'biometric');
  readonly biometryKey = computed(() =>
    this.biometric.biometry() === 'faceId' ? 'appLock.faceId' : 'appLock.touchId'
  );

  /**
   * Puts Confirm PIN in error, with its message, when it differs from the new
   * PIN: once it holds as many digits, or once it is left holding fewer. A
   * PIN still being typed is not yet called wrong.
   */
  readonly pinsDiffer: ErrorStateMatcher = {
    isErrorState: control =>
      this.confirmPin !== '' &&
      this.confirmPin !== this.newPin &&
      (this.confirmPin.length >= this.newPin.length || !!control?.touched),
  };

  get canSavePin(): boolean {
    return isValidPin(this.newPin) && this.newPin === this.confirmPin;
  }

  /**
   * Set a PIN or Change PIN: the form takes the button's place, so focus goes
   * to New PIN, its first field.
   */
  startPinSetup(): void {
    this.openPinForm();
    focusWhenRendered(this.focus, 'input[name="newPin"]');
  }

  /**
   * Cancel, or a saved PIN: the form goes, and focus goes back to the button
   * that opens it again.
   */
  cancelPinSetup(): void {
    this.newPin = '';
    this.confirmPin = '';
    this.isSettingPin.set(false);
    focusWhenRendered(this.focus, '.pin-actions button[mat-stroked-button]');
  }

  /**
   * Turning the lock on with no PIN opens the form too, and leaves focus on
   * the switch: a changed setting moves no focus.
   */
  private openPinForm(): void {
    this.newPin = '';
    this.confirmPin = '';
    this.isSettingPin.set(true);
  }

  /**
   * Saves the PIN the form holds. A save already on its way returns here
   * first: Enter in a field, or its key repeat, submits the form again
   * before the first save has answered, and the disabled button does not
   * stop a submit that lands before the render that disables it.
   */
  async savePin(): Promise<void> {
    if (!this.canSavePin || this.saving()) return;

    this.saving.set(true);
    try {
      if (await this.appLock.setPin(this.newPin)) {
        this.cancelPinSetup();
        this.notifications.success(this.translation.t('appLock.pinSaved'));
      } else {
        this.notifications.error(this.translation.t('appLock.pinSaveFailed'));
      }
    } finally {
      this.saving.set(false);
    }
  }

  /**
   * Remove PIN goes with the PIN it removes, so focus goes to Set a PIN beside
   * it. The PIN leaves this device whatever the account answers. An account
   * that refuses to turn the lock off still asks for one, which AppLockService
   * reads from the profile, so the switch goes back on over the page's no-PIN
   * warning and one notice says both: the PIN is gone, the setting was not
   * saved. `[checked]` alone puts the switch back, as nothing but the binding
   * had moved it.
   */
  async removePin(): Promise<void> {
    this.appLock.clearCredential();
    focusWhenRendered(this.focus, '.pin-actions button[mat-stroked-button]');
    if (this.enabled()) {
      const newest = this.picks.take('enabled');
      this.enabled.set(false);
      const saved = await this.persist(
        { enableAppLock: false }, 'appLock.enable', failure => this.reportPinRemovedUnsaved(failure)
      );
      if (!saved) {
        if (newest()) this.enabled.set(this.appLock.isEnabled());
        return;
      }
    }
    this.notifications.success(this.translation.t('appLock.pinRemoved'));
  }

  /**
   * A save the account refuses puts the switch back to what the profile holds,
   * which AppLockService reads to decide whether to lock, and opens no PIN
   * form. The switch itself is set as well as the signal: a refusal that
   * arrives before the page has drawn the flip leaves `[checked]` where it
   * began, so the binding writes nothing. Only the newest flip puts it back:
   * an older one refused while a newer save is out leaves the switch to that
   * save (ADR 0307). Remove PIN's save counts as a flip of this switch.
   *
   * Only the newest flip opens the PIN form too. On a device with no PIN, a
   * flip on whose save lands after the switch was turned off again would
   * otherwise ask for a PIN for a lock the reader has just declined.
   */
  async onEnabledChange(event: MatSlideToggleChange): Promise<void> {
    const enabled = event.checked;
    const newest = this.picks.take('enabled');
    this.enabled.set(enabled);
    if (!(await this.persist({ enableAppLock: enabled }, 'appLock.enable'))) {
      if (newest()) {
        const stored = this.appLock.isEnabled();
        this.enabled.set(stored);
        event.source.checked = stored;
      }
      return;
    }
    if (enabled && newest() && !this.hasCredential()) {
      this.openPinForm();
    }
  }

  /**
   * A save the account refuses puts the select back to the timeout the profile
   * holds, which AppLockService reads to decide when to lock again. The select
   * is set as well as the signal, as the switch above is, and by the newest
   * pick alone.
   */
  async onTimeoutChange(event: MatSelectChange): Promise<void> {
    const minutes: number = event.value;
    const newest = this.picks.take('timeout');
    this.timeoutMinutes.set(minutes);
    if (!(await this.persist({ appLockTimeoutMinutes: minutes }, 'appLock.timeoutLabel')) && newest()) {
      const stored = effectiveAppLockTimeoutMinutes(this.authService.currentUser()?.preferences);
      this.timeoutMinutes.set(stored);
      event.source.value = stored;
    }
  }

  /** Device-only shortcut: no account preference to write, unlike the toggles above. */
  onBiometricToggle(on: boolean): void {
    this.appLock.setBiometricOptIn(on);
  }

  /**
   * Whether the account saved the patch. A failure is shown before this
   * answers, as the sentence naming the control by `labelKey`, which `report`
   * may word into a longer notice.
   */
  private async persist(
    patch: Record<string, unknown>,
    labelKey: string,
    report: (failure: string) => void = failure => this.notifications.error(failure),
  ): Promise<boolean> {
    try {
      await this.authService.updateUserPreferences(patch);
      return true;
    } catch (error) {
      report(this.failedSave.words(
        error,
        saveFailedNotice(labelKey, (key, params) => this.translation.t(key, params))
      ));
      return false;
    }
  }

  /**
   * One error notice for a removed PIN the account did not hear of, so that
   * neither sentence replaces the other, up for as long as its two sentences
   * take to read.
   */
  private reportPinRemovedUnsaved(failure: string): void {
    const t = (key: string, params?: Record<string, string | number>): string =>
      this.translation.t(key, params);
    const message = joinSentences(t, t('appLock.pinRemoved'), failure);
    this.notifications.error(message, {
      durationMs: NOTIFICATION_DURATION_MS.error + (countSentences(message) - 1) * NOTICE_MS_PER_EXTRA_SENTENCE,
    });
  }

  timeoutLabel(minutes: number): string {
    if (minutes === 0) return this.translation.t('appLock.timeoutImmediately');
    if (minutes === 1) return this.translation.t('appLock.timeoutMinute');
    return this.translation.t('appLock.timeoutMinutes', { minutes });
  }
}
