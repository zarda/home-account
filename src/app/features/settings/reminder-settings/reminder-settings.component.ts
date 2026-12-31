import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { MatSlideToggleChange, MatSlideToggleModule } from '@angular/material/slide-toggle';

import { AuthService } from '../../../core/services/auth.service';
import { FailedSaveWordsService } from '../../../core/services/failed-save-words.service';
import { NotificationService } from '../../../core/services/notification.service';
import { ReminderService } from '../../../core/services/reminder.service';
import { TranslationService } from '../../../core/services/translation.service';
import { TranslatePipe } from '../../../shared/pipes/translate.pipe';
import { saveFailedNotice } from '../../../core/utils/save-failed.utils';

/**
 * Bill and budget reminders — the opt-in for the local notifications
 * ReminderService raises.
 *
 * Free tier, so there is no entitlement gate here; the only gate is the
 * operating system's, and it is asked for on the way in rather than on the
 * way out. The displayed state is the service's own `enabled` signal rather
 * than a copy, so the control cannot disagree with what is being acted on —
 * including when the preference arrives from another device.
 */
@Component({
  selector: 'app-reminder-settings',
  standalone: true,
  imports: [MatSlideToggleModule, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './reminder-settings.component.html',
  styleUrl: './reminder-settings.component.scss',
})
export class ReminderSettingsComponent {
  private authService = inject(AuthService);
  private reminders = inject(ReminderService);
  private notifications = inject(NotificationService);
  private failedSave = inject(FailedSaveWordsService);
  private translation = inject(TranslationService);

  readonly enabled = this.reminders.enabled;

  async onEnabledChange(event: MatSlideToggleChange): Promise<void> {
    if (!event.checked) {
      await this.reminders.cancelScheduled();
      if (!(await this.persist(false, event))) return;

      void this.reminders.sweep();
      return;
    }

    const granted = await this.reminders.requestPermission();
    if (!granted) {
      this.notifications.error(
        this.translation.t('settings.reminderNotificationsPermissionDenied')
      );
      this.revert(event);
      return;
    }

    if (!(await this.persist(true, event))) return;

    void this.reminders.sweep();
  }

  private async persist(enabled: boolean, event: MatSlideToggleChange): Promise<boolean> {
    try {
      await this.authService.updateUserPreferences({ enableReminders: enabled });
      return true;
    } catch (error) {
      this.notifications.error(this.failedSave.words(
        error,
        saveFailedNotice('settings.reminderNotificationsEnable', (key, params) => this.translation.t(key, params))
      ));
      this.revert(event);
      return false;
    }
  }

  /**
   * Put the switch back where the account says it is.
   *
   * The `[checked]` binding cannot do this on its own: the click moved the
   * control without moving the bound expression, so change detection
   * compares the stored value against the one it last wrote, finds them
   * equal and skips the DOM. Nothing rewrites the switch unless this does.
   */
  private revert(event: MatSlideToggleChange): void {
    event.source.checked = this.enabled();
  }
}
