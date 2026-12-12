import { currencyDecimalPlaces } from '../../models';

/** U+2060 WORD JOINER: no line may break on either side of it. */
const WORD_JOINER = '\u2060';

/** An ASCII hyphen-minus or U+2212 MINUS SIGN at the very start of a figure. */
const LEADING_MINUS = /^[-\u2212]/;

/**
 * Snaps a value that would format as a signed zero to unsigned zero.
 * −0.4 JPY rounds to "−¥0" at 0 decimals — a sign on a zero is a wrong
 * figure, so anything below half of the currency's smallest display unit
 * collapses to 0 before formatting.
 */
export function snapDisplayZero(value: number, currencyCode: string): number {
  const factor = 10 ** currencyDecimalPlaces(currencyCode);
  return Math.round(value * factor) === 0 ? 0 : value;
}

/**
 * Pins a WORD JOINER after a leading minus. UAX-14 permits a line break
 * between a sign and a currency symbol ("-" + "$"), so when a long negative
 * amount wraps, WebKit can strand the sign on its own line and the amount
 * below reads as positive. Chromium tailors that break away; the joiner
 * closes it everywhere.
 */
export function pinLeadingMinus(value: string): string {
  return LEADING_MINUS.test(value) ? `${value[0]}${WORD_JOINER}${value.slice(1)}` : value;
}

/**
 * A side's figure with its sign written once: the sign, a WORD JOINER, then
 * the figure exactly as it was formatted. A hand-written `+` or `-` before an
 * interpolation leaves a break opportunity after it, so a narrow card could
 * strand the sign on one line and the money on the next; the joiner holds
 * them together, as `pinLeadingMinus` does for a formatter's own minus.
 *
 * `amount` is the number `figure` was formatted from, and only its zero-ness
 * is read: a zero carries no sign, since +$0.00 and -$0.00 are not figures
 * anybody spent or earned. The callers pass a side's magnitude, so `figure`
 * starts with a symbol or a digit; should one start with a minus of its own
 * (ASCII or U+2212), that minus is the figure's truth and `sign` is not put
 * in front of it, since two signs read as neither: the figure comes back
 * with its own minus pinned instead.
 */
export function signedFigure(sign: '+' | '-', amount: number, figure: string): string {
  if (amount === 0) return figure;
  if (LEADING_MINUS.test(figure)) return pinLeadingMinus(figure);
  return `${sign}${WORD_JOINER}${figure}`;
}
