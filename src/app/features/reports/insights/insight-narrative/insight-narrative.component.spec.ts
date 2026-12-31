import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NO_ERRORS_SCHEMA, signal } from '@angular/core';
import { InsightNarrativeComponent } from './insight-narrative.component';
import { AuthService } from '../../../../core/services/auth.service';
import { CategoryService } from '../../../../core/services/category.service';
import { CloudLLMProviderService } from '../../../../core/services/cloud-llm-provider.service';
import { TranslationService } from '../../../../core/services/translation.service';
import { InsightFacts, User } from '../../../../models';
import { createUser } from '../../../../core/services/testing/test-data';
import {
  channels, consoleLines, createTranslationStub, expectEveryHeldLineRead, headingOutline,
  paintedBackground, paintedColor, quietConsole, ratio, settleAnimations, tokenValue, withTheme,
  PALETTES, computedAs, inPalette, withAppCascade,
} from '../../../../core/services/testing';
import { keepTheStorageWhereFound } from '../../../../core/services/testing/page-storage';

function factsFor(overrides: Partial<InsightFacts> = {}): InsightFacts {
  return {
    detectorVersion: 1,
    window: { start: '2026-01-01', end: '2026-06-30', months: ['2026-05', '2026-06'] },
    baseCurrency: 'USD',
    timeZone: 'Asia/Taipei',
    totals: { income: 4000, expense: 1200, balance: 2800, count: 20 },
    byCategory: [],
    recurring: {
      groups: [], groupCount: 2, declaredGroupCount: 1, detectedGroupCount: 1,
      totalMonthlyEquivalent: 50, declaredMonthlyEquivalent: 30,
      detectedMonthlyEquivalent: 20, newGroupCount: 0, increasedGroupCount: 0,
    },
    trends: [{
      categoryId: 'food_groceries',
      series: [100, 118],
      slopePerMonth: 18, meanMonthly: 109, relativeSlope: 0.16,
      firstHalfMean: 100, secondHalfMean: 118, changeRatio: 0.18,
      direction: 'rising', activeMonths: 2, windowShare: 0.4, transactionCount: 12,
    }],
    rhythms: {
      hasEnoughData: true, transactionCount: 20,
      weekdayWeekend: {
        weekdayTotal: 800, weekendTotal: 400, weekdayCount: 14, weekendCount: 6,
        weekdayDays: 22, weekendDays: 9,
        weekdayDailyAverage: 36.36, weekendDailyAverage: 44.44,
        ratio: 1.22, lean: 'weekend',
      },
      monthEnd: {
        tailDays: 5, tailTotal: 300, restTotal: 900, tailCount: 6, restCount: 14,
        tailDailyAverage: 60, restDailyAverage: 34.6, ratio: 1.73, isSpike: true,
      },
      payday: {
        basis: 'recurringIncome', paydayDayOfMonth: 25, windowDays: 3,
        postPaydayTotal: 400, otherTotal: 800, postPaydayCount: 6, otherCount: 14,
        postPaydayDailyAverage: 66, otherDailyAverage: 32, ratio: 2.06, isPresent: true,
      },
    },
    drip: {
      threshold: 4, count: 30, total: 105, monthlyAverage: 52.5,
      shareOfSpending: 0.0875, medianAmount: 3.5, byCategory: [],
      filterSafe: true, isNotable: true,
    },
    ...overrides,
  };
}

describe('InsightNarrativeComponent', () => {
  let component: InsightNarrativeComponent;
  let fixture: ComponentFixture<InsightNarrativeComponent>;
  let cloudLLM: jasmine.SpyObj<CloudLLMProviderService>;
  let hasProvider: ReturnType<typeof signal<boolean>>;
  let currentUser: ReturnType<typeof signal<User | null>>;

  const facts = factsFor;

  function build(input: InsightFacts | null, previous: InsightFacts | null = null): void {
    fixture = TestBed.createComponent(InsightNarrativeComponent);
    fixture.componentRef.setInput('facts', input);
    fixture.componentRef.setInput('previousFacts', previous);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  const settled = async (): Promise<void> => {
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
  };

  beforeEach(async () => {
    sessionStorage.clear();
    hasProvider = signal(true);
    currentUser = signal<User | null>(createUser({
      preferences: { ...createUser().preferences, ragInsightsLevel: 'standard' },
    }));

    cloudLLM = jasmine.createSpyObj<CloudLLMProviderService>(
      'CloudLLMProviderService',
      ['generatePatternNarrative', 'getPreferredProvider'],
      { hasAnyCloudProvider: hasProvider });
    cloudLLM.generatePatternNarrative.and.returnValue(
      Promise.resolve('Your **groceries** rose 18%.'));
    cloudLLM.getPreferredProvider.and.returnValue('gemini');

    await TestBed.configureTestingModule({
      imports: [InsightNarrativeComponent],
      providers: [
        { provide: CloudLLMProviderService, useValue: cloudLLM },
        { provide: AuthService, useValue: { currentUser } },
        { provide: CategoryService, useValue: { categories: signal([]) } },
        {
          provide: TranslationService,
          useValue: { t: (key: string) => key, currentLocale: signal('en') },
        },
      ],
      schemas: [NO_ERRORS_SCHEMA],
    })
      .overrideComponent(InsightNarrativeComponent, { set: { template: '<div></div>' } })
      .compileComponents();
  });

  afterEach(() => sessionStorage.clear());

  describe('gating', () => {
    it('renders nothing with no provider configured', async () => {
      hasProvider.set(false);
      build(facts());
      await settled();

      expect(component.isAvailable()).toBeFalse();
      expect(cloudLLM.generatePatternNarrative).not.toHaveBeenCalled();
    });

    it('renders nothing when grounding is switched off', async () => {
      currentUser.set(createUser({
        preferences: { ...createUser().preferences, ragInsightsLevel: 'off' },
      }));
      build(facts());
      await settled();

      expect(component.isAvailable()).toBeFalse();
      expect(cloudLLM.generatePatternNarrative).not.toHaveBeenCalled();
    });

    it('generates when a provider is configured and grounding is on', async () => {
      build(facts());
      await settled();

      expect(component.isAvailable()).toBeTrue();
      expect(cloudLLM.generatePatternNarrative).toHaveBeenCalled();
      expect(component.narrative()).toContain('groceries');
    });

    it('does nothing without facts', async () => {
      build(null);
      await settled();
      expect(cloudLLM.generatePatternNarrative).not.toHaveBeenCalled();
    });
  });

  describe('what is sent', () => {
    it('sends aggregates and category names only', async () => {
      build(facts());
      await settled();

      const context = cloudLLM.generatePatternNarrative.calls.mostRecent().args[0];
      expect(context).toContain('Total spending: 1200');
      expect(context).toContain('food_groceries');
      expect(context).toContain('Recurring payments: 2');
    });

    it('never sends anything a person typed', async () => {
      build(facts());
      await settled();

      const context = cloudLLM.generatePatternNarrative.calls.mostRecent().args[0];
      for (const forbidden of ['txn', 'description', 'note', 'receipt', 'http']) {
        expect(context.toLowerCase()).not.toContain(forbidden);
      }
    });

    it('sends the per-month series only at the deep tier', async () => {
      build(facts());
      await settled();
      expect(cloudLLM.generatePatternNarrative.calls.mostRecent().args[0])
        .not.toContain('Monthly series');

      sessionStorage.clear();
      currentUser.set(createUser({
        preferences: { ...createUser().preferences, ragInsightsLevel: 'deep' },
      }));
      build(facts());
      await settled();
      expect(cloudLLM.generatePatternNarrative.calls.mostRecent().args[0])
        .toContain('Monthly series');
    });
  });

  describe('the diff short-circuit', () => {
    it('skips the request when nothing moved materially', async () => {
      const unchanged = facts();
      build(unchanged, facts());
      await settled();

      expect(cloudLLM.generatePatternNarrative).not.toHaveBeenCalled();
      expect(component.isUnchanged()).toBeTrue();
    });

    it('generates when something did move', async () => {
      const previous = facts({
        totals: { income: 4000, expense: 600, balance: 3400, count: 20 },
      });
      build(facts(), previous);
      await settled();

      expect(cloudLLM.generatePatternNarrative).toHaveBeenCalled();
      expect(component.isUnchanged()).toBeFalse();
    });
  });

  describe('caching', () => {
    it('serves a second identical render from the cache', async () => {
      build(facts());
      await settled();
      expect(cloudLLM.generatePatternNarrative).toHaveBeenCalledTimes(1);

      build(facts());
      await settled();
      expect(cloudLLM.generatePatternNarrative).toHaveBeenCalledTimes(1);
    });

    it('regenerates after the cache is discarded', async () => {
      build(facts());
      await settled();
      component.regenerate();
      await settled();
      expect(cloudLLM.generatePatternNarrative).toHaveBeenCalledTimes(2);
    });

    it('never caches a failure', async () => {
      cloudLLM.generatePatternNarrative.and.returnValue(
        Promise.reject(new Error('429 rate limit exceeded')));
      build(facts());
      await settled();
      expect(component.errorKey()).toBe('ai.rateLimited');

      cloudLLM.generatePatternNarrative.and.returnValue(Promise.resolve('Recovered.'));
      build(facts());
      await settled();
      expect(component.narrative()).toBe('Recovered.');
    });
  });

  describe('failures', () => {
    it('maps an invalid key', async () => {
      cloudLLM.generatePatternNarrative.and.returnValue(
        Promise.reject(new Error('API key not valid')));
      build(facts());
      await settled();
      expect(component.errorKey()).toBe('ai.invalidApiKey');
    });

    it('falls back to a generic message', async () => {
      cloudLLM.generatePatternNarrative.and.returnValue(
        Promise.reject(new Error('socket hang up')));
      build(facts());
      await settled();
      expect(component.errorKey()).toBe('ai.summaryUnavailable');
      expect(component.isLoading()).toBeFalse();
    });
  });

  describe('rendering', () => {
    it('renders the markdown subset', async () => {
      build(facts());
      await settled();
      expect(String(component.formatted())).toContain('<strong>groceries</strong>');
    });

    it('sanitises rather than trusting suspicious output', async () => {
      cloudLLM.generatePatternNarrative.and.returnValue(
        Promise.resolve('<script>alert(1)</script>'));
      build(facts());
      await settled();
      expect(String(component.formatted())).not.toContain('<script');
    });
  });
});

describe('InsightNarrativeComponent, through its own template', () => {
  keepTheStorageWhereFound();

  let fixture: ComponentFixture<InsightNarrativeComponent>;
  let component: InsightNarrativeComponent;
  let cloud: jasmine.SpyObj<CloudLLMProviderService>;
  let provider: ReturnType<typeof signal<boolean>>;
  let user: ReturnType<typeof signal<User | null>>;
  let resolveNarrative: (text: string) => void;

  const el = () => fixture.nativeElement as HTMLElement;
  const text = (selector: string) => el().querySelector(selector)?.textContent?.trim() ?? null;
  const drain = async (): Promise<void> => {
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    fixture.detectChanges();
  };

  beforeEach(async () => {
    sessionStorage.clear();
    provider = signal(true);
    user = signal<User | null>(createUser({
      preferences: { ...createUser().preferences, ragInsightsLevel: 'standard' },
    }));

    cloud = jasmine.createSpyObj<CloudLLMProviderService>(
      'CloudLLMProviderService',
      ['generatePatternNarrative', 'getPreferredProvider'],
      { hasAnyCloudProvider: provider });
    cloud.generatePatternNarrative.and.returnValue(
      new Promise<string>(resolve => { resolveNarrative = resolve; }));
    cloud.getPreferredProvider.and.returnValue('gemini');

    await TestBed.configureTestingModule({
      imports: [InsightNarrativeComponent],
      providers: [
        { provide: CloudLLMProviderService, useValue: cloud },
        { provide: AuthService, useValue: { currentUser: user } },
        { provide: CategoryService, useValue: { categories: signal([]) } },
        { provide: TranslationService, useValue: createTranslationStub() },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(InsightNarrativeComponent);
    component = fixture.componentInstance;
  });

  function render(input: InsightFacts | null): void {
    fixture.componentRef.setInput('facts', input);
    fixture.componentRef.setInput('previousFacts', null);
    fixture.detectChanges();
  }

  it('renders nothing at all when no provider is configured', () => {
    provider.set(false);
    render(factsFor());

    expect(el().querySelector('.narrative-card')).toBeNull();
    expect(el().textContent?.trim()).toBe('');
  });

  it('renders nothing at all when grounding is switched off', () => {
    user.set(createUser({ preferences: { ...createUser().preferences, ragInsightsLevel: 'off' } }));
    render(factsFor());

    expect(el().querySelector('.narrative-card')).toBeNull();
  });

  it('shows the spinner and locks the refresh button while a request is open', () => {
    render(factsFor());

    expect(text('.mat-mdc-card-title')).toBe('insights.narrativeTitle');
    expect(el().querySelector('app-loading-spinner')).not.toBeNull();
    expect(el().querySelector('app-loading-spinner')?.textContent).toContain('insights.narrativeLoading');
    expect((el().querySelector('.refresh') as HTMLButtonElement).disabled).toBeTrue();
    expect(el().querySelector('.narrative-body')).toBeNull();
  });

  it('renders the returned narrative as HTML, with its note', async () => {
    render(factsFor());
    resolveNarrative('Your **groceries** rose 18%.');
    await drain();

    const body = el().querySelector('.narrative-body') as HTMLElement;
    expect(body).not.toBeNull();
    expect(body.querySelector('strong')?.textContent).toBe('groceries');
    expect(text('.narrative-note')).toBe('insights.narrativeNote');
    expect(el().querySelector('app-loading-spinner')).toBeNull();
    expect((el().querySelector('.refresh') as HTMLButtonElement).disabled).toBeFalse();
  });

  it('titles the card as an h2 and holds the narrative\'s own headings from h3 down, so a # opens no second h1 on Reports', async () => {
    render(factsFor());
    resolveNarrative('# Groceries\nYour **groceries** rose 18%.\n## Dining out\nUp a fifth.');
    await drain();

    expect(headingOutline(el()))
      .toEqual(['h2 insights.narrativeTitle', 'h3 Groceries', 'h4 Dining out']);
  });

  it("sets its title in the look of every other card's title", async () => {
    render(factsFor());
    resolveNarrative('Your **groceries** rose 18%.');
    await drain();
    const title = el().querySelector('.mat-mdc-card-title') as HTMLElement;
    const glyph = el().querySelector('.card-icon') as HTMLElement;
    const size = tokenValue('--text-lg', 'font-size');
    for (const theme of ['light', 'dark'] as const) {
      withTheme(theme, () => {
        settleAnimations(document);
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
            + " its size in the primary text, set as written, over Material's title-large tokens")
          .toEqual({
            fontSize: size,
            fontWeight: '600',
            lineHeight: `${parseFloat(size) * 1.5}px`,
            letterSpacing: 'normal',
            textTransform: 'none',
            margin: '0px',
            color: tokenValue('--text-primary'),
          });
        expect(getComputedStyle(glyph).color)
          .withContext(`${theme}: the glyph beside it, still in the brand colour, with the card's gradient and border the mark of the model's text`)
          .toBe(tokenValue('--color-primary'));
      });
    }
  });

  it("keeps its title's look whatever tag carries it, in both themes", async () => {
    render(factsFor());
    resolveNarrative('Your **groceries** rose 18%.');
    await drain();
    const title = el().querySelector('.mat-mdc-card-title') as HTMLElement;
    const look = (node: Element) => {
      const style = getComputedStyle(node);
      return {
        fontSize: style.fontSize,
        fontWeight: style.fontWeight,
        lineHeight: style.lineHeight,
        letterSpacing: style.letterSpacing,
        textTransform: style.textTransform,
        margin: style.margin,
        color: style.color,
      };
    };
    const twinLook = () => {
      const twin = document.createElement('span');
      for (const attr of Array.from(title.attributes)) twin.setAttribute(attr.name, attr.value);
      twin.textContent = title.textContent;
      title.replaceWith(twin);
      try {
        return look(twin);
      } finally {
        twin.replaceWith(title);
      }
    };
    for (const theme of ['light', 'dark'] as const) {
      withTheme(theme, () => {
        settleAnimations(document);
        expect(twinLook())
          .withContext(`${theme}: the same title drawn as a span in the h2's place, its rule naming Material's class, not the tag`)
          .toEqual(look(title));
      });
    }
    expect(title.isConnected).withContext('the h2 back in its place').toBeTrue();
  });

  it('holds the raw headings of text the sanitiser takes from h3 down', async () => {
    const warn = quietConsole('warn', ['[Insights] Potential XSS', 'WARNING: sanitizing HTML']);
    render(factsFor());
    resolveNarrative('<h1>Plan</h1><script>track()</script>\n<h2>Next month</h2>');
    await drain();

    expect(consoleLines(warn, '[Insights] Potential XSS').length)
      .withContext('the text took the sanitiser, not the markdown renderer')
      .toBeGreaterThan(0);
    const body = el().querySelector('.narrative-body') as HTMLElement;
    expect(body.querySelector('script')).withContext('the script').toBeNull();
    expect(headingOutline(body)).toEqual(['h3 Plan', 'h4 Next month']);
    consoleLines(warn, 'WARNING: sanitizing HTML');
    expectEveryHeldLineRead(warn);
  });

  it('sets a held heading in the look of the level it was written at', async () => {
    render(factsFor());
    resolveNarrative('Opening line.\n# Groceries\nClosing line.');
    await drain();

    const body = el().querySelector('.narrative-body') as HTMLElement;
    const held = body.querySelector('h1, h2, h3, h4, h5, h6') as HTMLElement;
    expect(`${held.tagName.toLowerCase()}.${held.className}`).toBe('h3.markdown-h1');
    const twin = document.createElement('h1');
    twin.className = held.className;
    twin.textContent = held.textContent;
    body.append(twin);
    const look = [
      'font-size', 'font-weight', 'line-height', 'margin-block-start', 'margin-block-end', 'color',
      'letter-spacing', 'text-transform',
    ];
    for (const property of look) {
      expect(getComputedStyle(held).getPropertyValue(property))
        .withContext(`held as h3: ${property}, as the h1 it was written as; a .narrative-body ::ng-deep h1 rule with no h3 beside it would split them`)
        .toBe(getComputedStyle(twin).getPropertyValue(property));
    }
  });

  it('shows the failure key in its own state rather than an empty card', async () => {
    cloud.generatePatternNarrative.and.returnValue(Promise.reject(new Error('boom')));
    render(factsFor());
    await drain();

    expect(el().querySelector('.error-state')).not.toBeNull();
    expect(text('.error-state span')).toBe(component.errorKey());
    expect(el().querySelector('.narrative-body')).toBeNull();
  });

  it('says nothing moved rather than showing an empty body', () => {
    render(factsFor());
    component.isUnchanged.set(true);
    component.isLoading.set(false);
    fixture.detectChanges();

    expect(text('.unchanged')).toBe('insights.narrativeUnchanged');
    expect(el().querySelector('.narrative-body')).toBeNull();
  });

  it('labels the refresh control and reaches regenerate from it', () => {
    render(factsFor());
    resolveNarrative('Done.');
    const regenerate = spyOn(component, 'regenerate');
    const refresh = el().querySelector('.refresh') as HTMLButtonElement;

    expect(refresh.getAttribute('aria-label')).toBe('insights.narrativeRefresh');
    component.isLoading.set(false);
    fixture.detectChanges();
    refresh.click();

    expect(regenerate).toHaveBeenCalled();
  });

  describe('colours', () => {
    const THEMES = ['light', 'dark'] as const;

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
      const card = find('.narrative-card');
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

    async function showNarrative(): Promise<void> {
      render(factsFor());
      resolveNarrative('Your **groceries** rose 18%.');
      await drain();
    }

    it('lays an opaque gradient under the card, with every line on it at AA or better, in both themes', async () => {
      await showNarrative();
      for (const theme of THEMES) {
        withTheme(theme, () => {
          const card = find('.narrative-card');
          const lines = [
            ['title', '.mat-mdc-card-title', 4.5],
            ['icon', '.card-icon', 3],
            ['refresh', '.refresh mat-icon', 3],
            ['body', '.narrative-body p', 4.5],
            ['emphasis', '.narrative-body strong', 4.5],
            ['note', '.narrative-note', 4.5],
          ] as const;
          overEveryStop(theme, stop => {
            expect(channels(getComputedStyle(card).backgroundColor).alpha)
              .withContext(`${theme} gradient stop ${stop} is opaque`)
              .toBe(1);
            for (const [label, selector, floor] of lines) {
              expectOnItsBackground(find(selector), floor, `${theme} ${label} on ${stop}`);
            }
          });
        });
      }
    });

    it('paints the failure in the error text on an opaque error tint, at AA or better, in both themes', async () => {
      cloud.generatePatternNarrative.and.returnValue(Promise.reject(new Error('boom')));
      render(factsFor());
      await drain();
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

    it("draws the card's one edge, its own border, at 3:1 over every stop and the page under high contrast, and as it was in light and dark", async () => {
      await showNarrative();
      const card = find('.narrative-card');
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
