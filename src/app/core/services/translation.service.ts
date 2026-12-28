import { Injectable, inject, signal, computed } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import type { Direction } from '@angular/cdk/bidi';
import { firstValueFrom } from 'rxjs';
import { AppDirectionality } from './app-directionality';

export type SupportedLocale = 'en' | 'tc' | 'ja';

/**
 * The member names a pluralized catalog entry may carry (CLDR cardinal
 * categories). A leaf whose keys all come from this set, with string values,
 * is a plural object rather than a namespace — scripts/check-i18n.mjs and
 * translation-keys.spec.ts apply the same rule. Only en.json carries members;
 * ja and tc have no number agreement and stay plain strings (docs/i18n.md).
 */
const PLURAL_CATEGORIES = new Set(['zero', 'one', 'two', 'few', 'many', 'other']);

/** Each catalog's BCP 47 tag, for Intl and Angular's formatters. */
export const INTL_LOCALES: Readonly<Record<SupportedLocale, string>> = {
  'en': 'en-US',
  'tc': 'zh-Hant-TW',
  'ja': 'ja-JP'
};

/**
 * `key`'s string in `catalog`, with `params` filled in, or the key itself
 * when the catalog has none. This is `TranslationService.t`'s whole walk,
 * shared so a spec reads a real catalog exactly as the app does.
 *
 * The locale comes as a function and is read only to pick a plural member.
 */
export function translateFrom(
  catalog: unknown,
  key: string,
  params: Record<string, string | number> | undefined,
  intlLocale: () => string
): string {
  const keys = key.split('.');
  let value: unknown = catalog;

  for (const k of keys) {
    if (value && typeof value === 'object' && k in value) {
      value = (value as Record<string, unknown>)[k];
    } else {
      return key;
    }
  }

  if (typeof value !== 'string') {
    const selected = selectPluralMember(value, params?.['count'], intlLocale);
    if (selected === undefined) {
      return key;
    }
    value = selected;
  }

  if (params) {
    return interpolate(value as string, params);
  }

  return value as string;
}

/**
 * Resolves a plural object to one member via Intl.PluralRules for the
 * active locale, falling back to `other` when the selected category has no
 * member. Anything that is not plural-shaped — or a plural entry reached
 * without a numeric `count` — resolves to nothing, and t() returns the key,
 * as it always has for non-string leaves.
 */
function selectPluralMember(value: unknown, count: unknown, intlLocale: () => string): string | undefined {
  if (typeof count !== 'number' || value === null || typeof value !== 'object') {
    return undefined;
  }
  const members = value as Record<string, unknown>;
  const names = Object.keys(members);
  if (names.length === 0 || !names.every(name => PLURAL_CATEGORIES.has(name))) {
    return undefined;
  }
  const category = new Intl.PluralRules(intlLocale()).select(count);
  const selected = members[category] ?? members['other'];
  return typeof selected === 'string' ? selected : undefined;
}

function interpolate(text: string, params: Record<string, string | number>): string {
  return text.replace(/\{\{(\w+)\}\}/g, (_, key) => {
    return params[key]?.toString() ?? `{{${key}}}`;
  });
}

/**
 * Resolve a BCP 47 language tag to the catalog we would show it in, or null
 * when we ship none for it.
 *
 * Pure and exported because two very different sources are matched with the
 * same rules: the browser/OS language at boot, and the `locale` a Google
 * account carries. Null rather than the default locale is the point — a caller
 * has to be able to tell "asked for English" from "asked for something we
 * cannot serve", because only the second hands the turn to the next link of
 * the chain — see AuthService's first-sign-in language.
 */
export function mapLocaleTag(tag: string): SupportedLocale | null {
  const normalized = tag?.toLowerCase() ?? '';

  if (normalized.startsWith('zh')) {
    return 'tc';
  }
  if (normalized.startsWith('ja')) {
    return 'ja';
  }
  if (normalized.startsWith('en')) {
    return 'en';
  }

  return null;
}

export interface Language {
  code: SupportedLocale;
  name: string;
  nativeName: string;
  /**
   * The layout direction the language is written in. Every locale shipped
   * today is left-to-right; carrying it here rather than deriving it means
   * adding a right-to-left catalog is a data change, and the direction can
   * never disagree with the language the document declares.
   */
  dir: Direction;
}

@Injectable({ providedIn: 'root' })
export class TranslationService {
  private readonly http = inject(HttpClient);
  private readonly directionality = inject(AppDirectionality);
  private readonly DEFAULT_LOCALE: SupportedLocale = 'en';

  readonly languages: Language[] = [
    { code: 'en', name: 'English', nativeName: 'English', dir: 'ltr' },
    { code: 'tc', name: 'Traditional Chinese', nativeName: '繁體中文', dir: 'ltr' },
    { code: 'ja', name: 'Japanese', nativeName: '日本語', dir: 'ltr' }
  ];

  private translations = signal<Record<string, unknown>>({});
  currentLocale = signal<SupportedLocale>(this.DEFAULT_LOCALE);

  /**
   * Bumped after every successful catalog load. The locale alone can't signal
   * that the table changed — the catalog arrives async under an unchanged
   * locale (initial load, or the error fallback re-loading the default) — so
   * per-instance memos (see TranslatePipe) fold this into their cache key.
   */
  translationsVersion = signal(0);

  isLoaded = computed(() => Object.keys(this.translations()).length > 0);

  /**
   * What the browser/OS asked for at boot, or null when it named a language we
   * ship no catalog for. Not the same question as `currentLocale`, which has
   * already collapsed "undetectable" into the 'en' default — a first sign-in
   * needs the distinction to decide whether the Google account's language gets
   * a turn. A plain signal would invite writes from elsewhere; this is set once
   * by init() and read-only to everyone else.
   */
  private browserLocale: SupportedLocale | null = null;
  get detectedBrowserLocale(): SupportedLocale | null {
    return this.browserLocale;
  }

  /**
   * Counts every catalog request. A request whose ticket is no longer the
   * count was overtaken: its catalog, or its failure, no longer decides what
   * is shown.
   */
  private requestCount = 0;

  /** The newest request's whole run, its fallback included. */
  private newestRequest: Promise<boolean> = Promise.resolve(true);

  private readonly lastAskedFor = signal<SupportedLocale>(this.DEFAULT_LOCALE);

  /**
   * The latest catalog dropped as stale while nothing was on screen, shown
   * only if the newest request fails with nothing to fall back to; released
   * once any catalog is applied.
   */
  private keptStale: { locale: SupportedLocale; translations: Record<string, unknown> } | null = null;

  /** Whether the newest request failed with no fallback left. */
  private newestFailed = false;

  /**
   * The language last asked for, which can be ahead of `currentLocale` while
   * its catalog is in flight. Once the newest request settles the two agree:
   * a failed request puts this back to the language on screen.
   */
  readonly requestedLocale = this.lastAskedFor.asReadonly();

  currentLanguage = computed(() =>
    this.languages.find(l => l.code === this.currentLocale()) || this.languages[0]
  );

  async init(): Promise<void> {
    this.browserLocale = this.detectBrowserLocale();
    const locale = this.browserLocale || this.DEFAULT_LOCALE;
    await this.setLocale(locale);
  }

  /**
   * Loads `locale`'s catalog and shows it. The last language asked for wins,
   * whichever catalog lands first: a call that was overtaken applies nothing
   * and falls back to nothing, and resolves only once the newest request has
   * settled, so `init()`, which holds the app's start, does not resolve before
   * the newest request, or its fallback to the default language, has landed.
   * When the newest request ends in a failure of the default language (its
   * own, or its fallback's) and nothing is on screen, the latest catalog an
   * overtaken request brought, whether it landed before or after the failure,
   * is shown instead, and the language last asked for is put back to it, so a
   * later sync for the failed language asks again. With no such catalog,
   * nothing is applied.
   *
   * Answers whether this request's own catalog arrived, which is not whether
   * the page ended in `locale`: a request overtaken by another, the account's
   * sync among them, answers true once its catalog has come, with the page in
   * the language of the newest. The caller that saves a picked language asks
   * this, so a sync that overtook the pick does not read as a catalog that
   * failed (ADR 0305).
   */
  async setLocale(locale: SupportedLocale): Promise<boolean> {
    const ticket = ++this.requestCount;
    this.newestFailed = false;
    this.lastAskedFor.set(locale);
    const own = this.load(locale, ticket);
    let awaited: Promise<boolean> = own;
    this.newestRequest = awaited;
    await awaited;
    while (awaited !== this.newestRequest) {
      awaited = this.newestRequest;
      await awaited;
    }
    return own;
  }

  /** Whether `locale`'s catalog arrived, shown or overtaken. */
  private async load(locale: SupportedLocale, ticket: number): Promise<boolean> {
    try {
      const translations = await firstValueFrom(
        this.http.get<Record<string, unknown>>(`/assets/i18n/${locale}.json`)
      );
      if (ticket !== this.requestCount) {
        if (!this.isLoaded()) this.keptStale = { locale, translations };
        if (this.newestFailed) this.applyKeptStale();
        return true;
      }
      this.apply(locale, translations);
      return true;
    } catch (error) {
      console.error(`Failed to load translations for ${locale}:`, error);
      if (ticket !== this.requestCount) return false;
      if (locale !== this.DEFAULT_LOCALE) {
        await this.setLocale(this.DEFAULT_LOCALE);
        return false;
      }
      this.newestFailed = true;
      this.lastAskedFor.set(this.currentLocale());
      this.applyKeptStale();
      return false;
    }
  }

  private apply(locale: SupportedLocale, translations: Record<string, unknown>): void {
    this.keptStale = null;
    this.translations.set(translations);
    this.translationsVersion.update(v => v + 1);
    this.currentLocale.set(locale);
    document.documentElement.lang = locale === 'tc' ? 'zh-Hant' : locale;
    this.directionality.setDirection(this.currentLanguage().dir);
  }

  private applyKeptStale(): void {
    if (!this.keptStale || this.isLoaded()) return;
    const { locale, translations } = this.keptStale;
    this.apply(locale, translations);
    this.lastAskedFor.set(locale);
  }

  /**
   * Sync locale from database preference.
   * Called by AuthService when user data loads to ensure database is source of truth.
   * Compared with the language last asked for, not the one on screen: a
   * catalog still in flight for the same language is not asked for twice, and
   * one for another language is overtaken rather than raced.
   */
  async syncFromDatabase(locale: SupportedLocale): Promise<void> {
    if (this.isValidLocale(locale) && locale !== this.lastAskedFor()) {
      await this.setLocale(locale);
    }
  }

  t(key: string, params?: Record<string, string | number>): string {
    return translateFrom(this.translations(), key, params, () => this.getIntlLocale());
  }

  private detectBrowserLocale(): SupportedLocale | null {
    return mapLocaleTag(navigator.language);
  }

  private isValidLocale(locale: string): boolean {
    return this.languages.some(l => l.code === locale);
  }

  /**
   * Get locale code compatible with Intl and Angular formatters.
   * Maps our locale codes to standard BCP 47 codes.
   */
  getIntlLocale(): string {
    return INTL_LOCALES[this.currentLocale()] || 'en-US';
  }
}
