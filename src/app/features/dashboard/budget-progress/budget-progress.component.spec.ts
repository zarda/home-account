import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Component } from '@angular/core';
import { provideRouter } from '@angular/router';
import { Timestamp } from '@angular/fire/firestore';
import { FocusMonitor } from '@angular/cdk/a11y';
import { BudgetProgressComponent } from './budget-progress.component';
import { CurrencyService } from '../../../core/services/currency.service';
import { CategoryHelperService } from '../../../core/services/category-helper.service';
import { ThemeService } from '../../../core/services/theme.service';
import { TranslationService } from '../../../core/services/translation.service';
import { Budget, Category } from '../../../models';
import {
  AUDIT_SCHEMES,
  GLYPH_PROBE_COLOURS,
  PALETTES,
  accessibleName,
  catalogTranslator,
  channels,
  expectOneRule,
  expectToken,
  headingOutline,
  hoverValue,
  iconBox,
  iconSquare,
  inPalette,
  paintedBackground,
  paintedColor,
  ratio,
  rulesUnder,
  runAxe,
  settleAnimations,
  styleRules,
  summarizeViolations,
  textLines,
  tokenValue,
  underRule,
  withScheme,
  withTheme,
  provideNoMotion,
} from '../../../core/services/testing';

/**
 * The card as the dashboard renders it: what carries `card-actions` is the
 * card's own menu.
 */
@Component({
  standalone: true,
  imports: [BudgetProgressComponent],
  template: `
    <app-budget-progress>
      <span card-actions class="projected-action"></span>
    </app-budget-progress>
  `,
})
class BudgetProgressWithActionHostComponent {}

describe('BudgetProgressComponent', () => {
  let component: BudgetProgressComponent;
  let fixture: ComponentFixture<BudgetProgressComponent>;
  let mockCurrencyService: jasmine.SpyObj<CurrencyService>;
  let mockCategoryHelperService: jasmine.SpyObj<CategoryHelperService>;

  const mockTimestamp = {
    seconds: Math.floor(Date.now() / 1000),
    nanoseconds: 0,
    toDate: () => new Date(),
    toMillis: () => Date.now(),
    isEqual: () => false,
    toJSON: () => ({ seconds: Math.floor(Date.now() / 1000), nanoseconds: 0 })
  } as unknown as Timestamp;

  const mockCategory: Category = {
    id: 'cat1',
    userId: null,
    name: 'Food & Drinks',
    icon: 'restaurant',
    color: '#FF5722',
    type: 'expense',
    order: 1,
    isActive: true,
    isDefault: true
  };

  const createMockBudget = (overrides: Partial<Budget> = {}): Budget => ({
    id: 'budget1',
    userId: 'user1',
    name: 'Food Budget',
    categoryId: 'cat1',
    amount: 1000,
    spent: 500,
    currency: 'USD',
    period: 'monthly',
    alertThreshold: 80,
    isActive: true,
    startDate: mockTimestamp,
    createdAt: mockTimestamp,
    updatedAt: mockTimestamp,
    ...overrides
  });

  const setCategories = (value: Map<string, Category>) =>
    fixture.componentRef.setInput('categories', value);
  const setBudgets = (value: Budget[]) => fixture.componentRef.setInput('budgets', value);

  beforeEach(async () => {
    mockCurrencyService = jasmine.createSpyObj('CurrencyService', ['formatCurrency']);
    mockCurrencyService.formatCurrency.and.callFake((amount: number, currency: string) =>
      `${currency} ${amount.toFixed(2)}`
    );

    mockCategoryHelperService = jasmine.createSpyObj('CategoryHelperService', [
      'getCategoryName',
      'getCategoryIcon',
      'getCategoryColor'
    ]);
    mockCategoryHelperService.getCategoryName.and.returnValue('Food & Drinks');
    mockCategoryHelperService.getCategoryIcon.and.returnValue('restaurant');
    mockCategoryHelperService.getCategoryColor.and.returnValue('#FF5722');

    await TestBed.configureTestingModule({
      imports: [BudgetProgressComponent],
      providers: [
        provideRouter([]),
        { provide: CurrencyService, useValue: mockCurrencyService },
        { provide: CategoryHelperService, useValue: mockCategoryHelperService },
        provideNoMotion()
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(BudgetProgressComponent);
    component = fixture.componentInstance;
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  describe('getCategoryName', () => {
    it('should delegate to CategoryHelperService', () => {
      const categories = new Map<string, Category>();
      categories.set('cat1', mockCategory);
      setCategories(categories);

      const result = component.getCategoryName('cat1');

      expect(mockCategoryHelperService.getCategoryName).toHaveBeenCalledWith('cat1', categories);
      expect(result).toBe('Food & Drinks');
    });
  });

  describe('getCategoryIcon', () => {
    it('should delegate to CategoryHelperService', () => {
      const categories = new Map<string, Category>();
      categories.set('cat1', mockCategory);
      setCategories(categories);

      const result = component.getCategoryIcon('cat1');

      expect(mockCategoryHelperService.getCategoryIcon).toHaveBeenCalledWith('cat1', categories);
      expect(result).toBe('restaurant');
    });
  });

  describe('getCategoryColor', () => {
    it('should delegate to CategoryHelperService', () => {
      const categories = new Map<string, Category>();
      categories.set('cat1', mockCategory);
      setCategories(categories);

      const result = component.getCategoryColor('cat1');

      expect(mockCategoryHelperService.getCategoryColor).toHaveBeenCalledWith('cat1', categories);
      expect(result).toBe('#FF5722');
    });
  });

  describe('formatAmount', () => {
    it('should delegate to CurrencyService', () => {
      const result = component.formatAmount(1234.56, 'USD');

      expect(mockCurrencyService.formatCurrency).toHaveBeenCalledWith(1234.56, 'USD');
      expect(result).toBe('USD 1234.56');
    });
  });

  describe('getBudgetSpent', () => {
    it('reads the persisted, budget-period-anchored spent figure', () => {
      const budget = createMockBudget({ spent: 351 });
      expect(component.getBudgetSpent(budget)).toBe(351);
    });

    it('agrees with the budget-alert utilization for the same budget', () => {
      const budget = createMockBudget({ amount: 300, spent: 350.49 });
      const alertPercentUsed = (budget.spent / budget.amount) * 100;
      expect(component.getPercentage(budget)).toBe(alertPercentUsed);
    });
  });

  describe('getPercentage', () => {
    it('should calculate correct percentage', () => {
      const budget = createMockBudget({ amount: 1000, spent: 500 });
      expect(component.getPercentage(budget)).toBe(50);
    });

    it('should return 0 when amount is 0', () => {
      const budget = createMockBudget({ amount: 0, spent: 100 });
      expect(component.getPercentage(budget)).toBe(0);
    });

    it('reports true utilization above 100% instead of capping', () => {
      const budget = createMockBudget({ amount: 100, spent: 200 });
      expect(component.getPercentage(budget)).toBe(200);
    });

    it('clamps only the progress bar value at 100', () => {
      const budget = createMockBudget({ amount: 100, spent: 200 });
      expect(component.getBarValue(budget)).toBe(100);
    });
  });

  describe('getBarTone', () => {
    it('should return none for under 80%', () => {
      const budget = createMockBudget({ amount: 100, spent: 50 });
      expect(component.getBarTone(budget)).toBeNull();
    });

    it('should return near for 80-99%', () => {
      const budget = createMockBudget({ amount: 100, spent: 85 });
      expect(component.getBarTone(budget)).toBe('near');
    });

    it('should return over for 100% and over', () => {
      const budget = createMockBudget({ amount: 100, spent: 110 });
      expect(component.getBarTone(budget)).toBe('over');
    });
  });

  describe('getRemainingText', () => {
    it('should show remaining when under budget', () => {
      const budget = createMockBudget({ amount: 1000, spent: 300 });
      const text = component.getRemainingText(budget);
      expect(text).toContain('left');
      expect(mockCurrencyService.formatCurrency).toHaveBeenCalledWith(700, 'USD');
    });

    it('should show over when over budget', () => {
      const budget = createMockBudget({ amount: 100, spent: 150 });
      const text = component.getRemainingText(budget);
      expect(text).toContain('over');
      expect(mockCurrencyService.formatCurrency).toHaveBeenCalledWith(50, 'USD');
    });
  });

  const SEVERITIES = [
    { name: 'within budget', spent: 50, token: '--color-success-text' },
    { name: 'warning', spent: 85, token: '--color-warning-text' },
    { name: 'critical', spent: 95, token: '--color-warning-text' },
    { name: 'exceeded', spent: 110, token: '--color-error-text' },
  ] as const;

  describe('getPercentageClass, as painted', () => {
    it('reads each severity at AA or better on the budget row, in both themes', () => {
      for (const severity of SEVERITIES) {
        setBudgets([createMockBudget({ amount: 100, spent: severity.spent })]);
        fixture.detectChanges();
        const percentage = fixture.nativeElement.querySelector('.budget-percentage') as HTMLElement;
        const row = fixture.nativeElement.querySelector('.budget-item') as HTMLElement;
        for (const theme of ['light', 'dark'] as const) {
          withTheme(theme, () => {
            expect(paintedBackground(row))
              .withContext(`${theme} row`)
              .toEqual(channels(tokenValue('--surface-subtle')).rgb);
            expect(ratio(paintedColor(percentage), paintedBackground(percentage)))
              .withContext(`${theme} ${severity.name} on the row`)
              .toBeGreaterThanOrEqual(4.5);
            expect(getComputedStyle(percentage).color)
              .withContext(`${theme} ${severity.name}`)
              .toBe(tokenValue(severity.token));
          });
        }
      }
    });
  });

  describe('colours (real template)', () => {
    beforeEach(() => {
      setBudgets([createMockBudget()]);
      fixture.detectChanges();
    });

    it('paints Manage in the accent at rest, and a different AA colour hovered, in both themes', () => {
      const link = fixture.nativeElement.querySelector('.view-all-link') as HTMLElement;
      for (const theme of ['light', 'dark'] as const) {
        withTheme(theme, () => {
          try {
            expect(ratio(paintedColor(link), paintedBackground(link)))
              .withContext(`${theme} Manage at rest on the card`)
              .toBeGreaterThanOrEqual(4.5);
            const rest = getComputedStyle(link).color;
            expect(rest).withContext(`${theme} Manage at rest`).toBe(tokenValue('--color-accent'));

            link.style.color = hoverValue(link, '.view-all-link', 'color');
            expect(ratio(paintedColor(link), paintedBackground(link)))
              .withContext(`${theme} Manage hovered on the card, toward the text colour`)
              .toBeGreaterThanOrEqual(4.5);
            expect(getComputedStyle(link).color).withContext(`${theme} hover differs from rest`).not.toBe(rest);
          } finally {
            link.style.removeProperty('color');
          }
        });
      }
    });

    it('paints the name and the amounts in the theme text tokens, at AA or better, in both themes', () => {
      const name = fixture.nativeElement.querySelector('.budget-name') as HTMLElement;
      const amounts = fixture.nativeElement.querySelector('.budget-amounts') as HTMLElement;
      for (const theme of ['light', 'dark'] as const) {
        withTheme(theme, () => {
          for (const [label, el, token] of [
            ['name', name, '--text-primary'],
            ['amounts', amounts, '--text-muted'],
          ] as const) {
            expect(ratio(paintedColor(el), paintedBackground(el)))
              .withContext(`${theme} ${label} on the row`)
              .toBeGreaterThanOrEqual(4.5);
            expect(getComputedStyle(el).color)
              .withContext(`${theme} ${label}`)
              .toBe(tokenValue(token));
          }
        });
      }
    });

    it("draws each category's glyph at AA or better on its budget row's --surface-subtle, in both themes", () => {
      const colours: Record<string, string> = { green: GLYPH_PROBE_COLOURS.light, indigo: GLYPH_PROBE_COLOURS.dark };
      mockCategoryHelperService.getCategoryColor.and.callFake((id: string) => colours[id]);
      setBudgets(Object.keys(colours).map(id => createMockBudget({ id, categoryId: id })));
      fixture.detectChanges();
      const glyphs = Array.from(fixture.nativeElement.querySelectorAll('.budget-info mat-icon')) as HTMLElement[];
      expect(glyphs.length).withContext('one glyph per budget').toBe(2);

      for (const scheme of AUDIT_SCHEMES) {
        withScheme(TestBed.inject(ThemeService), scheme, () => {
          fixture.detectChanges();
          glyphs.forEach((glyph, i) => {
            const label = `${scheme} ${Object.values(colours)[i]}`;
            expect(paintedBackground(glyph))
              .withContext(`${label} on the row`)
              .toEqual(channels(tokenValue('--surface-subtle')).rgb);
            expect(ratio(paintedColor(glyph), paintedBackground(glyph)))
              .withContext(`${label} glyph`)
              .toBeGreaterThanOrEqual(4.5);
          });
        });
      }
    });

    it("draws the progress track in Material's own track colour, in both themes", () => {
      const track = fixture.nativeElement.querySelector('.mdc-linear-progress__buffer-bar') as HTMLElement;
      for (const theme of ['light', 'dark'] as const) {
        withTheme(theme, () => {
          settleAnimations(document);
          expect(getComputedStyle(track).backgroundColor)
            .withContext(`${theme} track`)
            .toBe(tokenValue('--mat-sys-surface-variant'));
        });
      }
    });

    it("draws each severity's bar in the colour its percentage reads in, at 3:1 or better on its track and its row, in both themes", () => {
      const part = (selector: string) => fixture.nativeElement.querySelector(selector) as HTMLElement;
      for (const theme of ['light', 'dark'] as const) {
        withTheme(theme, () => {
          const painted = new Map<string, string>();
          for (const severity of SEVERITIES) {
            setBudgets([createMockBudget({ amount: 100, spent: severity.spent })]);
            fixture.detectChanges();
            settleAnimations(document);
            const label = `${theme} ${severity.name} bar`;
            const indicator = getComputedStyle(part('.mdc-linear-progress__bar-inner')).borderTopColor;
            painted.set(severity.name, indicator);
            expect(indicator).withContext(label).toBe(tokenValue(severity.token));
            expect(ratio(channels(indicator).rgb, paintedBackground(part('.mdc-linear-progress__buffer-bar'))))
              .withContext(`${label} on its track`)
              .toBeGreaterThanOrEqual(3);
            expect(ratio(channels(indicator).rgb, paintedBackground(part('.budget-item'))))
              .withContext(`${label} on its row`)
              .toBeGreaterThanOrEqual(3);
          }
          expect(painted.get('warning'))
            .withContext(`${theme} a warning bar paints apart from one within budget`)
            .not.toBe(painted.get('within budget'));
          expect(painted.get('exceeded'))
            .withContext(`${theme} an exceeded bar paints apart from a warning one`)
            .not.toBe(painted.get('warning'));
        });
      }
    });
  });

  describe('a budget row at the rail width (real template)', () => {
    const HEADER_ROW = 160;
    /** The card's width: the header row, the row's own 10px a side, and the card content's 16px a side. */
    const RAIL = HEADER_ROW + 2 * 16 + 2 * 10;
    const COPY: Record<string, string> = {
      'dashboard.budgetProgress': 'Budget Progress',
      'budget.manage': 'Manage',
      'transactions.monthly': 'Monthly',
    };
    const LONG_NAME = 'Groceries_Household_Pantry_Staples';
    let host: HTMLElement;

    const rows = () => Array.from(host.querySelectorAll('.budget-item')) as HTMLElement[];
    const part = (row: HTMLElement, selector: string) => row.querySelector(selector) as HTMLElement;
    const longRow = () => rows().find(row => part(row, '.budget-name').textContent?.trim() === LONG_NAME)!;
    /** The rectangle of the first line `element`'s own text is laid out on. */
    const firstLine = (element: HTMLElement) => {
      const range = document.createRange();
      range.selectNodeContents(element);
      return Array.from(range.getClientRects()).find(rect => rect.width > 0)!;
    };
    const middle = (box: DOMRect) => (box.top + box.bottom) / 2;
    /** How wide `element`'s text is on one unbroken line, in its own font. */
    const naturalWidth = (element: HTMLElement) => {
      const copy = element.cloneNode(true) as HTMLElement;
      copy.style.cssText = 'position: absolute; white-space: nowrap; width: max-content; max-width: none';
      element.parentElement!.appendChild(copy);
      try {
        return copy.getBoundingClientRect().width;
      } finally {
        copy.remove();
      }
    };
    /** Whether `period` follows `name` on its line or starts a line below it. */
    const afterOrBelow = (name: DOMRect, period: DOMRect) =>
      period.left >= name.right || period.top >= name.bottom - 0.5;

    beforeEach(() => {
      spyOn(TestBed.inject(TranslationService), 't').and.callFake((key: string) => COPY[key] ?? key);
      mockCurrencyService.formatCurrency.and.callFake((amount: number, currency: string) =>
        new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(amount)
      );
      host = fixture.nativeElement as HTMLElement;
      host.style.display = 'block';
      host.style.width = `${RAIL}px`;
      const face = "Verdana, 'DejaVu Sans', sans-serif";
      host.style.fontFamily = face;
      for (const token of ['--mat-sys-body-large-font', '--mat-sys-body-small-font', '--mat-sys-label-large-font']) {
        host.style.setProperty(token, face);
      }
      document.body.appendChild(host);
      setBudgets([
        createMockBudget({ id: 'food', name: 'Food & Dining', amount: 600, spent: 0 }),
        createMockBudget({ id: 'long', name: LONG_NAME, amount: 125000, spent: 98765.43 }),
      ]);
      fixture.detectChanges();
    });

    afterEach(() => host.remove());

    it('wraps a name too long for the row rather than cutting it, inside its row', () => {
      expect(rows().length).withContext('both budgets rendered').toBe(2);
      for (const row of rows()) {
        const name = part(row, '.budget-name');
        const label = name.textContent!.trim();
        const header = part(row, '.budget-header').getBoundingClientRect();
        expect(header.width).withContext(`${label} header row at the rail width`).toBeCloseTo(HEADER_ROW, 0);
        expect(getComputedStyle(name).textOverflow).withContext(`${label} no ellipsis`).not.toBe('ellipsis');
        expect(name.scrollWidth)
          .withContext(`${label} nothing hidden past the name's edge`)
          .toBeLessThanOrEqual(name.clientWidth);

        const period = part(row, '.budget-period').getBoundingClientRect();
        const percentage = part(row, '.budget-percentage').getBoundingClientRect();
        expect(afterOrBelow(name.getBoundingClientRect(), period))
          .withContext(`${label} period word after the name on its line, or below it`)
          .toBeTrue();
        expect(period.right).withContext(`${label} period word before the percentage`).toBeLessThanOrEqual(percentage.left);
        expect(percentage.right).withContext(`${label} percentage inside the row`).toBeLessThanOrEqual(header.right);
      }
      expect(textLines(part(longRow(), '.budget-name')))
        .withContext('the unbreakable name wrapped')
        .toBeGreaterThan(1);
    });

    it('wraps the amounts at their spaces rather than cutting them', () => {
      for (const row of rows()) {
        const amounts = part(row, '.budget-amounts');
        const label = amounts.textContent!.trim();
        expect(getComputedStyle(amounts).textOverflow).withContext(`${label} no ellipsis`).not.toBe('ellipsis');
        expect(amounts.scrollWidth)
          .withContext(`${label} nothing hidden past the line's edge`)
          .toBeLessThanOrEqual(amounts.clientWidth);
        expect(amounts.getBoundingClientRect().right)
          .withContext(`${label} inside the row`)
          .toBeLessThanOrEqual(part(row, '.budget-footer').getBoundingClientRect().right);
      }
    });

    it("keeps the glyph and the percentage on a wrapped name's first line, and the period word below the name", () => {
      const row = longRow();
      const name = part(row, '.budget-name');
      expect(textLines(name)).withContext('the name wrapped').toBeGreaterThan(1);
      const line = firstLine(name);
      for (const [label, selector] of [
        ['glyph', '.budget-info mat-icon'],
        ['percentage', '.budget-percentage'],
      ] as const) {
        const centre = middle(part(row, selector).getBoundingClientRect());
        expect(centre).withContext(`${label} at or below the first line's top`).toBeGreaterThanOrEqual(line.top);
        expect(centre).withContext(`${label} at or above the first line's bottom`).toBeLessThanOrEqual(line.bottom);
      }
      const period = part(row, '.budget-period').getBoundingClientRect();
      expect(period.top)
        .withContext("period word at or below the name's last line")
        .toBeGreaterThanOrEqual(name.getBoundingClientRect().bottom - 0.5);
      expect(period.right)
        .withContext('period word inside the row')
        .toBeLessThanOrEqual(part(row, '.budget-header').getBoundingClientRect().right);
    });

    it('keeps a word that fits the row whole on one line, and moves the period word below it', () => {
      setBudgets([createMockBudget({ id: 'subs', name: 'Subscriptions', amount: 600, spent: 0 })]);
      fixture.detectChanges();
      const [row] = rows();
      const header = part(row, '.budget-header').getBoundingClientRect();
      const info = part(row, '.budget-info');
      const name = part(row, '.budget-name');
      const period = part(row, '.budget-period');
      expect(header.width).withContext('header row at the rail width').toBeCloseTo(HEADER_ROW, 0);

      const gap = parseFloat(getComputedStyle(info).columnGap);
      const word = naturalWidth(name);
      const besideGlyph = info.getBoundingClientRect().width - part(row, '.budget-info mat-icon').getBoundingClientRect().width - gap;
      const besidePeriod = besideGlyph - gap - period.getBoundingClientRect().width;
      expect(word).withContext('precondition: too wide to sit beside the period word').toBeGreaterThan(besidePeriod);
      expect(word).withContext('precondition: fits the row beside the glyph alone').toBeLessThanOrEqual(besideGlyph);

      const nameBox = name.getBoundingClientRect();
      expect(nameBox.height)
        .withContext('the name on one line, its height one line-height')
        .toBeCloseTo(parseFloat(getComputedStyle(name).lineHeight), 0);
      expect(textLines(name)).withContext('the word whole on one line').toBe(1);
      const periodBox = period.getBoundingClientRect();
      expect(periodBox.top).withContext("period word below the name's line").toBeGreaterThanOrEqual(nameBox.bottom - 0.5);
      expect(periodBox.right).withContext('period word inside the row').toBeLessThanOrEqual(header.right);
    });
  });

  describe('UI rendering', () => {
    beforeEach(() => {
      const categories = new Map<string, Category>();
      categories.set('cat1', mockCategory);
      setCategories(categories);
      setBudgets([createMockBudget({ categoryId: 'cat1', currency: 'USD' })]);
      fixture.detectChanges();
    });

    it('should display budget progress card', () => {
      const compiled = fixture.nativeElement as HTMLElement;
      expect(compiled.querySelector('mat-card')).toBeTruthy();
    });

    it('should display title', () => {
      const compiled = fixture.nativeElement as HTMLElement;
      expect(compiled.textContent?.includes('Budget Progress') || compiled.textContent?.includes('dashboard.budgetProgress')).toBe(true);
    });

    it('titles the card one level under the page', () => {
      const outline = headingOutline(fixture.nativeElement);
      expect(outline).toEqual(['h2 dashboard.budgetProgress']);
    });

    it("sets its title in the look of every other card's title", () => {
      const title = fixture.nativeElement.querySelector('h2') as HTMLElement;
      const style = getComputedStyle(title);
      const size = tokenValue('--text-lg', 'font-size');
      expect(style.fontSize).withContext('size').toBe(size);
      expect(style.fontWeight).withContext('weight').toBe('600');
      expect(style.lineHeight).withContext('line height').toBe(`${parseFloat(size) * 1.5}px`);
      expect(style.letterSpacing).withContext('tracking').toBe('normal');
      expect(style.color).withContext('colour').toBe(tokenValue('--text-primary'));
      expect(style.margin).withContext('margin').toBe('0px');
    });

    it('pads its header and content and rounds its corners as the other dashboard cards do', async () => {
      const header = fixture.nativeElement.querySelector('mat-card-header') as HTMLElement;
      const content = fixture.nativeElement.querySelector('mat-card-content') as HTMLElement;
      const card = fixture.nativeElement.querySelector('mat-card') as HTMLElement;
      expect(getComputedStyle(header).padding).withContext('header').toBe('16px 16px 12px');
      expect(getComputedStyle(content).padding)
        .withContext("content: Material's 16px a side, and its 16px under a card's last part")
        .toBe('0px 16px 16px');
      expect(getComputedStyle(card).borderRadius).withContext('corners').toBe(tokenValue('--radius-card', 'border-radius'));

      const scope = header.getAttributeNames().find(name => name.startsWith('_ngcontent-'));
      const rules = styleRules().map(({ rule }) => rule);
      const base = rules.findIndex(rule => rule.selectorText === `mat-card-header[${scope}]` && rule.parentRule === null);
      expect(rules[base]?.style.padding)
        .withContext("the header's padding from the card's own sheet, which outranks Material's header rule in both sheet"
          + " orders; a utility in its place ties Material's and loses in the app's order, as material:check holds")
        .toBe('16px 16px 12px');
      const phone = rulesUnder('max-width: 480px', selector => selector === `mat-card-header[${scope}]`);
      expectOneRule(phone);
      expect(rules.indexOf(phone[0]))
        .withContext("the header's rule at 480px and under after its base rule, which it ties, so it wins there")
        .toBeGreaterThan(base);
      await underRule(phone[0], [header], "the header's rule at 480px and under", () => {
        expect(getComputedStyle(header).padding).withContext('header at 480px and under').toBe('14px 14px 10px');
      });
      const phoneContent = rulesUnder('max-width: 480px', selector => selector === `mat-card-content[${scope}]`);
      expectOneRule(phoneContent);
      await underRule(phoneContent[0], [content], "the content's rule at 480px and under", () => {
        expect(getComputedStyle(content).padding)
          .withContext("content at 480px and under: 14px a side, in line with the header's, from the card's own sheet,"
            + " which outranks Material's content rule in both sheet orders")
          .toBe('0px 14px 16px');
      });
    });

    it('should display manage link', () => {
      const compiled = fixture.nativeElement as HTMLElement;
      expect(compiled.textContent?.includes('Manage') || compiled.textContent?.includes('budget.manage')).toBe(true);
    });

    it("gives Manage the look of the other cards' View All", () => {
      const manage = fixture.nativeElement.querySelector('.header-actions > a') as HTMLElement;
      const glyph = manage.querySelector('mat-icon') as HTMLElement;
      const style = getComputedStyle(manage);
      expect(manage.classList.contains('view-all-link')).withContext("View All's class").toBeTrue();
      expect({
        display: style.display,
        alignItems: style.alignItems,
        gap: style.columnGap,
        minHeight: style.minHeight,
        padding: style.padding,
        fontSize: style.fontSize,
        fontWeight: style.fontWeight,
        letterSpacing: style.letterSpacing,
        textDecoration: style.textDecorationLine,
      })
        .withContext("its row and type: View All's 40px target and --text-sm at 500, its glyph 2px after the words")
        .toEqual({
          display: 'flex',
          alignItems: 'center',
          gap: '2px',
          minHeight: '40px',
          padding: '0px',
          fontSize: tokenValue('--text-sm', 'font-size'),
          fontWeight: '500',
          letterSpacing: 'normal',
          textDecoration: 'none',
        });
      for (const theme of ['light', 'dark'] as const) {
        withTheme(theme, () => {
          settleAnimations(document);
          expect(getComputedStyle(manage).color).withContext(`${theme} colour`).toBe(tokenValue('--color-accent'));
        });
      }
      expect(glyph.textContent?.trim()).withContext('its glyph').toBe('chevron_right');
      expect(getComputedStyle(manage.parentElement!).columnGap)
        .withContext("the space before the card's menu, so the menu's touch span starts after Manage, as after View All")
        .toBe('4px');
      expect(accessibleName(manage)).withContext('its name, the words it shows').toBe('budget.manage');

      TestBed.inject(FocusMonitor).focusVia(manage, 'keyboard');
      fixture.detectChanges();
      try {
        expect(manage.matches(':focus-visible')).withContext('Manage, focused as a key press does').toBeTrue();
        for (const palette of PALETTES) {
          inPalette(palette.classes, () => {
            settleAnimations(document);
            const focused = getComputedStyle(manage);
            expect({
              style: focused.outlineStyle,
              width: focused.outlineWidth,
              offset: focused.outlineOffset,
              colour: focused.outlineColor,
            })
              .withContext(`${palette.name}: the app's own focus outline, in --color-primary 2px outside the link, 3px wide under high contrast`)
              .toEqual({
                style: 'solid',
                width: palette.classes.includes('high-contrast') ? '3px' : '2px',
                offset: '2px',
                colour: tokenValue('--color-primary'),
              });
            expect(ratio(channels(focused.outlineColor).rgb, paintedBackground(manage)))
              .withContext(`${palette.name}: the outline on the card it is drawn over`)
              .toBeGreaterThanOrEqual(3);
          });
        }
      } finally {
        manage.blur();
      }
    });

    it("sizes Manage's chevron at --text-lg, its box and line box the same", () => {
      const chevron = fixture.nativeElement.querySelector('.view-all-link mat-icon') as HTMLElement;
      expect(chevron?.textContent?.trim()).toBe('chevron_right');
      expect(iconBox(chevron)).toEqual(iconSquare('--text-lg'));
    });

    it('should display budget name', () => {
      const compiled = fixture.nativeElement as HTMLElement;
      expect(compiled.textContent).toContain('Food Budget');
    });

    it("should display the budget's own period label next to the name", () => {
      const period = fixture.nativeElement.querySelector('.budget-period') as HTMLElement;
      expect(period).toBeTruthy();
      expect(
        period.textContent?.includes('transactions.monthly') ||
          period.textContent?.includes('Monthly')
      ).toBe(true);
    });

    it("wears the token class instead of the gray-400/gray-500 utility pair", () => {
      const period = fixture.nativeElement.querySelector('.budget-period') as HTMLElement;
      expect(period.classList.contains('budget-period')).toBe(true);
      expectToken(period, '--text-muted', 'the period label');
    });

    it('should display progress bar', () => {
      const progressBar = fixture.nativeElement.querySelector('mat-progress-bar');
      expect(progressBar).toBeTruthy();
    });

    it("names the progress bar with the budget's own name and percentage", () => {
      const progressBar = fixture.nativeElement.querySelector('mat-progress-bar');
      expect(progressBar.getAttribute('aria-label')).toBe('budgets.progressLabel');
    });

    it('projects the card actions into its header, after Manage', () => {
      const hostFixture = TestBed.createComponent(BudgetProgressWithActionHostComponent);
      hostFixture.detectChanges();

      const header = hostFixture.nativeElement.querySelector('mat-card-header') as HTMLElement;
      const action = header.querySelector('.projected-action');
      expect(action).withContext('in the header').not.toBeNull();
      const manage = header.querySelector('.view-all-link') as HTMLElement;
      expect(manage.compareDocumentPosition(action!) & Node.DOCUMENT_POSITION_FOLLOWING)
        .withContext('after Manage')
        .toBeTruthy();
    });

    it('should render multiple budgets', () => {
      setBudgets([
        createMockBudget({ id: '1', name: 'Budget 1' }),
        createMockBudget({ id: '2', name: 'Budget 2' })
      ]);
      fixture.detectChanges();

      const compiled = fixture.nativeElement as HTMLElement;
      expect(compiled.textContent).toContain('Budget 1');
      expect(compiled.textContent).toContain('Budget 2');
    });
  });

  describe('a read of the budgets that failed', () => {
    const card = (): HTMLElement => fixture.nativeElement as HTMLElement;

    it('draws neither the failed state nor a spinner unless it is told so', () => {
      setBudgets([createMockBudget()]);
      fixture.detectChanges();

      expect(card().querySelector('app-load-failed')).withContext('the failed state').toBeNull();
      expect(card().querySelector('app-loading-spinner')).withContext('the spinner').toBeNull();
      expect(card().querySelector('.budget-item')).withContext('a row').not.toBeNull();
    });

    it('says so as an alert under its heading and beside Manage', () => {
      fixture.componentRef.setInput('loadFailed', true);
      fixture.detectChanges();

      expect(card().querySelector('app-load-failed [role="alert"]')?.textContent?.trim()).toBe('budget.loadFailed');
      expect(card().querySelector('h2')?.textContent?.trim()).toBe('dashboard.budgetProgress');
      expect(card().querySelector('.view-all-link')).withContext('Manage').not.toBeNull();
    });

    it('says so in place of rows it was also given', () => {
      setBudgets([createMockBudget()]);
      fixture.componentRef.setInput('loadFailed', true);
      fixture.detectChanges();

      expect(card().querySelector('app-load-failed')).not.toBeNull();
      expect(card().querySelector('.budget-item')).withContext('a row').toBeNull();
    });

    it('asks for the read again when Retry is pressed, once a press', () => {
      const retried = jasmine.createSpy('retry');
      component.retry.subscribe(retried);
      fixture.componentRef.setInput('loadFailed', true);
      fixture.detectChanges();

      card().querySelector<HTMLElement>('.load-failed-retry')!.click();

      expect(retried).toHaveBeenCalledTimes(1);
    });

    it('draws a small named spinner, and not the failed state, while the read is out again', () => {
      fixture.componentRef.setInput('loading', true);
      fixture.detectChanges();

      const spinner = card().querySelector('app-loading-spinner mat-spinner');
      expect(spinner).withContext('the spinner').not.toBeNull();
      expect(spinner!.getAttribute('aria-label')).withContext("the spinner's name").toBe('budget.loading');
      expect(spinner!.getBoundingClientRect().width).withContext("the spinner's width").toBe(24);
      expect(card().querySelector('app-load-failed')).withContext('the failed state').toBeNull();
      expect(card().querySelector('h2')?.textContent?.trim()).toBe('dashboard.budgetProgress');
    });

    it('says the read failed, not that it is out, when told both', () => {
      fixture.componentRef.setInput('loadFailed', true);
      fixture.componentRef.setInput('loading', true);
      fixture.detectChanges();

      expect(card().querySelector('app-load-failed')).withContext('the failed state').not.toBeNull();
      expect(card().querySelector('app-loading-spinner')).withContext('the spinner').toBeNull();
    });

    const WORDS = {
      en: "Couldn't load budgets",
      ja: '予算を読み込めませんでした',
      tc: '無法載入預算',
    } as const;

    for (const locale of ['en', 'ja', 'tc'] as const) {
      it(`names the budgets as what could not be loaded in ${locale}`, () => {
        spyOn(TestBed.inject(TranslationService), 't').and.callFake(catalogTranslator(locale, { strict: true }));
        fixture.componentRef.setInput('loadFailed', true);
        fixture.detectChanges();

        expect(card().querySelector('app-load-failed [role="alert"]')?.textContent?.trim()).toBe(WORDS[locale]);
      });
    }
  });

  describe('its spinner, while the read is out', () => {
    const LOADING = {
      en: 'Loading budgets…',
      ja: '予算を読み込み中…',
      tc: '載入預算中…',
    } as const;
    const CARD_WIDTH = 280;
    const AXE_TIMEOUT_MS = 15000;
    let host: HTMLElement;

    const drawnWords = (): HTMLElement => host.querySelector<HTMLElement>('app-loading-spinner .spinner-message')!;

    function draw(locale: 'en' | 'ja' | 'tc'): void {
      const say = catalogTranslator(locale, { strict: true });
      spyOn(TestBed.inject(TranslationService), 't').and.callFake(say);
      fixture.componentRef.setInput('loading', true);
      fixture.detectChanges();
    }

    beforeEach(() => {
      host = fixture.nativeElement as HTMLElement;
      host.style.display = 'block';
      host.style.width = `${CARD_WIDTH}px`;
      const face = "Verdana, 'DejaVu Sans', sans-serif";
      host.style.fontFamily = face;
      for (const token of ['--mat-sys-body-large-font', '--mat-sys-body-small-font', '--mat-sys-label-large-font']) {
        host.style.setProperty(token, face);
      }
      document.body.appendChild(host);
    });

    afterEach(() => {
      document.documentElement.style.removeProperty('--app-font-scale');
      host.remove();
    });

    for (const locale of ['en', 'ja', 'tc'] as const) {
      it(`is named for the budgets it waits for, in the words drawn under it, in ${locale}`, () => {
        draw(locale);

        expect(host.querySelector('mat-spinner')?.getAttribute('aria-label')).withContext('its name').toBe(LOADING[locale]);
        expect(drawnWords().textContent?.trim()).withContext('the words under it').toBe(LOADING[locale]);
      });

      it(`draws its words whole inside a 280px card at the largest text size, in ${locale}`, () => {
        draw(locale);
        const normalSize = parseFloat(getComputedStyle(drawnWords()).fontSize);

        document.documentElement.style.setProperty('--app-font-scale', '1.3');

        const words = drawnWords();
        expect(parseFloat(getComputedStyle(words).fontSize)).withContext('the text size').toBeCloseTo(normalSize * 1.3, 1);
        const card = host.querySelector('mat-card')!.getBoundingClientRect();
        expect(card.width).withContext("the card's width").toBeCloseTo(CARD_WIDTH, 0);
        const range = document.createRange();
        range.selectNodeContents(words);
        const text = range.getBoundingClientRect();
        expect(text.width).withContext('the words drawn').toBeGreaterThan(0);
        expect(text.left).withContext("the words' start inside the card").toBeGreaterThanOrEqual(card.left);
        expect(text.right).withContext("the words' end inside the card").toBeLessThanOrEqual(card.right);
        expect(text.bottom).withContext("the words' last line inside the card").toBeLessThanOrEqual(card.bottom);
        expect(words.scrollWidth).withContext('nothing cut').toBeLessThanOrEqual(words.clientWidth);
      });
    }

    for (const theme of ['light', 'dark'] as const) {
      it(`gives axe nothing to report over the loading card, in the ${theme} theme`, async () => {
        draw('en');

        await withTheme(theme, async () => {
          expect(summarizeViolations(await runAxe(host))).toEqual([]);
        });
      }, AXE_TIMEOUT_MS);
    }
  });
});
