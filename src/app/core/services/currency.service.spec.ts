import { TestBed } from '@angular/core/testing';
import { CurrencyService } from './currency.service';
import { FirestoreService } from './firestore.service';
import { PwaService } from './pwa.service';
import { INTL_LOCALES, SupportedLocale, TranslationService } from './translation.service';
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
    localStorage.removeItem('home-account.exchangeRates');

    spyOn(window, 'fetch').and.rejectWith(new Error('network disabled in specs'));
    consoleErrorSpy = spyOn(console, 'error');

    TestBed.configureTestingModule({
      providers: [
        CurrencyService,
        { provide: FirestoreService, useClass: MockFirestoreService }
      ]
    });

    mockFirestore = TestBed.inject(FirestoreService) as unknown as MockFirestoreService;
    service = TestBed.inject(CurrencyService);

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
      const result = service.amountInBase(
        { amount: 100, currency: 'USD', amountInBaseCurrency: 100, exchangeRate: 1, baseCurrency: 'USD' },
        'JPY'
      );
      expect(result).toBeCloseTo(100 * 149.5, 0);
    });

    it('reconverts a corrupt cross-currency snapshot with a 1:1 rate', () => {
      const result = service.amountInBase(
        { amount: 100, currency: 'USD', amountInBaseCurrency: 100, exchangeRate: 1 },
        'JPY'
      );
      expect(result).toBeCloseTo(100 * 149.5, 0);
    });

    it('reconverts a corrupt unstamped snapshot equal to the raw amount', () => {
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

    for (const [tag, dinar, bahraini] of [
      ['en-US', 'KWD\u00a01,234.568', 'BHD\u00a00.500'],
      ['ja-JP', 'KWD\u00a01,234.568', 'BHD\u00a00.500'],
      ['zh-TW', 'KWD\u00a01,234.568', 'BHD\u00a00.500'],
    ] as const) {
      it(`prints a currency whose minor unit is a thousandth to three decimals, rounded there and padded there, in ${tag}`, () => {
        spyOn(TestBed.inject(TranslationService), 'getIntlLocale').and.returnValue(tag);

        expect(service.formatCurrency(1234.5678, 'KWD')).withContext('rounded to the third decimal').toBe(dinar);
        expect(service.formatCurrency(0.5, 'BHD')).withContext('padded to the third decimal').toBe(bahraini);
        expect(service.formatCurrency(1234.5678, 'KWD'))
          .withContext("the language's own format, at the currency's own decimals")
          .toBe(new Intl.NumberFormat(tag, { style: 'currency', currency: 'KWD' }).format(1234.5678));
      });
    }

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

    describe('its number format, built once for a language and a currency', () => {
      let locale: string;
      let built: jasmine.Spy;
      /**
       * The formats the service built to write a figure, by language and
       * currency: the ones given their digits. The one `currencyDecimalPlaces`
       * builds to learn those digits is given none.
       */
      const currencyFormats = (): [string, string][] =>
        built.calls
          .allArgs()
          .filter(([, options]) => (options as Intl.NumberFormatOptions | undefined)?.minimumFractionDigits !== undefined)
          .map(([tag, options]) => [tag as string, (options as Intl.NumberFormatOptions).currency as string]);

      beforeEach(() => {
        locale = 'en-US';
        spyOn(TestBed.inject(TranslationService), 'getIntlLocale').and.callFake(() => locale);
        built = spyOn(Intl, 'NumberFormat').and.callThrough();
      });

      it('builds one format across calls for the same language and currency', () => {
        const first = service.formatCurrency(1234.56, 'USD');
        const afterFirst = built.calls.count();
        const later = [0.5, -20].map(amount => service.formatCurrency(amount, 'USD'));

        expect([first, ...later]).toEqual(['$1,234.56', '$0.50', '-$20.00']);
        expect(currencyFormats()).toEqual([['en-US', 'USD']]);
        expect(built.calls.count()).withContext('formats of any kind built by the later calls').toBe(afterFirst);
      });

      it('builds another for another currency, and keeps both', () => {
        service.formatCurrency(1234.56, 'USD');
        expect(service.formatCurrency(1234, 'JPY')).toBe('¥1,234');
        service.formatCurrency(99, 'USD');
        service.formatCurrency(99, 'JPY');

        expect(currencyFormats()).toEqual([['en-US', 'USD'], ['en-US', 'JPY']]);
      });

      it('builds a new one after the language changes, and none on the way back', () => {
        service.formatCurrency(1234.56, 'USD');
        locale = 'ja-JP';
        const japanese = service.formatCurrency(1234.56, 'USD');
        service.formatCurrency(5, 'USD');
        locale = 'en-US';
        const english = service.formatCurrency(1234.56, 'USD');

        expect(currencyFormats()).toEqual([['en-US', 'USD'], ['ja-JP', 'USD']]);
        expect(japanese).toBe(new Intl.NumberFormat('ja-JP', { style: 'currency', currency: 'USD' }).format(1234.56));
        expect(english).toBe('$1,234.56');
      });

      it('falls back to the symbol and a fixed figure for a code Intl refuses, each time it is asked', () => {
        expect(service.formatCurrency(12.5, 'NOPE')).toBe('NOPE12.50');
        expect(service.formatCurrency(3, 'NOPE')).toBe('NOPE3.00');
      });
    });
  });

  describe('showsCodeBesideFigure', () => {
    const LOCALES: readonly SupportedLocale[] = ['en', 'ja', 'tc'];

    function shownIn(locale: SupportedLocale, code: string): boolean {
      TestBed.inject(TranslationService).currentLocale.set(locale);
      return service.showsCodeBesideFigure(code);
    }

    function symbolOf(locale: SupportedLocale, code: string, currencyDisplay: 'symbol' | 'narrowSymbol'): string | undefined {
      return new Intl.NumberFormat(INTL_LOCALES[locale], { style: 'currency', currency: code, currencyDisplay })
        .formatToParts(0)
        .find(part => part.type === 'currency')?.value;
    }

    for (const [locale, code] of [['en', 'USD'], ['ja', 'USD'], ['tc', 'TWD']] as const) {
      it(`shows ${code} in ${locale}, where the figure carries a bare sign`, () => {
        expect(shownIn(locale, code)).toBeTrue();
      });
    }

    for (const [locale, code] of [['tc', 'USD'], ['en', 'TWD'], ['en', 'HKD'], ['ja', 'HKD'], ['tc', 'HKD']] as const) {
      it(`leaves ${code} out in ${locale}, where the figure's sign already names the country`, () => {
        expect(shownIn(locale, code)).toBeFalse();
      });
    }

    for (const [locale, code] of [['en', 'CHF'], ['ja', 'CHF'], ['tc', 'CHF'], ['en', 'SGD']] as const) {
      it(`leaves ${code} out in ${locale}, where the figure is written with the code itself`, () => {
        expect(shownIn(locale, code)).toBeFalse();
      });
    }

    for (const [locale, code] of [['tc', 'KRW'], ['tc', 'PHP'], ['tc', 'AUD'], ['ja', 'CNY'], ['ja', 'JPY']] as const) {
      it(`answers for ${code} in ${locale} by the signs this browser writes`, () => {
        const symbol = symbolOf(locale, code, 'symbol');
        const narrow = symbolOf(locale, code, 'narrowSymbol');

        expect(shownIn(locale, code))
          .withContext(`symbol ${symbol}, narrow symbol ${narrow}`)
          .toBe(symbol === narrow && symbol !== code);
      });
    }

    for (const locale of LOCALES) {
      it(`leaves a code stored in lower case out in ${locale}, where the figure is written with that code`, () => {
        expect(shownIn(locale, 'chf')).toBeFalse();
      });
    }

    it('shows a malformed code, which the browser refuses to format', () => {
      expect(() => new Intl.NumberFormat('en', { style: 'currency', currency: 'US' })).toThrowError(RangeError);
      for (const locale of LOCALES) {
        expect(shownIn(locale, 'US')).withContext(locale).toBeTrue();
      }
    });

    it('shows the code where the browser refuses a narrow symbol', () => {
      const RealNumberFormat = Intl.NumberFormat;
      expect(shownIn('tc', 'USD')).withContext('with a narrow symbol').toBeFalse();
      const refuseNarrow = (locale?: string, options?: Intl.NumberFormatOptions): Intl.NumberFormat => {
        if (options?.currencyDisplay === 'narrowSymbol') {
          throw new RangeError('Value narrowSymbol out of range for Intl.NumberFormat options property currencyDisplay');
        }
        return new RealNumberFormat(locale, options);
      };
      spyOn(Intl, 'NumberFormat').and.callFake(refuseNarrow as unknown as typeof Intl.NumberFormat);

      for (const locale of LOCALES) {
        expect(shownIn(locale, 'USD')).withContext(locale).toBeTrue();
      }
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

describe('CurrencyService rate initialization', () => {
  const RATES_CACHE_KEY = 'home-account.exchangeRates';
  const HOUR_MS = 60 * 60 * 1000;

  /**
   * Differs from every compiled-in constant (JPY is 149.5 there), as
   * FETCHED_RATES does, and both carry MXN, which the constants lack, so an
   * assertion can tell the cached, fetched and constant tables apart.
   */
  const CACHED_RATES = { USD: 1, JPY: 157, MXN: 17.2 };
  const FETCHED_RATES = { USD: 1, JPY: 151.25, MXN: 16.9 };

  const ERROR_BODY = { result: 'error', 'error-type': 'rate-limited' };

  const CURRENCY_API_URL = 'https://open.er-api.com/v6/latest/USD';

  function currencyApiCallCount(spy: jasmine.Spy): number {
    return spy.calls.all().filter(call => call.args[0] === CURRENCY_API_URL).length;
  }

  function stubFetch(body: unknown): jasmine.Spy {
    const spy = spyOn(window, 'fetch');
    if (body === 'reject') {
      spy.and.rejectWith(new Error('network down in specs'));
    } else {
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
    stubFetch({ result: 'success', rates: { USD: 1, JPY: 'bad', EUR: -1 } });
    const service = await buildService();

    expect(service.getExchangeRate('USD', 'JPY')).toBeCloseTo(149.5, 4);
    expect(service.rateSource()).toBe('fallback');
    expect(localStorage.getItem(RATES_CACHE_KEY)).toBeNull();
  });

  it('refuses a cached table with a single entry', async () => {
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
    seedCache({ USD: 1, JPY: 0, MXN: -17.2, EUR: 0.92 }, HOUR_MS);
    const service = await buildService();

    expect(service.getExchangeRate('USD', 'JPY')).toBeCloseTo(149.5, 4);
    expect(service.exchangeRates().has('MXN')).toBeFalse();
    expect(service.getExchangeRate('USD', 'EUR')).toBeCloseTo(0.92, 4);
    expect(service.rateSource()).toBe('cached');
  });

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

  describe('online retry after a missed live table', () => {
    /**
     * Lets a fire-and-forget `online` handler's fetch/json chain settle. Two
     * macrotask turns, since fetch's promise and Response#json's can each cross
     * a task boundary in some engines, and one setTimeout(0) does not always
     * land after both.
     */
    async function flush(): Promise<void> {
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

      expect(isOnlineSpy).not.toHaveBeenCalled();
      expect(currencyApiCallCount(fetchSpy)).toBe(0);
    });

    it('stops after three attempts', async () => {
      stubFetch('reject');
      const service = await buildService();
      expect(service.rateSource()).toBe('fallback');

      stubOnline(true);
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
      const refreshSpy = spyOn(service, 'refreshRates').and.callThrough();

      TestBed.resetTestingModule();

      window.dispatchEvent(new Event('online'));
      await flush();

      expect(isOnlineSpy).not.toHaveBeenCalled();
      expect(refreshSpy).not.toHaveBeenCalled();
      expect(service.rateSource()).toBe('fallback');
    });

    it('a service destroyed before its boot fetch settles never arms', async () => {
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

      expect(service.rateSource()).toBe('live');
      expect(currencyApiCallCount(fetchSpy)).toBe(1);
    });
  });
});
