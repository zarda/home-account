/**
 * The amount grades of the on-device model lane: what a total the model read
 * is worth beside the one the text parser read off the same text.
 * NativeReceiptService grades with them, and they are kept here, apart from
 * the service, so that `scripts/measure-receipt-parser.mjs` can read this
 * file from source and grade with the lane's own functions. MODEL_READ_GRADE
 * is here with them, and the service grades a date the model read by it too.
 *
 * That holds only while the file loads alone. Its imports are these three
 * files and no other, each by its own path and never through a barrel: the
 * parser, and two model files that take nothing but types from what they
 * import. An import added here, or a value import added to either model
 * file, has to be one that script loads too.
 *
 * `modelAmountGrade(text, ocrText, amount, currency)` is the one call a
 * measurement needs, on the working tree's copy of this file and on an older
 * commit's alike, so its parameters change only together with the script.
 */
import { DEMOTION_FACTOR, type ParsedReceiptText } from '../services/receipt-text-parser';
import { REVIEW_AMOUNT_CONFIDENCE, VERIFY_FIELD_THRESHOLD } from '../../models/import-history.model';
import { roundToMinorUnit } from '../../models/currency.model';

/**
 * ADR 0045's evidence grade: a reading with nothing else to corroborate or
 * dispute it — an extraction that named something, or a date the constructor
 * accepted, and no second source to weigh against it.
 */
export const MODEL_READ_GRADE = 0.8;

/** Any currency sign, of any currency. */
const CURRENCY_SIGN = /\p{Sc}/u;

/**
 * Whether the text parser read its total among the figures it read beside a
 * currency mark, and a rule or the cash-tendered sum then moved or kept it
 * there: the tier's grade under DEMOTION_FACTOR, a reading that would have
 * passed the review bar but for the demotion. A demoted pick from the weaker
 * tiers says no more about the print than an undemoted one there (ADR 0186).
 */
function demotedBesideCurrency(text: ParsedReceiptText): boolean {
  return (
    text.amountDemotion !== undefined &&
    text.amountConfidence >= VERIFY_FIELD_THRESHOLD * DEMOTION_FACTOR
  );
}

/**
 * Whether a rule, rather than the print, picked that total: any demotion but
 * the cash-tendered sum, which is arithmetic on the print. The total a
 * discount leaves is a sum too, but it is kept with the rules: it reads past
 * the largest figure on a receipt that hands over no cash to check it by, so
 * a model that agrees with it leaves the row flagged (ADR 0188).
 */
function pickedByRule(text: ParsedReceiptText): boolean {
  return demotedBesideCurrency(text) && text.amountDemotion !== 'tender';
}

/**
 * The amount grade when the model and the text parser read the same total.
 * Agreement backs what the parser read off the print, the cash-tendered sum
 * included, up to MODEL_READ_GRADE. A total a rule picked is a guess a model
 * reading the same text can share, so the parser's own grade stands, under
 * the bar.
 */
export function agreedAmountGrade(text: ParsedReceiptText): number {
  return pickedByRule(text)
    ? text.amountConfidence
    : Math.max(text.amountConfidence, MODEL_READ_GRADE);
}

/**
 * Whether the receipt prints its currency as a code and no currency sign
 * anywhere: 15.01.2026 14:32 EUR over figures with nothing beside them. The
 * parser has no sign to read a figure beside there, so every figure falls
 * under the bar however plainly the receipt prints its total.
 */
function printsACodeAndNoSign(text: ParsedReceiptText, ocrText: string): boolean {
  return text.currency !== '' && !CURRENCY_SIGN.test(ocrText);
}

/**
 * The amount grade when the two read different totals. A parser that read its
 * figure beside a currency mark disputes the model's, and the row is flagged,
 * a figure a rule or the cash-tendered sum moved there included: a model that
 * reads the cash handed over or the change is wrong as surely as one that
 * reads a count. A disagreement with a parser that did not trust its own
 * reading is no evidence against the model, with one exception: on a receipt
 * that prints a code and no sign the parser's grade is low for want of a
 * sign, not for want of a reading, so any total it read disputes the model's
 * (ADR 0189). An agreement there is graded as any other is.
 */
export function disputedAmountGrade(text: ParsedReceiptText, ocrText: string): number {
  return text.amountConfidence >= VERIFY_FIELD_THRESHOLD ||
    demotedBesideCurrency(text) ||
    (printsACodeAndNoSign(text, ocrText) && text.amount > 0)
    ? REVIEW_AMOUNT_CONFIDENCE
    : MODEL_READ_GRADE;
}

/**
 * Whether the model's total is the one the text parser read: the two figures
 * rounded to the minor unit of one currency, the model's where it named one
 * and the parser's where it did not, and to two decimals where neither did.
 * A model total of nothing above zero is no reading, and agrees with nothing.
 */
export function readTheSameTotal(text: ParsedReceiptText, amount: number, currency: string): boolean {
  const amountCurrency = currency || text.currency;
  return amount > 0 &&
    roundToMinorUnit(amount, amountCurrency) === roundToMinorUnit(text.amount, amountCurrency);
}

/**
 * The amount grade of a row the model read: 0 where its total is nothing
 * above zero, `agreedAmountGrade` where the text parser read the same total
 * off `ocrText`, and `disputedAmountGrade` where it read another or none.
 * `amount` is the magnitude the row carries and `currency` the code the model
 * named, empty where it named none.
 */
export function modelAmountGrade(
  text: ParsedReceiptText,
  ocrText: string,
  amount: number,
  currency: string
): number {
  if (!(amount > 0)) {
    return 0;
  }
  return readTheSameTotal(text, amount, currency)
    ? agreedAmountGrade(text)
    : disputedAmountGrade(text, ocrText);
}
