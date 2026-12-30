/**
 * Last-resort receipt parser, used when neither Apple Intelligence nor a cloud
 * model can structure OCR text, and the second witness to the total Apple
 * Intelligence reads on the device.
 *
 * It reads structure rather than vocabulary — digits, positions, ISO 4217 codes
 * and Unicode currency signs. The keyword tables it used to carry (English
 * total/amount/due, English month names, a four-currency lexicon) meant a
 * receipt in any other language came back as $0.00 dated today while looking to
 * the caller exactly like a successful parse. What it cannot find now shows up
 * in `confidence` instead, so the caller can send the receipt to an engine that
 * can actually read it.
 *
 * Which way the money moved is read the same way: from the marks a receipt
 * prints on its total — a minus, an accounting triangle, accounting
 * parentheses — and never from a word such as "refund" in any language.
 */
import { localDateFromParts } from '../utils/transaction-date.utils';

export interface ParsedReceiptText {
  date: Date;
  /**
   * Never negative, whichever way the money moved (`direction` says which),
   * and 0 when no total was read.
   */
  amount: number;
  currency: string;
  merchant: string;
  /**
   * 0–1: confidence in `amount` on its own, before date and currency are
   * folded into the combined score below. Lower than the tier it was read at
   * when the winning figure was demoted, as `amountDemotion` says, so a caller
   * can flag the receipt for review even where the combined `confidence`
   * still looks fine.
   */
  amountConfidence: number;
  /**
   * Why `amountConfidence` sits under the tier the figure was read in:
   * 'tender' when the largest figure was read as the cash handed over and the
   * total it was change for won instead; 'aside' when the reading passed a
   * figure printed as a labelled aside, (Reg $15.00), or kept one only
   * because nothing else in its tier stood beside it while a weaker tier held
   * a figure printed on its own; 'count' when a whole number printed bare
   * beside money, read as a count, a size or a code, is larger than the
   * figure read and might have been the total (Total 1280 Tax ¥116);
   * 'discount' when the largest figure was read as an item or a subtotal a
   * discount printed under it was taken from, and the total the discount
   * leaves won instead (Item $3.00, Coupon -$1.00, Total $2.00); 'unmarked'
   * when a figure written like money on a line with no currency mark is
   * larger than every figure the receipt marks as money, and was read as the
   * total because a marked figure and one more add up to it, or was passed
   * over for the marked figure because nothing does (Eggs $10.86, Tax $0.87,
   * Total 11.73; Total $12.50, Points balance 1,847). Absent when nothing was
   * demoted.
   */
  amountDemotion?: 'tender' | 'aside' | 'count' | 'discount' | 'unmarked';
  /**
   * Which way the winning total moved, read from typography alone: 'credit'
   * when every copy of that figure carries a negative mark no purchase's own
   * total prints and nothing argues with them, 'debit' otherwise. The copies
   * are the figures of its value the receipt prints as money when the total was
   * read as money, and every figure of its value when it was read from the
   * plain numbers. A count that might have been the total carries no mark, and
   * keeps the reading a debit where it shares a line with a copy (Total 12 Tax
   * -$0.96) or stands where a total does (Coupon -$3.00 over Tax $1.00 Total
   * 12). A mark on any other figure — a discount, a coupon, the change — says
   * nothing about the total.
   */
  direction: 'credit' | 'debit';
  /**
   * 0–1, and always under the bar that sends a field for review, because a
   * mark is typography rather than a word saying so: 0.5 for a credit; 0.3
   * when the same figure is printed both marked and unmarked, or marked where
   * a count might have been the total, or with a mark a purchase prints its
   * own total with as well (a dash that joins a label to its figure, the
   * receipt's code or a space inside the parentheses), or when the figure read
   * is a labelled aside or the reading passed one, or when the cash-tendered
   * rule read past a figure printed negative, or a larger one printed with no
   * currency mark and such a dash was passed over, where `direction` stays
   * 'debit'; 0 when nothing marks it, the purchase every receipt is by default.
   * It is not folded into the combined `confidence`, so it moves no routing
   * decision.
   */
  directionConfidence: number;
  /**
   * 0–1: how clearly the date was read — 0.9 for an unambiguous match, scaled
   * down further for an ambiguous day/month order or a two-digit year, 0 when
   * nothing matched at all (including a match the future-date guard rejected).
   */
  dateConfidence: number;
  /**
   * 0–1: how much of this reading came out of the text rather than out of a
   * default. Zero means every field fell back — today's date, no amount, no
   * currency — not that the receipt itself is worthless.
   */
  confidence: number;
}

/**
 * What each field is worth in the overall score. The amount carries most of it
 * because a transaction with the wrong amount is not worth keeping, and the
 * merchant carries none because it is the same positional guess on every
 * receipt whether the parser understood the text or not.
 */
const AMOUNT_WEIGHT = 0.6;
const DATE_WEIGHT = 0.25;
const CURRENCY_WEIGHT = 0.15;

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * The marks a receipt prints to negate a figure: a minus in each form OCR hands
 * it back as (hyphen-minus, minus sign, en dash, small and fullwidth
 * hyphen-minus), and the triangles East Asian accounting prints for a negative.
 */
const MINUS = '[\\-\\u2212\\u2013\\uFE63\\uFF0D]';
const TRIANGLE = '[\\u25B2\\u25B3]';

/**
 * Anything that is neither a digit, a cased letter, a currency sign, a colon
 * nor a line break separates date parts, so 2026-01-15, 2026/01/15,
 * 2026年1月15日 and 2026년 1월 15일 all read on one pattern. Cased letters are
 * excluded so that "3 x 4 of 5" is not a date, a currency sign so that the
 * 1 $10.00 of a priced line is not one, and a line break because a date is
 * printed on one line: the cents that end one line and the figures that start
 * the next are not a date. A colon, plain or fullwidth, joins the parts of a
 * time and never those of a date: 10:15:26 is no date, and the year of
 * 01/15/2026 10:15 opens none with the hour and minute printed after it. A
 * date whose own marks are colons (2026:01:15) is given up for that.
 */
const DATE_SEPARATOR = '[^\\d\\p{Lu}\\p{Ll}\\p{Sc}\\n:\\uFF1A]{1,3}';
const YEAR_FIRST_DATE = new RegExp(
  `(?:^|\\D)((\\d{4})${DATE_SEPARATOR}(\\d{1,2})${DATE_SEPARATOR}(\\d{1,2}))(?!\\d)`,
  'gu',
);
/**
 * A year-first run whose month and day are printed as a price is: white space
 * after four digits, then a figure with two decimals. 2026 1.15 is a date that
 * parts its year, and Ref 2025 1.10 a code and what it costs.
 */
const YEAR_BESIDE_A_PRICE = /^\d{4}\s+\d{1,2}[.,]\d{2}$/u;
const YEAR_BESIDE_A_PRICE_GRADE = 0.3;
/**
 * A date written whole: two short numbers and a year on one mark printed
 * twice, with no space in it (24.07.24, 1/13/24, 15-01-2026). Its shape says
 * date on its own, where a run of spaced numbers (13 24.07) only may be one.
 * OCR may wrap its year onto the next line, the second mark staying behind
 * (13.01. over 24) or going with the year (15/01 over /2026).
 */
const DATE_MARK = '[^\\d\\p{L}\\p{Sc}\\s]';
const WHOLE_DATE_RUN = new RegExp(
  `^\\d{1,2}(?<mark>${DATE_MARK})\\d{1,2}(?:\\k<mark>\\n?|\\n\\k<mark>)(?:\\d{4}|\\d{2})$`,
  'u',
);
/**
 * What a date may follow: the start of the text, anything but a digit, a
 * currency sign or a mark that joins digits into one figure, or such a mark
 * with no digit before it (No.15/01/26). So a date never starts inside a
 * figure, nor at a figure its sign is glued to: the cents of $145.01 are not
 * the day of $145.01 01 01 24, and the 27.01 of $27.01 12/5/24 is no date.
 * One date does follow a digit and a joining mark: a date written whole on a
 * mark of its own, which a number was glued to (Bon 4711.13/01/25). Cents
 * carry on in the mark that joined them or in a space, never in another.
 */
const JOINING_MARK = "[.,'’\\u00A0\\u202F\\u2009]";
const GLUED_TO_A_NUMBER =
  `\\d(?<join>${JOINING_MARK})` +
  `(?=\\d{1,2}(?!\\k<join>)(?<own>${DATE_MARK})\\d{1,2}\\k<own>(?:\\d{4}|\\d{2})(?!\\d))`;
const BEFORE_DATE =
  `(?:^|[^\\d.,'’\\u00A0\\u202F\\u2009\\p{Sc}]|(?:^|\\D)${JOINING_MARK}|${GLUED_TO_A_NUMBER})`;
/**
 * The mark before a year that wrapped: beside the line break, on either side
 * of it. A minus that starts the next line is the mark of a figure printed
 * negative there, not the date's.
 */
const WRAPPED_BEFORE_YEAR = `${DATE_MARK}\\n|\\n(?!${MINUS})${DATE_MARK}`;
const YEAR_LAST_DATE = new RegExp(
  `${BEFORE_DATE}(?<run>(?<first>\\d{1,2})${DATE_SEPARATOR}(?<second>\\d{1,2})(?:${DATE_SEPARATOR}|${WRAPPED_BEFORE_YEAR})(?<year>\\d{4}|\\d{2}))(?!\\d)`,
  'gu',
);
/**
 * What makes the number after a line break a price and not a wrapped year:
 * a decimal mark and more digits (13.01. over 24.50).
 */
const RUNS_ON_AS_A_FIGURE = /^[.,]\d/u;

/** A two-digit-year date read year first because day first it would lie ahead. */
const YEAR_FIRST_GUESS_GRADE = 0.3;

/** The invisible marks a right-to-left text sets its direction with, which print nothing. */
const BIDI_CONTROL = /\p{Bidi_Control}/gu;
const CURRENCY_SIGN = /\p{Sc}/u;
/** A currency code and nothing else: what `marker` holds where no sign named the currency. */
const ISO_CODE = /^\p{Lu}{3}$/u;

/**
 * A three-letter code only means a currency where it sits against the money.
 * Receipts are full of three-letter words that are not currencies, and the
 * platform's code list contains ALL, CUP and TOP — hence the two digits in the
 * trailing form, which is what keeps "2 CUP" from being read as Cuban pesos.
 */
const ISO_CODE_BESIDE_AMOUNT = [
  /(?:^|[^\p{L}])(\p{Lu}{3})(?!\p{L})\s*[\d\p{Sc}]/gu,
  /\d{2}\s*(\p{Lu}{3})(?!\p{L})/gu,
];

/**
 * Digits held together by the marks used for grouping and decimals. Plain
 * spaces are deliberately left out: "2 12 25" is three numbers, not one. No
 * sign either: a minus is read as a mark beside the figure, never as part of
 * it, so a refund's total stays a positive candidate instead of being skipped
 * as a negative number.
 */
const NUMBER_TOKEN = /\d+(?:[.,'’\u00A0\u202F\u2009]\d+)*/gu;
/**
 * A figure whose groups of three are parted by plain spaces, 1 234,56. In the
 * open it may be two numbers, a count and its price, so it is one figure only
 * where accounting parentheses hold it and nothing else but its sign or code
 * ((1 234,56 €)), which `numbersOn` asks of it.
 */
const GROUPED_BY_SPACES = /[1-9]\d{0,2}(?: \d{3})+(?:[.,]\d{1,2})?/gu;
const GROUPING_MARKS = /['’ \u00A0\u202F\u2009]/g;
const FIGURE_CHARACTER = /[\d.,'’\u00A0\u202F\u2009]/u;
/**
 * One or two digits between two marks: the 01 of 13.01.31. Money has one
 * decimal mark, after groups of three, so this is a date or a code.
 */
const SHORT_GROUP_INSIDE = /[.,'’\u00A0\u202F\u2009]\d{1,2}[.,'’\u00A0\u202F\u2009]/u;

/** Longer runs of digits are phone numbers, receipt numbers and card fragments. */
const MAX_PLAIN_DIGITS = 6;

/**
 * The two forms of parenthesis a receipt prints, as class bodies without the
 * brackets so that one copy serves every pattern built from them.
 */
const OPEN_PARENS = '(\\uFF08';
const CLOSE_PARENS = ')\\uFF09';
/**
 * What a minus may follow and still be a mark on the figure: a space, a colon
 * or an equals sign (the last two also in their fullwidth forms), a Han or
 * Hangul character, where a label and its figure print as one run (合計-1,280,
 * 합계-5,900), or an opening parenthesis ((-12.50)). Only the opening one:
 * after a closing one, the area code of TEL (03)-3461 would read its number as
 * a credit. The scripts are named, not a class of letters: \p{Lo} would take
 * in kana, and OCR hands the katakana long-vowel mark back as a hyphen
 * (コーヒ-480), and a minus glued to a Latin word is a hyphen more often than a
 * mark. That is typography, not a word table (ADR 0008), and it leaves a minus
 * glued to kana a miss. Four more scripts are read by `JOINED_MINUS`.
 */
const MINUS_FOLLOWS = `[\\s:\\uFF1A=\\uFF1D\\p{Script=Han}\\p{Script=Hangul}${OPEN_PARENS}]`;
/**
 * A minus glued to a Thai, Devanagari, Arabic or Hebrew word, with or without
 * a sign after it (รวม-฿500.00, कुल-₹500.00, סה"כ-₪500.00). Not after a digit
 * of those scripts, where a dash joins two numbers, and not after a Hebrew
 * letter that stands alone: that is a prefix, and the language joins it to a
 * number with a hyphen (ב-₪45.00 is for 45.00).
 */
const joinedMinus = (sign: string) =>
  new RegExp(
    `(?:(?!\\p{N})[\\p{Script=Thai}\\p{Script=Devanagari}\\p{Script=Arabic}]` +
      `|[\\p{Script=Hebrew}"'][\\p{Script=Hebrew}])${MINUS}(?<sign>${sign}\\s?)?$`,
    'u',
  );
/** A currency sign right after a figure, or one space from it, that no other figure follows. */
const SIGN_CLOSES = /^\s?\p{Sc}(?!\s?\d)/u;
/** Written with cents, and with nothing else that makes a figure money. */
const HAS_CENTS = /[.,]\d{2}$/;
/**
 * What must sit right before the figure for it to be negative. A minus counts
 * after the start of the line or any of those, so one glued to a reference
 * (SKU-1234, 03-3461-8901, a row of dashes) does not; nor does a minus with a
 * gap before the price, which is a description's dash (Latte - $4.50). A minus
 * straight after the sign ($-12.50, US$-5.00) is the sign-first way of printing
 * the same negative. A triangle counts even glued to a label (合計▲1,280),
 * because that is how East Asian receipts print it, and a space may follow it,
 * since a triangle is never a description's dash; but not straight after a
 * digit, where a mark between two runs of digits joins them, as the dashes in
 * 03-3461-8901 do. A dash after the figure is the stop a Japanese receipt
 * prints against alteration (¥10,000-), so nothing after it is read.
 */
const negativeBefore = (sign: string) =>
  new RegExp(
    `(?:(?:^|${MINUS_FOLLOWS})${MINUS}(?:${sign}\\s?)?` +
      `|(?:^|[^\\p{N}])${TRIANGLE}\\s?(?:${sign}\\s?)?` +
      `|\\p{Sc}${MINUS})$`,
    'u',
  );
/**
 * Accounting parentheses around a figure: the opening one right before it and
 * the closing one right after it, with the currency sign between a parenthesis
 * and the figure on either side, glued to the figure or one white-space
 * character from it ((€16,04), (€ 16,04), (16,04€), (16,04 €)). One character
 * of any kind (a space, a tab, a no-break, thin, narrow or ideographic space),
 * never a line feed: the text is cut into lines on it, so a figure and a sign
 * on two lines are never read together. It is the allowance a
 * sign has after a minus or a triangle (`negativeBefore`) and where it touches
 * a figure (`MARK_BEFORE_FIGURE`, `MARK_AFTER_FIGURE`), and it is how a euro
 * slip prints a refund, which a device hands back with that one space kept.
 * The receipt's own currency code in place of a sign ((16.04 EUR)) is read by
 * `creditMark`, which knows the code. One white-space character may stand
 * against either parenthesis too (( 16,04 € )), the `gap` of each pattern, and
 * counts only with a sign or that code inside: ( 16.04 ) and ( 2 ) are figures
 * set apart. Nothing wider is read: two spaces leave the figure a purchase's,
 * since the wider the pattern the nearer it comes to a count or a note in
 * parentheses beside a price.
 */
const opensBefore = (sign: string) =>
  new RegExp(`[${OPEN_PARENS}](?<gap>\\s)?(?:(?<sign>${sign})\\s?)?$`, 'u');
const CLOSES_AFTER = new RegExp(
  `^(?:\\s?(?<sign>\\p{Sc}))?(?<gap>\\s)?[${CLOSE_PARENS}]`,
  'u',
);
/**
 * The parentheses a figure sits inside: the last opening one before it that
 * nothing closes, and the first closing one after it that nothing opens.
 */
const UNCLOSED_OPEN = new RegExp(`[${OPEN_PARENS}][^${OPEN_PARENS}${CLOSE_PARENS}]*$`, 'u');
const UNOPENED_CLOSE = new RegExp(`^[^${OPEN_PARENS}${CLOSE_PARENS}]*[${CLOSE_PARENS}]`, 'u');
const ANY_PARENS = new RegExp(`[${OPEN_PARENS}${CLOSE_PARENS}]`, 'u');

/** The patterns that read a currency sign together with the capitals it carries. */
interface SignPatterns {
  /** What must sit right before a figure for it to be negative. */
  negativeBefore: RegExp;
  /** A minus glued to a word before a figure (`joinedMinus`), and the figure's sign where one stands between. */
  joinedMinus: RegExp;
  /**
   * An opening parenthesis right before a figure, or before the figure's sign
   * where the sign is glued to the figure or one space from it, with at most
   * one space after the parenthesis.
   */
  opensBefore: RegExp;
  /** Every sign with its capitals: the US of US$ is money, not a word. */
  signs: RegExp;
  /** A sign with its capitals and nothing else. */
  oneSign: RegExp;
}

let cachedSignPatterns: SignPatterns | undefined;

/**
 * A currency sign after the capitals that belong to it (HK$, NT$, US$).
 * Capitals only: a CJK or lowercase letter there is a word (税込¥1,280). And
 * only capitals a currency is written with: those the platform itself prints
 * in a sign (A$, CA$, NT$, CN¥), a currency code it knows, or the letters one
 * begins with (the US of US$, the S of S$). Any three capitals used to pass,
 * so a label glued to its sign was the sign's own, and (REG$15.00) read as
 * accounting parentheses around a refund. No word is listed: the capitals come
 * from the platform's currency data (ADR 0008).
 *
 * Built on the first receipt read, not when the module loads: asking the
 * platform for every currency's sign is work the web build, which never runs
 * this parser, should not do at startup.
 */
function signPatterns(): SignPatterns {
  if (!cachedSignPatterns) {
    const capitals = new Set<string>();
    for (const code of currencyCodes()) {
      capitals.add(code).add(code.slice(0, 2)).add(code.slice(0, 1));
      for (const display of ['symbol', 'narrowSymbol'] as const) {
        const printed = CAPITALS_OF_A_SIGN.exec(signFor(code, display));
        if (printed) {
          capitals.add(printed[1]);
        }
      }
    }
    const known = [...capitals].sort((a, b) => b.length - a.length || a.localeCompare(b)).join('|');
    const sign = known === '' ? '\\p{Sc}' : `(?:${known})?\\p{Sc}`;
    cachedSignPatterns = {
      negativeBefore: negativeBefore(sign),
      joinedMinus: joinedMinus(sign),
      opensBefore: opensBefore(sign),
      signs: new RegExp(sign, 'gu'),
      oneSign: new RegExp(`^${sign}$`, 'u'),
    };
  }
  return cachedSignPatterns;
}
const CAPITALS_OF_A_SIGN = /^(\p{Lu}{1,3})\p{Sc}$/u;
/** A letter of any script, read as a class and never for what it says. */
const LETTER = /\p{L}/u;
/**
 * What may stand between a currency sign and its figure and leave the two
 * touching: a minus, a triangle or an opening parenthesis before the figure,
 * a closing one after it, and one space either way.
 */
const MARK_BEFORE_FIGURE = new RegExp(`(?:${MINUS}|${TRIANGLE}|[${OPEN_PARENS}])?\\s?$`, 'u');
const MARK_AFTER_FIGURE = new RegExp(`^[${CLOSE_PARENS}]?\\s?`, 'u');
const SIGN_LAST = /\p{Sc}$/u;
const SIGN_FIRST = /^\p{Sc}/u;
const SPACE = /\s/u;
/**
 * A word of its own after a figure: the Tax of Total 1280 Tax ¥116, past a
 * space, a run of marks or a percent figure, its sign plain or fullwidth
 * (Total 9, Tax $1.00; Total 12 ... Tax $0.96; Total 120 8% Tax $9.60; 合計
 * 1280 10％ 内税 ¥116), or past the letters of a currency printed after the
 * figure (合計 980円 内税 ¥72). A unit glued to the figure with only money
 * after it (500ml ¥151, 10m -$10.00) is no word of its own.
 */
const WORD_AFTER = /^(?:\p{L}*\s|[^\s\d\p{L}\p{Sc}])(?:[^\d\p{L}\p{Sc}]|\d+(?:[.,]\d+)?\s?[%％])*\p{L}/u;
/** One half of a time: the 14 and the 32 of 14:32. */
const CLOCK_BEFORE = /\d:$/u;
const CLOCK_AFTER = /^:\d/u;
/** One middle dot, at the start of the line or after a space, right before a figure. */
const MIDDLE_DOT_BEFORE = /(?:^|\s)\u00B7$/u;

/** What a credit mark on the total is worth: typography, never a word. */
const CREDIT_MARK_GRADE = 0.5;
/** The total printed both marked and unmarked, which leaves it a purchase. */
const TWINNED_MARK_GRADE = 0.3;

/** How sure a negative mark is: one only a negative figure prints, or one a purchase's own total prints as well. */
type CreditMark = 'clear' | 'doubtful';

interface AmountCandidate {
  value: number;
  token: string;
  /**
   * Read in the strongest tier: on a line that prints a currency mark, and
   * neither a count beside the money there nor half of a time.
   */
  besideCurrency: boolean;
  /**
   * On a line that prints a currency mark, counts and the halves of a time
   * included: what makes a figure a copy of a total read as money.
   */
  printedBesideCurrency: boolean;
  /** Printed with a negative mark on this figure itself. */
  credit: boolean;
  /**
   * That mark is one a purchase prints its own total with as well: a dash that
   * joins a label to its figure (รวม-฿100.00), or parentheses that hold the
   * receipt's code or a space (Total (64.79 USD), Total ( $16.04 )). A total
   * printed so on any of its lines is asked about.
   */
  doubtful: boolean;
  /**
   * Inside parentheses that hold a word as well as the figure, (Reg $15.00):
   * a regular price, a balance or a saving beside the total. It prices no
   * line, and is never the total while its tier holds a figure printed on its
   * own.
   */
  aside: boolean;
  /**
   * A whole number printed bare beside money on its line: a count, a size or
   * a code (the 24 of Pack of 24 $5.00). Money in labelled parentheses counts
   * where the number stands after it and the receipt prints money elsewhere
   * outside any ((IVA 5% €9,24) Points 1847), unless a figure on another line,
   * beside a sign or written like money, negative or not, or all of those above
   * beside one, with that money or without it, come to the number: a tax and
   * then the total (Total (tax $3.68) 46).
   */
  count: boolean;
  /**
   * A count printed where a total stands: followed on its line by a word of
   * its own (Total 1280 Tax ¥116, Total 9, Tax $1.00, 合計 980円 内税 ¥72),
   * or printed after the line's money (Tax $1.00 Total 9), labelled
   * parentheses included. A count of what a
   * price buys stands before the price (Pack of 24 $5.00, 緑茶 500ml ¥151).
   */
  mayBeTotal: boolean;
  /** One half of a time, the 14 or the 32 of 14:32. */
  clock: boolean;
  /**
   * Led by one middle dot glued to it (·538), which is what a recogniser
   * returns for the yen sign of a price column, and what a list's bullet is.
   */
  dotted: boolean;
  /** The line it is printed on, counting from the first. */
  row: number;
  /**
   * Its place in reading order, line by line and left to right along a line:
   * what tells a figure printed after another from one printed before it.
   */
  at: number;
}

/** A figure as its line prints it, before the line's money settles what it is. */
interface PrintedFigure {
  candidate: Omit<AmountCandidate, 'at'>;
  start: number;
  end: number;
}

/** A figure's digits and its place on its line: all a currency sign is read against. */
type PlacedFigure = Pick<PrintedFigure, 'start' | 'end'> & { candidate: Pick<AmountCandidate, 'token'> };

/**
 * Which side of each figure on a line a currency sign touches, and the pairs
 * of neighbours one sign touches alike, by their places on the line.
 */
interface SignedSides {
  before: boolean[];
  after: boolean[];
  shared: [first: number, second: number][];
}

interface AmountReading {
  amount: number;
  confidence: number;
  /** Why `confidence` sits under the tier's, when it does. */
  demotion?: 'tender' | 'aside' | 'count' | 'discount' | 'unmarked';
  direction: 'credit' | 'debit';
  directionConfidence: number;
}

/**
 * The date read, and every other date the receipt writes whole, come out of
 * the text before the amounts are read: the 2026 of 15/01/2026 is larger than
 * most totals, and a return-by date or the day a card was charged is no money
 * either. A date read across a line break leaves the break where it was, so
 * the line after it is not read as part of the line before.
 */
export function parseReceiptOcrText(printed: string): ParsedReceiptText {
  const text = printed.replace(BIDI_CONTROL, '');
  const { currency, confidence: currencyConfidence, marker } = readCurrency(text);
  const { date, confidence: dateConfidence, matched, others } = readDate(text, marker);

  const withoutDate = [matched, ...others]
    .filter(run => run !== '')
    .reduce((rest, run) => rest.split(run).join(run.includes('\n') ? '\n' : ' '), text);
  const lines = withoutDate.split('\n').map(line => line.trim()).filter(line => line.length > 0);

  const {
    amount,
    confidence: amountConfidence,
    demotion,
    direction,
    directionConfidence,
  } = readAmount(lines, marker);

  const merchant =
    text.split('\n').map(line => line.trim()).find(line => line.length > 0) ?? 'Unknown Merchant';

  const confidence =
    amountConfidence * AMOUNT_WEIGHT +
    dateConfidence * DATE_WEIGHT +
    currencyConfidence * CURRENCY_WEIGHT;

  return {
    date,
    amount,
    currency,
    merchant,
    amountConfidence: Math.round(amountConfidence * 100) / 100,
    ...(demotion ? { amountDemotion: demotion } : {}),
    direction,
    directionConfidence: Math.round(directionConfidence * 100) / 100,
    dateConfidence: Math.round(dateConfidence * 100) / 100,
    confidence: Math.round(confidence * 100) / 100,
  };
}

/**
 * The purchase date, plus the text it was read from so the caller can keep its
 * digits out of the amount hunt.
 */
interface DateReading {
  date: Date;
  confidence: number;
  /** The text the date was read from. */
  matched: string;
  /** Every other date the receipt writes whole, as printed. */
  others: string[];
}

/** A run of numbers a date can be made of, and where it stands in the text. */
interface DatedRun {
  date: Date;
  confidence: number;
  matched: string;
  /** Written whole: two short numbers and a year on one mark printed twice. */
  whole: boolean;
  start: number;
  end: number;
}

/**
 * A run not written whole gives way to a date written whole that starts inside
 * it: the 8 of 8円 27-07-2025 and the day and month after it make a date too,
 * and the date is the one printed whole. So does a year beside what may be a
 * price (`YEAR_BESIDE_A_PRICE`) after a word on its line, to any other date
 * printed year first or whole: Ref 2025 1.10 is a code and its price. One that
 * opens its line is the receipt's date (2026 1.15) as much as one printed year
 * first on one mark is, and the first of those is read, since a date printed
 * after it may be the day a member joined or a best before.
 */
function readDate(text: string, marker: string): DateReading {
  const yearFirst: (Omit<DatedRun, 'whole' | 'start' | 'end'> & { opensLine: boolean })[] = [];
  for (const match of text.matchAll(YEAR_FIRST_DATE)) {
    const date = toDate(Number(match[2]), Number(match[3]), Number(match[4]));
    if (date) {
      const confidence = YEAR_BESIDE_A_PRICE.test(match[1]) ? YEAR_BESIDE_A_PRICE_GRADE : 0.9;
      const start = match.index + match[0].length - match[1].length;
      const opensLine = text.slice(text.lastIndexOf('\n', start - 1) + 1, start).trim() === '';
      yearFirst.push({ date, confidence, matched: match[1], opensLine });
    }
  }
  const runs = yearLastRuns(text, marker);
  const writtenWhole = (except?: DatedRun) =>
    runs.filter(run => run.whole && run !== except && !run.matched.includes('\n')).map(run => run.matched);
  if (yearFirst.length > 0) {
    const own = yearFirst.find(run => run.opensLine || run.confidence > YEAR_BESIDE_A_PRICE_GRADE);
    const read = own ?? runs.find(run => run.whole) ?? yearFirst[0];
    return {
      date: read.date,
      confidence: read.confidence,
      matched: read.matched,
      others: [...yearFirst.map(run => run.matched), ...writtenWhole()].filter(printed => printed !== read.matched),
    };
  }

  const first = runs.at(0);
  const read = first && !first.whole ? (runs.find(run => run.whole && run.start < first.end) ?? first) : first;
  if (!read) {
    return { date: new Date(), confidence: 0, matched: '', others: [] };
  }
  return { date: read.date, confidence: read.confidence, matched: read.matched, others: writtenWhole(read) };
}

/**
 * Every run of two short numbers and a year that a date can be made of, in
 * the order printed. The search starts again just after each run's first
 * number: the 13 of Milch 2 € 13 24.07.24 starts a run no date can be made of
 * (13 24.07), and the date printed after it starts inside that run.
 */
function yearLastRuns(text: string, marker: string): DatedRun[] {
  const dayFirst = devicePrefersDayFirst();
  const signed = signedFigures(text, marker);
  const printed = printedAmounts(text, signed);
  const pattern = new RegExp(YEAR_LAST_DATE.source, YEAR_LAST_DATE.flags);
  const runs: DatedRun[] = [];
  for (let match = pattern.exec(text); match; match = pattern.exec(text)) {
    const { run, first: firstDigits, second: secondDigits, year: yearDigits, join } = match.groups as Record<
      'run' | 'first' | 'second' | 'year',
      string
    > & { join?: string };
    const start = match.index + match[0].length - run.length;
    const end = start + run.length;
    pattern.lastIndex = start + firstDigits.length;
    const whole = WHOLE_DATE_RUN.test(run);
    if (run.includes('\n') && (!whole || RUNS_ON_AS_A_FIGURE.test(text.slice(end)))) {
      continue;
    }
    if (takesInMoney({ start, end, whole, parens: ANY_PARENS.test(run) }, signed, printed)) {
      continue;
    }
    const first = Number(firstDigits);
    const second = Number(secondDigits);

    const ambiguous = first <= 12 && second <= 12;
    const readDayFirst = first > 12 || (ambiguous && dayFirst);
    const year = fullYear(yearDigits);
    const [month, day] = readDayFirst ? [second, first] : [first, second];
    let date = toDate(year, month, day);
    let confidence = (yearDigits.length === 4 ? 0.9 : 0.5) * (ambiguous ? 0.6 : 1);
    if (!date && liesAhead(year, month, day)) {
      if (ambiguous) {
        date = toDate(year, day, month);
      } else if (whole && yearDigits.length === 2 && first > 12) {
        date = toDate(2000 + first, second, Number(yearDigits));
        confidence = YEAR_FIRST_GUESS_GRADE;
      }
    }
    if (!date) {
      continue;
    }

    const matched = join === undefined ? run : text.slice(figureStart(text, start), end);
    runs.push({ date, confidence, matched, whole, start, end });
  }
  return runs;
}

/** Where the figure that ends just before `at` starts. */
function figureStart(text: string, at: number): number {
  let start = at;
  while (start > 0 && FIGURE_CHARACTER.test(text[start - 1])) {
    start--;
  }
  return start;
}

/** A figure a currency sign or the receipt's code touches, by its place in the text. */
interface SignedFigure {
  start: number;
  end: number;
  /** The sign stands before the figure ($ 27.01), not after it (10,20 €). */
  signBefore: boolean;
  value: number;
}

/**
 * Every figure the receipt prints as money by touching it with a currency
 * sign or with the code its currency was read from, glued or one space away,
 * as the amount hunt reads them (signedSides).
 */
function signedFigures(text: string, marker: string): SignedFigure[] {
  const found: SignedFigure[] = [];
  let offset = 0;
  for (const line of text.split('\n')) {
    const figures: PlacedFigure[] = [...line.matchAll(NUMBER_TOKEN)].map(match => ({
      candidate: { token: match[0] },
      start: match.index,
      end: match.index + match[0].length,
    }));
    const sides = signedSides(line, figures, marker);
    for (const [index, { candidate, start, end }] of figures.entries()) {
      if (sides.before[index] || sides.after[index]) {
        found.push({
          start: offset + start,
          end: offset + end,
          signBefore: sides.before[index],
          value: toAmount(candidate.token) ?? 0,
        });
      }
    }
    offset += line.length + 1;
  }
  return found;
}

/**
 * Whether a run would take a figure printed as money into a date. A price is
 * no part of a date: not where the run cuts it (the 10 of 5,10 10,20 €, the
 * 27.01 of $ 27.01 01 13 25 where the run ends in the next number), nor where
 * the run holds it whole behind its sign. A run written whole as a date is
 * one whatever touches it (€ 15.01.26, 15.01.26 €), and a figure the run
 * holds whole before the sign after it is left to the run: barring that one
 * too reads an item above a discount that only a run through it kept out of
 * the amount hunt (ADR 0189). It is money all the same where the run holds a
 * parenthesis too, as a count before a total does (Summe (2) 12,10 €), and the
 * rest of the receipt leaves it the total (`isTotalByTheRest`).
 */
function takesInMoney(
  { start, end, whole, parens }: { start: number; end: number; whole: boolean; parens: boolean },
  signed: SignedFigure[],
  printed: PrintedNumber[],
): boolean {
  return signed.some(figure => {
    if (figure.end <= start || figure.start >= end) {
      return false;
    }
    const held = figure.start >= start && figure.end <= end;
    const isTotal = parens && isTotalByTheRest(figure.value, { start, end }, printed);
    return !(held && (whole || (!figure.signBefore && !isTotal)));
  });
}

/** A number the receipt prints, by its place in the text. */
interface PrintedNumber {
  start: number;
  value: number;
  /** Touched by a sign or the receipt's code, or written like money. */
  isMoney: boolean;
}

/** Every number that may be an amount: money, or a plain whole number that is no half of a time. */
function printedAmounts(text: string, signed: SignedFigure[]): PrintedNumber[] {
  const touched = new Set(signed.map(figure => figure.start));
  return [...text.matchAll(NUMBER_TOKEN)].flatMap(match => {
    const token = match[0];
    const isMoney = touched.has(match.index) || (isMoneyShaped(token) && !SHORT_GROUP_INSIDE.test(token));
    const clock = CLOCK_BEFORE.test(text.slice(0, match.index)) || CLOCK_AFTER.test(text.slice(endOf(match)));
    return isMoney || (isPlainNumber(token) && !clock) ? [{ start: match.index, value: toAmount(token) ?? 0, isMoney }] : [];
  });
}

/**
 * Whether the numbers printed outside a run leave the price inside it the
 * receipt's total. All the money after it repeats it: another figure there may
 * be the total, and this one an item above it (Kaffee (2) 12,10 €, Rabatt 2,10,
 * Summe 10,00) or half of the cash. All the money before it comes to it, as
 * items do: else this one may be a balance or a regular price under the total
 * (Total 5,00 € over Saldo (3) 11,20 €), or the total printed again after its
 * cash and change (Brutto (7%) 10,00 €), which kept as money would leave the
 * cash the reading. Where no money is printed before it, no plain number is printed at all, since that
 * may be the total too (Total 5).
 */
function isTotalByTheRest(price: number, run: { start: number; end: number }, printed: PrintedNumber[]): boolean {
  const others = printed.filter(({ start }) => start < run.start || start >= run.end);
  const same = (value: number) => Math.abs(value - price) <= TENDER_SUM_TOLERANCE;
  if (others.some(({ start, value, isMoney }) => isMoney && start >= run.end && !same(value))) {
    return false;
  }
  const before = others.filter(({ start, isMoney }) => isMoney && start < run.start).map(({ value }) => value);
  return before.length > 0
    ? same(before.reduce((sum, value) => sum + value, 0))
    : others.every(({ isMoney }) => isMoney);
}

/** `month` is 1-12 here, as it is written on a receipt. */
function toDate(year: number, month: number, day: number): Date | undefined {
  const date = localDateFromParts(year, month - 1, day);
  if (!date) {
    return undefined;
  }
  if (date.getTime() > Date.now() + DAY_MS) {
    return undefined;
  }
  return date;
}

/** Whether these parts make a real day that nothing can have been bought on yet. */
function liesAhead(year: number, month: number, day: number): boolean {
  const date = localDateFromParts(year, month - 1, day);
  return !!date && date.getTime() > Date.now() + DAY_MS;
}

/** A two-digit year on a receipt is this century: 26 is 2026, not 1926. */
function fullYear(digits: string): number {
  return digits.length === 4 ? Number(digits) : 2000 + Number(digits);
}

/**
 * Whether this device writes the day before the month, asked of Intl rather
 * than assumed: 03/04 is the 3rd of April to most of the world and the 4th of
 * March in the US, and the receipt does not say which it meant.
 */
function devicePrefersDayFirst(): boolean {
  try {
    const parts = new Intl.DateTimeFormat(undefined, {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    }).formatToParts(new Date());
    const day = parts.findIndex(part => part.type === 'day');
    const month = parts.findIndex(part => part.type === 'month');
    return day !== -1 && month !== -1 && day < month;
  } catch {
    return false;
  }
}

/**
 * The currency, plus the marker it was recognized by so the amount hunt can see
 * which lines the receipt itself treats as money.
 */
function readCurrency(text: string): { currency: string; confidence: number; marker: string } {
  const codes = new Set(currencyCodes());
  for (const pattern of ISO_CODE_BESIDE_AMOUNT) {
    for (const match of text.matchAll(pattern)) {
      if (codes.has(match[1])) {
        return { currency: match[1], confidence: 1, marker: match[1] };
      }
    }
  }

  let found: { sign: string; code: string; at: number } | undefined;
  for (const [sign, code] of currencySigns()) {
    const at = text.indexOf(sign);
    if (at === -1 || (found && at >= found.at)) {
      continue;
    }
    found = { sign, code, at };
  }

  return found
    ? { currency: found.code, confidence: 0.7, marker: found.sign }
    : { currency: '', confidence: 0, marker: '' };
}

let cachedCurrencyCodes: string[] | undefined;

/**
 * Every currency this platform knows about. Without it there is no way to tell
 * a currency code from any other three-letter word, so the parser reports no
 * currency rather than guessing one.
 */
function currencyCodes(): string[] {
  if (!cachedCurrencyCodes) {
    cachedCurrencyCodes =
      typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('currency') : [];
  }
  return cachedCurrencyCodes;
}

let cachedCurrencySigns: Map<string, string> | undefined;

/**
 * Currency signs the platform can name, ₩ → KRW and so on, derived from its own
 * ICU data instead of typed out — a hand-written table only ever covers the
 * currencies someone remembered.
 *
 * Only signs that name exactly one currency are kept, and the fuller `symbol`
 * spelling is preferred over `narrowSymbol` so that $ stays USD instead of
 * being claimed by every other peso. Signs made only of letters are dropped
 * (ICU offers "L" for HNL and "R" for ZAR): single letters match half the words
 * on a receipt.
 */
function currencySigns(): Map<string, string> {
  if (!cachedCurrencySigns) {
    const signs = uniqueSignsFor('symbol');
    for (const [sign, code] of uniqueSignsFor('narrowSymbol')) {
      if (!signs.has(sign)) {
        signs.set(sign, code);
      }
    }
    cachedCurrencySigns = signs;
  }
  return cachedCurrencySigns;
}

function uniqueSignsFor(display: 'symbol' | 'narrowSymbol'): Map<string, string> {
  const claims = new Map<string, Set<string>>();
  for (const code of currencyCodes()) {
    const sign = signFor(code, display);
    if (!sign || sign === code || !CURRENCY_SIGN.test(sign)) {
      continue;
    }
    const claimed = claims.get(sign) ?? new Set<string>();
    claimed.add(code);
    claims.set(sign, claimed);
  }

  const unique = new Map<string, string>();
  for (const [sign, claimed] of claims) {
    if (claimed.size === 1) {
      unique.set(sign, [...claimed][0]);
    }
  }
  return unique;
}

function signFor(code: string, display: 'symbol' | 'narrowSymbol'): string {
  try {
    return new Intl.NumberFormat('en', { style: 'currency', currency: code, currencyDisplay: display })
      .formatToParts(0)
      .filter(part => part.type === 'currency')
      .map(part => part.value)
      .join('');
  } catch {
    return '';
  }
}

/**
 * Confidence multiplier when the winning figure was demoted: as cash tendered,
 * past a figure printed as a labelled aside, under a larger count, as the
 * total a discount leaves, or beside a larger figure printed with no
 * currency mark.
 */
export const DEMOTION_FACTOR = 0.75;
/** "x + y ≈ M" tolerance: half a cent absorbs float noise, integers must match exactly. */
const TENDER_SUM_TOLERANCE = 0.005;

/** Round the way handed-over cash is: a whole amount divisible by 5. */
function isTenderShaped(value: number): boolean {
  return Number.isInteger(value) && value % 5 === 0;
}

/**
 * The candidate the tier's pick was change FOR, when the pick looks like cash
 * tendered: M is tender-shaped and two other figures satisfy x + y ≈ M with
 * x ≥ y — the printed total plus the change line. They are the tier's other
 * figures, labelled asides included (the tier's pick is its largest figure
 * that is not one), and a whole number printed bare and read as a count, as
 * either figure, where it stands on the pick's own line (合計 538 ¥1,000
 * ¥462) or where a total stands (Total 12 Tax $0.96, or Tax $0.96 Total 12,
 * over Cash $20.00 and Change $8.00; Cash $20.00 Change 8). A count of what a
 * price buys, on another line, stays out (Item 3 $2.00 over Total $5.00).
 * Among matching pairs the largest x wins.
 *
 * Where the pair is printed settles what the sum alone cannot. Change is
 * printed after the cash it was given for, and the total before it, so a pair
 * the pick stands between is a total and its change, and the one printed
 * before the pick is the total, whichever of the two is larger (Total $4.00
 * over Cash $20.00 and Change $16.00). A subtotal and its tax are printed
 * together, both before the total they make or both after it, so where the
 * largest x is itself tender-shaped ({450, 50, 500} — a taxed total is
 * indistinguishable from a tendered note) and its pair sits wholly on one side
 * of the pick, the demotion stands down and the pick holds; only a pair the
 * pick stands between reads as cash there (Total $15.00, Cash $20.00, Change
 * $5.00). The reading moves to the figure printed before the pick only where
 * `movable` holds, which is where no other copy of the pick is printed
 * negative, and that figure is printed unmarked. The pick's own mark does not
 * hold it back: cash handed over is printed negative as often as a refund
 * (Total $5.00, Cash -$20.00, Change $15.00).
 *
 * Where no such pair adds up at all, the total or the change may be printed
 * with no currency mark, on a line the receipt does not mark as money (Total
 * 9 over Cash $10 and Change $1; CASH $20.00 over CHANGE DUE 0.82). `unmarked`
 * holds those figures, and a count on another line stands with them. One of
 * them pairs with one of the tier's own figures only where the pick stands
 * between the two, as cash stands between a total and its change, and the
 * one printed before the pick is read. Where none of the tier's own pairs so,
 * two such figures with no mark do, only across the pick: the total above the
 * cash and the change below it, both bare (Total 12 $0.96, Cash $20.00, Change
 * 8). There a pick the receipt prints twice as money is no cash but an item and
 * its total. A count and the price it counts are printed together, on one side
 * of the pick, and never pair (Item 3 $2.00 over Total $5.00). Vocabulary-free
 * on purpose: this reads arithmetic and position, not words.
 */
function tenderedDemotion(
  pick: AmountCandidate,
  tier: AmountCandidate[],
  counts: AmountCandidate[],
  unmarked: AmountCandidate[],
  movable: boolean,
): AmountCandidate | undefined {
  if (!isTenderShaped(pick.value)) return undefined;
  const rest = tier.filter(c => c !== pick);
  const pairable = [...rest, ...counts.filter(c => c.row === pick.row || c.mayBeTotal)];
  const pairs: [x: AmountCandidate, y: AmountCandidate][] = [];
  let bestX: AmountCandidate | undefined;
  for (const x of pairable) {
    for (const y of pairable) {
      if (x === y || y.value > x.value) continue;
      if (Math.abs(x.value + y.value - pick.value) > TENDER_SUM_TOLERANCE) continue;
      pairs.push([x, y]);
      if (!bestX || x.value > bestX.value) bestX = x;
    }
  }
  if (!bestX) {
    if (!movable) return undefined;
    const printedBefore = (some: AmountCandidate[], others: AmountCandidate[]) =>
      some
        .flatMap(one =>
          others
            .filter(
              other =>
                Math.abs(one.value + other.value - pick.value) <= TENDER_SUM_TOLERANCE &&
                one.at < pick.at !== other.at < pick.at,
            )
            .map(other => (one.at < pick.at ? one : other)),
        )
        .filter(c => !isNegative(c));
    const repeated = rest.some(c => Math.abs(c.value - pick.value) <= TENDER_SUM_TOLERANCE);
    const bare = repeated ? [] : [...unmarked, ...counts];
    return (
      largestOf(printedBefore(rest, [...unmarked, ...counts.filter(c => !pairable.includes(c))])) ??
      largestOf(printedBefore(bare, bare)) ??
      dottedTotal(pick, rest, bare)
    );
  }
  const largestX = bestX.value;
  const ofLargestX = pairs.filter(([x]) => Math.abs(x.value - largestX) <= TENDER_SUM_TOLERANCE);
  const around = ofLargestX.filter(([x, y]) => x.at < pick.at !== y.at < pick.at);
  const printedBefore = movable
    ? largestOf(around.map(([x, y]) => (x.at < pick.at ? x : y)).filter(c => !isNegative(c)))
    : undefined;
  if (!isTenderShaped(largestX)) {
    const printedAfter = ofLargestX.some(([x, y]) => x.at > pick.at && y.at > pick.at);
    return printedAfter ? bestX : (printedBefore ?? bestX);
  }
  return around.length === ofLargestX.length ? printedBefore : undefined;
}

/**
 * The total of a receipt whose price column was read apart from its labels,
 * each currency sign of it a middle dot (·538 under Cash ¥1,000 and Change
 * ¥462). A middle dot is a bullet or a leader as often as a sign, so it is
 * taken for one only by the cash: the largest figure one leads is what the
 * cash less the change printed after it leaves.
 */
function dottedTotal(
  cash: AmountCandidate,
  marked: AmountCandidate[],
  bare: AmountCandidate[],
): AmountCandidate | undefined {
  const largest = largestOf(bare.filter(c => c.dotted));
  const works =
    largest !== undefined &&
    marked.some(
      change =>
        change.at > cash.at &&
        !isNegative(change) &&
        !change.aside &&
        Math.abs(largest.value + change.value - cash.value) <= TENDER_SUM_TOLERANCE,
    );
  return works ? largest : undefined;
}

/**
 * The total a discount leaves, when the tier's pick is the figure the
 * discount was taken from: an item or a subtotal printed above a coupon, a
 * gift card, a deposit or points, which is larger than the total under it
 * and so wins on size. A discount is a figure printed negative, by a minus,
 * a triangle or accounting parentheses, and what it leaves is printed after
 * it: the pick less the discount is another figure of the tier, printed
 * unmarked after the pick (Item $3.00, Coupon -$1.00, Total $2.00), or is
 * that figure once one more, printed after the pick, is added back, a tax
 * under the discount or a second item (Subtotal $5.30, Coupon -$1.00, Tax
 * $0.34, Total $4.64). Where nothing fits the pick alone, the figures printed
 * above it are added to it first: the pick may be the dearest of several items
 * and not the first (Bread $1.10, Milk $4.80, Coupon -$1.50, Total $4.40).
 * The figure left is read; where several fit, the largest. The discount is
 * printed after the pick, never before it: a refund's total printed negative
 * above its cash is no discount on the cash. A mark in doubt
 * (`AmountCandidate.doubtful`) makes a figure a discount, and leaves it an
 * item or a total as well: รวม-฿58.00 under ฿67.00 less ฿9.00 is the total.
 *
 * The reading moves only where `movable` holds; where it does not, the pick
 * is kept and still graded under the bar, since the sum says it may not be
 * the total. Vocabulary-free on purpose: no label is read, so a saving
 * printed with no mark of its own (You saved $1.00) is not seen by the sum.
 */
function discountDemotion(
  pick: AmountCandidate,
  tier: AmountCandidate[],
  movable: boolean,
): AmountCandidate | undefined {
  if (isNegative(pick) || pick.aside) return undefined;
  const after = tier.filter(c => c.at > pick.at);
  const discounts = after.filter(c => c.credit);
  const unmarked = after.filter(c => !isNegative(c) && !c.aside);
  const adds = (sum: number, to: AmountCandidate) => Math.abs(sum - to.value) <= TENDER_SUM_TOLERANCE;
  const leftOf = (whole: number) =>
    discounts.flatMap(discount => {
      const less = whole - discount.value;
      const direct = unmarked.filter(total => adds(less, total));
      if (direct.length > 0) return direct;
      return unmarked.flatMap(added =>
        unmarked.filter(
          total =>
            total !== added &&
            total.at > discount.at &&
            total.at > added.at &&
            adds(less + added.value, total),
        ),
      );
    });
  const above = tier
    .filter(c => c.at < pick.at && !isNegative(c) && !c.aside)
    .reduce((sum, c) => sum + c.value, 0);
  const total =
    largestOf(leftOf(pick.value)) ?? (above > 0 ? largestOf(leftOf(pick.value + above)) : undefined);
  if (total) return movable ? total : pick;
  return undefined;
}

/**
 * A total printed with no currency mark on a receipt whose other lines print
 * one: a figure written like money, on a line the receipt does not mark as
 * money, larger than every figure it does (Eggs $10.86, Tax $0.87, Total
 * 11.73). The marked figures outrank it by their tier, so the largest of them,
 * an item, the subtotal or the tax, would be read with nothing to say the
 * receipt prints a larger one. Nothing in the print tells such a total from a
 * points balance or a running count written the same way (Total $12.50,
 * Points balance 1,847), so the reading is graded under the bar either way.
 *
 * It moves to the unmarked figure only where a sum backs it: one of the
 * tier's figures and one more figure of money, marked or written like it, add
 * up to it, as a subtotal and its tax, or two items, make a total. And only
 * where `movable` holds and the figure is printed unmarked, as every reading
 * moved on position is. Otherwise the pick is kept. `passedMark` says that a
 * larger figure carries a mark in doubt, which may be a refund's own total
 * passed over (Tax ฿5.67, รวม-56.72), and has the type asked about.
 *
 * Three figures written like money are no such total. One that carries
 * another mark than the pick does: a balance in accounting parentheses under
 * an unmarked total is no rival to it. A mark in doubt
 * (`AmountCandidate.doubtful`) is no mark here: a dash that joins a total to
 * its label leaves it the total (Coffee ฿45.00, Cake ฿55.00, รวม-100.00). One
 * with a short group in its middle (Lot 13.01.31), which is a date or a code:
 * money has one decimal mark, after groups of three. And cash: a round figure that a marked figure printed
 * before it and a figure printed after it add up to is the cash between a
 * total and its change (Total $49.03, Cash 50.00, Change $0.97), and the
 * total beside the mark is the total. Vocabulary-free on purpose: no label is
 * read, so a whole number printed bare (合計 980 over 内税 ¥72), which a store
 * or receipt number looks the same as, is not seen.
 */
function unmarkedTotal(
  pick: AmountCandidate,
  tier: AmountCandidate[],
  candidates: AmountCandidate[],
  movable: boolean,
): { read: AmountCandidate | undefined; passedMark: boolean } | undefined {
  const top = Math.max(...tier.map(c => c.value));
  const money = candidates.filter(
    c => !c.aside && !c.clock && !c.count && !isNegative(c) && (c.besideCurrency || isMoneyShaped(c.token)),
  );
  const parts = tier.filter(c => !c.aside && !isNegative(c));
  /** The pairs, one of the tier's figures and one more of money, that add up to this figure. */
  const sumsTo = (total: AmountCandidate): [part: AmountCandidate, added: AmountCandidate][] =>
    parts.flatMap(part =>
      money
        .filter(
          added =>
            added !== total &&
            added !== part &&
            Math.abs(part.value + added.value - total.value) <= TENDER_SUM_TOLERANCE,
        )
        .map((added): [AmountCandidate, AmountCandidate] => [part, added]),
    );
  const isCash = (figure: AmountCandidate) =>
    isTenderShaped(figure.value) &&
    sumsTo(figure).some(([part, added]) => part.at < figure.at !== added.at < figure.at);
  const larger = candidates.filter(
    c =>
      !c.printedBesideCurrency &&
      !c.aside &&
      !c.clock &&
      isMoneyShaped(c.token) &&
      !SHORT_GROUP_INSIDE.test(c.token) &&
      c.value > top + TENDER_SUM_TOLERANCE &&
      isNegative(c) === isNegative(pick) &&
      !isCash(c),
  );
  if (larger.length === 0) {
    return undefined;
  }
  const read = movable
    ? largestOf(larger.filter(total => !isNegative(total) && sumsTo(total).length > 0))
    : undefined;
  return { read, passedMark: larger.some(c => c.credit) };
}

/** Where a printed number ends on its line. */
function endOf(match: RegExpExecArray): number {
  return match.index + match[0].length;
}

/** Every figure on a line grouped with plain spaces that accounting parentheses hold whole. */
function groupedInParens(line: string, marker: string): RegExpExecArray[] {
  return [...line.matchAll(GROUPED_BY_SPACES)].filter(match =>
    accountingParens(line.slice(0, match.index), match[0], line.slice(endOf(match)), marker) !== undefined,
  );
}

/**
 * Whether a figure grouped with plain spaces in accounting parentheses, at the
 * row and the place it is printed at, is one figure by what the receipt prints
 * as money outside them. (2 150,00 €) may be a count and a price as well, and
 * what two or more at 150.00 come to is always less than the 2,150 the two make
 * read as one, so a total under that figure tells the two prints apart. A
 * figure is one where some other that is neither negative nor a labelled aside
 * is as large, or where those printed before it, negative or not, come to it
 * and no figure that is not negative is printed after it, as a refund's items
 * come to its total. A figure after it may be the total, and the one in
 * parentheses the subtotal or the regular price it was reduced from (Table
 * 600.00, Chair 450.00, Regular (1 050,00 €), Total 990.00). That they come to
 * more says nothing: a total and its items do over a balance (Tea 600.00, Cake
 * 500.00, Total 1,100.00, Balance (2 050,00 €)), and where one of them is what
 * the others come to, it is that total. Where every other is negative, or none
 * is printed, nothing says it is two but its last group printed again: a count
 * of one before its price (Hotel (1 250,00 €) over VISA -250.00). A mark a
 * purchase's own total prints as well does not make a figure negative here.
 * Outside figures are those a sign or the code touches and those written like
 * money. One of the second kind that is larger, with no mark of its own, says
 * it is two: the figure in parentheses would outrank it by its mark alone (Tea
 * (2 150 KRW) 300, Cake 9,200, Total 9,500).
 */
function isOneFigure(
  lines: string[],
  marker: string,
): (value: number, lastGroup: number, row: number, at: number) => boolean {
  let opening = '';
  const outside = lines.flatMap((line, row) => {
    const opened = opening;
    opening = UNCLOSED_OPEN.exec(line)?.[0] ?? '';
    const grouped = groupedInParens(line, marker);
    const figures: PlacedFigure[] = [...line.matchAll(NUMBER_TOKEN)].map(match => ({
      candidate: { token: match[0] },
      start: match.index,
      end: endOf(match),
    }));
    const { before, after } = signedSides(line, figures, marker);
    return figures.flatMap(({ candidate: { token }, start, end }, index) => {
      const marked = before[index] || after[index];
      if (!(marked || isMoneyShaped(token)) || grouped.some(whole => start >= whole.index && start < endOf(whole))) {
        return [];
      }
      const negative = creditMark(line.slice(0, start), token, line.slice(end), marker) === 'clear';
      const aside = !negative && isAside(line.slice(0, start), line.slice(end), marker, opened);
      return [{ row, start, value: toAmount(token) ?? 0, marked, negative, aside }];
    });
  });
  const positive = outside.filter(figure => !figure.negative);
  return (value, lastGroup, row, at) => {
    const same = (one: number, other: number) => Math.abs(one - other) <= TENDER_SUM_TOLERANCE;
    if (positive.some(figure => !figure.marked && figure.value > value + TENDER_SUM_TOLERANCE)) {
      return false;
    }
    const before = outside
      .filter(figure => figure.row < row || (figure.row === row && figure.start < at))
      .map(figure => figure.value);
    const sum = before.reduce((total, figure) => total + figure, 0);
    const holdsTotal = same(sum, 2 * Math.max(0, ...before));
    const isLast = !positive.some(figure => figure.row > row || (figure.row === row && figure.start > at));
    return (
      (positive.length === 0 && !outside.some(figure => same(figure.value, lastGroup))) ||
      (isLast && !holdsTotal && same(value, sum)) ||
      positive.some(figure => !figure.aside && value <= figure.value + TENDER_SUM_TOLERANCE)
    );
  };
}

/**
 * The numbers a line prints, left to right: each run of digits NUMBER_TOKEN
 * holds together, and one grouped with plain spaces where accounting
 * parentheses hold it whole, in place of the runs it is made of. With neither
 * a sign, the receipt's code nor cents, (2 500) stays two numbers, and so does
 * a figure `isOne` turns down (`isOneFigure`).
 */
function numbersOn(
  line: string,
  marker: string,
  isOne: (value: number, lastGroup: number, at: number) => boolean,
): RegExpExecArray[] {
  const grouped = groupedInParens(line, marker).filter(match =>
    isOne(toAmount(match[0]) ?? 0, toAmount(match[0].slice(match[0].lastIndexOf(' '))) ?? 0, match.index),
  );
  const others = [...line.matchAll(NUMBER_TOKEN)].filter(
    match => !grouped.some(whole => match.index >= whole.index && match.index < endOf(whole)),
  );
  return [...grouped, ...others].sort((a, b) => a.index - b.index);
}

function readAmount(lines: string[], marker: string): AmountReading {
  const printedLines: { figures: PrintedFigure[]; sides: SignedSides }[] = [];
  const oneFigure = isOneFigure(lines, marker);
  let opening = '';
  for (const [row, line] of lines.entries()) {
    const printed = CURRENCY_SIGN.test(line) || (marker !== '' && line.includes(marker));
    const figures: PrintedFigure[] = [];
    for (const match of numbersOn(line, marker, (value, lastGroup, at) => oneFigure(value, lastGroup, row, at))) {
      const value = toAmount(match[0]);
      if (value === undefined || value <= 0) {
        continue;
      }
      const token = match[0];
      const before = line.slice(0, match.index);
      const after = line.slice(match.index + token.length);
      const mark = creditMark(before, token, after, marker);
      const aside = mark !== 'clear' && isAside(before, after, marker, opening);
      const credit = mark !== undefined && !aside;
      const clock = CLOCK_BEFORE.test(before) || CLOCK_AFTER.test(after);
      figures.push({
        candidate: {
          value,
          token,
          besideCurrency: printed && !clock,
          printedBesideCurrency: printed,
          credit,
          doubtful: credit && mark === 'doubtful',
          aside,
          count: false,
          mayBeTotal: WORD_AFTER.test(after),
          clock,
          dotted: MIDDLE_DOT_BEFORE.test(before),
          row,
        },
        start: match.index,
        end: match.index + token.length,
      });
    }
    printedLines.push({ figures, sides: signedSides(line, figures, marker) });
    opening = UNCLOSED_OPEN.exec(line)?.[0] ?? '';
  }

  settleSharedSigns(printedLines);

  const amountsOn = ({ figures, sides }: { figures: PrintedFigure[]; sides: SignedSides }) =>
    figures.filter(
      ({ candidate }, index) =>
        !candidate.aside && (sides.before[index] || sides.after[index] || isMoneyShaped(candidate.token)),
    );
  const moneyOn = (line: { figures: PrintedFigure[]; sides: SignedSides }) =>
    amountsOn(line).filter(({ candidate }) => candidate.besideCurrency);
  const printsMoney = printedLines.some(line => moneyOn(line).length > 0);
  const amounts = printedLines.flatMap(amountsOn).map(({ candidate }) => candidate.value);
  const above: number[] = [];

  const candidates: AmountCandidate[] = [];
  for (const line of printedLines) {
    const { figures, sides } = line;
    const signed = figures.map((_, index) => sides.before[index] || sides.after[index]);
    const money = moneyOn(line);
    const standsAfterAside = (value: number, start: number) => {
      const asides = figures.filter(
        ({ candidate, start: at }, index) => signed[index] && candidate.aside && at < start,
      );
      const inside = asides.reduce((sum, { candidate }) => sum + candidate.value, 0);
      const sums = [above.reduce((sum, figure) => sum + figure, 0), ...amounts];
      const isTotal = sums.some(sum =>
        [sum, sum + inside].some(made => Math.abs(made - value) <= TENDER_SUM_TOLERANCE),
      );
      return asides.length > 0 && !isTotal;
    };
    for (const [index, { candidate, start }] of figures.entries()) {
      const count =
        candidate.besideCurrency &&
        !signed[index] &&
        !candidate.credit &&
        !isMoneyShaped(candidate.token) &&
        (money.length > 0 || (printsMoney && standsAfterAside(candidate.value, start)));
      candidates.push({
        ...candidate,
        besideCurrency: candidate.besideCurrency && !count,
        count,
        mayBeTotal: count && (candidate.mayBeTotal || money.length === 0 || money.some(m => m.start < start)),
        at: candidates.length,
      });
    }
    above.push(...money.map(({ candidate }) => (candidate.credit ? -candidate.value : candidate.value)));
  }

  const tiers = [
    { of: candidates.filter(c => c.besideCurrency), confidence: 0.8 },
    { of: candidates.filter(c => !c.besideCurrency && isMoneyShaped(c.token)), confidence: 0.5 },
    { of: candidates.filter(c => !c.besideCurrency && isPlainNumber(c.token)), confidence: 0.3 },
  ];
  const counts = candidates.filter(c => c.count);

  for (let index = 0; index < tiers.length; index++) {
    const tier = tiers[index];
    const largest = largestOf(tier.of);
    if (!largest) {
      continue;
    }
    const pick = largestOf(tier.of.filter(c => !c.aside)) ?? largest;
    const negativeCopies = candidates.filter(
      c => isNegative(c) && Math.abs(c.value - pick.value) <= TENDER_SUM_TOLERANCE,
    );
    const movable = negativeCopies.length === 0;
    const isNotCopied = negativeCopies.every(c => c === pick);
    const unmarked =
      index === 0
        ? candidates.filter(
            c =>
              !c.printedBesideCurrency &&
              !isNegative(c) &&
              !c.aside &&
              !c.clock &&
              (isMoneyShaped(c.token) || isPlainNumber(c.token)),
          )
        : [];
    const tendered = tenderedDemotion(pick, tier.of, counts, unmarked, isNotCopied);
    const discounted = tendered ? undefined : discountDemotion(pick, tier.of, movable);
    const bare = index === 0 ? unmarkedTotal(pick, tier.of, candidates, movable) : undefined;
    const winner = tendered ?? discounted ?? bare?.read ?? pick;
    const rivals = countsThatMayBeTotal(winner, tier.of, counts);
    const passedAside =
      pick.value < largest.value ||
      (winner.aside && tiers.slice(index + 1).some(weaker => weaker.of.some(c => !c.aside)));
    const demotion = passedAside
      ? 'aside'
      : rivals.length > 0
        ? 'count'
        : tendered
          ? 'tender'
          : discounted
            ? 'discount'
            : bare
              ? 'unmarked'
              : undefined;
    const { direction, directionConfidence } = readDirection(winner, candidates, rivals);
    const besideAside =
      winner.aside ||
      pick.value < largest.value ||
      candidates.some(c => c.aside && Math.abs(c.value - winner.value) <= TENDER_SUM_TOLERANCE);
    const passedCredit = (tendered !== undefined && pick.credit) || !!bare?.passedMark;
    const unasked = direction === 'debit' && directionConfidence === 0;
    return {
      amount: winner.value,
      confidence: demotion ? tier.confidence * DEMOTION_FACTOR : tier.confidence,
      ...(demotion ? { demotion } : {}),
      direction,
      directionConfidence: (besideAside || passedCredit) && unasked ? TWINNED_MARK_GRADE : directionConfidence,
    };
  }

  return { amount: 0, confidence: 0, direction: 'debit', directionConfidence: 0 };
}

/**
 * How this figure itself is printed as a negative, if it is: by a minus or a
 * triangle right before it, or by accounting parentheses around it. The mark
 * is read against the figure, never the line, so `Item-7 Total $12.50` and a
 * `(-$1.00 saved)` beside the total say nothing about the total.
 *
 * Parentheses count around a figure and its currency sign alone, the sign on
 * either side and glued to the figure or one space from it (`opensBefore`,
 * `CLOSES_AFTER`): ($12.50), (US$ 12.50), (16,04 €). The code the receipt's
 * currency was read from stands in a sign's place, (16.04 EUR), (EUR 16.04),
 * and no other code does: (16.04 USD) on a receipt in euros is a note in
 * another currency, an aside. A space may stand against either parenthesis
 * where a sign or that code is inside: ( $16.04 ), ( 16.04 EUR ). With no
 * sign or code inside they count only around a figure written like money, so
 * (12.50) is a credit and the 100 of Points (100) is not. The same typography on a figure that is not
 * a refund reads as one too, and is asked about: a regular price or a points
 * balance in parentheses that outranks the total is a credit at
 * `CREDIT_MARK_GRADE`, and a tax in parentheses under a total is a figure
 * printed negative, which the discount rule takes off the total.
 *
 * Three of the prints are how a purchase prints its own total too, and nothing
 * on the line tells the two apart, so they are marks in doubt: a minus glued
 * to a word (`joinedMinus`), which counts only where a sign touches the figure
 * or it is written with cents (חלב-500 ₪12.00 is a size beside its price), the
 * code in parentheses, and a space inside them. The figure can still be the
 * total, an item or the discount taken off them, and where it is the total its
 * type is asked about (`readDirection`).
 */
function creditMark(before: string, token: string, after: string, marker: string): CreditMark | undefined {
  const { negativeBefore: negative, joinedMinus: joined } = signPatterns();
  if (negative.test(before)) {
    return 'clear';
  }
  const parens = accountingParens(before, token, after, marker);
  if (parens) {
    return parens;
  }
  const glued = joined.exec(before);
  const isMoney = !!glued?.groups?.['sign'] || HAS_CENTS.test(token) || SIGN_CLOSES.test(after);
  return glued && isMoney ? 'doubtful' : undefined;
}

/** The parentheses half of `creditMark`: the figure, its sign or code, and nothing else inside. */
function accountingParens(before: string, token: string, after: string, marker: string): CreditMark | undefined {
  const code = ISO_CODE.test(marker) ? marker : '';
  const codeOpens = code !== '' && new RegExp(`[${OPEN_PARENS}]\\s?${code}\\s?$`, 'u').test(before);
  const codeCloses = code !== '' && new RegExp(`^\\s?${code}\\s?[${CLOSE_PARENS}]`, 'u').test(after);
  const opens = signPatterns().opensBefore.exec(before);
  const closes = CLOSES_AFTER.exec(after);
  if (!(opens || codeOpens) || !(closes || codeCloses)) {
    return undefined;
  }
  const spaced = !!opens?.groups?.['gap'] || !!closes?.groups?.['gap'];
  if (opens?.groups?.['sign'] || closes?.groups?.['sign']) {
    return !spaced && opens && closes ? 'clear' : 'doubtful';
  }
  if (codeOpens || codeCloses) {
    return 'doubtful';
  }
  if (spaced) {
    return undefined;
  }
  return isMoneyShaped(token) ? 'clear' : undefined;
}

/** Whether a figure is printed with a mark that no purchase's own total carries. */
function isNegative(candidate: AmountCandidate): boolean {
  return candidate.credit && !candidate.doubtful;
}

/** The largest figure, the first printed where two tie. */
function largestOf(candidates: AmountCandidate[]): AmountCandidate | undefined {
  return candidates.reduce<AmountCandidate | undefined>(
    (winner, candidate) => (!winner || candidate.value > winner.value ? candidate : winner),
    undefined,
  );
}

/**
 * Whether this figure is a labelled aside: inside parentheses that hold a word
 * as well as the figure, (Reg $15.00), ($15.00 reg), （定価 ¥1,580）, rather
 * than around the figure alone, which mark it negative. A letter of any script
 * is a word, and no word is read for what it says (ADR 0008). The capitals of
 * a sign (US$) and the code the receipt's currency was read from (USD) are
 * the figure's money, not a word. A figure whose own line holds no
 * parenthesis is read inside the one the line before left open. A
 * parenthesis nothing closes is closed by the end of its line, OCR having
 * lost its last mark. One carried from the line before is closed by the end
 * of the figure's line only where that line holds no word, as the second half
 * of (Reg over $15.00 does: a line with a label of its own is a new line of
 * the receipt. A figure a sure mark prints negative is no aside, (Refund
 * -$64.79), and one a dash joins to its word is, (ปกติ-฿150.00): that mark is in
 * doubt, and a regular price or a balance prints it.
 */
function isAside(before: string, after: string, marker: string, opening: string): boolean {
  const { signs } = signPatterns();
  const onItsLine = ANY_PARENS.test(before);
  const opened = UNCLOSED_OPEN.exec(onItsLine ? before : `${opening}\n${before}`);
  if (!opened) {
    return false;
  }
  let closing = UNOPENED_CLOSE.exec(after)?.[0].slice(0, -1);
  if (closing === undefined && !ANY_PARENS.test(after)) {
    const bare = !LETTER.test(`${before} ${after}`.replace(signs, ' '));
    if (onItsLine || bare) {
      closing = after;
    }
  }
  if (closing === undefined) {
    return false;
  }
  const inside = `${opened[0].slice(1)} ${closing}`.replace(signs, ' ');
  return LETTER.test(marker === '' ? inside : inside.split(marker).join(' '));
}

/**
 * Which figures on a line a currency sign, or the code the receipt's currency
 * was read from, touches: right before the figure, past a minus, a triangle,
 * an opening parenthesis or one space ($12.50, -$12.50, $-12.50, (US$12.50),
 * USD 64.79), or right after it, past a closing parenthesis or one space
 * (2,10 €, 64.79 USD). A sign printed between two figures touches one of
 * them: the one it is printed against where a space parts it from the other
 * (the $ of Item 2 $1.00 is the price's), else the one written like money
 * where the other is bare (2,10 € 3). Where nothing on the line tells the
 * two apart (Summe 12 € 3 Artikel, Total 2 $ 8), it touches both, the pair
 * is listed as sharing it, and both are money unless the receipt's other
 * lines settle it (settleSharedSigns).
 */
function signedSides(line: string, figures: PlacedFigure[], marker: string): SignedSides {
  const isSign = (text: string) => signPatterns().oneSign.test(text) || (marker !== '' && text === marker);
  const before = figures.map(({ start }) => {
    const lead = line.slice(0, start).replace(MARK_BEFORE_FIGURE, '');
    return SIGN_LAST.test(lead) || (marker !== '' && lead.endsWith(marker));
  });
  const after = figures.map(({ end }) => {
    const trail = line.slice(end).replace(MARK_AFTER_FIGURE, '');
    return SIGN_FIRST.test(trail) || (marker !== '' && trail.startsWith(marker));
  });
  const shared: SignedSides['shared'] = [];
  for (let index = 1; index < figures.length; index++) {
    const first = figures[index - 1];
    const second = figures[index];
    const between = line.slice(first.end, second.start);
    const sign = between.replace(MARK_AFTER_FIGURE, '').replace(MARK_BEFORE_FIGURE, '');
    if (!after[index - 1] || !before[index] || !isSign(sign)) {
      continue;
    }
    const at = between.indexOf(sign);
    const gluedToFirst = !SPACE.test(between.slice(0, at));
    const gluedToSecond = !SPACE.test(between.slice(at + sign.length));
    const firstShaped = isMoneyShaped(first.candidate.token);
    const secondShaped = isMoneyShaped(second.candidate.token);
    const firstOwns =
      gluedToFirst !== gluedToSecond
        ? gluedToFirst
        : firstShaped !== secondShaped
          ? firstShaped
          : undefined;
    if (firstOwns === undefined) {
      shared.push([index - 1, index]);
      continue;
    }
    if (firstOwns) {
      before[index] = false;
    } else {
      after[index - 1] = false;
    }
  }
  return { before, after, shared };
}

/**
 * Gives a sign two bare figures share on their line (Item 24 $ 5) to the one
 * the receipt prints again as money on another line (Total $ 5), which leaves
 * the other a count. A figure is printed again as money where another line
 * holds its value beside a currency mark, outside an aside, touched by a sign
 * or written like money, and not itself sharing a sign there: two lines that
 * each leave the question open settle nothing for each other (Item 2 $ 5 over
 * Item 2 $ 3). Where neither figure is printed again, or both are, the sign
 * stays with both and both are money, as on a receipt of one line.
 */
function settleSharedSigns(printedLines: { figures: PrintedFigure[]; sides: SignedSides }[]): void {
  const printedAgain = (value: number, row: number) =>
    printedLines.some(({ figures, sides }, other) =>
      other !== row &&
      figures.some(
        ({ candidate }, index) =>
          Math.abs(candidate.value - value) <= TENDER_SUM_TOLERANCE &&
          candidate.besideCurrency &&
          !candidate.aside &&
          (sides.before[index] || sides.after[index] || isMoneyShaped(candidate.token)) &&
          !sides.shared.some(pair => pair.includes(index)),
      ),
    );
  for (const [row, { figures, sides }] of printedLines.entries()) {
    for (const [first, second] of sides.shared) {
      if (isMoneyShaped(figures[first].candidate.token) || isMoneyShaped(figures[second].candidate.token)) {
        continue;
      }
      const firstAgain = printedAgain(figures[first].candidate.value, row);
      const secondAgain = printedAgain(figures[second].candidate.value, row);
      if (firstAgain === secondAgain) {
        continue;
      }
      if (firstAgain) {
        sides.before[second] = false;
      } else {
        sides.after[first] = false;
      }
    }
  }
}

/**
 * The counts that might have been the total in place of the figure read: those
 * larger than it, where nothing else in its tier prints that figure, or, where
 * something does, those printed where a total stands (Total 1280 Tax ¥116;
 * 内税 ¥72 合計 980). A total printed bare beside a smaller figure looks like a
 * count beside a price, and a figure printed again proves nothing when the
 * tax beside the total is printed again too (内消費税等 ¥116); a count of what
 * the price beside it buys stands right before it (Pack of 24 $5.00).
 *
 * A count the figure read and another figure of its tier add up to is a
 * rival wherever it stands: a subtotal and its tax make the total, and a
 * price and another price do not make the count of what one of them buys
 * (Item $11.04 and Subtotal $11.04 over Total 12 $0.96). The other figure is
 * one of another value: a price and the total that repeats it add up to
 * twice the price, which a dozen at 6.00 is by chance (Item 12 $6.00 over
 * Total $6.00).
 */
function countsThatMayBeTotal(
  winner: AmountCandidate,
  tier: AmountCandidate[],
  counts: AmountCandidate[],
): AmountCandidate[] {
  const printedOnce =
    tier.filter(c => Math.abs(c.value - winner.value) <= TENDER_SUM_TOLERANCE).length <= 1;
  const addsUpTo = (count: AmountCandidate) =>
    tier.some(
      c =>
        !c.aside &&
        Math.abs(c.value - winner.value) > TENDER_SUM_TOLERANCE &&
        Math.abs(winner.value + c.value - count.value) <= TENDER_SUM_TOLERANCE,
    );
  return counts.filter(
    c => c.value > winner.value && (printedOnce || c.mayBeTotal || addsUpTo(c)),
  );
}

/**
 * Which way the winning total moved, from every copy of it the receipt prints
 * as money, within the same half cent the tendered sum allows. A refund slip
 * can repeat its total unmarked on the card line, and a sale can print its
 * tender line as a negative, so the copies have to agree: all marked is a
 * credit, a disagreement stays a purchase graded for a second look, and
 * nothing marked is the plain purchase. So does a total with a copy whose mark
 * is one a purchase prints as well (`AmountCandidate.doubtful`), however sure
 * the others are: that copy may be the purchase's own total, and the sure one
 * its tender line (Total (64.79 USD) over VISA -64.79 USD). An ambiguous total
 * never becomes a credit.
 *
 * "As money" means a figure on a line that prints a currency mark, or one
 * written like money, whatever its line's money made of it: a size on a
 * priced line (10m -$10.00) counts as one, and so does half of a time on the
 * total's own line, or on another line that prints money (the 14 of 14:32
 * TOTAL -$14.00). That leaves such a refund a purchase graded 0.3 rather than
 * let a sale whose bare total a time repeats read as a refund (Total 32 /
 * 14:32 Card -$32.00). A time on a line of its own prints no money and is no
 * copy. A total read from the plain numbers has no money to compare with, so
 * every figure of its value is a copy.
 *
 * A count that might have been the total carries no mark of its own, so the
 * marks do not agree either where it is printed on a line that prints the
 * total as well (Total 12 Tax -$0.96), or where it stands where a total does,
 * on any line (Coupon -$3.00 over Tax $1.00 Total 12).
 */
function readDirection(
  winner: AmountCandidate,
  candidates: AmountCandidate[],
  rivals: AmountCandidate[],
): Pick<AmountReading, 'direction' | 'directionConfidence'> {
  const winnerIsMoney = isPrintedAsMoney(winner);
  const copies = candidates.filter(
    c =>
      Math.abs(c.value - winner.value) <= TENDER_SUM_TOLERANCE &&
      (!winnerIsMoney || isPrintedAsMoney(c)),
  );
  const rivalled = rivals.some(
    rival => rival.mayBeTotal || copies.some(copy => copy.row === rival.row),
  );
  const marked = copies.filter(c => c.credit).length;
  if (marked === copies.length && !rivalled && copies.every(c => !c.doubtful)) {
    return { direction: 'credit', directionConfidence: CREDIT_MARK_GRADE };
  }
  return { direction: 'debit', directionConfidence: marked > 0 ? TWINNED_MARK_GRADE : 0 };
}

/**
 * Read a number the way the receipt printed it. Whether the last mark is a
 * decimal point or a thousands separator is settled by what follows it: three
 * digits are a group, so 1,200 and 1.200 are both twelve hundred.
 */
function toAmount(token: string): number | undefined {
  const cleaned = token.replace(GROUPING_MARKS, '');
  const lastMark = Math.max(cleaned.lastIndexOf('.'), cleaned.lastIndexOf(','));
  const fraction = lastMark === -1 ? '' : cleaned.slice(lastMark + 1);

  const digits =
    fraction.length >= 1 && fraction.length <= 2
      ? `${cleaned.slice(0, lastMark).replace(/[.,]/g, '')}.${fraction}`
      : cleaned.replace(/[.,]/g, '');

  const value = Number(digits);
  return Number.isFinite(value) ? value : undefined;
}

function isMoneyShaped(token: string): boolean {
  return /[.,]\d{1,2}$/.test(token) || /[.,'’\u00A0\u202F\u2009]\d{3}\b/.test(token);
}

/**
 * A figure the first two tiers would read but for what its line's money made
 * of it: on a line that prints a currency mark, or written like money.
 */
function isPrintedAsMoney(candidate: AmountCandidate): boolean {
  return candidate.printedBesideCurrency || isMoneyShaped(candidate.token);
}

/**
 * A number with no money marks on it at all. A leading zero means it was padded
 * rather than counted, which no total ever is.
 */
function isPlainNumber(token: string): boolean {
  return !isMoneyShaped(token) && token.length <= MAX_PLAIN_DIGITS && !/^0\d/.test(token);
}
