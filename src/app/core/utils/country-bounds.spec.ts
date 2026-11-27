import {
  COUNTRY_CURRENCY,
  countryForCoordinates,
  currencyForCoordinates,
  currencyForCountry,
} from './country-bounds';
import { readCountryCode } from './receipt-extraction.utils';

describe('countryForCoordinates', () => {
  it('places a capital in its own country', () => {
    expect(countryForCoordinates(37.5665, 126.978)).toBe('KR');
    expect(countryForCoordinates(35.6762, 139.6503)).toBe('JP');
    expect(countryForCoordinates(25.033, 121.5654)).toBe('TW');
    expect(countryForCoordinates(48.8566, 2.3522)).toBe('FR');
    expect(countryForCoordinates(-33.8688, 151.2093)).toBe('AU');
  });

  it('prefers the smaller box where two overlap', () => {
    expect(countryForCoordinates(22.3193, 114.1694)).toBe('HK');
    expect(countryForCoordinates(39.9042, 116.4074)).toBe('CN');
  });

  it('handles a box that crosses the antimeridian', () => {
    expect(countryForCoordinates(-18.1416, 178.4419)).toBe('FJ');
    expect(countryForCoordinates(-17.0, -179.9)).toBe('FJ');
  });

  it('returns nothing in open ocean', () => {
    expect(countryForCoordinates(0, -140)).toBeNull();
    expect(countryForCoordinates(-40, -20)).toBeNull();
  });

  it('returns nothing for land no box covers', () => {
    expect(countryForCoordinates(72.0, -40.0)).toBeNull();
    expect(countryForCoordinates(21.0, 10.0)).toBeNull();
  });

  it('resolves an unlisted country to whichever box swallows it', () => {
    expect(countryForCoordinates(-1.9403, 29.8739)).toBe('TZ');
  });

  it('rejects coordinates that are not coordinates', () => {
    expect(countryForCoordinates(NaN, 10)).toBeNull();
    expect(countryForCoordinates(10, NaN)).toBeNull();
    expect(countryForCoordinates(Infinity, 0)).toBeNull();
    expect(countryForCoordinates(91, 0)).toBeNull();
    expect(countryForCoordinates(0, 181)).toBeNull();
  });

  it('accepts the extremes of the valid range', () => {
    expect(() => countryForCoordinates(-90, -180)).not.toThrow();
    expect(() => countryForCoordinates(90, 180)).not.toThrow();
  });
});

describe('currencyForCountry', () => {
  it('maps a covered country to its currency', () => {
    expect(currencyForCountry('KR')).toBe('KRW');
    expect(currencyForCountry('JP')).toBe('JPY');
  });

  it('is case-insensitive', () => {
    expect(currencyForCountry('kr')).toBe('KRW');
  });

  it('maps every eurozone entry to the one currency', () => {
    for (const c of ['FR', 'DE', 'IT', 'ES', 'PT', 'NL', 'BE', 'AT', 'IE', 'GR', 'FI', 'HR']) {
      expect(currencyForCountry(c)).toBe('EUR');
    }
  });

  it('returns nothing for an unknown or absent country', () => {
    expect(currencyForCountry('ZZ')).toBeNull();
    expect(currencyForCountry(null)).toBeNull();
    expect(currencyForCountry(undefined)).toBeNull();
    expect(currencyForCountry('')).toBeNull();
  });

  it('names a currency the ISO table recognises, for every country in the table', () => {
    const known = new Set(Intl.supportedValuesOf('currency'));
    for (const [country, currency] of Object.entries(COUNTRY_CURRENCY)) {
      expect(known.has(currency)).withContext(`${country} → ${currency}`).toBeTrue();
    }
  });

  it('keys every entry by a country the runtime recognises', () => {
    for (const country of Object.keys(COUNTRY_CURRENCY)) {
      expect(readCountryCode(country)).withContext(country).toBe(country);
    }
  });
});

describe('currencyForCoordinates', () => {
  it('goes from a coordinate to money in one step', () => {
    expect(currencyForCoordinates(37.5665, 126.978)).toBe('KRW');
  });

  it('returns nothing where the coordinate cannot be placed', () => {
    expect(currencyForCoordinates(0, -140)).toBeNull();
  });
});
