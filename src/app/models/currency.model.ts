import { Timestamp } from '@angular/fire/firestore';

export type SymbolPosition = 'before' | 'after';

export interface Currency {
  code: string;                  // ISO 4217 (e.g., 'USD')
  name: string;                  // 'US Dollar'
  symbol: string;                // '$'
  symbolPosition: SymbolPosition;
  decimalPlaces: number;
  exchangeRate: number;          // Rate to base currency (USD)
  lastUpdated: Timestamp;
}

export interface CurrencyInfo {
  code: string;
  nameKey: string;  // Translation key, e.g., 'currencies.usd'
  symbol: string;
}

/**
 * The currencies offered in the pickers: curated and short enough to scroll,
 * and the only ones with a translated name. It is NOT the set the app can
 * handle — receipt extraction reaches every code the rates endpoint carries
 * (see isCurrencyCode / currencyInfoFor).
 */
export const SUPPORTED_CURRENCIES: CurrencyInfo[] = [
  { code: 'USD', nameKey: 'currencies.usd', symbol: '$' },
  { code: 'EUR', nameKey: 'currencies.eur', symbol: '€' },
  { code: 'GBP', nameKey: 'currencies.gbp', symbol: '£' },
  { code: 'THB', nameKey: 'currencies.thb', symbol: '฿' },
  { code: 'JPY', nameKey: 'currencies.jpy', symbol: '¥' },
  { code: 'CNY', nameKey: 'currencies.cny', symbol: '¥' },
  { code: 'KRW', nameKey: 'currencies.krw', symbol: '₩' },
  { code: 'SGD', nameKey: 'currencies.sgd', symbol: 'S$' },
  { code: 'AUD', nameKey: 'currencies.aud', symbol: 'A$' },
  { code: 'INR', nameKey: 'currencies.inr', symbol: '₹' },
  { code: 'TWD', nameKey: 'currencies.twd', symbol: 'NT$' },
  { code: 'HKD', nameKey: 'currencies.hkd', symbol: 'HK$' },
  { code: 'MYR', nameKey: 'currencies.myr', symbol: 'RM' },
  { code: 'PHP', nameKey: 'currencies.php', symbol: '₱' },
  { code: 'IDR', nameKey: 'currencies.idr', symbol: 'Rp' },
  { code: 'VND', nameKey: 'currencies.vnd', symbol: '₫' },
  { code: 'CAD', nameKey: 'currencies.cad', symbol: 'C$' },
  { code: 'CHF', nameKey: 'currencies.chf', symbol: 'CHF' },
  { code: 'NZD', nameKey: 'currencies.nzd', symbol: 'NZ$' },
];

/**
 * Sub-unit digits where the app deliberately disagrees with Intl. TWD is ISO
 * two-decimal and Intl reports it as such, but nobody writes NT$120.00.
 * (IDR used to be listed here for the same reason; Intl already returns 0.)
 */
const DECIMAL_PLACE_OVERRIDES: Readonly<Record<string, number>> = {
  TWD: 0,
};

/** Digits for a code Intl cannot resolve; two covers the overwhelming majority. */
const DEFAULT_DECIMAL_PLACES = 2;

/**
 * Digits are a property of the currency, not of who is reading, so the lookup
 * is pinned to one locale — a caller's broken locale string cannot turn JPY
 * back into a two-decimal currency.
 */
const DECIMAL_PLACE_LOCALE = 'en';

const CURRENCY_CODE_PATTERN = /^[A-Za-z]{3}$/;

/**
 * Whether an amount in this code can be represented at all: stored, converted
 * and shown. Anything ISO-shaped qualifies, because the rates endpoint carries
 * 160+ currencies while the picker lists nineteen — a receipt in one of the
 * rest has to round-trip under its own code rather than be refused or quietly
 * booked as the base currency.
 */
export function isCurrencyCode(code: string): boolean {
  return typeof code === 'string' && CURRENCY_CODE_PATTERN.test(code);
}

/**
 * Sub-unit digits for a currency, out of Intl's own currency data: JPY, KRW
 * and VND come back as whole-number currencies with nobody maintaining a list.
 * A malformed code makes Intl throw, and a well-formed one it has never heard
 * of resolves to two decimals; both are the sane guess.
 */
export function currencyDecimalPlaces(code: string): number {
  const normalized = typeof code === 'string' ? code.toUpperCase() : '';
  const override = DECIMAL_PLACE_OVERRIDES[normalized];
  if (override !== undefined) {
    return override;
  }

  try {
    const resolved = new Intl.NumberFormat(DECIMAL_PLACE_LOCALE, {
      style: 'currency',
      currency: normalized
    }).resolvedOptions();
    return resolved.maximumFractionDigits ?? DEFAULT_DECIMAL_PLACES;
  } catch {
    return DEFAULT_DECIMAL_PLACES;
  }
}

/**
 * A stored figure, rounded to what its own currency's minor unit can hold —
 * the whole yen for JPY, thousandths for KWD, the cent for most others. This
 * is the one a hand-typed or CSV-parsed amount goes through before it is
 * compared or written, so what is stored and what `formatCurrency` renders
 * never disagree. `importAmount` (import-dto.utils) is the door-side caller:
 * every import row goes through it on the way in, so a read figure is whole
 * before anything reviews, compares or writes it. `roundMoney`
 * (transaction-aggregation.utils) is unrelated: it rounds a base-currency
 * aggregate to the cent regardless of any row's own currency.
 * `snapDisplayZero` (money-display.utils) is its display-side twin, not
 * unrelated: the same factor off the same `currencyDecimalPlaces`, agreeing
 * exactly on which values are zero — but it only ever touches what is shown,
 * never what is stored. `|| 0` folds two falsy results to unsigned
 * zero: the `-0` `Math.round(-0.4)` produces (the same trap
 * `snapDisplayZero`'s own comment records), and the `NaN` a `NaN` `value`
 * produces — the fold `splitImportRow`'s own guard now leans on to keep a
 * NaN `row.amount` from ever reaching `remainder` as `NaN`. `±Infinity` is
 * not folded: it survives both the multiply and the divide, and a truthy
 * result is left alone. `splitImportRow`'s own `Number.isFinite(taken)`
 * guard is what catches that one, which is why the guard is live rather
 * than dead beside this fold.
 */
export function roundToMinorUnit(value: number, code: string): number {
  const factor = 10 ** currencyDecimalPlaces(code);
  return Math.round(value * factor) / factor || 0;
}

/**
 * Descriptor for any representable code. Currencies past the curated list have
 * no symbol and no translated name, so they carry their ISO code in both
 * slots: TranslationService echoes an unknown key back, which is exactly the
 * "MXN" we want on screen.
 */
export function currencyInfoFor(code: string): CurrencyInfo | undefined {
  if (!isCurrencyCode(code)) {
    return undefined;
  }
  const normalized = code.toUpperCase();
  return (
    SUPPORTED_CURRENCIES.find(c => c.code === normalized) ??
    { code: normalized, nameKey: normalized, symbol: normalized }
  );
}

export type ExchangeRates = Record<string, number>;

/**
 * Keeps only entries a rate table can use for conversion: finite, positive
 * numbers. A string, `NaN`, zero, a negative or `Infinity` would divide or
 * multiply every amount in that currency into garbage, so they are dropped
 * rather than coerced. An array is rejected outright rather than walked —
 * `typeof [] === 'object'` would otherwise index rates by position (`'0'`,
 * `'1'`, …) instead of by currency code. Returns `null` when fewer than two
 * entries survive, because a single-entry table cannot express any
 * cross-rate — shared by `CurrencyService`'s live fetch and its device-cache
 * reader, the two paths that hand this function a body neither of them has
 * verified yet.
 */
export function sanitizeRates(raw: unknown): ExchangeRates | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return null;
  }
  const rates: ExchangeRates = {};
  for (const [code, value] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
      rates[code] = value;
    }
  }
  return Object.keys(rates).length >= 2 ? rates : null;
}

export interface CachedRates {
  rates: ExchangeRates;
  lastUpdated: Timestamp;
}

/**
 * Which rung of the exchange-rate fallback ladder produced the table that is
 * loaded. Four rather than three: a device serving an expired cache and a
 * device serving the compiled-in approximations have both failed to reach the
 * provider, but only the second has never seen a real market rate, and only
 * the first can say how old the figures on screen are. Collapsing them would
 * hide a persistent failure on a device that does have a cache — the case
 * worth reporting. `CurrencyService.initializeRates` settles on
 * exactly one per app start; the ladder is in docs/exchange-rates.md.
 */
export type RateSource = 'live' | 'cached' | 'expired' | 'fallback';
