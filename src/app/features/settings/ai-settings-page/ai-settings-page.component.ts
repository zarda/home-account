import {
  ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, ElementRef, Injector, OnInit, WritableSignal, computed, inject, signal,
} from '@angular/core';
import { CommonModule, Location } from '@angular/common';
import { FormsModule } from '@angular/forms';

import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectChange, MatSelectModule } from '@angular/material/select';

import { AIStrategyService } from '../../../core/services/ai-strategy.service';
import { PwaService } from '../../../core/services/pwa.service';
import { MAX_RETRY_COUNT, OfflineQueueService } from '../../../core/services/offline-queue.service';
import { TranslationService } from '../../../core/services/translation.service';
import { CloudLLMProviderService } from '../../../core/services/cloud-llm-provider.service';
import { AuthService } from '../../../core/services/auth.service';
import { ProviderKeyService } from '../../../core/services/provider-key.service';
import { OpenRouterConnectService } from '../../../core/services/openrouter-connect.service';
import { ActivatedRoute, Router } from '@angular/router';
import { FocusContext, focusWhenRendered } from '../../../shared/utils/focus-when-rendered';
import {
  LLMProvider, LLMProviderPreferences, DEFAULT_LLM_PROVIDER_PREFERENCES,
  RagInsightsLevel, RAG_INSIGHTS_LEVELS, effectiveRagLevel,
} from '../../../models';
import {
  TEXT_MODELS, VISION_MODELS, OPENAI_MODELS, CLAUDE_MODELS, OPENROUTER_MODELS,
  DEFAULT_TEXT_MODEL, DEFAULT_VISION_MODEL, DEFAULT_OPENAI_MODEL, DEFAULT_CLAUDE_MODEL, DEFAULT_OPENROUTER_MODEL,
} from '../../../core/config/ai-models';
import { PageHeaderComponent } from '../../../shared/components/page-header/page-header.component';
import { TranslatePipe } from '../../../shared/pipes/translate.pipe';
import { LLM_PROVIDERS } from '../../../core/config/llm-providers';
import { FailedSaveWordsService } from '../../../core/services/failed-save-words.service';
import { NotificationService } from '../../../core/services/notification.service';
import { QueueSyncNoticeService } from '../../../core/services/queue-sync-notice.service';
import { CategoryMemoryService } from '../../../core/services/category-memory.service';
import { TagMemoryService } from '../../../core/services/tag-memory.service';
import { PageArrivalService } from '../../../core/services/page-arrival.service';
import { queuedReceiptLine } from '../../../core/utils/import-review.utils';
import { sectionFromParam } from '../../../core/utils/tab-query-param.utils';
import { landOnSection } from '../../../shared/utils/land-on-section';
import { NewestPick } from '../../../core/utils/newest-pick.utils';
import { saveFailedNotice } from '../../../core/utils/save-failed.utils';

/** The sections a `?section=` link can land on, which the data hub's rows name. */
export const AI_SECTIONS = ['category-memory', 'tag-memory', 'api-keys'] as const;

/** The heading each section's link lands on. */
const AI_SECTION_HEADINGS: Record<(typeof AI_SECTIONS)[number], string> = {
  'category-memory': '#category-memory-title',
  'tag-memory': '#tag-memory-title',
  'api-keys': '#cloud-ai-providers-title',
};

/** The label each provider select draws, by the preference it writes. */
const PROVIDER_PREFERENCE_LABELS: Record<keyof LLMProviderPreferences, string> = {
  receiptScanning: 'settings.receiptScanningProvider',
  categorization: 'settings.categorizationProvider',
  insights: 'settings.insightsProvider',
  search: 'settings.searchProvider',
  translation: 'settings.translationProvider',
};

/** Counts the pages built, so the ids a held queue button names are one page's alone. */
let queueCardSeq = 0;

/**
 * The AI settings page. Where a card's avatar tile is its `mat-icon` itself,
 * the icon is 40px with the glyph centred in it and no padding, which would
 * narrow the glyph's room below 1em and clip it.
 */
@Component({
  selector: 'app-ai-settings-page',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    MatIconModule,
    MatButtonModule,
    MatSlideToggleModule,
    MatProgressSpinnerModule,
    MatCardModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    PageHeaderComponent,
    TranslatePipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './ai-settings-page.component.html',
  styleUrl: './ai-settings-page.component.scss',
})
export class AiSettingsPageComponent implements OnInit {
  private notifications = inject(NotificationService);
  private failedSave = inject(FailedSaveWordsService);
  private strategyService = inject(AIStrategyService);
  private pwaService = inject(PwaService);
  private offlineQueue = inject(OfflineQueueService);
  private queueSyncNotice = inject(QueueSyncNoticeService);
  private translationService = inject(TranslationService);
  private cloudLLMProvider = inject(CloudLLMProviderService);
  private authService = inject(AuthService);
  private providerKeys = inject(ProviderKeyService);
  private location = inject(Location);
  private categoryMemory = inject(CategoryMemoryService);
  private tagMemory = inject(TagMemoryService);
  private openrouterConnect = inject(OpenRouterConnectService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private arrival = inject(PageArrivalService);
  private changeDetector = inject(ChangeDetectorRef);
  private readonly focus: FocusContext = {
    host: inject<ElementRef<HTMLElement>>(ElementRef).nativeElement,
    injector: inject(Injector),
    destroyRef: inject(DestroyRef),
  };

  /** The Auto sync switch's position, read from and written to this device's AI preferences. */
  autoSync = signal<boolean>(true);
  /** Merchants the user has corrected, which imports reuse instead of re-asking the model. */
  readonly rememberedCategoryCount = this.categoryMemory.rememberedCount;
  readonly clearingCategoryMemory = signal<boolean>(false);
  /** Merchants whose tag decisions imports reuse instead of re-suggesting. */
  readonly rememberedTagCount = this.tagMemory.rememberedCount;
  readonly clearingTagMemory = signal<boolean>(false);
  ragInsightsLevel = signal<RagInsightsLevel>('off');
  ragLevels = RAG_INSIGHTS_LEVELS;
  selectedTextModel = signal<string>(DEFAULT_TEXT_MODEL);
  selectedVisionModel = signal<string>(DEFAULT_VISION_MODEL);
  selectedOpenaiModel = signal<string>(DEFAULT_OPENAI_MODEL);
  selectedClaudeModel = signal<string>(DEFAULT_CLAUDE_MODEL);
  selectedOpenrouterModel = signal<string>(DEFAULT_OPENROUTER_MODEL);

  /** Available models (single source of truth in core/config/ai-models.ts) */
  textModels = TEXT_MODELS;
  visionModels = VISION_MODELS;
  openaiModels = OPENAI_MODELS;
  claudeModels = CLAUDE_MODELS;
  openrouterModels = OPENROUTER_MODELS;

  /** API Keys for all providers */
  geminiApiKey = signal('');
  openaiApiKey = signal('');
  claudeApiKey = signal('');
  openrouterApiKey = signal('');
  /** The stored OpenRouter key is never shown: the card says only whether one is held. */
  openrouterConnected = computed(() => this.openrouterApiKey() !== '');
  isConnectingOpenrouter = signal(false);
  /** A native shell asks for the code OpenRouter shows, having no way to be returned to. */
  openrouterAwaitingCode = signal(false);
  openrouterCode = signal('');

  /** Each provider's key field, so one save path can put a refused clear back. */
  private keyFields(): Record<LLMProvider, WritableSignal<string>> {
    return {
      gemini: this.geminiApiKey,
      openai: this.openaiApiKey,
      claude: this.claudeApiKey,
      openrouter: this.openrouterApiKey,
    };
  }

  /**
   * For each account and provider with key writes on their way: how many, and
   * what the last of them to land left. Dropped when none of that account's is
   * out, so a later write is never compared with it. It is kept by account as
   * well as provider so that a write which never settles holds open only its
   * own account's entry: under the provider alone, the next account's writes
   * would share the entry, it would never be dropped, and what one of them
   * left would be compared with long after the stored key had changed.
   */
  private keyOverlaps = new Map<string, { out: number; landed?: string }>();

  /**
   * Whether the stored keys were actually read. The fields are blank before
   * that, and saving a blank field deletes the stored key — so no key write is
   * accepted until a real read has happened.
   */
  keysLoaded = signal<boolean>(false);

  /**
   * Provider preferences. A copy, never the constant itself: [(ngModel)] on
   * the selects below writes through this field, and the shared default is
   * what every unconfigured account starts from.
   */
  llmProviderPreferences: LLMProviderPreferences = { ...DEFAULT_LLM_PROVIDER_PREFERENCES };

  /** Which pick on each select that saves as it is picked is its newest. */
  private readonly picks = new NewestPick<keyof LLMProviderPreferences | 'ragInsightsLevel'>();

  /** Testing state for each provider */
  isTestingGemini = signal(false);
  isTestingOpenai = signal(false);
  isTestingClaude = signal(false);
  geminiTestResult = signal<'success' | 'error' | null>(null);
  openaiTestResult = signal<'success' | 'error' | null>(null);
  claudeTestResult = signal<'success' | 'error' | null>(null);

  /**
   * Available providers for selection, each with the full name its card's
   * title and the preference selects' options show (`label`), and the short
   * name the controls on its card are named by (`name`), so that one card's
   * controls never read as another's. The key field's label and the model
   * select's show it, and a full name there would be cut short by Material's
   * label ellipsis in a field as wide as a phone.
   */
  allProviders: { value: LLMProvider; label: string; name: string }[] = [
    { value: 'gemini', label: 'Google Gemini', name: 'Gemini' },
    { value: 'openai', label: 'OpenAI (ChatGPT)', name: 'OpenAI' },
    { value: 'claude', label: 'Anthropic Claude', name: 'Claude' },
    { value: 'openrouter', label: 'OpenRouter', name: 'OpenRouter' },
  ];

  /** The short name the controls on `provider`'s card are named by. */
  providerName(provider: LLMProvider): string {
    return this.allProviders.find(entry => entry.value === provider)?.name ?? provider;
  }

  /**
   * Whether the device is online, as PwaService reports it. That the app is
   * offline is the shell's line to say (#588); here a status note under the
   * provider cards says what it means for a queued image, the status line
   * blames the network when nothing can read, and Sync Now is disabled.
   */
  isOnline = computed(() => this.pwaService.isOnline());
  canUseCloud = computed(() => this.strategyService.canUseCloud());
  canUseNative = computed(() => this.strategyService.canUseNative());
  canUseAppleIntelligence = computed(() => this.strategyService.canUseAppleIntelligence());
  useNativeOCR = computed(() => this.strategyService.useNativeOCR());
  platform = computed(() => this.strategyService.platform());
  pendingQueueCount = computed(() => this.offlineQueue.pendingCount());
  waitingCount = computed(() => this.offlineQueue.waitingCount());
  readingCount = computed(() => this.offlineQueue.readingCount());
  failedCount = computed(() => this.offlineQueue.failedCount());
  /**
   * Anything Clear Queue would delete. A receipt being read counts: one whose
   * read hangs has no other way out of the queue for the session.
   */
  hasQueuedEntries = computed(() => this.waitingCount() + this.readingCount() + this.failedCount() > 0);
  /**
   * Another tab closed this tab's connection to open a newer schema; nothing
   * here can reopen it, so every write from here on is dropped and only the
   * console says so.
   */
  queueClosed = computed(() => this.offlineQueue.closedForUpgrade());
  /**
   * A drain already running answers a second call with nothing synced, so a
   * second press must not reach it and claim a sync of its own.
   */
  queueSyncing = computed(() => this.offlineQueue.isSyncing());
  configuredProviderCount = computed(() => {
    return LLM_PROVIDERS.filter(provider => this.cloudLLMProvider.isProviderAvailable(provider)).length;
  });

  /** AI status text (on Macs cloud AI is preferred over native OCR when configured) */
  aiStatusText = computed(() => {
    if (this.useNativeOCR()) {
      return this.canUseAppleIntelligence()
        ? this.translationService.t('aiPage.appleIntelligenceReady')
        : this.translationService.t('aiPage.nativeOCRReady');
    }
    if (this.canUseCloud()) {
      return this.translationService.t('aiPage.cloudAIReady');
    }
    if (!this.isOnline()) {
      return this.translationService.t('aiPage.offline');
    }
    return this.translationService.t('aiPage.configureRequired');
  });

  /**
   * A `?section=` link claims the arrival at once and lands on its heading
   * only after the keys have loaded (or failed to), since the key fields
   * filling in above the memory cards would push a section landed on earlier
   * down out of view. A slow read leaves the reader time to start using the
   * page, so the landing moves focus only from where the arrival left it, on
   * the document or the page's own heading, and scrolls only when it does:
   * focus placed on a control stays there, with the page where it was read.
   */
  ngOnInit(): void {
    this.loadPreferences();
    const section = sectionFromParam(this.route.snapshot.queryParamMap.get('section'), AI_SECTIONS);
    if (section) this.arrival.claim();
    void this.loadApiKeys().then(() => {
      if (section) {
        landOnSection(this.focus, AI_SECTION_HEADINGS[section], {
          onlyIfDropped: true,
          from: this.focus.host.querySelector('h1.page-title'),
        });
      }
      return this.completeOpenrouterReturn();
    });
    this.loadModelSelection();
  }

  goBack(): void {
    this.location.back();
  }

  private loadPreferences(): void {
    const prefs = this.strategyService.preferences();
    this.autoSync.set(prefs.autoSync);
  }

  private loadModelSelection(): void {
    const prefs = this.strategyService.preferences();
    this.selectedTextModel.set(prefs.textModel || DEFAULT_TEXT_MODEL);
    this.selectedVisionModel.set(prefs.visionModel || DEFAULT_VISION_MODEL);
    this.selectedOpenaiModel.set(prefs.openaiModel || DEFAULT_OPENAI_MODEL);
    this.selectedClaudeModel.set(prefs.claudeModel || DEFAULT_CLAUDE_MODEL);
    this.selectedOpenrouterModel.set(prefs.openrouterModel || DEFAULT_OPENROUTER_MODEL);
  }

  onOpenaiModelChange(modelId: string): void {
    if (!this.openaiModels.some(m => m.id === modelId)) {
      return;
    }
    this.selectedOpenaiModel.set(modelId);
    this.strategyService.updatePreferences({ openaiModel: modelId });
    const modelName = this.openaiModels.find(m => m.id === modelId)?.name || modelId;
    const message = this.translationService.t('aiPage.openaiModelUpdated', { model: modelName });
    this.notifications.success(message);
  }

  onClaudeModelChange(modelId: string): void {
    if (!this.claudeModels.some(m => m.id === modelId)) {
      return;
    }
    this.selectedClaudeModel.set(modelId);
    this.strategyService.updatePreferences({ claudeModel: modelId });
    const modelName = this.claudeModels.find(m => m.id === modelId)?.name || modelId;
    const message = this.translationService.t('aiPage.claudeModelUpdated', { model: modelName });
    this.notifications.success(message);
  }

  onOpenrouterModelChange(modelId: string): void {
    if (!this.openrouterModels.some(m => m.id === modelId)) {
      return;
    }
    this.selectedOpenrouterModel.set(modelId);
    this.strategyService.updatePreferences({ openrouterModel: modelId });
    const modelName = this.openrouterModels.find(m => m.id === modelId)?.name || modelId;
    const message = this.translationService.t('aiPage.openrouterModelUpdated', { model: modelName });
    this.notifications.success(message);
  }

  /** Forget every remembered merchant→category correction. */
  async clearCategoryMemory(): Promise<void> {
    this.clearingCategoryMemory.set(true);
    try {
      await this.categoryMemory.clear();
      this.notifications.success(this.translationService.t('aiPage.categoryMemoryCleared'));
    } catch (error) {
      this.notifications.error(this.failedSave.words(error, this.translationService.t('aiPage.categoryMemoryClearFailed')));
    } finally {
      this.clearingCategoryMemory.set(false);
    }
  }

  /** Forget every remembered merchant→tags decision. */
  async clearTagMemory(): Promise<void> {
    this.clearingTagMemory.set(true);
    try {
      await this.tagMemory.clear();
      this.notifications.success(this.translationService.t('aiPage.tagMemoryCleared'));
    } catch (error) {
      this.notifications.error(this.failedSave.words(error, this.translationService.t('aiPage.tagMemoryClearFailed')));
    } finally {
      this.clearingTagMemory.set(false);
    }
  }

  /**
   * The account's provider preferences as CloudLLMProviderService reads them to
   * pick who serves each feature: a copy laid over the defaults, since a map
   * stored before a field existed lacks it.
   */
  private storedProviderPreferences(): LLMProviderPreferences {
    return {
      ...DEFAULT_LLM_PROVIDER_PREFERENCES,
      ...this.authService.currentUser()?.preferences?.llmProviderPreferences,
    };
  }

  /**
   * Fills the form from the account's preferences and the stored keys; the
   * remembered counts load unawaited, since they are display-only and must not
   * hold back the key fields.
   */
  private async loadApiKeys(): Promise<void> {
    this.llmProviderPreferences = this.storedProviderPreferences();
    this.ragInsightsLevel.set(effectiveRagLevel(this.authService.currentUser()?.preferences));

    void this.categoryMemory.ensureLoaded();
    void this.tagMemory.ensureLoaded();

    const secrets = await this.providerKeys.resolve();
    if (this.providerKeys.loadFailed()) {
      this.keysLoaded.set(false);
      this.notifications.error(this.translationService.t('aiPage.keysUnavailable'));
      return;
    }

    this.geminiApiKey.set(secrets.gemini ?? '');
    this.openaiApiKey.set(secrets.openai ?? '');
    this.claudeApiKey.set(secrets.claude ?? '');
    this.openrouterApiKey.set(secrets.openrouter ?? '');
    this.keysLoaded.set(true);
  }

  /**
   * Saves the insights detail picked. A save the account refuses puts the
   * select, and the hint under it, back to the level the profile holds, which
   * the dashboard's insights read. The select is set as well as the signal: a
   * refusal that arrives before the page has drawn the pick leaves `[value]`
   * where it began, so the binding writes nothing. Only the newest pick puts
   * the select back, as with the provider selects.
   */
  async onRagLevelChange(event: MatSelectChange): Promise<void> {
    const level: RagInsightsLevel = event.value;
    if (!RAG_INSIGHTS_LEVELS.includes(level)) {
      return;
    }
    const newest = this.picks.take('ragInsightsLevel');
    this.ragInsightsLevel.set(level);
    const saved = await this.savePreference(
      { ragInsightsLevel: level, enableRagInsights: level !== 'off' },
      'aiPage.ragLevelLabel',
    );
    if (!saved && newest()) {
      const stored = effectiveRagLevel(this.authService.currentUser()?.preferences);
      this.ragInsightsLevel.set(stored);
      event.source.value = stored;
    }
  }

  /** Check if provider is available */
  isProviderAvailable(provider: LLMProvider): boolean {
    return this.cloudLLMProvider.isProviderAvailable(provider);
  }

  /**
   * Stores the Gemini text model picked on this device and confirms it; an id
   * the catalogue lacks is refused with a notice, and a failed store puts the
   * stored choice back.
   */
  onTextModelChange(modelId: string): void {
    if (!this.textModels.some(m => m.id === modelId)) {
      const message = this.translationService.t('aiPage.invalidModelSelection');
      this.notifications.error(message);
      return;
    }

    try {
      this.selectedTextModel.set(modelId);
      this.strategyService.updatePreferences({ textModel: modelId });
      const modelName = this.textModels.find(m => m.id === modelId)?.name || modelId;
      const message = this.translationService.t('aiPage.textModelUpdated', { model: modelName });
      this.notifications.success(message);
    } catch (error) {
      console.error('[AI Settings] Failed to change text model:', error);
      const message = this.translationService.t('aiPage.textModelUpdateFailed');
      this.notifications.error(message);
      this.loadModelSelection();
    }
  }

  onVisionModelChange(modelId: string): void {
    if (!this.visionModels.some(m => m.id === modelId)) {
      const message = this.translationService.t('aiPage.invalidModelSelection');
      this.notifications.error(message);
      return;
    }

    try {
      this.selectedVisionModel.set(modelId);
      this.strategyService.updatePreferences({ visionModel: modelId });
      const modelName = this.visionModels.find(m => m.id === modelId)?.name || modelId;
      const message = this.translationService.t('aiPage.visionModelUpdated', { model: modelName });
      this.notifications.success(message);
    } catch (error) {
      console.error('[AI Settings] Failed to change vision model:', error);
      const message = this.translationService.t('aiPage.visionModelUpdateFailed');
      this.notifications.error(message);
      this.loadModelSelection();
    }
  }

  /**
   * The one way a key leaves this page: the strategy writes it and chains the
   * provider bring-up the offline drain waits for. A refused write is reported
   * here, so no rejection reaches the global error handler — and the field
   * keeps what was typed, so the user can blur it again to retry. A refused
   * clear leaves the key stored and its provider armed, so a field still
   * empty when the refusal lands shows that key again, with its clear button
   * to retry; one typed into meanwhile keeps the typing. A refused typed save
   * never rewrites the field, even one emptied by hand since. A write refused
   * once the account has changed reports nothing and leaves the field alone.
   *
   * A write that lands is confirmed only when it changed what is stored: the
   * fields save every time focus leaves them, so the stored key is read
   * before the write (after it the store already holds the new one) and
   * compared with the field trimmed, as the store trims it. A new or changed
   * key says it was saved, a stored key emptied says it was removed, and a
   * field left as it was says nothing. While writes of one provider overlap,
   * one that lands after another has is compared with what the last to land
   * left; every other write is compared with what was stored when it was
   * asked. So each change of the stored key is confirmed once, in whatever
   * order the writes land or are refused. What the last to land left is
   * remembered only while a write of the provider by the same account is
   * out: a write asked after that reads the stored key again, and another
   * account's write that never settles does not keep it. With the stored keys not known nothing shows what the write
   * changed, and nothing is said. Nor is anything said of a write that lands
   * once the account has changed, or with the stored keys no longer known:
   * the notice would tell the next account of a key that is not theirs.
   */
  private async saveKey(provider: LLMProvider, value: string): Promise<void> {
    const known = this.providerKeys.keys();
    const account = this.authService.currentUser()?.id ?? null;
    const written = value.trim();
    const overlapKey = JSON.stringify([account, provider]);
    const overlap = this.keyOverlaps.get(overlapKey) ?? { out: 0 };
    this.keyOverlaps.set(overlapKey, overlap);
    overlap.out++;
    try {
      await this.strategyService.applyProviderKey(provider, value || undefined);
    } catch (error) {
      console.error('[AI Settings] API key not saved:', error);
      if ((this.authService.currentUser()?.id ?? null) !== account) return;
      this.notifications.error(this.failedSave.words(error, this.translationService.t('aiPage.keySaveFailed')));
      const field = this.keyFields()[provider];
      if (!value && !field()) field.set(this.providerKeys.keys()?.[provider] ?? '');
      return;
    } finally {
      if (--overlap.out === 0) this.keyOverlaps.delete(overlapKey);
    }
    if ((this.authService.currentUser()?.id ?? null) !== account) return;
    const landed = overlap.landed;
    overlap.landed = written;
    if (!known || !this.providerKeys.keys()) return;
    const before = landed ?? known[provider] ?? '';
    if (written === before) return;
    const notice = written ? 'aiPage.keySaved' : 'aiPage.keyRemoved';
    this.notifications.success(this.translationService.t(notice, { provider: this.providerName(provider) }));
  }

  /**
   * Saves what the Gemini key field holds on blur and after a clear, an empty
   * field deleting the stored key, once the stored keys have been loaded; the
   * last Test Key result is cleared either way.
   */
  async onGeminiApiKeyChange(): Promise<void> {
    this.geminiTestResult.set(null);
    if (!this.keysLoaded()) return;
    await this.saveKey('gemini', this.geminiApiKey());
  }

  async testGeminiApiKey(): Promise<void> {
    if (!this.geminiApiKey()) return;

    this.isTestingGemini.set(true);
    this.geminiTestResult.set(null);

    try {
      await this.cloudLLMProvider.updateProviderApiKey('gemini', this.geminiApiKey());
      if (this.cloudLLMProvider.isProviderAvailable('gemini')) {
        this.geminiTestResult.set('success');
      } else {
        this.geminiTestResult.set('error');
      }
    } catch {
      this.geminiTestResult.set('error');
    } finally {
      this.isTestingGemini.set(false);
    }
  }

  clearGeminiApiKey(): void {
    this.geminiApiKey.set('');
    this.geminiTestResult.set(null);
    void this.onGeminiApiKeyChange();
  }

  /** Saves what the OpenAI key field holds, as onGeminiApiKeyChange does for Gemini's. */
  async onOpenaiApiKeyChange(): Promise<void> {
    this.openaiTestResult.set(null);
    if (!this.keysLoaded()) return;
    await this.saveKey('openai', this.openaiApiKey());
  }

  async testOpenaiApiKey(): Promise<void> {
    if (!this.openaiApiKey()) return;

    this.isTestingOpenai.set(true);
    this.openaiTestResult.set(null);

    try {
      await this.cloudLLMProvider.updateProviderApiKey('openai', this.openaiApiKey());
      if (this.cloudLLMProvider.isProviderAvailable('openai')) {
        this.openaiTestResult.set('success');
      } else {
        this.openaiTestResult.set('error');
      }
    } catch {
      this.openaiTestResult.set('error');
    } finally {
      this.isTestingOpenai.set(false);
    }
  }

  clearOpenaiApiKey(): void {
    this.openaiApiKey.set('');
    this.openaiTestResult.set(null);
    void this.onOpenaiApiKeyChange();
  }

  /** Saves what the Claude key field holds, as onGeminiApiKeyChange does for Gemini's. */
  async onClaudeApiKeyChange(): Promise<void> {
    this.claudeTestResult.set(null);
    if (!this.keysLoaded()) return;
    await this.saveKey('claude', this.claudeApiKey());
  }

  async testClaudeApiKey(): Promise<void> {
    if (!this.claudeApiKey()) return;

    this.isTestingClaude.set(true);
    this.claudeTestResult.set(null);

    try {
      await this.cloudLLMProvider.updateProviderApiKey('claude', this.claudeApiKey());
      if (this.cloudLLMProvider.isProviderAvailable('claude')) {
        this.claudeTestResult.set('success');
      } else {
        this.claudeTestResult.set('error');
      }
    } catch {
      this.claudeTestResult.set('error');
    } finally {
      this.isTestingClaude.set(false);
    }
  }

  clearClaudeApiKey(): void {
    this.claudeApiKey.set('');
    this.claudeTestResult.set(null);
    void this.onClaudeApiKeyChange();
  }

  /**
   * Send the reader to OpenRouter to sign in and approve, so that no key is
   * typed here. On the web OpenRouter returns them to this page with a code.
   * A native shell cannot be returned to, so OpenRouter opens beside the app
   * and shows the code, and the card asks for it.
   */
  async connectOpenrouter(): Promise<void> {
    if (this.isConnectingOpenrouter()) return;
    this.isConnectingOpenrouter.set(true);
    try {
      if (this.platform() === 'web') {
        this.leaveFor(await this.openrouterConnect.begin(`${this.pageOrigin()}/ai`));
        return;
      }
      this.openOutside(await this.openrouterConnect.begin());
      this.openrouterCode.set('');
      this.openrouterAwaitingCode.set(true);
      this.isConnectingOpenrouter.set(false);
    } catch (error) {
      console.error('[AI Settings] OpenRouter sign-in not started:', error);
      this.isConnectingOpenrouter.set(false);
      this.notifications.error(this.failedSave.words(error, this.translationService.t('aiPage.openrouterConnectFailed')));
    }
  }

  /**
   * Exchange the code OpenRouter handed back for the reader's key, and store
   * it through the one path every provider key takes.
   */
  async finishOpenrouterConnect(code: string, state = ''): Promise<void> {
    this.isConnectingOpenrouter.set(true);
    try {
      const key = await this.openrouterConnect.complete(code, state);
      await this.strategyService.applyProviderKey('openrouter', key);
      this.openrouterApiKey.set(key);
      this.openrouterAwaitingCode.set(false);
      this.openrouterCode.set('');
      this.focusOpenrouterAction();
      this.notifications.success(this.translationService.t('aiPage.openrouterConnected'));
    } catch (error) {
      console.error('[AI Settings] OpenRouter not connected:', error instanceof Error ? error.message : 'unknown');
      this.openrouterAwaitingCode.set(false);
      this.notifications.error(this.failedSave.words(error, this.translationService.t('aiPage.openrouterConnectFailed')));
    } finally {
      this.isConnectingOpenrouter.set(false);
    }
  }

  /**
   * Forget the reader's OpenRouter key here. The key itself stays on their
   * OpenRouter account until they remove it there.
   */
  async disconnectOpenrouter(): Promise<void> {
    const held = this.openrouterApiKey();
    this.isConnectingOpenrouter.set(true);
    try {
      await this.strategyService.applyProviderKey('openrouter', undefined);
      this.openrouterApiKey.set('');
      this.focusOpenrouterAction();
      this.notifications.success(this.translationService.t('aiPage.openrouterDisconnected'));
    } catch (error) {
      console.error('[AI Settings] OpenRouter not disconnected:', error);
      this.openrouterApiKey.set(held);
      this.notifications.error(this.failedSave.words(error, this.translationService.t('aiPage.keySaveFailed')));
    } finally {
      this.isConnectingOpenrouter.set(false);
    }
  }

  /**
   * Finish a sign-in this tab started, when the page opens on OpenRouter's
   * return. The code and the state leave the address first, so neither stays
   * in history or reaches a reload.
   */
  private async completeOpenrouterReturn(): Promise<void> {
    const params = this.route.snapshot.queryParamMap;
    const code = params.get('code');
    if (!code) return;
    const state = params.get('state') ?? '';
    const pending = this.openrouterConnect.pending();
    await this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { code: null, state: null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
    if (pending) await this.finishOpenrouterConnect(code, state);
  }

  /**
   * The card's one button is swapped for another when it connects or
   * disconnects, and the pressed one leaves the page with focus on it. Focus
   * goes to its replacement, unless the reader has moved it elsewhere.
   */
  private focusOpenrouterAction(): void {
    focusWhenRendered(this.focus, '.openrouter-card mat-card-actions button', { onlyIfDropped: true });
  }

  /** Seam: the page's own origin, which OpenRouter returns the reader to. */
  protected pageOrigin(): string {
    return window.location.origin;
  }

  /** Seam: leave this page for OpenRouter's. */
  protected leaveFor(url: string): void {
    window.location.assign(url);
  }

  /** Seam: open OpenRouter beside a shell that cannot be returned to. */
  protected openOutside(url: string): void {
    window.open(url, '_blank', 'noopener');
  }

  /**
   * Writes the one provider the select `key` picked to the account, as its own
   * field of the provider map (`preferences.llmProviderPreferences.<key>`),
   * so a pick still out on another select, or one the account refused, is not
   * carried along with it (ADR 0307). A refused write names the select and
   * puts that one select back to the provider the profile holds, which
   * CloudLLMProviderService reads, leaving the other four as they show. Only
   * the newest pick on a select puts it back: an older one refused while a
   * newer is out leaves the select to the newer save.
   */
  async onProviderPreferenceChange(key: keyof LLMProviderPreferences, event: MatSelectChange): Promise<void> {
    const picked: LLMProvider = event.value;
    const newest = this.picks.take(key);
    this.llmProviderPreferences[key] = picked;
    const saved = await this.saveProvider(key, picked);
    if (!saved && newest()) {
      const stored = this.storedProviderPreferences()[key];
      this.llmProviderPreferences[key] = stored;
      event.source.value = stored;
      this.changeDetector.markForCheck();
    }
  }

  /** Whether the account saved the provider picked for `key`; a failure has already been shown, naming its select. */
  private async saveProvider(key: keyof LLMProviderPreferences, provider: LLMProvider): Promise<boolean> {
    try {
      await this.authService.updatePreferenceFields('llmProviderPreferences', { [key]: { set: provider } });
      return true;
    } catch (error) {
      this.reportSaveFailure(error, PROVIDER_PREFERENCE_LABELS[key]);
      return false;
    }
  }

  /** Whether the account saved the preference; a failure has already been shown, naming the control by `labelKey`. */
  private async savePreference(pref: Record<string, unknown>, labelKey: string): Promise<boolean> {
    try {
      await this.authService.updateUserPreferences(pref);
      return true;
    } catch (error) {
      this.reportSaveFailure(error, labelKey);
      return false;
    }
  }

  private reportSaveFailure(error: unknown, labelKey: string): void {
    this.notifications.error(this.failedSave.words(
      error,
      saveFailedNotice(labelKey, (key, params) => this.translationService.t(key, params))
    ));
  }

  /**
   * The ids of the lines a held queue button is described by: the queue
   * card's count and its label, its being read, not imported and closed
   * lines, and the page's offline line. Each is on its element only while
   * that element is drawn.
   */
  protected readonly queueLineIds = ((seq: number) => ({
    count: `ai-queue-count-${seq}`,
    label: `ai-queue-label-${seq}`,
    reading: `ai-queue-reading-${seq}`,
    failed: `ai-queue-failed-${seq}`,
    closed: `ai-queue-closed-${seq}`,
    offline: `ai-queue-offline-${seq}`,
  }))(++queueCardSeq);

  /** The ids of the queue card's lines that are drawn now, in the order drawn. */
  private readonly queueLinesDrawn = computed<string[]>(() => [
    this.queueLineIds.count,
    this.queueLineIds.label,
    ...(this.readingCount() > 0 ? [this.queueLineIds.reading] : []),
    ...(this.failedCount() > 0 ? [this.queueLineIds.failed] : []),
    ...(this.queueClosed() ? [this.queueLineIds.closed] : []),
  ]);

  /**
   * What a held Sync Now names as its description, or null while it can be
   * pressed: the card's drawn lines, which say how many wait, how many are
   * being read and whether the queue closed, and the page's offline line when
   * the device is offline. No sentence is written for the hold; the lines
   * that already stand on the page are its reason. While its own sync is what
   * holds it, running online on a queue still this tab's, the not imported
   * line is left out: a receipt out of tries is not why the button waits, and
   * the count and the being read line are.
   */
  protected readonly syncHeldBy = computed<string | null>(() => {
    if (this.canSyncNow()) return null;
    const heldByOwnSync = this.queueSyncing() && this.isOnline() && !this.queueClosed();
    return [
      ...this.queueLinesDrawn().filter(id => !heldByOwnSync || id !== this.queueLineIds.failed),
      ...(this.isOnline() ? [] : [this.queueLineIds.offline]),
    ].join(' ');
  });

  /** Whether Clear Queue has nothing to act on: nothing is queued, or the queue is no longer this tab's. */
  protected readonly clearHeld = computed(() => !this.hasQueuedEntries() || this.queueClosed());

  /** What a held Clear Queue names as its description, or null while it can be pressed: the card's drawn lines. */
  protected readonly clearHeldBy = computed<string | null>(() =>
    this.clearHeld() ? this.queueLinesDrawn().join(' ') : null
  );

  /** The line under the provider cards while offline, with the wait for Sync Now after it while Auto-sync is off. */
  protected offlineWarning = computed(() => queuedReceiptLine(
    (key, params) => this.translationService.t(key, params),
    this.translationService.t('aiPage.offlineWarning'),
    this.autoSync(),
  ));

  /**
   * Whether Sync Now has something to do: receipts wait, the device is online,
   * the queue is still this tab's, and no drain is running.
   */
  protected canSyncNow(): boolean {
    return this.pendingQueueCount() > 0 && this.isOnline() && !this.queueClosed() && !this.queueSyncing();
  }

  /**
   * Stores the switch. Turned on where Sync Now could run, it runs it: the
   * connection is already here, so no `online` event is coming to drain the
   * receipts that waited while it was off.
   */
  onAutoSyncChange(enabled: boolean): void {
    this.autoSync.set(enabled);
    this.strategyService.updatePreferences({ autoSync: enabled });
    if (enabled && this.canSyncNow()) void this.syncQueue();
  }

  /**
   * Drains the offline queue and says what it sent, in the notice
   * `QueueSyncNoticeService.afterSyncNow` composes. Where Sync Now has nothing
   * to do it returns first: the held button is not the guard, since it keeps
   * focus by staying pressable, and a press on it still reaches this method.
   */
  async syncQueue(): Promise<void> {
    if (!this.canSyncNow()) return;

    this.queueSyncNotice.afterSyncNow(await this.offlineQueue.syncQueue(), MAX_RETRY_COUNT);
  }

  /**
   * Empties the offline queue and says so. With nothing queued, or the queue
   * no longer this tab's, it returns first: the held button keeps focus by
   * staying pressable, and a press on it still reaches this method.
   */
  async clearQueue(): Promise<void> {
    if (this.clearHeld()) return;

    try {
      await this.offlineQueue.clearAll();
      this.showToast('aiPage.queueCleared');
    } catch {
      const message = this.translationService.t('aiPage.queueClearFailed');
      this.notifications.error(message);
    }
  }

  private showToast(key: string): void {
    this.notifications.success(this.translationService.t(key));
  }
}
