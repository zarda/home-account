import {
  MODEL_READ_GRADE,
  agreedAmountGrade,
  disputedAmountGrade,
  modelAmountGrade,
  readTheSameTotal,
} from './receipt-amount-grade.utils';
import { type ParsedReceiptText, parseReceiptOcrText } from '../services/receipt-text-parser';
import {
  REVIEW_AMOUNT_CONFIDENCE,
  VERIFY_FIELD_THRESHOLD,
  gradeNeedsVerification,
} from '../../models/import-history.model';

describe('the device lane\'s amount grades', () => {
  type Demotion = NonNullable<ParsedReceiptText['amountDemotion']>;

  /** The grade of a figure read beside a currency mark, and of one a rule or the cash-tendered sum moved there. */
  const MARKED = 0.8;
  const DEMOTED_BESIDE_MARK = 0.6;
  /** The grade of a figure written like money with no mark, and of one demoted there. */
  const MONEY_SHAPED = 0.5;
  const DEMOTED_MONEY_SHAPED = 0.38;
  /** The grade of a plain number. */
  const PLAIN = 0.3;

  const RULES: Demotion[] = ['aside', 'count', 'discount', 'unmarked'];
  const DEMOTIONS: Demotion[] = [...RULES, 'tender'];

  const SIGNED = 'Shop\n2026-01-15\nTotal $12.50';
  const CODE_AND_NO_SIGN = 'Shop\n15.01.2026 14:32 EUR\nSumme 5,70\nBar 10,00\nRückgeld 4,30';
  const NO_CURRENCY = 'Shop\nBrot 2,50\nKaffee 3,20\nSumme 5,70';

  const reading = (over: Partial<ParsedReceiptText> = {}): ParsedReceiptText => ({
    date: new Date(2026, 0, 15),
    amount: 12.5,
    currency: 'USD',
    merchant: 'Shop',
    amountConfidence: MARKED,
    direction: 'debit',
    directionConfidence: 0,
    dateConfidence: 0.9,
    confidence: 0.8,
    ...over,
  });

  const nothingRead = (currency: string) => reading({ amount: 0, amountConfidence: 0, currency });

  it('stands on the grades the text parser hands out', () => {
    const cases: [text: string, grade: number, demotion: Demotion | undefined][] = [
      [SIGNED, MARKED, undefined],
      ['Shop\n$481\n$500\n$19', DEMOTED_BESIDE_MARK, 'tender'],
      [NO_CURRENCY, MONEY_SHAPED, undefined],
      ['Shop\n481.00\n500.00\n19.00', DEMOTED_MONEY_SHAPED, 'tender'],
      ['Shop\n2026-01-15\nTotal 538', PLAIN, undefined],
    ];
    for (const [text, grade, demotion] of cases) {
      const read = parseReceiptOcrText(text);

      expect(read.amountConfidence).withContext(text).toBe(grade);
      expect(read.amountDemotion).withContext(text).toBe(demotion);
    }
  });

  describe('agreedAmountGrade', () => {
    it('lifts an agreement with a total read off the print to the model grade, and keeps a parser grade above it', () => {
      for (const amountConfidence of [PLAIN, MONEY_SHAPED, MARKED]) {
        expect(agreedAmountGrade(reading({ amountConfidence })))
          .withContext(String(amountConfidence))
          .toBe(MODEL_READ_GRADE);
      }
      expect(agreedAmountGrade(reading({ amountConfidence: 0.9 })))
        .withContext('a parser grade above the model\'s')
        .toBe(0.9);
    });

    it('keeps the parser\'s grade on an agreement with a total a rule picked beside a currency mark', () => {
      for (const amountDemotion of RULES) {
        expect(agreedAmountGrade(reading({ amountConfidence: DEMOTED_BESIDE_MARK, amountDemotion })))
          .withContext(amountDemotion)
          .toBe(DEMOTED_BESIDE_MARK);
      }
    });

    it('lifts an agreement with a reading at a moved pick\'s grade that carries no demotion: no rule picked it', () => {
      expect(agreedAmountGrade(reading({ amountConfidence: DEMOTED_BESIDE_MARK })))
        .toBe(MODEL_READ_GRADE);
    });

    it('lifts an agreement with a cash-tendered pick', () => {
      expect(agreedAmountGrade(reading({ amountConfidence: DEMOTED_BESIDE_MARK, amountDemotion: 'tender' })))
        .toBe(MODEL_READ_GRADE);
    });

    it('lifts an agreement with a demoted pick from a tier under the bar', () => {
      for (const amountDemotion of DEMOTIONS) {
        expect(agreedAmountGrade(reading({ amountConfidence: DEMOTED_MONEY_SHAPED, amountDemotion })))
          .withContext(amountDemotion)
          .toBe(MODEL_READ_GRADE);
      }
    });
  });

  describe('disputedAmountGrade', () => {
    it('disputes a model total that differs from a reading at the bar', () => {
      for (const amountConfidence of [VERIFY_FIELD_THRESHOLD, MARKED]) {
        expect(disputedAmountGrade(reading({ amountConfidence }), SIGNED))
          .withContext(String(amountConfidence))
          .toBe(REVIEW_AMOUNT_CONFIDENCE);
      }
    });

    it('disputes a model total that differs from a pick moved beside a currency mark, the cash-tendered sum\'s included', () => {
      for (const amountDemotion of DEMOTIONS) {
        expect(disputedAmountGrade(reading({ amountConfidence: DEMOTED_BESIDE_MARK, amountDemotion }), SIGNED))
          .withContext(amountDemotion)
          .toBe(REVIEW_AMOUNT_CONFIDENCE);
      }
    });

    it('lifts a model total that differs from a reading at a moved pick\'s grade that carries no demotion', () => {
      expect(disputedAmountGrade(reading({ amountConfidence: DEMOTED_BESIDE_MARK }), SIGNED))
        .toBe(MODEL_READ_GRADE);
    });

    it('lifts a model total that differs from a reading the parser did not trust', () => {
      for (const amountConfidence of [PLAIN, MONEY_SHAPED]) {
        expect(disputedAmountGrade(reading({ amountConfidence }), SIGNED))
          .withContext(String(amountConfidence))
          .toBe(MODEL_READ_GRADE);
      }
      for (const amountDemotion of DEMOTIONS) {
        expect(disputedAmountGrade(reading({ amountConfidence: DEMOTED_MONEY_SHAPED, amountDemotion }), SIGNED))
          .withContext(amountDemotion)
          .toBe(MODEL_READ_GRADE);
      }
      expect(disputedAmountGrade(nothingRead('USD'), SIGNED))
        .withContext('no total read')
        .toBe(MODEL_READ_GRADE);
    });

    it('disputes it on a receipt that prints a code and no sign where the parser read any total, and lifts it where the receipt prints a sign or the parser read none', () => {
      const weak = reading({
        amount: 5.7,
        currency: 'EUR',
        amountConfidence: DEMOTED_MONEY_SHAPED,
        amountDemotion: 'tender',
      });

      expect(disputedAmountGrade(weak, CODE_AND_NO_SIGN))
        .withContext('a code, no sign, a total read')
        .toBe(REVIEW_AMOUNT_CONFIDENCE);
      expect(disputedAmountGrade(weak, `${CODE_AND_NO_SIGN}\nPfand €0,25`))
        .withContext('a code and a sign')
        .toBe(MODEL_READ_GRADE);
      expect(disputedAmountGrade(nothingRead('EUR'), CODE_AND_NO_SIGN))
        .withContext('a code, no sign, no total read')
        .toBe(MODEL_READ_GRADE);
      expect(disputedAmountGrade(reading({ amount: 5.7, currency: '', amountConfidence: MONEY_SHAPED }), NO_CURRENCY))
        .withContext('no currency printed at all')
        .toBe(MODEL_READ_GRADE);
    });
  });

  describe('readTheSameTotal', () => {
    const yen = reading({ amount: 538, currency: 'JPY' });
    const dollars = reading({ amount: 12.5, currency: 'USD' });

    it('reads the same total at the minor unit of the currency the model named', () => {
      expect(readTheSameTotal(yen, 538.4, 'JPY')).withContext('538.4 JPY over 538').toBeTrue();
      expect(readTheSameTotal(yen, 539, 'JPY')).withContext('539 JPY over 538').toBeFalse();
      expect(readTheSameTotal(dollars, 12.504, 'USD')).withContext('12.504 USD over 12.5').toBeTrue();
      expect(readTheSameTotal(dollars, 12.51, 'USD')).withContext('12.51 USD over 12.5').toBeFalse();
      expect(readTheSameTotal(yen, 538.4, 'USD'))
        .withContext('538.4 USD over a 538 the parser read in yen')
        .toBeFalse();
    });

    it('falls to the parser\'s currency where the model named none, and to two decimals where neither named one', () => {
      expect(readTheSameTotal(yen, 538.4, '')).withContext('the parser read yen').toBeTrue();

      const bare = reading({ amount: 538, currency: '', amountConfidence: PLAIN });
      expect(readTheSameTotal(bare, 538.4, '')).withContext('538.4 over 538, no currency').toBeFalse();
      expect(readTheSameTotal(bare, 538.004, '')).withContext('538.004 over 538, no currency').toBeTrue();
    });

    it('reads no agreement in a model total of nothing above zero', () => {
      for (const amount of [0, -12.5, Number.NaN]) {
        expect(readTheSameTotal(nothingRead('USD'), amount, 'USD'))
          .withContext(`${amount} over no total read`)
          .toBeFalse();
      }
      expect(readTheSameTotal(dollars, -12.5, 'USD')).withContext('-12.5 over 12.5').toBeFalse();
    });
  });

  describe('modelAmountGrade', () => {
    it('grades a model total of nothing above zero 0, whatever the parser read', () => {
      const readings: [name: string, text: ParsedReceiptText, ocrText: string][] = [
        ['a total at the bar', reading(), SIGNED],
        ['a total a rule picked', reading({ amountConfidence: DEMOTED_BESIDE_MARK, amountDemotion: 'count' }), SIGNED],
        ['no total', nothingRead('USD'), SIGNED],
        ['no total, a code and no sign', nothingRead('EUR'), CODE_AND_NO_SIGN],
      ];
      for (const [name, text, ocrText] of readings) {
        for (const amount of [0, -12.5, Number.NaN]) {
          expect(modelAmountGrade(text, ocrText, amount, 'USD')).withContext(`${amount} over ${name}`).toBe(0);
        }
      }
    });

    it('grades an agreement as agreed and a different total as disputed', () => {
      const picked = reading({ amountConfidence: DEMOTED_BESIDE_MARK, amountDemotion: 'count' });
      const tendered = reading({ amountConfidence: DEMOTED_BESIDE_MARK, amountDemotion: 'tender' });

      expect(modelAmountGrade(picked, SIGNED, 12.5, 'USD'))
        .withContext('agrees with a rule\'s pick')
        .toBe(DEMOTED_BESIDE_MARK);
      expect(modelAmountGrade(picked, SIGNED, 99, 'USD'))
        .withContext('differs from a rule\'s pick')
        .toBe(REVIEW_AMOUNT_CONFIDENCE);
      expect(modelAmountGrade(tendered, SIGNED, 12.5, 'USD'))
        .withContext('agrees with a cash-tendered pick')
        .toBe(MODEL_READ_GRADE);
      expect(modelAmountGrade(tendered, SIGNED, 99, 'USD'))
        .withContext('differs from a cash-tendered pick')
        .toBe(REVIEW_AMOUNT_CONFIDENCE);
    });

    it('grades a total a fraction of a yen off the printed one as an agreement', () => {
      const yen = reading({ amount: 538, currency: 'JPY' });
      const text = 'Shop\n2026-01-15\nTotal ¥538';

      expect(modelAmountGrade(yen, text, 538.4, 'JPY')).withContext('538.4 JPY').toBe(MODEL_READ_GRADE);
      expect(modelAmountGrade(yen, text, 538.4, '')).withContext('538.4, no currency named').toBe(MODEL_READ_GRADE);
      expect(modelAmountGrade(yen, text, 538.4, 'USD')).withContext('538.4 USD').toBe(REVIEW_AMOUNT_CONFIDENCE);
      expect(modelAmountGrade(yen, text, 539, 'JPY')).withContext('539 JPY').toBe(REVIEW_AMOUNT_CONFIDENCE);
    });
  });

  it('keeps the disputed grade under the review bar and the model grade at or over it', () => {
    expect(gradeNeedsVerification(disputedAmountGrade(reading(), SIGNED))).toBeTrue();
    expect(gradeNeedsVerification(MODEL_READ_GRADE)).toBeFalse();
    expect(MODEL_READ_GRADE).toBeGreaterThanOrEqual(VERIFY_FIELD_THRESHOLD);
  });
});
