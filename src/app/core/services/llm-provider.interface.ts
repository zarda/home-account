import { Signal, WritableSignal } from '@angular/core';
import {
  Budget,
  BudgetPeriod,
  Category,
  CategorySource,
  FieldConfidence,
  FieldDoubt,
  Goal,
  MonthlyTotal,
  SearchIntent,
  SearchQueryContext,
  Transaction,
  TransactionLocation,
} from '../../models';
import type { CategoryRowType } from '../utils/categorization.utils';

/**
 * What the providers hand back, declared where the contract that uses them
 * lives.
 *
 * These used to be declared in gemini.service.ts and imported from there by
 * this file, by the other two providers, and by a dozen callers — so the
 * interface every provider implements depended on one of its implementers,
 * and OpenAI could not be read without opening Gemini. They describe an
 * extraction result, not a Gemini result; nothing here is provider-specific.
 */
export interface ParsedReceipt {
  merchant: string;
  /** The total as a magnitude: a refund is the sum given back, never a negative figure. `type` says which way it moved. */
  amount: number;
  /**
   * Which way the money moved, as the model read it: `income` only on an exact
   * "income" answer (readTransactionType), a purchase for every other answer
   * and for none. Never read off the sign of the total.
   */
  type: 'income' | 'expense';
  currency: string;
  date: Date;
  items?: ReceiptItem[];
  receiptDetails?: string;          // Full receipt content reproduced line by line
  suggestedCategory: string;
  confidence: number;
  receiptCount?: number;            // Distinct receipts visible in the photo (defaults to 1)
  /**
   * How clearly the model read the total and the date. The receipt prompt has
   * always asked for these; nothing used to carry them out of the response,
   * so a blurred total looked exactly like a crisp one.
   */
  fieldConfidence?: FieldConfidence;
  /** Why a grade above is under the bar where the app stamped it: here, a date the answer gave that does not parse. */
  fieldDoubt?: FieldDoubt;
  location?: string;                // branch/address as printed, absent when none
  /** ISO 3166-1 alpha-2 the model concluded the receipt was issued in; absent when it could not say. A review-step mark, never written. */
  receiptCountry?: string;
}

export interface ReceiptItem {
  name: string;
  amount: number;
}

export interface RawTransaction {
  description: string;
  amount: number;
  date: Date;
  /**
   * Present only when the caller already knows the row's direction — the
   * categorization ladder's two typed callers. Absent for every other caller,
   * which keeps its categorization behavior exactly as before: every
   * type-based filter and check in categorization.utils runs only when this
   * is set.
   */
  type?: CategoryRowType;
}

export interface CategorizedTransaction extends RawTransaction {
  suggestedCategoryId: string;
  confidence: number;
  /**
   * Where `confidence` came from, when something named the category:
   * `reported` for a categorizer answer that carried its own number, `model`
   * for one graded at the default because it carried none, and `memory` and
   * `reader` from the ladder's callers. Absent on a floor and a fallback.
   */
  categorySource?: CategorySource;
}

/**
 * One row offered to the tag suggester.
 *
 * The prompt's own `SuggestTagsRow` is this plus the index it answers by; the
 * index belongs to the request's chunking rather than to the row, and this
 * file may not import from the prompts directory.
 */
export interface TagSuggestionRow {
  description: string;
  merchant?: string;
  details?: string;
}

export interface PreviousPeriodData {
  income: number;
  expense: number;
}

export interface ExtractedTransaction {
  date: string;
  description: string;
  amount: number;
  type: 'income' | 'expense';
  currency: string;
  category?: string;               // Transaction category (e.g., Groceries, Gas, etc.)
  merchant?: string;               // Specific merchant/business name
  details?: string;                // Additional details (card last 4 digits, reference number, etc.)
  amountConfidence?: number;       // How legible the amount was (0-1); absent when unreported
  dateConfidence?: number;         // How legible the date was (0-1); absent when unreported
  /**
   * Set by receipt consolidation beside the review grade it stamps on the
   * amount: the amount is the sum of the lines read, no printed total having
   * been reported, or the reported total is far from that sum. Absent where
   * `amountConfidence` is the reader's own.
   */
  amountBasis?: FieldDoubt['amount'];
  /**
   * The answer gave no date and the reader patched in today's, grading it 0.
   * Set beside that 0, so the flag never quotes it as a confidence.
   */
  dateUnread?: true;
  /**
   * How firmly the app holds this row's `type`, from `modelTypeGrade`: set
   * on an income verdict by receipt consolidation (a lone line's own type or
   * a group's net) and by Gemini's single-row `receiptSummary` reader (ADRs
   * 0162, 0185). Absent on a purchase and on every statement, CSV or backup
   * row, whose type carries no grade.
   */
  typeConfidence?: number;
  // The optional fields a transaction can hold and an import source may or
  // may not answer. Absent means "nobody looked" — no producer defaults any
  // of them, so a slot only carries a value somebody actually read.
  note?: string;
  tags?: string[];
  location?: TransactionLocation;
  period?: BudgetPeriod;
  isRecurring?: boolean;
  recurringId?: string;
  /** ISO 3166-1 alpha-2 the model concluded the receipt was issued in; absent when it could not say. A review-step mark, never written. */
  receiptCountry?: string;
}

export interface MultiImageExtractedTransaction extends ExtractedTransaction {
  imageIndex: number;             // Which image this item came from (0-based)
  confidence: number;             // OCR/extraction confidence (0-1)
  receiptId?: number;             // AI-assigned receipt group (items from same receipt share same ID)
  receiptDetails?: string;        // Full receipt content reproduced line by line
  // Printed grand total for this receiptId group, reported once on the last
  // item (same convention as receiptDetails). Consolidation takes the first
  // value present in the group.
  receiptTotal?: number;
  wasMerged?: boolean;            // True if deduplicated from multiple images
  mergedFromImages?: number[];    // Indices of images where this appeared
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

/**
 * A note as another language reads it, and the language it was written in.
 *
 * `sourceLanguage` is named in the *target* language, because it is shown to
 * the person reading the translation — "Japanese" under an English UI. It is
 * the model's own reading of the note rather than a tag anything can be
 * filtered by, and neither field is ever written back to the transaction: the
 * translation is a view of a note, not a second copy of it.
 */
export interface NoteTranslation {
  text: string;
  sourceLanguage: string;
}

/** True when an error message indicates a rate limit / quota exhaustion. */
export function isRateLimitMessage(message: string): boolean {
  const lower = message.toLowerCase();
  return lower.includes('429') || lower.includes('resource_exhausted') ||
    lower.includes('rate limit') || lower.includes('quota exceeded') ||
    lower.includes('too many requests');
}

/**
 * What a provider can actually do, as opposed to what it is asked to do.
 *
 * Nothing in the app detected this before: Gemini's vision methods failed at
 * the point of use with 'Gemini Vision model not available', and OpenAI and
 * Claude simply assumed every catalog model was multimodal. Declaring it lets
 * the façade choose a provider that can serve the request, and lets a caller
 * fail with a sentence the user can act on rather than an SDK error.
 */
export interface ProviderCapabilities {
  /** Can accept images as input. */
  vision: boolean;
}

/**
 * Per-request options every extraction method accepts.
 *
 * `signal` exists because the import timeouts were a `Promise.race` with
 * nothing on the losing side: the UI gave up after sixty seconds and the
 * request carried on uploading and downloading in the background. On a metered
 * or roaming connection that is the user's money, spent on a result no longer
 * on its way to anywhere.
 */
export interface AIRequestOptions {
  signal?: AbortSignal;
}

/**
 * The contract every cloud provider service satisfies.
 *
 * `CloudLLMProviderService` used to dispatch to the three services through a
 * `switch (provider)` per method with nothing enforcing that they offered the
 * same surface — they were duck-typed, so "OpenAI never got this method" was a
 * runtime fallthrough rather than a compile error. That is the same gap that
 * let each service keep its own quietly diverging copy of every prompt.
 *
 * Named `CloudLLMProviderAdapter` rather than `LLMProvider`, which already
 * means `'gemini' | 'openai' | 'claude'` in the models barrel.
 */
export interface CloudLLMProviderAdapter {
  readonly capabilities: ProviderCapabilities;

  isAvailable(): boolean;
  readonly isAvailableSignal: Signal<boolean>;
  readonly isProcessing: WritableSignal<boolean>;
  readonly lastError: WritableSignal<string | null>;
  /** True when the last operation kept only what a cut-off answer delivered. */
  readonly answerIncomplete: WritableSignal<boolean>;

  /**
   * Gemini alone takes model ids, because it is the only provider with
   * separate text and vision model handles.
   */
  reinitialize(apiKey?: string, textModelId?: string, visionModelId?: string): Promise<void>;

  // Receipt scanning
  parseReceipt(imageBase64: string, options?: AIRequestOptions): Promise<ParsedReceipt>;
  extractTransactionsFromImage(
    imageBase64: string,
    options?: AIRequestOptions
  ): Promise<ExtractedTransaction[]>;
  extractTransactionsFromMultipleImages(
    imageBase64Array: string[],
    options?: AIRequestOptions
  ): Promise<MultiImageExtractedTransaction[]>;
  /**
   * Read a statement or other multi-row document into one row per line item.
   *
   * Distinct from the receipt methods, which collapse a photo into a single
   * transaction. A statement screenshot has no single total to extract.
   */
  extractStatementTransactions(
    imageBase64: string,
    options?: AIRequestOptions
  ): Promise<ExtractedTransaction[]>;

  // Categorization
  suggestCategory(description: string, categories: Category[]): Promise<string>;
  /** `grounding` is the user's own categorization history; omitted when RAG is off. */
  categorizeTransactions(
    transactions: RawTransaction[],
    grounding?: string
  ): Promise<CategorizedTransaction[]>;
  /** Tags drawn only from `vocabulary`; `grounding` as for categorization. */
  suggestTags(
    rows: TagSuggestionRow[],
    vocabulary: string[],
    grounding?: string
  ): Promise<string[][]>;
  detectCSVMapping(headers: string[], sampleRows: string[][]): Promise<CSVColumnMapping>;

  // Search
  interpretSearchQuery(query: string, context: SearchQueryContext): Promise<SearchIntent>;

  // Insights
  /**
   * `baseCurrency` is required, not defaulted, on every insights method that
   * takes it: a new call site has to say which currency the amounts are in.
   * It used to default to `'USD'`, silently labelling a non-dollar ledger.
   */
  generateSpendingSummary(
    transactions: Transaction[],
    period: string,
    baseCurrency: string,
    previousPeriodData?: PreviousPeriodData | null,
    budgets?: Budget[],
    goals?: Goal[],
    ragContext?: string
  ): Promise<string>;
  generatePatternNarrative(context: string, locale: string): Promise<string>;
  getFinancialAdvice(
    summary: MonthlyTotal,
    baseCurrency: string,
    period?: string
  ): Promise<string>;

  // Translation
  /**
   * Read a stored note back in the app's own language.
   *
   * Takes the note's text rather than the transaction, for the reason the
   * pattern narrative takes a pre-built context: this is the one operation
   * whose input is a string the user typed, and nothing else on the record has
   * any business travelling with it.
   */
  translateText(text: string): Promise<NoteTranslation>;
  /**
   * Read a photographed receipt back in the app's own language.
   *
   * The `translateText` twin for the image case: the receipt never leaves
   * the photo, so nothing here reads it into a string first. Needs a
   * vision-capable provider, which `CloudLLMProviderService` checks before
   * resolving one.
   */
  translateReceiptImage(imageBase64: string, options?: AIRequestOptions): Promise<NoteTranslation>;
}
