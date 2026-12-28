import { DestroyRef, Injectable, signal, computed, effect, inject } from '@angular/core';
import { DOCUMENT } from '@angular/common';

export type ThemePreference = 'light' | 'dark' | 'system';
export type EffectiveTheme = 'light' | 'dark';

// colors:allow-start(browser-chrome) a theme-color meta takes a literal, and index.html carries the same pair
/** Browser-chrome colors matching the app's surfaces (see index.html). */
const THEME_COLOR: Record<EffectiveTheme, string> = {
  light: '#3F51B5',
  dark: '#121212',
};
// colors:allow-end

@Injectable({ providedIn: 'root' })
export class ThemeService {
  private document = inject(DOCUMENT);

  /** Current theme preference (what user selected) */
  private _theme = signal<ThemePreference>('system');

  /** What `prefers-color-scheme` answers, followed through its change events, and `light` where there is no window. */
  private _systemPreference = signal<EffectiveTheme>('light');

  /** Media query for system preference */
  private mediaQuery: MediaQueryList | null = null;

  /** The preference as the user chose it, `system` included, read only: `init`, `setTheme` and `toggle` set it. */
  readonly theme = this._theme.asReadonly();

  /** Computed effective theme (resolves 'system' to actual theme) */
  readonly effectiveTheme = computed<EffectiveTheme>(() => {
    const preference = this._theme();
    if (preference === 'system') {
      return this._systemPreference();
    }
    return preference;
  });

  /** Whether dark mode is active */
  readonly isDark = computed(() => this.effectiveTheme() === 'dark');

  /**
   * Puts back the two theme classes `<html>` carried when the service was
   * built, once its injector goes. The app's root injector lasts as long as
   * the page, so in the app this never runs; in a test bed that tears its
   * module down after each spec, the classes the service stamped go with it.
   * A service built while a spec held a class on `<html>` for the moment finds
   * that class, and puts it back.
   */
  constructor() {
    const root = this.document.documentElement;
    for (const name of ['light-theme', 'dark-theme']) {
      const found = root.classList.contains(name);
      inject(DestroyRef).onDestroy(() => root.classList.toggle(name, found));
    }

    this.initSystemPreferenceListener(inject(DestroyRef));

    effect(() => {
      this.applyTheme(this.effectiveTheme());
    });
  }

  /**
   * Initialize the theme service
   * Called during app initialization to restore saved preference
   */
  init(savedTheme?: ThemePreference): void {
    if (savedTheme) {
      this._theme.set(savedTheme);
    }
  }

  /**
   * Set the theme preference
   */
  setTheme(theme: ThemePreference): void {
    this._theme.set(theme);
  }

  /**
   * Toggle between light and dark modes
   * If current is 'system', switches to the opposite of current effective theme
   */
  toggle(): void {
    const current = this.effectiveTheme();
    this._theme.set(current === 'light' ? 'dark' : 'light');
  }

  /**
   * Initialize listener for system color scheme preference. The listener is
   * taken off as the injector goes, as AccessibilityService takes its own
   * off: the media query outlives a test bed's module, and a listener left
   * on it kept every service a run had built alive and set its signal on
   * each change.
   */
  private initSystemPreferenceListener(destroyRef: DestroyRef): void {
    if (typeof window === 'undefined') return;

    this.mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');

    this._systemPreference.set(this.mediaQuery.matches ? 'dark' : 'light');

    const listener = (event: MediaQueryListEvent) => this._systemPreference.set(event.matches ? 'dark' : 'light');
    this.mediaQuery.addEventListener('change', listener);
    destroyRef.onDestroy(() => this.mediaQuery?.removeEventListener('change', listener));
  }

  /**
   * Apply theme class to document element
   */
  private applyTheme(theme: EffectiveTheme): void {
    const htmlElement = this.document.documentElement;

    if (theme === 'dark') {
      htmlElement.classList.add('dark-theme');
      htmlElement.classList.remove('light-theme');
    } else {
      htmlElement.classList.add('light-theme');
      htmlElement.classList.remove('dark-theme');
    }

    this.syncThemeColorMeta(theme);
  }

  /**
   * Keep browser chrome (address bar / PWA title bar) on the effective
   * theme's surface color. index.html ships static light/dark tags for
   * first paint; once the app resolves the preference, every
   * theme-color meta is pinned to the same effective value so
   * OS-scheme media variants cannot contradict the in-app toggle.
   */
  private syncThemeColorMeta(theme: EffectiveTheme): void {
    const metas = this.document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]');
    metas.forEach((meta) => meta.setAttribute('content', THEME_COLOR[theme]));
  }
}
