import { Timestamp } from '@angular/fire/firestore';

export interface User {
  id: string;                    // Firebase Auth UID
  email: string;
  displayName: string;           // '' when the sign-in names nobody; displays read a catalog word
  photoURL?: string;
  createdAt: Timestamp;
  lastLoginAt: Timestamp;
  preferences: UserPreferences;
  subscription?: UserSubscription; // Absent = free tier
}

export type SubscriptionTier = 'free' | 'premium';

/**
 * Subscription state. General (free) users can store up to
 * FREE_TIER_RECEIPT_IMAGE_LIMIT receipt images; a paid premium upgrade
 * that lifts the limit will be offered in a future release, so billing
 * metadata (renewal, payment reference) will be added here when it lands.
 */
export interface UserSubscription {
  tier: SubscriptionTier;
}

/**
 * Default maximum stored receipt images for free-tier (general) users.
 * Tunable at runtime via Remote Config (docs/remote-config.md); this
 * constant is the in-app fallback when no remote value is available.
 */
export const FREE_TIER_RECEIPT_IMAGE_LIMIT = 200;

export type LLMProvider = 'gemini' | 'openai' | 'claude';

/**
 * Per-provider API keys. Stored at users/{uid}/secrets/providers rather than
 * on UserPreferences, so they no longer ride along in every snapshot of the
 * broadly-subscribed user document. Field names match LLMProvider so
 * secrets[provider] type-checks.
 */
export interface ProviderSecrets {
  gemini?: string;
  openai?: string;
  claude?: string;
}

/**
 * How older builds stored the keys on the preferences map. Read only by the
 * one-time migration in ProviderKeyService.
 */
export interface LegacyProviderApiKeys {
  geminiApiKey?: string;
  openaiApiKey?: string;
  claudeApiKey?: string;
}

/**
 * Which provider serves each feature. The keys are AIFeatureType, which
 * CloudLLMProviderService indexes this map by directly — a key spelled
 * differently there resolves to undefined rather than to a provider.
 */
export interface LLMProviderPreferences {
  receiptScanning: LLMProvider;
  categorization: LLMProvider;
  insights: LLMProvider;
  search: LLMProvider;
  translation: LLMProvider;
}

export const DEFAULT_LLM_PROVIDER_PREFERENCES: LLMProviderPreferences = {
  receiptScanning: 'gemini',
  categorization: 'gemini',
  insights: 'gemini',
  search: 'gemini',
  translation: 'gemini',
};

/** The five dashboard cards, in the fixed phone order (#87). */
export type DashboardCardId = 'recent' | 'upcoming' | 'chart' | 'insights' | 'budgets';

export const DASHBOARD_CARD_IDS: readonly DashboardCardId[] =
  ['recent', 'upcoming', 'chart', 'insights', 'budgets'];

/** An account's dashboard arrangement. `hidden` cards are not rendered at all. */
export interface DashboardLayout {
  order: DashboardCardId[];
  hidden: DashboardCardId[];
}

/**
 * The arrangement as stored. Ids stay raw strings, because a later build's
 * card must survive a write from this one; effectiveDashboardLayout() filters
 * them for rendering. Each field is written or deleted on its own, so either
 * may be absent: no `order` is the default order, no `hidden` hides nothing.
 */
export interface StoredDashboardLayout {
  order?: string[];
  hidden?: string[];
}

export interface UserPreferences {
  baseCurrency: string;          // ISO 4217 code (e.g., 'USD', 'THB')
  language: string;              // 'en', 'zh-Hant', 'ja'
  dateFormat: string;            // 'auto' (follow the language), 'MM/DD/YYYY', 'DD/MM/YYYY', 'YYYY-MM-DD'
  theme: 'light' | 'dark' | 'system';
  defaultCategories: string[];   // Category IDs to show first
  llmProviderPreferences?: LLMProviderPreferences; // Per-feature LLM provider selection
  enableRagInsights?: boolean;   // Legacy on/off RAG toggle. Kept and dual-written on save so
                                 // older installed clients keep working; never read directly —
                                 // use effectiveRagLevel().
  ragInsightsLevel?: RagInsightsLevel; // Tiered RAG grounding depth. Absent = derive from the
                                       // legacy boolean (true→'standard', else 'off').
  enableAppLock?: boolean;       // Absent = off. Requires a credential on this device.
  appLockTimeoutMinutes?: number; // Grace period after backgrounding; absent = default.
  enableUsageAnalytics?: boolean; // Premium only, absent = off. Ignored on the free tier,
                                  // where collection is always on — see docs/analytics.md.
  fontScale?: number;             // UI text scale; absent or off-list = default.
  highContrast?: boolean;         // Absent = off.
  reducedMotion?: boolean;        // Absent = off.
  enableReminders?: boolean;      // Absent = off. Local notifications only, and
                                  // per-device: the OS permission and the sent
                                  // log both live on the device, so this asks
                                  // for reminders rather than guaranteeing them.
  enableWeeklyRecap?: boolean;    // Absent = off. Asks for the weekly recap; the
                                  // week already dismissed and the narrative
                                  // generated for it are per-device, so each
                                  // device gets its own look at the same week.
  onboardingCompleted?: boolean;  // Absent = not yet completed; the first-run welcome is offered.
  dashboardLayout?: StoredDashboardLayout; // Absent = the default order, nothing hidden.
  /**
   * How long a deleted transaction's Undo stays offered, in seconds, one of
   * UNDO_WINDOW_SECONDS; 0 runs no timer, and offers it while the page is
   * open and on screen. Absent, or a value off that list, is ten seconds
   * (effectiveUndoWindowMs).
   */
  undoWindowSeconds?: number;
  /**
   * Whether the single-key shortcuts, n and ?, act (WCAG 2.1.4). Absent is
   * on; false turns them off, and each key then reaches the page as typed
   * (characterShortcutsEnabled). The chords, Ctrl/Cmd+K and Ctrl/Cmd+Z,
   * are not single keys and never read it.
   */
  characterShortcuts?: boolean;
}

/** Auto-lock delays offered in settings, in minutes. 0 locks immediately. */
export const APP_LOCK_TIMEOUT_MINUTES: readonly number[] = [0, 1, 5, 15, 60];

export const DEFAULT_APP_LOCK_TIMEOUT_MINUTES = 5;

/** Whether the account asked for an app lock. Absent means off. */
export function appLockEnabled(prefs: UserPreferences | null | undefined): boolean {
  return prefs?.enableAppLock === true;
}

/**
 * Resolve the auto-lock delay, tolerating values written by other builds the
 * same way effectiveRagLevel() tolerates unknown levels.
 */
export function effectiveAppLockTimeoutMinutes(
  prefs: UserPreferences | null | undefined
): number {
  const stored = prefs?.appLockTimeoutMinutes;
  if (typeof stored === 'number' && APP_LOCK_TIMEOUT_MINUTES.includes(stored)) {
    return stored;
  }
  return DEFAULT_APP_LOCK_TIMEOUT_MINUTES;
}

/** UI text scales offered in settings. 1 is the platform default size. */
export const FONT_SCALES: readonly number[] = [1, 1.15, 1.3];

export const DEFAULT_FONT_SCALE = 1;

/**
 * Resolve the UI text scale, tolerating values written by other builds the
 * same way effectiveAppLockTimeoutMinutes() tolerates unknown timeouts.
 */
export function effectiveFontScale(prefs: UserPreferences | null | undefined): number {
  const stored = prefs?.fontScale;
  if (typeof stored === 'number' && FONT_SCALES.includes(stored)) {
    return stored;
  }
  return DEFAULT_FONT_SCALE;
}

/** The times to undo a delete offered in settings, in seconds, off (0) last. */
export const UNDO_WINDOW_SECONDS: readonly number[] = [10, 30, 120, 0];

export const DEFAULT_UNDO_WINDOW_SECONDS = 10;

/**
 * Resolve how long a deleted transaction's Undo stays offered, in
 * milliseconds, 0 when the account turned the window off. Anything but an
 * offered length, absent or written by another build, is the default, the
 * way effectiveAppLockTimeoutMinutes() tolerates unknown delays.
 */
export function effectiveUndoWindowMs(prefs: UserPreferences | null | undefined): number {
  const stored = prefs?.undoWindowSeconds;
  const seconds = typeof stored === 'number' && UNDO_WINDOW_SECONDS.includes(stored)
    ? stored
    : DEFAULT_UNDO_WINDOW_SECONDS;
  return seconds * 1000;
}

/**
 * An offered time to undo a delete in the reader's words, as the setting
 * lists it and the sentence heard after a delete names it: seconds under a
 * minute, minutes from one up, and the setting's own words for 0, the window
 * turned off. The parameter is named `t` so the i18n gate sees the keys.
 */
export function undoWindowLabel(
  seconds: number,
  t: (key: string, params?: Record<string, string | number>) => string
): string {
  if (seconds === 0) return t('settings.undoWindowOff');
  return seconds < 60
    ? t('settings.undoWindowSeconds', { seconds })
    : t('settings.undoWindowMinutes', { minutes: seconds / 60 });
}

export function isDashboardCardId(id: unknown): id is DashboardCardId {
  return typeof id === 'string' && (DASHBOARD_CARD_IDS as readonly string[]).includes(id);
}

/** Drop unknown and repeated ids, keeping the first occurrence's position. */
function knownDashboardCardIds(ids: unknown): DashboardCardId[] {
  if (!Array.isArray(ids)) return [];
  const seen = new Set<DashboardCardId>();
  const result: DashboardCardId[] = [];
  for (const id of ids) {
    if (isDashboardCardId(id) && !seen.has(id)) {
      seen.add(id);
      result.push(id);
    }
  }
  return result;
}

/**
 * Resolve the dashboard arrangement, tolerating the same kinds of drift
 * effectiveFontScale tolerates: a non-array degrades to the default, and
 * unknown or repeated ids are dropped. A known card missing from the stored
 * order is appended in default order, so a card a later build adds still
 * appears for an account that saved before it existed.
 */
export function effectiveDashboardLayout(prefs: UserPreferences | null | undefined): DashboardLayout {
  const stored = prefs?.dashboardLayout;
  return { order: resolveDashboardOrder(stored?.order), hidden: knownDashboardCardIds(stored?.hidden) };
}

/** A stored order's known ids, then every known card it lacks, in default order. */
export function resolveDashboardOrder(ids: unknown): DashboardCardId[] {
  const order = knownDashboardCardIds(ids);
  for (const id of DASHBOARD_CARD_IDS) {
    if (!order.includes(id)) {
      order.push(id);
    }
  }
  return order;
}

/** Whether the account asked for a higher-contrast palette. Absent means off. */
export function highContrastEnabled(prefs: UserPreferences | null | undefined): boolean {
  return prefs?.highContrast === true;
}

/** Whether the account asked to reduce interface motion. Absent means off. */
export function reducedMotionRequested(prefs: UserPreferences | null | undefined): boolean {
  return prefs?.reducedMotion === true;
}

/**
 * Whether n and ? act for this account. Absent means on, as the keys have
 * always been; only a stored false turns them off, so a value that is not a
 * boolean leaves them on.
 */
export function characterShortcutsEnabled(prefs: UserPreferences | null | undefined): boolean {
  return prefs?.characterShortcuts !== false;
}

/** Whether the account asked for budget and bill reminders. Absent means off. */
export function remindersEnabled(prefs: UserPreferences | null | undefined): boolean {
  return prefs?.enableReminders === true;
}

/** Whether the account asked for the weekly spending recap. Absent means off. */
export function weeklyRecapEnabled(prefs: UserPreferences | null | undefined): boolean {
  return prefs?.enableWeeklyRecap === true;
}

/** The account's tier. No subscription record means the free tier. */
export function subscriptionTier(user: User | null | undefined): SubscriptionTier {
  return user?.subscription?.tier ?? 'free';
}

/**
 * Whether anonymous usage statistics are collected for this account.
 *
 * Free tier: always. Usage statistics are part of what the free tier gives
 * back, so `enableUsageAnalytics` is not consulted at all — a stored `false`
 * from a lapsed premium account does not disable collection.
 *
 * Premium: the stored preference, absent meaning off. Turning collection off is
 * a paid entitlement.
 *
 * No account: never. A signed-out session and the window before the user
 * document arrives both land here, and neither can be attributed to a tier, so
 * both stay silent. Analytics is not initialised while this is false, so "off"
 * means no request was made rather than a suppressed one.
 */
export function usageAnalyticsEnabled(user: User | null | undefined): boolean {
  if (!user) {
    return false;
  }
  if (subscriptionTier(user) === 'premium') {
    return user.preferences?.enableUsageAnalytics === true;
  }
  return true;
}

/**
 * The currency this account's totals are expressed in.
 *
 * Seventeen files used to spell this out themselves, and they did not agree:
 * ten wrote `?? 'USD'` and the rest `|| 'USD'`, which differ for a preference
 * saved as an empty string — one yields no currency at all. `CurrencyService`
 * also carried a `baseCurrency` signal, but nothing ever wrote to it, so it
 * read USD for everyone; it has been removed in favour of this.
 *
 * A pure function over the user rather than a service accessor, so nothing has
 * to inject anything to ask, and a test that already has a user needs no extra
 * stubbing to answer it.
 */
export function baseCurrencyOf(user: User | null | undefined): string {
  return user?.preferences?.baseCurrency || 'USD';
}

/** Whether this account is allowed to turn usage statistics off. */
export function canDisableUsageAnalytics(user: User | null | undefined): boolean {
  return subscriptionTier(user) === 'premium';
}

/** Detail-grounding depth for AI insights — a token/latency vs. detail trade-off. */
export type RagInsightsLevel = 'off' | 'light' | 'standard' | 'deep';

export const RAG_INSIGHTS_LEVELS: readonly RagInsightsLevel[] = ['off', 'light', 'standard', 'deep'];

export interface RagTierConfig {
  topExpenses: number;          // cap for the "Top expenses" section
  anomalies: number;            // cap for "Unusual amounts"; 0 = omit the section entirely
  categoryDeltas: number;       // cap for "Category changes"
  baselineWindowMonths: number; // trailing anomaly-baseline window; 0 = no history query needed
}

export const RAG_TIER_CONFIGS: Record<Exclude<RagInsightsLevel, 'off'>, RagTierConfig> = {
  light:    { topExpenses: 3,  anomalies: 0,  categoryDeltas: 5,  baselineWindowMonths: 0 },
  standard: { topExpenses: 10, anomalies: 5,  categoryDeltas: 5,  baselineWindowMonths: 6 },
  deep:     { topExpenses: 20, anomalies: 10, categoryDeltas: 10, baselineWindowMonths: 12 },
};

/**
 * Resolve the RAG level from preferences, tolerating unknown stored values
 * and migrating the legacy boolean (true→'standard', otherwise 'off').
 */
export function effectiveRagLevel(prefs: UserPreferences | null | undefined): RagInsightsLevel {
  const level = prefs?.ragInsightsLevel;
  if (level && RAG_INSIGHTS_LEVELS.includes(level)) {
    return level;
  }
  return prefs?.enableRagInsights ? 'standard' : 'off';
}

export const DEFAULT_USER_PREFERENCES: UserPreferences = {
  baseCurrency: 'USD',
  language: 'en',
  // 'auto' follows the chosen language rather than pinning a pattern; an
  // account that explicitly picked one keeps it (ADR 0058).
  dateFormat: 'auto',
  theme: 'system',
  defaultCategories: []
};
