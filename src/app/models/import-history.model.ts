import { Timestamp } from '@angular/fire/firestore';
import type { BudgetPeriod } from './budget.model';
import type { TransactionLocation } from './transaction.model';
import type { LLMProvider } from './user.model';
import type { ReceiptAttemptDiagnostics } from '../core/services/ai-types';

export type ImportSource = 'csv' | 'pdf' | 'image' | 'json';
export type ImportFileType = 'bank_csv' | 'bank_pdf' | 'receipt_image' | 'screenshot' | 'credit_card' | 'spreadsheet' | 'generic_csv' | 'backup_json';
export type ImportStatus = 'pending' | 'processing' | 'completed' | 'partial' | 'failed';

/** Which surface ran the receipt. Absent on imports that were not a receipt attempt. */
export type ReceiptDoor = 'camera' | 'wizard' | 'form' | 'queue';
export type ReceiptEngine = 'cloud' | 'native';
/**
 * The closed set a failed attempt is filed under: parseAIError's classes plus
 * the three the pipeline itself decides — no engine configured, an engine
 * that answered with nothing, and an offline queue write that failed.
 */
export type ReceiptFailureClass =
  | 'rate_limit' | 'auth' | 'network' | 'quota' | 'server' | 'timeout' | 'incomplete'
  | 'no_provider' | 'nothing_extracted' | 'queue_write' | 'unknown';

export interface ImportCurrencyTotals {
  currency: string;
  income: number;
  expenses: number;
}

export interface ImportHistory {
  id: string;
  userId: string;
  importedAt: Timestamp;
  source: ImportSource;
  fileType: ImportFileType;
  /**
   * The file a record is named by. A record made from several images and
   * nothing else, at the camera or in the upload area, holds the first
   * image's name here and their count in `imageCount`, and its heading words
   * the two from the catalog. A batch that mixes images with another kind of
   * file is named by its first file alone, with no count; the record of its
   * photos' failed scan is made from the photos alone and counts them. A
   * record stored before the count was kept holds an English name written
   * whole, *3 images* or *3 images (first.jpg, ...)*, and is read as stored.
   */
  fileName: string;
  /** How many images a record was made from, kept when there were two or more. */
  imageCount?: number;
  fileSize: number;
  transactionCount: number;
  successCount: number;
  skippedCount: number;
  errorCount: number;
  totalIncome: number;
  totalExpenses: number;
  /**
   * What the write actually landed, per currency and whole in each, in the
   * order the currencies were first seen. Absent on records completed before
   * the field existed: `totalIncome`/`totalExpenses` are a raw sum across
   * whatever currencies the batch carried, so they are meaningful only for a
   * one-currency import — which is why they are kept for those records and
   * not read for these.
   */
  totalsByCurrency?: ImportCurrencyTotals[];
  status: ImportStatus;
  errors?: ImportError[];
  duplicatesSkipped: number;
  /**
   * Rows saved without their photo because the image quota refused the
   * upload. Distinct from `errorCount` on purpose: the transaction landed,
   * so routing this through the error list would re-offer a saved row for a
   * second import. Absent when no photo was skipped.
   */
  receiptsSkipped?: number;
  /**
   * Rows saved without their photos because the upload failed, as opposed to
   * `receiptsSkipped`, where the images hit the account's quota. Two figures
   * because the two need different things from the user: one is a plan limit,
   * the other a file that could not be sent.
   */
  receiptsFailed?: number;
  /**
   * IDs of the transactions this import created, in selected-row order,
   * successes only (`length === successCount`). Absent on a record that has
   * not completed yet, on an import where every row failed, on records
   * completed before this field was added, and on the doors that write no
   * success record at all (the queue, and the form's single scan, whose
   * transaction is the record — ADR 0065). The form's multi-receipt review
   * does write one, door `form`.
   */
  transactionIds?: string[];
  /**
   * Written rows whose type the reader flagged, whatever side each stands on
   * now (`countTypeAnswers` over the rows the write took). Absent when no
   * landed row was flagged, and on records completed before the field existed.
   */
  typesFlagged?: number;
  /**
   * Written rows whose type the reader flagged and which stand on the other
   * side now: the reviewer's flip stood. A row flipped and flipped back is
   * flagged and not flipped. Absent when none was, so an absent figure and a
   * zero mean the same thing.
   */
  typesFlipped?: number;
  /**
   * How the attempt ran, recorded for receipts only. Written at extraction
   * time for a failed attempt and at confirm time for a successful one.
   * Every slot is optional because a CSV import has none of them.
   */
  door?: ReceiptDoor;
  engine?: ReceiptEngine;
  /** The engine that ran first and lost. Absent when the preferred engine answered. */
  fellBackFrom?: ReceiptEngine;
  provider?: LLMProvider;
  errorType?: ReceiptFailureClass;
  durationMs?: number;
}

/**
 * What a batch of `files` images is named by: the first one's name, and the
 * count beside it when there are two or more. The count is a number, never
 * words, so the record's heading can word it in the reader's language.
 */
export function namedByImages(files: readonly { name: string }[]): Pick<ImportResult, 'fileName' | 'imageCount'> {
  return {
    fileName: files[0]?.name ?? '',
    ...(files.length > 1 ? { imageCount: files.length } : {}),
  };
}

/** The receipt-attempt slots of a record, as a caller hands them to the writer. */
export type ImportProvenance = Pick<
  ImportHistory,
  'door' | 'engine' | 'fellBackFrom' | 'provider' | 'errorType' | 'durationMs'
>;

/**
 * What a completed import records: the counters and totals the write landed.
 * The one shape the importer builds and the history service stores, so a
 * field added here reaches the record without a second list to keep in step.
 */
export type ImportCompletion = Pick<
  ImportHistory,
  | 'transactionCount' | 'successCount' | 'skippedCount' | 'errorCount'
  | 'totalIncome' | 'totalExpenses' | 'totalsByCurrency'
  | 'duplicatesSkipped' | 'errors'
  | 'receiptsSkipped' | 'receiptsFailed' | 'transactionIds'
  | 'typesFlagged' | 'typesFlipped'
>;

export interface ImportError {
  /** The review row's id at the time of the write, which the wizard re-offers by. */
  transactionId?: string;
  field?: string;
  message: string;
  /**
   * The thrown error's own `code`, when it carried a string one — a
   * Firestore rejection's is a stable identifier (`permission-denied`,
   * `unavailable`, …); `message` on the same error is prose meant for a
   * console, not a reader, and never contains the code as a substring.
   * Absent for an error that carried none, which `importFailureKey` then
   * reads by `message` alone.
   */
  code?: string;
  originalValue?: string;
}

export interface ImagePositionMetadata {
  imageIndex: number;
  imageId: string;
  confidenceScore: number;
  wasMerged?: boolean;
  mergedFromImages?: number[];
  receiptId?: number;
  /**
   * Receipt groups a reviewer merge folded into this row, other than the
   * row's own; the planner treats each as already carrying its photo.
   */
  mergedReceiptIds?: number[];
}

/**
 * Per-field extraction confidence, 0–1.
 *
 * Only the fields a misread actually costs something: an amount that is
 * wrong is money recorded wrong, a date that is wrong lands the transaction
 * in the wrong period, and a type that is wrong books money that came back
 * as money spent, off by twice the amount. A misread description is visible
 * at a glance and harmless.
 */
export interface FieldConfidence {
  amount?: number;
  date?: number;
  /**
   * Graded only where something on the receipt spoke to which way the money
   * moved (ADR 0162): every income verdict an on-device reader reaches, and
   * an expense whose reading was ambiguous. A purchase nothing contradicts
   * carries no `type` at all, so absence means "nothing said otherwise", not
   * "unread". The cloud receipt readers grade every income reading; a
   * statement's or a backup's type is never graded.
   */
  type?: number;
}

/** Below this, a field is worth the reviewer's attention before importing. */
export const VERIFY_FIELD_THRESHOLD = 0.7;

/**
 * Whether a grade sends its field to the reviewer. A grade under the bar does;
 * one exactly at it passes. An ungraded field is nobody's doubt: CSV and JSON
 * rows have no reader to grade them, and flagging every one would train the
 * user to ignore the marker.
 */
export function gradeNeedsVerification(grade: number | undefined): boolean {
  return grade !== undefined && grade < VERIFY_FIELD_THRESHOLD;
}

/**
 * Amount confidence for a consolidated row whose amount is a guess (item sum,
 * because the model reported no printed total) or a suspect read (the reported
 * total disagrees wildly with the item sum). Sits under VERIFY_FIELD_THRESHOLD
 * (0.7) so the preview table's needs-verify chip fires; deliberately not
 * written to the row's `confidence`, which gates engine fallback at 0.4.
 * Also the grade of an on-device total the text parser disputes
 * (`disputedAmountGrade` in `receipt-amount-grade.utils.ts`).
 * `receipt-consolidation.ts` exports it too, the path the specs take.
 */
export const REVIEW_AMOUNT_CONFIDENCE = 0.5;

/**
 * Where a row's category grade came from. A grade is a number on one scale
 * whatever stamped it, and most of them are policy: only `reported` is a
 * figure a categorizer returned about the category itself. The review card's
 * chip chooses its sentence on this and never on the grade's value, and
 * quotes a percentage for `reported` alone (ADR 0045's rule: a grade names
 * its source).
 *
 * - `memory`: a merchant the reviewer filed before (`CATEGORY_MEMORY_CONFIDENCE`).
 * - `reviewer`: picked on the card.
 * - `backup`: a backup's own id, still held by the account on the row's side.
 * - `file`: a CSV's Category cell, matched exactly against the catalogue.
 * - `reader`: named by a cloud reader while it read the receipt or statement.
 * - `device`: named on the device; its grade measures the text, not the category.
 * - `reported`: a categorizer's answer that carried its own number, from 0 to 1.
 * - `model`: a categorizer's answer that carried none, or one off that scale;
 *   its grade is the default `applyCategorizations` gives it, not a figure the
 *   categorizer said.
 *
 * Absent on a floor or a fallback: nothing named the category the row shows.
 */
export type CategorySource = 'memory' | 'reviewer' | 'backup' | 'file' | 'reader' | 'device' | 'reported' | 'model';

/**
 * Why consolidation doubts a cloud amount it stamped a review grade on.
 *
 * - `itemSum`: no printed total was read, and the amount is the sum of the
 *   lines that were.
 * - `totalDisagrees`: the printed total is far from that sum.
 */
export type AmountBasis = 'itemSum' | 'totalDisagrees';

/**
 * Why the device's text parser doubts the total it read: its
 * `amountDemotion`, name for name.
 *
 * - `tender`: a larger figure was read as the cash handed over.
 * - `aside`: a figure in parentheses with words was passed over, or is the
 *   one read.
 * - `count`: a larger whole number was read as a count or a code.
 * - `discount`: a larger figure was passed over as the price before a
 *   discount, or kept where a figure of its value is printed negative.
 * - `unmarked`: a larger figure prints no currency mark, and was read as the
 *   total or passed over for a marked one.
 */
export type AmountDemotion = 'tender' | 'aside' | 'count' | 'discount' | 'unmarked';

/**
 * Why a field's grade is under the bar where no reader measured it. The
 * grade still sends the field to the reviewer; this says what the flag may
 * claim, so the sentence quotes no confidence nothing reported.
 *
 * - `amount`: consolidation's reason on a cloud row ({@link AmountBasis}),
 *   the text parser's on a row it read on the device ({@link AmountDemotion}).
 * - `date: 'unread'`: no date was given, or the one given does not parse;
 *   the date shown is today's.
 */
export interface FieldDoubt {
  amount?: AmountBasis | AmountDemotion;
  date?: 'unread';
}

/** The rule a row looks like, as offered on the review card. Never written. */
export interface RecurringMatchSuggestion {
  id: string;
  name: string;
  /** What the source said about isRecurring before the link, restored when it is declined. */
  sourceIsRecurring?: boolean;
}

/** Which rung of the currency ladder spoke: the receipt, the phone's position, the session's last choice, or the device locale (`suggestCurrency`, #156). */
export type CurrencySuggestionReason = 'receipt' | 'position' | 'session' | 'locale';

/** A currency offered for a row whose currency fell back. Offered, never applied in bulk (ADR 0062); never written. */
export interface CurrencySuggestion {
  code: string;
  /** Alpha-2 of the country the rung answered from; absent on the session rung, which remembers a code and not a place. */
  country?: string;
  reason: CurrencySuggestionReason;
}

export interface CategorizedImportTransaction {
  id: string;
  description: string;
  amount: number;
  currency: string;
  date: Date;
  type: 'income' | 'expense';
  suggestedCategoryId: string;
  categoryConfidence: number;
  /**
   * A review-step mark, never written: where `categoryConfidence` came from.
   * Set by whichever site files the category, cleared by one that files a
   * fallback over it, carried by the spread through a split and a merge's
   * target. See {@link CategorySource}.
   */
  categorySource?: CategorySource;
  /**
   * How sure the reader was that it read the amount and the date correctly
   * (a cloud model's own report, or the device's policy: `readOnDevice`),
   * and — where something on the receipt spoke to it — the type.
   *
   * Separate from categoryConfidence, which is about where the transaction
   * belongs rather than whether it was read right. The extraction confidence
   * used to be collapsed into categoryConfidence and lost, so a blurry total
   * looked exactly like a clear one in the preview — and the amount is the
   * field a misread costs the most.
   *
   * Absent means the source could not report it (CSV, JSON, a manual row).
   * A `type` missing from it means something else: nothing on the receipt
   * said the row was other than the type it shows.
   */
  fieldConfidence?: FieldConfidence;
  /**
   * A review-step mark, never written: the row was read on the device, so
   * its amount and date grades are the reader's policy (the text parser's
   * evidence tiers and demotions, the cross-check's agreement and dispute
   * grades), and no model reported them; on the regex lane no model ran at
   * all. A doubted amount's flag then names the scan instead of quoting a
   * percentage, as the type's flag always has (ADR 0162). A doubted date
   * keeps the assumed wording on the card: the converter dates every grade
   * under the bar today (`resolveImportDate`), so no device row reaches the
   * card with a doubted date still standing, and the date's scan sentence
   * is the form's. Set by `convertStrategyResultToCategories` from the
   * row's `source`, carried by the spread through a split and a merge's
   * target, and absent on every other door's rows.
   */
  readOnDevice?: true;
  /**
   * A review-step mark, never written: why an amount or date grade is under
   * the bar where the app stamped it and no reader measured it, or why the
   * device's text parser doubted the total it read. Travels like
   * `readOnDevice`, except that an edit answering a field's flag takes that
   * field's reason with its grade (`withoutFieldDoubt`): a typed amount, a
   * split and a merge's target lose the amount's, a date answer the date's.
   * A row doubted on both keeps the reason for the field nobody touched, and
   * a row with none left reads `undefined`. See {@link FieldDoubt}.
   */
  fieldDoubt?: FieldDoubt;
  /**
   * True when `currency` is the account's base currency because the source
   * reported none — a fallback, not a reading. The review step marks it the
   * way it marks a low-confidence amount; the confirm step never writes it.
   */
  currencyFellBack?: boolean;
  /**
   * True when `date` is "now" rather than something read off the source — a
   * review-step mark like `currencyFellBack`, never written to a document. A
   * wrong date landing on today is easy to spot and fix; the same error
   * buried under a misread day in the past is not.
   */
  dateAssumed?: boolean;
  /**
   * True alongside `dateAssumed` when the parsed value was read clearly and
   * still cannot be right — more than a day ahead or more than ten calendar
   * years back — rather than unreadable. Never written to a document, same
   * as `dateAssumed`: the distinction is for the review step's tooltip,
   * which needs to say "too far off" rather than "couldn't read it".
   */
  dateImplausible?: boolean;
  /**
   * A review-step mark like `dateAssumed`, never written to a document: the
   * reviewer answered the date question — kept the date, or picked one.
   * Every date answer on the card sets it while clearing `dateAssumed`,
   * `dateImplausible` and the date's grade, so an answered row stops looking
   * flagged and is not asked again.
   */
  dateReviewed?: true;
  /**
   * A review-step mark, never written: the row this one was split off from
   * (`splitImportRow`). A row carrying it attaches its own photos rather
   * than joining its receipt's group (`planReceiptAttachments`) and is
   * never mistaken for its original's duplicate (`sameSplit`) — it is a
   * transaction of its own the reviewer made on purpose, not a repeat.
   */
  splitFrom?: string;
  /**
   * A review-step mark, never written: the reviewer changed what this row
   * says on the card — a field's value, a date answer, a split or a merge.
   * Set by each of those handlers rather than by the card's shared row
   * replacement, which also carries selection, a duplicate overrule, a
   * dismissed currency offer and a recurring link: answers about the row
   * that cost nothing to give again. Remove asks first on a row carrying it
   * (`rowCarriesReviewerWork`).
   */
  editedOnCard?: true;
  /**
   * A review-step mark, never written: the place on this row is one the
   * reviewer gave it on the card, not one the import proposed. Set when a
   * place name is committed on the card, a proposed place renamed included,
   * and when a country is picked on a row that had neither a location nor a
   * receipt country; a proposed place whose country alone is changed stays
   * proposed. Cleared when the location is removed or leaves the row with
   * its last fact, and when a typed name is emptied over a country the
   * reviewer did not pick (`countryPickedOnCard`). The location chip's remove reads it to say which place
   * it takes away (`import.removeTypedLocation`, else
   * `import.removeLocation`). A split carries it on both halves, and a
   * merge takes it from whichever row gave the survivor its location
   * (`mergeImportRows`).
   */
  placeAddedOnCard?: true;
  /**
   * A review-step mark, never written: the country in this row's location
   * is one the reviewer picked on the card for a row that had no country,
   * neither in a location nor from the receipt. A country picked in place of
   * a proposed one is not marked, as a proposed place whose country alone is
   * changed stays proposed. Cleared when the country is withdrawn or the
   * location removed. Read at one point only: when a typed place name is
   * emptied and a country is left under it, `placeAddedOnCard` stays if this
   * mark stands and goes if it does not, since the name was the only part of
   * a proposed place the reviewer had given. Without it a name typed over a
   * proposed country could not be told from one typed over a picked one once
   * both are marked `placeAddedOnCard`. A split carries it on both halves
   * and a merge takes it with the location (`mergeImportRows`).
   */
  countryPickedOnCard?: true;
  /**
   * A review-step mark, never written: the category a change of side moved
   * off this row, with the grade it held there and that grade's source. A flip that finds the
   * row's category on the wrong side files the row on the new side's
   * catch-all and remembers what it had; a flip back restores it at its
   * grade (`categoryOnSide`). A pick on the card forgets it, a split
   * carries it on both halves, a merge between two rows of one side keeps
   * the target's, and a merge across sides drops it; the re-file that
   * follows (`mergeInto`) writes a fresh one only where it moves the
   * survivor's category.
   */
  movedCategory?: { suggestedCategoryId: string; categoryConfidence: number; categorySource?: CategorySource };
  /**
   * A review-step mark, never written: the type the reader flagged on this
   * row, kept once a flip answers the flag. The flip drops the type grade
   * (the flag asked its question and was answered), and with it the only
   * record that the reader doubted the row, so the flip files the type it
   * stood on here (`answerTypeFlag`) and the batch can still count the
   * flags raised and the ones the reviewer overturned (`countTypeAnswers`).
   * The first verdict stays through a second flip. A pick or edit on the
   * card never touches it, a split carries it on both halves, a merge
   * between two rows of one side keeps the target's, and a merge across
   * sides deletes it.
   */
  typeFlaggedAs?: 'income' | 'expense';
  merchant?: string;
  notes?: string;
  isDuplicate: boolean;
  /**
   * The stored transaction the row matched, from the check's
   * `existingTransactionId`, when the verdict came from history. A
   * within-batch verdict leaves it unset: the earlier row it repeats is a
   * batch row id, not a document.
   */
  duplicateOf?: string;
  selected: boolean;
  imageMetadata?: ImagePositionMetadata;
  tags?: string[];
  /** What the suggester offered, so the confirm step can record what was removed. Never written. */
  suggestedTags?: string[];
  location?: TransactionLocation;
  /** A review-step mark, never written: the country the reader concluded the receipt was issued in. */
  receiptCountry?: string;
  /** A review-step mark, never written: what `suggestCurrency` offers while `currencyFellBack` stands (currency-suggestion.utils.ts, #156). */
  currencySuggestion?: CurrencySuggestion;
  period?: BudgetPeriod;
  isRecurring?: boolean;
  /** The active rule this row looks like, offered unchecked. Never written. */
  recurringMatch?: RecurringMatchSuggestion;
  /**
   * Set when the user accepted the offered link, or carried from a backup row
   * whose rule this account still holds.
   */
  recurringId?: string;
  /**
   * A review-step mark, never written as such: the conversion a backup row
   * was stored with — its rate, never its converted figure. The card can
   * change the amount after the file was read (an edit, a split, a merge),
   * and `addTransaction` writes a snapshot verbatim, so the confirm step
   * converts the row's amount at the moment it is written. `currency` is the
   * one the rate converts from; a row whose currency no longer matches it is
   * converted at today's rate instead.
   */
  fileRate?: { exchangeRate: number; baseCurrency: string; currency: string };
  /**
   * A review-step mark, never written: the catalog key `importFailureKey`
   * resolved the last time this row's own confirm attempt was refused.
   * Absent on a row nobody has tried yet, and cleared by every edit the card
   * marks with `editedOnCard`: it describes the row as it was submitted, not
   * as the reviewer has since changed it. Read instead of `ImportError.message`
   * itself, which is a raw code or a provider's English — not this codebase's
   * to put on screen untranslated.
   */
  importFailure?: string;
  /**
   * A review-step mark, never written: how many confirm attempts this row's
   * id has now failed. The wizard's partial branch increments it per failure
   * and returns the row deselected once it reaches 2 — re-offering the same
   * refusal forever would be a loop with no way out, and re-selecting a
   * set-aside row is the reviewer's own choice, not something a third
   * automatic attempt should assume. A split clears it on both halves, the
   * one keeping the id included: neither is the row that was refused.
   */
  importAttempts?: number;
}

export interface DuplicateCheck {
  transactionId: string;
  isDuplicate: boolean;
  /**
   * `within_batch` means the row duplicates another row in the same import,
   * rather than something already stored. Overlapping exports are the usual
   * cause — the same charge appearing in two files, or twice on one statement.
   *
   * `recurring_occurrence` means the stored row is an occurrence the scheduler
   * posted for the rule this row was *offered*. Detection runs before the card
   * can accept or decline, so the flag keys on the match, not on the link, and
   * `markDuplicates` deselects the row like any other duplicate; declining the
   * link afterwards does not re-run detection, while an edit to the row's
   * date, amount, type or description does.
   */
  matchType: 'exact' | 'likely' | 'possible' | 'within_batch' | 'recurring_occurrence' | 'none';
  /**
   * What the row matched: a stored transaction's document id for every
   * history match type, the earlier batch row's id for `within_batch`, and
   * unset for `none`. Only the document id reaches the row's `duplicateOf`.
   */
  existingTransactionId?: string;
  confidence: number;
}

export interface CSVColumnMapping {
  dateColumn: string;
  descriptionColumn: string;
  amountColumn: string;
  debitColumn?: string;
  creditColumn?: string;
  typeColumn?: string;
  categoryColumn?: string;
  dateFormat: string;
  hasHeader: boolean;
}

export interface MultiImageMetadata {
  totalImages: number;
}

/**
 * What an import door is doing right now, named rather than narrated: the
 * wizard resolves the name through the catalogs, because a line the user
 * reads lives there (ADR 0036) and a door has no business writing English.
 * One step also carries the figures its line interpolates.
 */
export type ProcessingStep =
  | { name: 'reading' | 'extracting' | 'categorizing' | 'duplicates' }
  | { name: 'readingImage'; done: number; total: number };

/**
 * What the camera-capture dialog is doing right now, resolved through the
 * catalogs the same way ProcessingStep is (see above) — a separate type
 * because this door's steps are its own, not the service's.
 */
export type CaptureStatus =
  | { name: 'analyzing' }
  | { name: 'processingImages'; count: number }
  | { name: 'queueing' };

export interface ImportResult {
  source: ImportSource;
  fileType: ImportFileType;
  fileName: string;
  /** How many images the result was read from, when two or more; `fileName` is then the first one's name. */
  imageCount?: number;
  fileSize: number;
  rawData?: string;
  transactions: CategorizedImportTransaction[];
  confidence: number;
  warnings: ImportWarning[];
  duplicates: DuplicateCheck[];
  sourceFiles?: File[];
  multiImageMetadata?: MultiImageMetadata;
  /** How the receipt engine ran, when one did. Absent for CSV, PDF and JSON. */
  diagnostics?: ReceiptAttemptDiagnostics;
}

/**
 * Something about how a result was read that its rows cannot show. The
 * review step is the only reader (`reviewNoticesFrom`): what a row already
 * says — its grade, its duplicate flag — is not repeated here.
 *
 * - `parse_error`: the reader's answer stopped mid-row and only the rows it
 *   finished were kept. `message` is never shown: the step words it from
 *   the catalog.
 * - `pages_truncated`: a PDF longer than the page cap, of which only the
 *   first `read` of `total` pages were read. Figures, not a sentence: the
 *   step words it in the reader's language (ADR 0036).
 */
export type ImportWarning =
  | { type: 'parse_error'; message: string }
  | { type: 'pages_truncated'; read: number; total: number };

export interface ImportPreview {
  transactions: CategorizedImportTransaction[];
  totalIncome: number;
  totalExpenses: number;
  duplicateCount: number;
  selectedCount: number;
}
