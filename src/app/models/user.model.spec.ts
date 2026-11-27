import {
  DASHBOARD_CARD_IDS,
  DEFAULT_FONT_SCALE,
  DEFAULT_LLM_PROVIDER_PREFERENCES,
  DEFAULT_USER_PREFERENCES,
  DashboardCardId,
  RAG_INSIGHTS_LEVELS,
  RAG_TIER_CONFIGS,
  RagInsightsLevel,
  StoredDashboardLayout,
  UNDO_WINDOW_SECONDS,
  User,
  UserPreferences,
  baseCurrencyOf,
  canDisableUsageAnalytics,
  characterShortcutsEnabled,
  effectiveDashboardLayout,
  effectiveFontScale,
  effectiveRagLevel,
  effectiveUndoWindowMs,
  highContrastEnabled,
  reducedMotionRequested,
  remindersEnabled,
  subscriptionTier,
  usageAnalyticsEnabled,
  weeklyRecapEnabled,
} from './user.model';

describe('effectiveRagLevel', () => {
  const prefs = (overrides: Partial<UserPreferences>): UserPreferences => ({
    ...DEFAULT_USER_PREFERENCES,
    ...overrides,
  });

  it('should be off for missing preferences', () => {
    expect(effectiveRagLevel(undefined)).toBe('off');
    expect(effectiveRagLevel(null)).toBe('off');
  });

  it('should be off when neither field is set', () => {
    expect(effectiveRagLevel(prefs({}))).toBe('off');
  });

  it('should migrate the legacy boolean: true maps to standard', () => {
    expect(effectiveRagLevel(prefs({ enableRagInsights: true }))).toBe('standard');
  });

  it('should migrate the legacy boolean: false maps to off', () => {
    expect(effectiveRagLevel(prefs({ enableRagInsights: false }))).toBe('off');
  });

  it('should let an explicit level win over the legacy boolean', () => {
    expect(effectiveRagLevel(prefs({ ragInsightsLevel: 'light', enableRagInsights: true }))).toBe('light');
    expect(effectiveRagLevel(prefs({ ragInsightsLevel: 'deep', enableRagInsights: false }))).toBe('deep');
    expect(effectiveRagLevel(prefs({ ragInsightsLevel: 'off', enableRagInsights: true }))).toBe('off');
  });

  it('should fall back to the boolean when the stored level is unknown', () => {
    const corrupt = prefs({ ragInsightsLevel: 'bogus' as RagInsightsLevel, enableRagInsights: true });
    expect(effectiveRagLevel(corrupt)).toBe('standard');
    const corruptOff = prefs({ ragInsightsLevel: 'bogus' as RagInsightsLevel });
    expect(effectiveRagLevel(corruptOff)).toBe('off');
  });
});

describe('effectiveFontScale', () => {
  const prefs = (overrides: Partial<UserPreferences>): UserPreferences => ({
    ...DEFAULT_USER_PREFERENCES,
    ...overrides,
  });

  it('should default for missing preferences', () => {
    expect(effectiveFontScale(undefined)).toBe(DEFAULT_FONT_SCALE);
    expect(effectiveFontScale(null)).toBe(DEFAULT_FONT_SCALE);
  });

  it('should default when the field is absent', () => {
    expect(effectiveFontScale(prefs({}))).toBe(DEFAULT_FONT_SCALE);
  });

  it('should report a stored scale that is on the list', () => {
    expect(effectiveFontScale(prefs({ fontScale: 1.15 }))).toBe(1.15);
    expect(effectiveFontScale(prefs({ fontScale: 1.3 }))).toBe(1.3);
  });

  it('should fall back to the default for a scale off the list', () => {
    expect(effectiveFontScale(prefs({ fontScale: 2 }))).toBe(DEFAULT_FONT_SCALE);
  });

  it('should tolerate junk written by another build', () => {
    const corrupt = prefs({ fontScale: 'large' as unknown as number });
    expect(effectiveFontScale(corrupt)).toBe(DEFAULT_FONT_SCALE);
  });
});

describe('the time to undo a delete', () => {
  const prefs = (overrides: Partial<UserPreferences>): UserPreferences => ({
    ...DEFAULT_USER_PREFERENCES,
    ...overrides,
  });

  it('effectiveUndoWindowMs reads an offered length, 0 as off, and falls back to ten seconds', () => {
    expect(UNDO_WINDOW_SECONDS).withContext('the lengths the setting offers, in seconds, off last').toEqual([10, 30, 120, 0]);
    expect(effectiveUndoWindowMs(prefs({ undoWindowSeconds: 10 }))).toBe(10_000);
    expect(effectiveUndoWindowMs(prefs({ undoWindowSeconds: 30 }))).toBe(30_000);
    expect(effectiveUndoWindowMs(prefs({ undoWindowSeconds: 120 }))).toBe(120_000);
    expect(effectiveUndoWindowMs(prefs({ undoWindowSeconds: 0 }))).withContext('turned off').toBe(0);

    expect(effectiveUndoWindowMs(undefined)).withContext('no preferences').toBe(10_000);
    expect(effectiveUndoWindowMs(null)).withContext('no account').toBe(10_000);
    expect(effectiveUndoWindowMs(prefs({}))).withContext('never chosen').toBe(10_000);
    expect(DEFAULT_USER_PREFERENCES.undoWindowSeconds).withContext('left out of a new account').toBeUndefined();

    const written: [string, unknown][] = [
      ['a length the setting does not offer', 45],
      ['a negative', -10],
      ['NaN', NaN],
      ['Infinity', Infinity],
      ['a string', '30'],
      ['null', null],
      ['a boolean', true],
    ];
    for (const [what, value] of written) {
      expect(effectiveUndoWindowMs(prefs({ undoWindowSeconds: value as number })))
        .withContext(`${what}, as another build might write`)
        .toBe(10_000);
    }
  });
});

describe('effectiveDashboardLayout', () => {
  const prefs = (overrides: Partial<UserPreferences>): UserPreferences => ({
    ...DEFAULT_USER_PREFERENCES,
    ...overrides,
  });
  const defaultOrder: DashboardCardId[] = ['recent', 'upcoming', 'chart', 'insights', 'budgets'];

  it('defaults to the fixed phone order with nothing hidden when absent', () => {
    expect(effectiveDashboardLayout(undefined)).toEqual({ order: defaultOrder, hidden: [] });
    expect(effectiveDashboardLayout(null)).toEqual({ order: defaultOrder, hidden: [] });
    expect(effectiveDashboardLayout(prefs({}))).toEqual({ order: defaultOrder, hidden: [] });
  });

  it('appends cards missing from a partial order, in default order', () => {
    const layout = effectiveDashboardLayout(
      prefs({ dashboardLayout: { order: ['chart', 'recent'], hidden: [] } })
    );
    expect(layout.order).toEqual(['chart', 'recent', 'upcoming', 'insights', 'budgets']);
  });

  it('drops an unknown id and a duplicate from the stored order', () => {
    const corrupt: StoredDashboardLayout = {
      order: ['chart', 'bogus', 'chart', 'recent'],
      hidden: []
    };
    const layout = effectiveDashboardLayout(prefs({ dashboardLayout: corrupt }));
    expect(layout.order).toEqual(['chart', 'recent', 'upcoming', 'insights', 'budgets']);
  });

  it('falls back to the default order when the stored order is not an array', () => {
    const corrupt = { order: 'nonsense', hidden: [] } as unknown as StoredDashboardLayout;
    const layout = effectiveDashboardLayout(prefs({ dashboardLayout: corrupt }));
    expect(layout.order).toEqual(defaultOrder);
  });

  it('drops an unknown id and a duplicate from hidden', () => {
    const corrupt: StoredDashboardLayout = {
      order: [],
      hidden: ['insights', 'x', 'insights']
    };
    const layout = effectiveDashboardLayout(prefs({ dashboardLayout: corrupt }));
    expect(layout.hidden).toEqual(['insights']);
  });

  it('never aliases DASHBOARD_CARD_IDS', () => {
    const layout = effectiveDashboardLayout(undefined);
    layout.order.push('recent');
    layout.hidden.push('chart');
    expect(DASHBOARD_CARD_IDS).toEqual(['recent', 'upcoming', 'chart', 'insights', 'budgets']);
  });

  it('resolves the default order for a stored hidden with no order', () => {
    const layout = effectiveDashboardLayout(prefs({ dashboardLayout: { hidden: ['chart'] } }));
    expect(layout).toEqual({ order: defaultOrder, hidden: ['chart'] });
  });

  it('never renders a card this build does not know, and leaves the stored value as it was', () => {
    const stored: StoredDashboardLayout = { order: ['goals', 'chart'], hidden: ['savings', 'recent'] };
    const layout = effectiveDashboardLayout(prefs({ dashboardLayout: stored }));
    expect(layout).toEqual({
      order: ['chart', 'recent', 'upcoming', 'insights', 'budgets'],
      hidden: ['recent']
    });
    expect(stored).toEqual({ order: ['goals', 'chart'], hidden: ['savings', 'recent'] });
  });
});

describe('highContrastEnabled', () => {
  const prefs = (overrides: Partial<UserPreferences>): UserPreferences => ({
    ...DEFAULT_USER_PREFERENCES,
    ...overrides,
  });

  it('should be off for missing preferences', () => {
    expect(highContrastEnabled(undefined)).toBeFalse();
    expect(highContrastEnabled(null)).toBeFalse();
  });

  it('should be off when the field is absent', () => {
    expect(highContrastEnabled(prefs({}))).toBeFalse();
  });

  it('should be on only for a stored true', () => {
    expect(highContrastEnabled(prefs({ highContrast: true }))).toBeTrue();
  });

  it('should require exactly true, tolerating junk', () => {
    expect(highContrastEnabled(prefs({ highContrast: false }))).toBeFalse();
    const corrupt = prefs({ highContrast: 'yes' as unknown as boolean });
    expect(highContrastEnabled(corrupt)).toBeFalse();
  });
});

describe('reducedMotionRequested', () => {
  const prefs = (overrides: Partial<UserPreferences>): UserPreferences => ({
    ...DEFAULT_USER_PREFERENCES,
    ...overrides,
  });

  it('should be off for missing preferences', () => {
    expect(reducedMotionRequested(undefined)).toBeFalse();
    expect(reducedMotionRequested(null)).toBeFalse();
  });

  it('should be off when the field is absent', () => {
    expect(reducedMotionRequested(prefs({}))).toBeFalse();
  });

  it('should be on only for a stored true', () => {
    expect(reducedMotionRequested(prefs({ reducedMotion: true }))).toBeTrue();
  });

  it('should require exactly true, tolerating junk', () => {
    expect(reducedMotionRequested(prefs({ reducedMotion: false }))).toBeFalse();
    const corrupt = prefs({ reducedMotion: 'yes' as unknown as boolean });
    expect(reducedMotionRequested(corrupt)).toBeFalse();
  });
});

describe('characterShortcutsEnabled', () => {
  const prefs = (overrides: Partial<UserPreferences>): UserPreferences => ({
    ...DEFAULT_USER_PREFERENCES,
    ...overrides,
  });

  it('is on for missing preferences, and for an account that never chose', () => {
    expect(characterShortcutsEnabled(undefined)).toBeTrue();
    expect(characterShortcutsEnabled(null)).toBeTrue();
    expect(characterShortcutsEnabled(prefs({}))).toBeTrue();
    expect(characterShortcutsEnabled(prefs({ characterShortcuts: true }))).toBeTrue();
  });

  it('is off only for a stored false, and leaves the keys on for junk', () => {
    expect(characterShortcutsEnabled(prefs({ characterShortcuts: false }))).toBeFalse();
    const corrupt = prefs({ characterShortcuts: 'no' as unknown as boolean });
    expect(characterShortcutsEnabled(corrupt)).withContext('a value that is not a boolean').toBeTrue();
  });
});

describe('remindersEnabled', () => {
  const prefs = (overrides: Partial<UserPreferences>): UserPreferences => ({
    ...DEFAULT_USER_PREFERENCES,
    ...overrides,
  });

  it('should be off for missing preferences', () => {
    expect(remindersEnabled(undefined)).toBeFalse();
    expect(remindersEnabled(null)).toBeFalse();
  });

  it('should be off when the field is absent', () => {
    expect(remindersEnabled(prefs({}))).toBeFalse();
  });

  it('should be on only for a stored true', () => {
    expect(remindersEnabled(prefs({ enableReminders: true }))).toBeTrue();
  });

  it('should require exactly true, tolerating junk', () => {
    expect(remindersEnabled(prefs({ enableReminders: false }))).toBeFalse();
    const corrupt = prefs({ enableReminders: 'yes' as unknown as boolean });
    expect(remindersEnabled(corrupt)).toBeFalse();
  });

  it('should stay out of the defaults', () => {
    expect('enableReminders' in DEFAULT_USER_PREFERENCES).toBeFalse();
  });
});

describe('weeklyRecapEnabled', () => {
  const prefs = (overrides: Partial<UserPreferences>): UserPreferences => ({
    ...DEFAULT_USER_PREFERENCES,
    ...overrides,
  });

  it('should be off for missing preferences', () => {
    expect(weeklyRecapEnabled(undefined)).toBeFalse();
    expect(weeklyRecapEnabled(null)).toBeFalse();
  });

  it('should be off when the field is absent', () => {
    expect(weeklyRecapEnabled(prefs({}))).toBeFalse();
  });

  it('should be on only for a stored true', () => {
    expect(weeklyRecapEnabled(prefs({ enableWeeklyRecap: true }))).toBeTrue();
  });

  it('should require exactly true, tolerating junk', () => {
    expect(weeklyRecapEnabled(prefs({ enableWeeklyRecap: false }))).toBeFalse();
    const corrupt = prefs({ enableWeeklyRecap: 'yes' as unknown as boolean });
    expect(weeklyRecapEnabled(corrupt)).toBeFalse();
  });

  it('should stay out of the defaults', () => {
    expect('enableWeeklyRecap' in DEFAULT_USER_PREFERENCES).toBeFalse();
  });
});

describe('usageAnalyticsEnabled', () => {
  const user = (overrides: Partial<User> = {}): User =>
    ({ id: 'u1', preferences: { ...DEFAULT_USER_PREFERENCES }, ...overrides }) as User;

  it('should be off with no account', () => {
    // A signed-out session and the window before the user document arrives both
    // land here. Neither can be attributed to a tier, so both stay silent.
    expect(usageAnalyticsEnabled(undefined)).toBeFalse();
    expect(usageAnalyticsEnabled(null)).toBeFalse();
  });

  it('should be on for a free-tier account', () => {
    // No subscription record means free tier, which includes collection.
    expect(usageAnalyticsEnabled(user())).toBeTrue();
    expect(usageAnalyticsEnabled(user({ subscription: { tier: 'free' } }))).toBeTrue();
  });

  it('should ignore a stored opt-out on the free tier', () => {
    // A false left behind by a lapsed premium account must not disable
    // collection the free tier includes.
    const optedOut = user({
      preferences: { ...DEFAULT_USER_PREFERENCES, enableUsageAnalytics: false },
    });

    expect(usageAnalyticsEnabled(optedOut)).toBeTrue();
  });

  it('should honour the stored preference on premium', () => {
    const base = { subscription: { tier: 'premium' as const } };

    expect(
      usageAnalyticsEnabled(
        user({ ...base, preferences: { ...DEFAULT_USER_PREFERENCES, enableUsageAnalytics: false } })
      )
    ).toBeFalse();
    expect(
      usageAnalyticsEnabled(
        user({ ...base, preferences: { ...DEFAULT_USER_PREFERENCES, enableUsageAnalytics: true } })
      )
    ).toBeTrue();
  });

  it('should default premium to off when the preference is absent', () => {
    // Premium is where the choice lives, so an unanswered choice is off.
    expect(usageAnalyticsEnabled(user({ subscription: { tier: 'premium' } }))).toBeFalse();
  });

  it('should require exactly true on premium', () => {
    const loose = user({
      subscription: { tier: 'premium' },
      preferences: {
        ...DEFAULT_USER_PREFERENCES,
        enableUsageAnalytics: 'yes' as unknown as boolean,
      },
    });

    expect(usageAnalyticsEnabled(loose)).toBeFalse();
  });

  it('should stay out of the defaults', () => {
    expect('enableUsageAnalytics' in DEFAULT_USER_PREFERENCES).toBeFalse();
  });
});

describe('baseCurrencyOf', () => {
  const user = (baseCurrency: unknown): User =>
    ({ id: 'u1', preferences: { ...DEFAULT_USER_PREFERENCES, baseCurrency } }) as User;

  it('reports the account preference', () => {
    expect(baseCurrencyOf(user('KRW'))).toBe('KRW');
  });

  it('falls back to USD with no account', () => {
    expect(baseCurrencyOf(null)).toBe('USD');
    expect(baseCurrencyOf(undefined)).toBe('USD');
  });

  it('falls back to USD for a preference saved empty', () => {
    // The reason this is one function now: the seventeen files that used to
    // spell it out disagreed, and the `??` half kept '' — yielding a
    // transaction with no currency at all.
    expect(baseCurrencyOf(user(''))).toBe('USD');
  });

  it('falls back to USD when preferences are absent entirely', () => {
    expect(baseCurrencyOf({ id: 'u1' } as User)).toBe('USD');
  });
});

describe('canDisableUsageAnalytics', () => {
  const user = (tier?: 'free' | 'premium'): User =>
    ({
      id: 'u1',
      preferences: { ...DEFAULT_USER_PREFERENCES },
      ...(tier ? { subscription: { tier } } : {}),
    }) as User;

  it('should be a premium entitlement', () => {
    expect(canDisableUsageAnalytics(user('premium'))).toBeTrue();
  });

  it('should be denied on the free tier and with no account', () => {
    expect(canDisableUsageAnalytics(user())).toBeFalse();
    expect(canDisableUsageAnalytics(user('free'))).toBeFalse();
    expect(canDisableUsageAnalytics(null)).toBeFalse();
  });
});

describe('subscriptionTier', () => {
  it('should treat an absent subscription as the free tier', () => {
    expect(subscriptionTier(null)).toBe('free');
    expect(subscriptionTier({ id: 'u1' } as User)).toBe('free');
  });

  it('should report a stored tier', () => {
    expect(subscriptionTier({ id: 'u1', subscription: { tier: 'premium' } } as User)).toBe(
      'premium'
    );
  });
});

describe('RAG tier configs', () => {
  it('should enumerate all four levels', () => {
    expect(RAG_INSIGHTS_LEVELS).toEqual(['off', 'light', 'standard', 'deep']);
  });

  it('light should skip anomalies and need no history window', () => {
    expect(RAG_TIER_CONFIGS.light).toEqual({
      topExpenses: 3, anomalies: 0, categoryDeltas: 5, baselineWindowMonths: 0,
    });
  });

  it('standard should match the original grounding caps', () => {
    expect(RAG_TIER_CONFIGS.standard).toEqual({
      topExpenses: 10, anomalies: 5, categoryDeltas: 5, baselineWindowMonths: 6,
    });
  });

  it('deep should widen every cap and the history window', () => {
    expect(RAG_TIER_CONFIGS.deep).toEqual({
      topExpenses: 20, anomalies: 10, categoryDeltas: 10, baselineWindowMonths: 12,
    });
  });
});

describe('default LLM provider preferences', () => {
  it('should name a provider for every routed feature', () => {
    // A stored preferences object saved before a feature existed has no key
    // for it, and both read sites spread these defaults over what was stored —
    // so a feature missing here routes to undefined rather than to a provider.
    expect(DEFAULT_LLM_PROVIDER_PREFERENCES.translation)
      .withContext('preferences stored before a feature existed lack its key, and both read sites spread these defaults over them')
      .toBe('gemini');
  });
});
