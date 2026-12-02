import { Injectable, inject, computed } from '@angular/core';
import { GeminiService, ParsedReceipt, RawTransaction, CategorizedTransaction, PreviousPeriodData, MultiImageExtractedTransaction, ExtractedTransaction, CSVColumnMapping } from './gemini.service';
import { OpenAIService } from './openai.service';
import { ClaudeService } from './claude.service';
import { OpenRouterService } from './openrouter.service';
import { AuthService } from './auth.service';
import { ProviderKeyService } from './provider-key.service';
import { LLMProvider, LLMProviderPreferences, DEFAULT_LLM_PROVIDER_PREFERENCES, Category, Transaction, Budget, Goal, MonthlyTotal, SearchIntent, SearchQueryContext } from '../../models';
import { LLM_PROVIDERS } from '../config/llm-providers';
import { AIRequestOptions, CloudLLMProviderAdapter, NoteTranslation, TagSuggestionRow } from './llm-provider.interface';

export type AIFeatureType =
  | 'receiptScanning'
  | 'categorization'
  | 'insights'
  | 'search'
  | 'translation';

type ProviderStatus = Record<LLMProvider, boolean>;

/** What one bring-up learned about its own key read. */
export interface BringUpOutcome {
  keyReadFailed: boolean;
}

@Injectable({ providedIn: 'root' })
export class CloudLLMProviderService {
  private geminiService = inject(GeminiService);
  private openaiService = inject(OpenAIService);
  private claudeService = inject(ClaudeService);
  private openrouterService = inject(OpenRouterService);
  private authService = inject(AuthService);
  private providerKeys = inject(ProviderKeyService);

  /**
   * Supersedes a bring-up in flight: each one takes the next generation on
   * entry, a reset bumps it, and a bring-up that finds it moved after an await
   * makes no further arm call. A model switch only reads it.
   */
  private generation = 0;

  /**
   * Provider availability is fully reactive: it flips when a provider's
   * lazily-loaded SDK finishes initializing, instead of relying on
   * imperative refreshes that could go stale
   */
  providerStatus = computed<ProviderStatus>(() => ({
    gemini: this.geminiService.isAvailableSignal(),
    openai: this.openaiService.isAvailableSignal(),
    claude: this.claudeService.isAvailableSignal(),
    openrouter: this.openrouterService.isAvailableSignal(),
  }));

  hasAnyCloudProvider = computed(() => {
    const status = this.providerStatus();
    return LLM_PROVIDERS.some(provider => status[provider]);
  });

  /**
   * True when at least one configured provider can also take images — as
   * opposed to `hasAnyCloudProvider`, which says nothing about vision. Gemini
   * can be configured for text with no vision model, so this cannot be read
   * off provider count alone.
   */
  hasVisionProvider = computed(() => {
    const status = this.providerStatus();
    const adapters = this.adapters();
    return LLM_PROVIDERS.some(provider => status[provider] && adapters[provider].capabilities.vision);
  });

  availableProviders = computed(() => {
    const status = this.providerStatus();
    return LLM_PROVIDERS.filter(provider => status[provider]);
  });

  /**
   * Initialize all providers with their respective API keys. Pass the model
   * ids selected in AI settings so Gemini does not silently revert to the
   * catalog defaults.
   *
   * Async because the keys are now a separate document rather than part of
   * the already-loaded user preferences; ProviderKeyService reads it once per
   * session, so this costs one read at startup and none afterwards.
   *
   * Every branch runs, including the absent-key one. These used to be guarded
   * by `if (key)`, so signing in as an account with no key of its own left the
   * previous account's clients standing and its keys in use.
   *
   * A bring-up superseded by a reset or by a newer bring-up still resolves,
   * but stops arming: once the generation has moved, the keys it read belong
   * to an account that may have signed out, and a later provider would come up
   * on them for the next one. Resolved therefore does not mean armed. The
   * only caller, AIStrategyService, compares bring-ups by identity, so its
   * readiness wait never answers for one that a newer bring-up superseded.
   *
   * Every return, a superseded one included, says whether this bring-up's
   * key read failed. ProviderKeyService never rejects a failed read: it
   * answers {} and sets loadFailed(), so the flag is taken as soon as the
   * read lands, before a later read can change it. The strategy's readiness
   * wait reads the keys once more on it.
   */
  async initializeProviders(textModelId?: string, visionModelId?: string): Promise<BringUpOutcome> {
    const generation = ++this.generation;
    const keys = await this.providerKeys.resolve();
    const outcome: BringUpOutcome = { keyReadFailed: this.providerKeys.loadFailed() };

    for (const provider of LLM_PROVIDERS) {
      if (generation !== this.generation) return outcome;
      await this.arm(provider, keys[provider], [textModelId, visionModelId]);
    }
    return outcome;
  }

  /**
   * Bring one provider up on a key, or tear it down when there is none.
   *
   * Gemini is the one that differs. A bring-up hands it its two model ids,
   * and with no key it is cleared rather than handed to
   * reinitialize(undefined), which falls back to the build's environment key
   * and would leave it armed.
   */
  private async arm(
    provider: LLMProvider,
    apiKey: string | undefined,
    geminiModels?: [textModelId: string | undefined, visionModelId: string | undefined]
  ): Promise<void> {
    if (provider === 'gemini') {
      if (!apiKey) {
        this.geminiService.clear();
      } else if (geminiModels) {
        await this.geminiService.reinitialize(apiKey, ...geminiModels);
      } else {
        await this.geminiService.reinitialize(apiKey);
      }
      return;
    }
    await this.rearmable()[provider].reinitialize(apiKey);
  }

  /**
   * Tear one provider's client down. Each provider drops its client before
   * its first await, so calling this for every provider in a row leaves none
   * armed by the time the loop ends.
   */
  private disarm(provider: LLMProvider): Promise<void> {
    if (provider === 'gemini') {
      this.geminiService.clear();
      return Promise.resolve();
    }
    return this.rearmable()[provider].reinitialize();
  }

  /** The providers armed by one key and nothing else: every one but Gemini. */
  private rearmable(): Record<Exclude<LLMProvider, 'gemini'>, { reinitialize(apiKey?: string): Promise<void> }> {
    return {
      openai: this.openaiService,
      claude: this.claudeService,
      openrouter: this.openrouterService,
    };
  }

  /**
   * Tear every cloud client down and forget the cached keys.
   *
   * Sign-out is a router navigation, not a page load, so every providedIn:
   * 'root' singleton survives it. Without this, account A's key stayed loaded
   * in the provider clients and account B's receipts went out on it — billed
   * to A, and landing in A's provider request logs.
   *
   * It also supersedes a bring-up still in flight, which would otherwise go on
   * to arm A's keys after this has torn them down.
   */
  async resetProviders(): Promise<void> {
    this.generation++;
    this.providerKeys.clearCache();
    await Promise.all(LLM_PROVIDERS.map(provider => this.disarm(provider)));
  }

  /**
   * Update a specific provider's API key.
   *
   * A cleared Gemini key tears Gemini down. It is not handed to
   * reinitialize(undefined), which falls back to the build's environment key
   * and would leave Gemini armed after the user removed theirs.
   *
   * Resolves only once the arm has settled, after the provider's SDK has
   * loaded when a key arms it, so an availability check made after awaiting
   * it reads the new state rather than a stale false.
   */
  async updateProviderApiKey(provider: LLMProvider, apiKey: string | undefined): Promise<void> {
    await this.arm(provider, apiKey);
  }

  /** Switch the OpenAI model used for all requests. */
  setOpenAIModel(modelId: string): void {
    this.openaiService.setModel(modelId);
  }

  /** Switch the Claude model used for all requests. */
  setClaudeModel(modelId: string): void {
    this.claudeService.setModel(modelId);
  }

  /** Switch the OpenRouter model used for all requests. */
  setOpenRouterModel(modelId: string): void {
    this.openrouterService.setModel(modelId);
  }

  /**
   * Reinitialize Gemini with new models.
   *
   * Reads the generation but never takes one: a model switch is not a
   * bring-up, and bumping it would stop the bring-up in flight before the
   * providers after Gemini came up.
   *
   * With no stored key Gemini is cleared, as initializeProviders does, rather
   * than handed to reinitialize(undefined), which would arm it from the
   * build's environment key.
   */
  async reinitializeGemini(textModelId?: string, visionModelId?: string): Promise<void> {
    const generation = this.generation;
    const apiKey = await this.providerKeys.getKey('gemini');
    if (generation !== this.generation) return;
    if (!apiKey) {
      this.geminiService.clear();
      return;
    }
    await this.geminiService.reinitialize(apiKey, textModelId, visionModelId);
  }


  /**
   * Get the provider preferences for the current user. Stored objects from
   * before a feature existed lack its key, so defaults are merged in.
   */
  private getProviderPreferences(): LLMProviderPreferences {
    const user = this.authService.currentUser();
    return {
      ...DEFAULT_LLM_PROVIDER_PREFERENCES,
      ...user?.preferences?.llmProviderPreferences,
    };
  }

  /**
   * Get the preferred provider for a specific feature.
   */
  getPreferredProvider(feature: AIFeatureType): LLMProvider {
    const prefs = this.getProviderPreferences();
    return prefs[feature];
  }

  /**
   * Which provider will actually serve this feature right now, or null when
   * none can.
   *
   * Public because the answer is user-visible: the capture dialog told everyone
   * their receipt was going to Gemini, having no way to ask. Preference and
   * availability both matter; the fallback order itself lives one level down,
   * in PROVIDER_FALLBACK_ORDER and firstEligibleProvider, so a caller
   * reconstructing it from getPreferredProvider and isProviderAvailable would
   * be duplicating that order rather than sharing it.
   */
  resolveProvider(feature: AIFeatureType): LLMProvider | null {
    return this.getBestAvailableProvider(feature);
  }

  /**
   * The vision-only twin of resolveProvider: the preferred provider for
   * `feature` when it can also see, else the first of the fallback order that
   * can, else null. Public for the same reason resolveProvider is — a
   * receipt-image translation is only worth offering when this answers
   * something other than null, and that answer is user-visible.
   */
  resolveVisionProvider(feature: AIFeatureType): LLMProvider | null {
    const status = this.providerStatus();
    const adapters = this.adapters();
    return this.firstEligibleProvider(
      feature,
      provider => status[provider] && adapters[provider].capabilities.vision
    );
  }

  /** Preference first, then this order — every fallback in this class shares it. */
  private static readonly PROVIDER_FALLBACK_ORDER: readonly LLMProvider[] = LLM_PROVIDERS;

  /**
   * The preferred provider for `feature` when `isEligible` accepts it, else
   * the first of the fixed fallback order that does, else null.
   *
   * Shared by getBestAvailableProvider (eligible = configured) and
   * resolveVisionProvider (eligible = configured and can see), so the two
   * routes cannot carry two copies of the fallback order that quietly drift
   * apart from each other.
   */
  private firstEligibleProvider(
    feature: AIFeatureType,
    isEligible: (provider: LLMProvider) => boolean
  ): LLMProvider | null {
    const preferred = this.getPreferredProvider(feature);
    if (isEligible(preferred)) {
      return preferred;
    }

    for (const provider of CloudLLMProviderService.PROVIDER_FALLBACK_ORDER) {
      if (isEligible(provider)) {
        return provider;
      }
    }

    return null;
  }

  /**
   * Get the best available provider for a feature, falling back if preferred is unavailable.
   */
  private getBestAvailableProvider(feature: AIFeatureType): LLMProvider | null {
    const status = this.providerStatus();
    return this.firstEligibleProvider(feature, provider => status[provider]);
  }

  /**
   * Check if a specific provider is available.
   */
  isProviderAvailable(provider: LLMProvider): boolean {
    return this.providerStatus()[provider];
  }

  /**
   * Test a provider's API key.
   */
  async testProviderApiKey(provider: LLMProvider): Promise<boolean> {
    return this.adapters()[provider]?.isAvailable() ?? false;
  }

  /**
   * The provider that should serve this feature, or a thrown error naming the
   * feature that has none.
   */
  private resolve(feature: AIFeatureType): CloudLLMProviderAdapter {
    const provider = this.getBestAvailableProvider(feature);
    if (!provider) {
      throw new Error(`No cloud AI provider available for ${feature}`);
    }
    return this.adapters()[provider];
  }

  /**
   * The vision-only twin of resolve, for the one caller — translateReceiptImage
   * — that needs a provider able to see rather than merely configured.
   */
  private resolveVision(feature: AIFeatureType): CloudLLMProviderAdapter {
    const provider = this.resolveVisionProvider(feature);
    if (!provider) {
      throw new Error('Translating a receipt image needs a vision-capable provider');
    }
    return this.adapters()[provider];
  }

  private adapters(): Record<LLMProvider, CloudLLMProviderAdapter> {
    return {
      gemini: this.geminiService,
      openai: this.openaiService,
      claude: this.claudeService,
      openrouter: this.openrouterService,
    };
  }

  /** Parse a receipt image using the configured provider. */
  async parseReceipt(imageBase64: string, options?: AIRequestOptions): Promise<ParsedReceipt> {
    return this.resolve('receiptScanning').parseReceipt(imageBase64, options);
  }

  /**
   * Read a statement screenshot into one row per line item.
   *
   * Needs a provider that can see, which is not the same as a provider being
   * available — Gemini can be configured for text with no vision model.
   */
  async extractStatementTransactions(
    imageBase64: string,
    options?: AIRequestOptions
  ): Promise<ExtractedTransaction[]> {
    const adapter = this.resolve('receiptScanning');
    if (!adapter.capabilities.vision) {
      throw new Error('Reading a statement image needs a vision-capable provider');
    }
    return adapter.extractStatementTransactions(imageBase64, options);
  }

  /**
   * Read one image into transaction rows using the configured provider.
   *
   * Distinct from extractStatementTransactions in that Gemini answers this
   * with the receipt-summary prompt — one row carrying the whole receipt body
   * as notes — while the other providers reuse their statement extraction.
   */
  async extractTransactionsFromImage(
    imageBase64: string,
    options?: AIRequestOptions
  ): Promise<ExtractedTransaction[]> {
    return this.resolve('receiptScanning').extractTransactionsFromImage(imageBase64, options);
  }

  /**
   * Whether the receipt reader's last answer was cut short, leaving only the
   * rows that arrived whole.
   *
   * Asked of the adapter the request routed to, rather than folded across all
   * three the way `getLastError` folds errors: a provider that salvaged an
   * answer an hour ago and has not run since would otherwise report on a
   * request it had no part in. Read straight after awaiting the extraction,
   * which is the window `run` clears the flag for.
   */
  answerWasIncomplete(): boolean {
    return this.resolve('receiptScanning').answerIncomplete();
  }

  /** Extract transactions from multiple images. */
  async extractTransactionsFromMultipleImages(
    imageBase64Array: string[],
    options?: AIRequestOptions
  ): Promise<MultiImageExtractedTransaction[]> {
    return this.resolve('receiptScanning').extractTransactionsFromMultipleImages(
      imageBase64Array,
      options
    );
  }

  /** Suggest a category for a transaction description. */
  async suggestCategory(description: string, categories: Category[]): Promise<string> {
    return this.resolve('categorization').suggestCategory(description, categories);
  }

  /** Categorize multiple transactions. */
  async categorizeTransactions(
    transactions: RawTransaction[],
    grounding?: string
  ): Promise<CategorizedTransaction[]> {
    return this.resolve('categorization').categorizeTransactions(transactions, grounding);
  }

  /** Suggest tags for import rows, drawn only from the account's own vocabulary. */
  async suggestTags(
    rows: TagSuggestionRow[],
    vocabulary: string[],
    grounding?: string
  ): Promise<string[][]> {
    return this.resolve('categorization').suggestTags(rows, vocabulary, grounding);
  }

  /** Detect CSV column mapping. */
  async detectCSVMapping(headers: string[], sampleRows: string[][]): Promise<CSVColumnMapping> {
    return this.resolve('categorization').detectCSVMapping(headers, sampleRows);
  }

  /**
   * Interpret a natural-language transaction search query into a structured
   * intent.
   *
   * Failures are deliberately not caught: callers fall back to keyword search,
   * and swallowing the error here would leave the user with no results and no
   * explanation.
   */
  async interpretSearchQuery(query: string, context: SearchQueryContext): Promise<SearchIntent> {
    return this.resolve('search').interpretSearchQuery(query, context);
  }

  /** Generate a spending summary. */
  async generateSpendingSummary(
    transactions: Transaction[],
    period: string,
    baseCurrency: string,
    previousPeriodData?: PreviousPeriodData | null,
    budgets?: Budget[],
    goals?: Goal[],
    ragContext?: string
  ): Promise<string> {
    return this.resolve('insights').generateSpendingSummary(
      transactions, period, baseCurrency, previousPeriodData, budgets, goals, ragContext
    );
  }

  /**
   * Describe an already-computed spending pattern in prose.
   *
   * A separate entry point from generateSpendingSummary on purpose. That method
   * takes `Transaction[]`, so reusing it for the insights narrative would mean
   * either sending raw transactions — which the insights feature explicitly does
   * not do — or passing an empty array and relying on three provider
   * implementations to tolerate it. Taking a pre-built aggregate context makes
   * the privacy boundary structural rather than a matter of discipline: there is
   * no parameter here that could carry a description, a note or a merchant name.
   */
  async generatePatternNarrative(context: string, locale: string): Promise<string> {
    return this.resolve('insights').generatePatternNarrative(context, locale);
  }

  /** Get financial advice. */
  async getFinancialAdvice(
    summary: MonthlyTotal,
    baseCurrency: string,
    period?: string
  ): Promise<string> {
    return this.resolve('insights').getFinancialAdvice(summary, baseCurrency, period);
  }

  /**
   * Read a note back in the app's own language.
   *
   * Takes the text rather than the transaction, so the only thing that can
   * reach a model is the note the user asked about. The answer is shown and
   * discarded; nothing here writes it back.
   */
  async translateText(text: string): Promise<NoteTranslation> {
    return this.resolve('translation').translateText(text);
  }

  /**
   * Read a receipt photo back in the app's own language.
   *
   * Needs a provider that can see, the way extractStatementTransactions does
   * — a photo cannot be handed to a text-only configuration.
   */
  async translateReceiptImage(
    imageBase64: string,
    options?: AIRequestOptions
  ): Promise<NoteTranslation> {
    return this.resolveVision('translation').translateReceiptImage(imageBase64, options);
  }

  /**
   * Get processing status across all providers.
   */
  isProcessing(): boolean {
    const adapters = this.adapters();
    return LLM_PROVIDERS.some(provider => adapters[provider].isProcessing());
  }

  /**
   * Get the last error from any provider.
   */
  getLastError(): string | null {
    const adapters = this.adapters();
    for (const provider of LLM_PROVIDERS) {
      const error = adapters[provider].lastError();
      if (error) return error;
    }
    return null;
  }

  /**
   * Get provider display name.
   */
  getProviderDisplayName(provider: LLMProvider): string {
    switch (provider) {
      case 'gemini':
        return 'Google Gemini';
      case 'openai':
        return 'OpenAI (ChatGPT)';
      case 'claude':
        return 'Anthropic Claude';
      case 'openrouter':
        return 'OpenRouter';
    }
  }

  /**
   * Get provider API key URL.
   */
  getProviderApiKeyUrl(provider: LLMProvider): string {
    switch (provider) {
      case 'gemini':
        return 'https://aistudio.google.com/app/apikey';
      case 'openai':
        return 'https://platform.openai.com/api-keys';
      case 'claude':
        return 'https://console.anthropic.com/settings/keys';
      case 'openrouter':
        return 'https://openrouter.ai/keys';
    }
  }
}
