import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Component, SecurityContext, signal } from '@angular/core';
import { DomSanitizer, ɵDomSanitizerImpl } from '@angular/platform-browser';
import { AiSummaryComponent } from './ai-summary.component';
import { CloudLLMProviderService } from '../../../core/services/cloud-llm-provider.service';
import { CurrencyService } from '../../../core/services/currency.service';
import { TranslationService } from '../../../core/services/translation.service';
import { AuthService } from '../../../core/services/auth.service';
import { CategoryService } from '../../../core/services/category.service';
import { RagContextService } from '../../../core/services/rag-context.service';
import { AnalyticsService } from '../../../core/services/analytics.service';
import { Budget, Category, Goal, RAG_TIER_CONFIGS, Transaction, User } from '../../../models';
import {
  channels, consoleLines, createBudget, createCategory, createTimestamp, createTransaction, createUser,
  createTranslationStub, expectEveryHeldLineRead, expectToken, headingOutline, hoverValue, paintedBackground,
  paintedColor, quietConsole, ratio, tokenValue, withTheme, provideNoMotion, PALETTES, computedAs, inPalette,
  withAppCascade,
} from '../../../core/services/testing';
import { keepTheStorageWhereFound } from '../../../core/services/testing/page-storage';

describe('AiSummaryComponent', () => {
  let cloudLLM: jasmine.SpyObj<CloudLLMProviderService>;
  let ragContext: jasmine.SpyObj<RagContextService>;
  let currency: jasmine.SpyObj<CurrencyService>;
  let analytics: jasmine.SpyObj<AnalyticsService>;
  let currentUser: ReturnType<typeof signal<User | null>>;
  let categories: ReturnType<typeof signal<Category[]>>;

  function build() {
    const fixture = TestBed.createComponent(AiSummaryComponent);
    return fixture;
  }

  /**
   * Typed view of the private surface these tests drive.
   *
   * Declared rather than cast inline per call site: an inline `as unknown as`
   * compiles against any shape, so when loadInsights gained its key parameter
   * every one of them would have gone on passing undefined silently.
   */
  interface Internals {
    cacheKey(): string;
    loadInsights(transactions: Transaction[], period: string, key: string): Promise<void>;
    generation: number;
  }

  const internals = (component: AiSummaryComponent): Internals =>
    component as unknown as Internals;

  beforeEach(async () => {
    sessionStorage.clear();
    cloudLLM = jasmine.createSpyObj('CloudLLMProviderService', [
      'hasAnyCloudProvider',
      'generateSpendingSummary',
      'getFinancialAdvice',
    ]);
    cloudLLM.hasAnyCloudProvider.and.returnValue(true);
    cloudLLM.generateSpendingSummary.and.resolveTo('Summary text');
    cloudLLM.getFinancialAdvice.and.resolveTo('Advice text');

    currency = jasmine.createSpyObj('CurrencyService', ['convert', 'amountInBase', 'ensureRatesLoaded']);
    currency.convert.and.callFake((a: number) => a);
    currency.amountInBase.and.callFake((t: Transaction) => t.amountInBaseCurrency);
    currency.ensureRatesLoaded.and.resolveTo(undefined);
    const translation = jasmine.createSpyObj('TranslationService', ['t', 'currentLocale']);
    translation.t.and.callFake((k: string) => k);
    translation.currentLocale.and.returnValue('en');
    ragContext = jasmine.createSpyObj('RagContextService', ['buildSummaryGrounding']);
    ragContext.buildSummaryGrounding.and.returnValue('GROUNDING');
    analytics = jasmine.createSpyObj('AnalyticsService', ['trackAiAssistUsed']);
    currentUser = signal<User | null>(createUser());
    categories = signal<Category[]>([createCategory()]);
    const sanitizer = jasmine.createSpyObj('DomSanitizer', ['sanitize', 'bypassSecurityTrustHtml']);
    sanitizer.sanitize.and.callFake((_ctx: number, val: string) => `sanitized:${val}`);
    sanitizer.bypassSecurityTrustHtml.and.callFake((val: string) => val);

    await TestBed.configureTestingModule({
      imports: [AiSummaryComponent],
      providers: [
        { provide: CloudLLMProviderService, useValue: cloudLLM },
        { provide: CurrencyService, useValue: currency },
        { provide: TranslationService, useValue: translation },
        { provide: AuthService, useValue: { currentUser } },
        { provide: CategoryService, useValue: { categories } },
        { provide: RagContextService, useValue: ragContext },
        { provide: DomSanitizer, useValue: sanitizer },
        { provide: AnalyticsService, useValue: analytics },
      ],
    })
      .overrideComponent(AiSummaryComponent, { set: { imports: [], template: '' } })
      .compileComponents();
  });

  afterEach(() => sessionStorage.clear());

  it('should create', () => {
    expect(build().componentInstance).toBeTruthy();
  });

  it('exposes availability and data-sufficiency signals', () => {
    const fixture = build();
    const component = fixture.componentInstance;
    expect(component.isAvailable()).toBeTrue();
    expect(component.hasEnoughData()).toBeFalse();
    fixture.componentRef.setInput('transactions', [
      createTransaction(), createTransaction(), createTransaction(),
    ]);
    expect(component.hasEnoughData()).toBeTrue();
  });

  describe('formatMarkdown', () => {
    it('converts headers, emphasis and lists to HTML', () => {
      const html = build().componentInstance.formatMarkdown(
        '## Heading\n**bold** and *italic*\n- one\n- two\nplain',
      ) as string;
      expect(html).toContain('<h3 class="markdown-h2">Heading</h3>');
      expect(html).toContain('<strong>bold</strong>');
      expect(html).toContain('<em>italic</em>');
      expect(html).toContain('<ul class="markdown-list">');
      expect(html).toContain('<li>one</li>');
      expect(html).toContain('<p>plain</p>');
    });

    it('sanitizes content with potential XSS instead of trusting it', () => {
      const result = build().componentInstance.formatMarkdown('<script>alert(1)</script>') as string;
      expect(result).toBe('sanitized:<script>alert(1)</script>');
    });
  });

  describe('private helpers', () => {
    it('formatPeriod maps known keys and passes through custom labels', () => {
      const c = build().componentInstance as unknown as { formatPeriod: (p: string) => string };
      expect(c.formatPeriod('thisMonth')).toBe('this month');
      expect(c.formatPeriod('last3Months')).toBe('the last 3 months');
      expect(c.formatPeriod('Jan 2024')).toBe('Jan 2024');
    });

    it('calculatePeriodTotal reads the base-currency snapshot rather than a live conversion', () => {
      const fixture = build();
      fixture.componentRef.setInput('baseCurrency', 'USD');
      const c = fixture.componentInstance as unknown as {
        calculatePeriodTotal: (t: Transaction[]) => { income: number; expense: number; balance: number };
      };
      const total = c.calculatePeriodTotal([
        createTransaction({ type: 'income', amount: 100, amountInBaseCurrency: 200 }),
        createTransaction({ type: 'expense', amount: 40, amountInBaseCurrency: 90, categoryId: 'a' }),
        createTransaction({ type: 'expense', amount: 10, amountInBaseCurrency: 10, categoryId: 'a' }),
      ]);
      expect(total.income).toBe(200);
      expect(total.expense).toBe(100);
      expect(total.balance).toBe(100);
      expect(currency.convert).not.toHaveBeenCalled();
    });

    it('describeFailure maps known error causes to localized keys', () => {
      const c = build().componentInstance as unknown as {
        describeFailure: (e: unknown, k?: string) => string;
      };
      expect(c.describeFailure(new Error('API key not valid'))).toBe('ai.invalidApiKey');
      expect(c.describeFailure(new Error('429 rate limit exceeded'))).toBe('ai.rateLimited');
      expect(c.describeFailure(new Error('other'), 'ai.adviceFallback')).toBe('ai.adviceFallback');
    });
  });

  describe('cacheKey', () => {
    it('keys two sets differently when they share only their first five ids', () => {
      const fixture = build();
      const it = internals(fixture.componentInstance);
      const shared = Array.from(
        { length: 5 }, (_, i) => createTransaction({ id: `shared-transaction-id-${i}` }));

      fixture.componentRef.setInput('transactions', [...shared, createTransaction({ id: 'tail-a' })]);
      const keyA = it.cacheKey();

      fixture.componentRef.setInput('transactions', [...shared, createTransaction({ id: 'tail-b' })]);
      const keyB = it.cacheKey();

      expect(keyA)
        .withContext('five shared ids longer than 100 characters together, so a key cut at 100 characters never reaches the sixth')
        .not.toBe(keyB);
    });

    it('changes the key when a transaction is edited, even though its id set is unchanged', () => {
      const fixture = build();
      const it = internals(fixture.componentInstance);
      const base = [
        createTransaction({ id: 'a', updatedAt: createTimestamp(new Date('2026-01-01T00:00:00Z')) }),
        createTransaction({ id: 'b', updatedAt: createTimestamp(new Date('2026-01-02T00:00:00Z')) }),
      ];
      fixture.componentRef.setInput('transactions', base);
      const before = it.cacheKey();

      fixture.componentRef.setInput('transactions', [
        base[0],
        { ...base[1], updatedAt: createTimestamp(new Date('2026-01-03T00:00:00Z')) },
      ]);
      const after = it.cacheKey();

      expect(before).not.toBe(after);
    });

    it('keys the same set the same regardless of transaction order', () => {
      const fixture = build();
      const it = internals(fixture.componentInstance);
      const set = [createTransaction({ id: 'a' }), createTransaction({ id: 'b' }), createTransaction({ id: 'c' })];

      fixture.componentRef.setInput('transactions', set);
      const forward = it.cacheKey();

      fixture.componentRef.setInput('transactions', [...set].reverse());
      const reversed = it.cacheKey();

      expect(forward).toBe(reversed);
    });
  });

  describe('cacheKey, over what the summary leaves out (#637)', () => {
    it('keys a summary that leaves out goals, budgets, both or nothing each apart', () => {
      const fixture = build();
      const it = internals(fixture.componentInstance);
      const keys = new Set<string>();
      for (const [goals, budgets] of [[false, false], [true, false], [false, true], [true, true]]) {
        fixture.componentRef.setInput('goalsNotRead', goals);
        fixture.componentRef.setInput('budgetsNotRead', budgets);
        keys.add(it.cacheKey());
      }

      expect(keys.size).withContext('distinct keys').toBe(4);
    });

    it('changes the key when a budget arrives, and when its limit, its name or its category changes', () => {
      const fixture = build();
      const it = internals(fixture.componentInstance);
      const keys = new Set<string>([it.cacheKey()]);
      for (const budget of [
        createBudget({ id: 'b1', name: 'Books', amount: 100, categoryId: 'food' }),
        createBudget({ id: 'b1', name: 'Books', amount: 150, categoryId: 'food' }),
        createBudget({ id: 'b1', name: 'Reading', amount: 150, categoryId: 'food' }),
        createBudget({ id: 'b1', name: 'Reading', amount: 150, categoryId: 'leisure' }),
      ]) {
        fixture.componentRef.setInput('budgets', [budget]);
        keys.add(it.cacheKey());
      }

      expect(keys.size).withContext('distinct keys').toBe(5);
    });

    it('keys the same budgets the same regardless of their order', () => {
      const fixture = build();
      const it = internals(fixture.componentInstance);
      const a = createBudget({ id: 'a' });
      const b = createBudget({ id: 'b' });

      fixture.componentRef.setInput('budgets', [a, b]);
      const forward = it.cacheKey();
      fixture.componentRef.setInput('budgets', [b, a]);

      expect(it.cacheKey()).toBe(forward);
    });
  });

  describe('insight generation', () => {
    const txns = [createTransaction(), createTransaction(), createTransaction()];

    /** One full load, keyed the way the effect keys it. */
    async function generate(component: AiSummaryComponent) {
      const it = internals(component);
      await it.loadInsights(txns, 'thisMonth', it.cacheKey());
    }

    it('populates summary and advice and caches successful results', async () => {
      const component = build().componentInstance;
      await generate(component);
      expect(component.summary()).toBe('Summary text');
      expect(component.advice()).toBe('Advice text');
      expect(component.isLoading()).toBeFalse();
      cloudLLM.generateSpendingSummary.calls.reset();
      await generate(component);
      expect(cloudLLM.generateSpendingSummary).not.toHaveBeenCalled();
    });

    it('hands the advice its category totals ranked, ties by category id', async () => {
      const component = build().componentInstance;
      const internal = internals(component);
      await internal.loadInsights([
        createTransaction({ type: 'expense', amount: 30, categoryId: 'transport' }),
        createTransaction({ type: 'expense', amount: 50, categoryId: 'shopping' }),
        createTransaction({ type: 'income', amount: 900, categoryId: 'employment_salary' }),
        createTransaction({ type: 'expense', amount: 50, categoryId: 'food' }),
      ], 'thisMonth', internal.cacheKey());

      expect(cloudLLM.getFinancialAdvice.calls.mostRecent().args[0].byCategory).toEqual([
        { categoryId: 'food', total: 50 },
        { categoryId: 'shopping', total: 50 },
        { categoryId: 'transport', total: 30 },
      ]);
    });

    it('migrates the legacy boolean to the standard tier config', async () => {
      currentUser.set(createUser({ preferences: { enableRagInsights: true } as User['preferences'] }));
      await generate(build().componentInstance);
      expect(ragContext.buildSummaryGrounding).toHaveBeenCalledWith(
        jasmine.objectContaining({ config: RAG_TIER_CONFIGS.standard }));
    });

    it('threads the explicit tier config into the grounding build', async () => {
      currentUser.set(createUser({ preferences: { ragInsightsLevel: 'deep' } as User['preferences'] }));
      await generate(build().componentInstance);
      expect(ragContext.buildSummaryGrounding).toHaveBeenCalledWith(
        jasmine.objectContaining({ config: RAG_TIER_CONFIGS.deep }));
    });

    it('never builds grounding at level off, even with the legacy boolean on', async () => {
      currentUser.set(createUser({
        preferences: { ragInsightsLevel: 'off', enableRagInsights: true } as User['preferences'],
      }));
      await generate(build().componentInstance);
      expect(ragContext.buildSummaryGrounding).not.toHaveBeenCalled();
      const args = cloudLLM.generateSpendingSummary.calls.mostRecent().args;
      expect(args[6]).toBeUndefined();
    });

    it('waits for exchange rates before building the grounding', async () => {
      currentUser.set(createUser({ preferences: { ragInsightsLevel: 'standard' } as User['preferences'] }));
      await generate(build().componentInstance);
      expect(currency.ensureRatesLoaded).toHaveBeenCalledBefore(ragContext.buildSummaryGrounding);
    });

    it('regenerates instead of serving the cache when the tier changes', async () => {
      currentUser.set(createUser({ preferences: { ragInsightsLevel: 'light' } as User['preferences'] }));
      const component = build().componentInstance;
      await generate(component);
      expect(cloudLLM.generateSpendingSummary).toHaveBeenCalledTimes(1);

      currentUser.set(createUser({ preferences: { ragInsightsLevel: 'deep' } as User['preferences'] }));
      await generate(component);
      expect(cloudLLM.generateSpendingSummary).toHaveBeenCalledTimes(2);
    });

    it('regenerates instead of serving the cache when a goal changes', async () => {
      const fixture = build();
      const component = fixture.componentInstance;
      await generate(component);
      expect(cloudLLM.generateSpendingSummary).toHaveBeenCalledTimes(1);

      fixture.componentRef.setInput('goals', [
        { id: 'g1', contributedAmount: 500, targetAmount: 2000 } as Goal
      ]);
      await generate(component);
      expect(cloudLLM.generateSpendingSummary).toHaveBeenCalledTimes(2);
    });

    it('regenerates instead of serving a summary written before the budgets arrived', async () => {
      const fixture = build();
      const component = fixture.componentInstance;
      await generate(component);
      expect(cloudLLM.generateSpendingSummary).toHaveBeenCalledTimes(1);

      fixture.componentRef.setInput('budgets', [createBudget({ id: 'b1' })]);
      await generate(component);

      expect(cloudLLM.generateSpendingSummary).toHaveBeenCalledTimes(2);
    });

    for (const missing of ['goalsNotRead', 'budgetsNotRead'] as const) {
      it(`caches a summary written while ${missing} under a key of its own, and does not serve it once the read has answered`, async () => {
        const fixture = build();
        const component = fixture.componentInstance;
        fixture.componentRef.setInput(missing, true);
        await generate(component);
        await generate(component);
        expect(cloudLLM.generateSpendingSummary).withContext('requests, while the read is missing').toHaveBeenCalledTimes(1);

        fixture.componentRef.setInput(missing, false);
        await generate(component);
        expect(cloudLLM.generateSpendingSummary).withContext('requests, once the read answered with nothing').toHaveBeenCalledTimes(2);

        fixture.componentRef.setInput(missing, true);
        await generate(component);
        expect(cloudLLM.generateSpendingSummary).withContext('requests, back on the partial key').toHaveBeenCalledTimes(2);
      });
    }

    it('shows a fallback message when summary generation fails', async () => {
      cloudLLM.generateSpendingSummary.and.rejectWith(new Error('API key not valid'));
      const component = build().componentInstance;
      await generate(component);
      expect(component.summary()).toBe('ai.invalidApiKey');
    });

    it('does not generate without a provider or enough data', async () => {
      cloudLLM.hasAnyCloudProvider.and.returnValue(false);
      const component = build().componentInstance;
      await generate(component);
      expect(cloudLLM.generateSpendingSummary).not.toHaveBeenCalled();
    });

    it('refresh clears the cache and regenerates', async () => {
      const fixture = build();
      fixture.componentRef.setInput('transactions', txns);
      const component = fixture.componentInstance;
      await component.refresh();
      expect(cloudLLM.generateSpendingSummary).toHaveBeenCalled();
    });

    it('does not generate while categories are still loading', async () => {
      categories.set([]);
      await generate(build().componentInstance);
      expect(cloudLLM.generateSpendingSummary).not.toHaveBeenCalled();
    });

    it('emits one usage event per load, after the rates are in', async () => {
      await generate(build().componentInstance);
      expect(analytics.trackAiAssistUsed).toHaveBeenCalledTimes(1);
      expect(analytics.trackAiAssistUsed)
        .toHaveBeenCalledWith({ feature: 'summary' });
    });

    it('does not count a cache hit as a request', async () => {
      const component = build().componentInstance;
      await generate(component);
      analytics.trackAiAssistUsed.calls.reset();

      await generate(component);
      expect(analytics.trackAiAssistUsed).not.toHaveBeenCalled();
    });

    it('generates once categories arrive after the transactions', async () => {
      categories.set([]);
      const fixture = build();
      fixture.componentRef.setInput('transactions', txns);
      fixture.detectChanges();
      await fixture.whenStable();
      expect(cloudLLM.generateSpendingSummary).not.toHaveBeenCalled();

      categories.set([createCategory()]);
      fixture.detectChanges();
      await fixture.whenStable();
      expect(cloudLLM.generateSpendingSummary).toHaveBeenCalled();
    });
  });

  describe('superseding an in-flight generation', () => {
    const txns = [createTransaction(), createTransaction(), createTransaction()];

    /** Holds a generation open until the returned resolver is called. */
    function heldSummary(): (text: string) => void {
      let release!: (text: string) => void;
      cloudLLM.generateSpendingSummary.and.returnValue(
        new Promise<string>(resolve => { release = resolve; }));
      return release;
    }

    it('keys the cached summary on the period the request was built with', async () => {
      const fixture = build();
      fixture.componentRef.setInput('transactions', txns);
      fixture.componentRef.setInput('period', 'thisMonth');
      const it = internals(fixture.componentInstance);

      await it.loadInsights(txns, 'thisMonth', it.cacheKey());

      const keys = Object.keys(sessionStorage).filter(key => key.startsWith('ai-summary-'));
      expect(keys.length).toBe(1);
      expect(keys[0]).toContain('thisMonth');
      expect(keys[0]).not.toContain('lastMonth');
    });

    it('drops a superseded run instead of overwriting the newer summary', async () => {
      const fixture = build();
      fixture.componentRef.setInput('transactions', txns);
      const component = fixture.componentInstance;
      const it = internals(component);

      const releaseA = heldSummary();
      const keyA = it.cacheKey();
      const runA = it.loadInsights(txns, 'lastMonth', keyA);

      cloudLLM.generateSpendingSummary.and.resolveTo('August summary');
      fixture.componentRef.setInput('period', 'thisMonth');
      await it.loadInsights(txns, 'thisMonth', it.cacheKey());
      expect(component.summary()).toBe('August summary');

      releaseA('July summary');
      await runA;

      expect(component.summary()).toBe('August summary');
      expect(sessionStorage.getItem(keyA)).toBeNull();
    });

    it('leaves the loading flag up while a newer run is still in flight', async () => {
      const fixture = build();
      fixture.componentRef.setInput('transactions', txns);
      const component = fixture.componentInstance;
      const it = internals(component);

      const releaseA = heldSummary();
      const runA = it.loadInsights(txns, 'lastMonth', it.cacheKey());

      const releaseB = heldSummary();
      fixture.componentRef.setInput('period', 'thisMonth');
      const runB = it.loadInsights(txns, 'thisMonth', it.cacheKey());

      releaseA('July summary');
      await runA;
      expect(component.isLoading()).toBeTrue();

      releaseB('August summary');
      await runB;
      expect(component.isLoading()).toBeFalse();
    });

    it('lets a cache hit supersede an in-flight generation', async () => {
      const fixture = build();
      fixture.componentRef.setInput('transactions', txns);
      const component = fixture.componentInstance;
      const it = internals(component);

      fixture.componentRef.setInput('period', 'thisMonth');
      const keyB = it.cacheKey();
      sessionStorage.setItem(keyB, JSON.stringify({
        summary: 'Cached August', advice: 'Cached advice', timestamp: Date.now(),
      }));

      fixture.componentRef.setInput('period', 'lastMonth');
      const releaseA = heldSummary();
      const runA = it.loadInsights(txns, 'lastMonth', it.cacheKey());

      fixture.componentRef.setInput('period', 'thisMonth');
      await it.loadInsights(txns, 'thisMonth', keyB);
      expect(component.summary()).toBe('Cached August');

      releaseA('July summary');
      await runA;
      expect(component.summary()).toBe('Cached August');
    });

    it('lowers the generating state when a cached summary answers while a run is in flight, and leaves it down once that run returns', async () => {
      const fixture = build();
      fixture.componentRef.setInput('transactions', txns);
      const component = fixture.componentInstance;
      const it = internals(component);

      fixture.componentRef.setInput('period', 'thisMonth');
      const keyB = it.cacheKey();
      sessionStorage.setItem(keyB, JSON.stringify({
        summary: 'Cached August', advice: 'Cached advice', timestamp: Date.now(),
      }));

      fixture.componentRef.setInput('period', 'lastMonth');
      const releaseA = heldSummary();
      const runA = it.loadInsights(txns, 'lastMonth', it.cacheKey());
      await Promise.resolve();
      expect(component.isLoading()).withContext('generating, while the run is out').toBeTrue();

      fixture.componentRef.setInput('period', 'thisMonth');
      await it.loadInsights(txns, 'thisMonth', keyB);

      expect(component.isLoading()).withContext('generating, once the cache answered').toBeFalse();

      releaseA('July summary');
      await runA;

      expect(component.isLoading()).withContext('generating, once the superseded run returned').toBeFalse();
      expect(component.summary()).withContext('the summary').toBe('Cached August');
    });

    it('counts no usage event for a run that is superseded before its providers', async () => {
      const fixture = build();
      fixture.componentRef.setInput('transactions', txns);
      const component = fixture.componentInstance;
      const it = internals(component);

      let releaseRates!: () => void;
      currency.ensureRatesLoaded.and.returnValue(
        new Promise<void>(resolve => { releaseRates = resolve; }));
      const runA = it.loadInsights(txns, 'lastMonth', it.cacheKey());

      currency.ensureRatesLoaded.and.resolveTo(undefined);
      fixture.componentRef.setInput('period', 'thisMonth');
      await it.loadInsights(txns, 'thisMonth', it.cacheKey());
      analytics.trackAiAssistUsed.calls.reset();

      releaseRates();
      await runA;

      expect(analytics.trackAiAssistUsed).not.toHaveBeenCalled();
      expect(cloudLLM.generateSpendingSummary).toHaveBeenCalledTimes(1);
    });
  });
});

/**
 * The card as the dashboard renders it: what carries `card-actions` is the
 * card's own menu.
 */
@Component({
  standalone: true,
  imports: [AiSummaryComponent],
  template: `
    <app-ai-summary>
      <span card-actions class="projected-action"></span>
    </app-ai-summary>
  `,
})
class AiSummaryWithActionHostComponent {}

describe('AiSummaryComponent, through its own template', () => {
  keepTheStorageWhereFound();

  let fixture: ComponentFixture<AiSummaryComponent>;
  let component: AiSummaryComponent;
  let llm: jasmine.SpyObj<CloudLLMProviderService>;

  const el = () => fixture.nativeElement as HTMLElement;
  const text = (selector: string) => el().querySelector(selector)?.textContent?.trim() ?? null;
  const rows = (count: number) =>
    Array.from({ length: count }, (_, i) => createTransaction({ id: `t${i}`, amount: 10 + i }));

  function render(transactions: Transaction[] = rows(5)): void {
    fixture = TestBed.createComponent(AiSummaryComponent);
    fixture.componentRef.setInput('transactions', transactions);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  beforeEach(async () => {
    sessionStorage.clear();
    llm = jasmine.createSpyObj('CloudLLMProviderService', [
      'hasAnyCloudProvider', 'generateSpendingSummary', 'getFinancialAdvice',
    ]);
    llm.hasAnyCloudProvider.and.returnValue(true);
    llm.generateSpendingSummary.and.resolveTo('Summary text');
    llm.getFinancialAdvice.and.resolveTo('Advice text');

    const currencySpy = jasmine.createSpyObj('CurrencyService', ['convert', 'amountInBase', 'ensureRatesLoaded']);
    currencySpy.convert.and.callFake((a: number) => a);
    currencySpy.amountInBase.and.callFake((t: Transaction) => t.amountInBaseCurrency);
    currencySpy.ensureRatesLoaded.and.resolveTo(undefined);
    const rag = jasmine.createSpyObj('RagContextService', ['buildSummaryGrounding']);
    rag.buildSummaryGrounding.and.returnValue('GROUNDING');
    const sanitizer = jasmine.createSpyObj('DomSanitizer', ['sanitize', 'bypassSecurityTrustHtml']);
    sanitizer.sanitize.and.callFake((_ctx: number, val: string) => val);
    sanitizer.bypassSecurityTrustHtml.and.callFake((val: string) => val);

    await TestBed.configureTestingModule({
      imports: [AiSummaryComponent],
      providers: [
        { provide: CloudLLMProviderService, useValue: llm },
        { provide: CurrencyService, useValue: currencySpy },
        { provide: TranslationService, useValue: createTranslationStub() },
        { provide: AuthService, useValue: { currentUser: signal<User | null>(createUser()) } },
        { provide: CategoryService, useValue: { categories: signal<Category[]>([createCategory()]) } },
        { provide: RagContextService, useValue: rag },
        { provide: DomSanitizer, useValue: sanitizer },
        { provide: AnalyticsService, useValue: jasmine.createSpyObj('AnalyticsService', ['trackAiAssistUsed']) },
        provideNoMotion(),
      ],
    }).compileComponents();
  });

  it('renders nothing at all when no cloud provider is configured', () => {
    llm.hasAnyCloudProvider.and.returnValue(false);
    render();

    expect(el().querySelector('.ai-summary-card')).toBeNull();
    expect(el().textContent?.trim()).toBe('');
  });

  it('heads the card and labels its refresh control', () => {
    render();

    expect(text('.title')).toBe('ai.insights');
    const refresh = el().querySelector('.refresh-btn') as HTMLButtonElement;
    expect(refresh.getAttribute('aria-label')).toBe('ai.refresh');
    expect(refresh.getAttribute('title')).toBe('ai.refresh');
  });

  it('titles the card one level under the page, and its empty state one under the title', () => {
    const outline = () => headingOutline(el());
    render(rows(2));
    expect(outline())
      .withContext("the dashboard's h1 heads the page, so the card's title is an h2, as every other card's is, and its empty state an h3")
      .toEqual(['h2 ai.insights', 'h3 ai.noInsights']);

    render();
    component.isLoading.set(false);
    component.hasError.set(false);
    component.summary.set('Groceries are **up** 18%.');
    component.advice.set('Try a weekly cap.');
    fixture.detectChanges();
    expect(outline()).toEqual(['h2 ai.insights']);
  });

  it("sets its title in the look of every other card's title", () => {
    render();
    const title = el().querySelector('.title') as HTMLElement;
    const size = tokenValue('--text-lg', 'font-size');
    for (const theme of ['light', 'dark'] as const) {
      withTheme(theme, () => {
        const style = getComputedStyle(title);
        expect({
          fontSize: style.fontSize,
          fontWeight: style.fontWeight,
          lineHeight: style.lineHeight,
          letterSpacing: style.letterSpacing,
          textTransform: style.textTransform,
          margin: style.margin,
          color: style.color,
        })
          .withContext(`${theme}: Recent Transactions' title, --text-lg at 600 on a line one and a half times`
            + ' its size in the primary text, set as written, since capitals mark nothing in ja or tc')
          .toEqual({
            fontSize: size,
            fontWeight: '600',
            lineHeight: `${parseFloat(size) * 1.5}px`,
            letterSpacing: 'normal',
            textTransform: 'none',
            margin: '0px',
            color: tokenValue('--text-primary'),
          });
      });
    }
  });

  it('holds the summary\'s own headings under the card\'s title', () => {
    render();
    component.isLoading.set(false);
    component.hasError.set(false);
    component.summary.set([
      '## Spending Pattern',
      'Groceries are **up** 18%.',
      '### Dining out',
      'Up a fifth on last month.',
      '## Actionable Insights',
      '- Cap dining out',
    ].join('\n'));
    component.advice.set('');
    fixture.detectChanges();

    expect(headingOutline(el())).toEqual([
      'h2 ai.insights', 'h3 Spending Pattern', 'h4 Dining out', 'h3 Actionable Insights',
    ]);
  });

  it('holds the raw headings of text the sanitiser takes under the card\'s title', () => {
    const warn = quietConsole('warn', ['[AI Summary] Potential XSS', 'WARNING: sanitizing HTML']);
    const real = TestBed.inject(ɵDomSanitizerImpl);
    const sanitize = TestBed.inject(DomSanitizer).sanitize as jasmine.Spy;
    sanitize.and.callFake((context: SecurityContext, value: string) => real.sanitize(context, value));
    const summary = '<h1>Report</h1>\n<script>track()</script>\n<h2>Next month</h2>\nGroceries are up.';
    render();
    component.isLoading.set(false);
    component.hasError.set(false);
    component.summary.set(summary);
    component.advice.set('');
    fixture.detectChanges();

    expect(sanitize).toHaveBeenCalledWith(SecurityContext.HTML, summary);
    expect(String(component.formatMarkdown(summary)))
      .withContext("Angular's sanitiser, behind the component's own sanitize call, drops the script before the card's [innerHTML] binding sees the text")
      .not.toContain('<script');
    expect(el().querySelector('.structured-content script')).withContext('the script, on the card').toBeNull();
    expect(headingOutline(el())).toEqual(['h2 ai.insights', 'h3 Report', 'h4 Next month']);
    expect(consoleLines(warn, '[AI Summary] Potential XSS').length)
      .withContext('the text took the sanitiser, not the markdown renderer')
      .toBeGreaterThan(0);
    consoleLines(warn, 'WARNING: sanitizing HTML');
    expectEveryHeldLineRead(warn);
  });

  it('says there is nothing to summarise below three rows, and locks refresh', () => {
    render(rows(2));

    expect(component.hasEnoughData()).toBeFalse();
    expect(el().querySelector('app-empty-state')?.textContent).toContain('ai.noInsights');
    expect((el().querySelector('.refresh-btn') as HTMLButtonElement).disabled).toBeTrue();
    expect(el().querySelector('.insight-section')).toBeNull();
  });

  it('shows the spinner and spins the refresh icon while generating', () => {
    render();
    component.isLoading.set(true);
    fixture.detectChanges();

    expect(el().querySelector('app-loading-spinner')?.textContent).toContain('ai.generating');
    expect(el().querySelector('.refresh-btn mat-icon')?.classList).toContain('spinning');
    expect((el().querySelector('.refresh-btn') as HTMLButtonElement).disabled).toBeTrue();
    expect(el().querySelector('.insight-section')).toBeNull();
  });

  it('shows the failure in its own state rather than an empty card', () => {
    render();
    component.isLoading.set(false);
    component.hasError.set(true);
    fixture.detectChanges();

    expect(text('.error-state span')).toBe('errors.generic');
    expect(el().querySelector('.insight-section')).toBeNull();
    expect(el().querySelector('.advice-section')).toBeNull();
  });

  it('renders the summary as HTML and the advice as plain text', () => {
    render();
    component.isLoading.set(false);
    component.hasError.set(false);
    component.summary.set('Groceries are **up** 18%.');
    component.advice.set('Try a weekly cap.');
    fixture.detectChanges();

    const body = el().querySelector('.structured-content') as HTMLElement;
    expect(body.querySelector('strong')?.textContent).toBe('up');
    expect(text('.advice-header span')).toBe('ai.financialAdvice');
    expect(text('.advice-text')).toBe('Try a weekly cap.');
  });

  it('leaves the advice block out when there is no advice', () => {
    render();
    component.isLoading.set(false);
    component.summary.set('Just a summary.');
    component.advice.set('');
    fixture.detectChanges();

    expect(el().querySelector('.insight-section')).not.toBeNull();
    expect(el().querySelector('.advice-section')).toBeNull();
  });

  it('projects the card actions into its header, after refresh', () => {
    const hostFixture = TestBed.createComponent(AiSummaryWithActionHostComponent);
    hostFixture.detectChanges();

    const header = hostFixture.nativeElement.querySelector('.header-content') as HTMLElement;
    const action = header.querySelector('.projected-action');
    expect(action).withContext('in the header').not.toBeNull();
    const refresh = header.querySelector('.refresh-btn') as HTMLElement;
    expect(refresh.compareDocumentPosition(action!) & Node.DOCUMENT_POSITION_FOLLOWING)
      .withContext('after refresh')
      .toBeTruthy();
  });

  it('reaches refresh from its own button once there is enough data', () => {
    render();
    component.isLoading.set(false);
    fixture.detectChanges();
    const refreshed = spyOn(component, 'refresh');

    (el().querySelector('.refresh-btn') as HTMLButtonElement).click();

    expect(refreshed).toHaveBeenCalled();
  });

  describe("while the budgets' first read is out (#675)", () => {
    const budget = createBudget({ id: 'b1' });

    /** The card as the page first draws it: the period's rows in, the budgets' first read still out. */
    function renderHeld(): void {
      fixture = TestBed.createComponent(AiSummaryComponent);
      fixture.componentRef.setInput('transactions', rows(5));
      fixture.componentRef.setInput('budgetsFirstReadOut', true);
      component = fixture.componentInstance;
      fixture.detectChanges();
    }

    /** The read ends, with what the page then passes down, all in one render as the page's handler sets them. */
    async function end(inputs: { budgets?: Budget[]; budgetsNotRead?: boolean }): Promise<void> {
      fixture.componentRef.setInput('budgets', inputs.budgets ?? []);
      fixture.componentRef.setInput('budgetsNotRead', inputs.budgetsNotRead ?? false);
      fixture.componentRef.setInput('budgetsFirstReadOut', false);
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
    }

    it('asks for no summary, and says one is on its way', async () => {
      renderHeld();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(llm.generateSpendingSummary).not.toHaveBeenCalled();
      expect(el().querySelector('app-loading-spinner')).withContext('the spinner').not.toBeNull();
      expect(el().querySelector('app-empty-state')).withContext('no empty state').toBeNull();
    });

    it('asks once, with the budgets, when the read answers', async () => {
      renderHeld();
      await end({ budgets: [budget] });

      expect(llm.generateSpendingSummary).toHaveBeenCalledTimes(1);
      expect(llm.generateSpendingSummary.calls.mostRecent().args[4]).withContext("the budgets the prompt is given").toEqual([budget]);
      expect(el().querySelector('.left-out-note')).toBeNull();
      expect(text('.structured-content')).toBe('Summary text');
    });

    it('asks once, and says it leaves budgets out, when the read fails', async () => {
      renderHeld();
      await end({ budgetsNotRead: true });

      expect(llm.generateSpendingSummary).toHaveBeenCalledTimes(1);
      expect(el().querySelector('.left-out-note [role="alert"]')?.textContent?.trim()).toBe('ai.budgetsLeftOut');
      expect(text('.structured-content')).toBe('Summary text');
    });

    it('asks once, with no budgets and no note, when the read is refused', async () => {
      renderHeld();
      await end({});

      expect(llm.generateSpendingSummary).toHaveBeenCalledTimes(1);
      expect(el().querySelector('.left-out-note')).toBeNull();
      expect(text('.structured-content')).toBe('Summary text');
    });

    it('writes one summary and not two on a cold load whose rows arrive before the budgets', async () => {
      fixture = TestBed.createComponent(AiSummaryComponent);
      fixture.componentRef.setInput('budgetsFirstReadOut', true);
      component = fixture.componentInstance;
      fixture.detectChanges();
      fixture.componentRef.setInput('transactions', rows(5));
      fixture.detectChanges();
      await fixture.whenStable();

      await end({ budgets: [budget] });

      expect(llm.generateSpendingSummary).toHaveBeenCalledTimes(1);
    });

    it('says there is too little to summarise under three rows, read or not', () => {
      fixture = TestBed.createComponent(AiSummaryComponent);
      fixture.componentRef.setInput('transactions', rows(2));
      fixture.componentRef.setInput('budgetsFirstReadOut', true);
      fixture.detectChanges();

      expect(el().querySelector('app-loading-spinner')).toBeNull();
      expect(text('app-empty-state')).toContain('ai.noInsights');
    });

    it('still writes one when the reader presses refresh while the read is out', async () => {
      renderHeld();

      await component.refresh();

      expect(llm.generateSpendingSummary).toHaveBeenCalledTimes(1);
    });
  });

  describe('what the summary leaves out (#637)', () => {
    const NOTE = '.left-out-note';
    const RETRY = '.left-out-note .load-failed-retry';
    const note = (): HTMLElement | null => el().querySelector<HTMLElement>(NOTE);

    function leaveOut(inputs: { goals?: boolean; budgets?: boolean; canRetry?: boolean }): void {
      fixture.componentRef.setInput('goalsNotRead', inputs.goals ?? false);
      fixture.componentRef.setInput('budgetsNotRead', inputs.budgets ?? false);
      fixture.componentRef.setInput('canRetryLeftOut', inputs.canRetry ?? false);
      fixture.detectChanges();
      TestBed.tick();
    }

    for (const [goals, budgets, key] of [
      [true, false, 'ai.goalsLeftOut'],
      [false, true, 'ai.budgetsLeftOut'],
      [true, true, 'ai.goalsAndBudgetsLeftOut'],
    ] as const) {
      it(`says ${key}, as an alert with a Retry, and still shows the summary`, async () => {
        render();
        leaveOut({ goals, budgets, canRetry: true });
        await fixture.whenStable();
        fixture.detectChanges();

        expect(note()?.querySelector('[role="alert"]')?.textContent?.trim()).withContext('the sentence').toBe(key);
        expect(text(RETRY)).withContext('the button').toContain('common.retry');
        expect(text('.structured-content')).withContext('the summary').toBe('Summary text');
      });
    }

    it('shows nothing of it while both reads are read, as for an account with no goals and no budgets', () => {
      render();
      leaveOut({});

      expect(note()).toBeNull();
    });

    it('shows nothing of it below three rows, where there are no insights to leave anything out of', () => {
      render(rows(2));
      leaveOut({ goals: true, canRetry: true });

      expect(note()).toBeNull();
    });

    it('keeps the sentence and draws no Retry while the retried read is out', () => {
      render();
      leaveOut({ goals: true, canRetry: false });

      expect(note()?.querySelector('[role="alert"]')?.textContent?.trim()).withContext('the sentence').toBe('ai.goalsLeftOut');
      expect(el().querySelector(RETRY)).withContext('the button').toBeNull();
    });

    it('asks the page once, on Retry, to reopen what failed', () => {
      render();
      leaveOut({ goals: true, canRetry: true });
      let asked = 0;
      component.retryLeftOut.subscribe(() => asked++);

      (el().querySelector(RETRY) as HTMLButtonElement).click();

      expect(asked).toBe(1);
    });

    it('hands focus back to its Retry when the retried read fails again', () => {
      render();
      leaveOut({ goals: true, canRetry: true });
      const retry = el().querySelector(RETRY) as HTMLButtonElement;
      retry.focus();
      retry.click();
      leaveOut({ goals: true, canRetry: false });
      expect(document.activeElement).withContext('focus, while the retried read is out').toBe(el().querySelector('.title'));

      leaveOut({ goals: true, canRetry: true });

      expect(document.activeElement).withContext('focus').toBe(el().querySelector(RETRY));
    });

    it("hands focus to the card's heading once the retried read has answered, while the summary is written again", () => {
      render();
      leaveOut({ goals: true, canRetry: true });
      const retry = el().querySelector(RETRY) as HTMLButtonElement;
      retry.focus();
      retry.click();
      leaveOut({ goals: true, canRetry: false });

      leaveOut({});

      expect(note()).withContext('the note').toBeNull();
      expect((el().querySelector('.refresh-btn') as HTMLButtonElement).disabled).withContext('refresh, disabled').toBeTrue();
      expect(document.activeElement).withContext('focus').toBe(el().querySelector('.title'));
    });

    it('hands focus to refresh, the first control, once the retried read has answered and the whole summary is served from the cache', async () => {
      render();
      await fixture.whenStable();
      leaveOut({ goals: true, canRetry: true });
      await fixture.whenStable();
      const retry = el().querySelector(RETRY) as HTMLButtonElement;
      retry.focus();
      retry.click();
      leaveOut({ goals: true, canRetry: false });

      leaveOut({});

      expect(llm.generateSpendingSummary).withContext('requests').toHaveBeenCalledTimes(2);
      expect((el().querySelector('.refresh-btn') as HTMLButtonElement).disabled).withContext('refresh, disabled').toBeFalse();
      expect(document.activeElement).withContext('focus').toBe(el().querySelector('.refresh-btn'));
    });

    it('leaves focus the reader holds elsewhere where it is', () => {
      render();
      leaveOut({ goals: true, canRetry: true });
      (el().querySelector(RETRY) as HTMLButtonElement).click();
      leaveOut({ goals: true, canRetry: false });
      const elsewhere = document.createElement('button');
      document.body.appendChild(elsewhere);
      elsewhere.focus();

      leaveOut({});

      expect(document.activeElement).withContext('focus').toBe(elsewhere);
      elsewhere.remove();
    });

    it('moves no focus when a read answers that no Retry was pressed for', () => {
      render();
      leaveOut({ goals: true, canRetry: true });

      leaveOut({});

      expect(document.activeElement).withContext('focus').toBe(document.body);
    });
  });

  describe('colours', () => {
    const THEMES = ['light', 'dark'] as const;

    function showContent(): void {
      render();
      component.isLoading.set(false);
      component.hasError.set(false);
      component.summary.set('Groceries are **up** 18%.');
      component.advice.set('Try a weekly cap.');
      fixture.detectChanges();
    }

    function find(selector: string): HTMLElement {
      const found = el().querySelector(selector) as HTMLElement | null;
      expect(found).withContext(selector).toBeTruthy();
      return found as HTMLElement;
    }

    /**
     * The colours of the card's gradient, as computed. Each top-level
     * argument that is a colour once its stop position is dropped counts,
     * so a `color-mix()` stop is read whole rather than as its operands.
     */
    function gradientStops(card: HTMLElement): string[] {
      const image = getComputedStyle(card).backgroundImage;
      const body = /^linear-gradient\((.*)\)$/.exec(image)?.[1] ?? '';
      const parts: string[] = [];
      let depth = 0;
      let start = 0;
      for (let i = 0; i < body.length; i++) {
        if (body[i] === '(') depth++;
        else if (body[i] === ')') depth--;
        else if (body[i] === ',' && depth === 0) {
          parts.push(body.slice(start, i).trim());
          start = i + 1;
        }
      }
      parts.push(body.slice(start).trim());
      return parts
        .map(part => part.replace(/\s+-?[\d.]+(?:%|px)$/, ''))
        .filter(part => CSS.supports('color', part));
    }

    /**
     * Runs `check` once per stop of the card's gradient, with that stop laid
     * flat under the card's content. The painted-contrast walk reads
     * background colours, not images, and the gradient is painted over the
     * card's own background colour, so that colour goes one level down.
     */
    function overEveryStop(theme: string, check: (stop: string) => void): void {
      const card = find('.ai-summary-card');
      const host = el();
      const stops = gradientStops(card);
      expect(stops.length).withContext(`${theme} gradient stops on the card`).toBeGreaterThanOrEqual(2);
      host.style.backgroundColor = getComputedStyle(card).backgroundColor;
      card.style.backgroundImage = 'none';
      try {
        for (const stop of stops) {
          card.style.backgroundColor = stop;
          check(stop);
        }
      } finally {
        card.style.removeProperty('background-color');
        card.style.removeProperty('background-image');
        host.style.removeProperty('background-color');
      }
    }

    function expectOnItsBackground(target: HTMLElement, floor: number, context: string): void {
      expect(ratio(paintedColor(target), paintedBackground(target)))
        .withContext(context)
        .toBeGreaterThanOrEqual(floor);
    }

    it('paints the advice header, its icon and its body in the warning text on an opaque warning tint, at AA or better, in both themes', () => {
      showContent();
      for (const theme of THEMES) {
        withTheme(theme, () => {
          const advice = find('.advice-section');
          expect(channels(getComputedStyle(advice).backgroundColor).alpha)
            .withContext(`${theme} advice tint is opaque`)
            .toBe(1);
          const parts = [
            ['header', '.advice-header span', 4.5],
            ['icon', '.advice-header mat-icon', 3],
            ['body', '.advice-text', 4.5],
          ] as const;
          for (const [label, selector, floor] of parts) {
            const part = find(selector);
            expectOnItsBackground(part, floor, `${theme} advice ${label} on its tint`);
            expect(getComputedStyle(part).color)
              .withContext(`${theme} advice ${label}`)
              .toBe(tokenValue('--color-warning-text'));
          }
        });
      }
    });

    it('paints the failure in the error text on an opaque error tint, at AA or better, in both themes', () => {
      render();
      component.isLoading.set(false);
      component.hasError.set(true);
      fixture.detectChanges();
      for (const theme of THEMES) {
        withTheme(theme, () => {
          const state = find('.error-state');
          expect(channels(getComputedStyle(state).backgroundColor).alpha)
            .withContext(`${theme} error tint is opaque`)
            .toBe(1);
          const parts = [
            ['text', '.error-state span', 4.5],
            ['icon', '.error-state mat-icon', 3],
          ] as const;
          for (const [label, selector, floor] of parts) {
            const part = find(selector);
            expectOnItsBackground(part, floor, `${theme} error ${label} on its tint`);
            expect(getComputedStyle(part).color)
              .withContext(`${theme} error ${label}`)
              .toBe(tokenValue('--color-error-text'));
          }
        });
      }
    });

    it('paints the title in the primary text and the AI icon in the brand text over every stop of the gradient, in both themes', () => {
      showContent();
      for (const theme of THEMES) {
        withTheme(theme, () => {
          const title = find('.title');
          const icon = find('.ai-icon');
          overEveryStop(theme, stop => {
            expectOnItsBackground(title, 4.5, `${theme} title on ${stop}`);
            expectOnItsBackground(icon, 3, `${theme} AI icon on ${stop}`);
          });
          expect(getComputedStyle(title).color).withContext(`${theme} title`).toBe(tokenValue('--text-primary'));
          expect(getComputedStyle(icon).color).withContext(`${theme} AI icon`).toBe(tokenValue('--color-primary-text'));
        });
      }
    });

    it('paints the summary at AA or better over every stop of the gradient, in both themes', () => {
      showContent();
      for (const theme of THEMES) {
        withTheme(theme, () => {
          const paragraph = find('.structured-content p');
          const emphasis = find('.structured-content strong');
          overEveryStop(theme, stop => {
            expectOnItsBackground(paragraph, 4.5, `${theme} summary on ${stop}`);
            expectOnItsBackground(emphasis, 4.5, `${theme} summary emphasis on ${stop}`);
          });
        });
      }
    });

    it('paints the note of what the summary leaves out in the secondary text, at AA or better over every stop of the gradient, in both themes', () => {
      showContent();
      fixture.componentRef.setInput('goalsNotRead', true);
      fixture.componentRef.setInput('canRetryLeftOut', true);
      fixture.detectChanges();
      for (const theme of THEMES) {
        withTheme(theme, () => {
          const sentence = find('.left-out-note .load-failed-message');
          expectToken(sentence, '--text-secondary', `${theme} note`);
          overEveryStop(theme, stop => {
            expectOnItsBackground(sentence, 4.5, `${theme} note on ${stop}`);
          });
        });
      }
    });

    it('styles the summary\'s headings, lists and emphasis in the text tokens, at AA or better over every stop, in both themes', () => {
      render();
      component.isLoading.set(false);
      component.hasError.set(false);
      component.summary.set([
        '## Spending Pattern',
        'Groceries are **up** 18%.',
        '## Actionable Insights',
        '- Cap dining out',
        '- Batch the weekly shop',
        '- Review subscriptions',
      ].join('\n'));
      component.advice.set('');
      fixture.detectChanges();

      const box = find('.structured-content');
      const headings = Array.from(box.querySelectorAll<HTMLElement>('h3'));
      const paragraph = find('.structured-content p');
      const emphasis = find('.structured-content strong');
      const list = find('.structured-content ul');
      const items = Array.from(list.querySelectorAll<HTMLElement>('li'));
      expect(headings.length).withContext('headings').toBe(2);
      expect(items.length).withContext('list items').toBe(3);
      expect(box.querySelectorAll('p').length).withContext('paragraphs').toBe(1);

      for (const theme of THEMES) {
        withTheme(theme, () => {
          const primary = tokenValue('--text-primary');
          const secondary = tokenValue('--text-secondary');
          const bodySize = parseFloat(getComputedStyle(paragraph).fontSize);

          for (const heading of headings) {
            const style = getComputedStyle(heading);
            expect(style.color)
              .withContext(`${theme} heading colour, on markup bound through [innerHTML], which carries no encapsulation attribute for a plain component rule to match`)
              .toBe(primary);
            expect(parseFloat(style.fontSize)).withContext(`${theme} heading size over body ${bodySize}px`)
              .toBeGreaterThan(bodySize);
            expect(Number(style.fontWeight)).withContext(`${theme} heading weight`).toBeGreaterThanOrEqual(600);
          }
          expect(getComputedStyle(headings[0]).marginBlockStart).withContext(`${theme} first heading`).toBe('0px');
          const content = find('mat-card-content');
          const contentStyle = getComputedStyle(content);
          const contentTop = content.getBoundingClientRect().top
            + parseFloat(contentStyle.borderBlockStartWidth) + parseFloat(contentStyle.paddingBlockStart);
          expect(headings[0].getBoundingClientRect().top)
            .withContext(`${theme} first heading against the card content's top`).toBeCloseTo(contentTop, 1);
          expect(parseFloat(getComputedStyle(headings[1]).marginBlockStart))
            .withContext(`${theme} later heading`).toBeGreaterThan(0);

          expect(getComputedStyle(paragraph).color).withContext(`${theme} body colour`).toBe(secondary);
          expect(getComputedStyle(emphasis).color).withContext(`${theme} emphasis colour`).toBe(primary);
          expect(Number(getComputedStyle(emphasis).fontWeight)).withContext(`${theme} emphasis weight`)
            .toBeGreaterThanOrEqual(600);

          const listStyle = getComputedStyle(list);
          expect(listStyle.listStyleType).withContext(`${theme} list marker`).toBe('disc');
          expect(parseFloat(listStyle.paddingInlineStart)).withContext(`${theme} list indent`).toBeGreaterThan(0);
          for (const item of items) {
            expect(getComputedStyle(item).color).withContext(`${theme} list item colour`).toBe(secondary);
          }
          for (let i = 1; i < items.length; i++) {
            const gap = items[i].getBoundingClientRect().top - items[i - 1].getBoundingClientRect().bottom;
            expect(gap).withContext(`${theme} gap above list item ${i + 1}`).toBeGreaterThan(0);
          }

          overEveryStop(theme, stop => {
            headings.forEach((heading, i) =>
              expectOnItsBackground(heading, 4.5, `${theme} heading ${i + 1} on ${stop}`));
            expectOnItsBackground(paragraph, 4.5, `${theme} body on ${stop}`);
            expectOnItsBackground(emphasis, 4.5, `${theme} emphasis on ${stop}`);
            items.forEach((item, i) =>
              expectOnItsBackground(item, 4.5, `${theme} list item ${i + 1} on ${stop}`));
          });
        });
      }
    });

    it('sets each held heading in the look of the level it was written at, in both themes', () => {
      render();
      component.isLoading.set(false);
      component.hasError.set(false);
      component.summary.set(['Overview first.', '# Report', '## Spending', '### Dining out', 'Closing line.'].join('\n'));
      component.advice.set('');
      fixture.detectChanges();

      const box = find('.structured-content');
      const held = Array.from(box.querySelectorAll<HTMLElement>('h1, h2, h3, h4, h5, h6'));
      expect(held.map(heading => `${heading.tagName.toLowerCase()}.${heading.className}`))
        .toEqual(['h3.markdown-h1', 'h4.markdown-h2', 'h5.markdown-h3']);
      const twins = held.map((heading, i) => {
        const twin = document.createElement(`h${i + 1}`);
        twin.className = heading.className;
        twin.textContent = heading.textContent;
        box.append(twin);
        return twin;
      });
      const look = [
        'font-size', 'font-weight', 'line-height', 'margin-block-start', 'margin-block-end',
        'padding-block-end', 'border-block-end-width', 'border-block-end-style', 'border-block-end-color',
        'color', 'letter-spacing', 'text-transform',
      ];

      for (const theme of THEMES) {
        withTheme(theme, () => {
          held.forEach((heading, i) => {
            const mine = getComputedStyle(heading);
            const written = getComputedStyle(twins[i]);
            for (const property of look) {
              expect(mine.getPropertyValue(property))
                .withContext(`${theme} ${heading.className} held as ${heading.tagName.toLowerCase()}, against`
                  + ` an unheld ${twins[i].tagName.toLowerCase()} of the same class past the box's first child:`
                  + ` ${property}`)
                .toBe(written.getPropertyValue(property));
            }
          });
        });
      }
    });

    it('paints the refresh icon in the muted text at rest and the primary text hovered, over every stop, in both themes', () => {
      showContent();
      const button = find('.refresh-btn');
      const icon = find('.refresh-btn mat-icon');
      for (const theme of THEMES) {
        withTheme(theme, () => {
          try {
            expectToken(icon, '--text-muted', `${theme} refresh at rest`);
            const rest = getComputedStyle(icon).color;
            overEveryStop(theme, stop => expectOnItsBackground(icon, 3, `${theme} refresh at rest on ${stop}`));

            button.style.color = hoverValue(button, '.refresh-btn', 'color');
            expectToken(icon, '--text-primary', `${theme} refresh hovered`);
            expect(getComputedStyle(icon).color).withContext(`${theme} refresh hover differs from rest`).not.toBe(rest);
            overEveryStop(theme, stop => expectOnItsBackground(icon, 3, `${theme} refresh hovered on ${stop}`));
          } finally {
            button.style.removeProperty('color');
          }
        });
      }
    });

    it("draws the card's one edge, its own border, at 3:1 over every stop and the page under high contrast, and as it was in light and dark", () => {
      showContent();
      const card = find('.ai-summary-card');
      const was = 'color-mix(in srgb, var(--color-primary) 30%, transparent)';
      withAppCascade(() => {
        for (const { name, classes } of PALETTES) {
          inPalette(classes, () => {
            expect(getComputedStyle(card, '::after').borderTopColor)
              .withContext(`${name}: Material's edge stays off, so the card shows one`)
              .toBe('rgba(0, 0, 0, 0)');
            const border = getComputedStyle(card).borderTopColor;
            if (!classes.includes('high-contrast')) {
              expect(border).withContext(`${name}: the border as it was`).toBe(computedAs(was, 'border-top-color'));
              return;
            }
            expect(border).withContext(`${name}: the border`).toBe(tokenValue('--border-primary', 'border-top-color'));
            const edge = channels(border);
            expect(edge.alpha).withContext(`${name}: the border is opaque`).toBe(1);
            expect(ratio(edge.rgb, paintedBackground(el())))
              .withContext(`${name}: the border against the page`)
              .toBeGreaterThanOrEqual(3);
            overEveryStop(name, stop => {
              expect(ratio(edge.rgb, paintedBackground(card)))
                .withContext(`${name}: the border against ${stop}`)
                .toBeGreaterThanOrEqual(3);
            });
          });
        }
      });
    });
  });
});
