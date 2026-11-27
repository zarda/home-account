import { TestBed } from '@angular/core/testing';
import { CurrencyService } from './currency.service';
import { FirestoreService } from './firestore.service';
import { PwaService } from './pwa.service';
import { MockFirestoreService } from './testing/mock-firestore.service';
import {
  SUPPORTED_CURRENCIES,
  currencyDecimalPlaces,
  currencyInfoFor,
  isCurrencyCode
} from '../../models';

describe('CurrencyService', () => {
  let service: CurrencyService;
  let mockFirestore: MockFirestoreService;
  /**
   * Attached before the service is injected: initializeRates() runs from its
   * constructor, and a spy attached later would miss it.
   */
  let consoleErrorSpy: jasmine.Spy;

  beforeEach(() => {
    // A rates cache leaked from another spec file would win over the
    // constants under the initialization ladder and clobber the seeded
    // table below a microtask after the seed. Start clean.
    localStorage.removeItem('home-account.exchangeRates');

    // The constructor starts a rates refresh; on CI runners the fetch can
    // succeed and overwrite the seeded rate table below with live values
    // (and write cached rates through the Firestore mock) mid-test.
    // Reject it so specs stay deterministic.
    spyOn(window, 'fetch').and.rejectWith(new Error('network disabled in specs'));
    // Before the inject below: initializeRates() runs from the constructor,
    // so a spy attached any later would miss it.
    consoleErrorSpy = spyOn(console, 'error');

    TestBed.configureTestingModule({
      providers: [
        CurrencyService,
        { provide: FirestoreService, useClass: MockFirestoreService }
      ]
    });

    mockFirestore = TestBed.inject(FirestoreService) as unknown as MockFirestoreService;
    service = TestBed.inject(CurrencyService);

    // Set default exchange rates for testing
    service.exchangeRates.set(new Map([
      ['USD', 1],
      ['EUR', 0.92],
      ['GBP', 0.79],
      ['JPY', 149.5],
      ['THB', 34.5],
      ['KRW', 1320]
    ]));
  });

  afterEach(() => {
    mockFirestore.clearMocks();
  });

  it('an offline start is not an error', async () => {
    await service.ensureRatesLoaded();
    expect(consoleErrorSpy).not.toHaveBeenCalled();
  });

  describe('getExchangeRate', () => {
    it('should return 1 for same currency', () => {
      expect(service.getExchangeRate('USD', 'USD')).toBe(1);
      expect(service.getExchangeRate('EUR', 'EUR')).toBe(1);
      expect(service.getExchangeRate('JPY', 'JPY')).toBe(1);
    });

    it('should calculate rate from USD to other currency', () => {
      const rate = service.getExchangeRate('USD', 'EUR');
      expect(rate).toBeCloseTo(0.92, 2);
    });

    it('should calculate rate from other currency to USD', () => {
      const rate = service.getExchangeRate('EUR', 'USD');
      expect(rate).toBeCloseTo(1 / 0.92, 2);
    });

    it('should calculate rate between two non-USD currencies', () => {
      // EUR to GBP: (GBP rate) / (EUR rate) = 0.79 / 0.92
      const rate = service.getExchangeRate('EUR', 'GBP');
      expect(rate).toBeCloseTo(0.79 / 0.92, 4);
    });

    it('should return 1 for unknown currencies', () => {
      const rate = service.getExchangeRate('UNKNOWN', 'USD');
      expect(rate).toBe(1);
    });
  });

  describe('convert', () => {
    it('should convert amount correctly', () => {
      const result = service.convert(100, 'USD', 'EUR');
      expect(result).toBeCloseTo(92, 0);
    });

    it('should return same amount for same currency', () => {
      const result = service.convert(100, 'USD', 'USD');
      expect(result).toBe(100);
    });

    it('should handle zero amount', () => {
      const result = service.convert(0, 'USD', 'EUR');
      expect(result).toBe(0);
    });

    it('should handle negative amounts', () => {
      const result = service.convert(-100, 'USD', 'EUR');
      expect(result).toBeCloseTo(-92, 0);
    });
  });

  describe('amountInBase', () => {
    it('prefers the stored write-time snapshot over live conversion', () => {
      const result = service.amountInBase(
        { amount: 3800, currency: 'JPY', amountInBaseCurrency: 25.42 },
        'USD'
      );
      expect(result).toBe(25.42);
    });

    it('keeps a stored snapshot of zero', () => {
      const result = service.amountInBase(
        { amount: 0, currency: 'JPY', amountInBaseCurrency: 0 },
        'USD'
      );
      expect(result).toBe(0);
    });

    it('falls back to live conversion for legacy rows without a snapshot', () => {
      const result = service.amountInBase({ amount: 100, currency: 'EUR' }, 'USD');
      expect(result).toBeCloseTo(100 / 0.92, 1);
    });

    it('keeps a snapshot stamped against the current base currency', () => {
      const result = service.amountInBase(
        { amount: 3800, currency: 'JPY', amountInBaseCurrency: 25.42, exchangeRate: 1 / 149.5, baseCurrency: 'USD' },
        'USD'
      );
      expect(result).toBe(25.42);
    });

    it('reconverts live when the snapshot was stamped against another base', () => {
      // Written while base was USD, then the user switched base to JPY.
      const result = service.amountInBase(
        { amount: 100, currency: 'USD', amountInBaseCurrency: 100, exchangeRate: 1, baseCurrency: 'USD' },
        'JPY'
      );
      expect(result).toBeCloseTo(100 * 149.5, 0);
    });

    it('reconverts a corrupt cross-currency snapshot with a 1:1 rate', () => {
      // Written against unloaded rates: USD row snapshotted 1:1 into a JPY base.
      const result = service.amountInBase(
        { amount: 100, currency: 'USD', amountInBaseCurrency: 100, exchangeRate: 1 },
        'JPY'
      );
      expect(result).toBeCloseTo(100 * 149.5, 0);
    });

    it('reconverts a corrupt unstamped snapshot equal to the raw amount', () => {
      // No exchangeRate field either — detect via snapshot === amount.
      const result = service.amountInBase(
        { amount: 3800, currency: 'JPY', amountInBaseCurrency: 3800 },
        'USD'
      );
      expect(result).toBeCloseTo(3800 / 149.5, 1);
    });

    it('keeps a same-currency snapshot equal to the raw amount', () => {
      const result = service.amountInBase(
        { amount: 100, currency: 'USD', amountInBaseCurrency: 100, exchangeRate: 1 },
        'USD'
      );
      expect(result).toBe(100);
    });
  });

  describe('formatCurrency', () => {
    it('should format USD correctly', () => {
      const result = service.formatCurrency(1234.56, 'USD');
      expect(result).toContain('1,234.56');
      expect(result).toContain('$');
    });

    it('should format EUR correctly', () => {
      const result = service.formatCurrency(1234.56, 'EUR');
      expect(result).toContain('1,234.56');
      expect(result).toContain('€');
    });

    it('should format JPY without decimals', () => {
      const result = service.formatCurrency(1234, 'JPY');
      expect(result).not.toContain('.');
      expect(result).toContain('¥');
    });

    it('should format KRW without decimals', () => {
      const result = service.formatCurrency(1234, 'KRW');
      expect(result).not.toContain('.');
      expect(result).toContain('₩');
    });

    it('should format TWD without decimals', () => {
      const result = service.formatCurrency(1234, 'TWD');
      expect(result).not.toContain('.');
      expect(result).toContain('1,234');
    });

    it('should format VND without decimals', () => {
      const result = service.formatCurrency(1234, 'VND');
      expect(result).not.toContain('.');
      expect(result).toContain('1,234');
    });

    it('should handle zero amount', () => {
      const result = service.formatCurrency(0, 'USD');
      expect(result).toContain('0');
    });
  });

  describe('formatAmount', () => {
    it('drops sub-digits for zero-decimal currencies', () => {
      expect(service.formatAmount(1500, 'JPY')).toBe('1500');
      expect(service.formatAmount(1500, 'TWD')).toBe('1500');
      expect(service.formatAmount(1500, 'KRW')).toBe('1500');
    });

    it('rounds fractional amounts in zero-decimal currencies', () => {
      expect(service.formatAmount(1500.4, 'JPY')).toBe('1500');
      expect(service.formatAmount(1500.6, 'TWD')).toBe('1501');
    });

    it('keeps two decimals for decimal currencies', () => {
      expect(service.formatAmount(12.34, 'USD')).toBe('12.34');
      expect(service.formatAmount(1234.5, 'EUR')).toBe('1234.50');
    });

    it('emits plain digits with no symbol or grouping', () => {
      expect(service.formatAmount(1234567, 'JPY')).toBe('1234567');
      expect(service.formatAmount(1234567.891, 'USD')).toBe('1234567.89');
    });

    it('gets sub-digits right for currencies the picker never listed', () => {
      expect(service.formatAmount(1500, 'CLP')).toBe('1500');
      expect(service.formatAmount(1500, 'IDR')).toBe('1500');
      expect(service.formatAmount(1.2345, 'BHD')).toBe('1.234');
      expect(service.formatAmount(12.345, 'MXN')).toBe('12.35');
    });

    it('falls back to two decimals for a code Intl rejects', () => {
      expect(service.formatAmount(12.345, 'DOLLARS')).toBe('12.35');
    });
  });

  describe('currencyDecimalPlaces', () => {
    it('reads sub-digits out of Intl rather than a maintained list', () => {
      expect(currencyDecimalPlaces('USD')).toBe(2);
      expect(currencyDecimalPlaces('JPY')).toBe(0);
      expect(currencyDecimalPlaces('KRW')).toBe(0);
      expect(currencyDecimalPlaces('VND')).toBe(0);
      expect(currencyDecimalPlaces('IDR')).toBe(0);
      expect(currencyDecimalPlaces('BHD')).toBe(3);
    });

    it('keeps TWD whole where Intl says two decimals', () => {
      expect(currencyDecimalPlaces('TWD')).toBe(0);
    });

    it('accepts a lowercase code', () => {
      expect(currencyDecimalPlaces('jpy')).toBe(0);
      expect(currencyDecimalPlaces('twd')).toBe(0);
    });

    it('falls back to two decimals when Intl throws on the code', () => {
      expect(() => currencyDecimalPlaces('')).not.toThrow();
      expect(currencyDecimalPlaces('')).toBe(2);
      expect(currencyDecimalPlaces('US')).toBe(2);
      expect(currencyDecimalPlaces('日本円')).toBe(2);
    });

    it('falls back to two decimals for a well-formed code Intl does not know', () => {
      expect(currencyDecimalPlaces('ZZZ')).toBe(2);
    });
  });

  describe('isCurrencyCode', () => {
    it('accepts any ISO-shaped code, not just the picker list', () => {
      expect(isCurrencyCode('USD')).toBeTrue();
      expect(isCurrencyCode('MXN')).toBeTrue();
      expect(isCurrencyCode('mxn')).toBeTrue();
    });

    it('rejects anything that is not a three-letter code', () => {
      expect(isCurrencyCode('INVALID')).toBeFalse();
      expect(isCurrencyCode('US')).toBeFalse();
      expect(isCurrencyCode('US1')).toBeFalse();
      expect(isCurrencyCode('')).toBeFalse();
    });
  });

  describe('currencyInfoFor', () => {
    it('returns the curated entry when there is one', () => {
      expect(currencyInfoFor('USD')?.symbol).toBe('$');
      expect(currencyInfoFor('usd')?.code).toBe('USD');
    });

    it('describes an untranslated currency by its ISO code', () => {
      expect(currencyInfoFor('MXN')).toEqual({ code: 'MXN', nameKey: 'MXN', symbol: 'MXN' });
    });

    it('returns nothing for a code that cannot be represented', () => {
      expect(currencyInfoFor('INVALID')).toBeUndefined();
    });
  });

  describe('canRepresentCurrency', () => {
    it('accepts a currency the rates table knows but the picker does not', () => {
      service.exchangeRates.set(new Map([['USD', 1], ['MXN', 17.2]]));
      expect(service.canRepresentCurrency('MXN')).toBeTrue();
      expect(service.canRepresentCurrency('mxn')).toBeTrue();
    });

    it('accepts a picker currency before rates have loaded', () => {
      service.exchangeRates.set(new Map([['USD', 1]]));
      expect(service.canRepresentCurrency('THB')).toBeTrue();
    });

    it('rejects a code no rates table carries', () => {
      service.exchangeRates.set(new Map([['USD', 1]]));
      expect(service.canRepresentCurrency('ZZZ')).toBeFalse();
    });

    it('rejects a malformed code', () => {
      expect(service.canRepresentCurrency('INVALID')).toBeFalse();
      expect(service.canRepresentCurrency('')).toBeFalse();
    });
  });

  describe('getCurrencyInfo', () => {
    it('should return info for valid currency', () => {
      const info = service.getCurrencyInfo('USD');
      expect(info).toBeDefined();
      expect(info?.code).toBe('USD');
      expect(info?.nameKey).toBe('currencies.usd');
      expect(info?.symbol).toBe('$');
    });

    it('should return undefined for invalid currency', () => {
      const info = service.getCurrencyInfo('INVALID');
      expect(info).toBeUndefined();
    });

    it('describes a currency outside the picker by its ISO code', () => {
      const info = service.getCurrencyInfo('MXN');
      expect(info?.code).toBe('MXN');
      expect(info?.symbol).toBe('MXN');
    });
  });

  describe('supportedCurrencyCodes', () => {
    it('should return array of currency codes', () => {
      const codes = service.supportedCurrencyCodes();
      expect(Array.isArray(codes)).toBe(true);
      expect(codes.length).toBeGreaterThan(0);
      expect(codes).toContain('USD');
      expect(codes).toContain('EUR');
    });
  });

  describe('loadCurrencies', () => {
    it('should return observable of supported currencies', (done) => {
      service.loadCurrencies().subscribe(currencies => {
        expect(currencies.length).toBe(SUPPORTED_CURRENCIES.length);
        expect(currencies[0].code).toBe('USD');
        done();
      });
    });
  });
});

// Sibling block on purpose: these specs build the service themselves, under
// their own fetch stub and their own device-cache state, because the thing
// under test is the initialization ladder the shared beforeEach gets out of
// the way of (rejected fetch, hand-seeded table).
describe('CurrencyService rate initialization', () => {
  // Not exported by the service; re-declared literal, the same way the
  // cloud-llm-provider smoke suite keeps itself off the network.
  const RATES_CACHE_KEY = 'home-account.exchangeRates';
  const HOUR_MS = 60 * 60 * 1000;

  // Probe values differ from every compiled-in constant (JPY is 149.5 there)
  // and include a code the constants do not carry (MXN), so assertions can
  // tell the cached, fetched and constant tables apart.
  /**
   * Differs from every compiled-in constant (JPY is 149.5 there), as
   * FETCHED_RATES does, and both carry MXN, which the constants lack, so an
   * assertion can tell the cached, fetched and constant tables apart.
   */
  const CACHED_RATES = { USD: 1, JPY: 157, MXN: 17.2 };
  const FETCHED_RATES = { USD: 1, JPY: 151.25, MXN: 16.9 };

  // The provider reports failures in band: HTTP 200 carrying an error body.
  const ERROR_BODY = { result: 'error', 'error-type': 'rate-limited' };

  // Not exported by the service; re-declared literal for the same reason as
  // RATES_CACHE_KEY above. PwaService has no teardown of its own (by design —
  // see pwa.service.spec.ts), so every instance built by an earlier test in
  // this file keeps answering `online` for the rest of the run, probing this
  // different URL; call-count assertions below filter to this one so that
  // noise cannot masquerade as (or hide) a currency retry.
  const CURRENCY_API_URL = 'https://open.er-api.com/v6/latest/USD';

  function currencyApiCallCount(spy: jasmine.Spy): number {
    return spy.calls.all().filter(call => call.args[0] === CURRENCY_API_URL).length;
  }

  function stubFetch(body: unknown): jasmine.Spy {
    const spy = spyOn(window, 'fetch');
    if (body === 'reject') {
      spy.and.rejectWith(new Error('network down in specs'));
    } else {
      // A fresh Response per call: json() is single-use, and one spec drives
      // two fetches (constructor init, then an explicit refreshRates).
      spy.and.callFake(async () =>
        new Response(JSON.stringify(body), {
          status: 200,
          headers: { 'Content-Type': 'application/json' }
        })
      );
    }
    return spy;
  }

  /** Seeds the device cache and returns the stamp it wrote. */
  function seedCache(rates: Record<string, number>, ageMs: number): number {
    const lastUpdatedMs = Date.now() - ageMs;
    localStorage.setItem(RATES_CACHE_KEY, JSON.stringify({ rates, lastUpdatedMs }));
    return lastUpdatedMs;
  }

  async function buildService(): Promise<CurrencyService> {
    TestBed.configureTestingModule({
      providers: [
        CurrencyService,
        { provide: FirestoreService, useClass: MockFirestoreService }
      ]
    });
    const service = TestBed.inject(CurrencyService);
    // The constructor kicked the initialization chain off; settle it so every
    // assertion sees the table the ladder actually chose.
    await service.ensureRatesLoaded();
    return service;
  }

  beforeEach(() => localStorage.removeItem(RATES_CACHE_KEY));
  afterEach(() => localStorage.removeItem(RATES_CACHE_KEY));

  it('falls back past a 200 response whose body reports an error', async () => {
    stubFetch(ERROR_BODY);
    const service = await buildService();

    expect(service.exchangeRates().size).toBeGreaterThan(1);
    expect(service.getExchangeRate('USD', 'JPY')).toBeCloseTo(149.5, 4);
  });

  it('leaves the device cache unwritten on an error body', async () => {
    stubFetch(ERROR_BODY);
    await buildService();

    expect(localStorage.getItem(RATES_CACHE_KEY)).toBeNull();
  });

  it('rejects refreshRates on an error body without touching the loaded table', async () => {
    stubFetch(ERROR_BODY);
    const service = await buildService();

    await expectAsync(service.refreshRates()).toBeRejected();
    expect(service.getExchangeRate('USD', 'JPY')).toBeCloseTo(149.5, 4);
    expect(service.isLoading()).toBeFalse();
  });

  it('treats a success body without rates as a failure', async () => {
    // The shape a provider-side field rename would produce.
    stubFetch({ result: 'success', conversion_rates: FETCHED_RATES });
    const service = await buildService();

    expect(service.getExchangeRate('USD', 'JPY')).toBeCloseTo(149.5, 4);
  });

  it('treats a success body with an empty table as a failure', async () => {
    stubFetch({ result: 'success', rates: {} });
    const service = await buildService();

    expect(service.getExchangeRate('USD', 'JPY')).toBeCloseTo(149.5, 4);
    expect(localStorage.getItem(RATES_CACHE_KEY)).toBeNull();
  });

  it('serves the expired cache when the fetch fails', async () => {
    const stamp = seedCache(CACHED_RATES, 13 * HOUR_MS);
    stubFetch('reject');
    const service = await buildService();

    expect(service.getExchangeRate('USD', 'JPY')).toBeCloseTo(157, 4);
    expect(service.exchangeRates().has('MXN')).toBeTrue();
    // The stamp is the cache's own write time, not the fallback's wall clock.
    expect(service.lastUpdated()?.getTime()).toBe(stamp);
  });

  it('serves the expired cache when the API answers with an error body', async () => {
    seedCache(CACHED_RATES, 13 * HOUR_MS);
    stubFetch(ERROR_BODY);
    const service = await buildService();

    expect(service.getExchangeRate('USD', 'JPY')).toBeCloseTo(157, 4);
  });

  it('falls back to the constants only when nothing was ever cached', async () => {
    stubFetch('reject');
    const service = await buildService();

    expect(service.getExchangeRate('USD', 'JPY')).toBeCloseTo(149.5, 4);
    expect(service.exchangeRates().has('MXN')).toBeFalse();
  });

  it('reports no update time when only constants are loaded', async () => {
    stubFetch('reject');
    const service = await buildService();

    expect(service.lastUpdated()).toBeNull();
  });

  it('uses a fresh cache without fetching', async () => {
    seedCache(CACHED_RATES, HOUR_MS);
    const fetchSpy = stubFetch({ result: 'success', rates: FETCHED_RATES });
    const service = await buildService();

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(service.getExchangeRate('USD', 'JPY')).toBeCloseTo(157, 4);
  });

  it('installs and caches the table from a success body', async () => {
    stubFetch({ result: 'success', rates: FETCHED_RATES });
    const service = await buildService();

    expect(service.getExchangeRate('USD', 'JPY')).toBeCloseTo(151.25, 4);
    const cached = JSON.parse(localStorage.getItem(RATES_CACHE_KEY) ?? '{}') as {
      rates?: Record<string, number>;
    };
    expect(cached.rates?.['JPY']).toBe(151.25);
    expect(service.lastUpdated()).toBeInstanceOf(Date);
  });

  it('drops a string rate from a live body', async () => {
    stubFetch({ result: 'success', rates: { ...FETCHED_RATES, BAD: '151.25' } });
    const service = await buildService();

    expect(service.exchangeRates().has('BAD')).toBeFalse();
    expect(service.getExchangeRate('USD', 'JPY')).toBeCloseTo(151.25, 4);
    const cached = JSON.parse(localStorage.getItem(RATES_CACHE_KEY) ?? '{}') as {
      rates?: Record<string, unknown>;
    };
    expect(cached.rates?.['BAD']).toBeUndefined();
  });

  it('keeps the built-in rate when a live body drops a currency the constants know', async () => {
    stubFetch({ result: 'success', rates: { ...FETCHED_RATES, JPY: 'bad' } });
    const service = await buildService();

    expect(service.getExchangeRate('USD', 'JPY')).toBeCloseTo(149.5, 4);
    const cached = JSON.parse(localStorage.getItem(RATES_CACHE_KEY) ?? '{}') as {
      rates?: Record<string, unknown>;
    };
    expect(cached.rates?.['JPY']).toBeUndefined();
  });

  it('falls back when a live body whose rates are all junk', async () => {
    // USD survives sanitization on its own; one entry cannot express a
    // cross-rate, so the whole table is refused the same way an empty one is.
    stubFetch({ result: 'success', rates: { USD: 1, JPY: 'bad', EUR: -1 } });
    const service = await buildService();

    expect(service.getExchangeRate('USD', 'JPY')).toBeCloseTo(149.5, 4);
    expect(service.rateSource()).toBe('fallback');
    expect(localStorage.getItem(RATES_CACHE_KEY)).toBeNull();
  });

  it('refuses a cached table with a single entry', async () => {
    // Indistinguishable from the constructor's USD-only placeholder — even
    // fresh, it must lose to the constants.
    seedCache({ USD: 1 }, 0);
    stubFetch('reject');
    const service = await buildService();

    expect(service.getExchangeRate('USD', 'JPY')).toBeCloseTo(149.5, 4);
  });

  it('pins USD to 1 when restoring from the cache', async () => {
    seedCache({ JPY: 157, MXN: 17.2 }, 13 * HOUR_MS);
    stubFetch('reject');
    const service = await buildService();

    expect(service.exchangeRates().get('USD')).toBe(1);
    expect(service.getExchangeRate('USD', 'JPY')).toBeCloseTo(157, 4);
  });

  it('the cache reader drops zero and negative rates', async () => {
    // A fresh cache short-circuits the fetch, so this table restores as-is
    // unless the reader itself filters it.
    seedCache({ USD: 1, JPY: 0, MXN: -17.2, EUR: 0.92 }, HOUR_MS);
    const service = await buildService();

    // JPY is a currency the built-in table knows, so the dropped cached
    // value keeps its compiled-in rate instead of vanishing into a 1:1
    // conversion; MXN is not one of the constants, so it drops out entirely.
    expect(service.getExchangeRate('USD', 'JPY')).toBeCloseTo(149.5, 4);
    expect(service.exchangeRates().has('MXN')).toBeFalse();
    expect(service.getExchangeRate('USD', 'EUR')).toBeCloseTo(0.92, 4);
    expect(service.rateSource()).toBe('cached');
  });

  // Which rung the table came from, as the Settings marker reads it. Each
  // rung is written on exactly one path through initialization, so one spec
  // per path is the whole contract — and the rate values above can no longer
  // tell the fresh and expired cache rungs apart, since both restore the same
  // table.
  it('names the live rung when the fetch succeeds', async () => {
    stubFetch({ result: 'success', rates: FETCHED_RATES });
    const service = await buildService();

    expect(service.rateSource()).toBe('live');
    expect(service.lastUpdated()).toBeInstanceOf(Date);
  });

  it('names the cached rung when a fresh cache short-circuits the fetch', async () => {
    const stamp = seedCache(CACHED_RATES, HOUR_MS);
    const fetchSpy = stubFetch({ result: 'success', rates: FETCHED_RATES });
    const service = await buildService();

    expect(service.rateSource()).toBe('cached');
    expect(fetchSpy).not.toHaveBeenCalled();
    // The cache's own write time, not the wall clock this rung was chosen at.
    expect(service.lastUpdated()?.getTime()).toBe(stamp);
  });

  it('names the expired rung when a stale cache covers a failed fetch', async () => {
    seedCache(CACHED_RATES, 13 * HOUR_MS);
    stubFetch('reject');
    const service = await buildService();

    expect(service.rateSource()).toBe('expired');
  });

  it('names the fallback rung when nothing was ever cached', async () => {
    stubFetch('reject');
    const service = await buildService();

    expect(service.rateSource()).toBe('fallback');
    expect(service.lastUpdated()).toBeNull();
  });

  // A boot that lands on `expired` or `fallback` missed the live table; the
  // ladder itself never retries, so the only way back to `live` within the
  // session is a reconnect. `PwaService.isOnline()` is stubbed directly
  // (the offline-queue idiom confirms through it rather than trusting the OS
  // event alone) so these specs stay independent of navigator.onLine and of
  // PwaService's own reachability probe.
  describe('online retry after a missed live table', () => {
    /**
     * Lets a fire-and-forget `online` handler's fetch/json chain settle. Two
     * macrotask turns, since fetch's promise and Response#json's can each cross
     * a task boundary in some engines, and one setTimeout(0) does not always
     * land after both.
     */
    async function flush(): Promise<void> {
      // Two macrotask round trips: the fire-and-forget retry chain crosses
      // fetch's own promise, then Response#json's, each a task boundary in
      // some engines, not just a microtask — one setTimeout(0) is not always
      // enough to land after both.
      await new Promise<void>(resolve => setTimeout(resolve, 0));
      await new Promise<void>(resolve => setTimeout(resolve, 0));
    }

    /**
     * Answers PwaService.isOnline() directly, the check the retry confirms an
     * `online` event through, so these cases depend on neither
     * navigator.onLine nor PwaService's own reachability probe.
     */
    function stubOnline(reachable: boolean): jasmine.Spy {
      return spyOn(TestBed.inject(PwaService), 'isOnline').and.returnValue(reachable);
    }

    /**
     * Redrives an already-spied `fetch` toward a new body. A single spy per
     * test throughout: re-spying `window.fetch` mid-test throws ("already
     * spied upon"), and a fresh Response per call is what lets json() — which
     * is single-use — survive the constructor's fetch plus any retry.
     */
    function respond(spy: jasmine.Spy, body: unknown): void {
      if (body === 'reject') {
        spy.and.rejectWith(new Error('network down in specs'));
      } else {
        spy.and.callFake(async () =>
          new Response(JSON.stringify(body), {
            status: 200,
            headers: { 'Content-Type': 'application/json' }
          }));
      }
    }

    it('a boot whose fetch failed refetches on the next online event', async () => {
      const fetchSpy = stubFetch('reject');
      const service = await buildService();
      expect(service.rateSource()).toBe('fallback');

      stubOnline(true);
      respond(fetchSpy, { result: 'success', rates: FETCHED_RATES });
      window.dispatchEvent(new Event('online'));
      await flush();

      expect(service.rateSource()).toBe('live');
      expect(service.getExchangeRate('USD', 'JPY')).toBeCloseTo(151.25, 4);
    });

    it('a live boot does not listen', async () => {
      const fetchSpy = stubFetch({ result: 'success', rates: FETCHED_RATES });
      const service = await buildService();
      expect(service.rateSource()).toBe('live');

      const isOnlineSpy = stubOnline(true);
      fetchSpy.calls.reset();
      window.dispatchEvent(new Event('online'));
      await flush();

      // isOnline() is the first thing the retry handler reads; it staying
      // unread proves no handler ran at all, not merely that it declined.
      expect(isOnlineSpy).not.toHaveBeenCalled();
      expect(currencyApiCallCount(fetchSpy)).toBe(0);
    });

    it('stops after three attempts', async () => {
      stubFetch('reject');
      const service = await buildService();
      expect(service.rateSource()).toBe('fallback');

      stubOnline(true);
      // The instance's own attempts, not the page-wide fetch count: `online`
      // is a window event, so a URL-filtered fetch count would credit this
      // instance with the attempts of any other instance still listening. A
      // spy on this instance keeps the count about this one alone, whatever
      // else the page holds.
      const refreshSpy = spyOn(service, 'refreshRates').and.callThrough();
      for (let attempt = 0; attempt < 4; attempt++) {
        window.dispatchEvent(new Event('online'));
        await flush();
      }

      expect(refreshSpy.calls.count()).toBe(3);
      expect(service.rateSource()).toBe('fallback');
    });

    it('the listener is removed once live', async () => {
      const fetchSpy = stubFetch('reject');
      const service = await buildService();

      stubOnline(true);
      respond(fetchSpy, { result: 'success', rates: FETCHED_RATES });
      window.dispatchEvent(new Event('online'));
      await flush();
      expect(service.rateSource()).toBe('live');

      fetchSpy.calls.reset();
      window.dispatchEvent(new Event('online'));
      await flush();

      expect(currencyApiCallCount(fetchSpy)).toBe(0);
    });

    it('the listener is removed when the service is destroyed', async () => {
      stubFetch('reject');
      const service = await buildService();
      expect(service.rateSource()).toBe('fallback');

      const isOnlineSpy = stubOnline(true);
      // The instance's own attempts, not the page-wide fetch count: `online`
      // is a window event, so a URL-filtered fetch count would credit this
      // instance with the attempts of any other instance still listening. A
      // spy on this instance keeps the count about this one alone, whatever
      // else the page holds.
      const refreshSpy = spyOn(service, 'refreshRates').and.callThrough();

      // Tears down the environment injector, running every DestroyRef.onDestroy
      // hook — the teardown Angular runs between tests. No navigation destroys
      // a root service; an injector torn down is the only way this instance
      // ends, whether its boot fetch has settled, as here, or is still
      // pending, as in the case below.
      TestBed.resetTestingModule();

      window.dispatchEvent(new Event('online'));
      await flush();

      expect(isOnlineSpy).not.toHaveBeenCalled();
      expect(refreshSpy).not.toHaveBeenCalled();
      expect(service.rateSource()).toBe('fallback');
    });

    it('a service destroyed before its boot fetch settles never arms', async () => {
      // The boot fetch can outlive the injector: DestroyRef.onDestroy fires
      // with nothing yet armed to remove, and only afterward does
      // initializeRates's `finally` land on `fallback` and try to arm a
      // listener on an already-torn-down instance.
      let rejectBootFetch!: (reason: unknown) => void;
      const fetchSpy = spyOn(window, 'fetch').and.callFake(
        () => new Promise<Response>((_resolve, reject) => { rejectBootFetch = reject; })
      );

      TestBed.configureTestingModule({
        providers: [
          CurrencyService,
          { provide: FirestoreService, useClass: MockFirestoreService }
        ]
      });
      const service = TestBed.inject(CurrencyService);
      const isOnlineSpy = spyOn(TestBed.inject(PwaService), 'isOnline').and.returnValue(true);
      const refreshSpy = spyOn(service, 'refreshRates').and.callThrough();

      // Destroyed while the boot fetch is still pending.
      TestBed.resetTestingModule();

      rejectBootFetch(new Error('network down in specs'));
      await flush();
      expect(service.rateSource()).toBe('fallback');

      refreshSpy.calls.reset();
      fetchSpy.calls.reset();
      window.dispatchEvent(new Event('online'));
      await flush();

      expect(isOnlineSpy).not.toHaveBeenCalled();
      expect(refreshSpy).not.toHaveBeenCalled();
      expect(currencyApiCallCount(fetchSpy)).toBe(0);
    });

    /**
     * Holds the currency fetch open so two `online` events can race a single
     * in-flight attempt. Any other URL (PwaService's own reachability probe)
     * resolves immediately so it cannot itself block the flush.
     */
    function stubPendingCurrencyFetch(spy: jasmine.Spy): { resolve: (body: unknown) => void } {
      let settle!: (value: Response) => void;
      spy.and.callFake((input: RequestInfo | URL) => {
        const href = typeof input === 'string' ? input : input.toString();
        if (href !== CURRENCY_API_URL) {
          return Promise.resolve(new Response(null, { status: 200 }));
        }
        return new Promise<Response>(resolve => { settle = resolve; });
      });
      return {
        resolve: (body: unknown) => settle(new Response(JSON.stringify(body), {
          status: 200,
          headers: { 'Content-Type': 'application/json' }
        }))
      };
    }

    it('a second online event during an in-flight retry starts no second fetch', async () => {
      const fetchSpy = stubFetch('reject');
      const service = await buildService();
      expect(service.rateSource()).toBe('fallback');

      stubOnline(true);
      const pending = stubPendingCurrencyFetch(fetchSpy);
      fetchSpy.calls.reset();

      window.dispatchEvent(new Event('online'));
      window.dispatchEvent(new Event('online'));

      // Both dispatches ran synchronously above; the second must have found
      // the first attempt already in flight rather than starting its own.
      expect(currencyApiCallCount(fetchSpy)).toBe(1);

      pending.resolve({ result: 'success', rates: FETCHED_RATES });
      await flush();

      expect(service.rateSource()).toBe('live');
      expect(service.getExchangeRate('USD', 'JPY')).toBeCloseTo(151.25, 4);
    });

    it('an online event while the app still reads offline spends no attempt', async () => {
      const fetchSpy = stubFetch('reject');
      const service = await buildService();
      expect(service.rateSource()).toBe('fallback');

      const isOnlineSpy = stubOnline(false);
      fetchSpy.calls.reset();
      window.dispatchEvent(new Event('online'));
      await flush();

      expect(currencyApiCallCount(fetchSpy)).toBe(0);

      isOnlineSpy.and.returnValue(true);
      respond(fetchSpy, { result: 'success', rates: FETCHED_RATES });
      window.dispatchEvent(new Event('online'));
      await flush();

      // The attempt spends here proves the offline dispatch above spent none.
      expect(service.rateSource()).toBe('live');
      expect(currencyApiCallCount(fetchSpy)).toBe(1);
    });
  });
});
