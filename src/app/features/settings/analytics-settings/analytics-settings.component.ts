import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { MatSlideToggleChange, MatSlideToggleModule } from '@angular/material/slide-toggle';

import { AuthService } from '../../../core/services/auth.service';
import { FailedSaveWordsService } from '../../../core/services/failed-save-words.service';
import { NotificationService } from '../../../core/services/notification.service';
import { TranslationService } from '../../../core/services/translation.service';
import { canDisableUsageAnalytics, usageAnalyticsEnabled } from '../../../models';
import { TranslatePipe } from '../../../shared/pipes/translate.pipe';
import { saveFailedNotice } from '../../../core/utils/save-failed.utils';

/**
 * Usage-statistics setting.
 *
 * Collection is part of the free tier and cannot be switched off there, so for
 * most accounts this is a disclosure rather than a control: the toggle shows the
 * real state, disabled, with copy saying why. Turning it off is a premium
 * entitlement.
 *
 * Both the state and the entitlement are computed off the auth signal rather
 * than copied into local state, so the control cannot disagree with what
 * AnalyticsService is acting on — including when a tier or preference change
 * arrives from another device.
 */
@Component({
  selector: 'app-analytics-settings',
  standalone: true,
  imports: [MatSlideToggleModule, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './analytics-settings.component.html',
  styleUrl: './analytics-settings.component.scss',
})
export class AnalyticsSettingsComponent {
  private authService = inject(AuthService);
  private notifications = inject(NotificationService);
  private failedSave = inject(FailedSaveWordsService);
  private translation = inject(TranslationService);

  readonly enabled = computed(() => usageAnalyticsEnabled(this.authService.currentUser()));

  /** Premium only. Drives the disabled state and which explanation is shown. */
  readonly canDisable = computed(() => canDisableUsageAnalytics(this.authService.currentUser()));

  async onEnabledChange(event: MatSlideToggleChange): Promise<void> {
    if (!this.canDisable()) {
      return;
    }

    try {
      await this.authService.updateUserPreferences({
        enableUsageAnalytics: event.checked,
      });
    } catch (error) {
      this.notifications.error(this.failedSave.words(
        error,
        saveFailedNotice('analytics.enable', (key, params) => this.translation.t(key, params))
      ));
      this.revert(event);
    }
  }

  /**
   * Put the switch back where the account says it is.
   *
   * The `[checked]` binding cannot do this on its own: the click moved the
   * control without moving the bound expression, so nothing rewrites the
   * switch unless this does.
   */
  private revert(event: MatSlideToggleChange): void {
    event.source.checked = this.enabled();
  }
}
