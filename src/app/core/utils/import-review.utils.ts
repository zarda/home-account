/**
 * The review step's corrections, kept pure so the card that offers them and
 * the wizard that gates Continue and Import on the answers cannot disagree.
 */
import { AmountBasis, AmountDemotion, CategorizedImportTransaction, FieldConfidence, FieldDoubt, gradeNeedsVerification, ImagePositionMetadata, ImportCurrencyTotals, ImportWarning, roundToMinorUnit } from '../../models';
import { QUEUED_RECEIPT_KEYS } from './ai-error.utils';
import { dayKey } from './transaction-date.utils';
import { normalizeTags } from './tag.utils';

/**
 * "Today" is the local calendar day — the same reading the picker gives a
 * chosen day (local midnight), so a date picked today is today.
 */
export function datedToday(date: Date, now = new Date()): boolean {
  return dayKey(date) === dayKey(now);
}

/**
 * The grade with one field's entry gone. Absent — not `{}` — once nothing is
 * left: absent is the documented "nobody graded it" shape, the one CSV, JSON
 * and manual rows carry, and `needsVerification` already reads a missing
 * grade as "nobody doubts it". A copy, never the row's own object: the
 * parent still holds that row.
 *
 * Dropping the `type` entry also drops the only record that the reader
 * doubted the row, which is why a flip that answers the type's flag goes
 * through `answerTypeFlag`: it files the type the reader flagged
 * (`typeFlaggedAs`) beside the grade this removes, so the batch can still
 * count the flags raised and the ones overturned (`countTypeAnswers`). The
 * amount's and the date's entries leave no such record; nothing counts them.
 */
export function withoutFieldConfidence(
  fc: FieldConfidence | undefined,
  field: keyof FieldConfidence
): FieldConfidence | undefined {
  if (!fc) return undefined;
  const rest = Object.fromEntries(
    Object.entries(fc).filter(([key]) => key !== field)
  ) as FieldConfidence;
  return Object.keys(rest).length ? rest : undefined;
}

/**
 * The reasons for a doubt with one field's gone: the companion of
 * `withoutFieldConfidence`, called beside it wherever an edit answers the
 * amount's or the date's flag, so the reason leaves with the grade it
 * explained. A row doubted on both fields keeps the reason for the one
 * nobody touched. Absent once nothing is left, never `{}`, and a copy, never
 * the row's own object, for the reasons the grade's helper gives.
 *
 * The type has no entry to drop: nothing stamps a reason for its grade, so
 * a flip has no reason to clear.
 */
export function withoutFieldDoubt(
  doubt: FieldDoubt | undefined,
  field: keyof FieldDoubt
): FieldDoubt | undefined {
  if (!doubt) return undefined;
  const rest = Object.fromEntries(
    Object.entries(doubt).filter(([key]) => key !== field)
  ) as FieldDoubt;
  return Object.keys(rest).length ? rest : undefined;
}

/** What the type flag's helpers read of a row: its side, its grade and the verdict a flip filed. */
export type TypeFlagRow = Pick<CategorizedImportTransaction, 'type' | 'fieldConfidence' | 'typeFlaggedAs'>;

/**
 * The type the reader flagged on this row, or `undefined` when it flagged
 * none (ADR 0162).
 *
 * A standing flag is read off the grade and is the type the row shows now:
 * the question is still open and has not moved the row. Once a flip answers
 * it the grade is gone, and the verdict the flip filed (`typeFlaggedAs`)
 * says which side was flagged, whichever side the row now stands on. The
 * verdict wins whenever it is present, so it outlives the grade it replaced.
 * A grade exactly at the bar is no flag (`gradeNeedsVerification`), and an
 * ungraded type is nobody's doubt.
 *
 * It answers "was this row's type ever flagged", never "is it flagged now":
 * the card's own flag reads the grade alone, so an answered row wears no
 * flag.
 */
export function readerFlaggedType(row: TypeFlagRow): 'income' | 'expense' | undefined {
  return row.typeFlaggedAs ?? (gradeNeedsVerification(row.fieldConfidence?.type) ? row.type : undefined);
}

/**
 * What a flip changes on the row's side of the type flag: the type grade
 * goes, because the flip is the reviewer's answer to the question it asked,
 * and the type the reader flagged stays, filed as the verdict
 * (`typeFlaggedAs`) so the answer can still be counted.
 *
 * The first verdict is the one on record. A second flip finds the grade
 * already gone and the verdict already filed, and files the same side again
 * rather than the one the row stood on when it was pressed. A row whose type
 * nobody flagged files nothing: the flip is the reviewer's own change, not
 * an answer. The key is always present on the result, and `undefined` when
 * there is nothing to file, the way `movedCategory` is cleared by the same
 * spread; the rest of the grade is untouched, since a flip says nothing
 * about the figure or the day.
 */
export function answerTypeFlag(
  row: TypeFlagRow
): Pick<CategorizedImportTransaction, 'fieldConfidence' | 'typeFlaggedAs'> {
  return {
    fieldConfidence: withoutFieldConfidence(row.fieldConfidence, 'type'),
    typeFlaggedAs: readerFlaggedType(row),
  };
}

/**
 * How many rows had their type flagged by the reader, and how many of those
 * now stand on the other side: the reviewer's flip stood, or an earlier one
 * did. A row flipped and flipped back is flagged and not flipped, because
 * only the side it ends on decides. The parameter is the narrow slice the
 * count reads, so the transaction form's own scanned row can be counted
 * through the same function as the review step's rows.
 */
export function countTypeAnswers(rows: readonly TypeFlagRow[]): { typesFlagged: number; typesFlipped: number } {
  let typesFlagged = 0;
  let typesFlipped = 0;
  for (const row of rows) {
    const flagged = readerFlaggedType(row);
    if (flagged === undefined) continue;
    typesFlagged++;
    if (flagged !== row.type) typesFlipped++;
  }
  return { typesFlagged, typesFlipped };
}

/**
 * Whether the reviewer still owes an answer about this row's date.
 *
 * Asked only under attention (a receipt reader produced the row; the wizard
 * decides which rows those are, per row rather than per batch because one
 * pick can mix a photo with a CSV), only while the row is going to be
 * imported, and only once. An assumed date reads as today and is still a
 * question; a date read confidently off the receipt is one on any day but
 * today. A low grade that was not assumed never reaches here — the resolver
 * assumes every grade under the bar — so the grade needs no third wording
 * of its own; the verify flag keeps covering it.
 */
export function needsDateAnswer(
  row: CategorizedImportTransaction,
  attention: boolean,
  now = new Date()
): boolean {
  return attention && row.selected && !row.dateReviewed && (!!row.dateAssumed || !datedToday(row.date, now));
}

/**
 * A row the reviewer is about to type, for the items a reader that ran out
 * of room never got to.
 *
 * It takes the day and the currency of the row it follows, because that is
 * what it is missing from: the receipts of one trip are dated together and
 * priced in one currency, and the account's base is the wrong guess for both
 * the moment the batch is foreign. The fallbacks are for the row that
 * follows nothing.
 *
 * Everything a reader would have produced is absent rather than blank: no
 * `imageMetadata` (there is no photo of it, so the planner attaches none),
 * no grade, and none of the review-step marks. An absent grade is the
 * "nobody doubts it" shape `needsVerification` already reads, and a mark
 * here would flag a row nobody could have misread. `categoryConfidence` is
 * 0 — inside the same low band every row nothing suggested a category for
 * lands in, under the floor the categorization ladder grades those with,
 * because no categorizer was even asked here: the card offers
 * `other_expense` as the guess it is.
 *
 * The date is a copy. Sharing the neighbour's `Date` object would leave the
 * picker on one row moving the other, since the picker writes a new object
 * but nothing stops a caller reading the old one.
 */
export function blankImportRow(
  id: string,
  after: CategorizedImportTransaction | undefined,
  fallbackCurrency: string
): CategorizedImportTransaction {
  return {
    id,
    description: '',
    amount: 0,
    currency: after?.currency ?? fallbackCurrency,
    date: after ? new Date(after.date) : new Date(),
    type: 'expense',
    suggestedCategoryId: 'other_expense',
    categoryConfidence: 0,
    isDuplicate: false,
    selected: true,
  };
}

/**
 * The Firestore codes a dropped connection actually surfaces as: a rules
 * refusal, the client caught offline, a deadline the server missed, and the
 * quota ceiling — every one of them a retry is worth offering for, unlike a
 * guard the row itself will never pass.
 */
const CONNECTION_CODES = new Set([
  'permission-denied', 'unavailable', 'deadline-exceeded', 'resource-exhausted',
]);

/** What stopped a write an import made, as far as the stored error can say. */
export type ImportFailureFamily = 'amount' | 'connection' | 'unknown';

/**
 * The family a stored import error belongs to.
 *
 * A Firestore rejection keeps its identifier and its prose apart — `code` is
 * the stable one (`permission-denied`, `unavailable`, …), `message` is text
 * meant for a console ("Missing or insufficient permissions.") that never
 * contains the code as a substring — so a code is read first and decides on
 * its own: a connection code is a connection, any other code is unknown, and
 * neither falls through to a guess at the prose. An empty code is no code.
 * `message` is read only for the amount guard's own sentinel, which is a code
 * masquerading as a message because `transaction.service` throws no Firestore
 * error, and as a fallback ladder for an error with no code at all (a
 * `TypeError` off a dropped `fetch`, still worth reading the way
 * `parseAIError` reads a provider's own failure). A message that is not a
 * string — a restored record keeps whatever it was given — reads as empty.
 * Anything neither reading places is unknown rather than a guess at what
 * actually stopped the write.
 */
export function importFailureFamily(error: { message?: unknown; code?: string }): ImportFailureFamily {
  if (error.message === 'INVALID_TRANSACTION_AMOUNT') return 'amount';
  if (error.code) {
    return CONNECTION_CODES.has(error.code) ? 'connection' : 'unknown';
  }
  const lower = typeof error.message === 'string' ? error.message.toLowerCase() : '';
  if (
    lower.includes('permission-denied') ||
    lower.includes('unavailable') ||
    lower.includes('network')
  ) {
    return 'connection';
  }
  return 'unknown';
}

/** A refused row's sentence, per family. */
export const ROW_FAILURE_KEYS: Readonly<Record<ImportFailureFamily, string>> = {
  amount: 'import.rowFailedAmount',
  connection: 'import.rowFailedConnection',
  unknown: 'import.rowFailedUnknown',
};

/**
 * A whole import's sentence, per family.
 *
 * The amount guard refuses one row, never a whole import, so a whole-import
 * error read as amount is a shape nothing writes and says no more than
 * unknown does.
 */
export const WHOLE_IMPORT_FAILURE_KEYS: Readonly<Record<ImportFailureFamily, string>> = {
  amount: 'import.wholeFailedUnknown',
  connection: 'import.wholeFailedConnection',
  unknown: 'import.wholeFailedUnknown',
};

/**
 * The catalog key a failed row's own reason resolves to.
 *
 * The wizard re-offers a row a confirm attempt refused, and Import History
 * lists the rows a record kept; both read the reason through
 * `importFailureFamily`.
 */
export function importFailureKey(error: { message: string; code?: string }): string {
  return ROW_FAILURE_KEYS[importFailureFamily(error)];
}

/**
 * The catalog key a whole import's failure resolves to: the error
 * `failImport` stores when the confirm itself was refused, which names no
 * row.
 */
export function wholeImportFailureKey(error: { message?: unknown; code?: string }): string {
  return WHOLE_IMPORT_FAILURE_KEYS[importFailureFamily(error)];
}

/**
 * Whether the row has no amount an import could ship.
 *
 * Read as "not more than zero" rather than "is zero", so every unusable
 * figure is one case: the 0 a blank row is born with, the 0 a blank or
 * unreadable CSV cell becomes, the NaN a truthy non-number in a model's
 * answer parses to, and a negative figure, which `type` — not the sign —
 * is what states here.
 *
 * The card's placeholder and its trigger's name read this too: a row held
 * back for a gap nothing on it shows is a hunt through the list.
 */
export function amountIsUnfilled(row: CategorizedImportTransaction): boolean {
  return !(row.amount > 0);
}

/**
 * Whether the row has no description an import could ship.
 *
 * A description of nothing but spaces is nothing: the card trims what is
 * typed, but a quoted "   " cell reaches it untrimmed, and the write files
 * an empty one under a name of its own. Trimmed here for the same reason
 * the amount is read the wide way — and the card's placeholder and its
 * trigger's name read this same predicate, or the three disagree over a row
 * whose trigger renders collapsing whitespace with nothing to press on.
 */
export function descriptionIsUnfilled(row: CategorizedImportTransaction): boolean {
  return row.description.trim() === '';
}

/**
 * Whether this row is still short of what an import needs from it.
 *
 * Deselected rows are ignored, the rule `needsDateAnswer` follows: a row
 * that is not going to be imported cannot hold Continue.
 */
export function rowIsUnfilled(row: CategorizedImportTransaction): boolean {
  return row.selected && (amountIsUnfilled(row) || descriptionIsUnfilled(row));
}

/**
 * A batch's money added up, one figure per currency the rows are in.
 *
 * One fold for the two places a batch is totalled — the confirm step and the
 * record it writes — so the screen and the stored figure cannot disagree.
 * Nothing is converted: a review row carries no write-time rate, and
 * `CurrencyService`'s live map starts at `{USD: 1}` until the first fetch
 * lands, so a pre-rates render would silently sum a foreign batch 1:1. Two
 * figures in two currencies are honest where one is not.
 *
 * Keyed on the currency code in a `Map`, so the order out is the order the
 * currencies were first seen rather than an alphabet nobody scrolled past. A
 * row whose currency nobody read is the base currency's, the rule
 * `toCreateTransactionDTO` already writes by. Each total is rounded on the
 * way out because a fold of figures already whole still drifts in binary.
 */
export function sumByCurrency(
  rows: readonly { amount: number; currency?: string; type: 'income' | 'expense' }[],
  baseCurrency: string
): ImportCurrencyTotals[] {
  const totals = new Map<string, ImportCurrencyTotals>();
  for (const row of rows) {
    const currency = row.currency || baseCurrency;
    const entry = totals.get(currency) ?? { currency, income: 0, expenses: 0 };
    if (row.type === 'income') entry.income += row.amount;
    else entry.expenses += row.amount;
    totals.set(currency, entry);
  }
  return [...totals.values()].map(entry => ({
    currency: entry.currency,
    income: roundToMinorUnit(entry.income, entry.currency),
    expenses: roundToMinorUnit(entry.expenses, entry.currency),
  }));
}

/** What each of the device's parser's reasons for doubting a total says. */
const DEMOTION_SENTENCES: Record<AmountDemotion, string> = {
  tender: 'import.verifyAmountTender',
  aside: 'import.verifyAmountAside',
  count: 'import.verifyAmountCount',
  discount: 'import.verifyAmountDiscount',
  unmarked: 'import.verifyAmountUnmarked',
};

/** What each of consolidation's reasons for doubting a cloud amount says. */
const BASIS_SENTENCES: Record<AmountBasis, string> = {
  itemSum: 'import.verifyAmountItemSum',
  totalDisagrees: 'import.verifyAmountTotalDisagrees',
};

function isDemotion(reason: AmountBasis | AmountDemotion): reason is AmountDemotion {
  return reason in DEMOTION_SENTENCES;
}

/**
 * What a flagged amount or date says, on the review card and in the
 * transaction form alike (ADR 0171). The sentence chooses on where the grade
 * came from and never on its value, and quotes a percentage only where a
 * model reported one (ADR 0045's rule: a grade names its source).
 *
 * A scan read on the device grades both fields by policy, the parser's tiers
 * and demotions and the cross-check's 0.5 and 0.8, so its doubt names the
 * scan, except an amount the text parser demoted: the reason it gave speaks
 * first, since it says what to check the figure against. A cloud row's grade is its model's own, except the ones the app
 * stamped itself, which `doubt` names: an amount that is the sum of the
 * lines read, a printed total far from that sum, a date nothing read. Those
 * say why, since "only 50% sure" and "only 0% sure" were the app's policy
 * read back as a confidence. A cloud grade nobody reported reads as the
 * scan's doubt too, with no figure. What each caller says before or after
 * (the card's assumed date, the form's not-today sentence) stays the
 * caller's.
 */
export function fieldDoubtSentence(
  t: (key: string, params?: Record<string, string | number>) => string,
  field: 'amount' | 'date',
  readOnDevice: boolean,
  confidence: number | undefined,
  doubt?: FieldDoubt | null,
): string {
  const reason = field === 'amount' ? doubt?.amount : undefined;
  if (reason && isDemotion(reason)) {
    return t(DEMOTION_SENTENCES[reason]);
  }
  if (readOnDevice || (confidence === undefined && !doubt?.[field])) {
    return t(field === 'amount' ? 'import.verifyAmountOnDevice' : 'import.verifyDateOnDevice');
  }
  if (reason) {
    return t(BASIS_SENTENCES[reason]);
  }
  if (field === 'date' && doubt?.date) {
    return t('import.verifyDateUnread');
  }
  return t(field === 'amount' ? 'import.verifyAmount' : 'import.verifyDate', {
    percent: Math.round((confidence ?? 0) * 100),
  });
}

/**
 * Two sentences as one line of text, in the order they are read, joined by
 * the reader's own stop: `common.sentenceSeparator`, a Latin stop and a space
 * in en, 。 alone in ja and tc, which put no space after a sentence.
 *
 * A lead that ends in a stop — "." in en, "。" in ja and tc — gives it up
 * before the join adds one, or a flagged row would be read out "here..
 * Change" or "。。日付"; a lead written with none, as the wizard's round
 * sentences are, takes the join's all the same. The second half keeps
 * whatever ending it was written with. Either half may be empty — a row
 * nobody doubts has no reason to lead with, a round that lost no photo has no
 * photo sentence — and an empty half adds nothing.
 *
 * A lead that asks keeps its own mark — "?" in en, "？" in ja and tc — and
 * the join adds only what the reader's stop leaves after its own: a space
 * in en, nothing in ja and tc. The review card's keep-date and offer
 * buttons open their names with the question their chips show, which a
 * stop after the mark would read "keep it?. This receipt" or "か？。この".
 *
 * `t` is the caller's translator, as `fieldDoubtSentence` takes it, so the
 * stop is the language the page is in when the line is written.
 *
 * Shared rather than repeated, since the first two spellings of the join had
 * already drifted apart. The callers:
 * - the review card's accessible names for five controls: the currency chip,
 *   the offered currency's accept button, the date chip, the keep-date button
 *   and the type toggle (the accept and keep-date buttons' names open with
 *   their chips' questions, and their tooltips are their names too);
 * - the transaction form's verify-field text, one string that is both the
 *   flag's tooltip and its accessible name, and its type segments' names;
 * - the import wizard's notice for a confirm round, visible text as well as
 *   an announcement: the round's outcome, the rows set aside and the photos
 *   that did not attach travel in one snackbar, joined one after another,
 *   because a second snackbar replaces the first before it can be read;
 * - the import area's alert, one sentence for each file it refuses;
 * - the offline queue's notice for what a pass of its drain did, visible text
 *   as well as an announcement: how many transactions the receipts produced,
 *   the photos that are on none of them, how many rows need a second look,
 *   then the receipts that failed, and in the announcement alone what *View*
 *   opens;
 * - the AI settings page's notice for a sync of the queue: how many receipts
 *   went to the reader, how many were already out of tries, and that the sync
 *   broke off;
 * - the security settings' notice for a PIN removed while the account refused
 *   to turn the lock off;
 * - `queuedReceiptLine` below, for the lines that say a receipt is queued.
 */
export function joinSentences(
  t: (key: string, params?: Record<string, string | number>) => string,
  lead: string,
  next: string,
): string {
  if (!lead) return next;
  if (!next) return lead;
  const separator = t('common.sentenceSeparator');
  return lead.replace(/\s*[.。]?\s*$/, '') + (/[?？]\s*$/.test(lead) ? separator.replace(/^[.。]/, '') : separator) + next;
}

/**
 * The first of two sentences as joinSentences leaves it, with the stop and
 * the space that go before `next`, for a template that draws the second in
 * an element of its own: the two then read as joinSentences would have
 * written them. A failed state's alert on a gone client in the native app
 * says what could not be loaded and then to open the app again, and the
 * first of those carries no stop of its own in some catalogs, so the two
 * were read out as one run of words. `lead` alone when nothing follows it.
 */
export function sentenceLead(
  t: (key: string, params?: Record<string, string | number>) => string,
  lead: string,
  next: string,
): string {
  if (!lead || !next) return lead;
  const joined = joinSentences(t, lead, next);
  return joined.slice(0, joined.length - next.length);
}

/**
 * A text ended with the reader's own stop, `common.sentenceSeparator` without
 * the space it carries in en, where its last sentence was written with none.
 * joinSentences leaves its second half as written, so a notice whose last
 * sentence carries no stop in the catalog would end bare after sentences that
 * do. A text that already ends in a stop, a question mark or an exclamation
 * mark is returned as it is, and so is one that holds no words. The callers:
 * - the offline queue's notice for what a pass of its drain did;
 * - the import wizard's notice for a confirm round, where it holds more than
 *   one sentence.
 */
export function closeSentence(
  t: (key: string, params?: Record<string, string | number>) => string,
  text: string,
): string {
  return !text.trim() || /[.。!！?？]\s*$/.test(text) ? text : text.trimEnd() + t('common.sentenceSeparator').trimEnd();
}

/**
 * Where a sentence ends: at a full-width stop wherever it stands, since
 * Japanese and Chinese put no space after one, and at a Latin stop only
 * before whitespace or the end, so the dots inside a figure or a dotted
 * name end nothing.
 */
const SENTENCE_END = /[。！？]|[.!?](?=\s|$)/;

/**
 * How many sentences a text holds, a last one without a stop included.
 *
 * A notice that joins its parts with `joinSentences` stays up for what this
 * counts in the joined text, the tone's own duration and
 * `NOTICE_MS_PER_EXTRA_SENTENCE` more for each sentence past the first
 * (core/services/notification.service.ts). The parts are not counted
 * instead, since one catalog entry can hold two sentences in one language
 * and one in another: `import.verifyType` is two in ja and one in en and tc,
 * and `import.importPhotosFailed` two in en and ja and one in tc. The
 * callers:
 * - the import wizard's notice for a confirm round;
 * - the share intake's notice for a share that was lost or waited too long;
 * - the offline queue's notice for what a pass of its drain did;
 * - the AI settings page's notice for what a Sync Now sent;
 * - the security settings' notice for a PIN removed while the account refused
 *   to turn the lock off;
 * - the transactions page's notice for a View that could not be read.
 */
export function countSentences(text: string): number {
  return text.split(SENTENCE_END).filter(sentence => !!sentence.trim()).length;
}

/**
 * A line that promises a queued receipt is processed once the device is back
 * online, as it stands for a reader with Auto-sync on. With it off a
 * reconnect drains nothing, so the line is followed by the sentence that says
 * the receipts wait for Sync Now.
 */
export function queuedReceiptLine(
  t: (key: string, params?: Record<string, string | number>) => string,
  line: string,
  autoSync: boolean,
): string {
  return autoSync ? line : joinSentences(t, line, t('import.waitsForSyncNow'));
}

/**
 * The sentence for a failure `parseAIError` gave a key, as a screen shows it:
 * one that left photos in the queue goes through `queuedReceiptLine`.
 */
export function aiFailureLine(
  t: (key: string, params?: Record<string, string | number>) => string,
  key: string,
  autoSync: boolean,
): string {
  return QUEUED_RECEIPT_KEYS.has(key) ? queuedReceiptLine(t, t(key), autoSync) : t(key);
}

/**
 * A hand-typed amount, or `null` when nothing usable was typed.
 *
 * The reviewer is retyping a figure off a receipt, so the field takes what a
 * receipt prints: a currency symbol, spaces, and either grouping convention.
 * Full-width forms come first, because ja and tc reviewers type with the IME
 * on and `\d` is ASCII: without the fold "１２３" strips to nothing and the
 * correction is dropped without a word, on the locales whose receipts this
 * editor was built for. A comma is a group separator only where a group can
 * be — exactly three digits and then a boundary; otherwise it is the decimal
 * mark, which makes every dot in the same string a separator (that is what
 * tells "1.234,50" apart from "1,234.50"). `Number.parseFloat`, not
 * `Number`: `Number('')` is 0, and an emptied field is a cancel rather than
 * a free amount.
 *
 * What the shape does not read, it refuses. `parseFloat` takes a prefix and
 * stops, so "1.234.567" would come back 1.234 and the lakh-grouped
 * "1,23,456" 1.23456 — plausible figures nobody typed, written onto a money
 * field whose verify flag the same commit drops. A cancel leaves both
 * standing. A decimal mark with nothing after it reads as a whole number: the
 * editor commits when it loses focus as well as on Enter, so a reviewer who
 * pauses on the mark and taps the next card sends "12.", and refusing it
 * would hold the editor open on a figure that was readable.
 *
 * The sign never comes from the text. `type` owns income against expense and
 * the toggle beside the amount is the only control that changes it, so a
 * minus typed here would flip a row where nothing said it had.
 */
export function parseAmountInput(raw: string): number | null {
  const cleaned = raw
    .replace(/[！-～]/g, ch => String.fromCharCode(ch.charCodeAt(0) - 0xFEE0))
    .replace(/[^\d.,-]/g, '');
  const ungrouped = cleaned.replace(/,(?=\d{3}(?!\d))/g, '');
  if (ungrouped !== cleaned && ungrouped.includes(',')) return null;
  const normalized = ungrouped.includes(',')
    ? ungrouped.replace(/\./g, '').replace(/,/g, '.')
    : ungrouped;
  if (!/^-?(?:\d+(?:\.\d*)?|\.\d+)$/.test(normalized)) return null;
  const value = Math.abs(Number.parseFloat(normalized));
  return Number.isFinite(value) && value > 0 ? value : null;
}

/**
 * Whether taking this row off the card would throw away something the
 * reviewer made there — the one case Remove asks before it acts. Three
 * readings, because a row carries that work three ways: the mark every
 * editing handler on the card sets (`editedOnCard`); a part a split took off
 * another row (`splitFrom`), which the split creates rather than edits; and
 * a row a merge folded another receipt into (`mergedReceiptIds`, written by
 * nothing but a reviewer's merge), whose removal would take that receipt's
 * photo with it.
 *
 * Nothing else counts. A scanned row as it arrived is the reader's work, and
 * one press takes it off (ADR 0108). Selection, a duplicate overruled, a
 * currency offer dismissed and a recurring link taken or let go are answers
 * about the row rather than content in it, each one press to give again, so
 * none of them sets the mark.
 */
export function rowCarriesReviewerWork(row: CategorizedImportTransaction): boolean {
  return !!row.editedOnCard || row.splitFrom !== undefined || !!row.imageMetadata?.mergedReceiptIds?.length;
}

/**
 * Which source images a row's evidence actually comes from: every image
 * consolidation merged into it, or its own single image when nothing was
 * merged. The receipt-attachment planner (`receipt-attachment.utils.ts`)
 * reads a row's `imageMetadata` through this rather than its own copy, so
 * the two cannot drift apart; the reading lives here and not there because
 * the planner already imports `MAX_RECEIPTS_PER_TRANSACTION` off
 * `storage.service`, which drags in `@angular/core` and
 * `@angular/fire/storage` — imports this file's own spec has no TestBed to
 * carry, and importing the planner back into this file would hand them to
 * it too.
 */
export function imageSources(meta: ImagePositionMetadata): number[] {
  return meta.mergedFromImages?.length ? meta.mergedFromImages : [meta.imageIndex];
}

/**
 * Whether two rows in one import are the two (or more) halves of a single
 * split, in either direction — a part against the original it was taken off
 * of, an original against its part, or two parts of the same original. Split
 * rows can read as identical twins to `isSameRow` (same day, type,
 * description and, for an even split, the same amount) and that is by
 * design, not a repeat: the reviewer made both on purpose, off one receipt,
 * and the exemption in `findWithinBatchDuplicates` is keyed on this.
 */
export function sameSplit(
  a: CategorizedImportTransaction,
  b: CategorizedImportTransaction
): boolean {
  return (
    a.splitFrom === b.id ||
    b.splitFrom === a.id ||
    (a.splitFrom !== undefined && a.splitFrom === b.splitFrom)
  );
}

/**
 * Take `amount` off `row` into a new row of its own, id `id` — a receipt
 * line the reader merged into one, taken apart before the import. `null`
 * unless `amount` is a positive figure that still leaves something behind on
 * the original, to the currency's own minor unit; `splitImportRow` refuses
 * to produce a kept row at zero or negative, and refuses to hand back two
 * rows that are not really two.
 *
 * Each figure is rounded once to that unit, the part from `amount` and the
 * kept row from `row.amount` less the rounded part, and the refusal judges
 * that kept figure itself: one judged on a separately rounded `row.amount`
 * can disagree with it by a minor unit and pass a split that keeps zero.
 *
 * The two halves are not even copies, because they do not carry even
 * evidence:
 *  - The amount's grade drops from both, and the app's reason for doubting
 *    the amount with it (`withoutFieldDoubt`) — a split is the reviewer
 *    overruling what was read, the same rule a hand-typed correction follows
 *    (`commitAmount`). The date's grade and its reason, and every other
 *    review-step mark (`dateAssumed`, `dateReviewed`, `currencyFellBack`,
 *    `currencySuggestion`, `receiptCountry`, `movedCategory`,
 *    `typeFlaggedAs`, `readOnDevice`) and reader-supplied field (`tags`,
 *    `location`, `merchant`, `suggestedCategoryId`, `categoryConfidence`,
 *    `period`), travel to both untouched: the receipt was read once, and
 *    splitting the amount does not reread the date. Nor does it move either
 *    half to the other side, so each can still be flipped back to the
 *    category a flip once moved off the row, and each still says which type
 *    the reader flagged: a split does not undo a flip's answer, and the count
 *    of flags overturned (`countTypeAnswers`) reads both halves for it. A
 *    part born of a row whose date question is still open carries
 *    `dateAssumed` and shows the chip too — but the part's id is new, so the
 *    wizard's `receiptRowIds` (stamped once, at extraction) never contains
 *    it, and the question does not gate Continue or Import the way a receipt
 *    row's does. It stands on the same footing as any other assumed date
 *    outside a receipt batch.
 *  - `notes`, `duplicateOf`, `recurringId`, `isRecurring` and
 *    `recurringMatch` are deleted off the part rather than carried or
 *    cleared to `undefined` (so `'notes' in part` is false, not true of
 *    nothing): a note about the whole receipt is not a note about a
 *    fraction of it read alone, and a duplicate or recurring verdict was
 *    reached about the original's own amount — a different figure needs its
 *    own. `isDuplicate` resets to `false` and `selected` to `true` for the
 *    same reason: the part is unchecked evidence, not yet a verdict.
 *  - `imageMetadata` is a shallow copy, `date` a new `Date` — the way
 *    `blankImportRow` copies a neighbour's date — and `fieldConfidence` and
 *    `fieldDoubt` each their own call per half rather than one object handed
 *    to both, so an edit to one half can never reach through a shared object
 *    into the other. A `fieldDoubt` with no reason left is deleted off both
 *    halves, the way the part's `notes` are, not cleared to `undefined`.
 *    `tags`, `location`, `period`, `currencySuggestion` and `movedCategory`
 *    stay exactly as shared as they already were on `row`, which every editor
 *    on the card only ever replaces, never mutates.
 */
export function splitImportRow(
  row: CategorizedImportTransaction,
  amount: number,
  id: string
): [CategorizedImportTransaction, CategorizedImportTransaction] | null {
  const taken = roundToMinorUnit(amount, row.currency);
  const remainder = roundToMinorUnit(row.amount - taken, row.currency);
  if (!Number.isFinite(taken) || taken <= 0 || !(remainder > 0)) return null;

  const kept: CategorizedImportTransaction = {
    ...row,
    amount: remainder,
    fieldConfidence: withoutFieldConfidence(row.fieldConfidence, 'amount'),
  };
  const part: CategorizedImportTransaction = {
    ...row,
    id,
    amount: taken,
    splitFrom: row.id,
    fieldConfidence: withoutFieldConfidence(row.fieldConfidence, 'amount'),
    isDuplicate: false,
    selected: true,
    date: new Date(row.date),
  };
  if (row.imageMetadata) part.imageMetadata = { ...row.imageMetadata, wasMerged: false };
  delete part.notes;
  delete part.duplicateOf;
  delete part.recurringId;
  delete part.isRecurring;
  delete part.recurringMatch;
  for (const half of [kept, part]) {
    const doubt = withoutFieldDoubt(row.fieldDoubt, 'amount');
    if (doubt) half.fieldDoubt = doubt;
    else delete half.fieldDoubt;
  }

  return [kept, part];
}

/**
 * Whether a row may take part in a merge, on either side: it has an amount,
 * a description, and no standing duplicate verdict.
 *
 * A blank row is filled first. Merged into, the placeholder's own
 * `other_expense` and the date it copied from a neighbour would win over
 * the source's real ones (the target's identity wins outright below), and
 * the empty description is the only part of that the unfilled gate would
 * catch — a reviewer who then names the row ships a wrong category and
 * date without a sign. Merged away, it has nothing to add.
 *
 * A flagged row is overruled first, by the badge's own control. A merge
 * that cleared the verdict on its own way through would answer a question
 * the reviewer was never shown, and should the re-check behind it fail, a
 * real duplicate is left unflagged and selected — the one edit that would
 * fail open, when an amount edit on a flagged row leaves the flag alone.
 * Selection is not read: a row the reviewer left out can still merge, and
 * comes back selected.
 */
export function mergeableRow(row: CategorizedImportTransaction): boolean {
  return !amountIsUnfilled(row) && !descriptionIsUnfilled(row) && !row.isDuplicate;
}

/**
 * Fold `source` into `target` — a receipt the reader split across two
 * photos, or a wrong split, rejoined before the import. `null` for a row
 * against itself, when the two are not in the same currency — nothing here
 * converts — or when either side fails `mergeableRow`. The judging happens
 * here and nowhere else: the card's own `canMerge`/`mergeTargets` read the
 * same refusals so as never to offer such a pair, but that keeps a menu
 * honest rather than deciding anything, and a `null` reaching the card is
 * a no-op there, not a case of its own.
 *
 * The target's identity wins outright — id, description, date, every
 * review-step mark, category, currency, the recurring link, `splitFrom` —
 * because that is what lets the wizard's own diff see an ordinary amount
 * change on a row it already knows, rather than a row appearing and another
 * disappearing, which would need a rule of its own. `splitFrom` rides the
 * spread rather than being read explicitly: a part merged into stays a
 * part, still recognised by `sameSplit` as the same split as its siblings.
 *
 * The amount is not the two figures added blind: `signed` reads expense as
 * positive and income as negative, so a refund folded into a purchase (or
 * the reverse) nets the two rather than summing unlike signs, and the type
 * follows whichever direction the net actually points — expense on a net of
 * exactly zero, the same tie-break a brand-new row is born with. The
 * amount's grade drops from the result the way a hand correction clears it
 * (`commitAmount`), and the target's reason for doubting the amount with it
 * (`withoutFieldDoubt`): the figure is now arithmetic the reviewer asked for,
 * not a reading. The date's grade is not this function's business and rides
 * the target's `fieldConfidence` through untouched, its reason the target's
 * `fieldDoubt`. A `fieldDoubt` with no reason left is deleted rather than
 * written `undefined`, and the source's never rides. The type's grade drops
 * too, but only when the two rows sat on opposite sides: then the net decides
 * the direction, and the reader's doubt about which way the target's own
 * figure went no longer bears on it. Two rows on one side net to that side
 * whatever their figures, so there the target's grade rides through as the
 * date's does.
 *
 * The target's `movedCategory` — the category a change of side once moved
 * off it — rides a same-side merge the way the type grade does, and is
 * deleted when the rows sit on opposite sides: the net decides the side
 * afresh, so the mark no longer says what the row left. Whichever side the
 * net lands on, `mergeInto` then holds the category to it and writes a
 * fresh mark where it moves one. The source's never rides.
 *
 * The target's `typeFlaggedAs` — the type the reader flagged, filed by a
 * flip that answered the flag — follows the same rule: it rides a same-side
 * merge, since the row's side is the one the reader flagged and answered,
 * and is deleted when the rows sit on opposite sides, since the net decides
 * the side afresh and an answer about the target's own figure no longer
 * bears on it. The source's never rides, standing flag or filed verdict
 * (its grade goes with the rest of its fields).
 *
 * The category stays the target's whichever side the net lands on; holding
 * it to that side needs the catalogue, which the card has and this function
 * does not (`mergeInto`).
 *
 * `imageMetadata` unions through `imageSources` rather than reading the two
 * `imageIndex`/`mergedFromImages` pairs directly, because a row already
 * folded together by the multi-image consolidator carries its own
 * `mergedFromImages` and a raw `imageIndex` of 0 that would double as
 * "image zero" if read on its own — `imageSources` is the one reading that
 * already knows which of the two to trust. The target's own block survives
 * with the union and `wasMerged` set on it; a lone side is copied rather
 * than aliased, the way `splitImportRow` copies one across a new row.
 *
 * `selected` returns true whatever either side carried: a row the reviewer
 * had left out is back in once another's figure is folded into it. The
 * verdict fields are written clear rather than spread, even though
 * `mergeableRow` keeps a flagged row off both sides and there is no verdict
 * here to overrule: the wizard's reconcile leaves a check's document id on
 * a row it unflags, and the sum is a figure that check never saw. It is the
 * wizard's own diff — the merged row's new amount against the target's old
 * one — that asks the question about it.
 *
 * The notes join the target's and then the source's, one per line, each
 * trimmed and a blank one left out: a total-only receipt lands with
 * `notes: ''`, and a reader's note keeps a trailing newline `commitNotes`
 * would have trimmed. With no note left the key is gone, the way
 * `splitImportRow` leaves it.
 */
export function mergeImportRows(
  target: CategorizedImportTransaction,
  source: CategorizedImportTransaction
): CategorizedImportTransaction | null {
  if (
    target.id === source.id ||
    target.currency !== source.currency ||
    !mergeableRow(target) ||
    !mergeableRow(source)
  ) {
    return null;
  }

  const signed = (row: CategorizedImportTransaction) => (row.type === 'income' ? -row.amount : row.amount);
  const net = roundToMinorUnit(signed(target) + signed(source), target.currency);
  const graded = withoutFieldConfidence(target.fieldConfidence, 'amount');

  const single = target.imageMetadata ?? source.imageMetadata;
  const absorbed = [...new Set([
    ...(target.imageMetadata?.mergedReceiptIds ?? []),
    ...(source.imageMetadata?.mergedReceiptIds ?? []),
    ...(source.imageMetadata?.receiptId !== undefined ? [source.imageMetadata.receiptId] : []),
  ])]
    .filter(id => id !== target.imageMetadata?.receiptId)
    .sort((a, b) => a - b);
  const imageMetadata = target.imageMetadata && source.imageMetadata
    ? {
        ...target.imageMetadata,
        wasMerged: true,
        mergedFromImages: [...new Set([
          ...imageSources(target.imageMetadata),
          ...imageSources(source.imageMetadata),
        ])].sort((a, b) => a - b),
        ...(absorbed.length ? { mergedReceiptIds: absorbed } : {}),
      }
    : single && { ...single };

  const tags = normalizeTags([...(target.tags ?? []), ...(source.tags ?? [])]);
  const suggestedTags = normalizeTags([...(target.suggestedTags ?? []), ...(source.suggestedTags ?? [])]);

  const merged: CategorizedImportTransaction = {
    ...target,
    type: net < 0 ? 'income' : 'expense',
    amount: Math.abs(net),
    location: target.location ?? source.location,
    receiptCountry: target.receiptCountry ?? source.receiptCountry,
    isDuplicate: false,
    selected: true,
    fieldConfidence: target.type === source.type ? graded : withoutFieldConfidence(graded, 'type'),
  };
  const doubt = withoutFieldDoubt(target.fieldDoubt, 'amount');
  if (doubt) merged.fieldDoubt = doubt;
  else delete merged.fieldDoubt;
  if (target.type !== source.type) {
    delete merged.movedCategory;
    delete merged.typeFlaggedAs;
  }
  if ((target.location ? target : source).placeAddedOnCard && merged.location) merged.placeAddedOnCard = true;
  else delete merged.placeAddedOnCard;
  if ((target.location ? target : source).countryPickedOnCard && merged.location?.country) merged.countryPickedOnCard = true;
  else delete merged.countryPickedOnCard;
  if (imageMetadata) merged.imageMetadata = imageMetadata;
  else delete merged.imageMetadata;
  if (tags.length) merged.tags = tags;
  else delete merged.tags;
  if (suggestedTags.length) merged.suggestedTags = suggestedTags;
  else delete merged.suggestedTags;
  delete merged.duplicateOf;
  const noteLines = [target.notes, source.notes]
    .filter((n): n is string => !!n?.trim())
    .map(n => n.trim());
  if (noteLines.length) merged.notes = noteLines.join('\n');
  else delete merged.notes;

  return merged;
}

/** What the review step says above the rows about how the batch was read. */
export interface ReviewNotices {
  /** A reader's answer stopped mid-row, so rows after the break are missing. */
  answerIncomplete: boolean;
  /**
   * The first PDF read only in part, by its figures, and how many other PDFs
   * in the batch were. Null when every PDF was read whole.
   */
  pagesTruncated: { read: number; total: number; others: number } | null;
}

/**
 * A batch's warnings, mapped once to the review step's notices.
 *
 * One call over every result the batch produced, not one per result: a
 * notice raised by the photos must not be lowered by a CSV beside them that
 * had nothing to say. Only the first truncated PDF is named by its figures —
 * a warning carries no file name, so a second set of figures could not say
 * which file it was — and the rest are counted so none goes unmentioned.
 */
export function reviewNoticesFrom(warnings: readonly ImportWarning[]): ReviewNotices {
  const truncated = warnings.filter(w => w.type === 'pages_truncated');
  const first = truncated[0];
  return {
    answerIncomplete: warnings.some(w => w.type === 'parse_error'),
    pagesTruncated: first ? { read: first.read, total: first.total, others: truncated.length - 1 } : null,
  };
}
