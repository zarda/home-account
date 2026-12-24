import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NO_ERRORS_SCHEMA, signal } from '@angular/core';
import { Router } from '@angular/router';
import { InsightCardComponent } from './insight-card.component';
import { CategoryService } from '../../../../core/services/category.service';
import { CurrencyService } from '../../../../core/services/currency.service';
import { PendingFiltersService } from '../../../../core/services/pending-filters.service';
import { SupportedLocale, TranslationService } from '../../../../core/services/translation.service';
import { FitTextRegistry } from '../../../../shared/directives/fit-text.registry';
import { InsightCard, Transaction } from '../../../../models';
import { createCategory, createTransaction } from '../../../../core/services/testing/test-data';
import {
  TranslationStub,
  accessibleName,
  catalogTranslationStub,
  catalogTranslator,
  createTranslationStub,
  headingOutline,
  holdsShownWords,
  PALETTES,
  inPalette,
  withAppCascade,
  channels,
  ratio,
  paintedBackground,
  provideNoMotion,
  settleAnimations,
  tokenValue,
  withTheme,
} from '../../../../core/services/testing';

describe('InsightCardComponent', () => {
  let component: InsightCardComponent;
  let fixture: ComponentFixture<InsightCardComponent>;
  let pendingFilters: jasmine.SpyObj<PendingFiltersService>;
  let router: jasmine.SpyObj<Router>;

  function card(overrides: Partial<InsightCard> = {}): InsightCard {
    return {
      id: 'categoryTrend:food_groceries',
      kind: 'categoryTrend',
      titleKey: 'insights.trendRisingTitle',
      bodyKey: 'insights.trendRisingBody',
      params: { months: 6, percent: 18, share: 40 },
      metrics: { secondHalfMean: 118, firstHalfMean: 100 },
      categoryIds: ['food_groceries'],
      transactionCount: 24,
      drillDown: {
        mode: 'filters',
        filters: {
          type: 'expense',
          categoryId: 'food_groceries',
          startDate: '2026-01-01',
          endDate: '2026-06-30',
        },
      },
      weight: 70,
      ...overrides,
    };
  }

  function build(input: InsightCard, lookup = new Map<string, Transaction>()): void {
    fixture = TestBed.createComponent(InsightCardComponent);
    fixture.componentRef.setInput('card', input);
    fixture.componentRef.setInput('currency', 'USD');
    fixture.componentRef.setInput('lookup', lookup);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  beforeEach(async () => {
    pendingFilters = jasmine.createSpyObj<PendingFiltersService>(
      'PendingFiltersService', ['apply']);
    router = jasmine.createSpyObj<Router>('Router', ['navigate']);

    await TestBed.configureTestingModule({
      imports: [InsightCardComponent],
      providers: [
        { provide: PendingFiltersService, useValue: pendingFilters },
        { provide: Router, useValue: router },
        {
          provide: CategoryService,
          useValue: {
            categories: signal([
              createCategory({ id: 'food_groceries', name: 'categoryNames.groceries' }),
            ]),
          },
        },
        {
          provide: CurrencyService,
          useValue: {
            formatCurrency: (a: number, c: string) => `${c} ${a.toFixed(2)}`,
            showsCodeBesideFigure: () => true,
          },
        },
        {
          provide: TranslationService,
          useValue: {
            t: (key: string, params?: Record<string, unknown>) =>
              params ? `${key}|${JSON.stringify(params)}` : key,
          },
        },
        provideNoMotion(),
      ],
      schemas: [NO_ERRORS_SCHEMA],
    })
      .overrideComponent(InsightCardComponent, { set: { template: '<div></div>' } })
      .compileComponents();
  });

  describe('rendering', () => {
    it('resolves the category name into the body params', () => {
      build(card());
      expect(component.body()).toContain('categoryNames.groceries');
    });

    it('names a category the catalog lacks in the reader\'s language, not by its id', () => {
      build(card({ categoryIds: ['gone'] }));
      expect(component.body()).toContain('"category":"common.unknownCategory"');
      expect(component.body()).not.toContain('"category":"gone"');
    });

    it('resolves a cadence into a localised word', () => {
      build(card({
        kind: 'recurringItem',
        titleKey: 'insights.recurringIncreasedTitle',
        bodyKey: 'insights.recurringIncreasedBody',
        params: { cadence: 'monthly', occurrences: 6 },
        metrics: { monthlyEquivalent: 15.99 },
        drillDown: { mode: 'inline', transactionIds: ['t1'], truncated: false },
      }));
      expect(component.body()).toContain('insights.cadenceMonthly');
      expect(component.body()).not.toContain('"cadence":"monthly"');
    });

    it('features the metric the kind calls for', () => {
      build(card());
      expect(component.headline()).toEqual({
        label: 'insights.recentMonthlyAverage',
        value: 118,
      });
    });

    it('picks an icon per kind', () => {
      build(card());
      expect(component.icon()).toBe('show_chart');
    });
  });

  describe('unknown kinds', () => {
    it('falls back to a generic rendering rather than a blank card', () => {
      build(card({
        kind: 'somethingNew' as InsightCard['kind'],
        titleKey: 'insights.futureTitle',
        bodyKey: 'insights.futureBody',
        metrics: { total: 42, ignored: null },
      }));
      expect(component.isUnknownKind()).toBeTrue();
      expect(component.icon()).toBe('lightbulb');
      expect(component.metricEntries()).toEqual([['total', 42]]);
    });

    it('treats a known kind as known', () => {
      build(card());
      expect(component.isUnknownKind()).toBeFalse();
    });
  });

  describe('filters drill-down', () => {
    it('hands the filters over and navigates', () => {
      build(card());
      component.openFilters();

      expect(pendingFilters.apply).toHaveBeenCalled();
      expect(router.navigate).toHaveBeenCalledWith(['/transactions']);
    });

    it('converts the stored ISO dates back into Dates', () => {
      build(card());
      component.openFilters();

      const filters = pendingFilters.apply.calls.mostRecent().args[0];
      expect(filters.startDate instanceof Date).toBeTrue();
      expect(filters.startDate?.getFullYear()).toBe(2026);
      expect(filters.categoryId).toBe('food_groceries');
    });

    it('revives day-key bounds as local dates covering the whole window', () => {
      build(card());
      component.openFilters();

      const filters = pendingFilters.apply.calls.mostRecent().args[0];
      expect(filters.startDate).toEqual(new Date(2026, 0, 1));
      expect(filters.endDate).toEqual(new Date(2026, 5, 30));
    });

    it('omits filter keys the card did not carry', () => {
      build(card());
      component.openFilters();

      const filters = pendingFilters.apply.calls.mostRecent().args[0];
      expect('minAmount' in filters).toBeFalse();
      expect('currency' in filters).toBeFalse();
    });

    it('does nothing for a card with no filters', () => {
      build(card({ drillDown: { mode: 'none' } }));
      component.openFilters();
      expect(pendingFilters.apply).not.toHaveBeenCalled();
      expect(component.canOpenFilters()).toBeFalse();
    });
  });

  describe('inline drill-down', () => {
    const rows = new Map<string, Transaction>([
      ['t1', createTransaction({ id: 't1' })],
    ]);

    it('toggles the row list', () => {
      build(card({
        drillDown: { mode: 'inline', transactionIds: ['t1'], truncated: false },
      }), rows);

      expect(component.canShowRows()).toBeTrue();
      expect(component.showRows()).toBeFalse();
      component.toggleRows();
      expect(component.showRows()).toBeTrue();
    });

    it('exposes the truncation flag', () => {
      build(card({
        drillDown: { mode: 'inline', transactionIds: ['t1'], truncated: true },
      }), rows);
      expect(component.inlineTruncated()).toBeTrue();
    });

    it('cannot expand an archived card, whose ids were never stored', () => {
      fixture = TestBed.createComponent(InsightCardComponent);
      fixture.componentRef.setInput('card', card({ drillDown: { mode: 'none' } }));
      fixture.componentRef.setInput('currency', 'USD');
      fixture.componentRef.setInput('archived', true);
      component = fixture.componentInstance;
      fixture.detectChanges();

      expect(component.canShowRows()).toBeFalse();
    });
  });
});

describe('InsightCardComponent, through its own template', () => {
  let fixture: ComponentFixture<InsightCardComponent>;
  let pendingFilters: jasmine.SpyObj<PendingFiltersService>;
  let router: jasmine.SpyObj<Router>;
  let translation: TranslationStub;

  function render(
    input: InsightCard,
    lookup = new Map<string, Transaction>(),
    archived = false,
  ): void {
    fixture.componentRef.setInput('card', input);
    fixture.componentRef.setInput('currency', 'USD');
    fixture.componentRef.setInput('lookup', lookup);
    fixture.componentRef.setInput('archived', archived);
    fixture.detectChanges();
  }

  function insight(overrides: Partial<InsightCard> = {}): InsightCard {
    return {
      id: 'categoryTrend:food_groceries',
      kind: 'categoryTrend',
      titleKey: 'insights.trendRisingTitle',
      bodyKey: 'insights.trendRisingBody',
      params: { months: 6, percent: 18, share: 40 },
      metrics: { secondHalfMean: 118, firstHalfMean: 100 },
      categoryIds: ['food_groceries'],
      transactionCount: 24,
      drillDown: {
        mode: 'filters',
        filters: { type: 'expense', categoryId: 'food_groceries', startDate: '2026-01-01', endDate: '2026-06-30' },
      },
      weight: 70,
      ...overrides,
    };
  }

  const el = () => fixture.nativeElement as HTMLElement;
  const text = (selector: string) => el().querySelector(selector)?.textContent?.trim() ?? null;
  const action = (label: string): HTMLButtonElement | undefined =>
    (Array.from(el().querySelectorAll('.card-actions button')) as HTMLButtonElement[]).find(b =>
      (b.textContent ?? '').includes(label)
    );

  beforeEach(async () => {
    pendingFilters = jasmine.createSpyObj<PendingFiltersService>('PendingFiltersService', ['apply']);
    router = jasmine.createSpyObj<Router>('Router', ['navigate']);
    translation = createTranslationStub();

    await TestBed.configureTestingModule({
      imports: [InsightCardComponent],
      providers: [
        { provide: PendingFiltersService, useValue: pendingFilters },
        { provide: Router, useValue: router },
        {
          provide: CategoryService,
          useValue: {
            categories: signal([
              createCategory({ id: 'food_groceries', name: 'categoryNames.groceries' }),
              createCategory({ id: 'restaurants', name: 'categoryNames.restaurants' }),
              createCategory({ id: 'subscriptions', name: 'categoryNames.subscriptions' }),
            ]),
          },
        },
        {
          provide: CurrencyService,
          useValue: {
            formatCurrency: (a: number, c: string) => `${c} ${a.toFixed(2)}`,
            showsCodeBesideFigure: () => true,
          },
        },
        { provide: TranslationService, useValue: translation },
        provideNoMotion(),
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(InsightCardComponent);
  });

  it('heads the card with the kind\'s icon and its translated title', () => {
    render(insight());

    expect(text('.card-icon')).toBe('show_chart');
    expect(text('.mat-mdc-card-title')).toBe(
      'insights.titleWithDetail:{"title":"insights.trendRisingTitle","detail":"categoryNames.groceries"}');
    expect(text('.card-body')).toContain('insights.trendRisingBody');
  });

  it("titles the card as an h2, one level under the Reports page's own heading", () => {
    render(insight());

    expect(headingOutline(el())).toEqual([
      'h2 insights.titleWithDetail:{"title":"insights.trendRisingTitle","detail":"categoryNames.groceries"}',
    ]);
  });

  it("keeps its title's own size, weight and line height on the h2 that carries it, in both themes", () => {
    render(insight());
    const title = el().querySelector('.mat-mdc-card-title') as HTMLElement;
    const size = tokenValue('--text-base', 'font-size');
    for (const theme of ['light', 'dark'] as const) {
      withTheme(theme, () => {
        settleAnimations(document);
        const style = getComputedStyle(title);
        expect(style.fontSize).withContext(`${theme}: size`).toBe(size);
        expect(style.fontWeight).withContext(`${theme}: weight`).toBe('600');
        expect(parseFloat(style.lineHeight)).withContext(`${theme}: line height, 1.3 of its size`).toBeCloseTo(parseFloat(size) * 1.3, 2);
        expect(style.margin).withContext(`${theme}: margin`).toBe('0px');
        expect(style.color).withContext(`${theme}: colour`).toBe(tokenValue('--text-primary'));
      });
    }
  });

  it('always says how many transactions the card stands on', () => {
    render(insight({ transactionCount: 24 }));

    expect(text('.card-basis')).toBe('insights.basedOnCount:{"count":24}');
  });

  it('renders the headline figure as a stat card in the card\'s currency', () => {
    render(insight());

    const headline = el().querySelector('app-stat-card.card-headline') as HTMLElement;
    expect(headline).not.toBeNull();
    expect(headline.textContent).toContain('USD 118.00');
  });

  it("outlines the headline stat card, its border painted apart from the insight card's fill in each palette, at 3:1 under high contrast, with no edge of Material's beside it", () => {
    render(insight());
    const parent = el().querySelector('mat-card.insight-card') as HTMLElement;
    const stat = el().querySelector('app-stat-card.card-headline mat-card.stat-card') as HTMLElement;
    expect(stat.classList).toContain('mat-mdc-card-outlined');
    withAppCascade(() => {
      for (const { name, classes } of PALETTES) {
        inPalette(classes, () => {
          const border = getComputedStyle(stat).borderTopColor;
          const edge = channels(border);
          const fill = paintedBackground(parent);
          expect(getComputedStyle(stat).borderTopWidth).withContext(`${name}: border width`).toBe('1px');
          expect(edge.alpha).withContext(`${name}: border is opaque`).toBe(1);
          expect(edge.rgb).withContext(`${name}: border differs from the insight card's fill`).not.toEqual(fill);
          const shadow = getComputedStyle(stat).boxShadow.replace(/rgba?\([^)]*\)/g, '');
          expect((shadow.match(/[\d.]+px/g) ?? []).every(length => parseFloat(length) === 0))
            .withContext(`${name}: no shadow, ${shadow}`)
            .toBeTrue();
          expect(getComputedStyle(stat, '::after').borderTopWidth)
            .withContext(`${name}: no edge of its own beside the border`)
            .toBe('0px');
          if (classes.includes('high-contrast')) {
            expect(ratio(edge.rgb, fill)).withContext(`${name}: border against the insight card`).toBeGreaterThanOrEqual(3);
          }
        });
      }
    });
  });

  it('falls back to the raw metrics rather than blank for a kind it does not know', () => {
    render(insight({ kind: 'somethingNewer' as InsightCard['kind'] }));

    expect(text('.card-body')).toBe('insights.unknownKind');
    expect(text('.card-icon')).toBe('lightbulb');
    const rows = Array.from(el().querySelectorAll('.metric-row')).map(r => r.textContent?.trim());
    expect(rows.length).toBe(2);
    expect(rows[0]).toContain('secondHalfMean');
    expect(rows[0]).toContain('USD 118.00');
    expect(el().querySelector('app-stat-card')).toBeNull();
  });

  const categoryLine = {
    en: 'Groceries, Restaurants',
    ja: '食料品、レストラン',
    tc: '雜貨、餐廳',
  } as const;
  for (const locale of ['en', 'ja', 'tc'] as const) {
    it(`separates several categories as ${locale} writes a list, with no ASCII comma in ja or tc`, () => {
      Object.assign(translation, catalogTranslationStub(locale));
      render(insight({
        id: 'recurringPortfolio',
        kind: 'recurringPortfolio',
        titleKey: 'insights.recurringPortfolioTitle',
        bodyKey: 'insights.recurringPortfolioBody',
        categoryIds: ['food_groceries', 'restaurants'],
      }));

      expect(text('.card-categories')).toBe(categoryLine[locale]);
      if (locale !== 'en') expect(text('.card-categories')).not.toContain(',');
    });
  }

  it('names the category the card is about, and each of several', () => {
    render(insight());
    expect(text('.card-categories')).toBe('categoryNames.groceries');

    render(insight({ categoryIds: ['food_groceries', 'transport'] }));
    expect(text('.card-categories')).toBe('categoryNames.groceries, common.unknownCategory');

    render(insight({ categoryIds: [] }));
    expect(el().querySelector('.card-categories')).toBeNull();
  });

  it('offers the filters button for a filters card and hands them over on click', () => {
    render(insight());

    expect(action('insights.viewTransactions')).toBeDefined();
    expect(action('insights.showTransactions')).toBeUndefined();

    action('insights.viewTransactions')?.click();

    expect(pendingFilters.apply).toHaveBeenCalled();
    expect(router.navigate).toHaveBeenCalledWith(['/transactions']);
  });

  it('expands and collapses the inline rows from its own toggle', () => {
    render(insight({ drillDown: { mode: 'inline', transactionIds: ['t1'], truncated: false } }));

    expect(action('insights.viewTransactions')).toBeUndefined();
    expect(el().querySelector('app-insight-transaction-list')).toBeNull();

    const toggle = action('insights.showTransactions') as HTMLButtonElement;
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    toggle.click();
    fixture.detectChanges();

    expect(el().querySelector('app-insight-transaction-list')).not.toBeNull();
    const collapse = action('insights.hideTransactions') as HTMLButtonElement;
    expect(collapse.getAttribute('aria-expanded')).toBe('true');
    collapse.click();
    fixture.detectChanges();

    expect(el().querySelector('app-insight-transaction-list')).toBeNull();
  });

  it('drops the actions bar entirely when an archived card can offer neither', () => {
    render(insight({ drillDown: { mode: 'inline', transactionIds: ['t1'], truncated: false } }), new Map(), true);

    expect(el().querySelector('.card-actions')).toBeNull();
  });

  /**
   * The insights tab stamps one card per insight, and the cards of one kind
   * share a few titles: up to three category trends read Rising, Falling or
   * Newly active, and up to three recurring payments read A new recurring
   * payment or A recurring payment went up. So a card's View transactions and
   * its show and hide toggle name the insight by its title and by what tells
   * it from the others of its kind: the category it is about, and for a
   * recurring payment its merchant before it and its figure per month after,
   * since two can share a category and an amount. A card the tab shows once, a habit's, is named by its title.
   * Each name holds the words its button shows at that moment (WCAG 2.5.3),
   * read without regard to case in the reader's own locale: the toggle's name
   * follows its words from Show to Hide, and aria-expanded says which. The
   * catalog stub goes in before the first render, so the pipe never caches an
   * echoed key.
   */
  const actionNames = {
    en: ['View transactions: Rising (Groceries)', 'Show transactions: Month-end spike', 'Hide transactions: Month-end spike'],
    ja: ['「増加傾向」（食料品）の取引を表示', '「月末に増える傾向」の取引を表示', '「月末に増える傾向」の取引を隠す'],
    tc: ['查看交易：「上升中」（雜貨）', '顯示交易：「月底出現高峰」', '隱藏交易：「月底出現高峰」'],
  } as const;
  for (const locale of ['en', 'ja', 'tc'] as const) {
    it(`names its View transactions and its toggle by the insight's title and category in ${locale}`, () => {
      const t = catalogTranslator(locale, { strict: true });
      Object.assign(translation, catalogTranslationStub(locale));
      const actions = () => Array.from(el().querySelectorAll<HTMLButtonElement>('.card-actions button'));
      const read: string[] = [];
      const expectNamed = (shownKey: string, titleKey: string) => {
        const buttons = actions();
        expect(buttons.length).withContext(`one action for ${shownKey}`).toBe(1);
        const shown = t(shownKey);
        const name = accessibleName(buttons[0]);
        expect(buttons[0].textContent).withContext(`${shownKey} shows its words`).toContain(shown);
        expect(name).withContext(`"${name}" names the insight`).toContain(t(titleKey));
        expect(holdsShownWords(name, shown, locale)).withContext(`"${name}" holds "${shown}" whole`).toBeTrue();
        read.push(name);
      };

      render(insight());
      expectNamed('insights.viewTransactions', 'insights.trendRisingTitle');

      render(insight({
        id: 'habitMonthEnd',
        kind: 'habitMonthEnd',
        titleKey: 'insights.monthEndTitle',
        bodyKey: 'insights.monthEndBody',
        categoryIds: [],
        drillDown: { mode: 'inline', transactionIds: ['t1'], truncated: false },
      }));
      expectNamed('insights.showTransactions', 'insights.monthEndTitle');
      actions()[0].click();
      fixture.detectChanges();
      expect(actions()[0].getAttribute('aria-expanded')).toBe('true');
      expectNamed('insights.hideTransactions', 'insights.monthEndTitle');

      expect(read).withContext('pinned').toEqual([...actionNames[locale]]);
      expect(read).toEqual([
        t('insights.viewTransactionsNamedWith', {
          name: t('insights.trendRisingTitle'),
          detail: t('categoryNames.groceries'),
        }),
        t('insights.showTransactionsNamed', { name: t('insights.monthEndTitle') }),
        t('insights.hideTransactionsNamed', { name: t('insights.monthEndTitle') }),
      ]);
    });
  }

  /**
   * The tab's own repeats, one card after another: two Rising trends, one per
   * category, and two new recurring payments in one category at different
   * figures, each led by its merchant. No two of them may share a name.
   */
  const twinNames = {
    en: [
      'View transactions: Rising (Groceries)',
      'View transactions: Rising (Restaurants)',
      'Show transactions: A new recurring payment (Tunebox, Subscriptions, USD 15.99 per month)',
      'Show transactions: A new recurring payment (Reelhouse, Subscriptions, USD 9.99 per month)',
      'Hide transactions: A new recurring payment (Reelhouse, Subscriptions, USD 9.99 per month)',
    ],
    ja: [
      '「増加傾向」（食料品）の取引を表示',
      '「増加傾向」（レストラン）の取引を表示',
      '「新しい定期的な支払い」（Tunebox、サブスクリプション、1か月あたりUSD 15.99）の取引を表示',
      '「新しい定期的な支払い」（Reelhouse、サブスクリプション、1か月あたりUSD 9.99）の取引を表示',
      '「新しい定期的な支払い」（Reelhouse、サブスクリプション、1か月あたりUSD 9.99）の取引を隠す',
    ],
    tc: [
      '查看交易：「上升中」（雜貨）',
      '查看交易：「上升中」（餐廳）',
      '顯示交易：「新的定期支出」（Tunebox，訂閱服務，每月 USD 15.99）',
      '顯示交易：「新的定期支出」（Reelhouse，訂閱服務，每月 USD 9.99）',
      '隱藏交易：「新的定期支出」（Reelhouse，訂閱服務，每月 USD 9.99）',
    ],
  } as const;
  for (const locale of ['en', 'ja', 'tc'] as const) {
    it(`tells two cards of one kind and title apart in ${locale}`, () => {
      const t = catalogTranslator(locale, { strict: true });
      Object.assign(translation, catalogTranslationStub(locale));
      const stamp = (input: InsightCard): ComponentFixture<InsightCardComponent> => {
        const copy = TestBed.createComponent(InsightCardComponent);
        copy.componentRef.setInput('card', input);
        copy.componentRef.setInput('currency', 'USD');
        copy.detectChanges();
        return copy;
      };
      const trend = (categoryId: string) =>
        insight({
          id: `categoryTrend:${categoryId}`,
          categoryIds: [categoryId],
          drillDown: {
            mode: 'filters',
            filters: { type: 'expense', categoryId, startDate: '2026-01-01', endDate: '2026-06-30' },
          },
        });
      const recurring = (key: string, merchant: string, monthlyEquivalent: number) =>
        insight({
          id: `recurringItem:${key}`,
          kind: 'recurringItem',
          titleKey: 'insights.recurringNewTitle',
          bodyKey: 'insights.recurringNewBody',
          params: { cadence: 'monthly', occurrences: 3 },
          metrics: { medianAmount: monthlyEquivalent, monthlyEquivalent },
          categoryIds: ['subscriptions'],
          transactionCount: 3,
          drillDown: { mode: 'inline', transactionIds: [`${key}-1`], truncated: false },
          merchant,
        });
      const actionOf = (card: ComponentFixture<InsightCardComponent>) => {
        const buttons = (card.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>('.card-actions button');
        expect(buttons.length).withContext('one action per card').toBe(1);
        return buttons[0];
      };
      const expectHolds = (button: HTMLButtonElement, shownKey: string): string => {
        const shown = t(shownKey);
        const name = accessibleName(button);
        expect(button.textContent).withContext(`${shownKey} shows its words`).toContain(shown);
        expect(holdsShownWords(name, shown, locale)).withContext(`"${name}" holds "${shown}" whole`).toBeTrue();
        return name;
      };
      const read: string[] = [];
      const readCard = (input: InsightCard, shownKey: string) => {
        const card = stamp(input);
        read.push(expectHolds(actionOf(card), shownKey));
        return card;
      };
      readCard(trend('food_groceries'), 'insights.viewTransactions');
      readCard(trend('restaurants'), 'insights.viewTransactions');
      readCard(recurring('music', 'Tunebox', 15.99), 'insights.showTransactions');
      const video = readCard(recurring('video', 'Reelhouse', 9.99), 'insights.showTransactions');

      expect(new Set(read).size).withContext(`no two of ${JSON.stringify(read)} alike`).toBe(4);
      expect(read[0]).withContext('the first trend names its category').toContain(t('categoryNames.groceries'));
      expect(read[1]).withContext('the second trend names its category').toContain(t('categoryNames.restaurants'));
      expect(read[2]).withContext('the first payment names its figure').toContain('USD 15.99');
      expect(read[3]).withContext('the second payment names its figure').toContain('USD 9.99');

      actionOf(video).click();
      video.detectChanges();
      read.push(expectHolds(actionOf(video), 'insights.hideTransactions'));

      expect(read).withContext('pinned').toEqual([...twinNames[locale]]);
      const payment = (merchant: string, amount: string) =>
        t('insights.recurringItemDetailWithMerchant', { merchant, category: t('categoryNames.subscriptions'), amount });
      expect(read).toEqual([
        t('insights.viewTransactionsNamedWith', { name: t('insights.trendRisingTitle'), detail: t('categoryNames.groceries') }),
        t('insights.viewTransactionsNamedWith', { name: t('insights.trendRisingTitle'), detail: t('categoryNames.restaurants') }),
        t('insights.showTransactionsNamedWith', { name: t('insights.recurringNewTitle'), detail: payment('Tunebox', 'USD 15.99') }),
        t('insights.showTransactionsNamedWith', { name: t('insights.recurringNewTitle'), detail: payment('Reelhouse', 'USD 9.99') }),
        t('insights.hideTransactionsNamedWith', { name: t('insights.recurringNewTitle'), detail: payment('Reelhouse', 'USD 9.99') }),
      ]);
    });
  }

  /**
   * The tab's headings, one card after another. A card's h2 joins its title
   * to what tells it from the others of its kind, in each language's own
   * join, so a reader moving by heading meets no two alike: a trend names
   * its category, a recurring payment its merchant, its category and its
   * figure per month. A card the tab shows once keeps its bare title, the
   * portfolio too when every payment it counts is of one category, and a
   * recurring card that carries no merchant keeps the category and figure
   * it read before.
   */
  const headings = {
    en: [
      'Falling: Groceries',
      'Falling: Restaurants',
      'Month-end spike',
      'A new recurring payment: Tunebox, Subscriptions, USD 9.99 per month',
      'A new recurring payment: Reelhouse, Subscriptions, USD 9.99 per month',
      'A new recurring payment: Subscriptions, USD 9.99 per month',
      'Recurring payments',
    ],
    ja: [
      '減少傾向：食料品',
      '減少傾向：レストラン',
      '月末に増える傾向',
      '新しい定期的な支払い：Tunebox、サブスクリプション、1か月あたりUSD 9.99',
      '新しい定期的な支払い：Reelhouse、サブスクリプション、1か月あたりUSD 9.99',
      '新しい定期的な支払い：サブスクリプション、1か月あたりUSD 9.99',
      '定期的な支払い',
    ],
    tc: [
      '下降中：雜貨',
      '下降中：餐廳',
      '月底出現高峰',
      '新的定期支出：Tunebox，訂閱服務，每月 USD 9.99',
      '新的定期支出：Reelhouse，訂閱服務，每月 USD 9.99',
      '新的定期支出：訂閱服務，每月 USD 9.99',
      '定期支出',
    ],
  } as const;
  for (const locale of ['en', 'ja', 'tc'] as const) {
    it(`heads each card with its title and what it is about, no two alike, in ${locale}`, () => {
      const t = catalogTranslator(locale, { strict: true });
      Object.assign(translation, catalogTranslationStub(locale));
      const stamp = (input: InsightCard): HTMLElement => {
        const copy = TestBed.createComponent(InsightCardComponent);
        copy.componentRef.setInput('card', input);
        copy.componentRef.setInput('currency', 'USD');
        copy.detectChanges();
        return copy.nativeElement as HTMLElement;
      };
      const falling = (categoryId: string) =>
        insight({
          id: `categoryTrend:${categoryId}`,
          titleKey: 'insights.trendFallingTitle',
          bodyKey: 'insights.trendFallingBody',
          categoryIds: [categoryId],
        });
      const recurring = (key: string, merchant?: string) =>
        insight({
          id: `recurringItem:${key}`,
          kind: 'recurringItem',
          titleKey: 'insights.recurringNewTitle',
          bodyKey: 'insights.recurringNewBody',
          params: { cadence: 'monthly', occurrences: 3 },
          metrics: { medianAmount: 9.99, monthlyEquivalent: 9.99 },
          categoryIds: ['subscriptions'],
          transactionCount: 3,
          drillDown: { mode: 'inline', transactionIds: [`${key}-1`], truncated: false },
          ...(merchant === undefined ? {} : { merchant }),
        });
      const cards = [
        stamp(falling('food_groceries')),
        stamp(falling('restaurants')),
        stamp(insight({
          id: 'habitMonthEnd',
          kind: 'habitMonthEnd',
          titleKey: 'insights.monthEndTitle',
          bodyKey: 'insights.monthEndBody',
          categoryIds: [],
          drillDown: { mode: 'inline', transactionIds: ['t1'], truncated: false },
        })),
        stamp(recurring('music', 'Tunebox')),
        stamp(recurring('video', ' Reelhouse ')),
        stamp(recurring('stored-before-merchants')),
        stamp(insight({
          id: 'recurringPortfolio',
          kind: 'recurringPortfolio',
          titleKey: 'insights.recurringPortfolioTitle',
          bodyKey: 'insights.recurringPortfolioBody',
          params: { count: 2, declared: 0, detected: 2 },
          metrics: { totalMonthlyEquivalent: 19.98 },
          categoryIds: ['subscriptions'],
          drillDown: { mode: 'none' },
        })),
      ];
      const read = cards.map(card => headingOutline(card));

      expect(read.map(outline => outline.length)).withContext('one heading a card').toEqual([1, 1, 1, 1, 1, 1, 1]);
      expect(read.flat()).withContext('pinned').toEqual(headings[locale].map(words => `h2 ${words}`));
      expect(new Set(read.flat()).size).withContext(`no two of ${JSON.stringify(read.flat())} alike`).toBe(7);
      const subscriptions = t('categoryNames.subscriptions');
      const joined = (titleKey: string, detail: string) =>
        `h2 ${t('insights.titleWithDetail', { title: t(titleKey), detail })}`;
      expect(read.flat()).toEqual([
        joined('insights.trendFallingTitle', t('categoryNames.groceries')),
        joined('insights.trendFallingTitle', t('categoryNames.restaurants')),
        `h2 ${t('insights.monthEndTitle')}`,
        joined('insights.recurringNewTitle', t('insights.recurringItemDetailWithMerchant', {
          merchant: 'Tunebox', category: subscriptions, amount: 'USD 9.99',
        })),
        joined('insights.recurringNewTitle', t('insights.recurringItemDetailWithMerchant', {
          merchant: 'Reelhouse', category: subscriptions, amount: 'USD 9.99',
        })),
        joined('insights.recurringNewTitle', t('insights.recurringItemDetail', {
          category: subscriptions, amount: 'USD 9.99',
        })),
        `h2 ${t('insights.recurringPortfolioTitle')}`,
      ]);

      const blank = stamp(recurring('blank', '   '));
      expect(headingOutline(blank)).withContext('a blank merchant reads as none').toEqual([read[5][0]]);

      const toggle = stamp(recurring('music', 'Tunebox')).querySelector<HTMLButtonElement>('.card-actions button')!;
      expect(accessibleName(toggle))
        .withContext("an action's name keeps the bare title, and adds the detail in its own sentence")
        .toBe(t('insights.showTransactionsNamedWith', {
          name: t('insights.recurringNewTitle'),
          detail: t('insights.recurringItemDetailWithMerchant', {
            merchant: 'Tunebox', category: subscriptions, amount: 'USD 9.99',
          }),
        }));
    });
  }
});

describe('InsightCardComponent, with the real currency service', () => {
  let fixture: ComponentFixture<InsightCardComponent>;
  let translation: TranslationService;

  const TREND: InsightCard = {
    id: 'categoryTrend:food_groceries',
    kind: 'categoryTrend',
    titleKey: 'insights.trendRisingTitle',
    bodyKey: 'insights.trendRisingBody',
    params: { months: 6, percent: 18, share: 40 },
    metrics: { secondHalfMean: 1234, firstHalfMean: 100 },
    categoryIds: ['food_groceries'],
    transactionCount: 24,
    drillDown: { mode: 'inline', transactionIds: [], truncated: false },
    weight: 70,
  };

  beforeEach(async () => {
    localStorage.removeItem('home-account.exchangeRates');
    spyOn(window, 'fetch').and.rejectWith(new Error('network disabled in specs'));

    await TestBed.configureTestingModule({
      imports: [InsightCardComponent],
      providers: [
        { provide: PendingFiltersService, useValue: jasmine.createSpyObj<PendingFiltersService>('PendingFiltersService', ['apply']) },
        { provide: Router, useValue: jasmine.createSpyObj<Router>('Router', ['navigate']) },
        {
          provide: CategoryService,
          useValue: {
            categories: signal([createCategory({ id: 'food_groceries', name: 'categoryNames.groceries' })]),
          },
        },
        provideNoMotion(),
      ],
    }).compileComponents();

    translation = TestBed.inject(TranslationService);
    fixture = TestBed.createComponent(InsightCardComponent);
    fixture.componentRef.setInput('card', TREND);
  });

  afterEach(() => document.documentElement.style.removeProperty('--app-font-scale'));

  function render(locale: SupportedLocale, currency: string): void {
    translation.currentLocale.set(locale);
    fixture.componentRef.setInput('currency', currency);
    fixture.detectChanges();
  }

  const headline = (): HTMLElement =>
    (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>('app-stat-card.card-headline')!;
  const code = (): string | null => headline().querySelector('.stat-label-suffix')?.textContent?.trim() ?? null;
  const figure = (): string => headline().querySelector('.stat-value')?.textContent?.trim() ?? '';

  it("names the currency beside the headline's label where the figure carries a bare sign", () => {
    render('en', 'USD');

    expect(figure()).toBe('$1,234.00');
    expect(code()).toBe('USD');
  });

  it("leaves the code out where the headline's own sign names the currency", () => {
    render('en', 'TWD');
    expect(figure()).toBe('NT$1,234');
    expect(code()).toBeNull();

    render('en', 'CHF');
    expect(code()).withContext('a figure written with the code').toBeNull();
  });

  it('follows a language switch with the figure, both ways', () => {
    render('en', 'USD');
    expect(code()).withContext('en').toBe('USD');

    translation.currentLocale.set('tc');
    fixture.detectChanges();
    expect(figure()).withContext('tc').toBe('US$1,234.00');
    expect(code()).withContext('tc').toBeNull();

    translation.currentLocale.set('ja');
    fixture.detectChanges();
    expect(code()).withContext('ja').toBe('USD');
  });

  for (const [locale, currency] of [['en', 'USD'], ['en', 'TWD'], ['tc', 'USD'], ['tc', 'TWD']] as const) {
    it(`keeps the headline's label and figure inside its card in a 280px strip at text size 1.3, ${currency} in ${locale}`, () => {
      const FACE = "Verdana, 'DejaVu Sans', sans-serif";
      document.documentElement.style.setProperty('--app-font-scale', '1.3');
      spyOn(translation, 't').and.callFake(catalogTranslator(locale));
      const host = fixture.nativeElement as HTMLElement;
      host.style.display = 'block';
      host.style.width = '280px';
      host.style.fontFamily = FACE;
      for (const token of ['--mat-sys-body-large-font', '--mat-sys-body-small-font', '--mat-sys-label-large-font']) {
        host.style.setProperty(token, FACE);
      }
      fixture.componentRef.setInput('card', { ...TREND, metrics: { secondHalfMean: 6777218.5, firstHalfMean: 100 } });
      render(locale, currency);
      TestBed.inject(FitTextRegistry).flush();

      const stat = headline().querySelector<HTMLElement>('.stat-card')!;
      expect(code()).withContext('the code beside the label').toBe((locale === 'en') === (currency === 'USD') ? currency : null);
      const right = stat.getBoundingClientRect().right + 1;
      for (const selector of ['.stat-label', '.stat-value']) {
        const part = stat.querySelector<HTMLElement>(selector)!;
        const range = document.createRange();
        range.selectNodeContents(part);
        expect(range.getBoundingClientRect().right)
          .withContext(`${selector} "${part.textContent?.trim()}" right edge, px, against its card's right plus 1`)
          .toBeLessThanOrEqual(right);
      }
    });
  }
});
