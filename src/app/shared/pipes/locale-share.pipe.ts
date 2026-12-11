import { Pipe, PipeTransform, inject } from '@angular/core';
import { LocaleFormatService } from '../../core/services/locale-format.service';
import { TranslationService } from '../../core/services/translation.service';

/**
 * Formats a share of a total (a percent already multiplied by 100) through
 * `LocaleFormatService.formatShare`.
 *
 * Impure and memoized for the reason LocaleNumberPipe is, and keyed on the
 * catalog version too: a share under one percent prints a catalog word, so a
 * view that rendered before the catalog landed must render again when it does.
 */
@Pipe({
  name: 'localeShare',
  standalone: true,
  pure: false,
})
export class LocaleSharePipe implements PipeTransform {
  private localeFormat = inject(LocaleFormatService);
  private translationService = inject(TranslationService);

  private lastValue: number | null | undefined;
  private lastLocale: string | undefined;
  private lastVersion: number | undefined;
  private lastResult = '';

  transform(value: number | null | undefined): string {
    const localeSignal = this.translationService.currentLocale;
    const locale = typeof localeSignal === 'function' ? localeSignal() : undefined;
    const versionSignal = this.translationService.translationsVersion;
    const version = typeof versionSignal === 'function' ? versionSignal() : undefined;

    if (value === this.lastValue && locale === this.lastLocale && version === this.lastVersion) {
      return this.lastResult;
    }

    this.lastValue = value;
    this.lastLocale = locale;
    this.lastVersion = version;
    this.lastResult = this.localeFormat.formatShare(value);
    return this.lastResult;
  }
}
