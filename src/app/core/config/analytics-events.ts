/**
 * The GA4 event taxonomy: every event this app may send, the parameters each
 * one carries, and the complete set of values each parameter may take.
 *
 * It is a typed object, read `as const`, so that one file serves three
 * consumers without any of them drifting: the compiler derives the event
 * names, each event's parameter names and the union of each parameter's
 * values from it, AnalyticsService enforces it at runtime, and
 * scripts/check-analytics-registry.mjs transpiles this file alone and loads
 * the object to hold docs/analytics.md to it. That is why it imports nothing.
 *
 * Every parameter value is enumerated, and that is the privacy boundary rather
 * than a convenience: it is what makes it structurally impossible for an
 * amount, a merchant, a category name, a note or a search term to reach GA4.
 * A parameter whose values cannot be listed in advance does not belong here.
 *
 * Changing this file means updating docs/analytics.md in the same commit; the
 * consistency check enforces that.
 */
export const ANALYTICS_EVENTS = {
  transaction_add: {
    since: '1.16.91',
    params: {
      method: ['manual', 'receipt_scan'],
      type: ['income', 'expense'],
      has_tags: ['true', 'false'],
      has_location: ['true', 'false'],
      receipt_image_count: ['0', '1', '2', '3', '4', '5'],
    },
  },
  transaction_search: {
    since: '1.16.91',
    params: {
      has_filters: ['true', 'false'],
    },
  },
  receipt_import: {
    since: '1.16.91',
    params: {
      outcome: ['ok', 'failed', 'queued_offline'],
      path: ['camera', 'wizard', 'form'],
      engine: ['cloud', 'native', 'cloud_after_native', 'native_after_cloud', 'none'],
      provider: ['gemini', 'openai', 'claude', 'none'],
      failure: [
        'none',
        'rate_limit',
        'auth',
        'network',
        'quota',
        'server',
        'timeout',
        'incomplete',
        'no_provider',
        'nothing_extracted',
        'queue_write',
        'unknown',
      ],
      duration: ['under_5s', '5s_to_15s', '15s_to_60s', 'over_60s', 'none'],
    },
  },
  receipt_confirm: {
    since: '26.10.180',
    params: {
      path: ['camera', 'wizard', 'form'],
      engine: ['cloud', 'native', 'cloud_after_native', 'native_after_cloud', 'none'],
      type_flagged: ['none', 'one', 'several'],
      type_flipped: ['none', 'one', 'several'],
    },
  },
  budget_create: {
    since: '1.16.91',
    params: {},
  },
  budget_exceeded_viewed: {
    since: '1.16.91',
    params: {
      severity: ['warning', 'critical', 'exceeded'],
    },
  },
  report_view: {
    since: '1.16.91',
    params: {
      report_type: [
        'spending_analysis',
        'category_breakdown',
        'monthly_comparison',
        'insights',
        'forecast',
      ],
    },
  },
  ai_assist_used: {
    since: '1.16.91',
    params: {
      feature: [
        'receipt_scan',
        'categorization',
        'pdf_import',
        'search',
        'summary',
        'narrative',
        'translation',
        'recap',
      ],
    },
  },
  settings_change: {
    since: '1.16.91',
    params: {
      setting: [
        'theme',
        'language',
        'currency',
        'font_scale',
        'high_contrast',
        'reduced_motion',
        'undo_window',
        'character_shortcuts',
      ],
    },
  },
  search_history_used: {
    since: '1.23.116',
    params: {
      action: ['reopen', 'refresh', 'apply'],
    },
  },
  household_action: {
    since: '26.9.167',
    params: {
      action: [
        'create',
        'invite',
        'revoke',
        'accept',
        'decline',
        'leave',
        'remove',
        'dissolve',
        'rename',
        'share',
        'unshare',
        'switch',
        'plan_create',
        'plan_delete',
        'goal_link',
        'contribute',
      ],
    },
  },
} as const satisfies Record<string, { since: string; params: Record<string, readonly string[]> }>;

export type AnalyticsEventName = keyof typeof ANALYTICS_EVENTS;

/** Parameter names and their allowed values, for one event. */
type ParamsOf<E extends AnalyticsEventName> = (typeof ANALYTICS_EVENTS)[E]['params'];

/**
 * The typed payload for an event: each declared parameter, by name, typed as
 * the union of the values the taxonomy declares for it, so a wrapper typed
 * from it refuses any other value at compile time. A cast, or a boolean or a
 * number a wrapper takes in place of the listed strings, gets past the type,
 * so `validateAnalyticsParams` still holds every value at runtime.
 */
export type AnalyticsEventParams<E extends AnalyticsEventName> = {
  [K in keyof ParamsOf<E>]: ParamsOf<E>[K] extends readonly (infer V)[] ? V : never;
};

export const ANALYTICS_EVENT_NAMES = Object.keys(ANALYTICS_EVENTS) as AnalyticsEventName[];

/**
 * Strip a payload down to what the taxonomy allows, or reject it entirely.
 *
 * Types disappear at runtime, call sites build these objects from signals
 * and conditionals, and a cast or a coerced boolean or number gets past the
 * compiler's hold on a value, so this is the one check every value meets on
 * its way out. Returning null rather than a cleaned object for an
 * out-of-range value is deliberate: a value nobody enumerated is a sign the
 * call site is passing something derived from user data, and dropping the
 * parameter while still sending the event would hide that. The offending value
 * is never logged, for the same reason it is not sent. A payload that leaves
 * out a declared parameter is rejected too, since GA4 would show the gap as a
 * legitimate "(not set)" bucket rather than as an error.
 *
 * Booleans and numbers are stringified before the check — GA4 params are
 * strings here, and forcing call sites to hand-stringify is how typos like
 * 'yes' get sent. The enumeration stays the boundary: a stringified value
 * still has to appear in the taxonomy's list.
 */
export function validateAnalyticsParams(
  event: string,
  params: Record<string, unknown>
): Record<string, string> | null {
  const declared = (ANALYTICS_EVENTS as Record<string, { params: Record<string, readonly string[]> }>)[
    event
  ];
  if (!declared) {
    return null;
  }

  const allowed = declared.params;
  const validated: Record<string, string> = {};

  for (const [key, value] of Object.entries(params)) {
    const permitted = allowed[key];
    if (!permitted) {
      // A parameter the taxonomy does not declare. Dropping it silently would
      // let an undocumented dimension accumulate in the property.
      return null;
    }
    const asString =
      typeof value === 'boolean' || typeof value === 'number' ? String(value) : value;
    if (typeof asString !== 'string' || !permitted.includes(asString)) {
      return null;
    }
    validated[key] = asString;
  }

  // Every declared parameter must be present: a partially-filled event is a
  // reporting trap, since GA4 shows the gap as a legitimate "(not set)" bucket
  // rather than as an error.
  for (const key of Object.keys(allowed)) {
    if (!(key in validated)) {
      return null;
    }
  }

  return validated;
}
