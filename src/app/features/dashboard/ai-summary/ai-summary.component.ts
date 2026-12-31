import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  Injector,
  input,
  output,
  SecurityContext,
  signal,
  untracked,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import {
  PreviousPeriodData,
  isRateLimitMessage,
} from '../../../core/services/llm-provider.interface';
import { CloudLLMProviderService } from '../../../core/services/cloud-llm-provider.service';
import { goalProgressAmount } from '../../../core/utils/goal-progress.utils';
import { transactionFingerprint } from '../../../core/utils/insight-facts.utils';
import { stripAdviceArtifacts } from '../../../core/utils/llm-text.utils';
import { groupExpensesByCategory } from '../../../core/utils/transaction-aggregation.utils';
import { CurrencyService } from '../../../core/services/currency.service';
import { TranslationService } from '../../../core/services/translation.service';
import { AuthService } from '../../../core/services/auth.service';
import { CategoryService } from '../../../core/services/category.service';
import { RagContextService } from '../../../core/services/rag-context.service';
import { AnalyticsService } from '../../../core/services/analytics.service';
import {
  Budget, CategoryTotal, Goal, Transaction, MonthlyTotal,
  RAG_TIER_CONFIGS, effectiveRagLevel,
} from '../../../models';
import {
  containsPotentialXSS,
  holdHeadingsUnder,
  markdownToHtml,
} from '../../../core/utils/markdown.utils';
import { TranslatePipe } from '../../../shared/pipes/translate.pipe';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { LoadingSpinnerComponent } from '../../../shared/components/loading-spinner/loading-spinner.component';
import { LoadFailedComponent } from '../../../shared/components/load-failed/load-failed.component';
import {
  FocusContext,
  FocusHold,
  focusWhenRendered,
  holdFocusWhenRendered,
} from '../../../shared/utils/focus-when-rendered';
import { swallowed } from '../../../core/utils/swallowed.utils';

/** What a summary was written without, because the page could not read it. */
type LeftOut = 'goals' | 'budgets' | 'goalsAndBudgets';

/** The sentence that says so, by what was left out. */
const LEFT_OUT_SENTENCES: Record<LeftOut, string> = {
  goals: 'ai.goalsLeftOut',
  budgets: 'ai.budgetsLeftOut',
  goalsAndBudgets: 'ai.goalsAndBudgetsLeftOut',
};

/** The card's heading, which takes focus from code. */
const TITLE = '.title';

@Component({
  selector: 'app-ai-summary',
  standalone: true,
  imports: [
    LoadingSpinnerComponent,
    LoadFailedComponent,
    EmptyStateComponent,
    CommonModule,
    MatCardModule,
    MatIconModule,
    MatButtonModule,
    TranslatePipe
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './ai-summary.component.html',
  styleUrl: './ai-summary.component.scss'
})
export class AiSummaryComponent {
  private cloudLLMProvider = inject(CloudLLMProviderService);
  private currencyService = inject(CurrencyService);
  private translationService = inject(TranslationService);
  private authService = inject(AuthService);
  private categoryService = inject(CategoryService);
  private ragContextService = inject(RagContextService);
  private analytics = inject(AnalyticsService);
  private sanitizer = inject(DomSanitizer);
  private host = inject<ElementRef<HTMLElement>>(ElementRef);
  private injector = inject(Injector);
  private destroyRef = inject(DestroyRef);
  private readonly focus: FocusContext = {
    host: this.host.nativeElement,
    injector: this.injector,
    destroyRef: this.destroyRef,
  };

  /**
   * The period's transactions the summary describes; under three, the card says there is too
   * little to summarise and nothing is generated.
   */
  transactions = input<Transaction[]>([]);
  period = input<string>('this month');
  baseCurrency = input<string>('USD');
  previousPeriodData = input<PreviousPeriodData | null>(null);
  previousPeriodByCategory = input<CategoryTotal[] | null>(null);
  /**
   * Trailing-window expenses (~6 months, including the current period) used as
   * the baseline for RAG anomaly detection. Null falls back to current period.
   */
  historicalExpenses = input<Transaction[] | null>(null);
  budgets = input<Budget[]>([]);
  goals = input<Goal[]>([]);
  /**
   * The page's goals read failed before it answered, none has answered since
   * and no goal is held (#637): `goals` is empty because nothing was read.
   * The summary is still written, and the card says it leaves goals out.
   */
  goalsNotRead = input(false);
  /** The same of the budgets. */
  budgetsNotRead = input(false);
  /**
   * The page's budgets read is out and nothing has answered it yet (#675).
   * No summary is asked for meanwhile: the budgets are in the prompt and in
   * the cache key, so one written from the period's rows alone was written
   * again a moment later, once the budgets arrived. The page lowers this
   * however the read ends, with an answer, a failure or a refusal, and the
   * summary is then asked for once, with `budgetsNotRead` saying whether it
   * leaves the budgets out. It is a wait for a read to end and never for
   * budgets to exist: a summary without them is still written.
   */
  budgetsFirstReadOut = input(false);
  /**
   * Whether a read the summary leaves out stands failed, so the note's Retry
   * has something to reopen; false while the retried read is out.
   */
  canRetryLeftOut = input(false);
  /** The note's Retry was pressed: the page reopens every read that stopped, the left-out ones among them. */
  readonly retryLeftOut = output<void>();

  /**
   * The summary's markdown, from this session's cache or the provider, or a localized failure
   * message, which the card renders through `formatMarkdown`.
   */
  summary = signal<string>('');
  advice = signal<string>('');
  isLoading = signal(false);
  hasError = signal(false);

  /** What the summary on screen was written without, or null when both reads are in. */
  private leftOut = computed<LeftOut | null>(() => {
    if (this.goalsNotRead()) return this.budgetsNotRead() ? 'goalsAndBudgets' : 'goals';
    return this.budgetsNotRead() ? 'budgets' : null;
  });

  /**
   * The catalog key of the note the card heads its insights with, or null:
   * nothing is said where nothing is left out, an account with no goals
   * included, nor under three rows, where there are no insights.
   */
  leftOutNote = computed(() => {
    const leftOut = this.leftOut();
    return leftOut !== null && this.hasEnoughData() ? LEFT_OUT_SENTENCES[leftOut] : null;
  });

  /** Up from a press of the note's Retry until the reads it reopened have landed. */
  private awaitingRetry = signal(false);

  /**
   * The hold the note's last Retry made, for the landing of its reads to
   * end: it knows whether focus on the heading is still the hold's or the
   * reader's own.
   */
  private hold: FocusHold | null = null;

  /**
   * Bumped by every load. A generation captures it before its first await and
   * drops everything it produces — the rendered text, the cache write, the
   * spinner — once the counter has moved past it.
   *
   * Two provider round trips separate the request from its result, and the
   * period selector, the locale, the RAG tier and the goal list can all change
   * inside that gap. The house pattern is transaction-window.service.ts.
   */
  private generation = 0;

  /** Beyond this a stored summary describes a window the user has moved on from. */
  private static readonly CACHE_TTL_MS = 60 * 60 * 1000;

  /** The user's RAG grounding depth (persisted in Firestore; legacy boolean migrated) */
  private ragLevel = computed(() =>
    effectiveRagLevel(this.authService.currentUser()?.preferences)
  );

  /**
   * Cache key for sessionStorage (includes locale for language-specific
   * caching, and the RAG level so changing tiers regenerates instead of
   * serving a stale cached summary).
   *
   * Read once per request, in the effect below, and then passed down. Never
   * re-read after an await: it tracks live signals, so re-reading it at write
   * time filed a finished summary under whatever the selector had moved to.
   *
   * Every transaction's id and revision is in it, not only the first few, and so is each goal's
   * progress and target, since goals feed the prompt: a later row, a contribution, a linked
   * transaction or a target change each regenerates the summary rather than serving the cached one.
   *
   * So is what of each budget the prompt reads (its name, category, limit and currency; what was
   * spent it takes from the rows), so a summary written before the budgets arrived is not served
   * once they have. And so is what the summary leaves out (#637): one written without the goals or
   * the budgets is kept under a key of its own, and is never served once that read has answered,
   * even with nothing.
   */
  private cacheKey = computed(() => {
    const txFingerprint = transactionFingerprint(this.transactions());
    const locale = this.translationService.currentLocale();
    const grounding = this.ragLevel();
    const provider = this.authService.currentUser()?.preferences?.llmProviderPreferences?.insights ?? 'gemini';
    const goalsFingerprint = this.goals()
      .map(g => `${g.id}:${goalProgressAmount(g)}/${g.targetAmount}`)
      .sort()
      .join(',');
    const budgetsFingerprint = this.budgets()
      .map(b => `${b.id}:${b.categoryId}:${b.amount}${b.currency}:${b.name}`)
      .sort()
      .join(',');
    const leaves = `leaves-${this.leftOut() ?? 'nothing'}`;
    return `ai-summary-${this.period()}-${locale}-${grounding}-${provider}-${leaves}-${goalsFingerprint}-${budgetsFingerprint}-${txFingerprint}`;
  });

  /** Check if any cloud AI provider is available */
  isAvailable = computed(() => this.cloudLLMProvider.hasAnyCloudProvider());

  /** Minimum transactions required for insights */
  hasEnoughData = computed(() => this.transactions().length >= 3);

  /**
   * Prompt category names resolve through the categories signal (in the
   * providers and RagContextService). Generating before it loads would label
   * every category "Other" and cache that summary for an hour, so generation
   * waits until the merged defaults+user list has arrived.
   */
  private categoriesReady = computed(() => this.categoryService.categories().length > 0);

  /**
   * The card draws its spinner: a summary is being written, or there are
   * rows enough for one and it waits for the budgets' first read to end
   * (budgetsFirstReadOut), so the card is not blank for that moment.
   */
  readonly writing = computed(() => this.isLoading() || (this.hasEnoughData() && this.budgetsFirstReadOut()));

  constructor() {
    effect(() => {
      const txns = this.transactions();
      const period = this.period();
      const key = this.cacheKey();
      const ready = this.isAvailable() && this.categoriesReady() && !this.budgetsFirstReadOut();

      untracked(() => {
        if (txns.length >= 3 && ready) {
          void this.loadInsights(txns, period, key);
        }
      });
    });

    effect(() => {
      if (!this.awaitingRetry()) return;
      if (this.leftOutNote() !== null && !this.canRetryLeftOut()) return;
      untracked(() => {
        this.awaitingRetry.set(false);
        const held = this.hold;
        this.hold = null;
        focusWhenRendered(
          this.focus,
          ['.left-out-note .load-failed-landing', '.refresh-btn:not(:disabled)', TITLE],
          { onlyIfDropped: true, held }
        );
      });
    });
  }

  /**
   * The note's Retry. The button leaves the card while the reads it reopened
   * are out, and focus, dropped with it, stands on the card's heading until
   * they have landed: that landing is armed before the reads open, so it
   * comes first should they answer at once. Focus then goes on to the Retry
   * again if one failed again; else, the note gone, to the card's first
   * control, refresh, or stays on the heading while refresh is disabled over
   * a summary being written again. Focus the reader has put anywhere else
   * stays there, and so does focus the reader put on the heading themselves
   * or came back to it with.
   */
  retryLeftOutReads(): void {
    this.hold = holdFocusWhenRendered(this.focus, TITLE, this.hold, { scrollTo: true });
    this.retryLeftOut.emit();
    this.awaitingRetry.set(true);
  }

  /**
   * Bumps the generation before the cache read, so a cache hit supersedes a generation still in
   * flight; bumped after it, that older run would pass its own guard on return and overwrite the
   * cached text just put on screen. The superseded run no longer lowers the generating state when
   * it returns, so the cache hit lowers it: nothing is being generated for what is now shown.
   */
  private async loadInsights(
    transactions: Transaction[],
    period: string,
    key: string,
  ): Promise<void> {
    const gen = ++this.generation;

    const cached = this.getCachedInsights(key);
    if (cached) {
      this.summary.set(cached.summary);
      this.advice.set(cached.advice);
      this.hasError.set(false);
      this.isLoading.set(false);
      return;
    }

    await this.generateInsights(transactions, period, key, gen);
  }

  async refresh(): Promise<void> {
    const key = this.cacheKey();
    const gen = ++this.generation;
    this.clearCache(key);
    await this.generateInsights(this.transactions(), this.period(), key, gen);
  }

  /**
   * Waits for the exchange rates before anything is converted: a conversion before they load falls
   * back to 1:1 and would cache wrong figures for an hour. Only a run in which both the summary and
   * the advice answered is cached, since a cached failure message would outlast a rate limit that
   * has cleared.
   */
  private async generateInsights(
    transactions: Transaction[],
    period: string,
    key: string,
    gen: number,
  ): Promise<void> {
    if (!this.cloudLLMProvider.hasAnyCloudProvider() || transactions.length < 3 || !this.categoriesReady()) {
      return;
    }

    this.isLoading.set(true);
    this.hasError.set(false);

    try {
      await this.currencyService.ensureRatesLoaded();
      if (gen !== this.generation) {
        return;
      }

      this.analytics.trackAiAssistUsed({ feature: 'summary' });

      const currency = this.baseCurrency();
      const periodTotal = this.calculatePeriodTotal(transactions);
      const readablePeriod = this.formatPeriod(period);

      let summaryFailed = false;
      let adviceFailed = false;

      const level = this.ragLevel();
      const ragContext = level !== 'off'
        ? this.ragContextService.buildSummaryGrounding({
            transactions,
            previousByCategory: this.previousPeriodByCategory(),
            baseCurrency: currency,
            historicalExpenses: this.historicalExpenses(),
            config: RAG_TIER_CONFIGS[level],
          })
        : undefined;

      let summaryResult: string;
      try {
        summaryResult = await this.cloudLLMProvider.generateSpendingSummary(
          transactions,
          readablePeriod,
          currency,
          this.previousPeriodData(),
          this.budgets(),
          this.goals(),
          ragContext
        );
      } catch (error) {
        summaryFailed = true;
        summaryResult = this.describeFailure(error);
      }

      let adviceResult: string;
      try {
        adviceResult = stripAdviceArtifacts(
          await this.cloudLLMProvider.getFinancialAdvice(periodTotal, currency, readablePeriod)
        );
      } catch (error) {
        adviceFailed = true;
        adviceResult = this.describeFailure(error, 'ai.adviceFallback');
      }

      if (gen !== this.generation) {
        return;
      }

      this.summary.set(summaryResult);
      this.advice.set(adviceResult);

      if (!summaryFailed && !adviceFailed) {
        this.cacheInsights(key, summaryResult, adviceResult);
      }
    } catch (error) {
      console.error('Failed to generate AI insights:', error);
      if (gen === this.generation) {
        this.hasError.set(true);
      }
    } finally {
      if (gen === this.generation) {
        this.isLoading.set(false);
      }
    }
  }

  /**
   * Translate a generation failure into a localized, actionable message.
   * The default explains the failure; advice uses a generic tip fallback
   * unless the cause is something the user can act on.
   */
  private describeFailure(error: unknown, fallbackKey = 'ai.summaryUnavailable'): string {
    const message = error instanceof Error ? error.message : String(error);
    if (message.includes('API key not valid') || message.includes('API_KEY_INVALID')) {
      return this.translationService.t('ai.invalidApiKey');
    }
    if (isRateLimitMessage(message)) {
      return this.translationService.t('ai.rateLimited');
    }
    return this.translationService.t(fallbackKey);
  }

  private calculatePeriodTotal(transactions: Transaction[]): MonthlyTotal {
    const baseCurrency = this.baseCurrency();
    const toBase = (t: Transaction) => this.currencyService.amountInBase(t, baseCurrency);

    const income = transactions
      .filter(t => t.type === 'income')
      .reduce((sum, t) => sum + toBase(t), 0);

    const expense = transactions
      .filter(t => t.type === 'expense')
      .reduce((sum, t) => sum + toBase(t), 0);

    return {
      income,
      expense,
      balance: income - expense,
      transactionCount: transactions.length,
      byCategory: groupExpensesByCategory(transactions, toBase),
    };
  }

  /**
   * This session's summary and advice for a key while they are fresh. A cache that cannot be read is
   * ignored and counts as none.
   */
  private getCachedInsights(key: string): { summary: string; advice: string } | null {
    try {
      const cached = sessionStorage.getItem(key);
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Date.now() - parsed.timestamp < AiSummaryComponent.CACHE_TTL_MS) {
          return { summary: parsed.summary, advice: parsed.advice };
        }
      }
    } catch (error) {
      swallowed(error, 'a cache that cannot be read or parsed counts as no cache');
    }
    return null;
  }

  /** Keeps the summary and advice for this session. A refused write, a full quota say, is ignored. */
  private cacheInsights(key: string, summary: string, advice: string): void {
    try {
      sessionStorage.setItem(key, JSON.stringify({
        summary,
        advice,
        timestamp: Date.now()
      }));
    } catch (error) {
      swallowed(error, 'a refused write, a full quota say, only costs asking for the summary again');
    }
  }

  /** Drops this session's summary and advice for a key. A store that refuses is ignored. */
  private clearCache(key: string): void {
    try {
      sessionStorage.removeItem(key);
    } catch (error) {
      swallowed(error, 'a session store that refuses the removal cannot be read for the entry either');
    }
  }

  /** Convert period key to human-readable string for AI prompts */
  private formatPeriod(period: string): string {
    const periodMap: Record<string, string> = {
      'thisMonth': 'this month',
      'lastMonth': 'last month',
      'last3Months': 'the last 3 months',
      'thisYear': 'this year'
    };

    if (periodMap[period]) {
      return periodMap[period];
    }

    return period;
  }

  /**
   * Format markdown to HTML for display.
   *
   * The string work lives in core/utils/markdown.utils so the insights narrative
   * shares it rather than carrying a second copy of the XSS pre-check. The
   * sanitizer call stays here, because trusting HTML belongs where it is
   * rendered.
   *
   * On either path the text's own headings are held under the card's title, an h2, so the
   * summary's `## ` sections read as h3.
   */
  formatMarkdown(markdown: string): SafeHtml {
    if (containsPotentialXSS(markdown)) {
      console.warn('[AI Summary] Potential XSS detected in markdown content');
      return holdHeadingsUnder(this.sanitizer.sanitize(SecurityContext.HTML, markdown) || '', 2);
    }
    return this.sanitizer.bypassSecurityTrustHtml(holdHeadingsUnder(markdownToHtml(markdown), 2));
  }
}
