import { ChangeDetectionStrategy, ChangeDetectorRef, Component, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';

import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectChange, MatSelectModule } from '@angular/material/select';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonToggleModule } from '@angular/material/button-toggle';

import { AuthService } from '../../../core/services/auth.service';
import {
  DATE_FORMAT_AUTO,
  DateFormatService,
  FIXED_FORMATS,
} from '../../../core/services/date-format.service';
import { LocaleFormatService } from '../../../core/services/locale-format.service';
import { TranslationService, SupportedLocale } from '../../../core/services/translation.service';
import { ThemeService, ThemePreference } from '../../../core/services/theme.service';
import { TransactionService } from '../../../core/services/transaction.service';
import { SUPPORTED_CURRENCIES, baseCurrencyOf} from '../../../models';
import { TranslatePipe } from '../../../shared/pipes/translate.pipe';
import { NotificationService } from '../../../core/services/notification.service';
import { SecurityActivityComponent } from '../security-activity/security-activity.component';
import { SecuritySettingsComponent } from '../security-settings/security-settings.component';
import { AnalyticsSettingsComponent } from '../analytics-settings/analytics-settings.component';
import { ReminderSettingsComponent } from '../reminder-settings/reminder-settings.component';
import { WeeklyRecapSettingsComponent } from '../weekly-recap-settings/weekly-recap-settings.component';
import { AccessibilitySettingsComponent } from '../accessibility-settings/accessibility-settings.component';
import { RateStatusComponent } from '../rate-status/rate-status.component';
import { AnalyticsService } from '../../../core/services/analytics.service';

/** The date every date format's worked example prints. */
const EXAMPLE_DATE = new Date(2024, 11, 31);

/** One option of the Date Format select. */
interface DateFormatOption {
  value: string;
  /** Automatic's name: a catalog key, translated where the option is shown. */
  labelKey?: string;
  /** A fixed pattern's name: the pattern itself, in no language. */
  label?: string;
  example: string;
}

@Component({
  selector: 'app-profile-settings',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatIconModule,
    MatButtonToggleModule,
    TranslatePipe,
    SecurityActivityComponent,
    SecuritySettingsComponent,
    AnalyticsSettingsComponent,
    ReminderSettingsComponent,
    WeeklyRecapSettingsComponent,
    AccessibilitySettingsComponent,
    RateStatusComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './profile-settings.component.html',
  styleUrl: './profile-settings.component.scss',
})
export class ProfileSettingsComponent {
  private notifications = inject(NotificationService);
  private authService = inject(AuthService);
  private translationService = inject(TranslationService);
  private localeFormat = inject(LocaleFormatService);
  private dateFormatService = inject(DateFormatService);
  private themeService = inject(ThemeService);
  private analytics = inject(AnalyticsService);
  private transactionService = inject(TransactionService);
  private changeDetector = inject(ChangeDetectorRef);

  currencies = SUPPORTED_CURRENCIES;

  /**
   * The name field's text, seeded from the account and put back to the stored
   * name when an edit is blank, unchanged or fails to save.
   */
  displayName = signal(this.authService.currentUser()?.displayName || '');

  /**
   * The base-currency select's value, read from the account when the page is
   * built and again when a save is refused; saving a new one also rewrites
   * each stored transaction's base-currency amount.
   */
  baseCurrency = baseCurrencyOf(this.authService.currentUser());
  theme: ThemePreference = this.authService.currentUser()?.preferences?.theme || 'system';
  dateFormat = this.dateFormatService.preference();
  language: SupportedLocale = (this.authService.currentUser()?.preferences?.language as SupportedLocale) || this.translationService.currentLocale();

  /**
   * Pattern-only labels keep the select value from colliding with the arrow;
   * the worked example moves to helper text below the field. The fixed
   * patterns and their examples are the table the service writes with.
   * Automatic is named by its key and translated in the template: a name
   * translated here is never translated again, so it would stay in the
   * language the page opened in after a language picked on it (ADR 0182).
   */
  dateFormats: DateFormatOption[] = [
    { value: DATE_FORMAT_AUTO, labelKey: 'settings.dateFormatAuto', example: '' },
    ...Object.entries(FIXED_FORMATS).map(([value, format]) => ({
      value,
      label: value,
      example: format.write(EXAMPLE_DATE),
    })),
  ];

  /**
   * Automatic has no fixed pattern to print, so it shows the language's own
   * rendering of the same worked date the other options use.
   */
  get dateFormatExample(): string {
    if (this.dateFormat === DATE_FORMAT_AUTO) {
      return this.localeFormat.formatDate(EXAMPLE_DATE, 'short');
    }
    return this.dateFormats.find(f => f.value === this.dateFormat)?.example ?? '';
  }

  languages = this.translationService.languages;

  async onDisplayNameChange(): Promise<void> {
    const trimmed = this.displayName().trim();
    const current = this.authService.currentUser()?.displayName ?? '';
    if (!trimmed || trimmed === current) {
      this.displayName.set(current);
      return;
    }

    this.displayName.set(trimmed);
    try {
      await this.authService.updateUserProfile({ displayName: trimmed });
    } catch {
      this.displayName.set(current);
      this.reportSaveFailure('settings.displayName');
    }
  }

  /**
   * A save the account refuses puts the select back to the base currency the
   * profile holds, which every conversion reads, and recalculates nothing. The
   * select is set as well as the field: a refusal that arrives before the page
   * has drawn the pick leaves the binding where it began, so it writes nothing.
   * A save that lands recalculates into the currency it saved, not into the
   * field, which the refusal of an earlier pick may have moved since.
   */
  async onCurrencyChange(event: MatSelectChange): Promise<void> {
    const picked: string = event.value;
    this.baseCurrency = picked;
    const saved = await this.savePreference({ baseCurrency: picked }, 'settings.currency');
    if (!saved) {
      this.baseCurrency = baseCurrencyOf(this.authService.currentUser());
      event.source.value = this.baseCurrency;
      this.changeDetector.markForCheck();
      return;
    }

    this.analytics.trackSettingsChange({ setting: 'currency' });

    try {
      await this.transactionService.resnapshotBaseCurrency(picked);
      this.notifications.success(
        this.translationService.t('settings.amountsRecalculated')
      );
    } catch {
      this.notifications.error(
        this.translationService.t('settings.amountsRecalculateFailed')
      );
    }
  }

  /**
   * A save the account refuses puts the select, and the example under it, back
   * to the format the profile holds, which DateFormatService reads to write
   * and read every date. The select is set as well as the field, as the
   * currency's is.
   */
  async onDateFormatChange(event: MatSelectChange): Promise<void> {
    this.dateFormat = event.value;
    if (!(await this.savePreference({ dateFormat: this.dateFormat }, 'settings.dateFormat'))) {
      this.dateFormat = this.dateFormatService.preference();
      event.source.value = this.dateFormat;
      this.changeDetector.markForCheck();
    }
  }

  async onThemeChange(): Promise<void> {
    this.themeService.setTheme(this.theme);
    await this.savePreference({ theme: this.theme }, 'settings.theme');
    this.analytics.trackSettingsChange({ setting: 'theme' });
  }

  /**
   * Shows the page in the language picked, saves it, and reports the change
   * from here, never from `TranslationService.setLocale`: that also runs at
   * boot, on its own error fallback and when preferences sync from the
   * database, none of which is someone changing a setting.
   */
  async onLanguageChange(): Promise<void> {
    await this.translationService.setLocale(this.language);
    await this.savePreference({ language: this.language }, 'settings.language');
    this.analytics.trackSettingsChange({ setting: 'language' });
  }

  /** Whether the account saved the preference; a failure has already been shown, naming the control by `labelKey`. */
  private async savePreference(pref: Record<string, unknown>, labelKey: string): Promise<boolean> {
    try {
      await this.authService.updateUserPreferences(pref);
      return true;
    } catch {
      this.reportSaveFailure(labelKey);
      return false;
    }
  }

  private reportSaveFailure(labelKey: string): void {
    this.notifications.error(
      this.translationService.t('settings.saveFailed', { setting: this.translationService.t(labelKey) })
    );
  }
}
