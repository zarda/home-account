import {
  ANALYTICS_EVENTS,
  ANALYTICS_EVENT_NAMES,
  AnalyticsEventName,
  AnalyticsEventParams,
  validateAnalyticsParams,
} from './analytics-events';

describe('the analytics taxonomy', () => {
  it('should use snake_case event names within the GA4 length limit', () => {
    for (const name of ANALYTICS_EVENT_NAMES) {
      expect(name).withContext(name).toMatch(/^[a-z][a-z0-9_]*$/);
      expect(name.length).withContext(name).toBeLessThanOrEqual(40);
    }
  });

  it('should stay inside the GA4 event and parameter ceilings', () => {
    expect(ANALYTICS_EVENT_NAMES.length).toBeLessThanOrEqual(500);

    for (const [name, definition] of Object.entries(ANALYTICS_EVENTS)) {
      const params = Object.keys(definition.params);
      expect(params.length).withContext(name).toBeLessThanOrEqual(25);

      for (const param of params) {
        expect(param).withContext(`${name}.${param}`).toMatch(/^[a-z][a-z0-9_]*$/);
        expect(param.length).withContext(`${name}.${param}`).toBeLessThanOrEqual(40);
      }
    }
  });

  it('should enumerate every parameter value', () => {
    for (const [name, definition] of Object.entries(ANALYTICS_EVENTS)) {
      for (const [param, values] of Object.entries(definition.params)) {
        expect(values.length).withContext(`${name}.${param}`).toBeGreaterThan(0);

        for (const value of values) {
          expect(value.length).withContext(`${name}.${param}=${value}`).toBeLessThanOrEqual(100);
        }
      }
    }
  });

  it('should record the release each event shipped in', () => {
    for (const [name, definition] of Object.entries(ANALYTICS_EVENTS)) {
      expect(definition.since).withContext(name).toMatch(/^\d+\.\d+\.\d+$/);
    }
  });

  it('types each parameter as the union of its declared values', () => {
    type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
    type Declared<E extends AnalyticsEventName> = (typeof ANALYTICS_EVENTS)[E]['params'];
    type Unequal = {
      [E in AnalyticsEventName]: {
        [K in keyof Declared<E>]: Same<
          AnalyticsEventParams<E>[K],
          Extract<Declared<E>[K], readonly string[]>[number]
        > extends true
          ? never
          : `${E}.${K & string}`;
      }[keyof Declared<E>];
    }[AnalyticsEventName];
    type Widened = {
      [E in AnalyticsEventName]: {
        [K in keyof AnalyticsEventParams<E>]: string extends AnalyticsEventParams<E>[K]
          ? `${E}.${K & string}`
          : never;
      }[keyof AnalyticsEventParams<E>];
    }[AnalyticsEventName];
    const noneWidened: [Widened] extends [never] ? true : Widened = true;
    const noneUnequal: [Unequal] extends [never] ? true : Unequal = true;
    const exact: Same<
      AnalyticsEventParams<'report_view'>['report_type'],
      'spending_analysis' | 'category_breakdown' | 'monthly_comparison' | 'insights' | 'forecast'
    > = true;

    expect(noneWidened).withContext('no parameter of any event is typed as any string').toBeTrue();
    expect(noneUnequal)
      .withContext('each parameter of each event is typed as exactly the values its event declares')
      .toBeTrue();
    expect(exact).withContext('report_view.report_type accepts exactly its five declared values').toBeTrue();
  });
});

describe('validateAnalyticsParams', () => {
  it('should accept a payload that matches the taxonomy', () => {
    expect(
      validateAnalyticsParams('transaction_add', {
        method: 'manual',
        type: 'expense',
        has_tags: 'false',
        has_location: 'false',
        receipt_image_count: '0',
      })
    ).toEqual({
      method: 'manual',
      type: 'expense',
      has_tags: 'false',
      has_location: 'false',
      receipt_image_count: '0',
    });
  });

  it('should accept an event that declares no parameters', () => {
    expect(validateAnalyticsParams('budget_create', {})).toEqual({});
  });

  it('should reject an unknown event', () => {
    expect(validateAnalyticsParams('transaction_deleted', {})).toBeNull();
  });

  it('should reject a parameter the taxonomy does not declare', () => {
    expect(
      validateAnalyticsParams('transaction_add', {
        method: 'manual',
        type: 'expense',
        has_tags: 'false',
        has_location: 'false',
        receipt_image_count: '0',
        merchant: 'Blue Bottle Coffee',
      })
    ).toBeNull();
  });

  it('should reject a value outside the enumeration', () => {
    const full = {
      outcome: 'ok', path: 'camera', engine: 'cloud', provider: 'gemini', failure: 'none', duration: 'under_5s',
    };
    expect(validateAnalyticsParams('receipt_import', full)).withContext('the payload is complete').not.toBeNull();
    expect(validateAnalyticsParams('receipt_import', { ...full, outcome: 'partially_ok' })).toBeNull();
  });

  it('refuses the two transaction_add values no sender ever produced', () => {
    const sent = {
      method: 'manual', type: 'expense', has_tags: 'false', has_location: 'false', receipt_image_count: '0',
    };
    const why = 'declared for a wizard send that was never written; the wizard confirms through receipt_confirm';
    expect(validateAnalyticsParams('transaction_add', sent)).not.toBeNull();
    expect(validateAnalyticsParams('transaction_add', { ...sent, method: 'receipt_scan', type: 'income' }))
      .not.toBeNull();
    expect(validateAnalyticsParams('transaction_add', { ...sent, method: 'ai_import' })).withContext(why).toBeNull();
    expect(validateAnalyticsParams('transaction_add', { ...sent, type: 'mixed' })).withContext(why).toBeNull();
  });

  it('accepts a full receipt_import payload and rejects one missing a dimension', () => {
    const full = {
      outcome: 'failed', path: 'camera', engine: 'cloud_after_native',
      provider: 'gemini', failure: 'timeout', duration: '15s_to_60s',
    };
    expect(validateAnalyticsParams('receipt_import', full)).toEqual(full);
    // eslint-disable-next-line @typescript-eslint/no-unused-vars -- _omitted only names the key the rest leaves out
    const { path: _omitted, ...missingPath } = full;
    expect(validateAnalyticsParams('receipt_import', missingPath))
      .withContext("dropped whole, which is why a branch that never chose an engine sends 'none'")
      .toBeNull();
  });

  it('accepts a full receipt_confirm payload and rejects one missing a dimension or carrying a raw count', () => {
    const full = { path: 'form', engine: 'native_after_cloud', type_flagged: 'several', type_flipped: 'one' };
    expect(validateAnalyticsParams('receipt_confirm', full)).toEqual(full);
    // eslint-disable-next-line @typescript-eslint/no-unused-vars -- _omitted only names the key the rest leaves out
    const { type_flipped: _omitted, ...missingFlipped } = full;
    expect(validateAnalyticsParams('receipt_confirm', missingFlipped)).toBeNull();
    expect(validateAnalyticsParams('receipt_confirm', { ...full, type_flagged: 2 })).toBeNull();
  });

  it('should reject free text even in a declared parameter', () => {
    expect(
      validateAnalyticsParams('settings_change', { setting: 'note: bought coffee' })
    ).toBeNull();
  });

  it('should reject objects, and numbers whose stringified value is not enumerated', () => {
    expect(
      validateAnalyticsParams('transaction_add', {
        method: 1,
        type: 'expense',
        has_tags: false,
        has_location: false,
        receipt_image_count: 0,
      })
    ).toBeNull();
    expect(
      validateAnalyticsParams('transaction_add', {
        method: { toString: () => 'manual' },
        type: 'expense',
        has_tags: false,
        has_location: false,
        receipt_image_count: 0,
      })
    ).toBeNull();
  });

  it('should accept a boolean for an enumerated true/false parameter', () => {
    expect(validateAnalyticsParams('transaction_search', { has_filters: true })).toEqual({
      has_filters: 'true',
    });
    expect(validateAnalyticsParams('transaction_search', { has_filters: false })).toEqual({
      has_filters: 'false',
    });
  });

  it('should coerce the transaction_add usage flags and image count', () => {
    expect(
      validateAnalyticsParams('transaction_add', {
        method: 'manual',
        type: 'expense',
        has_tags: true,
        has_location: false,
        receipt_image_count: 5,
      })
    ).toEqual({
      method: 'manual',
      type: 'expense',
      has_tags: 'true',
      has_location: 'false',
      receipt_image_count: '5',
    });
  });

  it('should accept an already-stringified image count', () => {
    expect(
      validateAnalyticsParams('transaction_add', {
        method: 'manual',
        type: 'expense',
        has_tags: false,
        has_location: false,
        receipt_image_count: '3',
      })
    ).toEqual(
      jasmine.objectContaining({ receipt_image_count: '3' })
    );
  });

  it('should reject an image count outside the enumerated range', () => {
    expect(
      validateAnalyticsParams('transaction_add', {
        method: 'manual',
        type: 'expense',
        has_tags: false,
        has_location: false,
        receipt_image_count: 6,
      })
    ).toBeNull();
  });

  it('should reject a payload missing a declared parameter', () => {
    expect(validateAnalyticsParams('transaction_add', { method: 'manual' })).toBeNull();
  });
});
