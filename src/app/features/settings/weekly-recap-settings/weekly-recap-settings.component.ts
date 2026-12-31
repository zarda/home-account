import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { MatSlideToggleChange, MatSlideToggleModule } from '@angular/material/slide-toggle';
import { Capacitor } from '@capacitor/core';

import { AuthService } from '../../../core/services/auth.service';
import { FailedSaveWordsService } from '../../../core/services/failed-save-words.service';
import { NotificationService } from '../../../core/services/notification.service';
import { ReminderService } from '../../../core/services/reminder.service';
import { TranslationService } from '../../../core/services/translation.service';
import { WeeklyRecapService } from '../../../core/services/weekly-recap.service';
import { TranslatePipe } from '../../../shared/pipes/translate.pipe';
import { saveFailedNotice } from '../../../core/utils/save-failed.utils';

/**
 * The weekly recap — the opt-in for last week's card, and for the Monday
 * nudge that points at it.
 *
 * Nothing is read until this is on: the recap costs two queries per dashboard
 * open, so the switch is what decides whether an account pays for a card it
 * never asked for.
 *
 * Unlike the reminders switch, the operating system is not a gate here. The
 * card is the recap and needs nothing from the OS; the nudge only points at
 * it. So the preference is stored whether or not the prompt is answered, and
 * a refusal is worth one sentence rather than a refused opt-in.
 *
 * The displayed state is WeeklyRecapService's own `enabled` signal rather
 * than a copy, so the control cannot disagree with what is being acted on —
 * including when the preference arrives from another device.
 */
@Component({
  selector: 'app-weekly-recap-settings',
  standalone: true,
  imports: [MatSlideToggleModule, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './weekly-recap-settings.component.html',
  styleUrl: './weekly-recap-settings.component.scss',
})
export class WeeklyRecapSettingsComponent {
  private authService = inject(AuthService);
  private recap = inject(WeeklyRecapService);
  private reminders = inject(ReminderService);
  private notifications = inject(NotificationService);
  private failedSave = inject(FailedSaveWordsService);
  private translation = inject(TranslationService);

  readonly enabled = this.recap.enabled;

  async onEnabledChange(event: MatSlideToggleChange): Promise<void> {
    const refused =
      event.checked && Capacitor.isNativePlatform() && !(await this.reminders.requestPermission());

    if (!(await this.persist(event.checked, event))) return;

    if (refused) {
      this.notifications.info(this.translation.t('settings.weeklyRecapNoNotifications'));
    }

    void this.reminders.sweep();
  }

  private async persist(enabled: boolean, event: MatSlideToggleChange): Promise<boolean> {
    try {
      await this.authService.updateUserPreferences({ enableWeeklyRecap: enabled });
      return true;
    } catch (error) {
      this.notifications.error(this.failedSave.words(
        error,
        saveFailedNotice('settings.weeklyRecapEnable', (key, params) => this.translation.t(key, params))
      ));
      this.revert(event);
      return false;
    }
  }

  /**
   * Put the switch back where the account says it is.
   *
   * The `[checked]` binding cannot do this on its own: the click moved the
   * control without moving the bound expression, so change detection compares
   * the stored value against the one it last wrote, finds them equal and skips
   * the DOM. Nothing rewrites the switch unless this does.
   */
  private revert(event: MatSlideToggleChange): void {
    event.source.checked = this.enabled();
  }
}
