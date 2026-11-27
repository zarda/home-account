import { computed, inject, signal } from '@angular/core';
import { CategoryService } from './category.service';
import { CurrencyService } from './currency.service';
import { TranslationService } from './translation.service';
import {
  Budget,
  Category,
  FieldConfidence,
  Goal,
  MonthlyTotal,
  SearchIntent,
  SearchQueryContext,
  Transaction,
  TransactionLocation,
} from '../../models';
import {
  PromptId,
  RenderedPrompt,
  languageInstruction,
  renderBudgetSection,
  renderCategoryBreakdown,
  renderGoalSection,
  renderLargestExpenses,
  renderPreviousPeriodSection,
  renderPrompt,
} from '../prompts';
import { AI_ANSWER_INCOMPLETE } from '../utils/ai-error.utils';
import {
  applyCategorizations,
  buildCategoryPromptCatalog,
  CategoryRowType,
  fallbackCategoryFor,
  mapCategoryNameToId,
  matchCategoryName,
  UNCATEGORIZED_CATEGORY_CONFIDENCE,
} from '../utils/categorization.utils';
import { goalProgressAmount } from '../utils/goal-progress.utils';
import { applyTagSuggestions } from '../utils/tag-suggestion.utils';
import { parseModelJsonArray } from '../utils/llm-json.utils';
import { trimToLastCompleteSentence } from '../utils/llm-text.utils';
import { parseSearchIntent } from '../utils/nl-search.utils';
import {
  printedLocationSlot,
  readCountryCode,
  readCurrencyCode,
  modelTypeGrade,
  readFieldConfidence,
  readPrintedLocation,
  readReceiptTotal,
  readTransactionType,
} from '../utils/receipt-extraction.utils';
import { groupExpensesByCategoryWithCounts } from '../utils/transaction-aggregation.utils';
import { dayKey, parseDateInput } from '../utils/transaction-date.utils';
import {
  AIRequestOptions,
  CSVColumnMapping,
  CategorizedTransaction,
  CloudLLMProviderAdapter,
  ExtractedTransaction,
  MultiImageExtractedTransaction,
  NoteTranslation,
  ParsedReceipt,
  PreviousPeriodData,
  ProviderCapabilities,
  RawTransaction,
  TagSuggestionRow,
} from './llm-provider.interface';

/**
 * Rows per categorizeTransactions request. The binding constraint is the
 * answer, not the question: the prompt declares maxOutputTokens 800
 * (categorization.prompts.ts), and one answer entry —
 * {"index": 24, "categoryId": "entertainment_streaming", "confidence": 0.85}
 * — costs roughly 25-30 tokens with a long catalog id. 25 rows is ~750
 * tokens at the pessimistic end, inside the cap with headroom for fences
 * and whitespace. Past the cap the array truncates, the parse throws, and
 * every row in the request lands on the 0.1 fallback at once — which is
 * exactly what a whole-batch request did to a long CSV import.
 */
export const CATEGORIZE_CHUNK_SIZE = 25;

/**
 * The one direction a whole categorization batch can be offered a narrowed
 * catalog for. A single request builds one shared catalog for every row in
 * it (chunking only splits how many rows are asked about at once), so
 * narrowing it is only sound when every row agrees on a direction — one
 * untyped row, or a genuine mix, has to see everything.
 */
function batchRowType(transactions: RawTransaction[]): CategoryRowType | undefined {
  const [first, ...rest] = transactions;
  return first?.type && rest.every(t => t.type === first.type) ? first.type : undefined;
}

/** One model answer, as much of it as the shared operations need. */
export interface ProviderResponse {
  /** The answer text; empty when the provider returned none. */
  text: string;
  /**
   * True when generation stopped at the output-token ceiling rather than
   * because the model had finished. Only Gemini acts on it, to tell a
   * trailing list item from half of one, but every transport can answer it.
   */
  truncated: boolean;
}

/**
 * What every cloud provider service shares once the transport is set aside.
 *
 * Gemini, OpenAI and Claude implemented the same twenty-one operations three
 * times over. Only four things actually differed: the sentence a provider
 * throws when it has no client, the shape of the SDK call, how the answer is
 * dug out of the response, and the console prefix. Everything else — the
 * two-hundred-line spending-summary prologue, the category catalog, the
 * normalization of every extracted row — was copied, and copies drift. They
 * already had: see docs/prompts.md for the six ways the prompts diverged
 * before the registry, all of which were invisible until something compared
 * them.
 *
 * The inject() calls run in field initializers, which is valid because every
 * subclass is providedIn: 'root' and therefore constructed inside an
 * injection context. cloud-llm-provider.smoke.spec.ts proves that against the
 * real root injector rather than a TestBed.
 */
export abstract class CloudLLMProviderBase implements CloudLLMProviderAdapter {
  protected categoryService = inject(CategoryService);
  protected currencyService = inject(CurrencyService);
  protected translationService = inject(TranslationService);

  readonly isProcessing = signal<boolean>(false);
  readonly lastError = signal<string | null>(null);

  /**
   * True when the last operation's answer was cut short and only the rows
   * that arrived whole were kept.
   *
   * A signal beside `lastError` rather than a wider return type: the fact
   * describes the answer, not any row in it, and the rows that are missing
   * are precisely the ones with nowhere to carry a flag. Cleared at the start
   * of every operation by `run`, so it always describes the call the caller
   * just awaited.
   */
  readonly answerIncomplete = signal<boolean>(false);

  /**
   * Set by each provider's own initialization. Kept separate from
   * `isAvailable()`, which answers from the live client handle: the signal is
   * what the façade's computed status watches, so it has to change on a write
   * rather than on a read.
   */
  protected readonly available = signal<boolean>(false);
  readonly isAvailableSignal = computed(() => this.available());

  private armGeneration = 0;
  /** Every reinitialize and clear calls this first: an arm still loading its SDK is superseded. */
  protected supersedeArms(): number { return ++this.armGeneration; }
  protected isLatestArm(arm: number): boolean { return arm === this.armGeneration; }

  /** Console prefix and the noun in this provider's error sentences. */
  protected abstract readonly providerLabel: string;

  /** What this provider can do right now, as opposed to what it is asked to do. */
  abstract get capabilities(): ProviderCapabilities;

  abstract isAvailable(): boolean;

  /** Model ids are Gemini's alone: it is the only one with two model handles. */
  abstract reinitialize(
    apiKey?: string,
    textModelId?: string,
    visionModelId?: string
  ): Promise<void>;

  /**
   * Throw this provider's own 'not available' error when no text request can
   * be issued. The sentence is the provider's because it is what the user is
   * shown, and it names the thing they have to go and configure.
   */
  protected abstract assertTextTransport(): void;

  /**
   * The same, for a request carrying images. Separate because Gemini can be
   * configured for text and not for vision, and answers differently depending
   * on which prompt is asking.
   */
  protected abstract assertVisionTransport(promptId: PromptId): void;

  /**
   * Send a rendered prompt and hand back what came out.
   *
   * This — and its vision twin — is the seam the whole class exists to isolate:
   * the SDK call shape, the `renderedText` strategy each provider needs
   * (ADR 0005), and digging the answer out of that SDK's response. Nothing
   * above this line knows which provider it is talking to.
   *
   * The prompt id is passed because transport can legitimately depend on the
   * task: Gemini retries the insights prompts and no others, and routes the
   * image prompts to different model handles.
   */
  protected abstract sendText(
    promptId: PromptId,
    rendered: RenderedPrompt
  ): Promise<ProviderResponse>;

  /**
   * Send a rendered prompt with images attached.
   *
   * The images arrive as this app carries them — a data URL or a bare base64
   * string — because every SDK wants them differently: OpenAI takes a data
   * URL, Claude takes the payload and the media type apart, Gemini takes the
   * payload with a MIME type beside it. Stripping and re-adding a prefix in
   * the shared code would just be a fourth format nobody wants.
   */
  protected abstract sendVision(
    promptId: PromptId,
    rendered: RenderedPrompt,
    imagesBase64: string[],
    options?: AIRequestOptions
  ): Promise<ProviderResponse>;

  /**
   * The prose a caller should be shown, given what the model said.
   *
   * Identity apart from the trim. Gemini overrides it, because its models
   * draft before they answer and what has to come off depends on the task.
   */
  protected postProcessProse(promptId: PromptId, response: ProviderResponse): string {
    return response.text.trim();
  }

  /**
   * The caller's cancellation, in the shape every SDK call takes as its second
   * argument: Gemini's `generateContent`, OpenAI's `responses.create` and
   * Claude's `messages.create`. Gemini's `SingleRequestOptions` has only
   * optional fields, so this shape is assignable to it without the base
   * naming an SDK type.
   *
   * Undefined when there is nothing to cancel with, so a request without a
   * signal goes out exactly as it did before — the Gemini SDK wires up an
   * AbortController of its own for any options object it is handed.
   */
  protected requestOptions(options?: AIRequestOptions): { signal: AbortSignal } | undefined {
    return options?.signal ? { signal: options.signal } : undefined;
  }

  // ---------------------------------------------- running an operation

  /**
   * Run one operation: mark the service busy, and on failure record the
   * message, say so once, and rethrow.
   *
   * Rethrowing rather than answering with an empty result is the convention
   * settled in #183: an expired key or a billing cap has to reach parseAIError
   * and render as a typed error card, not as "no transactions found" — and the
   * strategy layer can only fall back to another provider on a throw, never on
   * a plausible empty result. This was three copied catch blocks, which is
   * exactly how the convention drifted in the first place.
   */
  protected async run<T>(operation: string, body: () => Promise<T>): Promise<T> {
    this.isProcessing.set(true);
    this.lastError.set(null);
    this.answerIncomplete.set(false);
    try {
      return await body();
    } catch (error) {
      this.lastError.set(error instanceof Error ? error.message : 'Unknown error');
      console.error(`[${this.providerLabel}] ${operation} failed:`, error);
      throw error;
    } finally {
      this.isProcessing.set(false);
    }
  }

  /**
   * Run an operation that has a usable answer of its own for failure.
   *
   * Three operations answer with a default instead of throwing: a category
   * suggestion, a batch categorization and a CSV mapping all have somewhere
   * sensible to land, and the import flow carries on. Nothing reaches
   * `lastError` on those paths — the user is never shown the failure, so a
   * message left behind would surface later against an unrelated request.
   */
  protected async runOrDefault<T>(
    operation: string,
    body: () => Promise<T>,
    fallback: () => T
  ): Promise<T> {
    this.isProcessing.set(true);
    try {
      return await body();
    } catch (error) {
      console.error(`[${this.providerLabel}] ${operation} failed:`, error);
      return fallback();
    } finally {
      this.isProcessing.set(false);
    }
  }

  /**
   * The rows of a JSON array answer, keeping what a cut-off answer did
   * deliver and recording that it was cut off.
   *
   * The receipt paths only. Categorization and tag suggestion parse their own
   * answers directly: those chunk their requests to fit the declared budget
   * (CATEGORIZE_CHUNK_SIZE) and degrade one chunk at a time through
   * `runOrDefault`, so a short answer there costs a fallback category rather
   * than rows the user can see missing.
   */
  protected parseRowsAnswer(text: string): unknown[] {
    const { rows, salvaged } = parseModelJsonArray(this.extractJson(text));
    if (salvaged) {
      this.answerIncomplete.set(true);
      console.warn(
        `[${this.providerLabel}] answer was cut short; kept ${rows.length} complete row(s)`
      );
    }
    return rows;
  }

  // ---------------------------------------------- receipt scanning

  async parseReceipt(imageBase64: string, options?: AIRequestOptions): Promise<ParsedReceipt> {
    this.assertVisionTransport('receiptParse');

    return this.run('receipt parsing', async () => {
      const rendered = renderPrompt('receiptParse');
      const response = await this.sendVision('receiptParse', rendered, [imageBase64], options);
      const parsed = JSON.parse(this.extractJson(response.text));
      const printed = readPrintedLocation(parsed.location, parsed.merchant);
      const country = readCountryCode(parsed.country);
      const parsedDate = parseDateInput(parsed.date);
      // Which way the money moved is the model's call on the type it was asked
      // for, read strictly and graded for review when it says income (ADR 0162).
      // The total is a magnitude whatever the model printed, and its sign is
      // never a witness for the direction (ADR 0147).
      const type = readTransactionType(parsed.type);
      const typeGrade = modelTypeGrade(type);
      const graded: FieldConfidence = {
        ...readFieldConfidence(parsed),
        // A date the model claimed to read clearly is not a real claim once
        // it turned out to be unreadable: `date` below is `now`, and a
        // confidence copied straight from the model would let the fallback
        // pass for a real reading downstream.
        ...(parsedDate === null ? { date: 0 } : {}),
        ...(typeGrade !== undefined ? { type: typeGrade } : {}),
      };

      return {
        merchant: parsed.merchant || 'Unknown',
        amount: Math.abs(Number(parsed.amount) || 0),
        type,
        currency: readCurrencyCode(parsed.currency),
        date: parsedDate ?? new Date(),
        items: parsed.items || [],
        receiptDetails: parsed.receiptDetails,
        suggestedCategory: this.mapCategoryNameToId(parsed.suggestedCategory),
        confidence: parsed.amount && parsed.merchant ? 0.85 : 0.5,
        receiptCount: Number(parsed.receiptCount) || 1,
        // Undefined when nothing was graded, so a source that cannot know stays
        // distinguishable from one that read the fields clearly.
        fieldConfidence: Object.keys(graded).length > 0 ? graded : undefined,
        // The 0 above is this function's, of a date the answer gave and
        // nothing could parse: the flag says so, and quotes no confidence.
        ...(parsedDate === null ? { fieldDoubt: { date: 'unread' as const } } : {}),
        ...(printed ? { location: printed } : {}),
        ...(country ? { receiptCountry: country } : {}),
      };
    });
  }

  /**
   * Read a statement or other multi-row document image into one row per line
   * item.
   *
   * The category a row names is resolved against the catalog here. It used to
   * be passed through raw on OpenAI and Claude, and the import flow reads that
   * field as a category id — so a statement row the model labelled "Groceries"
   * arrived as a category that does not exist.
   *
   * A row the answer left undated is dated today's day-key, which parses like
   * a date that was read, so it is marked dateUnread and its dateConfidence is
   * 0 whatever the model claimed.
   */
  async extractStatementTransactions(
    imageBase64: string,
    options?: AIRequestOptions
  ): Promise<ExtractedTransaction[]> {
    this.assertVisionTransport('statementTransactions');

    return this.run('statement extraction', async () => {
      const rendered = renderPrompt('statementTransactions');
      const response = await this.sendVision(
        'statementTransactions',
        rendered,
        [imageBase64],
        options
      );
      const extracted = this.parseRowsAnswer(response.text) as (ExtractedTransaction & {
        country?: unknown;
      })[];

      return extracted.map(t => ({
        date: t.date || dayKey(new Date()),
        description: t.description || 'Unknown',
        amount: Math.abs(t.amount || 0),
        type: readTransactionType(t.type),
        currency: readCurrencyCode(t.currency),
        category: this.matchedCategoryId(t.category),
        merchant: t.merchant,
        details: t.details,
        amountConfidence: t.amountConfidence,
        // A missing date is patched with today's day-key above, and that
        // string parses just fine — so a claimed dateConfidence must not
        // outlive the date it was claimed about.
        dateConfidence: t.date ? t.dateConfidence : 0,
        ...(t.date ? {} : { dateUnread: true as const }),
        ...this.countrySlots(t.country, readPrintedLocation(t.location, t.merchant)),
      }));
    });
  }

  /**
   * Read one image into transaction rows.
   *
   * The statement reader by default: a photo of one receipt is a statement
   * with one row, which is how OpenAI and Claude have always answered this.
   * Gemini overrides it with a prompt that folds the whole receipt body into a
   * single row's notes instead.
   */
  extractTransactionsFromImage(
    imageBase64: string,
    options?: AIRequestOptions
  ): Promise<ExtractedTransaction[]> {
    return this.extractStatementTransactions(imageBase64, options);
  }

  /**
   * Read several photos of the same receipt at once, grouped by receiptId and
   * deduplicated across the overlapping edges.
   *
   * An undated row is dated today, marked dateUnread and given a dateConfidence
   * of 0, as in extractStatementTransactions.
   */
  async extractTransactionsFromMultipleImages(
    imageBase64Array: string[],
    options?: AIRequestOptions
  ): Promise<MultiImageExtractedTransaction[]> {
    this.assertVisionTransport('multiImageReceipts');

    if (imageBase64Array.length === 0) {
      return [];
    }

    return this.run('multi-image extraction', async () => {
      const rendered = renderPrompt('multiImageReceipts', {
        imageCount: imageBase64Array.length,
      });
      const response = await this.sendVision(
        'multiImageReceipts',
        rendered,
        imageBase64Array,
        options
      );
      const extracted = this.parseRowsAnswer(response.text) as (MultiImageExtractedTransaction & {
        country?: unknown;
      })[];

      return extracted.map(t => ({
        date: t.date || dayKey(new Date()),
        description: t.description || 'Unknown',
        amount: Math.abs(t.amount || 0),
        type: readTransactionType(t.type),
        currency: readCurrencyCode(t.currency),
        category: this.matchedCategoryId(t.category),
        merchant: t.merchant,
        details: t.details,
        imageIndex: t.imageIndex ?? 0,
        confidence: t.confidence ?? 0.7,
        receiptId: t.receiptId ?? 1,
        receiptDetails: t.receiptDetails,
        receiptTotal: readReceiptTotal(t.receiptTotal),
        // Never the model's own claim: whether an item was deduplicated
        // across photos is decided later, by consolidation and reviewer
        // merges, which both write this mark themselves.
        wasMerged: false,
        mergedFromImages: t.mergedFromImages,
        // A missing date is patched with today's day-key above, and that
        // string parses just fine — so a claimed dateConfidence must not
        // outlive the date it was claimed about.
        dateConfidence: t.date ? t.dateConfidence : 0,
        ...(t.date ? {} : { dateUnread: true as const }),
        ...this.countrySlots(t.country, readPrintedLocation(t.location, t.merchant)),
      }));
    });
  }

  // ---------------------------------------------- categorization

  async suggestCategory(description: string, categories: Category[]): Promise<string> {
    this.assertTextTransport();

    return this.runOrDefault(
      'category suggestion',
      async () => {
        const categoryCatalog = categories
          .filter(c => !c.parentId && c.isActive)
          .map(c => `${c.id}: ${this.translateCategoryName(c.name)}`)
          .join('\n');

        const rendered = renderPrompt('categorySuggestion', { description, categoryCatalog });
        const suggestedId = this.postProcessProse(
          'categorySuggestion',
          await this.sendText('categorySuggestion', rendered)
        );

        // Validate the suggested ID exists
        const validCategory = categories.find(c => c.id === suggestedId);
        return validCategory?.id ?? 'other_expense';
      },
      () => 'other_expense'
    );
  }

  /** `grounding` is the user's own categorization history; omitted when RAG is off. */
  async categorizeTransactions(
    transactions: RawTransaction[],
    grounding?: string
  ): Promise<CategorizedTransaction[]> {
    this.assertTextTransport();

    const categories = this.categoryService.categories();
    // Every row typed and pointing the same way is the one case a single
    // shared catalog can safely narrow; anything else — one row untyped, or
    // rows pointing different ways — is offered every active category, and
    // applyCategorizations then files each typed row's answer under its own
    // side.
    const batchType = batchRowType(transactions);
    const categoryCatalog = buildCategoryPromptCatalog(
      categories,
      name => this.translateCategoryName(name),
      batchType
    );

    // One request per chunk, sequentially: applyCategorizations matches
    // answers by position within its chunk, so each request re-bases its
    // indices from zero, and a failed chunk degrades only its own rows.
    const results: CategorizedTransaction[] = [];
    for (let start = 0; start < transactions.length; start += CATEGORIZE_CHUNK_SIZE) {
      const chunk = transactions.slice(start, start + CATEGORIZE_CHUNK_SIZE);
      const answered = await this.runOrDefault(
        'batch categorization',
        async () => {
          const rendered = renderPrompt('categorizeTransactions', {
            categoryCatalog,
            grounding,
            rows: chunk.map((t, i) => ({
              index: i,
              description: t.description,
              amount: t.amount,
            })),
          });

          const response = await this.sendText('categorizeTransactions', rendered);
          const categorizations = JSON.parse(this.extractJson(response.text));

          return applyCategorizations(chunk, categorizations, categories);
        },
        // Every row of the failed chunk lands on its own fallback category —
        // an income row on other_income, same as a resolved one would — at a
        // confidence low enough that the review step flags all of them; the
        // other chunks keep their real answers.
        () =>
          chunk.map(t => ({
            ...t,
            suggestedCategoryId: fallbackCategoryFor(t.type),
            confidence: UNCATEGORIZED_CATEGORY_CONFIDENCE,
          }))
      );
      results.push(...answered);
    }

    return results;
  }

  /**
   * Tags for each row, drawn only from the tags this account already uses.
   *
   * Chunked like categorization and for the same reason: the answer is what
   * the output budget has to hold, and each request re-bases its indices from
   * zero so `applyTagSuggestions` can match by position within its own chunk.
   */
  async suggestTags(
    rows: TagSuggestionRow[],
    vocabulary: string[],
    grounding?: string
  ): Promise<string[][]> {
    this.assertTextTransport();

    const vocabularyList = vocabulary.map(tag => `- ${tag}`).join('\n');
    const results: string[][] = [];
    for (let start = 0; start < rows.length; start += CATEGORIZE_CHUNK_SIZE) {
      const chunk = rows.slice(start, start + CATEGORIZE_CHUNK_SIZE);
      const answered = await this.runOrDefault(
        'tag suggestion',
        async () => {
          const rendered = renderPrompt('suggestTags', {
            vocabulary: vocabularyList,
            grounding,
            rows: chunk.map((row, i) => ({ ...row, index: i })),
          });
          const response = await this.sendText('suggestTags', rendered);
          return applyTagSuggestions(chunk.length, JSON.parse(this.extractJson(response.text)), vocabulary);
        },
        // A failed chunk suggests nothing for its rows; the others keep their answers.
        () => chunk.map(() => [])
      );
      results.push(...answered);
    }
    return results;
  }

  async detectCSVMapping(headers: string[], sampleRows: string[][]): Promise<CSVColumnMapping> {
    this.assertTextTransport();

    return this.runOrDefault(
      'CSV mapping detection',
      async () => {
        const rendered = renderPrompt('csvMapping', { headers, sampleRows });
        const response = await this.sendText('csvMapping', rendered);
        return JSON.parse(this.extractJson(response.text)) as CSVColumnMapping;
      },
      // The conventional column order, which the user can correct in the
      // mapping step either way.
      () => ({
        dateColumn: headers[0] || 'date',
        descriptionColumn: headers[1] || 'description',
        amountColumn: headers[2] || 'amount',
        dateFormat: 'MM/DD/YYYY',
        hasHeader: true,
      })
    );
  }

  // ---------------------------------------------- search

  /**
   * Interpret a natural-language search query.
   *
   * Deliberately the one operation that neither records nor logs a failure:
   * search degrades to keyword matching by catching this, so the user sees
   * results rather than an error, and recording one would leave a message to
   * be reported later against something else.
   */
  async interpretSearchQuery(query: string, context: SearchQueryContext): Promise<SearchIntent> {
    this.assertTextTransport();

    this.isProcessing.set(true);
    try {
      const rendered = renderPrompt('searchQuery', { query, context });
      const response = await this.sendText('searchQuery', rendered);
      return parseSearchIntent(JSON.parse(this.extractJson(response.text)), context);
    } finally {
      this.isProcessing.set(false);
    }
  }

  // ---------------------------------------------- insights

  /**
   * Describe an already-computed spending pattern in prose.
   *
   * Takes a pre-built aggregate context rather than transactions: the insights
   * feature sends numbers and category names only, never a description, note or
   * merchant string. Facts in, prose out.
   */
  async generatePatternNarrative(context: string, locale: string): Promise<string> {
    this.assertTextTransport();

    this.isProcessing.set(true);
    try {
      const rendered = renderPrompt('patternNarrative', {
        context,
        locale,
        languageInstruction: this.getLanguageInstruction(),
      });
      const response = await this.sendText('patternNarrative', rendered);
      return trimToLastCompleteSentence(this.postProcessProse('patternNarrative', response));
    } finally {
      this.isProcessing.set(false);
    }
  }

  async generateSpendingSummary(
    transactions: Transaction[],
    period: string,
    baseCurrency: string,
    previousPeriodData?: PreviousPeriodData | null,
    budgets?: Budget[],
    goals?: Goal[],
    ragContext?: string
  ): Promise<string> {
    this.assertTextTransport();

    return this.run('summary generation', async () => {
      const categories = this.categoryService.categories();

      // Reads the base-currency snapshot each transaction was written with
      // (docs/money-snapshots.md), so a summary generated after the live
      // rate moves still totals the same as the report PDF and every other
      // screen over the same period.
      const toBaseCurrency = (t: Transaction) => this.currencyService.amountInBase(t, baseCurrency);
      // Prompt amounts: plain digits, no sub-digits for zero-decimal currencies
      const fmt = (value: number) => this.currencyService.formatAmount(value, baseCurrency);

      // The shared fold, read by the breakdown and the budget lines. It breaks
      // an exact tie by category id, so a tie at rank five sends the same
      // category on every run.
      const byCategory = groupExpensesByCategoryWithCounts(transactions, toBaseCurrency);

      const totalIncome = transactions
        .filter(t => t.type === 'income')
        .reduce((sum, t) => sum + toBaseCurrency(t), 0);

      const totalExpense = transactions
        .filter(t => t.type === 'expense')
        .reduce((sum, t) => sum + toBaseCurrency(t), 0);

      const categoryBreakdown = renderCategoryBreakdown(
        byCategory
          .slice(0, 5)
          .map(row => ({
            name: this.translateCategoryName(categories.find(c => c.id === row.categoryId)?.name),
            total: fmt(row.total),
            count: row.count,
          })),
        baseCurrency
      );

      // Build individual transactions list (recent + largest)
      const expenseTransactions = transactions.filter(t => t.type === 'expense');
      const largestExpenses = renderLargestExpenses(
        [...expenseTransactions]
          .sort((a, b) => toBaseCurrency(b) - toBaseCurrency(a))
          .slice(0, 5)
          .map(t => ({
            description: t.description,
            amount: fmt(toBaseCurrency(t)),
            categoryName: this.translateCategoryName(
              categories.find(c => c.id === t.categoryId)?.name
            ),
          })),
        baseCurrency
      );

      // Build historical comparison section
      let historicalSection = '';
      if (previousPeriodData && (previousPeriodData.income > 0 || previousPeriodData.expense > 0)) {
        historicalSection = renderPreviousPeriodSection({
          baseCurrency,
          previousIncome: fmt(previousPeriodData.income),
          previousExpense: fmt(previousPeriodData.expense),
          incomeChangePercent: previousPeriodData.income > 0
            ? ((totalIncome - previousPeriodData.income) / previousPeriodData.income * 100).toFixed(1)
            : 'N/A',
          expenseChangePercent: previousPeriodData.expense > 0
            ? ((totalExpense - previousPeriodData.expense) / previousPeriodData.expense * 100).toFixed(1)
            : 'N/A',
        });
      }

      // Build budget section
      let budgetSection = '';
      if (budgets && budgets.length > 0) {
        budgetSection = renderBudgetSection(
          budgets.map(b => {
            const categorySpent = byCategory.find(row => row.categoryId === b.categoryId)?.total ?? 0;
            // Convert budget amount to base currency for comparison
            const budgetAmountInBaseCurrency = this.currencyService.convert(
              b.amount,
              b.currency,
              baseCurrency
            );
            return {
              name: b.name,
              spent: fmt(categorySpent),
              limit: fmt(budgetAmountInBaseCurrency),
              percentUsed: budgetAmountInBaseCurrency > 0
                ? (categorySpent / budgetAmountInBaseCurrency * 100)
                : 0,
            };
          }),
          baseCurrency
        );
      }

      let goalSection = '';
      if (goals && goals.length > 0) {
        goalSection = renderGoalSection(
          goals.map(g => {
            // Goals convert like budgets: compare in the base currency.
            // "Saved" is the full progress — manual contributions plus
            // linked transactions — matching what the card shows.
            const targetInBase = this.currencyService.convert(g.targetAmount, g.currency, baseCurrency);
            const savedInBase = this.currencyService.convert(
              goalProgressAmount(g),
              g.currency,
              baseCurrency
            );
            return {
              name: g.name,
              saved: fmt(savedInBase),
              target: fmt(targetInBase),
              percentSaved: targetInBase > 0 ? (savedInBase / targetInBase * 100) : 0,
            };
          }),
          baseCurrency
        );
      }

      const rendered = renderPrompt('spendingSummary', {
        period,
        baseCurrency,
        totalIncome: fmt(totalIncome),
        totalExpense: fmt(totalExpense),
        net: fmt(totalIncome - totalExpense),
        transactionCount: transactions.length,
        categoryBreakdown,
        largestExpenses,
        historicalSection,
        budgetSection,
        goalSection,
        grounding: ragContext,
        languageInstruction: this.getLanguageInstruction(),
      });

      const response = await this.sendText('spendingSummary', rendered);
      return (
        this.postProcessProse('spendingSummary', response) ||
        'Unable to generate spending summary.'
      );
    });
  }

  async getFinancialAdvice(
    summary: MonthlyTotal,
    baseCurrency: string,
    period = 'this month'
  ): Promise<string> {
    this.assertTextTransport();

    return this.run('financial advice', async () => {
      const savingsRate = summary.income > 0
        ? ((summary.income - summary.expense) / summary.income * 100)
        : 0;
      const fmt = (value: number) => this.currencyService.formatAmount(value, baseCurrency);

      const rendered = renderPrompt('financialAdvice', {
        period,
        baseCurrency,
        income: fmt(summary.income),
        expense: fmt(summary.expense),
        balance: fmt(summary.balance),
        savingsRate,
        balanceIsNegative: summary.balance < 0,
        languageInstruction: this.getLanguageInstruction(),
      });

      const response = await this.sendText('financialAdvice', rendered);
      return (
        this.postProcessProse('financialAdvice', response) ||
        'Keep tracking your expenses to better understand your spending patterns.'
      );
    });
  }

  // ---------------------------------------------- translation

  /**
   * Read a note back in the app's own language.
   *
   * Bookkeeping like the narrative's — busy while it runs, and the failure
   * reaches the caller as the provider threw it — because the answer is a lens
   * over one note the user is looking at, not a step in a pipeline: the caller
   * shows the failure beside the note it asked about, and a message left in
   * `lastError` would be reported later against an unrelated request.
   *
   * A cut-off answer is refused rather than salvaged. The receipt paths keep
   * the rows that arrived whole because a row is self-contained; a translation
   * cut short is a shorter note, and nothing on screen would tell the reader
   * that the lines they cannot read any more were dropped rather than absent.
   */
  async translateText(text: string): Promise<NoteTranslation> {
    this.assertTextTransport();

    this.isProcessing.set(true);
    try {
      const rendered = renderPrompt('translateNote', {
        text,
        languageInstruction: this.getLanguageInstruction(),
      });
      const response = await this.sendText('translateNote', rendered);
      return this.mapTranslationResponse(response);
    } finally {
      this.isProcessing.set(false);
    }
  }

  /**
   * Read a receipt photo back in the app's own language.
   *
   * The vision twin of `translateText`, sharing its bookkeeping and its
   * answer mapping — only the transport and the prompt differ, because a
   * photo carries no text to hand the model directly.
   */
  async translateReceiptImage(
    imageBase64: string,
    options?: AIRequestOptions
  ): Promise<NoteTranslation> {
    this.assertVisionTransport('translateReceiptImage');

    this.isProcessing.set(true);
    try {
      const rendered = renderPrompt('translateReceiptImage', {
        languageInstruction: this.getLanguageInstruction(),
      });
      const response = await this.sendVision(
        'translateReceiptImage',
        rendered,
        [imageBase64],
        options
      );
      return this.mapTranslationResponse(response);
    } finally {
      this.isProcessing.set(false);
    }
  }

  /**
   * The `{ translation, sourceLanguage }` mapping both translation methods
   * share — refused, per translateText's docblock above, rather than
   * salvaged when the answer is cut short or carries no translation.
   */
  private mapTranslationResponse(response: ProviderResponse): NoteTranslation {
    if (response.truncated) {
      throw new Error(AI_ANSWER_INCOMPLETE);
    }

    const parsed = JSON.parse(this.extractJson(response.text));
    if (typeof parsed?.translation !== 'string' || parsed.translation.trim() === '') {
      throw new Error(AI_ANSWER_INCOMPLETE);
    }
    return {
      text: parsed.translation,
      // The source language is what the answer is labelled with, so an
      // absent one costs a label rather than the translation.
      sourceLanguage: typeof parsed.sourceLanguage === 'string' ? parsed.sourceLanguage : '',
    };
  }

  /**
   * The JSON payload inside a model's answer.
   *
   * The greedy bracket match is enough wherever the model was asked for JSON
   * and answered with it, possibly fenced. Gemini overrides this: its models
   * narrate before the JSON, so it counts brackets instead.
   */
  protected extractJson(text: string): string {
    const cleaned = text.replace(/```json\n?/g, '').replace(/```\n?/g, '');
    const jsonMatch = cleaned.match(/[[{][\s\S]*[\]}]/);
    if (jsonMatch) {
      return jsonMatch[0];
    }
    return cleaned.trim();
  }

  /** The locale sentence appended to any prompt whose answer the user reads. */
  protected getLanguageInstruction(): string {
    return languageInstruction(this.translationService.currentLocale());
  }

  /**
   * Category names of default categories are stored as i18n keys
   * (e.g. categoryNames.groceries) — translate them before they reach a
   * prompt, otherwise the model echoes the raw key into the insights text.
   */
  protected translateCategoryName(name?: string): string {
    return name ? this.translationService.t(name) : 'Other';
  }

  /**
   * Resolve whatever the model called a category onto a catalog id. The one
   * caller is a receipt read, which can finish before the account's catalog
   * has loaded; it resolves against the shipped catalog until then.
   */
  protected mapCategoryNameToId(categoryName: unknown): string {
    return mapCategoryNameToId(
      categoryName,
      this.categoryService.categoriesOrDefaults(),
      name => this.translateCategoryName(name)
    );
  }

  /**
   * The catalog id when the model's answer resolves — by id, by a shipped
   * locale's display name, or by keyword — and undefined when it does not.
   * The extraction rows use this rather than mapCategoryNameToId because an
   * unrecognized answer must stay distinguishable from a deliberate "Other":
   * a truthy other_expense wears the extraction-named confidence grade
   * downstream and overrides the categorization ladder's real answer on the
   * multi-image path. (ADR 0046)
   */
  protected matchedCategoryId(categoryName: unknown): string | undefined {
    const match = matchCategoryName(
      categoryName,
      this.categoryService.categories(),
      name => this.translateCategoryName(name)
    );
    return match.matched ? match.id : undefined;
  }

  /**
   * The location slot, with the country filed inside it when an address was
   * read, plus the country as a mark on the row either way. The mark is what
   * the currency ladder reads; the address is what the transaction keeps.
   */
  protected countrySlots(
    country: unknown,
    printed: string | undefined
  ): { location?: TransactionLocation; receiptCountry?: string } {
    const code = readCountryCode(country);
    return {
      ...printedLocationSlot(printed, code),
      ...(code ? { receiptCountry: code } : {}),
    };
  }
}
