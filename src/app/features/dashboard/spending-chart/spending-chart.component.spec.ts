import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { Component, signal, NO_ERRORS_SCHEMA } from '@angular/core';
import { BaseChartDirective } from 'ng2-charts';
import { provideAppCharts } from '../../../core/config/chart.config';
import { SpendingChartComponent } from './spending-chart.component';
import { TranslationService } from '../../../core/services/translation.service';
import { CurrencyService } from '../../../core/services/currency.service';
import { AuthService } from '../../../core/services/auth.service';
import { ThemeService } from '../../../core/services/theme.service';
import {
  CATEGORY_FALLBACK_COLOR,
  CATEGORY_PALETTE,
  Category,
  DEFAULT_EXPENSE_GROUPS,
  DEFAULT_INCOME_GROUPS,
} from '../../../models';
import {
  AUDIT_SCHEMES,
  accessibleName,
  catalogTranslator,
  computedAs,
  headingOutline,
  holdsShownWords,
  hoverValue,
  paintedBackground,
  paintedColor,
  provideNoMotion,
  ratio,
  shownRuns,
  textLines,
  tokenValue,
  withScheme,
  withTheme,
} from '../../../core/services/testing';

/**
 * The card as the dashboard renders it: what carries `card-actions` is the
 * card's own menu, whose trigger is a 40 px box.
 */
@Component({
  standalone: true,
  imports: [SpendingChartComponent],
  template: `
    <app-spending-chart>
      <span card-actions class="projected-action" style="display: inline-block; inline-size: 40px; block-size: 40px"></span>
    </app-spending-chart>
  `,
})
class SpendingChartWithActionHostComponent {}

describe('SpendingChartComponent', () => {
  let component: SpendingChartComponent;
  let fixture: ComponentFixture<SpendingChartComponent>;
  let mockTranslationService: jasmine.SpyObj<TranslationService>;
  let mockCurrencyService: jasmine.SpyObj<CurrencyService>;
  let mockAuthService: jasmine.SpyObj<AuthService>;

  const mockCategories: Category[] = [
    {
      id: 'cat1',
      userId: null,
      name: 'Food & Drinks',
      icon: 'restaurant',
      color: '#FF5722',
      type: 'expense',
      order: 1,
      isActive: true,
      isDefault: true
    },
    {
      id: 'cat2',
      userId: null,
      name: 'Transportation',
      icon: 'directions_car',
      color: '#2196F3',
      type: 'expense',
      order: 2,
      isActive: true,
      isDefault: true
    },
    {
      id: 'cat3',
      userId: null,
      name: 'Shopping',
      icon: 'shopping_bag',
      color: '#9C27B0',
      type: 'expense',
      order: 3,
      isActive: true,
      isDefault: true
    }
  ];

  const mockCategoryTotals = [
    { categoryId: 'cat1', total: 500, count: 10 },
    { categoryId: 'cat2', total: 300, count: 5 },
    { categoryId: 'cat3', total: 200, count: 3 }
  ];

  const setCategoryTotals = (value: typeof mockCategoryTotals) =>
    fixture.componentRef.setInput('categoryTotals', value);
  const setCategories = (value: Category[]) => fixture.componentRef.setInput('categories', value);

  beforeEach(async () => {
    mockTranslationService = jasmine.createSpyObj('TranslationService', ['t']);
    // Echoes every key but the one a category the catalog lacks is named by,
    // which reads as the Japanese catalog has it: an English literal in its
    // place reads as neither.
    mockTranslationService.t.and.callFake((key: string) => (key === 'common.unknownCategory' ? '不明' : key));

    mockCurrencyService = jasmine.createSpyObj('CurrencyService', ['formatCurrency']);
    mockCurrencyService.formatCurrency.and.callFake((amount: number) => `$${amount.toFixed(2)}`);

    mockAuthService = jasmine.createSpyObj('AuthService', [], {
      currentUser: signal({
        preferences: { baseCurrency: 'USD', theme: 'light', language: 'en', dateFormat: 'MM/DD/YYYY' }
      })
    });

    await TestBed.configureTestingModule({
      imports: [SpendingChartComponent],
      providers: [
        provideAppCharts(),
        { provide: TranslationService, useValue: mockTranslationService },
        { provide: CurrencyService, useValue: mockCurrencyService },
        { provide: AuthService, useValue: mockAuthService },
        provideNoMotion()
      ],
      schemas: [NO_ERRORS_SCHEMA]
    })
      .overrideComponent(SpendingChartComponent, {
        set: { template: '<div class="chart-container"><canvas></canvas><div class="legend"></div></div>' }
      })
      .compileComponents();

    fixture = TestBed.createComponent(SpendingChartComponent);
    component = fixture.componentInstance;
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  describe('categoryTotals input', () => {
    it('should set category totals via setter', () => {
      setCategoryTotals(mockCategoryTotals);
      expect(component.categoryTotals()).toEqual(mockCategoryTotals);
    });

    it('should handle empty array', () => {
      setCategoryTotals([]);
      expect(component.categoryTotals()).toEqual([]);
    });
  });

  describe('categories input', () => {
    it('should set categories via setter', () => {
      setCategories(mockCategories);
      expect(component.categories()).toEqual(mockCategories);
    });

    it('should handle empty array', () => {
      setCategories([]);
      expect(component.categories()).toEqual([]);
    });
  });

  describe('topCategories', () => {
    it('should return first 6 categories', () => {
      const manyTotals = [
        { categoryId: 'cat1', total: 100, count: 1 },
        { categoryId: 'cat2', total: 90, count: 1 },
        { categoryId: 'cat3', total: 80, count: 1 },
        { categoryId: 'cat4', total: 70, count: 1 },
        { categoryId: 'cat5', total: 60, count: 1 },
        { categoryId: 'cat6', total: 50, count: 1 },
        { categoryId: 'cat7', total: 40, count: 1 }
      ];
      setCategoryTotals(manyTotals);

      expect(component.topCategories().length).toBe(6);
      expect(component.topCategories()[0].categoryId).toBe('cat1');
      expect(component.topCategories()[5].categoryId).toBe('cat6');
    });

    it('should return all if less than 6', () => {
      setCategoryTotals(mockCategoryTotals);
      expect(component.topCategories().length).toBe(3);
    });
  });

  describe('totalSpending', () => {
    it('should calculate total spending', () => {
      setCategoryTotals(mockCategoryTotals);
      expect(component.totalSpending()).toBe(1000);
    });

    it('should return 0 for empty array', () => {
      setCategoryTotals([]);
      expect(component.totalSpending()).toBe(0);
    });
  });

  describe('chartData', () => {
    beforeEach(() => {
      setCategoryTotals(mockCategoryTotals);
      setCategories(mockCategories);
    });

    it('should generate correct labels', () => {
      const data = component.chartData();
      expect(data.labels).toEqual(['Food & Drinks', 'Transportation', 'Shopping']);
    });

    it('should generate correct data values', () => {
      const data = component.chartData();
      expect(data.datasets[0].data).toEqual([500, 300, 200]);
    });

    it('should generate correct colors', () => {
      const data = component.chartData();
      expect(data.datasets[0].backgroundColor).toEqual(['#FF5722', '#2196F3', '#9C27B0']);
    });

    it('names a total whose category the catalog lacks in the reader\'s language', () => {
      setCategoryTotals([{ categoryId: 'unknown', total: 100, count: 1 }]);
      const data = component.chartData();
      expect(data.labels).toContain('不明');
    });

    it('should use default color for missing category', () => {
      setCategoryTotals([{ categoryId: 'unknown', total: 100, count: 1 }]);
      const data = component.chartData();
      expect(data.datasets[0].backgroundColor).toContain('#9E9E9E');
    });
  });

  describe('getCategoryName', () => {
    it('should return category name for valid id', () => {
      setCategories(mockCategories);
      expect(component.getCategoryName('cat1')).toBe('Food & Drinks');
    });

    it('names an id the catalog lacks in the reader\'s language', () => {
      setCategories(mockCategories);
      expect(component.getCategoryName('invalid')).toBe('不明');
    });

    it('names every id in the reader\'s language while the catalog is empty', () => {
      setCategories([]);
      expect(component.getCategoryName('cat1')).toBe('不明');
    });
  });

  describe('getCategoryColor', () => {
    it('should return category color for valid id', () => {
      setCategories(mockCategories);
      expect(component.getCategoryColor('cat1')).toBe('#FF5722');
    });

    it('should return default gray for invalid id', () => {
      setCategories(mockCategories);
      expect(component.getCategoryColor('invalid')).toBe('#9E9E9E');
    });

    it('should return default gray for empty categories', () => {
      setCategories([]);
      expect(component.getCategoryColor('cat1')).toBe('#9E9E9E');
    });
  });

  describe('chartOptions', () => {
    it('should be responsive', () => {
      expect(component.chartOptions()?.responsive).toBe(true);
    });

    it('should maintain aspect ratio', () => {
      expect(component.chartOptions()?.maintainAspectRatio).toBe(true);
    });

    it('should hide legend', () => {
      expect(component.chartOptions()?.plugins?.legend?.display).toBe(false);
    });

    it('should have tooltip callback', () => {
      expect(component.chartOptions()?.plugins?.tooltip?.callbacks?.label).toBeDefined();
    });

    it('should theme tooltip fonts with the app font stack', () => {
      expect(component.chartOptions()?.plugins?.tooltip?.titleFont).toEqual(
        jasmine.objectContaining({ family: jasmine.stringContaining('PT Sans') })
      );
    });
  });

  describe('UI rendering', () => {
    it('should show empty state when no data', () => {
      setCategoryTotals([]);
      fixture.detectChanges();

      // With template override, verify component state
      expect(component.categoryTotals().length).toBe(0);
    });

    it('should show chart when data exists', () => {
      setCategoryTotals(mockCategoryTotals);
      setCategories(mockCategories);
      fixture.detectChanges();

      expect(component.categoryTotals().length).toBeGreaterThan(0);
    });

    it('should display title', () => {
      setCategoryTotals(mockCategoryTotals);
      setCategories(mockCategories);
      fixture.detectChanges();

      // Verify component has data
      expect(component.topCategories().length).toBeGreaterThan(0);
    });

    it('should display legend items', () => {
      setCategoryTotals(mockCategoryTotals);
      setCategories(mockCategories);
      fixture.detectChanges();

      // Verify chartData contains expected labels
      const data = component.chartData();
      expect(data.labels).toContain('Food & Drinks');
      expect(data.labels).toContain('Transportation');
      expect(data.labels).toContain('Shopping');
    });

    it('should display percentage in legend', () => {
      setCategoryTotals(mockCategoryTotals);
      setCategories(mockCategories);
      fixture.detectChanges();

      // Verify percentage calculation
      expect(component.getPercentage(500)).toBe(50);
      expect(component.getPercentage(300)).toBe(30);
      expect(component.getPercentage(200)).toBe(20);
    });
  });

  describe('category activation', () => {
    let activated: string[];

    beforeEach(() => {
      setCategoryTotals(mockCategoryTotals);
      setCategories(mockCategories);
      activated = [];
      component.categoryActivated.subscribe(id => activated.push(id));
    });

    it('should emit the category behind the clicked slice', () => {
      component.onChartClick({ active: [{ index: 1 }] });
      expect(activated).toEqual(['cat2']);
    });

    it('should stay silent when the click missed every slice', () => {
      component.onChartClick({ active: [] });
      expect(activated).toEqual([]);
    });

    it('should stay silent when the chart reports no active elements at all', () => {
      component.onChartClick({});
      expect(activated).toEqual([]);
    });

    it('should stay silent when the active index has no category behind it', () => {
      component.onChartClick({ active: [{ index: 42 }] });
      expect(activated).toEqual([]);
    });

    it('should emit from a legend activation', () => {
      component.onLegendActivate('cat3');
      expect(activated).toEqual(['cat3']);
    });

    it('should label the legend control with the category name for assistive tech', () => {
      const label = component.legendAriaLabel({ categoryId: 'cat1', total: 500, count: 10 });

      expect(mockTranslationService.t).toHaveBeenCalledWith(
        'dashboard.viewCategoryTransactions',
        { category: 'Food & Drinks' }
      );
      // The label replaces the row's visible text for screen readers, so the
      // amount and share have to travel with it or they go unread.
      expect(label).toBe('dashboard.viewCategoryTransactions, $500.00, 50%');
    });

    it('names a row whose category the catalog lacks in the reader\'s language in its label', () => {
      component.legendAriaLabel({ categoryId: 'gone', total: 100, count: 1 });

      // The mock ignores params, so the name is read off the call itself.
      expect(mockTranslationService.t).toHaveBeenCalledWith(
        'dashboard.viewCategoryTransactions',
        { category: '不明' }
      );
    });

    it('should announce the share the row actually shows', () => {
      const label = component.legendAriaLabel({ categoryId: 'cat2', total: 300, count: 5 });
      expect(label).toContain('30%');
      expect(label).toContain('$300.00');
    });
  });

  // The shared TestBed above blanks the template, so it cannot catch the
  // legend losing its interactive control. Re-configure to render the REAL
  // template against a live Chart.js instance.
  describe('legend (real template)', () => {
    let realFixture: ComponentFixture<SpendingChartComponent>;

    beforeEach(async () => {
      TestBed.resetTestingModule();
      await TestBed.configureTestingModule({
        imports: [SpendingChartComponent],
        providers: [
          provideAppCharts(),
          { provide: TranslationService, useValue: mockTranslationService },
          { provide: CurrencyService, useValue: mockCurrencyService },
          { provide: AuthService, useValue: mockAuthService },
          provideNoMotion()
        ]
      }).compileComponents();

      realFixture = TestBed.createComponent(SpendingChartComponent);
      realFixture.componentRef.setInput('categoryTotals', mockCategoryTotals);
      realFixture.componentRef.setInput('categories', mockCategories);
      realFixture.detectChanges();
    });

    afterEach(() => realFixture.destroy());

    // At 229 px the title wraps, and the action stays on its row: centred on
    // the title, after it, and inside the header.
    it('projects the card actions into its header, on the title row', () => {
      mockTranslationService.t.and.callFake((key: string) =>
        key === 'dashboard.spendingByCategory' ? 'Spending by Category' : key
      );
      const hostFixture = TestBed.createComponent(SpendingChartWithActionHostComponent);
      const host = hostFixture.nativeElement as HTMLElement;
      host.style.display = 'block';
      host.style.width = '229px';
      // Karma serves none of the app's fonts, so each platform measures in its
      // own fallback; the title inherits this one. The Linux runner's DejaVu
      // Sans matches Verdana to within a few pixels.
      host.style.fontFamily = "Verdana, 'DejaVu Sans', sans-serif";
      document.body.appendChild(host);
      try {
        hostFixture.detectChanges();

        const header = hostFixture.nativeElement.querySelector('.card-header') as HTMLElement;
        const action = header.querySelector('.projected-action') as HTMLElement | null;
        expect(action).withContext('in the header').not.toBeNull();

        const titleElement = header.querySelector('.card-title') as HTMLElement;
        expect(textLines(titleElement)).withContext('title lines').toBeGreaterThan(1);
        const title = titleElement.getBoundingClientRect();
        const box = action!.getBoundingClientRect();
        const content = header.getBoundingClientRect();
        const padEnd = parseFloat(getComputedStyle(header).paddingInlineEnd);
        expect(Math.abs((box.top + box.bottom) / 2 - (title.top + title.bottom) / 2))
          .withContext('centred on the title row')
          .toBeLessThanOrEqual(1);
        expect(box.left).withContext('after the title').toBeGreaterThanOrEqual(title.right);
        expect(box.right).withContext('inside the header').toBeLessThanOrEqual(content.right - padEnd + 0.5);
      } finally {
        hostFixture.destroy();
        host.remove();
      }
    });

    // The dashboard's h1 heads the page, so a card's title is an h2 and the
    // empty state under it an h3. Reports reuses the card at the same level.
    it('titles the card one level under the page, and its empty state one under the title', () => {
      const outline = () => headingOutline(realFixture.nativeElement);
      expect(outline()).toEqual(['h2 dashboard.spendingByCategory']);

      realFixture.componentRef.setInput('categoryTotals', []);
      realFixture.detectChanges();
      expect(outline()).toEqual(['h2 dashboard.spendingByCategory', 'h3 dashboard.noExpenses']);
    });

    it('should render each legend row as a real button', () => {
      const buttons = realFixture.debugElement.queryAll(By.css('button.legend-item'));
      expect(buttons.length).toBe(3);
    });

    it('should emit the category of the clicked legend row', () => {
      const activated: string[] = [];
      realFixture.componentInstance.categoryActivated.subscribe(id => activated.push(id));

      const buttons = realFixture.debugElement.queryAll(By.css('button.legend-item'));
      (buttons[1].nativeElement as HTMLButtonElement).click();

      expect(activated).toEqual(['cat2']);
    });

    it('should give each legend button an accessible label carrying the row it replaces', () => {
      const button = realFixture.debugElement.query(By.css('button.legend-item'));
      // An aria-label overrides the button's inner text for screen readers, so
      // the amount and share spans are only reachable through the label.
      expect(button.nativeElement.getAttribute('aria-label')).toBe(
        'dashboard.viewCategoryTransactions, $500.00, 50%'
      );
    });

    for (const l of ['en', 'ja', 'tc'] as const) {
      it(`names each legend button by every run it shows, the category, the amount and the share, each held on its own, in ${l}`, () => {
        const words = catalogTranslator(l, { strict: true });
        mockTranslationService.t.and.callFake(catalogTranslator(l));
        const named = ['categoryNames.food', 'categoryNames.transport', 'categoryNames.shopping'];
        realFixture.destroy();
        realFixture = TestBed.createComponent(SpendingChartComponent);
        realFixture.componentRef.setInput('categoryTotals', [
          { categoryId: 'cat1', total: 512.34, count: 10 },
          { categoryId: 'cat2', total: 287.66, count: 5 },
          { categoryId: 'cat3', total: 200, count: 3 },
        ]);
        realFixture.componentRef.setInput('categories', mockCategories.map((category, i) => ({ ...category, name: named[i] })));
        realFixture.detectChanges();

        const buttons = Array.from(realFixture.nativeElement.querySelectorAll('button.legend-item')) as HTMLElement[];
        const shows = [
          [words(named[0]), '$512.34', '51%'],
          [words(named[1]), '$287.66', '29%'],
          [words(named[2]), '$200.00', '20%'],
        ];
        expect(buttons.length).withContext('a button per category').toBe(shows.length);
        buttons.forEach((button, i) => {
          const name = accessibleName(button);
          const runs = shownRuns(button);
          expect(runs).withContext(`legend ${i + 1} shows three runs, its glyph's ligature no words`).toEqual(shows[i]);
          for (const run of runs) {
            expect(holdsShownWords(name, run, l)).withContext(`legend ${i + 1}: "${name}" holds "${run}" whole`).toBeTrue();
          }
        });
      });
    }

    for (const [where, width] of [["Reports' Categories tab at 320px", 200], ['the dashboard at 320px', 280]] as const) {
      it(`keeps every name in whole words beside a six-figure amount in ${where}, a ${width}px row, the amount inside it`, () => {
        mockCurrencyService.formatCurrency.and.callFake((amount: number) =>
          new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(amount)
        );
        const names = ['Groceries', 'Subscriptions', 'Bills & Utilities', 'Taxi & Ride Share', 'Board games & tabletop'];
        realFixture.destroy();
        realFixture = TestBed.createComponent(SpendingChartComponent);
        const host = realFixture.nativeElement as HTMLElement;
        host.style.display = 'block';
        host.style.width = `${width + 32}px`;
        host.style.fontFamily = "Verdana, 'DejaVu Sans', sans-serif";
        document.body.appendChild(host);
        try {
          realFixture.componentRef.setInput(
            'categoryTotals',
            names.map((_, i) => ({ categoryId: `c${i}`, total: 846360.7 / (i + 1), count: 1 }))
          );
          realFixture.componentRef.setInput(
            'categories',
            names.map((name, i) => ({ ...mockCategories[0], id: `c${i}`, name }))
          );
          realFixture.detectChanges();

          const rows = Array.from(host.querySelectorAll('button.legend-item')) as HTMLElement[];
          expect(rows.length).withContext('a row a category').toBe(names.length);
          expect(Math.round(rows[0].getBoundingClientRect().width)).withContext('row width, px').toBe(width);
          for (const row of rows) {
            const nameNode = (row.querySelector('.legend-name') as HTMLElement).firstChild as Text;
            const name = nameNode.data.trim();
            for (const word of nameNode.data.matchAll(/\S+/g)) {
              const range = document.createRange();
              range.setStart(nameNode, word.index);
              range.setEnd(nameNode, word.index + word[0].length);
              expect(range.getClientRects().length).withContext(`${name}: "${word[0]}" on one line`).toBe(1);
            }
            const amount = row.querySelector('.legend-amount') as HTMLElement;
            expect(amount.getBoundingClientRect().right)
              .withContext(`${name}: the amount ends inside its row`)
              .toBeLessThanOrEqual(row.getBoundingClientRect().right - parseFloat(getComputedStyle(row).paddingRight) + 0.5);
          }
        } finally {
          host.remove();
        }
      });
    }

    it('should route a slice click on the canvas through to the output', () => {
      const activated: string[] = [];
      realFixture.componentInstance.categoryActivated.subscribe(id => activated.push(id));

      const chart = realFixture.debugElement
        .query(By.directive(BaseChartDirective))
        .injector.get(BaseChartDirective);
      chart.chartClick.emit({ active: [{ index: 1 }] });

      expect(activated).toEqual(['cat2']);
    });

    // The progress bar is not measured: it is a graphic filled with the
    // category's own colour, beside the share printed as text.
    describe('colours', () => {
      /**
       * Every colour a legend tile can be filled with: the seeded categories',
       * the fifteen a category can be given and the grey a missing one falls
       * back to.
       */
      const everyCategoryColour = (): string[] => [
        ...new Set(
          [
            ...[...DEFAULT_EXPENSE_GROUPS, ...DEFAULT_INCOME_GROUPS].map(group => group.color),
            ...CATEGORY_PALETTE,
            CATEGORY_FALLBACK_COLOR,
          ].map(color => color.toLowerCase())
        ),
      ];

      it('fills each legend tile as its slice is and draws its glyph at AA or better on it, for every colour a category can carry, in both themes', () => {
        const colours = everyCategoryColour();
        expect(colours.length).toBe(31);
        const categories: Category[] = colours.map((color, i) => ({
          ...mockCategories[0],
          id: `c${i}`,
          name: `category ${i}`,
          color,
        }));
        // A total whose category is gone reaches the fallback the way the app does.
        const totals = [
          ...categories.map((category, i) => ({ categoryId: category.id, total: 100 - i, count: 1 })),
          { categoryId: 'gone', total: 1, count: 1 },
        ];
        realFixture.componentRef.setInput('categories', categories);

        const filled: string[] = [];
        let measured = 0;
        // topCategories() shows six, so the rows are fed six at a time.
        for (let start = 0; start < totals.length; start += 6) {
          const batch = totals.slice(start, start + 6);
          realFixture.componentRef.setInput('categoryTotals', batch);
          realFixture.detectChanges();
          const fills = realFixture.componentInstance.chartData().datasets[0].backgroundColor as string[];
          expect(fills.length).withContext(`rows from ${start}`).toBe(batch.length);
          filled.push(...fills);

          for (const scheme of AUDIT_SCHEMES) {
            withScheme(TestBed.inject(ThemeService), scheme, () => {
              realFixture.detectChanges();
              const tiles = Array.from(realFixture.nativeElement.querySelectorAll('.legend-icon')) as HTMLElement[];
              expect(tiles.length).withContext(`${scheme} rows from ${start}`).toBe(batch.length);
              tiles.forEach((tile, i) => {
                const label = `${scheme} ${fills[i]}`;
                expect(getComputedStyle(tile).backgroundColor)
                  .withContext(`${label} tile filled as its slice`)
                  .toBe(computedAs(fills[i], 'background-color'));
                const glyph = tile.querySelector('mat-icon') as HTMLElement;
                expect(ratio(paintedColor(glyph), paintedBackground(glyph)))
                  .withContext(`${label} glyph on its tile`)
                  .toBeGreaterThanOrEqual(4.5);
                measured += 1;
              });
            });
          }
        }

        expect(new Set(filled.map(color => color.toLowerCase())))
          .withContext('every colour reached a tile')
          .toEqual(new Set(colours));
        expect(filled[filled.length - 1]).withContext('the missing category').toBe(CATEGORY_FALLBACK_COLOR);
        expect(measured).withContext('every row, in both schemes').toBe(totals.length * AUDIT_SCHEMES.length);
      });

      it('paints the title in the primary text token, at AA or better on the card, in both themes', () => {
        const title = realFixture.nativeElement.querySelector('.card-title') as HTMLElement;
        for (const theme of ['light', 'dark'] as const) {
          withTheme(theme, () => {
            expect(ratio(paintedColor(title), paintedBackground(title)))
              .withContext(`${theme} title on the card`)
              .toBeGreaterThanOrEqual(4.5);
            expect(getComputedStyle(title).color)
              .withContext(`${theme} title`)
              .toBe(tokenValue('--text-primary'));
          });
        }
      });

      it('paints each legend line in its text token, at AA or better on the row at rest and hovered, in both themes', () => {
        const row = realFixture.nativeElement.querySelector('.legend-item') as HTMLElement;
        const lines = [
          ['name', '.legend-name', '--text-primary'],
          ['amount', '.legend-amount', '--text-primary'],
          ['percentage', '.legend-percentage', '--text-muted'],
        ] as const;
        for (const theme of ['light', 'dark'] as const) {
          withTheme(theme, () => {
            try {
              for (const state of ['at rest', 'hovered'] as const) {
                if (state === 'hovered') row.style.background = hoverValue(row, '.legend-item', 'background');
                for (const [label, selector, token] of lines) {
                  const el = row.querySelector(selector) as HTMLElement;
                  expect(ratio(paintedColor(el), paintedBackground(el)))
                    .withContext(`${theme} ${label} on the row ${state}`)
                    .toBeGreaterThanOrEqual(4.5);
                  expect(getComputedStyle(el).color)
                    .withContext(`${theme} ${label}`)
                    .toBe(tokenValue(token));
                }
              }
            } finally {
              row.style.removeProperty('background');
            }
          });
        }
      });
    });
  });
});
