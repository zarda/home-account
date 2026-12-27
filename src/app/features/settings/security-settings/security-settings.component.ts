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
import { NotificationService } from '../../../core/services/notification.service';
import { TranslationService } from '../../../core/services/translation.service';
import { PIN_LENGTH, isValidPin } from '../../../core/utils/pin-hash.utils';
import { APP_LOCK_TIMEOUT_MINUTES, effectiveAppLockTimeoutMinutes } from '../../../models';
import { TranslatePipe } from '../../../shared/pipes/translate.pipe';
import { FocusContext, focusWhenRendered } from '../../../shared/utils/focus-when-rendered';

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
  private translation = inject(TranslationService);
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

  /** Remove PIN goes with the PIN it removes, so focus goes to Set a PIN beside it. */
  async removePin(): Promise<void> {
    this.appLock.clearCredential();
    focusWhenRendered(this.focus, '.pin-actions button[mat-stroked-button]');
    if (this.enabled()) {
      this.enabled.set(false);
      await this.persist({ enableAppLock: false }, 'appLock.enable');
    }
    this.notifications.success(this.translation.t('appLock.pinRemoved'));
  }

  async onEnabledChange(event: MatSlideToggleChange): Promise<void> {
    const enabled = event.checked;
    this.enabled.set(enabled);
    await this.persist({ enableAppLock: enabled }, 'appLock.enable');
    if (enabled && !this.hasCredential()) {
      this.openPinForm();
    }
  }

  async onTimeoutChange(event: MatSelectChange): Promise<void> {
    const minutes: number = event.value;
    this.timeoutMinutes.set(minutes);
    await this.persist({ appLockTimeoutMinutes: minutes }, 'appLock.timeoutLabel');
  }

  /** Device-only shortcut: no account preference to write, unlike the toggles above. */
  onBiometricToggle(on: boolean): void {
    this.appLock.setBiometricOptIn(on);
  }

  /** Whether the account saved the patch; a failure has already been shown, naming the control by `labelKey`. */
  private async persist(patch: Record<string, unknown>, labelKey: string): Promise<boolean> {
    try {
      await this.authService.updateUserPreferences(patch);
      return true;
    } catch {
      this.notifications.error(
        this.translation.t('settings.saveFailed', { setting: this.translation.t(labelKey) })
      );
      return false;
    }
  }

  timeoutLabel(minutes: number): string {
    if (minutes === 0) return this.translation.t('appLock.timeoutImmediately');
    if (minutes === 1) return this.translation.t('appLock.timeoutMinute');
    return this.translation.t('appLock.timeoutMinutes', { minutes });
  }
}
