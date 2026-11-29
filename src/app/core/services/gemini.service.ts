import { Injectable } from '@angular/core';
import type {
  GoogleGenerativeAI,
  GenerativeModel,
  GenerateContentResult,
} from '@google/generative-ai';
import { CloudLLMProviderBase, ProviderResponse } from './cloud-llm-provider.base';
import { DEFAULT_TEXT_MODEL, DEFAULT_VISION_MODEL } from '../config/ai-models';
import {
  modelTypeGrade,
  readConfidence,
  readCurrencyCode,
  readPrintedLocation,
  readReceiptTotal,
  readTransactionType,
} from '../utils/receipt-extraction.utils';
import {
  trimToLastCompleteSentence,
  dropIncompleteTrailingLine,
  dropNonCjkSentences,
  protectDecimalPoints,
  restoreDecimalPoints,
} from '../utils/llm-text.utils';
import {
  JSON_ONLY_PREAMBLE,
  PROMPTS,
  PromptId,
  ProsePromptId,
  RenderedPrompt,
  renderPrompt,
} from '../prompts';
import {
  AIRequestOptions,
  ExtractedTransaction,
  MultiImageExtractedTransaction,
  ProviderCapabilities,
  isRateLimitMessage,
} from './llm-provider.interface';
import { environment } from '../../../environments/environment';
import { dayKey } from '../utils/transaction-date.utils';

export type {
  CSVColumnMapping,
  CategorizedTransaction,
  ExtractedTransaction,
  MultiImageExtractedTransaction,
  ParsedReceipt,
  PreviousPeriodData,
  RawTransaction,
  ReceiptItem,
} from './llm-provider.interface';

/** One task's clean-up of a trimmed Gemini prose answer. */
type ProseFix = (text: string, response: ProviderResponse) => string;

@Injectable({ providedIn: 'root' })
export class GeminiService extends CloudLLMProviderBase {
  protected readonly providerLabel = 'Gemini';

  private genAI: GoogleGenerativeAI | null = null;
  private textModel: GenerativeModel | null = null;
  private visionModel: GenerativeModel | null = null;
  private currentApiKey: string | null = null;
  private currentTextModelId = DEFAULT_TEXT_MODEL;
  private currentVisionModelId = DEFAULT_VISION_MODEL;

  constructor() {
    super();
    void this.initializeGemini(this.supersedeArms());
  }

  private async initializeGemini(
    arm: number,
    customApiKey?: string,
    textModelId?: string,
    visionModelId?: string
  ): Promise<void> {
    const apiKey = customApiKey || (environment as { geminiApiKey?: string }).geminiApiKey;

    if (!apiKey || apiKey.startsWith('${')) {
      this.clear();
      return;
    }

    const finalTextModel = textModelId || this.currentTextModelId;
    const finalVisionModel = visionModelId || this.currentVisionModelId;

    if (apiKey === this.currentApiKey && this.genAI) {
      if (finalTextModel !== this.currentTextModelId || finalVisionModel !== this.currentVisionModelId) {
        this.textModel = this.genAI.getGenerativeModel({ model: finalTextModel });
        this.visionModel = this.genAI.getGenerativeModel({ model: finalVisionModel });
        this.currentTextModelId = finalTextModel;
        this.currentVisionModelId = finalVisionModel;
      }
      return;
    }

    try {
      const { GoogleGenerativeAI } = await this.loadSdk();
      if (!this.isLatestArm(arm)) return;
      this.genAI = new GoogleGenerativeAI(apiKey);

      this.textModel = this.genAI.getGenerativeModel({ model: finalTextModel });
      this.visionModel = this.genAI.getGenerativeModel({ model: finalVisionModel });
      this.currentApiKey = apiKey;
      this.currentTextModelId = finalTextModel;
      this.currentVisionModelId = finalVisionModel;
      this.available.set(true);
    } catch (error) {
      if (!this.isLatestArm(arm)) return;
      console.error('[GeminiService] ✗ Failed to initialize:', error);
      this.genAI = null;
      this.textModel = null;
      this.visionModel = null;
      this.currentApiKey = null;
      this.available.set(false);
    }
  }

  /** Seam for the on-demand SDK import so the load step can be substituted. */
  protected loadSdk(): Promise<typeof import('@google/generative-ai')> {
    return import('@google/generative-ai');
  }

  /**
   * Reinitialize Gemini with a new API key and/or models.
   * Used when user provides their own API key or changes model selection in settings.
   */
  reinitialize(apiKey?: string, textModelId?: string, visionModelId?: string): Promise<void> {
    return this.initializeGemini(this.supersedeArms(), apiKey, textModelId, visionModelId);
  }

  /**
   * Tear the client down and report unavailable.
   *
   * Distinct from `reinitialize()` with no key, which falls back to the build's
   * environment key — right at start-up, wrong at sign-out. On a build that
   * ships one, clearing via reinitialize would re-arm Gemini under the
   * departing account's key and leave it available to the next account.
   */
  clear(): void {
    this.supersedeArms();
    this.genAI = null;
    this.textModel = null;
    this.visionModel = null;
    this.currentApiKey = null;
    this.available.set(false);
  }

  /** Check if Gemini is available */
  isAvailable(): boolean {
    return this.genAI !== null && this.textModel !== null;
  }

  /**
   * Gemini is the only provider with separate text and vision handles, so it is
   * the only one that can be available for text while unable to see an image —
   * every vision method here used to fail at the point of use with 'Gemini
   * Vision model not available' rather than being routed around.
   */
  override get capabilities(): ProviderCapabilities {
    return { vision: this.visionModel !== null };
  }

  /**
   * Vision transport: one call carrying the prompt and the images, on
   * whichever handle serves this prompt.
   *
   * Gemini is the only provider with two model handles, so it is the only one
   * where "which model reads the image" is a question with an answer. The
   * receipt paths have always tried the text model first — the more capable of
   * the two — with the vision model as the rate-limit fallback. The statement
   * path has only ever used the vision model, which is the one the user chose
   * for reading images; routing it anywhere else would quietly change which
   * model reads their bank statement.
   */
  protected sendVision(
    promptId: PromptId,
    rendered: RenderedPrompt,
    imagesBase64: string[],
    options?: AIRequestOptions
  ): Promise<ProviderResponse> {
    return this.generateWithMedia(
      this.visionModelsFor(promptId),
      rendered,
      imagesBase64.map(image => ({
        mimeType: 'image/jpeg',
        data: image.replace(/^data:[^;,]+;base64,/, ''),
      })),
      options
    );
  }

  protected assertVisionTransport(promptId: PromptId): void {
    if (promptId === 'statementTransactions') {
      this.assertVisionModel();
      return;
    }
    if (!this.textModel && !this.visionModel) {
      throw new Error('Gemini model not available');
    }
  }

  private visionModelsFor(promptId: PromptId): (GenerativeModel | null)[] {
    return promptId === 'statementTransactions'
      ? [this.visionModel]
      : [this.textModel, this.visionModel];
  }

  private assertVisionModel(): void {
    if (!this.visionModel) {
      throw new Error('Gemini Vision model not available');
    }
  }

  /**
   * One generateContent call carrying inline media, tried against each handle
   * in turn and moving on only when the last one was rate-limited. Any other
   * failure is the answer: retrying a malformed request on a second model
   * spends a second quota to get the same error.
   */
  private async generateWithMedia(
    models: (GenerativeModel | null)[],
    rendered: RenderedPrompt,
    media: { mimeType: string; data: string }[],
    options?: AIRequestOptions
  ): Promise<ProviderResponse> {
    const handles = models.filter((model): model is GenerativeModel => model !== null);
    let lastError: unknown;

    for (const model of handles) {
      try {
        const result = await model.generateContent({
          contents: [{
            role: 'user',
            parts: [
              { text: this.renderedText(rendered) },
              ...media.map(inlineData => ({ inlineData })),
            ],
          }],
          generationConfig: this.generationConfig(rendered),
        }, this.requestOptions(options));

        return { text: result.response.text(), truncated: this.hitTokenLimit(result) };
      } catch (error) {
        lastError = error;
        const message = error instanceof Error ? error.message : String(error);
        if (this.isRateLimitError(message) && model !== handles[handles.length - 1]) {
          console.warn('[GeminiService] Model rate-limited, trying the fallback model');
          continue;
        }
        break;
      }
    }

    throw lastError;
  }

  /**
   * One photo read as a single summary row, carrying the whole receipt body
   * as notes.
   *
   * The one operation where Gemini answers a different prompt from the other
   * two, which is why the receiptSummary call site is here rather than in the
   * base: OpenAI and Claude go straight to statement extraction and get a row
   * per line item.
   */
  override async extractTransactionsFromImage(
    imageBase64: string,
    options?: AIRequestOptions
  ): Promise<ExtractedTransaction[]> {
    this.assertVisionModel();

    return this.run('image extraction', async () => {
      const rendered = renderPrompt('receiptSummary');
      const response = await this.generateWithMedia(
        [this.visionModel],
        rendered,
        [{ mimeType: 'image/jpeg', data: imageBase64.replace(/^data:[^;,]+;base64,/, '') }],
        options
      );

      const receiptData = JSON.parse(this.extractJsonStrict(response.text));
      const dateConfidence = readConfidence(receiptData.dateConfidence);
      const amountConfidence = readConfidence(receiptData.amountConfidence);
      const type = readTransactionType(receiptData.type);
      const typeGrade = modelTypeGrade(type);

      return [{
        date: receiptData.date || dayKey(new Date()),
        description: receiptData.merchant || 'Receipt',
        amount: Math.abs(receiptData.totalAmount || 0),
        type,
        currency: readCurrencyCode(receiptData.currency),
        merchant: receiptData.merchant,
        category: this.matchedCategoryId(receiptData.suggestedCategory),
        details: receiptData.receiptDetails || receiptData.itemsSummary ||
          receiptData.items || receiptData.description || '',
        ...this.countrySlots(receiptData.country, readPrintedLocation(receiptData.location, receiptData.merchant)),
        ...(amountConfidence !== undefined ? { amountConfidence } : {}),
        ...(typeGrade !== undefined ? { typeConfidence: typeGrade } : {}),
        ...(receiptData.date
          ? (dateConfidence !== undefined ? { dateConfidence } : {})
          : { dateConfidence: 0, dateUnread: true as const }),
      }];
    });
  }

  /**
   * One photo goes through the itemizing prompt, which reports where on the
   * receipt each line was found so overlapping photos can be reconciled.
   * Several go to the shared multi-image path.
   */
  override async extractTransactionsFromMultipleImages(
    imageBase64Array: string[],
    options?: AIRequestOptions
  ): Promise<MultiImageExtractedTransaction[]> {
    this.assertVisionTransport('multiImageReceipts');

    if (imageBase64Array.length === 1) {
      return this.extractWithPositionMetadata(imageBase64Array[0], 0, options);
    }
    return super.extractTransactionsFromMultipleImages(imageBase64Array, options);
  }

  /** One image, itemized into a row per purchased item. */
  private async extractWithPositionMetadata(
    imageBase64: string,
    imageIndex: number,
    options?: AIRequestOptions
  ): Promise<MultiImageExtractedTransaction[]> {
    this.assertVisionModel();

    return this.run('image itemization', async () => {
      const rendered = renderPrompt('receiptItems');
      const response = await this.generateWithMedia(
        [this.visionModel],
        rendered,
        [{ mimeType: 'image/jpeg', data: imageBase64.replace(/^data:[^;,]+;base64,/, '') }],
        options
      );
      const extracted = this.parseRowsAnswer(response.text) as (Partial<MultiImageExtractedTransaction> & {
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
        imageIndex: imageIndex,
        confidence: t.confidence ?? 0.7,
        receiptId: t.receiptId ?? 1,
        receiptDetails: t.receiptDetails,
        receiptTotal: readReceiptTotal(t.receiptTotal),
        wasMerged: false,
        ...this.countrySlots(t.country, readPrintedLocation(t.location, t.merchant)),
        ...(t.date
          ? (t.dateConfidence !== undefined ? { dateConfidence: t.dateConfidence } : {})
          : { dateConfidence: 0, dateUnread: true as const }),
      }));
    });
  }


  protected assertTextTransport(): void {
    if (!this.textModel) {
      throw new Error('Gemini text model not available');
    }
  }

  /**
   * Text transport: one call on the text handle.
   *
   * The insights prompts get the retrying variant and no others. The dashboard
   * asks for the summary and the advice within a second of each other, which
   * is enough to trip a free-tier per-minute limit, and those two have no
   * answer of their own to fall back on — categorization and search do, so for
   * them a retry would only delay the default they were always going to use.
   */
  protected async sendText(
    promptId: PromptId,
    rendered: RenderedPrompt
  ): Promise<ProviderResponse> {
    this.assertTextTransport();

    const request = {
      contents: [{ role: 'user', parts: [{ text: this.renderedText(rendered) }] }],
      generationConfig: this.generationConfig(rendered),
    };
    const result = PROMPTS[promptId].feature === 'insights'
      ? await this.generateTextWithRetry(request)
      : await this.textModel!.generateContent(request);

    return { text: result.response.text(), truncated: this.hitTokenLimit(result) };
  }

  /**
   * What has to come off a Gemini answer before the user sees it, per task.
   *
   * Every entry here is a property of the model rather than of the prompt, which
   * is why it lives beside the transport and not in the registry (ADR 0005):
   * Gemma drafts several attempts before its final one, and in CJK locales the
   * English sentences left in an answer are draft commentary rather than
   * anything the user asked for.
   *
   * Keyed by every prose prompt the registry declares, so a new one is a
   * compile error here until it is given an entry. A field rather than a module
   * constant because the fixes read this instance's model and locale.
   */
  private readonly proseFixes: Record<ProsePromptId, ProseFix> = {
    categorySuggestion: text => this.filterReasoningContext(text),
    patternNarrative: text => this.dropDraftLanguage(text),
    spendingSummary: (text, response) => {
      const filtered = this.currentTextModelId.includes('gemma-4')
        ? this.filterReasoningContext(text)
        : text;
      return dropIncompleteTrailingLine(filtered, { dropListItems: response.truncated });
    },
    financialAdvice: text => {
      const filtered = this.currentTextModelId.includes('gemma-4')
        ? this.filterReasoningContextForAdvice(text)
        : text;
      return trimToLastCompleteSentence(this.dropDraftLanguage(filtered));
    },
  };

  protected override postProcessProse(
    promptId: PromptId,
    response: ProviderResponse
  ): string {
    const text = response.text.trim();
    const fixes: Partial<Record<PromptId, ProseFix>> = this.proseFixes;
    const fix = fixes[promptId];
    return fix ? fix(text, response) : text;
  }

  /** In CJK locales, an English-only sentence is leftover draft commentary. */
  private dropDraftLanguage(text: string): string {
    const locale = this.translationService.currentLocale();
    return locale === 'tc' || locale === 'ja' ? dropNonCjkSentences(text) : text;
  }

  /**
   * Render a registry prompt into the text Gemini should receive.
   *
   * The JSON-only preamble is added here rather than written into the prompts
   * because it is a Gemini quirk: its models otherwise narrate their reasoning
   * ahead of the JSON and the parse fails. OpenAI and Claude need no such
   * warning, and when the preamble lived in the prompt text it was one of the
   * reasons the three copies of each prompt drifted apart.
   */
  private renderedText(rendered: RenderedPrompt): string {
    const preamble = rendered.expects === 'json' ? `${JSON_ONLY_PREAMBLE}\n\n` : '';
    const system = rendered.system ? `${rendered.system}\n\n` : '';
    return `${preamble}${system}${rendered.user}`;
  }

  /**
   * Gemma drafts verbosely before its final answer, so every prose reply gets
   * double the room or the visible text arrives truncated. That is a property of
   * the model rather than of the task, which is why it is applied here and not
   * in the registry. JSON replies are unaffected — they do not get drafted.
   */
  private generationConfig(rendered: RenderedPrompt) {
    const draftsVerbosely =
      this.currentTextModelId.includes('gemma') && rendered.expects !== 'json';
    return {
      maxOutputTokens: draftsVerbosely ? rendered.maxOutputTokens * 2 : rendered.maxOutputTokens,
      temperature: rendered.temperature,
      ...(rendered.topP !== undefined ? { topP: rendered.topP } : {}),
    };
  }

  /**
   * The first bracket-balanced JSON value in an answer once code fences and
   * thinking tokens are cut, throwing where extractJson would fall back.
   */
  private extractJsonStrict(text: string): string {
    let cleaned = text.replace(/```json\n?/g, '').replace(/```\n?/g, '');

    cleaned = cleaned
      .replace(/<\|think\|>[\s\S]*?<\|\/think\|>/g, '')
      .replace(/<\|channel[\s\S]*?channel\|>/g, '')
      .replace(/<thought>[\s\S]*?<\/thought>/g, '');

    const startIdx = cleaned.search(/[[{]/);
    if (startIdx === -1) {
      console.error('[GeminiService] No JSON found in response:', cleaned.substring(0, 200));
      throw new Error('No JSON found in response');
    }

    let curlyDepth = 0;
    let squareDepth = 0;
    let inString = false;
    let escape = false;

    for (let i = startIdx; i < cleaned.length; i++) {
      const ch = cleaned[i];

      if (escape) { escape = false; continue; }
      if (ch === '\\' && inString) { escape = true; continue; }
      if (ch === '"') { inString = !inString; continue; }
      if (inString) continue;

      if (ch === '{') curlyDepth++;
      else if (ch === '}') curlyDepth--;
      else if (ch === '[') squareDepth++;
      else if (ch === ']') squareDepth--;

      if (curlyDepth === 0 && squareDepth === 0) {
        return cleaned.substring(startIdx, i + 1);
      }
    }

    console.error('[GeminiService] Malformed JSON - unclosed brackets');
    throw new Error('Malformed JSON - no closing bracket found');
  }

  /**
   * Gemini narrates before its JSON often enough that a greedy bracket match
   * grabs prose, so this counts brackets from the first one instead. That is
   * why the shared implementation is overridden rather than shared.
   */
  protected override extractJson(text: string): string {
    let cleaned: string;
    if (this.currentTextModelId.includes('gemma-4')) {
      cleaned = this.filterReasoningContext(text);
    } else {
      cleaned = text
        .replace(/<\|think\|>[\s\S]*?<\|\/think\|>/g, '')
        .replace(/<\|channel[\s\S]*?channel\|>/g, '')
        .replace(/<thought>[\s\S]*?<\/thought>/g, '');
    }

    cleaned = cleaned.replace(/```json\n?/g, '').replace(/```\n?/g, '');

    const startIdx = cleaned.search(/[[{]/);
    if (startIdx === -1) {
      return cleaned.trim();
    }

    let curlyDepth = 0;
    let squareDepth = 0;
    let inString = false;
    let escape = false;
    const startChar = cleaned[startIdx];

    for (let i = startIdx; i < cleaned.length; i++) {
      const ch = cleaned[i];

      if (escape) {
        escape = false;
        continue;
      }
      if (ch === '\\' && inString) {
        escape = true;
        continue;
      }
      if (ch === '"') {
        inString = !inString;
        continue;
      }
      if (inString) continue;

      if (ch === '{') curlyDepth++;
      else if (ch === '}') curlyDepth--;
      else if (ch === '[') squareDepth++;
      else if (ch === ']') squareDepth--;

      if (startChar === '{' && curlyDepth === 0 && squareDepth === 0) {
        return cleaned.substring(startIdx, i + 1);
      }
      if (startChar === '[' && squareDepth === 0 && curlyDepth === 0) {
        return cleaned.substring(startIdx, i + 1);
      }
    }

    const jsonMatch = cleaned.match(/[[{][\s\S]*[\]}]/);
    if (jsonMatch) {
      return jsonMatch[0];
    }

    return cleaned.trim();
  }

  /**
   * An advice answer cut to its final advice: asterisks gone, no sentence that
   * nearly repeats an earlier one, and three sentences at most.
   *
   * Gemma 4's drafts and metadata are cut first. A Gemini model's output is cleaner, so it takes only
   * the light filtering every model gets.
   */
  private filterReasoningContextForAdvice(text: string): string {
    let cleaned = text
      .replace(/<\|think\|>[\s\S]*?<\|\/think\|>/g, '')
      .replace(/<\|channel[\s\S]*?channel\|>/g, '')
      .replace(/<thought>[\s\S]*?<\/thought>/g, '');

    const isGemma4 = this.currentTextModelId.includes('gemma-4');

    if (isGemma4) {
      const adviceMarkers = ['Immediately halt', 'To address', 'To cover', 'To resolve', 'To bridge', 'Since you', 'You can', 'Focus on', 'Prioritize', 'Your priority', 'Halt all'];
      let lastAdviceIndex = -1;

      for (const marker of adviceMarkers) {
        const index = cleaned.lastIndexOf(marker);
        if (index >= 0 && index > lastAdviceIndex) {
          lastAdviceIndex = index;
        }
      }

      if (lastAdviceIndex >= 0) {
        cleaned = cleaned.substring(lastAdviceIndex);
      }

      cleaned = cleaned
        .replace(/^[\s\S]*?(Draft\s+\d+:|Wait,|Let's|Actually,|One\s+more|Final\s+check|Final\s+selection|One\s+detail)/i, '')
        .replace(/^[\s\S]*?(FACTS:|INSTRUCTION:|TONE:|OUTPUT:|Current\s+state:|Problem:|Action\s+\d+:)/i, '');

      cleaned = cleaned.replace(/^(Draft\s+\d+:|Wait,|Let's|Actually,|One\s+more|Final\s+check|Final\s+selection|Action\s+\d+:|\d+\.\s+)/gm, '');
    }

    cleaned = cleaned.replace(/\*\*?/g, '');

    cleaned = cleaned.replace(/\n{2,}/g, ' ');
    cleaned = cleaned.replace(/\s{2,}/g, ' ');

    const trimmed = protectDecimalPoints(cleaned.trim());
    const sentenceMatches = trimmed.match(/[^.!?。！？]*[.!?。！？]+/g) || [];
    const sentences = sentenceMatches.map(s => s.trim()).filter(s => s.length > 0);

    if (sentences.length === 0) {
      const restored = restoreDecimalPoints(trimmed);
      return restored.length > 20 ? restored : text.trim();
    }

    const uniqueSentences: string[] = [];
    const seen = new Map<string, string>();

    for (const sent of sentences) {
      const normalized = sent.trim().replace(/[.!?。！？]+$/, '').toLowerCase();

      let isDuplicate = false;
      for (const prevNormalized of seen.keys()) {
        if (normalized === prevNormalized) {
          isDuplicate = true;
          break;
        }

        const currentWords = new Set(normalized.split(/\s+/));
        const prevWords = new Set(prevNormalized.split(/\s+/));
        const intersection = [...currentWords].filter(w => prevWords.has(w)).length;
        const similarity = intersection / Math.max(currentWords.size, prevWords.size);

        if (similarity > 0.8) {
          isDuplicate = true;
          break;
        }
      }

      if (!isDuplicate) {
        seen.set(normalized, sent.trim());
        uniqueSentences.push(sent.trim());
      }
    }

    let result = restoreDecimalPoints(uniqueSentences.join(' ').trim());

    if (uniqueSentences.length > 3) {
      result = restoreDecimalPoints(uniqueSentences.slice(0, 3).join(' ').trim());
    }

    return result.length > 20 ? result : text.trim();
  }

  /**
   * Cuts the drafting Gemma 4 writes around an answer: its thinking tokens,
   * everything before the first `##` header (or, with no header, the lines
   * that read as reasoning), and everything from a `Check:*` or `Financial Tip`
   * line on. An answer this leaves under six characters comes back as it was.
   */
  private filterReasoningContext(text: string): string {
    let cleaned = text
      .replace(/<\|think\|>[\s\S]*?<\|\/think\|>/g, '')
      .replace(/<\|channel[\s\S]*?channel\|>/g, '')
      .replace(/<thought>[\s\S]*?<\/thought>/g, '');

    const firstHeaderIndex = cleaned.search(/^##\s+/m);

    if (firstHeaderIndex > 0) {
      cleaned = cleaned.substring(firstHeaderIndex);
    }

    if (firstHeaderIndex < 0) {
      cleaned = cleaned
        .replace(/^[\s\n]*\d+\.\s+(?:Sentence|Pattern|Input|Constraint|Check|Final|Analysis|Wait|Let's|Actually)[\s\S]*?(?=\n\d+\.|^[A-Z][a-z]|\n\n[A-Z]|$)/gim, '')
        .replace(/^[\s\n]*(?:\*+\s*)?(?:Reasoning|Analysis|Thought process|Thinking|Drafting|Self-Correction|Wait,|Let's|Actually|Final|Done):[\s\S]*?(?=\n\*{2,}|^[A-Z][a-z]|\n\n[A-Z]|$)/gim, '')
        .replace(/\n\*?(?:Draft|Attempt|Step|Option|Version|Sentence)\s+\d+[\s\S]*?(?=\n(?:Draft|Attempt|Step|Option|Version|Sentence|\*|\d+\.)|$)/gi, '')
        .replace(/\n[•\-*—]\s+(?:Sentence|Input|Constraint|Reason|Why|How|Check|Note|Wait|Actually|Let|This|One|Content|Tone|Format|Hints|Examples|Final|Polish|refinement)\s*.*?:?[\s\S]*?(?=\n[•\-*—]|\n\n|$)/gi, '')
        .replace(/\*+(?:Draft|Wait|Actually|One|Check|Final|Self-Correction|This|Let|OK|Final Polish|Self-Check|FinalCorrection|Hold on|Hmm|Hmm wait|Check|But|Actually let me|Let me try|Now let me)\s*[^*]*\*+[\s\S]*?(?=\n\n|$)/gi, '')
        .replace(/(?:Constraint|Requirement|Rule|Note|Important|Tip|Reminder)\s+\d+[\s\S]*?(?=\n(?:Constraint|Requirement|Rule|Note|Important|Tip|Reminder)|\n\n|$)/gi, '')
        .replace(/(?:Let me check|Let's try|Actually|Wait,|Hmm|OK so|OK, so)\s+[\s\S]*?(?=\n\n[A-Z]|$)/gi, '')
        .replace(/\n*(?:\*Sentence count\*|Total:)\s*.*?(?=\n\n|$)/gi, '')
        .replace(/\n*(?:Sentence \d+:)[\s\S]*?(?=\n(?:Sentence|Total:|\*|$))/gi, '')
        .replace(/^\*\s+(?:Expenses|Income|Balance|Savings Rate|Requirements|Length|Content|Tone|Format|Hints|Input|Constraint|Check|Role)[\s\S]*?(?=\n\*|\n\n|$)/gim, '')
        .replace(/^\*\s+(?:Sentence \d+|Check|Wait|Actually|Let's|Finally|Here|Now)[\s\S]*?(?=\n\*|\n\n|$)/gim, '')
        .replace(/\n\n+(?:\*|—|-).*?$(?:\n.*?)*$/gm, '')
        .replace(/\*\s+(?:Expenses|Income|Balance|Savings Rate|Requirements|Length|Content|Tone|Input|Constraint|Sentence \d+|Role):[\s\S]*?(?=\*\s+|$)/gi, '')
        .replace(/^\*\s+[A-Z][a-z]+(?:\s+[A-Z][a-z]+)?:\s*[\s\S]*?(?=\n\*|^[A-Z](?!\s*:)|$)/gim, '');
    }

    let result = cleaned.trim();

    result = result.replace(/\n+(?:Check:\*|Financial Tip\b)[\s\S]*$/i, '');

    result = result.replace(/\n{3,}/g, '\n\n').trim();

    return result.length > 5 ? result : text.trim();
  }

  /**
   * Judged by isRateLimitMessage, the same phrasings the dashboard's summary
   * card and the insight narrative read a failure by.
   */
  private isRateLimitError(message: string): boolean {
    return isRateLimitMessage(message);
  }

  /** True when generation stopped because the output token limit was reached. */
  private hitTokenLimit(result: GenerateContentResult): boolean {
    return String(result.response.candidates?.[0]?.finishReason) === 'MAX_TOKENS';
  }

  /**
   * Generate text, retrying once after a short delay on rate-limit errors.
   * The dashboard requests summary and advice close together, which can
   * trip free-tier per-minute limits.
   */
  private async generateTextWithRetry(
    request: Parameters<GenerativeModel['generateContent']>[0]
  ): Promise<GenerateContentResult> {
    if (!this.textModel) {
      throw new Error('Gemini text model not available');
    }
    try {
      return await this.textModel.generateContent(request);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (!this.isRateLimitError(message)) {
        throw error;
      }
      console.warn('[GeminiService] Rate limited, retrying once in 2.5s');
      await new Promise(resolve => setTimeout(resolve, 2500));
      return await this.textModel.generateContent(request);
    }
  }
}
