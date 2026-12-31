import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectChange, MatSelectModule } from '@angular/material/select';
import { MatSlideToggleChange, MatSlideToggleModule } from '@angular/material/slide-toggle';

import { AccessibilityService } from '../../../core/services/accessibility.service';
import { AnalyticsService } from '../../../core/services/analytics.service';
import { AuthService } from '../../../core/services/auth.service';
import { KeyboardShortcutService } from '../../../core/services/keyboard-shortcut.service';
import { FailedSaveWordsService } from '../../../core/services/failed-save-words.service';
import { NotificationService } from '../../../core/services/notification.service';
import { TranslationService } from '../../../core/services/translation.service';
import {
  FONT_SCALES,
  UNDO_WINDOW_SECONDS,
  characterShortcutsEnabled,
  undoWindowLabel,
} from '../../../models';
import { TranslatePipe } from '../../../shared/pipes/translate.pipe';
import { NewestPick } from '../../../core/utils/newest-pick.utils';
import { saveFailedNotice } from '../../../core/utils/save-failed.utils';
import { UndoWindowService } from '../../../core/services/undo-window.service';

/**
 * Font scale, high contrast, and reduced motion — the three preferences
 * AccessibilityService carries down to the document root — the switch for
 * the single-key shortcuts, which KeyboardShortcutService reads as each key
 * is pressed (WCAG 2.1.4), and the time to undo a delete, which
 * PendingDeleteService reads as each delete is asked for (WCAG 2.2.1).
 *
 * Font scale and high contrast are read straight off the service's signals,
 * so this control can never disagree with what is actually applied to the
 * document root. Reduced motion reads the service too, but its own half:
 * AccessibilityService resolves the account's preference OR the OS's
 * prefers-reduced-motion, and toggling the OS half is not this control's
 * job, so the switch shows `reducedMotionPreference`. Read off the account
 * instead, it would keep a pick the account refused after the service had
 * gone back to the stored value. The single-key shortcuts' switch reads
 * KeyboardShortcutService's own signal, as high contrast reads its service's, so it shows what the
 * keys do on this device. The time to undo a delete is read off the account,
 * resolved as the service that acts on it resolves it.
 */
@Component({
  selector: 'app-accessibility-settings',
  standalone: true,
  imports: [MatButtonToggleModule, MatFormFieldModule, MatSelectModule, MatSlideToggleModule, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './accessibility-settings.component.html',
  styleUrl: './accessibility-settings.component.scss',
})
export class AccessibilitySettingsComponent {
  private accessibility = inject(AccessibilityService);
  private authService = inject(AuthService);
  private notifications = inject(NotificationService);
  private failedSave = inject(FailedSaveWordsService);
  private translation = inject(TranslationService);
  private analytics = inject(AnalyticsService);
  private keyboardShortcuts = inject(KeyboardShortcutService);
  private undoWindow = inject(UndoWindowService);

  /** Which flip of the single-key shortcuts' switch is its newest. */
  private readonly picks = new NewestPick<'characterShortcuts'>();

  readonly fontScales = FONT_SCALES;

  readonly fontScale = this.accessibility.fontScale;
  readonly highContrast = this.accessibility.highContrast;

  readonly reducedMotion = this.accessibility.reducedMotionPreference;

  /** Whether n and ? act on this device, as KeyboardShortcutService holds it: what the account holds, or what this switch chose since. */
  readonly characterShortcuts = this.keyboardShortcuts.characterShortcuts;

  readonly undoWindowOptions = UNDO_WINDOW_SECONDS;

  /**
   * The time to undo a delete, in seconds, as UndoWindowService gives it to
   * the next delete: the length picked while its save is out, and the
   * account's otherwise, where one never chosen, or off the list, reads as
   * the default. Read from the service and not from the profile, so a panel
   * opened again while a save is out shows the length a delete is given, and
   * choosing the length the profile still holds there is a pick.
   */
  readonly undoWindowSeconds = computed(() => this.undoWindow.windowMs() / 1000);

  async onFontScaleChange(scale: number): Promise<void> {
    this.accessibility.setFontScale(scale);
    await this.persist({ fontScale: scale }, 'settings.fontScale');
    this.analytics.trackSettingsChange({ setting: 'font_scale' });
  }

  async onHighContrastChange(enabled: boolean): Promise<void> {
    this.accessibility.setHighContrast(enabled);
    await this.persist({ highContrast: enabled }, 'settings.highContrast');
    this.analytics.trackSettingsChange({ setting: 'high_contrast' });
  }

  async onReducedMotionChange(enabled: boolean): Promise<void> {
    this.accessibility.setReducedMotion(enabled);
    await this.persist({ reducedMotion: enabled }, 'settings.reducedMotion');
    this.analytics.trackSettingsChange({ setting: 'reduced_motion' });
  }

  /**
   * Applied on this device first, as High contrast is, so the keys stop the
   * moment the switch moves rather than once the account has saved it.
   * Unlike High contrast, whose look shows at once whether it holds, a save
   * that fails puts this switch back to what the account holds, so the
   * switch and the keys never claim a change the account did not take. What
   * the account holds is read as the refusal arrives, and only the newest
   * flip's refusal puts it back (NewestPick): an older one refused while a
   * newer is out leaves the switch on the newer.
   *
   * The switch itself is set back as well. A save that fails before the
   * page has drawn the flip leaves `[checked]` where it began, so change
   * detection finds it equal to the value it last wrote and skips the DOM,
   * as `ReminderSettingsComponent.revert` explains.
   */
  async onCharacterShortcutsChange(event: MatSlideToggleChange): Promise<void> {
    const enabled = event.checked;
    const newest = this.picks.take('characterShortcuts');
    this.keyboardShortcuts.setCharacterShortcuts(enabled);
    if (!(await this.persist({ characterShortcuts: enabled }, 'settings.characterShortcuts'))) {
      if (newest()) {
        this.keyboardShortcuts.setCharacterShortcuts(
          characterShortcutsEnabled(this.authService.currentUser()?.preferences)
        );
        event.source.checked = this.characterShortcuts();
      }
    }
    this.analytics.trackSettingsChange({ setting: 'character_shortcuts' });
  }

  /**
   * The length picked is the next delete's window from the pick, before the
   * account has answered: UndoWindowService holds it over the account's
   * until the save answers, so a delete made while the save is out, offline
   * for one, waits as long as the select says (ADR 0307). The profile is not
   * moved. A save that fails drops the pick there, which puts the select
   * back to the length the service then answers, the account's or a newer
   * pick's still out, and reports no change, so neither the select nor a
   * delete goes on with a length the account did not take.
   *
   * As with the single-key switch, `[value]` cannot always set it back on
   * its own: a refusal that arrives before the page has drawn the pick
   * leaves the bound length where it began, so change detection finds it
   * equal to the value it last wrote and skips the select.
   */
  async onUndoWindowChange(event: MatSelectChange): Promise<void> {
    const answered = this.undoWindow.hold(event.value);
    const saved = await this.persist({ undoWindowSeconds: event.value }, 'settings.undoWindow');
    answered();
    if (!saved) {
      event.source.value = this.undoWindowSeconds();
      return;
    }
    this.analytics.trackSettingsChange({ setting: 'undo_window' });
  }

  /** Whether the account saved the patch; a failure has already been shown, naming the control by `labelKey`. */
  private async persist(patch: Record<string, unknown>, labelKey: string): Promise<boolean> {
    try {
      await this.authService.updateUserPreferences(patch);
      return true;
    } catch (error) {
      this.notifications.error(this.failedSave.words(
        error,
        saveFailedNotice(labelKey, (key, params) => this.translation.t(key, params))
      ));
      return false;
    }
  }

  fontScaleLabelKey(scale: number): string {
    if (scale === FONT_SCALES[2]) return 'settings.fontScaleExtraLarge';
    if (scale === FONT_SCALES[1]) return 'settings.fontScaleLarge';
    return 'settings.fontScaleDefault';
  }

  /** An offered time to undo a delete, in the words the heard sentence names it by. */
  undoWindowOptionLabel(seconds: number): string {
    return undoWindowLabel(seconds, (key, params) => this.translation.t(key, params));
  }
}
