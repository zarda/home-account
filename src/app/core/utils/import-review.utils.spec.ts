import {
  ROW_FAILURE_KEYS,
  WHOLE_IMPORT_FAILURE_KEYS,
  type TypeFlagRow,
  answerTypeFlag,
  blankImportRow,
  closeSentence,
  countSentences,
  countTypeAnswers,
  datedToday,
  fieldDoubtSentence,
  imageSources,
  importFailureFamily,
  importFailureKey,
  aiFailureLine,
  joinSentences,
  sentenceLead,
  mergeImportRows,
  mergeableRow,
  needsDateAnswer,
  parseAmountInput,
  queuedReceiptLine,
  readerFlaggedType,
  reviewNoticesFrom,
  rowCarriesReviewerWork,
  rowIsUnfilled,
  sameSplit,
  splitImportRow,
  sumByCurrency,
  wholeImportFailureKey,
  withoutFieldConfidence,
  withoutFieldDoubt,
} from './import-review.utils';
import { CategorizedImportTransaction, FieldDoubt, ImagePositionMetadata, VERIFY_FIELD_THRESHOLD } from '../../models';
import { catalogTranslator, echoTranslation } from '../services/testing';

describe('import-review.utils', () => {
  describe('datedToday', () => {
    const now = new Date(2026, 5, 15, 12, 30);

    it('is true from local midnight to the last millisecond of the day', () => {
      expect(datedToday(new Date(2026, 5, 15, 0, 0, 0, 0), now)).toBeTrue();
      expect(datedToday(new Date(2026, 5, 15, 23, 59, 59, 999), now)).toBeTrue();
    });

    it('is false one millisecond either side', () => {
      expect(datedToday(new Date(2026, 5, 15, 0, 0, 0, -1), now)).toBeFalse();
      expect(datedToday(new Date(2026, 5, 15, 23, 59, 59, 1000), now)).toBeFalse();
    });

    it('honours the now it is given over the clock', () => {
      expect(datedToday(now, new Date(2026, 5, 16, 0, 0, 0, 0))).toBeFalse();
      expect(datedToday(now, new Date(2026, 5, 15, 0, 0, 0, 0))).toBeTrue();
    });

    it('defaults now to the clock', () => {
      expect(datedToday(new Date())).toBeTrue();
    });
  });

  describe('withoutFieldConfidence', () => {
    it('drops the named grade and keeps the other', () => {
      expect(withoutFieldConfidence({ amount: 0.5, date: 0.3 }, 'date')).toEqual({ amount: 0.5 });
      expect(withoutFieldConfidence({ amount: 0.5, date: 0.3 }, 'amount')).toEqual({ date: 0.3 });
    });

    it('returns undefined once the last grade is gone, not an empty object', () => {
      expect(withoutFieldConfidence({ date: 0.3 }, 'date')).toBeUndefined();
      expect(withoutFieldConfidence({ amount: 0.3 }, 'amount')).toBeUndefined();
    });

    it('passes an absent grade through', () => {
      expect(withoutFieldConfidence(undefined, 'date')).toBeUndefined();
    });

    it('leaves the grade it was given untouched', () => {
      const grade = { amount: 0.5, date: 0.3 };
      withoutFieldConfidence(grade, 'date');
      expect(grade).toEqual({ amount: 0.5, date: 0.3 });
    });
  });

  describe('withoutFieldDoubt', () => {
    it('drops one reason, undefined when none is left', () => {
      const doubt: FieldDoubt = { amount: 'itemSum', date: 'unread' };
      expect(withoutFieldDoubt(doubt, 'amount')).withContext('the date\'s reason stays').toEqual({ date: 'unread' });
      expect(withoutFieldDoubt(doubt, 'date')).withContext('the amount\'s reason stays').toEqual({ amount: 'itemSum' });
      expect(withoutFieldDoubt({ amount: 'totalDisagrees' }, 'amount'))
        .withContext('the last reason gone is no doubt, not an empty one')
        .toBeUndefined();
      expect(withoutFieldDoubt({ date: 'unread' }, 'amount'))
        .withContext('a field with no reason leaves the other\'s standing')
        .toEqual({ date: 'unread' });
      expect(withoutFieldDoubt(undefined, 'date')).withContext('no doubt stays none').toBeUndefined();
      expect(doubt).withContext('the row\'s own object is untouched').toEqual({ amount: 'itemSum', date: 'unread' });
    });
  });

  describe('the type the reader flagged', () => {
    const typed = (overrides: Partial<TypeFlagRow> = {}): TypeFlagRow => ({ type: 'expense', ...overrides });

    describe('readerFlaggedType', () => {
      it('reads a standing type flag as the type the row shows', () => {
        expect(readerFlaggedType(typed({ type: 'income', fieldConfidence: { type: 0.5 } }))).toBe('income');
        expect(readerFlaggedType(typed({ type: 'expense', fieldConfidence: { amount: 0.9, type: 0.3 } }))).toBe('expense');
      });

      it('reads an answered flag by the type the reader filed, not the one the row now shows', () => {
        expect(readerFlaggedType(typed({ type: 'income', typeFlaggedAs: 'expense' }))).toBe('expense');
        expect(readerFlaggedType(typed({ type: 'expense', typeFlaggedAs: 'income', fieldConfidence: { amount: 0.4 } })))
          .toBe('income');
      });

      it('reads no flag on an ungraded type or one graded at the bar', () => {
        expect(readerFlaggedType(typed())).toBeUndefined();
        expect(readerFlaggedType(typed({ fieldConfidence: { amount: 0.4, date: 0.3 } }))).toBeUndefined();
        expect(readerFlaggedType(typed({ type: 'income', fieldConfidence: { type: VERIFY_FIELD_THRESHOLD } })))
          .toBeUndefined();
        expect(readerFlaggedType(typed({ fieldConfidence: { type: 0.95 } }))).toBeUndefined();
      });
    });

    describe('answerTypeFlag', () => {
      it('drops the type grade and keeps the type the reader flagged', () => {
        expect(answerTypeFlag(typed({ type: 'expense', fieldConfidence: { amount: 0.4, date: 0.9, type: 0.5 } })))
          .toEqual({ fieldConfidence: { amount: 0.4, date: 0.9 }, typeFlaggedAs: 'expense' });
        expect(answerTypeFlag(typed({ type: 'income', fieldConfidence: { type: 0.5 } })))
          .withContext('nothing left is the ungraded shape, not an empty grade')
          .toEqual({ fieldConfidence: undefined, typeFlaggedAs: 'income' });
      });

      it('keeps the first verdict through a second flip', () => {
        expect(answerTypeFlag(typed({ type: 'income', typeFlaggedAs: 'expense', fieldConfidence: { amount: 0.4 } })))
          .toEqual({ fieldConfidence: { amount: 0.4 }, typeFlaggedAs: 'expense' });
      });

      it('marks nothing on a row whose type nobody flagged', () => {
        expect(answerTypeFlag(typed({ fieldConfidence: { amount: 0.4 } })))
          .withContext('ungraded type')
          .toEqual({ fieldConfidence: { amount: 0.4 }, typeFlaggedAs: undefined });
        expect(answerTypeFlag(typed({ fieldConfidence: { type: VERIFY_FIELD_THRESHOLD } })))
          .withContext('graded at the bar')
          .toEqual({ fieldConfidence: undefined, typeFlaggedAs: undefined });
        expect(answerTypeFlag(typed()))
          .withContext('no grade at all')
          .toEqual({ fieldConfidence: undefined, typeFlaggedAs: undefined });
      });
    });

    describe('countTypeAnswers', () => {
      it('counts the flagged rows and those standing on the other side', () => {
        const rows = [
          typed({ type: 'income', fieldConfidence: { type: 0.5 } }),
          typed({ type: 'income', typeFlaggedAs: 'expense' }),
          typed({ type: 'expense', typeFlaggedAs: 'expense' }),
          typed(),
          typed({ type: 'income', fieldConfidence: { amount: 0.4, type: VERIFY_FIELD_THRESHOLD } }),
        ];

        expect(countTypeAnswers(rows)).toEqual({ typesFlagged: 3, typesFlipped: 1 });
      });
    });
  });

  describe('needsDateAnswer', () => {
    const now = new Date(2026, 5, 15, 12, 30);
    const yesterday = new Date(2026, 5, 14, 9, 0);

    const row = (overrides: Partial<CategorizedImportTransaction> = {}): CategorizedImportTransaction => ({
      id: 'r1',
      description: 'Coffee',
      amount: 5,
      currency: 'USD',
      date: new Date(2026, 5, 15, 9, 0),
      type: 'expense',
      suggestedCategoryId: 'food',
      categoryConfidence: 0.8,
      isDuplicate: false,
      selected: true,
      ...overrides,
    });

    it('never asks about a row outside the attention set, whatever its date', () => {
      expect(needsDateAnswer(row({ dateAssumed: true }), false, now)).toBeFalse();
      expect(needsDateAnswer(row({ date: yesterday }), false, now)).toBeFalse();
    });

    it('does not ask about a row the reviewer left out', () => {
      expect(needsDateAnswer(row({ selected: false, dateAssumed: true }), true, now)).toBeFalse();
      expect(needsDateAnswer(row({ selected: false, date: yesterday }), true, now)).toBeFalse();
    });

    it('does not ask again once the row was answered', () => {
      expect(needsDateAnswer(row({ dateReviewed: true, dateAssumed: true }), true, now)).toBeFalse();
      expect(needsDateAnswer(row({ dateReviewed: true, date: yesterday }), true, now)).toBeFalse();
    });

    it('asks about an assumed date even though it reads as today', () => {
      expect(needsDateAnswer(row({ dateAssumed: true }), true, now)).toBeTrue();
    });

    it('asks about a confidently read date that is not today', () => {
      expect(needsDateAnswer(row({ date: yesterday, fieldConfidence: { date: 0.95 } }), true, now)).toBeTrue();
    });

    it('leaves a confidently read date of today alone', () => {
      expect(needsDateAnswer(row({ fieldConfidence: { date: 0.95 } }), true, now)).toBeFalse();
    });
  });

  describe('blankImportRow', () => {
    const neighbour = (overrides: Partial<CategorizedImportTransaction> = {}): CategorizedImportTransaction => ({
      id: 'r1',
      description: 'Coffee',
      amount: 5,
      currency: 'KRW',
      date: new Date(2026, 5, 14, 9, 0),
      type: 'expense',
      suggestedCategoryId: 'food',
      categoryConfidence: 0.8,
      isDuplicate: false,
      selected: true,
      ...overrides,
    });

    it('takes the date and the currency of the row it follows', () => {
      const previous = neighbour();
      const row = blankImportRow('manual_1', previous, 'USD');

      expect(row.date.getTime()).toBe(previous.date.getTime());
      expect(row.currency).toBe('KRW');
    });

    it('falls back to today and the fallback currency on an empty list', () => {
      const row = blankImportRow('manual_1', undefined, 'JPY');

      expect(datedToday(row.date)).toBeTrue();
      expect(row.currency).toBe('JPY');
    });

    it('carries nothing a reader would have produced', () => {
      const row = blankImportRow('manual_1', neighbour({
        imageMetadata: {
          imageIndex: 0, imageId: 'image_0', confidenceScore: 0.9, receiptId: 1,
        },
        fieldConfidence: { amount: 0.2, date: 0.3 },
        fieldDoubt: { amount: 'itemSum' },
        categorySource: 'memory',
        dateAssumed: true,
        currencyFellBack: true,
        tags: ['coffee'],
        location: { name: 'Myeongdong' },
      }), 'USD');

      expect(row.imageMetadata).toBeUndefined();
      expect(row.fieldConfidence).toBeUndefined();
      expect(row.fieldDoubt).toBeUndefined();
      expect(row.categorySource).toBeUndefined();
      expect(row.dateAssumed).toBeUndefined();
      expect(row.currencyFellBack).toBeUndefined();
      expect(row.tags).toBeUndefined();
      expect(row.location).toBeUndefined();
    });

    it('starts empty, selected, and nobody\'s duplicate', () => {
      const row = blankImportRow('manual_1', undefined, 'USD');

      expect(row.id).toBe('manual_1');
      expect(row.description).toBe('');
      expect(row.amount).toBe(0);
      expect(row.type).toBe('expense');
      expect(row.suggestedCategoryId).toBe('other_expense');
      expect(row.categoryConfidence)
        .withContext('nothing suggested the category, so the card offers it as a guess')
        .toBe(0);
      expect(row.isDuplicate).toBeFalse();
      expect(row.selected).toBeTrue();
    });

    it('keeps its own date object, so an edit to one row cannot move another', () => {
      const previous = neighbour();
      const row = blankImportRow('manual_1', previous, 'USD');

      expect(row.date).not.toBe(previous.date);
    });
  });

  describe('importFailureKey', () => {
    it('maps the amount guard\'s own sentinel to the amount reason', () => {
      expect(importFailureKey({ message: 'INVALID_TRANSACTION_AMOUNT' })).toBe('import.rowFailedAmount');
    });

    it('maps a Firestore permission denial to the connection reason by its code, not its prose', () => {
      expect(importFailureKey({
        code: 'permission-denied',
        message: 'Missing or insufficient permissions.',
      })).toBe('import.rowFailedConnection');
    });

    it('maps the other Firestore codes a dropped connection surfaces as', () => {
      expect(importFailureKey({ code: 'unavailable', message: 'The service is currently unavailable.' }))
        .toBe('import.rowFailedConnection');
      expect(importFailureKey({ code: 'deadline-exceeded', message: 'Deadline exceeded.' }))
        .toBe('import.rowFailedConnection');
      expect(importFailureKey({ code: 'resource-exhausted', message: 'Quota exceeded.' }))
        .toBe('import.rowFailedConnection');
    });

    it('does not fall back to the message ladder once a code is present', () => {
      expect(importFailureKey({ code: 'not-found', message: 'permission-denied unavailable network' }))
        .toBe('import.rowFailedUnknown');
    });

    it('falls back to the message ladder for an error with no code at all', () => {
      expect(importFailureKey({ message: 'network error' })).toBe('import.rowFailedConnection');
      expect(importFailureKey({ message: 'UNAVAILABLE' })).toBe('import.rowFailedConnection');
    });

    it('falls back to unknown for anything neither reading places', () => {
      expect(importFailureKey({ message: 'refused' })).toBe('import.rowFailedUnknown');
      expect(importFailureKey({ message: '' })).toBe('import.rowFailedUnknown');
    });
  });

  describe('importFailureFamily', () => {
    it('reads the amount guard\'s sentinel as amount, whatever code rides with it (pin)', () => {
      expect(importFailureFamily({ message: 'INVALID_TRANSACTION_AMOUNT' })).toBe('amount');
      expect(importFailureFamily({ message: 'INVALID_TRANSACTION_AMOUNT', code: 'unavailable' })).toBe('amount');
    });

    it('reads each connection code as connection, whatever the prose says (pin)', () => {
      for (const code of ['permission-denied', 'unavailable', 'deadline-exceeded', 'resource-exhausted']) {
        expect(importFailureFamily({ code, message: 'refused' })).withContext(code).toBe('connection');
      }
    });

    it('reads any other code as unknown, without consulting the prose (pin)', () => {
      expect(importFailureFamily({ code: 'not-found', message: 'network error' })).toBe('unknown');
    });

    it('reads an empty code as no code, so the prose ladder still places it (pin)', () => {
      expect(importFailureFamily({ code: '', message: 'network error' })).toBe('connection');
    });

    it('places a codeless error by each rung of the prose ladder, in any case (pin)', () => {
      expect(importFailureFamily({ message: 'PERMISSION-DENIED by rules' })).toBe('connection');
      expect(importFailureFamily({ message: 'Service Unavailable' })).toBe('connection');
      expect(importFailureFamily({ message: 'network error' })).toBe('connection');
      expect(importFailureFamily({ message: 'Import failed' })).toBe('unknown');
      expect(importFailureFamily({ message: '' })).toBe('unknown');
    });

    it('reads a message that is not a string as unknown rather than throwing (pin)', () => {
      expect(importFailureFamily({})).toBe('unknown');
      expect(importFailureFamily({ message: 42 })).toBe('unknown');
      expect(importFailureFamily({ message: null })).toBe('unknown');
    });
  });

  describe('wholeImportFailureKey', () => {
    it('says a connection family dropped the connection (pin)', () => {
      expect(wholeImportFailureKey({ code: 'permission-denied', message: 'Missing or insufficient permissions.' }))
        .toBe('import.wholeFailedConnection');
      expect(wholeImportFailureKey({ message: 'network error' })).toBe('import.wholeFailedConnection');
    });

    it('says nothing more than unknown for every other family, amount included (pin)', () => {
      expect(wholeImportFailureKey({ code: 'not-found', message: 'Not found.' })).toBe('import.wholeFailedUnknown');
      expect(wholeImportFailureKey({ message: 'Import failed' })).toBe('import.wholeFailedUnknown');
      expect(wholeImportFailureKey({ message: 'INVALID_TRANSACTION_AMOUNT' })).toBe('import.wholeFailedUnknown');
      expect(wholeImportFailureKey({})).toBe('import.wholeFailedUnknown');
    });

    it('keys every family, as the row table does (pin)', () => {
      expect(Object.keys(WHOLE_IMPORT_FAILURE_KEYS).sort()).toEqual(Object.keys(ROW_FAILURE_KEYS).sort());
    });
  });

  describe('rowIsUnfilled', () => {
    const row = (overrides: Partial<CategorizedImportTransaction> = {}): CategorizedImportTransaction => ({
      id: 'r1',
      description: 'Coffee',
      amount: 5,
      currency: 'USD',
      date: new Date(2026, 5, 15, 9, 0),
      type: 'expense',
      suggestedCategoryId: 'food',
      categoryConfidence: 0.8,
      isDuplicate: false,
      selected: true,
      ...overrides,
    });

    it('is false for a row that carries both an amount and a description', () => {
      expect(rowIsUnfilled(row())).toBeFalse();
    });

    it('is true while the amount is still nothing', () => {
      expect(rowIsUnfilled(row({ amount: 0 }))).toBeTrue();
    });

    it('is true for any other figure an import could not ship', () => {
      expect(rowIsUnfilled(row({ amount: NaN }))).toBeTrue();
      expect(rowIsUnfilled(row({ amount: -5 }))).toBeTrue();
    });

    it('is true for a description that is blank or only whitespace', () => {
      expect(rowIsUnfilled(row({ description: '' }))).toBeTrue();
      expect(rowIsUnfilled(row({ description: '   ' }))).toBeTrue();
    });

    it('ignores a row the reviewer left out', () => {
      expect(rowIsUnfilled(row({ selected: false, amount: 0, description: '' }))).toBeFalse();
    });
  });

  describe('sumByCurrency', () => {
    const row = (overrides: Partial<CategorizedImportTransaction> = {}): CategorizedImportTransaction => ({
      id: 'r1',
      description: 'Coffee',
      amount: 5,
      currency: 'USD',
      date: new Date(2026, 5, 15, 9, 0),
      type: 'expense',
      suggestedCategoryId: 'food',
      categoryConfidence: 0.8,
      isDuplicate: false,
      selected: true,
      ...overrides,
    });

    it('keeps each currency to itself, in the order the currencies were first seen', () => {
      expect(sumByCurrency([
        row({ id: 'a', currency: 'USD', amount: 4.13 }),
        row({ id: 'b', currency: 'JPY', amount: 179 }),
        row({ id: 'c', currency: 'JPY', amount: 500, type: 'income' }),
        row({ id: 'd', currency: 'USD', amount: 0.4 }),
      ], 'TWD')).toEqual([
        { currency: 'USD', income: 0, expenses: 4.53 },
        { currency: 'JPY', income: 500, expenses: 179 },
      ]);
    });

    it('folds a row whose currency nobody read into the base currency', () => {
      expect(sumByCurrency([row({ currency: '', amount: 12 })], 'TWD'))
        .toEqual([{ currency: 'TWD', income: 0, expenses: 12 }]);
    });

    it('rounds each total to its own currency\'s minor unit', () => {
      expect(sumByCurrency([row({ id: 'a', amount: 0.1 }), row({ id: 'b', amount: 0.2 })], 'USD'))
        .toEqual([{ currency: 'USD', income: 0, expenses: 0.3 }]);
    });

    it('gives nothing at all for an empty batch', () => {
      expect(sumByCurrency([], 'USD')).toEqual([]);
    });
  });

  describe('fieldDoubtSentence', () => {
    it("names the scan for a field the device read, and quotes no percentage", () => {
      expect(fieldDoubtSentence(echoTranslation, 'amount', true, 0.6)).toBe('import.verifyAmountOnDevice');
      expect(fieldDoubtSentence(echoTranslation, 'date', true, 0.3)).toBe('import.verifyDateOnDevice');
    });

    it("quotes a cloud reader's confidence as a whole percentage, where it reported one", () => {
      expect(fieldDoubtSentence(echoTranslation, 'amount', false, 0.655)).toBe('import.verifyAmount:{"percent":66}');
      expect(fieldDoubtSentence(echoTranslation, 'date', false, 0.5)).toBe('import.verifyDate:{"percent":50}');
      expect(fieldDoubtSentence(echoTranslation, 'date', false, 0)).toBe('import.verifyDate:{"percent":0}');
    });

    it('quotes no percentage where none was reported: the doubt reads as the scan\'s', () => {
      expect(fieldDoubtSentence(echoTranslation, 'amount', false, undefined)).toBe('import.verifyAmountOnDevice');
      expect(fieldDoubtSentence(echoTranslation, 'date', false, undefined)).toBe('import.verifyDateOnDevice');
    });

    it('names why the app stamped a review grade on a cloud amount, and never quotes that grade', () => {
      expect(fieldDoubtSentence(echoTranslation, 'amount', false, 0.5, { amount: 'itemSum' }))
        .toBe('import.verifyAmountItemSum');
      expect(fieldDoubtSentence(echoTranslation, 'amount', false, 0.5, { amount: 'totalDisagrees' }))
        .toBe('import.verifyAmountTotalDisagrees');
    });

    it('says a cloud date nothing read is today\'s, and never "0% sure"', () => {
      expect(fieldDoubtSentence(echoTranslation, 'date', false, 0, { date: 'unread' })).toBe('import.verifyDateUnread');
    });

    it('reads each field\'s own doubt, so one field\'s reason never names the other', () => {
      expect(fieldDoubtSentence(echoTranslation, 'date', false, 0.4, { amount: 'itemSum' }))
        .toBe('import.verifyDate:{"percent":40}');
      expect(fieldDoubtSentence(echoTranslation, 'amount', false, 0.4, { date: 'unread' }))
        .toBe('import.verifyAmount:{"percent":40}');
    });

    it('lets the device speak over a cloud reason: its rows carry none, and its sentence stands if one did', () => {
      for (const amount of ['itemSum', 'totalDisagrees'] as const) {
        expect(fieldDoubtSentence(echoTranslation, 'amount', true, 0.5, { amount }))
          .withContext(amount)
          .toBe('import.verifyAmountOnDevice');
      }
    });

    const DEVICE_REASONS = [
      ['tender', 'import.verifyAmountTender'],
      ['aside', 'import.verifyAmountAside'],
      ['count', 'import.verifyAmountCount'],
      ['discount', 'import.verifyAmountDiscount'],
      ['unmarked', 'import.verifyAmountUnmarked'],
    ] as const;

    for (const [amount, key] of DEVICE_REASONS) {
      it(`says why the device's parser doubted the amount before its general sentence: ${amount}`, () => {
        expect(fieldDoubtSentence(echoTranslation, 'amount', true, 0.6, { amount })).toBe(key);
        expect(fieldDoubtSentence(echoTranslation, 'date', true, 0.3, { amount }))
          .withContext('the amount\'s reason never names the date')
          .toBe('import.verifyDateOnDevice');
      });
    }

    for (const locale of ['en', 'ja', 'tc'] as const) {
      it(`gives each of the parser's reasons a ${locale} sentence of its own, apart from the general one`, () => {
        const t = catalogTranslator(locale, { strict: true });
        const sentences = [
          ...DEVICE_REASONS.map(([amount]) => fieldDoubtSentence(t, 'amount', true, 0.6, { amount })),
          fieldDoubtSentence(t, 'amount', true, 0.6),
        ];
        expect(new Set(sentences).size).toBe(6);
        for (const sentence of sentences) {
          expect(sentence).not.toMatch(/[0-9０-９%％]/);
        }
      });
    }

    it('says in tc, with no translated passive, what a larger figure was read as', () => {
      const t = catalogTranslator('tc', { strict: true });
      expect(fieldDoubtSentence(t, 'amount', true, 0.6, { amount: 'tender' }))
        .toBe('請再確認此金額，有一個較大的金額讀成了付出的現金，而非總額');
      expect(fieldDoubtSentence(t, 'amount', true, 0.6, { amount: 'count' }))
        .toBe('請再確認此金額，有一個較大的整數讀成了數量或編號，而非總額');
    });

    for (const [locale, sentence] of [
      ['en', 'Double-check this amount — the scan could not tell whether the figure before a discount or the one after it is the total'],
      ['ja', 'この金額を確認してください。スキャンでは、割引前と割引後のどちらの金額が合計か確定できませんでした'],
      ['tc', '請再確認此金額，掃描無法確定折扣前還是折扣後的金額才是總額'],
    ] as const) {
      it(`names no larger figure over a discount in ${locale}, since the parser may have kept the larger one`, () => {
        expect(fieldDoubtSentence(catalogTranslator(locale, { strict: true }), 'amount', true, 0.6, { amount: 'discount' }))
          .toBe(sentence);
      });
    }

    for (const locale of ['en', 'ja', 'tc'] as const) {
      it(`quotes no figure in the ${locale} sentences for a grade the app stamped`, () => {
        const t = catalogTranslator(locale, { strict: true });
        const sentences = [
          fieldDoubtSentence(t, 'amount', false, 0.5, { amount: 'itemSum' }),
          fieldDoubtSentence(t, 'amount', false, 0.5, { amount: 'totalDisagrees' }),
          fieldDoubtSentence(t, 'date', false, 0, { date: 'unread' }),
        ];
        for (const sentence of sentences) {
          expect(sentence).not.toMatch(/[0-9０-９%％]/);
          expect(sentence).not.toContain('{{');
        }
        expect(new Set(sentences).size).withContext('three reasons, three sentences').toBe(3);
      });
    }
  });

  describe('sentenceLead', () => {
    const REOPEN = 'common.reopenApp';
    const LEADS = ['transactions.loadMoreError', 'household.unavailable', 'household.membershipsUnavailable'];

    for (const locale of ['en', 'ja', 'tc'] as const) {
      const t = catalogTranslator(locale, { strict: true });

      for (const lead of LEADS) {
        it(`is the first sentence as joinSentences leaves it, so that the second read after it is the joined pair: ${lead}, ${locale}`, () => {
          expect(sentenceLead(t, t(lead), t(REOPEN)) + t(REOPEN)).toBe(joinSentences(t, t(lead), t(REOPEN)));
        });
      }
    }

    it('gives a sentence with no stop of its own the catalog\'s, and the space after it', () => {
      const en = catalogTranslator('en');
      expect(sentenceLead(en, "Couldn't load transactions", 'Close the app and open it again.')).toBe("Couldn't load transactions. ");
    });

    it('gives a ja sentence its 。 and no space', () => {
      const ja = catalogTranslator('ja');
      expect(sentenceLead(ja, '取引を読み込めませんでした', 'アプリを閉じて、もう一度開いてください。')).toBe('取引を読み込めませんでした。');
    });

    it('adds no second stop to a sentence that ends with one', () => {
      const en = catalogTranslator('en');
      expect(sentenceLead(en, "Your household couldn't be loaded.", 'Close the app and open it again.'))
        .toBe("Your household couldn't be loaded. ");
    });

    it('is the sentence as it stands when nothing follows it, and nothing when there is no sentence', () => {
      const en = catalogTranslator('en');
      expect(sentenceLead(en, "Couldn't load transactions", '')).toBe("Couldn't load transactions");
      expect(sentenceLead(en, '', 'Close the app and open it again.')).toBe('');
    });
  });

  describe('joinSentences', () => {
    const en = catalogTranslator('en');
    const ja = catalogTranslator('ja');

    it('drops the leading sentence\'s own stop before adding one', () => {
      expect(joinSentences(en, 'This receipt is dated another day.', 'Change date'))
        .toBe('This receipt is dated another day. Change date');
    });

    it('joins a ja lead ending in 。 with 。 alone', () => {
      expect(joinSentences(ja, '別の日を選んでください。', '日付を変更'))
        .toBe('別の日を選んでください。日付を変更');
    });

    it('joins en with a stop and a space', () => {
      expect(joinSentences(en, 'Pick another day.', 'Change date')).toBe('Pick another day. Change date');
    });

    it('takes trailing whitespace with the stop', () => {
      expect(joinSentences(en, 'Read off the receipt . ', 'Use KRW')).toBe('Read off the receipt. Use KRW');
    });

    it('adds a stop to a sentence that carries none', () => {
      expect(joinSentences(en, 'import.currencyFellBack', 'import.setCurrency'))
        .toBe('import.currencyFellBack. import.setCurrency');
    });

    it('an empty half adds nothing', () => {
      expect(joinSentences(ja, '', '日付を変更')).toBe('日付を変更');
      expect(joinSentences(ja, '日付を変更', '')).toBe('日付を変更');
    });

    it('is the trailing half alone when there is no reason to lead with', () => {
      expect(joinSentences(en, '', 'Change date')).toBe('Change date');
    });

    it('leaves a lone leading sentence exactly as it is', () => {
      expect(joinSentences(en, 'Dated another day.', '')).toBe('Dated another day.');
    });

    it('keeps a question\'s own mark, and adds only the space the reader\'s stop leaves', () => {
      expect(joinSentences(en, 'Dated Jan 15, 2026 — keep it?', 'This receipt is dated Jan 15, 2026, not today.'))
        .toBe('Dated Jan 15, 2026 — keep it? This receipt is dated Jan 15, 2026, not today.');
    });

    it('joins a ja or tc question ending in ？ with nothing after its mark', () => {
      expect(joinSentences(ja, '日付は 2026年1月15日 です — このままにしますか？', 'このレシートの日付は今日ではありません。'))
        .toBe('日付は 2026年1月15日 です — このままにしますか？このレシートの日付は今日ではありません。');
      expect(joinSentences(catalogTranslator('tc'), '要改用 KRW 嗎？ ', '從收據上讀到的'))
        .toBe('要改用 KRW 嗎？從收據上讀到的');
    });
  });

  describe('closeSentence', () => {
    for (const [locale, closed] of [['en', 'Saved.'], ['ja', 'Saved。'], ['tc', 'Saved。']] as const) {
      it(`ends a text that carries no stop with the ${locale} one, no space after it, and counts the same sentences`, () => {
        const t = catalogTranslator(locale, { strict: true });

        expect(closeSentence(t, 'Saved')).toBe(closed);
        expect(closeSentence(t, 'Saved ')).toBe(closed);
        expect(countSentences(closeSentence(t, 'Saved'))).toBe(countSentences('Saved'));
      });
    }

    it('adds no second stop to a text that ends in one, asks or exclaims, and none to one that holds no words', () => {
      const t = catalogTranslator('en', { strict: true });

      for (const text of ['Saved.', '保存しました。', 'Keep it?', '要改用嗎？', 'Saved!', '已儲存！', '']) {
        expect(closeSentence(t, text)).withContext(text).toBe(text);
      }
    });
  });

  describe('countSentences', () => {
    it('ends a sentence at an ASCII stop only before white space or the end of the text', () => {
      expect(countSentences('1 transaction imported. Double-check income or expense.')).toBe(2);
      expect(countSentences('Saved!\nAttach it later? Yes')).toBe(3);
      expect(countSentences('Paid 12.50 at shop.example on v1.2')).toBe(1);
    });

    it('ends a sentence at a full-width stop wherever it stands, with no space after it', () => {
      expect(countSentences('インポートしました。確認してください。確定できませんでした')).toBe(3);
      expect(countSentences('要改用 KRW 嗎？從收據上讀到的！已儲存')).toBe(3);
    });

    it('counts a last sentence that carries no stop, and nothing for an empty tail', () => {
      expect(countSentences('Imported')).toBe(1);
      expect(countSentences('Imported.')).toBe(1);
      expect(countSentences('Imported. \n ')).toBe(1);
      expect(countSentences('インポートしました。')).toBe(1);
      expect(countSentences('インポートしました。。 ')).toBe(1);
    });

    it('counts nothing in a text that holds no words', () => {
      expect(countSentences('')).toBe(0);
      expect(countSentences('  \n ')).toBe(0);
      expect(countSentences('。. ')).toBe(0);
    });

    for (const [locale, sentences] of [['en', 2], ['ja', 3], ['tc', 2]] as const) {
      it(`counts ${sentences} in the imported line joined to the type question as the ${locale} catalog writes them`, () => {
        const t = catalogTranslator(locale, { strict: true });

        expect(countSentences(joinSentences(t, t('settings.transactionsImported', { count: 1 }), t('import.verifyType'))))
          .toBe(sentences);
      });
    }
  });

  describe('queuedReceiptLine', () => {
    it('leaves the line as it is while Auto-sync is on', () => {
      const line = '2 images queued for processing when online';
      expect(queuedReceiptLine(catalogTranslator('en'), line, true)).toBe(line);
    });

    it("follows the line with the wait for Sync Now while Auto-sync is off, in each language's own stop", () => {
      const lines = {
        en: '2 images queued for processing when online. Auto-sync is off: press Sync Now in Settings → AI Processing to process what is queued.',
        ja: '2枚の画像がオンライン時の処理待ちです。自動同期がオフのため、設定 → AI処理 の「今すぐ同期」を押すまで処理されません。',
        tc: '已將2張圖片加入佇列，待上線後處理。自動同步已關閉，需在「設定 → AI 處理」按「立即同步」才會處理。',
      } as const;
      for (const locale of ['en', 'ja', 'tc'] as const) {
        const t = catalogTranslator(locale, { strict: true });
        expect(queuedReceiptLine(t, t('import.queuedForLater', { count: 2 }), false)).withContext(locale).toBe(lines[locale]);
      }
    });

    it('quotes the button and names the page it stands on by the words the catalogs show there', () => {
      for (const locale of ['en', 'ja', 'tc'] as const) {
        const t = catalogTranslator(locale, { strict: true });
        const sentence = t('import.waitsForSyncNow');
        expect(sentence).withContext(`${locale}: the button`).toContain(t('aiPage.syncNow'));
        expect(sentence).withContext(`${locale}: the page`).toContain(`${t('settings.title')} → ${t('aiPage.title')}`);
      }
    });
  });

  describe('aiFailureLine', () => {
    it('follows only a failure that left photos in the queue, and only while Auto-sync is off', () => {
      for (const key of ['import.errorQueuedOffline', 'import.errorQueueWritePartial']) {
        expect(aiFailureLine(echoTranslation, key, true)).withContext(`${key}, on`).toBe(key);
        expect(aiFailureLine(echoTranslation, key, false)).withContext(`${key}, off`).toBe(`${key}. import.waitsForSyncNow`);
      }
      expect(aiFailureLine(echoTranslation, 'import.errorQueueWrite', false)).toBe('import.errorQueueWrite');
    });
  });

  describe('parseAmountInput', () => {
    it('reads an English-grouped amount', () => {
      expect(parseAmountInput('1,234.50')).toBe(1234.5);
    });

    it('ignores a currency symbol the reviewer left in place', () => {
      expect(parseAmountInput('¥538')).toBe(538);
    });

    it('reads a lone comma as the decimal mark', () => {
      expect(parseAmountInput('12,5')).toBe(12.5);
    });

    it('reads a European-grouped amount', () => {
      expect(parseAmountInput('1.234,50')).toBe(1234.5);
    });

    it('never takes a sign from the text — type owns it', () => {
      expect(parseAmountInput('-42')).toBe(42);
    });

    it('reads the full-width digits an IME leaves in the field', () => {
      expect(parseAmountInput('１２３')).toBe(123);
      expect(parseAmountInput('１，２３４．５０')).toBe(1234.5);
    });

    it('reads a figure the reviewer paused on at the decimal mark', () => {
      expect(parseAmountInput('12.')).toBe(12);
      expect(parseAmountInput('12,')).toBe(12);
    });

    it('refuses anything that is not a positive number', () => {
      expect(parseAmountInput('')).toBeNull();
      expect(parseAmountInput('abc')).toBeNull();
      expect(parseAmountInput('0')).toBeNull();
      expect(parseAmountInput('0.00')).toBeNull();
    });

    it('cancels rather than reading a prefix off grouping it cannot place', () => {
      expect(parseAmountInput('1.234.567')).toBeNull();
      expect(parseAmountInput('1,23,456')).toBeNull();
      expect(parseAmountInput('1,2,3')).toBeNull();
    });
  });

  describe('imageSources', () => {
    const meta = (overrides: Partial<ImagePositionMetadata> = {}): ImagePositionMetadata => ({
      imageIndex: 0,
      imageId: 'image_0',
      confidenceScore: 0.9,
      ...overrides,
    });

    it('reads mergedFromImages when consolidation left something in it', () => {
      expect(imageSources(meta({ imageIndex: 0, mergedFromImages: [2, 0, 1] }))).toEqual([2, 0, 1]);
    });

    it('falls back to imageIndex when mergedFromImages is empty or absent', () => {
      expect(imageSources(meta({ imageIndex: 3, mergedFromImages: [] }))).toEqual([3]);
      expect(imageSources(meta({ imageIndex: 3 }))).toEqual([3]);
    });
  });

  describe('sameSplit', () => {
    const row = (overrides: Partial<CategorizedImportTransaction> = {}): CategorizedImportTransaction => ({
      id: 'r1',
      description: 'Coffee',
      amount: 5,
      currency: 'USD',
      date: new Date(2026, 5, 15),
      type: 'expense',
      suggestedCategoryId: 'food',
      categoryConfidence: 0.8,
      isDuplicate: false,
      selected: true,
      ...overrides,
    });

    it('is true from a part to its original', () => {
      expect(sameSplit(row({ id: 'b', splitFrom: 'a' }), row({ id: 'a' }))).toBeTrue();
    });

    it('is true from an original to its part', () => {
      expect(sameSplit(row({ id: 'a' }), row({ id: 'b', splitFrom: 'a' }))).toBeTrue();
    });

    it('is true for two parts split from the same original', () => {
      expect(sameSplit(row({ id: 'b', splitFrom: 'a' }), row({ id: 'c', splitFrom: 'a' }))).toBeTrue();
    });

    it('is false for two rows that share no split', () => {
      expect(sameSplit(row({ id: 'a' }), row({ id: 'b' }))).toBeFalse();
    });
  });

  describe('splitImportRow', () => {
    const row = (overrides: Partial<CategorizedImportTransaction> = {}): CategorizedImportTransaction => ({
      id: 'r1',
      description: 'Groceries',
      amount: 5.4,
      currency: 'USD',
      date: new Date(2026, 5, 15, 9, 0),
      type: 'expense',
      suggestedCategoryId: 'food',
      categoryConfidence: 0.8,
      isDuplicate: false,
      selected: true,
      ...overrides,
    });

    it('carries the source of the category grade, and why a grade is the app\'s, on both halves', () => {
      const [kept, part] = splitImportRow(
        row({ categorySource: 'memory', fieldConfidence: { date: 0 }, fieldDoubt: { date: 'unread' } }), 1.2, 'split_1'
      )!;
      expect([kept.categorySource, part.categorySource]).toEqual(['memory', 'memory']);
      expect([kept.fieldDoubt, part.fieldDoubt]).toEqual([{ date: 'unread' }, { date: 'unread' }]);
    });

    it('carries a place the reviewer added, and its mark, on both halves', () => {
      const [kept, part] = splitImportRow(
        row({ location: { name: 'Market hall' }, placeAddedOnCard: true }), 1.2, 'split_1'
      )!;
      expect([kept.location, part.location]).toEqual([{ name: 'Market hall' }, { name: 'Market hall' }]);
      expect([kept.placeAddedOnCard, part.placeAddedOnCard]).toEqual([true, true]);
    });

    it('splits the amount so the two halves sum to the original, rounded to cents', () => {
      const [kept, part] = splitImportRow(row(), 1.2, 'split_1')!;
      expect(kept.amount).toBe(4.2);
      expect(part.amount).toBe(1.2);
    });

    it('rounds a figure with more than two decimals before splitting, so the two halves still sum to the original', () => {
      const [kept, part] = splitImportRow(row({ amount: 20 }), 10.005, 'split_1')!;
      expect(part.amount).toBe(10.01);
      expect(kept.amount).toBe(9.99);
      expect(kept.amount + part.amount).toBe(20);
    });

    it('rounds a row amount with more than two decimals before splitting, so the two halves still sum to the cent', () => {
      const [kept, part] = splitImportRow(row({ amount: 45.675 }), 20, 'split_1')!;
      expect(part.amount).toBe(20);
      expect(kept.amount).toBe(25.67);
      expect(kept.amount + part.amount).toBe(45.67);
    });

    it('rounds by the row\'s own currency rather than the cent, so a JPY split lands on whole yen', () => {
      const [kept, part] = splitImportRow(row({ amount: 538, currency: 'JPY' }), 179.4, 'split_1')!;
      expect(part.amount).toBe(179);
      expect(kept.amount).toBe(359);
    });

    it('refuses a figure that rounds to nothing in a currency coarser than the cent', () => {
      expect(splitImportRow(row({ amount: 538, currency: 'JPY' }), 0.4, 'split_1')).toBeNull();
    });

    it('refuses a JPY amount that rounds up to the whole row', () => {
      expect(splitImportRow(row({ amount: 1, currency: 'JPY' }), 0.5, 'split_1'))
        .withContext('0.5 rounds up to the whole yen, leaving nothing behind')
        .toBeNull();
    });

    it('rounds to three places for a currency whose minor unit is thousandths, so a KWD split keeps its own precision', () => {
      const [kept, part] = splitImportRow(row({ amount: 1.5, currency: 'KWD' }), 0.2345, 'split_1')!;
      expect(part.amount).toBe(0.235);
      expect(kept.amount).toBe(1.265);
    });

    it('gives the part the id it was handed and marks it split from the original, which carries no mark itself', () => {
      const [kept, part] = splitImportRow(row({ id: 'r1' }), 1.2, 'split_1')!;
      expect(part.id).toBe('split_1');
      expect(part.splitFrom).toBe('r1');
      expect(kept.splitFrom).toBeUndefined();
    });

    it('a split part does not inherit the merged mark', () => {
      const meta: ImagePositionMetadata = {
        imageIndex: 0, imageId: 'image_0', confidenceScore: 0.9, receiptId: 1,
        wasMerged: true, mergedFromImages: [0, 1],
      };
      const [kept, part] = splitImportRow(row({ imageMetadata: meta }), 1.2, 'split_1')!;

      expect(part.imageMetadata).not.toBe(meta);
      expect(part.imageMetadata?.wasMerged).toBeFalse();
      expect(kept.imageMetadata?.wasMerged).toBeTrue();
      expect(imageSources(part.imageMetadata!)).toEqual([0, 1]);
    });

    it('drops notes, duplicateOf, recurringId, isRecurring and recurringMatch from the part entirely', () => {
      const [, part] = splitImportRow(row({
        notes: 'lunch',
        duplicateOf: 'txn-9',
        recurringId: 'rule-1',
        isRecurring: true,
        recurringMatch: { id: 'rule-1', name: 'Coffee' },
      }), 1.2, 'split_1')!;

      expect('notes' in part).toBeFalse();
      expect('duplicateOf' in part).toBeFalse();
      expect('recurringId' in part).toBeFalse();
      expect('isRecurring' in part).toBeFalse();
      expect('recurringMatch' in part).toBeFalse();
    });

    it('starts the part unchecked and selected, whatever the original carried', () => {
      const [, part] = splitImportRow(row({ isDuplicate: true, selected: false }), 1.2, 'split_1')!;
      expect(part.isDuplicate).toBeFalse();
      expect(part.selected).toBeTrue();
    });

    it('drops the amount grade from both halves and keeps the date grade on both', () => {
      const [kept, part] = splitImportRow(
        row({ fieldConfidence: { amount: 0.3, date: 0.5 } }), 1.2, 'split_1'
      )!;
      expect(kept.fieldConfidence).toEqual({ date: 0.5 });
      expect(part.fieldConfidence).toEqual({ date: 0.5 });
    });

    it('drops the amount\'s reason on both halves, keeps the date\'s, and leaves no key once none is left', () => {
      const [kept, part] = splitImportRow(
        row({ fieldConfidence: { amount: 0.5, date: 0 }, fieldDoubt: { amount: 'itemSum', date: 'unread' } }), 1.2, 'split_1'
      )!;
      expect([kept.fieldDoubt, part.fieldDoubt]).toEqual([{ date: 'unread' }, { date: 'unread' }]);
      expect(kept.fieldDoubt).withContext('each half its own object, as its grade is').not.toBe(part.fieldDoubt);

      const [keptAlone, partAlone] = splitImportRow(
        row({ fieldConfidence: { amount: 0.5 }, fieldDoubt: { amount: 'totalDisagrees' } }), 1.2, 'split_1'
      )!;
      expect(['fieldDoubt' in keptAlone, 'fieldDoubt' in partAlone])
        .withContext('absent, not undefined, the way the part\'s notes leave')
        .toEqual([false, false]);
    });

    it('keeps the type grade on both halves, since a split does not touch the type', () => {
      const [kept, part] = splitImportRow(
        row({ type: 'income', fieldConfidence: { amount: 0.8, date: 0.9, type: 0.5 } }), 1.2, 'split_1'
      )!;
      expect(kept.fieldConfidence).toEqual({ date: 0.9, type: 0.5 });
      expect(part.fieldConfidence).toEqual({ date: 0.9, type: 0.5 });
    });

    it('carries the category a flip moved onto both halves', () => {
      const remembered = { suggestedCategoryId: 'food', categoryConfidence: 0.9 };
      const [kept, part] = splitImportRow(
        row({ type: 'income', suggestedCategoryId: 'other_income', categoryConfidence: 0.3, movedCategory: remembered }),
        1.2, 'split_1'
      )!;

      expect(kept.movedCategory).toEqual(remembered);
      expect(part.movedCategory).toEqual(remembered);
    });

    it('carries the type a reader flagged onto both halves', () => {
      const [kept, part] = splitImportRow(
        row({ type: 'income', suggestedCategoryId: 'other_income', typeFlaggedAs: 'expense' }),
        1.2, 'split_1'
      )!;

      expect(kept.typeFlaggedAs).toBe('expense');
      expect(part.typeFlaggedAs).toBe('expense');
    });

    it('gives the part its own date object, equal to the original\'s but not shared', () => {
      const original = row();
      const [, part] = splitImportRow(original, 1.2, 'split_1')!;
      expect(part.date.getTime()).toBe(original.date.getTime());
      expect(part.date).not.toBe(original.date);
    });

    it('carries tags and location to the part', () => {
      const [, part] = splitImportRow(
        row({ tags: ['coffee'], location: { name: 'Myeongdong' } }), 1.2, 'split_1'
      )!;
      expect(part.tags).toEqual(['coffee']);
      expect(part.location).toEqual({ name: 'Myeongdong' });
    });

    it('refuses an amount that is not a positive figure smaller than the row', () => {
      expect(splitImportRow(row({ amount: 5.4 }), 0, 'split_1')).toBeNull();
      expect(splitImportRow(row({ amount: 5.4 }), -1, 'split_1')).toBeNull();
      expect(splitImportRow(row({ amount: 5.4 }), NaN, 'split_1')).toBeNull();
      expect(splitImportRow(row({ amount: 5.4 }), 5.4, 'split_1')).withContext('the whole amount leaves nothing behind').toBeNull();
      expect(splitImportRow(row({ amount: 5.4 }), 6, 'split_1')).toBeNull();
      expect(splitImportRow(row({ amount: 5.4 }), 5.399, 'split_1'))
        .withContext('rounds up to the whole amount, leaving a sub-cent remainder behind')
        .toBeNull();
      expect(splitImportRow(row({ amount: 45.675 }), 45.67, 'split_1'))
        .withContext('the row amount itself rounds up to 45.68, but taken leaves only a sub-cent remainder behind')
        .toBeNull();
      expect(splitImportRow(row({ amount: NaN }), 5, 'split_1'))
        .withContext('a row amount that was never a usable figure')
        .toBeNull();
    });

    it('never mutates the row it was given', () => {
      const original = row();
      const snapshot = { ...original };
      splitImportRow(original, 1.2, 'split_1');
      expect(original).toEqual(snapshot);
    });
  });

  describe('mergeableRow', () => {
    const row = (overrides: Partial<CategorizedImportTransaction> = {}): CategorizedImportTransaction => ({
      id: 'r1',
      description: 'Coffee',
      amount: 5,
      currency: 'USD',
      date: new Date(2026, 5, 15, 9, 0),
      type: 'expense',
      suggestedCategoryId: 'food',
      categoryConfidence: 0.8,
      isDuplicate: false,
      selected: true,
      ...overrides,
    });

    it('is true for a row with an amount, a description and no standing verdict', () => {
      expect(mergeableRow(row())).toBeTrue();
    });

    it('is false while the amount or the description is still nothing', () => {
      expect(mergeableRow(row({ amount: 0 }))).toBeFalse();
      expect(mergeableRow(row({ amount: NaN }))).toBeFalse();
      expect(mergeableRow(row({ description: '' }))).toBeFalse();
      expect(mergeableRow(row({ description: '   ' }))).toBeFalse();
    });

    it('is false for a row under a duplicate verdict, whatever the reviewer selected', () => {
      expect(mergeableRow(row({ isDuplicate: true, duplicateOf: 'stored-1', selected: false }))).toBeFalse();
      expect(mergeableRow(row({ isDuplicate: true, selected: true }))).toBeFalse();
    });

    it('does not read selection: a row the reviewer left out can still merge', () => {
      expect(mergeableRow(row({ selected: false }))).toBeTrue();
    });
  });

  describe('mergeImportRows', () => {
    const target = (overrides: Partial<CategorizedImportTransaction> = {}): CategorizedImportTransaction => ({
      id: 'target',
      description: 'Groceries',
      amount: 40,
      currency: 'USD',
      date: new Date(2026, 5, 15, 9, 0),
      type: 'expense',
      suggestedCategoryId: 'food',
      categoryConfidence: 0.8,
      isDuplicate: false,
      selected: true,
      ...overrides,
    });

    const source = (overrides: Partial<CategorizedImportTransaction> = {}): CategorizedImportTransaction => ({
      id: 'source',
      description: 'Snacks',
      amount: 10,
      currency: 'USD',
      date: new Date(2026, 5, 16, 9, 0),
      type: 'expense',
      suggestedCategoryId: 'other_expense',
      categoryConfidence: 0.5,
      isDuplicate: false,
      selected: true,
      ...overrides,
    });

    it('keeps the target\'s source for the category it keeps, never the source row\'s', () => {
      const merged = mergeImportRows(
        target({ categorySource: 'reader' }),
        source({ categorySource: 'memory', fieldDoubt: { amount: 'itemSum' } })
      )!;
      expect(merged.suggestedCategoryId).toBe('food');
      expect(merged.categorySource).toBe('reader');
      expect('fieldDoubt' in merged).toBeFalse();
    });

    it('sums two expenses', () => {
      const merged = mergeImportRows(target({ amount: 40 }), source({ amount: 10 }))!;
      expect(merged.amount).toBe(50);
      expect(merged.type).toBe('expense');
    });

    it('rounds the net by the target\'s currency rather than the cent, so two JPY rows land on whole yen', () => {
      const merged = mergeImportRows(
        target({ amount: 100.4, currency: 'JPY' }),
        source({ amount: 200.4, currency: 'JPY' })
      )!;
      expect(merged.amount).toBe(301);
    });

    it('keeps three places for a currency whose minor unit is thousandths', () => {
      const merged = mergeImportRows(
        target({ amount: 1.234, currency: 'KWD' }),
        source({ amount: 2.111, currency: 'KWD' })
      )!;
      expect(merged.amount).toBe(3.345);
    });

    it('nets an income source off an expense target, and the type follows the sign', () => {
      const expenseWins = mergeImportRows(target({ type: 'expense', amount: 100 }), source({ type: 'income', amount: 30 }))!;
      expect(expenseWins.amount).toBe(70);
      expect(expenseWins.type).toBe('expense');

      const incomeWins = mergeImportRows(target({ type: 'expense', amount: 30 }), source({ type: 'income', amount: 100 }))!;
      expect(incomeWins.amount).toBe(70);
      expect(incomeWins.type).toBe('income');
    });

    it('reads a net of zero as 0 expense', () => {
      const merged = mergeImportRows(target({ type: 'expense', amount: 50 }), source({ type: 'income', amount: 50 }))!;
      expect(merged.amount).toBe(0);
      expect(merged.type).toBe('expense');
    });

    it('keeps the target\'s id, description, date, marks, category, currency, location and recurring link, and drops the source\'s', () => {
      const t = target({
        id: 'keep-me',
        description: 'Target desc',
        date: new Date(2026, 5, 15, 9, 0),
        dateAssumed: true,
        suggestedCategoryId: 'food',
        categoryConfidence: 0.9,
        currency: 'USD',
        location: { name: 'Target Place' },
        recurringId: 'rule-1',
        isRecurring: true,
        recurringMatch: { id: 'rule-1', name: 'Coffee' },
      });
      const s = source({
        id: 'drop-me',
        description: 'Source desc',
        date: new Date(2026, 5, 20, 9, 0),
        dateAssumed: false,
        suggestedCategoryId: 'other_expense',
        categoryConfidence: 0.1,
        currency: 'USD',
        location: { name: 'Source Place' },
        recurringId: 'rule-2',
        isRecurring: true,
        recurringMatch: { id: 'rule-2', name: 'Netflix' },
      });
      const merged = mergeImportRows(t, s)!;

      expect(merged.id).toBe('keep-me');
      expect(merged.description).toBe('Target desc');
      expect(merged.date).toBe(t.date);
      expect(merged.dateAssumed).toBeTrue();
      expect(merged.suggestedCategoryId).toBe('food');
      expect(merged.categoryConfidence).toBe(0.9);
      expect(merged.currency).toBe('USD');
      expect(merged.location).toEqual({ name: 'Target Place' });
      expect(merged.recurringId).toBe('rule-1');
      expect(merged.recurringMatch).toEqual({ id: 'rule-1', name: 'Coffee' });
    });

    it('takes the source\'s location when the target has none', () => {
      const merged = mergeImportRows(
        target({ location: undefined }),
        source({ location: { name: 'Source Place' } })
      )!;
      expect(merged.location).toEqual({ name: 'Source Place' });
    });

    it('unions and normalizes tags and suggestedTags, absent when both are absent', () => {
      const merged = mergeImportRows(
        target({ tags: ['Coffee'], suggestedTags: ['Coffee'] }),
        source({ tags: ['coffee', 'lunch'], suggestedTags: ['lunch'] })
      )!;
      expect(merged.tags).toEqual(['coffee', 'lunch']);
      expect(merged.suggestedTags).toEqual(['coffee', 'lunch']);

      const neither = mergeImportRows(target({ tags: undefined }), source({ tags: undefined }))!;
      expect('tags' in neither).withContext('absent, not undefined').toBeFalse();
    });

    it('joins notes when both exist, or keeps the one that exists', () => {
      const both = mergeImportRows(target({ notes: 'first' }), source({ notes: 'second' }))!;
      expect(both.notes).toBe('first\nsecond');

      const targetOnly = mergeImportRows(target({ notes: 'first' }), source({ notes: undefined }))!;
      expect(targetOnly.notes).toBe('first');

      const sourceOnly = mergeImportRows(target({ notes: undefined }), source({ notes: 'second' }))!;
      expect(sourceOnly.notes).toBe('second');
    });

    it('reads a blank note as no note on either side, and leaves the key off when both are blank', () => {
      const blankTarget = mergeImportRows(target({ notes: '' }), source({ notes: 'tip included' }))!;
      expect(blankTarget.notes).toBe('tip included');

      const blankSource = mergeImportRows(target({ notes: 'first' }), source({ notes: '   ' }))!;
      expect(blankSource.notes).toBe('first');

      const trailing = mergeImportRows(target({ notes: 'first\n' }), source({ notes: 'second' }))!;
      expect(trailing.notes).withContext('each side trimmed before the join').toBe('first\nsecond');

      const bothBlank = mergeImportRows(target({ notes: '' }), source({ notes: '' }))!;
      expect('notes' in bothBlank).withContext('absent, not an empty string').toBeFalse();

      const neither = mergeImportRows(target({ notes: undefined }), source({ notes: undefined }))!;
      expect('notes' in neither).withContext('absent, not undefined').toBeFalse();
    });

    it('unions photo lineage into the target\'s imageMetadata block when both rows carry one', () => {
      const t = target({
        imageMetadata: { imageIndex: 0, imageId: 'image_0', confidenceScore: 0.9 },
      });
      const s = source({
        imageMetadata: {
          imageIndex: 0, imageId: 'image_1', confidenceScore: 0.8, mergedFromImages: [1],
        },
      });
      const merged = mergeImportRows(t, s)!;
      expect(merged.imageMetadata?.imageId).withContext('the target\'s own block').toBe('image_0');
      expect(merged.imageMetadata?.wasMerged).toBeTrue();
      expect(merged.imageMetadata?.mergedFromImages).toEqual([0, 1]);
    });

    it('records the receipt groups it folded into the target, and only those', () => {
      const meta = (over: Partial<ImagePositionMetadata>): ImagePositionMetadata => ({
        imageIndex: 0, imageId: 'image_0', confidenceScore: 0.9, ...over,
      });

      const across = mergeImportRows(
        target({ imageMetadata: meta({ receiptId: 1 }) }),
        source({ imageMetadata: meta({ imageIndex: 1, receiptId: 2 }) })
      )!;
      expect(across.imageMetadata?.mergedReceiptIds).withContext('across two receipts').toEqual([2]);

      const within = mergeImportRows(
        target({ imageMetadata: meta({ receiptId: 1 }) }),
        source({ imageMetadata: meta({ receiptId: 1 }) })
      )!;
      expect(within.imageMetadata?.mergedReceiptIds).withContext('two rows of one receipt').toBeUndefined();

      const again = mergeImportRows(
        target({ imageMetadata: meta({ receiptId: 1, mergedReceiptIds: [2] }) }),
        source({ imageMetadata: meta({ imageIndex: 2, receiptId: 3 }) })
      )!;
      expect(again.imageMetadata?.mergedReceiptIds).withContext('a row that already absorbed one').toEqual([2, 3]);
    });

    it('copies the source\'s imageMetadata block when the target has none', () => {
      const meta: ImagePositionMetadata = {
        imageIndex: 1, imageId: 'image_1', confidenceScore: 0.8,
      };
      const merged = mergeImportRows(target({ imageMetadata: undefined }), source({ imageMetadata: meta }))!;
      expect(merged.imageMetadata).toEqual(meta);
      expect(merged.imageMetadata).not.toBe(meta);
    });

    it('keeps splitFrom when the target carries it', () => {
      const merged = mergeImportRows(target({ splitFrom: 'original-1' }), source())!;
      expect(merged.splitFrom).toBe('original-1');
    });

    it('refuses a blank row on either side, and takes the same pair once it is filled', () => {
      expect(mergeImportRows(target({ description: '' }), source())).withContext('blank target').toBeNull();
      expect(mergeImportRows(target(), source({ description: '   ' }))).withContext('blank source').toBeNull();
      expect(mergeImportRows(target({ amount: 0 }), source())).withContext('target with no amount').toBeNull();
      expect(mergeImportRows(target(), source({ amount: 0 }))).withContext('source with no amount').toBeNull();
      expect(mergeImportRows(target(), source())).withContext('both filled').not.toBeNull();
    });

    it('refuses a flagged row on either side, and takes the same pair once the flag is overruled', () => {
      expect(mergeImportRows(target({ isDuplicate: true, duplicateOf: 'txn-9', selected: false }), source()))
        .withContext('flagged target')
        .toBeNull();
      expect(mergeImportRows(target(), source({ isDuplicate: true, selected: false })))
        .withContext('flagged source')
        .toBeNull();
      expect(mergeImportRows(target({ isDuplicate: false, duplicateOf: undefined, selected: true }), source()))
        .withContext('overruled target')
        .not.toBeNull();
    });

    it('leaves the merged row unflagged, without a pointer, whatever an unflagged target still carried', () => {
      const merged = mergeImportRows(target({ isDuplicate: false, duplicateOf: 'txn-9' }), source())!;
      expect(merged.isDuplicate).toBeFalse();
      expect(merged.duplicateOf).toBeUndefined();
    });

    it('selects the merged row even when the target was not selected', () => {
      const merged = mergeImportRows(target({ selected: false }), source())!;
      expect(merged.selected).toBeTrue();
    });

    it('drops the amount grade and keeps the date grade', () => {
      const merged = mergeImportRows(
        target({ fieldConfidence: { amount: 0.3, date: 0.5 } }),
        source()
      )!;
      expect(merged.fieldConfidence).toEqual({ date: 0.5 });
    });

    it('drops the target\'s amount reason, keeps its date\'s, and leaves no key once none is left', () => {
      const merged = mergeImportRows(
        target({ fieldConfidence: { amount: 0.5, date: 0 }, fieldDoubt: { amount: 'itemSum', date: 'unread' } }),
        source()
      )!;
      expect(merged.fieldDoubt).toEqual({ date: 'unread' });

      const alone = mergeImportRows(
        target({ fieldConfidence: { amount: 0.5 }, fieldDoubt: { amount: 'totalDisagrees' } }),
        source({ fieldDoubt: { date: 'unread' } })
      )!;
      expect('fieldDoubt' in alone)
        .withContext('absent, not undefined, and the source\'s reason never rides')
        .toBeFalse();
    });

    it('drops the type grade when the two rows sit on opposite sides, since the net decides the type', () => {
      const purchase = (amount: number) =>
        target({ type: 'expense', amount, fieldConfidence: { amount: 0.8, date: 0.5, type: 0.3 } });
      const refund = (amount: number) =>
        source({ type: 'income', amount, fieldConfidence: { amount: 0.8, date: 0.9, type: 0.5 } });

      const stays = mergeImportRows(purchase(100), refund(30))!;
      expect({ type: stays.type, grade: stays.fieldConfidence })
        .withContext('the net stays on the purchase\'s side')
        .toEqual({ type: 'expense', grade: { date: 0.5 } });

      const turns = mergeImportRows(purchase(30), refund(100))!;
      expect({ type: turns.type, grade: turns.fieldConfidence })
        .withContext('the net turns to the refund\'s side')
        .toEqual({ type: 'income', grade: { date: 0.5 } });

      const intoRefund = mergeImportRows(
        target({ type: 'income', amount: 100, fieldConfidence: { type: 0.5 } }),
        source({ type: 'expense', amount: 30 })
      )!;
      expect(intoRefund.fieldConfidence)
        .withContext('nothing left is the ungraded shape, not an empty grade')
        .toBeUndefined();
    });

    it('keeps the target\'s type grade when both rows sit on one side, since the net decided nothing about the type', () => {
      const merged = mergeImportRows(
        target({ type: 'income', fieldConfidence: { amount: 0.8, date: 0.9, type: 0.5 } }),
        source({ type: 'income', fieldConfidence: { type: 0.6 } })
      )!;
      expect(merged.fieldConfidence).toEqual({ date: 0.9, type: 0.5 });
    });

    it('forgets the target\'s remembered category when the rows sit on opposite sides', () => {
      const remembered = { suggestedCategoryId: 'salary', categoryConfidence: 0.9 };
      const refund = (amount: number) => target({
        type: 'income', amount, suggestedCategoryId: 'other_income', categoryConfidence: 0.3,
        movedCategory: remembered,
      });

      const stays = mergeImportRows(refund(100), source({ type: 'expense', amount: 30 }))!;
      expect(stays.type).withContext('precondition: the net stays on the refund\'s side').toBe('income');
      expect('movedCategory' in stays).withContext('the net stays on the target\'s side').toBeFalse();

      const turns = mergeImportRows(refund(30), source({ type: 'expense', amount: 100 }))!;
      expect(turns.type).withContext('precondition: the net turns to the purchase\'s side').toBe('expense');
      expect('movedCategory' in turns).withContext('the net turns the row').toBeFalse();
    });

    it('keeps the survivor\'s remembered category on a same-side merge', () => {
      const remembered = { suggestedCategoryId: 'food', categoryConfidence: 0.9 };
      const merged = mergeImportRows(
        target({
          type: 'income', suggestedCategoryId: 'other_income', categoryConfidence: 0.3,
          movedCategory: remembered,
        }),
        source({
          type: 'income', suggestedCategoryId: 'other_income', categoryConfidence: 0.3,
          movedCategory: { suggestedCategoryId: 'groceries', categoryConfidence: 0.5 },
        })
      )!;

      expect(merged.movedCategory).toEqual(remembered);
    });

    it('forgets the type a reader flagged on the target when the two rows sit on opposite sides', () => {
      const flipped = (amount: number) => target({ type: 'income', amount, typeFlaggedAs: 'expense' });

      const stays = mergeImportRows(flipped(100), source({ type: 'expense', amount: 30 }))!;
      expect(stays.type).withContext('precondition: the net stays on the target\'s side').toBe('income');
      expect('typeFlaggedAs' in stays).withContext('the net stays on the target\'s side').toBeFalse();

      const turns = mergeImportRows(flipped(30), source({ type: 'expense', amount: 100 }))!;
      expect(turns.type).withContext('precondition: the net turns to the source\'s side').toBe('expense');
      expect('typeFlaggedAs' in turns).withContext('the net turns the row').toBeFalse();
    });

    it('keeps the target\'s answered flag on one side', () => {
      const merged = mergeImportRows(
        target({ type: 'income', typeFlaggedAs: 'expense' }),
        source({ type: 'income' })
      )!;

      expect(merged.typeFlaggedAs).toBe('expense');
    });

    it('takes no flag mark from the row merged away', () => {
      const merged = mergeImportRows(
        target({ type: 'income' }),
        source({ type: 'income', typeFlaggedAs: 'expense' })
      )!;

      expect('typeFlaggedAs' in merged).toBeFalse();
    });

    it('refuses to merge rows in different currencies', () => {
      expect(mergeImportRows(target({ currency: 'USD' }), source({ currency: 'JPY' }))).toBeNull();
    });

    it('refuses a row against itself', () => {
      const r = target();
      expect(mergeImportRows(r, r)).toBeNull();
    });

    it('never mutates either row it was given', () => {
      const t = target({ tags: ['coffee'] });
      const s = source({ tags: ['lunch'] });
      const tSnapshot = { ...t };
      const sSnapshot = { ...s };
      mergeImportRows(t, s);
      expect(t).toEqual(tSnapshot);
      expect(s).toEqual(sSnapshot);
    });

    describe('a place the reviewer added on the card', () => {
      const added = { location: { name: 'Market hall' }, placeAddedOnCard: true } as const;
      const proposed = { location: { name: 'Myeongdong', country: 'KR' } } as const;

      it("keeps the target's mark with the target's place", () => {
        const merged = mergeImportRows(target(added), source(proposed))!;

        expect(merged.location).toEqual({ name: 'Market hall' });
        expect(merged.placeAddedOnCard).toBeTrue();
      });

      it("takes the source's mark with the source's place, when the target has none", () => {
        const merged = mergeImportRows(target(), source(added))!;

        expect(merged.location).toEqual({ name: 'Market hall' });
        expect(merged.placeAddedOnCard).toBeTrue();
      });

      it("leaves the mark behind with the source's place when the target's proposed one is kept", () => {
        const merged = mergeImportRows(target(proposed), source(added))!;

        expect(merged.location).toEqual({ name: 'Myeongdong', country: 'KR' });
        expect('placeAddedOnCard' in merged).toBeFalse();
      });

      it("takes no mark with a proposed place from the source, whatever the target's said", () => {
        const merged = mergeImportRows(target({ placeAddedOnCard: true }), source(proposed))!;

        expect(merged.location).toEqual({ name: 'Myeongdong', country: 'KR' });
        expect('placeAddedOnCard' in merged).toBeFalse();
      });

      it("takes the mark of a country picked on the card with the place it is part of, and leaves it with a place left behind", () => {
        const picked = { location: { name: 'Market hall', country: 'JP' }, placeAddedOnCard: true, countryPickedOnCard: true } as const;

        const kept = mergeImportRows(target(), source(picked))!;
        expect(kept.location).toEqual({ name: 'Market hall', country: 'JP' });
        expect(kept.countryPickedOnCard).toBeTrue();

        const left = mergeImportRows(target(proposed), source(picked))!;
        expect(left.location).toEqual({ name: 'Myeongdong', country: 'KR' });
        expect('countryPickedOnCard' in left).toBeFalse();
      });

      it('carries no mark onto a survivor with no location, a receipt country alone under it', () => {
        const merged = mergeImportRows(target(), source({ receiptCountry: 'KR', placeAddedOnCard: true }))!;

        expect(merged.location).toBeUndefined();
        expect(merged.receiptCountry).toBe('KR');
        expect('placeAddedOnCard' in merged).toBeFalse();
      });
    });
  });

  describe('rowCarriesReviewerWork', () => {
    const scanned = (overrides: Partial<CategorizedImportTransaction> = {}): CategorizedImportTransaction => ({
      id: 'r1',
      description: 'Coffee',
      amount: 5,
      currency: 'USD',
      date: new Date(2026, 5, 15, 9, 0),
      type: 'expense',
      suggestedCategoryId: 'food',
      categoryConfidence: 0.8,
      isDuplicate: false,
      selected: true,
      fieldConfidence: { amount: 0.4, date: 0.9 },
      currencyFellBack: true,
      dateAssumed: true,
      receiptCountry: 'JP',
      notes: 'おにぎり',
      tags: ['lunch'],
      imageMetadata: {
        imageIndex: 0,
        imageId: 'image_0',
        confidenceScore: 0.9,
        receiptId: 1,
        wasMerged: true,
        mergedFromImages: [0, 1],
      },
      ...overrides,
    });

    it('is false for a bare scanned row', () => {
      expect(rowCarriesReviewerWork(scanned())).toBeFalse();
    });

    it('is true for a row edited on the card', () => {
      expect(rowCarriesReviewerWork(scanned({ editedOnCard: true }))).toBeTrue();
    });

    it('is true for a part split off another row', () => {
      expect(rowCarriesReviewerWork(scanned({ splitFrom: 'r0' }))).toBeTrue();
    });

    it('is true for a row that absorbed another receipt in a merge', () => {
      const meta = scanned().imageMetadata!;
      expect(rowCarriesReviewerWork(scanned({ imageMetadata: { ...meta, mergedReceiptIds: [2] } }))).toBeTrue();
      expect(rowCarriesReviewerWork(scanned({ imageMetadata: { ...meta, mergedReceiptIds: [] } })))
        .withContext('an emptied list absorbed nothing')
        .toBeFalse();
    });

    it('reads the mark mergeImportRows itself leaves on the survivor', () => {
      const photo = (receiptId: number): ImagePositionMetadata => ({
        imageIndex: receiptId - 1,
        imageId: `image_${receiptId - 1}`,
        confidenceScore: 0.9,
        receiptId,
      });
      const merged = mergeImportRows(
        scanned({ id: 'target', imageMetadata: photo(1) }),
        scanned({ id: 'source', imageMetadata: photo(2) })
      )!;
      expect(rowCarriesReviewerWork(merged)).toBeTrue();
    });

    it('is false for a row whose only change is an answer that costs nothing to give again', () => {
      expect(rowCarriesReviewerWork(scanned({ selected: false }))).withContext('deselected').toBeFalse();
      expect(rowCarriesReviewerWork(scanned({ selected: true }))).withContext('re-selected').toBeFalse();
      expect(rowCarriesReviewerWork(scanned({ isDuplicate: false, duplicateOf: undefined, selected: true })))
        .withContext('cleared as not a duplicate')
        .toBeFalse();
      expect(rowCarriesReviewerWork(scanned({ currencySuggestion: undefined })))
        .withContext('currency suggestion dismissed')
        .toBeFalse();
      const match = { id: 'rule-1', name: 'Rent', sourceIsRecurring: false };
      expect(rowCarriesReviewerWork(scanned({ recurringMatch: match, recurringId: 'rule-1', isRecurring: true })))
        .withContext('recurring link taken')
        .toBeFalse();
      expect(rowCarriesReviewerWork(scanned({ recurringMatch: match, recurringId: undefined, isRecurring: false })))
        .withContext('recurring link let go')
        .toBeFalse();
    });
  });

  describe('reviewNoticesFrom', () => {
    it('raises the cut-off notice for an answer that stopped mid-row', () => {
      expect(reviewNoticesFrom([{ type: 'parse_error', message: 'ran out of room' }]))
        .toEqual({ answerIncomplete: true, pagesTruncated: null });
    });

    it('carries a PDF read only in part with its own figures and no others', () => {
      expect(reviewNoticesFrom([{ type: 'pages_truncated', read: 15, total: 64 }]))
        .toEqual({ answerIncomplete: false, pagesTruncated: { read: 15, total: 64, others: 0 } });
    });

    it('keeps the first PDF read only in part and counts the rest', () => {
      expect(reviewNoticesFrom([
        { type: 'pages_truncated', read: 15, total: 64 },
        { type: 'pages_truncated', read: 15, total: 31 },
      ])).toEqual({ answerIncomplete: false, pagesTruncated: { read: 15, total: 64, others: 1 } });
    });

    it('says nothing for a batch that was read whole', () => {
      expect(reviewNoticesFrom([])).toEqual({ answerIncomplete: false, pagesTruncated: null });
    });
  });
});
