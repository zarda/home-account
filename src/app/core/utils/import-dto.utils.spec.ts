import { ImportRowFields, imageMetadataOf, importAmount, locationSlot, readTransactionSnapshot, resolveImportCurrency, resolveImportDate, toCreateTransactionDTO } from './import-dto.utils';
import { readConfidence } from './receipt-extraction.utils';
import { parseDateInput } from './transaction-date.utils';
import { ProcessedTransaction } from '../services/ai-types';

describe('toCreateTransactionDTO', () => {
  const date = new Date(2026, 5, 1);

  it('builds a bare row into exactly the six required keys', () => {
    const dto = toCreateTransactionDTO({ type: 'income', amount: 5, date }, 'USD');

    expect(Object.keys(dto).sort()).toEqual(
      ['amount', 'categoryId', 'currency', 'date', 'description', 'type'].sort()
    );
    expect(dto.type).toBe('income');
    expect(dto.amount).toBe(5);
    expect(dto.currency).toBe('USD');
    expect(dto.categoryId).toBe('other_income');
    expect(dto.description).toBe('Imported transaction');
    expect(dto.date).toBe(date);
  });

  it('carries every optional field a row can hold', () => {
    const dto = toCreateTransactionDTO({
      type: 'expense',
      amount: 12.5,
      currency: 'EUR',
      categoryId: 'food',
      description: 'Lunch',
      date,
      note: 'team lunch',
      tags: ['work', 'reimbursable'],
      location: { name: 'Berlin Mitte' },
      isRecurring: true,
      recurringId: 'rec-1',
      period: 'monthly'
    }, 'USD');

    expect(dto).toEqual({
      type: 'expense',
      amount: 12.5,
      currency: 'EUR',
      categoryId: 'food',
      description: 'Lunch',
      date,
      note: 'team lunch',
      tags: ['work', 'reimbursable'],
      location: { name: 'Berlin Mitte' },
      isRecurring: true,
      recurringId: 'rec-1',
      period: 'monthly'
    });
  });

  it('writes no share keys, whatever the row it is handed carries', () => {
    const row: ImportRowFields & { sharedWith: string[] } = {
      type: 'expense', amount: 5, date, sharedWith: ['households/h1'],
    };

    const dto = toCreateTransactionDTO(row, 'USD');

    expect('sharedWith' in dto).toBeFalse();
    expect(JSON.stringify(dto)).not.toContain('households/');
  });

  it("writes no review-step mark of the card's: a place the reviewer added lands as its location alone", () => {
    const row: ImportRowFields & { placeAddedOnCard: true; editedOnCard: true } = {
      type: 'expense', amount: 5, date, location: { name: 'Market hall' },
      placeAddedOnCard: true, editedOnCard: true,
    };

    const dto = toCreateTransactionDTO(row, 'USD');

    expect('placeAddedOnCard' in dto).toBeFalse();
    expect('editedOnCard' in dto).toBeFalse();
    expect(dto.location).toEqual({ name: 'Market hall' });
    expect(Object.keys(dto.location ?? {})).toEqual(['name']);
    expect(JSON.stringify(dto)).not.toContain('OnCard');
  });

  it('derives the type from the sign when the row has none', () => {
    const dto = toCreateTransactionDTO({ amount: -3, date }, 'USD');

    expect(dto.type).toBe('expense');
    expect(dto.amount).toBe(3);
  });

  it('lets an explicit type override the sign', () => {
    const dto = toCreateTransactionDTO({ type: 'expense', amount: 7, date }, 'USD');

    expect(dto.type).toBe('expense');
  });

  it('falls back to the base currency on an empty code', () => {
    const dto = toCreateTransactionDTO({ amount: 1, currency: '', date }, 'GBP');

    expect(dto.currency).toBe('GBP');
  });

  it('falls back to the catch-all category on an empty id', () => {
    const dto = toCreateTransactionDTO({ amount: 1, categoryId: '', date }, 'USD');

    expect(dto.categoryId).toBe('other_expense');
  });

  it('lets isRecurring: false travel', () => {
    const dto = toCreateTransactionDTO({ amount: 1, date, isRecurring: false }, 'USD');

    expect(dto.isRecurring).toBeFalse();
  });

  it('drops a recurringId the review step cleared', () => {
    const dto = toCreateTransactionDTO({ amount: 1, date, recurringId: undefined }, 'USD');

    expect('recurringId' in dto).toBeFalse();
  });

  it('omits an empty tag list rather than writing an empty array', () => {
    const dto = toCreateTransactionDTO({ amount: 1, date, tags: [] }, 'USD');

    expect('tags' in dto).toBeFalse();
  });

  it('omits an empty note', () => {
    const dto = toCreateTransactionDTO({ amount: 1, date, note: '' }, 'USD');

    expect('note' in dto).toBeFalse();
  });

  it('rounds the amount to the currency it writes', () => {
    const dto = toCreateTransactionDTO({ amount: 179.33, currency: 'JPY', date }, 'USD');

    expect(dto.amount).toBe(179);
  });

  it('rounds to the base currency\'s unit when the row carries none', () => {
    const dto = toCreateTransactionDTO({ amount: 12.5, date }, 'JPY');

    expect(dto.amount).toBe(13);
  });

  it('folds a NaN amount to 0 rather than writing NaN', () => {
    const dto = toCreateTransactionDTO({ amount: Number.NaN, date }, 'USD');

    expect(dto.amount).toBe(0);
  });
});

describe('resolveImportCurrency', () => {
  it('keeps a currency somebody read, with no flag', () => {
    expect(resolveImportCurrency('JPY', 'USD')).toEqual({ currency: 'JPY' });
  });
  it('substitutes the base currency and says so when nothing was read', () => {
    expect(resolveImportCurrency('', 'USD')).toEqual({ currency: 'USD', currencyFellBack: true });
    expect(resolveImportCurrency(undefined, 'USD')).toEqual({ currency: 'USD', currencyFellBack: true });
  });
});

describe('importAmount', () => {
  it('rounds to what the row\'s own currency can hold', () => {
    expect(importAmount(179.33, 'JPY')).toBe(179);
    expect(importAmount(1.2345, 'KWD')).toBe(1.235);
  });

  it('writes the figure unsigned', () => {
    expect(importAmount(-4.126, 'USD')).toBe(4.13);
  });

  it('lands a figure under the currency\'s unit on zero', () => {
    expect(importAmount(0.4, 'JPY')).toBe(0);
  });
});

describe('resolveImportDate', () => {
  /**
   * The frozen clock. Callers leave `now` to resolveImportDate's default, so
   * a case mocks the date rather than passing a third argument; every
   * assertion is an instant or a delegation, never a local calendar part,
   * which is why this file stays out of `test:dates`.
   */
  const now = new Date(2026, 7, 20, 9, 30);
  const DAY_MS = 24 * 60 * 60 * 1000;

  beforeEach(() => {
    jasmine.clock().install();
    jasmine.clock().mockDate(now);
  });

  afterEach(() => {
    jasmine.clock().uninstall();
  });

  it('keeps a parsed date-only string, delegating to parseDateInput', () => {
    const result = resolveImportDate('2026-08-12');

    expect(+result.date).toBe(+parseDateInput('2026-08-12')!);
    expect(result.dateAssumed).toBeUndefined();
  });

  it("keeps a confident reading's own confidence, unmarked", () => {
    const result = resolveImportDate('2026-08-12', 0.95);

    expect(+result.date).toBe(+parseDateInput('2026-08-12')!);
    expect(result.dateConfidence).toBe(0.95);
    expect(result.dateAssumed).toBeUndefined();
  });

  it('substitutes now, marks the row, and forces confidence 0 on an unreadable string', () => {
    const result = resolveImportDate('31/12/2024', 0.95);

    expect(+result.date).toBe(+now);
    expect(result.dateConfidence).toBe(0);
    expect(result.dateAssumed).toBeTrue();
  });

  it('substitutes now on a well-shaped but impossible date', () => {
    const result = resolveImportDate('2026-02-31');

    expect(+result.date).toBe(+now);
    expect(result.dateConfidence).toBe(0);
    expect(result.dateAssumed).toBeTrue();
  });

  it('substitutes now and marks a parsed date graded below the threshold, keeping its confidence', () => {
    const result = resolveImportDate('2026-08-12', 0.5);

    expect(+result.date).toBe(+now);
    expect(result.dateConfidence).toBe(0.5);
    expect(result.dateAssumed).toBeTrue();
  });

  it('keeps a parsed date when confidence is undefined, unmarked', () => {
    const result = resolveImportDate('2026-08-12', undefined);

    expect(+result.date).toBe(+parseDateInput('2026-08-12')!);
    expect('dateConfidence' in result).toBeFalse();
    expect(result.dateAssumed).toBeUndefined();
  });

  it('keeps a date read at exactly the verify threshold', () => {
    const result = resolveImportDate('2026-08-12', 0.7);

    expect(+result.date).toBe(+parseDateInput('2026-08-12')!);
    expect(result.dateConfidence).toBe(0.7);
    expect(result.dateAssumed).toBeUndefined();
  });

  it('a graded date beyond tomorrow lands on today, marked implausible', () => {
    const beyondTomorrow = new Date(+now + 2 * DAY_MS);
    const result = resolveImportDate(beyondTomorrow, 0.9);

    expect(+result.date).toBe(+now);
    expect(result.dateConfidence).toBe(0.9);
    expect(result.dateAssumed).toBeTrue();
    expect(result.dateImplausible).toBeTrue();
  });

  it('a graded date older than ten years lands on today, marked implausible', () => {
    const elevenYearsBack = new Date(now.getFullYear() - 11, now.getMonth(), now.getDate());
    const result = resolveImportDate(elevenYearsBack, 0.9);

    expect(+result.date).toBe(+now);
    expect(result.dateConfidence).toBe(0.9);
    expect(result.dateAssumed).toBeTrue();
    expect(result.dateImplausible).toBeTrue();
  });

  it('tomorrow within the grace day is kept', () => {
    const withinGrace = new Date(+now + 20 * 60 * 60 * 1000);
    const result = resolveImportDate(withinGrace, 0.9);

    expect(+result.date).toBe(+withinGrace);
    expect(result.dateConfidence).toBe(0.9);
    expect(result.dateAssumed).toBeUndefined();
    expect(result.dateImplausible).toBeUndefined();
  });

  it('a nine-year-old graded date is kept', () => {
    const nineYearsBack = new Date(now.getFullYear() - 9, now.getMonth(), now.getDate());
    const result = resolveImportDate(nineYearsBack, 0.9);

    expect(+result.date).toBe(+nineYearsBack);
    expect(result.dateConfidence).toBe(0.9);
    expect(result.dateAssumed).toBeUndefined();
    expect(result.dateImplausible).toBeUndefined();
  });

  it('an ungraded absurd date is kept untouched', () => {
    const elevenYearsBack = new Date(now.getFullYear() - 11, now.getMonth(), now.getDate());
    const result = resolveImportDate(elevenYearsBack, undefined);

    expect(+result.date).toBe(+elevenYearsBack);
    expect('dateConfidence' in result).toBeFalse();
    expect(result.dateAssumed).toBeUndefined();
    expect(result.dateImplausible).toBeUndefined();
  });

  it('a date the model graded 72 is still a graded date, so a year out of the window lands on today, marked implausible', () => {
    const elevenYearsBack = new Date(now.getFullYear() - 11, now.getMonth(), now.getDate());
    const result = resolveImportDate(elevenYearsBack, readConfidence(72));

    expect(+result.date).toBe(+now);
    expect(result.dateAssumed).toBeTrue();
    expect(result.dateImplausible).toBeTrue();
  });

  it("the implausible branch forwards the reader's grade", () => {
    const elevenYearsBack = new Date(now.getFullYear() - 11, now.getMonth(), now.getDate());
    const result = resolveImportDate(elevenYearsBack, 0.4);

    expect(result.dateImplausible).toBeTrue();
    expect(result.dateConfidence).toBe(0.4);
  });
});

describe('toCreateTransactionDTO and the review flags', () => {
  it('never forwards currencyFellBack — it is a review-step mark, not a field', () => {
    const dto = toCreateTransactionDTO(
      { amount: 5, date: new Date(2026, 0, 1), currency: 'USD', currencyFellBack: true } as never,
      'USD'
    );
    expect('currencyFellBack' in dto).toBeFalse();
  });

  it('never forwards receiptCountry — it is a review-step mark, not a field', () => {
    const dto = toCreateTransactionDTO(
      {
        amount: 5,
        date: new Date(2026, 0, 1),
        location: { name: 'Shibuya', country: 'JP' },
        receiptCountry: 'JP'
      } as never,
      'USD'
    );
    expect('receiptCountry' in dto).toBeFalse();
    expect(dto.location).toEqual({ name: 'Shibuya', country: 'JP' });
  });

  it('never forwards dateAssumed — it is a review-step mark, not a field', () => {
    const dto = toCreateTransactionDTO(
      { amount: 5, date: new Date(2026, 0, 1), dateAssumed: true } as never,
      'USD'
    );
    expect('dateAssumed' in dto).toBeFalse();
  });

  it('never forwards dateReviewed — it is a review-step mark, not a field', () => {
    const dto = toCreateTransactionDTO(
      { amount: 5, date: new Date(2026, 0, 1), dateReviewed: true } as never,
      'USD'
    );
    expect('dateReviewed' in dto).toBeFalse();
  });

  it('never forwards fileRate — the confirm step converts with it, the DTO never carries it', () => {
    const dto = toCreateTransactionDTO(
      {
        amount: 2000,
        date: new Date(2026, 0, 1),
        currency: 'JPY',
        fileRate: { exchangeRate: 0.0075, baseCurrency: 'USD', currency: 'JPY' }
      } as never,
      'USD'
    );
    expect('fileRate' in dto).toBeFalse();
    expect('exchangeRate' in dto).toBeFalse();
    expect('amountInBaseCurrency' in dto).toBeFalse();
  });

  it('never forwards importFailure or importAttempts — review-only marks the wizard sets on a re-offered row', () => {
    const dto = toCreateTransactionDTO(
      {
        amount: 5,
        date: new Date(2026, 0, 1),
        importFailure: 'import.rowFailedAmount',
        importAttempts: 2
      } as never,
      'USD'
    );
    expect('importFailure' in dto).toBeFalse();
    expect('importAttempts' in dto).toBeFalse();
  });

  it('never forwards editedOnCard — the mark Remove reads before it asks, not a field', () => {
    const dto = toCreateTransactionDTO(
      { amount: 5, date: new Date(2026, 0, 1), editedOnCard: true } as never,
      'USD'
    );
    expect('editedOnCard' in dto).toBeFalse();
  });

  it('never forwards movedCategory — a review-step mark, not a field', () => {
    const dto = toCreateTransactionDTO(
      {
        amount: 5,
        date: new Date(2026, 0, 1),
        movedCategory: { suggestedCategoryId: 'food', categoryConfidence: 0.9 },
      } as never,
      'USD'
    );
    expect('movedCategory' in dto).toBeFalse();
  });

  it('never forwards typeFlaggedAs — a review-step mark, not a field', () => {
    const dto = toCreateTransactionDTO(
      { amount: 5, date: new Date(2026, 0, 1), typeFlaggedAs: 'expense' } as never,
      'USD'
    );
    expect('typeFlaggedAs' in dto).toBeFalse();
  });

  it('never forwards readOnDevice — a review-step mark, not a field', () => {
    const dto = toCreateTransactionDTO(
      { amount: 5, date: new Date(2026, 0, 1), readOnDevice: true } as never,
      'USD'
    );
    expect('readOnDevice' in dto).toBeFalse();
  });

  it('never forwards where a grade came from — categorySource and fieldDoubt are review-step marks', () => {
    const dto = toCreateTransactionDTO(
      {
        amount: 5,
        date: new Date(2026, 0, 1),
        categorySource: 'memory',
        fieldDoubt: { amount: 'itemSum', date: 'unread' },
      } as never,
      'USD'
    );
    expect('categorySource' in dto).toBeFalse();
    expect('fieldDoubt' in dto).toBeFalse();
  });
});

describe('readTransactionSnapshot', () => {
  it('reads the conversion a stored row was written with', () => {
    const record = {
      amount: 1200, currency: 'THB',
      exchangeRate: 0.029, baseCurrency: 'USD', amountInBaseCurrency: 34.78
    };
    expect(readTransactionSnapshot(record))
      .toEqual({ exchangeRate: 0.029, baseCurrency: 'USD', amountInBaseCurrency: 34.78 });
  });

  it('reads nothing unless all three are there and well-typed', () => {
    const records: Record<string, unknown>[] = [
      { baseCurrency: 'USD', amountInBaseCurrency: 34.78 },
      { exchangeRate: 0.029, amountInBaseCurrency: 34.78 },
      { exchangeRate: 0.029, baseCurrency: 'USD' },
      { exchangeRate: '0.029', baseCurrency: 'USD', amountInBaseCurrency: 34.78 },
      { exchangeRate: 0.029, baseCurrency: '', amountInBaseCurrency: 34.78 },
      { exchangeRate: 0.029, baseCurrency: 840, amountInBaseCurrency: 34.78 },
      { exchangeRate: 0.029, baseCurrency: 'USD', amountInBaseCurrency: null },
    ];
    for (const record of records) {
      expect(readTransactionSnapshot(record)).withContext(JSON.stringify(record)).toBeUndefined();
    }
  });

  it('reads nothing when the base figure overflowed to infinity', () => {
    const record = JSON.parse('{"exchangeRate": 0.029, "baseCurrency": "USD", "amountInBaseCurrency": 1e999}');
    expect(record.amountInBaseCurrency).withContext('precondition: the literal overflowed').toBe(Infinity);

    expect(readTransactionSnapshot(record)).toBeUndefined();
  });
});

describe('locationSlot', () => {
  it('writes a country-only location when a receipt named a country and printed no address', () => {
    expect(locationSlot(undefined, 'KR')).toEqual({ location: { country: 'KR' } });
  });

  it('keeps the printed address and its country together', () => {
    expect(locationSlot('Myeongdong', 'KR')).toEqual({
      location: { name: 'Myeongdong', country: 'KR' }
    });
  });

  it('writes no location at all when neither a name nor a country was read', () => {
    expect(locationSlot(undefined, undefined)).toEqual({});
  });

  it('never writes an empty location map', () => {
    expect(locationSlot('', '')).toEqual({});
    expect(locationSlot('   ', '   ')).toEqual({});
  });

  it('never writes a blank name', () => {
    const slot = locationSlot('   ', 'JP');
    expect(slot.location).toEqual({ country: 'JP' });
    expect('name' in slot.location!).toBeFalse();
  });

  it('trims a name rather than storing the padding', () => {
    expect(locationSlot('  Shibuya  ')).toEqual({ location: { name: 'Shibuya' } });
  });

  it('carries coordinates only alongside something that names the place', () => {
    expect(locationSlot('Shibuya', undefined, { lat: 35.6, lng: 139.7 })).toEqual({
      location: { name: 'Shibuya', lat: 35.6, lng: 139.7 }
    });
    expect(locationSlot(undefined, undefined, { lat: 35.6, lng: 139.7 })).toEqual({});
  });

  it('keeps a zero coordinate, which is a real place and not an absent one', () => {
    const slot = locationSlot(undefined, 'GH', { lat: 0, lng: 0 });
    expect(slot.location).toEqual({ lat: 0, lng: 0, country: 'GH' });
  });
});

describe('toCreateTransactionDTO and the location it writes', () => {
  const date = new Date(2026, 5, 1);

  it('writes a country-only location from the review-step mark', () => {
    const dto = toCreateTransactionDTO({ amount: 9, date, receiptCountry: 'KR' }, 'USD');

    expect(dto.location).toEqual({ country: 'KR' });
  });

  it('prefers the row location country over the review-step mark', () => {
    const dto = toCreateTransactionDTO({
      amount: 9,
      date,
      location: { name: 'Myeongdong', country: 'KR' },
      receiptCountry: 'JP'
    }, 'USD');

    expect(dto.location)
      .withContext('the address and its country came from one answer, and the mark is its weaker copy')
      .toEqual({ name: 'Myeongdong', country: 'KR' });
  });

  it('lends the mark to a location the address named but left countryless', () => {
    const dto = toCreateTransactionDTO({
      amount: 9,
      date,
      location: { name: 'Myeongdong' },
      receiptCountry: 'KR'
    }, 'USD');

    expect(dto.location).toEqual({ name: 'Myeongdong', country: 'KR' });
  });

  it('writes no location when neither the row nor the mark says anything', () => {
    const dto = toCreateTransactionDTO({ amount: 9, date }, 'USD');

    expect('location' in dto).toBeFalse();
  });

  it('never lets the mark itself reach the document', () => {
    const dto = toCreateTransactionDTO({ amount: 9, date, receiptCountry: 'KR' }, 'USD');

    expect('receiptCountry' in dto).toBeFalse();
  });
});

describe('imageMetadataOf', () => {
  function read(overrides: Partial<ProcessedTransaction> = {}): ProcessedTransaction {
    return {
      date: new Date(2026, 5, 1),
      description: 'Konbini',
      amount: 880,
      type: 'expense',
      currency: 'JPY',
      confidence: 0.9,
      source: 'cloud',
      ...overrides,
    };
  }

  it('builds a row\'s image metadata only when the reader placed it', () => {
    expect(imageMetadataOf(read())).toBeUndefined();

    expect(imageMetadataOf(read({ imageIndex: 2 }))).toEqual({
      imageIndex: 2,
      imageId: 'image_2',
      confidenceScore: 0.9,
    });

    expect(imageMetadataOf(read({ receiptId: 3 }))).toEqual({
      imageIndex: 0,
      imageId: 'image_0',
      confidenceScore: 0.9,
      receiptId: 3,
    });

    expect(imageMetadataOf(read({ imageIndex: 0, mergedFromImages: [0, 1], receiptId: 1 }))).toEqual({
      imageIndex: 0,
      imageId: 'image_0',
      confidenceScore: 0.9,
      mergedFromImages: [0, 1],
      receiptId: 1,
    });
  });
});
