import { DestroyRef, Injectable, inject, signal, computed } from '@angular/core';
import { Timestamp } from '@angular/fire/firestore';
import { Observable, of } from 'rxjs';
import { PwaService } from './pwa.service';
import { TranslationService } from './translation.service';
import {
  CurrencyInfo,
  ExchangeRates,
  CachedRates,
  RateSource,
  SUPPORTED_CURRENCIES,
  currencyDecimalPlaces,
  currencyInfoFor,
  isCurrencyCode,
  sanitizeRates
} from '../../models';

const CACHE_DURATION_MS = 12 * 60 * 60 * 1000;
/** Using ExchangeRate-API (free, no API key required, supports TWD/VND) */
const CURRENCY_API_URL = 'https://open.er-api.com/v6/latest/USD';
/**
 * Rates were cached in a shared /currencies/rates document that every signed-in
 * user could write, which let one account rewrite the rates converting every
 * other account's amounts. The cache is per-device now and that collection is
 * closed (firestore.rules); rates are global data, so there is nothing to gain
 * from storing them per account.
 */
const RATES_CACHE_KEY = 'home-account.exchangeRates';

/**
 * A boot that lands on `expired`/`fallback` gets this many refetch attempts
 * across the session, spent one per `online` event — not per minute or per
 * retry backoff — so a connection that flaps cannot burn them all before the
 * user even notices the stale line.
 */
const RATE_RETRY_LIMIT = 3;

@Injectable({ providedIn: 'root' })
export class CurrencyService {
  private translationService = inject(TranslationService);

  /** The formats `formatCurrency` has built, by language tag and currency code. */
  private currencyFormats = new Map<string, Intl.NumberFormat>();
  private pwaService = inject(PwaService);
  private destroyRef = inject(DestroyRef);

  /**
   * Present only while a stale table (expired/fallback) is waiting on a
   * reconnect to retry; armed once by initializeRates and torn down by
   * whichever of retryOnReconnect and the constructor's DestroyRef.onDestroy
   * callback ends the waiting first.
   */
  private onlineRetryHandler: (() => void) | null = null;
  private retryAttempts = 0;
  /**
   * The offline-queue.service.ts syncInProgress idiom: a flaky reconnect can
   * fire `online` twice before the first attempt's fetch settles, and without
   * this a second event would start a concurrent refreshRates() against the
   * same rate-limited API and double-spend the budget above.
   */
  private retryInFlight = false;
  /**
   * The boot fetch can outlive the injector: initializeRates's `finally` only
   * arms the listener once that fetch settles, which can land after
   * DestroyRef.onDestroy already ran. Without this flag, arming would attach
   * a `window` listener nothing is left registered to remove.
   */
  private destroyed = false;

  /** The picker's curated list, SUPPORTED_CURRENCIES, which nothing in the app writes. */
  currencies = signal<CurrencyInfo[]>(SUPPORTED_CURRENCIES);
  exchangeRates = signal<Map<string, number>>(new Map([['USD', 1]]));
  isLoading = signal<boolean>(false);
  lastUpdated = signal<Date | null>(null);
  /**
   * Which rung the loaded table came from, beside the stamp that says how old
   * it is. Null means the ladder has not settled yet — not a rung of its own:
   * nothing has chosen, and a reader that guesses during initialization would
   * report the placeholder table as though it were a source.
   */
  rateSource = signal<RateSource | null>(null);
  private ratesInitialized = signal<boolean>(false);
  private initPromise: Promise<void> | null = null;

  /** The curated list's codes, which canRepresentCurrency accepts before a rate table has loaded. */
  supportedCurrencyCodes = computed(() =>
    this.currencies().map(c => c.code)
  );

  constructor() {
    this.initPromise = this.initializeRates();
    this.destroyRef.onDestroy(() => {
      this.destroyed = true;
      this.removeOnlineRetryListener();
    });
  }

  /**
   * Initialize the rate table: a fresh cache is used as-is, otherwise a live
   * fetch, and on any failure the ladder — the cache even when expired (real
   * market data beats approximations), the compiled-in constants only when
   * this device has never seen a successful fetch. The cache is read once,
   * up front, so the catch can reuse it.
   */
  private async initializeRates(): Promise<void> {
    const cached = this.getCachedRates();

    try {
      if (cached && !this.isExpired(cached.lastUpdated)) {
        this.setRatesFromCache(cached, 'cached');
        return;
      }

      await this.refreshRates();
    } catch {
      if (cached) {
        this.setRatesFromCache(cached, 'expired');
      } else {
        this.setDefaultRates();
      }
    } finally {
      this.ratesInitialized.set(true);
      this.armOnlineRetryIfNeeded();
    }
  }

  /**
   * A boot that missed the live table gets no retry of its own — only a
   * reconnect can still bring it current this session. `online` fires on the
   * OS's say-so alone, so PwaService.isOnline() (the offline-queue.service.ts
   * idiom) confirms the connection actually carries traffic before spending
   * one of the limited attempts on a portal or a still-dead radio. A destroyed
   * instance never arms: see `destroyed`.
   */
  private armOnlineRetryIfNeeded(): void {
    if (this.destroyed) return;

    const source = this.rateSource();
    if (source !== 'expired' && source !== 'fallback') return;

    this.onlineRetryHandler = () => this.retryOnReconnect();
    window.addEventListener('online', this.onlineRetryHandler);
  }

  private retryOnReconnect(): void {
    if (this.retryInFlight) return;
    if (!this.pwaService.isOnline()) return;
    if (this.retryAttempts >= RATE_RETRY_LIMIT) {
      this.removeOnlineRetryListener();
      return;
    }

    this.retryAttempts += 1;
    this.retryInFlight = true;
    void this.refreshRates()
      .then(() => this.removeOnlineRetryListener())
      .catch(() => {
        if (this.retryAttempts >= RATE_RETRY_LIMIT) {
          this.removeOnlineRetryListener();
        }
      })
      .finally(() => {
        this.retryInFlight = false;
      });
  }

  private removeOnlineRetryListener(): void {
    if (!this.onlineRetryHandler) return;
    window.removeEventListener('online', this.onlineRetryHandler);
    this.onlineRetryHandler = null;
  }

  /** Wait for exchange rates to be initialized */
  async ensureRatesLoaded(): Promise<void> {
    if (this.ratesInitialized()) {
      return;
    }
    if (this.initPromise) {
      await this.initPromise;
    }
  }

  /** Load currencies (returns supported currencies list) */
  loadCurrencies(): Observable<CurrencyInfo[]> {
    return of(SUPPORTED_CURRENCIES);
  }

  /** Get exchange rate between two currencies */
  getExchangeRate(from: string, to: string): number {
    if (from === to) return 1;

    const rates = this.exchangeRates();
    const fromRate = rates.get(from) ?? 1;
    const toRate = rates.get(to) ?? 1;

    return toRate / fromRate;
  }

  /** Convert amount from one currency to another */
  convert(amount: number, from: string, to: string): number {
    const rate = this.getExchangeRate(from, to);
    return amount * rate;
  }

  /**
   * Base-currency value of a transaction for aggregation. Prefers the
   * exchange-rate snapshot stored at write time so totals are deterministic
   * (independent of whether live rates have finished loading), but only when
   * the snapshot is trustworthy; otherwise converts live:
   *  - no snapshot (legacy rows written before it existed);
   *  - snapshot stamped against a different base currency (the preference
   *    changed since the row was written);
   *  - corrupt cross-currency snapshot: a 1:1 rate between two different
   *    currencies can only come from unloaded rates at write time or a
   *    since-changed base currency, never from a real market rate.
   */
  amountInBase(
    transaction: {
      amount: number;
      currency: string;
      amountInBaseCurrency?: number;
      exchangeRate?: number;
      baseCurrency?: string;
    },
    baseCurrency: string
  ): number {
    const snapshot = transaction.amountInBaseCurrency;
    const liveConvert = () =>
      this.convert(transaction.amount, transaction.currency, baseCurrency);

    if (snapshot == null) return liveConvert();

    const stampMismatch =
      transaction.baseCurrency != null && transaction.baseCurrency !== baseCurrency;

    const looksUnconverted =
      transaction.exchangeRate != null
        ? transaction.exchangeRate === 1
        : snapshot === transaction.amount;
    const corrupt = transaction.currency !== baseCurrency && looksUnconverted;

    return stampMismatch || corrupt ? liveConvert() : snapshot;
  }

  /**
   * Refresh exchange rates from ExchangeRate-API (free, no key required).
   * Rejects on any failure — transport, HTTP status, or an in-band error
   * body — leaving the signals and the device cache untouched, so a caller's
   * fallback runs against clean state. Nothing is caught here: the rejection
   * is the report, and initializeRates walks the fallback ladder on it
   * (ADR 0037, docs/exchange-rates.md) — a device that never reached the
   * network is a state the signals already carry, not an error to print.
   */
  async refreshRates(): Promise<void> {
    this.isLoading.set(true);

    try {
      const response = await fetch(CURRENCY_API_URL);

      if (!response.ok) {
        throw new Error(`API request failed: ${response.status}`);
      }

      const data = await response.json();

      const rates = data?.result === 'success' ? sanitizeRates(data.rates) : null;
      if (!rates) {
        throw new Error(
          `API returned an unusable body: ${data?.['error-type'] ?? data?.result ?? 'malformed'}`
        );
      }

      this.exchangeRates.set(this.withBuiltInFallback(rates));
      this.lastUpdated.set(new Date());
      this.rateSource.set('live');

      this.cacheRates(rates);
    } finally {
      this.isLoading.set(false);
    }
  }

  /**
   * The amount as the reader's language writes it in that currency, to the
   * currency's own decimal places: the one format every figure a reader sees
   * goes through, a table's cell and a chart's tooltip alike.
   *
   * The `Intl.NumberFormat` is built once for a language and a currency and
   * kept, as LocaleFormatService keeps its own: a table writes one figure a
   * cell and a tooltip one a hover, and each used to build a format, and a
   * second to learn the currency's decimal places. A code Intl refuses is
   * never kept; it is written with its symbol and a fixed figure each time.
   */
  formatCurrency(amount: number, currencyCode: string): string {
    const locale = this.translationService.getIntlLocale();
    const key = `${locale}|${currencyCode}`;
    let format = this.currencyFormats.get(key);

    if (!format) {
      const digits = currencyDecimalPlaces(currencyCode);
      try {
        format = new Intl.NumberFormat(locale, {
          style: 'currency',
          currency: currencyCode,
          minimumFractionDigits: digits,
          maximumFractionDigits: digits
        });
      } catch {
        const symbol = this.getCurrencyInfo(currencyCode)?.symbol ?? currencyCode;
        return `${symbol}${amount.toFixed(digits)}`;
      }
      this.currencyFormats.set(key, format);
    }

    return format.format(amount);
  }

  /**
   * Whether the three-letter code stands beside a figure `formatCurrency`
   * wrote, for the reader's language now. It does not where the figure's own
   * symbol already tells the currency apart: where Intl widened the symbol
   * for that language, so it differs from the narrow one (US$ against $), or
   * where the symbol is the code itself (CHF), which Intl writes in capitals
   * however the code was stored. Any other symbol keeps the code beside it: a
   * bare $, and also € and £.
   *
   * A runtime that refuses `narrowSymbol`, or the code, cannot say which kind
   * of symbol the figure carries, so the code is shown: a currency named twice
   * is better than a $ that names none.
   */
  showsCodeBesideFigure(currencyCode: string): boolean {
    const locale = this.translationService.getIntlLocale();
    const symbolAs = (currencyDisplay: 'symbol' | 'narrowSymbol') =>
      new Intl.NumberFormat(locale, { style: 'currency', currency: currencyCode, currencyDisplay })
        .formatToParts(0)
        .find(part => part.type === 'currency')?.value;

    try {
      const symbol = symbolAs('symbol');
      return symbol === symbolAs('narrowSymbol') && symbol !== currencyCode.toUpperCase();
    } catch {
      return true;
    }
  }

  /**
   * Plain-digit amount for machine-facing text (LLM prompts, exports): no
   * symbol, no grouping; sub-digits only for currencies that use them.
   */
  formatAmount(amount: number, currencyCode: string): string {
    return amount.toFixed(currencyDecimalPlaces(currencyCode));
  }

  /**
   * Get currency info by code. Falls back to an ISO-code descriptor for the
   * currencies the picker does not carry: extraction can hand back any of the
   * 160+ codes the rates endpoint knows, and those must still render.
   */
  getCurrencyInfo(code: string): CurrencyInfo | undefined {
    return this.currencies().find(c => c.code === code) ?? currencyInfoFor(code);
  }

  /**
   * Whether an amount in this code can be stored and converted. The seam
   * between what extraction may produce and what the picker offers: a receipt
   * in a currency nobody translated still belongs under its own code, so this
   * is the check import paths want, not membership of SUPPORTED_CURRENCIES.
   *
   * A curated code answers true even before the ladder has settled, while the
   * table is still the USD-only placeholder.
   */
  canRepresentCurrency(code: string): boolean {
    if (!isCurrencyCode(code)) {
      return false;
    }
    const normalized = code.toUpperCase();
    return this.exchangeRates().has(normalized)
      || this.supportedCurrencyCodes().includes(normalized);
  }

  /** Get list of supported currencies (the picker's curated list) */
  getSupportedCurrencies(): CurrencyInfo[] {
    return this.currencies();
  }

  /** Cache rates on the device */
  private cacheRates(rates: ExchangeRates): void {
    try {
      localStorage.setItem(
        RATES_CACHE_KEY,
        JSON.stringify({ rates, lastUpdatedMs: Date.now() })
      );
    } catch (error) {
      console.error('Failed to cache rates:', error);
    }
  }

  /** Get cached rates from the device */
  private getCachedRates(): CachedRates | null {
    try {
      const raw = localStorage.getItem(RATES_CACHE_KEY);
      if (!raw) return null;

      const parsed = JSON.parse(raw) as { rates?: unknown; lastUpdatedMs?: unknown };
      if (typeof parsed?.lastUpdatedMs !== 'number' || !parsed.rates) {
        return null;
      }

      const rates = sanitizeRates(parsed.rates);
      if (!rates) {
        return null;
      }

      return { rates, lastUpdated: Timestamp.fromMillis(parsed.lastUpdatedMs) };
    } catch (error) {
      console.error('Failed to get cached rates:', error);
      return null;
    }
  }

  /** Check if cached rates are expired */
  private isExpired(lastUpdated: Timestamp): boolean {
    const updatedTime = lastUpdated.toDate().getTime();
    const now = Date.now();
    return now - updatedTime > CACHE_DURATION_MS;
  }

  /**
   * Set rates from cache. The rung is passed in rather than re-derived here:
   * both call sites already know whether this cache was fresh or is standing
   * in for a failed fetch, and a second isExpired() call would answer against
   * a later clock than the decision it is meant to report.
   */
  private setRatesFromCache(cached: CachedRates, source: RateSource): void {
    const rates = this.withBuiltInFallback(cached.rates);
    rates.set('USD', 1);
    this.exchangeRates.set(rates);
    this.lastUpdated.set(cached.lastUpdated.toDate());
    this.rateSource.set(source);
  }

  /**
   * A currency the compiled-in table knows (getDefaultRatesObject) that an
   * accepted live or cached table is missing — sanitizeRates dropped its
   * entry as malformed — keeps its compiled-in approximation here instead of
   * falling through to getExchangeRate's `?? 1`: a dropped rate must not
   * silently become a 1:1 conversion, the class of an earlier defect where
   * every currency converted at par. A code the compiled-in table itself
   * does not carry is untouched by this and still resolves via `?? 1` at
   * read time. The accepted table's own values always win over the
   * approximation, live or cached.
   */
  private withBuiltInFallback(rates: ExchangeRates): Map<string, number> {
    const merged = new Map<string, number>(Object.entries(this.getDefaultRatesObject()));
    for (const [code, value] of Object.entries(rates)) {
      merged.set(code, value);
    }
    return merged;
  }

  /** Get default rates as object (fallback when API is unavailable) */
  private getDefaultRatesObject(): Record<string, number> {
    return {
      USD: 1,
      EUR: 0.92,
      GBP: 0.79,
      THB: 34.5,
      JPY: 149.5,
      CNY: 7.25,
      KRW: 1320,
      SGD: 1.34,
      AUD: 1.53,
      INR: 83.2,
      TWD: 31.5,
      HKD: 7.82,
      MYR: 4.7,
      PHP: 56.2,
      IDR: 15700,
      VND: 24500,
      CAD: 1.36,
      CHF: 0.88,
      NZD: 1.64
    };
  }

  /**
   * Install the compiled-in approximations — the last rung of the fallback
   * ladder, reached only when this device has never cached a real table.
   * lastUpdated stays null on purpose: it reports when real market data
   * arrived, and these numbers are not that.
   */
  private setDefaultRates(): void {
    const approximateRates = this.getDefaultRatesObject();
    const defaultRates = new Map<string, number>(Object.entries(approximateRates));
    this.exchangeRates.set(defaultRates);
    this.rateSource.set('fallback');
  }
}
