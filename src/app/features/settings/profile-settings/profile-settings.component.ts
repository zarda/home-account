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
import { FailedSaveWordsService } from '../../../core/services/failed-save-words.service';
import { NotificationService } from '../../../core/services/notification.service';
import { SecurityActivityComponent } from '../security-activity/security-activity.component';
import { SecuritySettingsComponent } from '../security-settings/security-settings.component';
import { AnalyticsSettingsComponent } from '../analytics-settings/analytics-settings.component';
import { ReminderSettingsComponent } from '../reminder-settings/reminder-settings.component';
import { WeeklyRecapSettingsComponent } from '../weekly-recap-settings/weekly-recap-settings.component';
import { AccessibilitySettingsComponent } from '../accessibility-settings/accessibility-settings.component';
import { RateStatusComponent } from '../rate-status/rate-status.component';
import { AnalyticsService } from '../../../core/services/analytics.service';
import { NewestPick } from '../../../core/utils/newest-pick.utils';
import { saveFailedNotice } from '../../../core/utils/save-failed.utils';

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
  private failedSave = inject(FailedSaveWordsService);
  private authService = inject(AuthService);
  private translationService = inject(TranslationService);
  private localeFormat = inject(LocaleFormatService);
  private dateFormatService = inject(DateFormatService);
  private themeService = inject(ThemeService);
  private analytics = inject(AnalyticsService);
  private transactionService = inject(TransactionService);
  private changeDetector = inject(ChangeDetectorRef);

  /** Which pick on each select the account alone holds is its newest. */
  private readonly picks = new NewestPick<'currency' | 'dateFormat' | 'language'>();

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
  dateFormat = this.dateFormatService.preference();

  /**
   * The theme the page is drawn in, as ThemeService holds it: a pick moves
   * it, and so does the account's sync, which puts a refused pick back once a
   * later save lands. The toggle shows this, never a copy of the pick.
   */
  readonly theme = this.themeService.theme;

  /**
   * The language last asked of TranslationService, which a pick and the
   * account's sync both move, and which a catalog that fails to load puts
   * back to the language on screen. `currentLocale` would not do: it never
   * moves for a catalog that failed, so the select would keep that pick.
   */
  readonly language = this.translationService.requestedLocale;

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
    } catch (error) {
      this.displayName.set(current);
      this.reportSaveFailure(error, 'settings.displayName');
    }
  }

  /**
   * A save the account refuses puts the select back to the base currency the
   * profile holds, which every conversion reads, and recalculates nothing. The
   * select is set as well as the field: a refusal that arrives before the page
   * has drawn the pick leaves the binding where it began, so it writes nothing.
   * A save that lands recalculates into the currency it saved, not into the
   * field, which the refusal of an earlier pick may have moved since. Only
   * the newest pick puts the select back: an older one refused while a newer
   * save is out leaves the select to that save (ADR 0307).
   *
   * A client that shuts down once the currency is saved leaves the rows not
   * yet reached stamped with the old one. Nothing takes the recalculation up
   * after a reload, so the notice says that too: until the currency is picked
   * anew those rows are converted as they are read (`amountInBase`).
   */
  async onCurrencyChange(event: MatSelectChange): Promise<void> {
    const picked: string = event.value;
    const newest = this.picks.take('currency');
    this.baseCurrency = picked;
    const saved = await this.savePreference({ baseCurrency: picked }, 'settings.currency');
    if (!saved) {
      if (newest()) {
        this.baseCurrency = baseCurrencyOf(this.authService.currentUser());
        event.source.value = this.baseCurrency;
        this.changeDetector.markForCheck();
      }
      return;
    }

    this.analytics.trackSettingsChange({ setting: 'currency' });

    try {
      await this.transactionService.resnapshotBaseCurrency(picked);
      this.notifications.success(
        this.translationService.t('settings.amountsRecalculated')
      );
    } catch (error) {
      this.failedSave.sayCutOff(
        error,
        this.translationService.t('settings.amountsRecalculateFailed'),
        this.translationService.t('settings.amountsRecalculateCutOff')
      );
    }
  }

  /**
   * A save the account refuses puts the select, and the example under it, back
   * to the format the profile holds, which DateFormatService reads to write
   * and read every date. The select is set as well as the field, as the
   * currency's is, and by the newest pick alone.
   */
  async onDateFormatChange(event: MatSelectChange): Promise<void> {
    const picked: typeof this.dateFormat = event.value;
    const newest = this.picks.take('dateFormat');
    this.dateFormat = picked;
    if (!(await this.savePreference({ dateFormat: picked }, 'settings.dateFormat')) && newest()) {
      this.dateFormat = this.dateFormatService.preference();
      event.source.value = this.dateFormat;
      this.changeDetector.markForCheck();
    }
  }

  /**
   * Shows the page in the theme picked and saves it. A refused save leaves the
   * pick on this device (ADR 0293), and the toggle goes on showing it because
   * the service still holds it.
   */
  async onThemeChange(theme: ThemePreference): Promise<void> {
    this.themeService.setTheme(theme);
    await this.savePreference({ theme }, 'settings.theme');
    this.analytics.trackSettingsChange({ setting: 'theme' });
  }

  /**
   * Shows the page in the language picked, saves it, and reports the change
   * from here, never from `TranslationService.setLocale`: that also runs at
   * boot, on its own error fallback and when preferences sync from the
   * database, none of which is someone changing a setting.
   *
   * Nothing is saved, and no change reported, for a language whose own
   * catalog failed, nor for a pick that a later pick followed (ADR 0307). A
   * catalog that fails leaves the page in the language it fell back to, and
   * the account would otherwise hold one the page is not drawn in, which the
   * next sync asks for again. A pick followed by a later one is not the
   * reader's choice any more, and the later pick saves its own: three picks
   * made while the catalogs are out are one save and one change reported.
   *
   * Whether the page ended on the language picked is not asked. The account's
   * sync runs on every move of the profile, the landing of another control's
   * save among them, and asks for the language the profile still holds, which
   * overtakes a catalog in flight. A pick overtaken that way alone is saved
   * all the same, and the sync its own save sets off brings the page over.
   *
   * The pick belongs to the account signed in when it was made
   * (`pickedBy`). A catalog can take seconds, and an account that signed out
   * or changed meanwhile did not choose this language: nothing is saved to
   * it, and the select, now the other account's, is not put back.
   *
   * A catalog that failed puts the select back to the language the service
   * ended on as well as leaving it bound: one that fails before the page has
   * drawn the pick leaves the binding where it began, so it writes nothing,
   * as the currency's refusal explains.
   */
  async onLanguageChange(event: MatSelectChange): Promise<void> {
    const picked: SupportedLocale = event.value;
    const newest = this.picks.take('language');
    const pickedBy = this.authService.userId();
    const arrived = await this.translationService.setLocale(picked);
    if (!newest() || this.authService.userId() !== pickedBy) return;
    if (!arrived) {
      event.source.value = this.language();
      this.changeDetector.markForCheck();
      return;
    }
    await this.savePreference({ language: picked }, 'settings.language');
    this.analytics.trackSettingsChange({ setting: 'language' });
  }

  /** Whether the account saved the preference; a failure has already been shown, naming the control by `labelKey`. */
  private async savePreference(pref: Record<string, unknown>, labelKey: string): Promise<boolean> {
    try {
      await this.authService.updateUserPreferences(pref);
      return true;
    } catch (error) {
      this.reportSaveFailure(error, labelKey);
      return false;
    }
  }

  private reportSaveFailure(error: unknown, labelKey: string): void {
    this.notifications.error(this.failedSave.words(
      error,
      saveFailedNotice(labelKey, (key, params) => this.translationService.t(key, params))
    ));
  }
}
