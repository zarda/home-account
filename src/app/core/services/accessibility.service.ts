import { DestroyRef, Injectable, signal, computed, effect, inject } from '@angular/core';
import { DOCUMENT } from '@angular/common';
import {
  UserPreferences,
  DEFAULT_FONT_SCALE,
  effectiveFontScale,
  highContrastEnabled,
  reducedMotionRequested,
} from '../../models';

/** The variable on `<html>`'s style that styles.scss's html rule scales the root font-size by. */
const FONT_SCALE = '--app-font-scale';

/**
 * Carries the three accessibility preferences (user.model.ts: fontScale,
 * highContrast, reducedMotion) from the signed-in account down to the
 * document root, the same way ThemeService carries the theme preference.
 */
@Injectable({ providedIn: 'root' })
export class AccessibilityService {
  private document = inject(DOCUMENT);

  /** The font scale the account stored, which the first constructor effect writes to `<html>`. */
  private _fontScale = signal<number>(DEFAULT_FONT_SCALE);
  private _highContrast = signal<boolean>(false);
  private _reducedMotionPref = signal<boolean>(false);

  /** System preference from the OS */
  private _systemReducedMotion = signal<boolean>(false);

  /** Media query for the system preference */
  private mediaQuery: MediaQueryList | null = null;

  /** The font scale the accessibility settings show, changed only through `init` and `setFontScale`. */
  readonly fontScale = this._fontScale.asReadonly();
  readonly highContrast = this._highContrast.asReadonly();

  /** Reduced motion is honored whether the account asked for it or the OS did. */
  readonly reducedMotion = computed(() => this._reducedMotionPref() || this._systemReducedMotion());

  /**
   * Tab-switch (and similar) animation length; collapses to instant when
   * motion should be reduced.
   */
  readonly tabAnimationDuration = computed(() => (this.reducedMotion() ? '0ms' : '200ms'));

  /**
   * Puts back the two classes and the font scale `<html>` carried when the
   * service was built, once its injector goes, as ThemeService does for the
   * theme. The app's root injector lasts as long as the page, so in the app
   * this never runs; in a test bed that tears its module down after each spec,
   * what the service stamped goes with it. A page found without a scale has
   * the variable taken off again, as `applyFontScale` does for the default.
   */
  constructor() {
    const root = this.document.documentElement,
      destroyRef = inject(DestroyRef),
      scale = root.style.getPropertyValue(FONT_SCALE);
    destroyRef.onDestroy(() =>
      scale ? root.style.setProperty(FONT_SCALE, scale) : root.style.removeProperty(FONT_SCALE)
    );
    for (const name of ['high-contrast', 'reduced-motion']) {
      const found = root.classList.contains(name);
      destroyRef.onDestroy(() => root.classList.toggle(name, found));
    }

    // Initialize system preference detection
    this.initSystemPreferenceListener(destroyRef);

    // Apply the font-scale variable whenever it changes
    effect(() => {
      this.applyFontScale(this._fontScale());
    });

    // Apply the high-contrast class whenever it changes
    effect(() => {
      this.applyHighContrast(this._highContrast());
    });

    // Apply the reduced-motion class whenever the resolved value changes
    effect(() => {
      this.applyReducedMotion(this.reducedMotion());
    });
  }

  /**
   * Initialize the service from the signed-in account's preferences.
   * Called during app initialization and again on every preferences sync,
   * so an account switch that carries none of these keys must reset every
   * setting rather than leave the previous account's values in place —
   * each resolver already returns its default for absent/invalid input.
   */
  init(prefs: UserPreferences | null | undefined): void {
    this._fontScale.set(effectiveFontScale(prefs));
    this._highContrast.set(highContrastEnabled(prefs));
    this._reducedMotionPref.set(reducedMotionRequested(prefs));
  }

  /**
   * Update the stored font-scale preference and re-apply it immediately —
   * the settings UI calls this before persisting, the same way
   * ThemeService.setTheme() takes effect before the write to Firestore
   * returns.
   */
  setFontScale(scale: number): void {
    this._fontScale.set(scale);
  }

  /** Update the stored high-contrast preference and re-apply it immediately. */
  setHighContrast(enabled: boolean): void {
    this._highContrast.set(enabled);
  }

  /**
   * Update the account's stored reduced-motion preference. Leaves the system
   * preference signal untouched, so `reducedMotion()` stays the OR of both —
   * this setter only ever changes the account's own half of that.
   */
  setReducedMotion(enabled: boolean): void {
    this._reducedMotionPref.set(enabled);
  }

  /**
   * Initialize listener for system reduced-motion preference, taken off once
   * the injector goes (`destroyRef`, the constructor's, so this needs no
   * injection context of its own): the effects go with the injector, and a
   * listener left on the MediaQueryList would keep the service for the page's
   * life and go on setting a signal nothing reads.
   */
  private initSystemPreferenceListener(destroyRef: DestroyRef): void {
    if (typeof window === 'undefined') return;

    this.mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)');

    // Set initial value
    this._systemReducedMotion.set(this.mediaQuery.matches);

    // Listen for changes
    const listener = (event: MediaQueryListEvent) => this._systemReducedMotion.set(event.matches);
    this.mediaQuery.addEventListener('change', listener);
    destroyRef.onDestroy(() => this.mediaQuery?.removeEventListener('change', listener));
  }

  /**
   * Apply the --app-font-scale variable that styles.scss's html rule reads
   * (`font-size: calc(100% * var(--app-font-scale, 1))`). The default scale
   * removes the variable entirely rather than setting it to 1, so the CSS
   * fallback stays in control.
   */
  private applyFontScale(scale: number): void {
    const htmlElement = this.document.documentElement;

    if (scale === DEFAULT_FONT_SCALE) {
      htmlElement.style.removeProperty(FONT_SCALE);
    } else {
      htmlElement.style.setProperty(FONT_SCALE, String(scale));
    }
  }

  /**
   * Toggle the high-contrast class on the document root.
   */
  private applyHighContrast(enabled: boolean): void {
    const htmlElement = this.document.documentElement;

    if (enabled) {
      htmlElement.classList.add('high-contrast');
    } else {
      htmlElement.classList.remove('high-contrast');
    }
  }

  /**
   * Toggle the reduced-motion class on the document root.
   */
  private applyReducedMotion(enabled: boolean): void {
    const htmlElement = this.document.documentElement;

    if (enabled) {
      htmlElement.classList.add('reduced-motion');
    } else {
      htmlElement.classList.remove('reduced-motion');
    }
  }
}
