import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { Component, input, output, signal, NO_ERRORS_SCHEMA } from '@angular/core';
import { Timestamp } from '@angular/fire/firestore';

import { CategoryBreakdownComponent } from './category-breakdown.component';
import { Transaction, Category } from '../../../models';
import { CurrencyService } from '../../../core/services/currency.service';
import { QuickAddService } from '../../../core/services/quick-add.service';
import { INTL_LOCALES, SupportedLocale, TranslationService } from '../../../core/services/translation.service';
import { AuthService } from '../../../core/services/auth.service';
import { provideAppCharts } from '../../../core/config/chart.config';
import { SpendingChartComponent } from '../../dashboard/spending-chart/spending-chart.component';
import { AmountDisplayComponent } from '../../../shared/components/amount-display/amount-display.component';
import { CategoryChipComponent } from '../../../shared/components/category-chip/category-chip.component';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import {
  accessibleName,
  catalogTranslationStub,
  catalogTranslator,
  CATALOGS,
  expectGroupHeldToRow,
  expectOneRule,
  expectPainted,
  headingOutline,
  provideNoMotion,
  rulesUnder,
  styleRules,
  textLines,
  tokenValue,
  underRule,
  withTheme,
  atExtraLarge,
  settleAnimations,
} from '../../../core/services/testing';

/**
 * Stands in for the reused donut when the real breakdown template is
 * rendered, so the drill-down wiring can be exercised without a live chart.
 */
@Component({ selector: 'app-spending-chart', standalone: true, template: '' })
class SpendingChartStubComponent {
  categoryTotals = input<{ categoryId: string; total: number; count: number }[]>([]);
  categories = input<Category[]>([]);
  categoryActivated = output<string>();
}

describe('CategoryBreakdownComponent', () => {
  let component: CategoryBreakdownComponent;
  let fixture: ComponentFixture<CategoryBreakdownComponent>;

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
      name: 'Salary',
      icon: 'payments',
      color: '#4CAF50',
      type: 'income',
      order: 1,
      isActive: true,
      isDefault: true
    }
  ];

  const mockTransactions: Transaction[] = [
    {
      id: 't1',
      userId: 'user1',
      type: 'expense',
      amount: 200,
      amountInBaseCurrency: 200,
      exchangeRate: 1,
      currency: 'USD',
      categoryId: 'cat1',
      description: 'Groceries',
      date: Timestamp.fromDate(new Date(2024, 5, 15)),
      createdAt: Timestamp.now(),
      updatedAt: Timestamp.now(),
      isRecurring: false
    },
    {
      id: 't2',
      userId: 'user1',
      type: 'expense',
      amount: 50,
      amountInBaseCurrency: 50,
      exchangeRate: 1,
      currency: 'USD',
      categoryId: 'cat2',
      description: 'Gas',
      date: Timestamp.fromDate(new Date(2024, 5, 10)),
      createdAt: Timestamp.now(),
      updatedAt: Timestamp.now(),
      isRecurring: false
    },
    {
      id: 't3',
      userId: 'user1',
      type: 'income',
      amount: 5000,
      amountInBaseCurrency: 5000,
      exchangeRate: 1,
      currency: 'USD',
      categoryId: 'cat3',
      description: 'Monthly Salary',
      date: Timestamp.fromDate(new Date(2024, 5, 1)),
      createdAt: Timestamp.now(),
      updatedAt: Timestamp.now(),
      isRecurring: false
    }
  ];

  beforeEach(async () => {
    const mockCurrencyService = {
      currencies: signal([{ code: 'USD', name: 'US Dollar', symbol: '$' }]),
      getCurrencyInfo: () => ({ code: 'USD', name: 'US Dollar', symbol: '$' }),
      convert: (amount: number) => amount,
      amountInBase: (t: Transaction) => t.amountInBaseCurrency
    };

    await TestBed.configureTestingModule({
      imports: [CategoryBreakdownComponent],
      providers: [
        { provide: CurrencyService, useValue: mockCurrencyService },
        provideNoMotion()
      ],
      schemas: [NO_ERRORS_SCHEMA]
    })
      .overrideComponent(CategoryBreakdownComponent, {
        set: { template: '<div></div>' }
      })
      .compileComponents();

    fixture = TestBed.createComponent(CategoryBreakdownComponent);
    component = fixture.componentInstance;
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  describe('with no data', () => {
    beforeEach(() => {
      component.transactions = [];
      component.categories = [];
      fixture.detectChanges();
    });

    it('should return false for hasData', () => {
      expect(component.hasData()).toBeFalse();
    });

    it('should return empty category breakdown', () => {
      expect(component.categoryBreakdown().length).toBe(0);
    });
  });

  describe('with transaction data', () => {
    beforeEach(() => {
      component.transactions = mockTransactions;
      component.categories = mockCategories;
      fixture.detectChanges();
    });

    it('should return true for hasData', () => {
      expect(component.hasData()).toBeTrue();
    });

    it('should default to expense type filter', () => {
      expect(component.selectedType()).toBe('expense');
    });
  });

  describe('type filtering', () => {
    beforeEach(() => {
      component.transactions = mockTransactions;
      component.categories = mockCategories;
      fixture.detectChanges();
    });

    it('should filter by expense type', () => {
      component.selectedType.set('expense');
      const breakdown = component.categoryBreakdown();

      expect(breakdown.length).toBe(2);
    });

    it('should use selectedType when filtering', () => {
      const breakdown = component.categoryBreakdown();
      expect(breakdown.length).toBe(2);
    });
  });

  describe('category breakdown computation', () => {
    beforeEach(() => {
      component.transactions = mockTransactions;
      component.categories = mockCategories;
      component.selectedType.set('expense');
      fixture.detectChanges();
    });

    it('should group transactions by category', () => {
      const breakdown = component.categoryBreakdown();
      expect(breakdown.length).toBe(2);
    });

    it('should calculate total per category', () => {
      const breakdown = component.categoryBreakdown();
      const food = breakdown.find(b => b.categoryId === 'cat1');
      expect(food?.total).toBe(200);
    });

    it('should calculate percentage of total', () => {
      const breakdown = component.categoryBreakdown();
      const food = breakdown.find(b => b.categoryId === 'cat1');
      expect(food?.percentage).toBe(80);
    });

    it('lists the larger total first (pin)', () => {
      component.transactions = [
        { ...mockTransactions[0], id: 'p1', categoryId: 'cat1', amount: 50, amountInBaseCurrency: 50 },
        { ...mockTransactions[0], id: 'p2', categoryId: 'cat2', amount: 200, amountInBaseCurrency: 200 },
      ];

      expect(component.categoryBreakdown().map(b => b.categoryId)).toEqual(['cat2', 'cat1']);
    });

    it('should include category metadata', () => {
      const breakdown = component.categoryBreakdown();
      const food = breakdown.find(b => b.categoryId === 'cat1');
      expect(food?.name).toBe('Food & Drinks');
      expect(food?.icon).toBe('restaurant');
      expect(food?.color).toBe('#FF5722');
    });
  });

  describe('total', () => {
    beforeEach(() => {
      component.transactions = mockTransactions;
      component.categories = mockCategories;
      fixture.detectChanges();
    });

    it('should calculate total for expense type', () => {
      component.selectedType.set('expense');
      expect(component.total()).toBe(250);
    });

    it('should calculate total using default expense type', () => {
      expect(component.total()).toBe(250);
    });
  });

  describe('currency conversion', () => {
    it('reads the base-currency snapshot rather than a live conversion', () => {
      component.transactions = [
        { ...mockTransactions[0], amount: 200, amountInBaseCurrency: 999, currency: 'EUR' },
      ];
      component.categories = mockCategories;
      component.selectedType.set('expense');
      fixture.detectChanges();

      expect(component.total()).toBe(999);
    });
  });

  describe('getTransactionsForCategory', () => {
    beforeEach(() => {
      component.transactions = mockTransactions;
      component.categories = mockCategories;
      component.selectedType.set('expense');
      fixture.detectChanges();
    });

    it('should return transactions for a specific category', () => {
      const transactions = component.getTransactionsForCategory('cat1');
      expect(transactions.length).toBe(1);
      expect(transactions[0].categoryId).toBe('cat1');
    });

    it('should return empty array for category with no transactions', () => {
      const transactions = component.getTransactionsForCategory('nonexistent');
      expect(transactions.length).toBe(0);
    });
  });

  describe('a tie between categories', () => {
    const freelance: Category = { ...mockCategories[2], id: 'cat4', name: 'Freelance' };
    const row = (id: string, type: 'expense' | 'income', categoryId: string, amount: number): Transaction => ({
      ...mockTransactions[0],
      id,
      type,
      categoryId,
      amount,
      amountInBaseCurrency: amount,
    });

    beforeEach(() => {
      component.categories = [...mockCategories, freelance];
    });

    it("lists an equal total in category id order, on each side, when the higher id's row arrives first", () => {
      component.transactions = [
        row('e1', 'expense', 'cat2', 100),
        row('e2', 'expense', 'cat1', 100),
        row('i1', 'income', 'cat4', 500),
        row('i2', 'income', 'cat3', 500),
      ];

      expect(component.categoryBreakdown().map(b => b.categoryId)).withContext('expense rows').toEqual(['cat1', 'cat2']);
      expect(component.chartTotals().map(t => t.categoryId)).withContext('expense donut').toEqual(['cat1', 'cat2']);

      component.selectedType.set('income');

      expect(component.categoryBreakdown().map(b => b.categoryId)).withContext('income rows').toEqual(['cat3', 'cat4']);
      expect(component.chartTotals().map(t => t.categoryId)).withContext('income donut').toEqual(['cat3', 'cat4']);
    });

    it('counts a total that differs only by float noise as a tie', () => {
      component.transactions = [
        row('n1', 'expense', 'cat1', 0.3),
        row('n2', 'expense', 'cat2', 0.1),
        row('n3', 'expense', 'cat2', 0.2),
      ];

      const breakdown = component.categoryBreakdown();
      expect(breakdown.map(b => b.categoryId)).toEqual(['cat1', 'cat2']);
      expect(breakdown.map(b => b.total)).toEqual([0.3, 0.3]);
      expect(component.chartTotals().map(t => t.categoryId)).toEqual(['cat1', 'cat2']);
    });
  });

  async function renderRealTemplate(
    t: (key: string) => string = key => key
  ): Promise<ComponentFixture<CategoryBreakdownComponent>> {
    TestBed.resetTestingModule();
    const mockTranslationService = { t, currentLocale: signal('en') };
    await TestBed.configureTestingModule({
      imports: [CategoryBreakdownComponent],
      providers: [
        {
          provide: CurrencyService,
          useValue: {
            currencies: signal([{ code: 'USD', name: 'US Dollar', symbol: '$' }]),
            getCurrencyInfo: () => ({ code: 'USD', name: 'US Dollar', symbol: '$' }),
            convert: (amount: number) => amount,
            amountInBase: (t: Transaction) => t.amountInBaseCurrency,
            formatCurrency: (a: number, c: string) => `${c} ${a.toFixed(2)}`
          }
        },
        { provide: TranslationService, useValue: mockTranslationService },
        provideNoMotion()
      ]
    })
      .overrideComponent(CategoryBreakdownComponent, {
        remove: {
          imports: [
            SpendingChartComponent,
            AmountDisplayComponent,
            CategoryChipComponent,
            EmptyStateComponent
          ]
        },
        add: { imports: [SpendingChartStubComponent], schemas: [NO_ERRORS_SCHEMA] }
      })
      .compileComponents();

    const rendered = TestBed.createComponent(CategoryBreakdownComponent);
    rendered.componentInstance.transactions = mockTransactions;
    rendered.componentInstance.categories = mockCategories;
    rendered.detectChanges();
    return rendered;
  }

  describe('chart drill-down (real template)', () => {
    let realFixture: ComponentFixture<CategoryBreakdownComponent>;

    beforeEach(async () => {
      realFixture = await renderRealTemplate();
    });

    function innerChart(): SpendingChartStubComponent {
      const chart = realFixture.debugElement.query(By.directive(SpendingChartStubComponent))
        ?.componentInstance as SpendingChartStubComponent;
      expect(chart).withContext('app-spending-chart rendered').toBeTruthy();
      return chart;
    }

    it('should re-emit the donut activation with the active type', () => {
      const activated: { categoryId: string; type: 'expense' | 'income' }[] = [];
      realFixture.componentInstance.categoryActivated.subscribe(e => activated.push(e));

      innerChart().categoryActivated.emit('cat1');

      expect(activated).toEqual([{ categoryId: 'cat1', type: 'expense' }]);
    });

    it('should carry the income type when the toggle is on income', () => {
      const activated: { categoryId: string; type: 'expense' | 'income' }[] = [];
      realFixture.componentInstance.categoryActivated.subscribe(e => activated.push(e));

      realFixture.componentInstance.selectedType.set('income');
      realFixture.detectChanges();
      innerChart().categoryActivated.emit('cat3');

      expect(activated).toEqual([{ categoryId: 'cat3', type: 'income' }]);
    });

    it('names its Expenses / Income group', () => {
      const group = (realFixture.nativeElement as HTMLElement).querySelector('mat-button-toggle-group') as HTMLElement;

      expect(group.getAttribute('role')).toBe('radiogroup');
      expect(accessibleName(group))
        .withContext('a radio group is entered by its name, heard before the first choice')
        .toBe('transactions.type');
    });

    it('renders a tie in category id order in the panels and the donut', () => {
      realFixture.componentInstance.transactions = [
        { ...mockTransactions[0], id: 'e1', categoryId: 'cat2', amount: 100, amountInBaseCurrency: 100 },
        { ...mockTransactions[0], id: 'e2', categoryId: 'cat1', amount: 100, amountInBaseCurrency: 100 },
      ];
      realFixture.detectChanges();

      const names = Array.from((realFixture.nativeElement as HTMLElement).querySelectorAll('.category-name'))
        .map(el => (el.textContent ?? '').replace(/\s*\(\d+\)\s*$/, '').trim());
      expect(names)
        .withContext("panel order, the higher id's row arriving first")
        .toEqual(['Food & Drinks', 'Transportation']);
      expect(innerChart().categoryTotals().map(t => t.categoryId))
        .withContext("donut order, the higher id's row arriving first")
        .toEqual(['cat1', 'cat2']);
    });

    it('keeps the amount in the row when a description is far too long', () => {
      realFixture.componentInstance.transactions = [
        {
          ...mockTransactions[0],
          description:
            'Weekly grocery run at the farmers market on Ferry Building Embarcadero plus ' +
            'household supplies and a refill of the pantry staples',
        },
      ];
      const host = realFixture.nativeElement as HTMLElement;
      host.style.width = '311px';
      document.body.appendChild(host);
      realFixture.detectChanges();

      const panel = realFixture.debugElement.query(By.css('mat-expansion-panel'));
      expect(panel).withContext('a category panel rendered').not.toBeNull();
      panel.componentInstance.open();
      realFixture.detectChanges();

      const item = host.querySelector('.transaction-item') as HTMLElement;
      const amount = host.querySelector('.transaction-amount') as HTMLElement;
      expect(item).withContext('transaction row rendered').not.toBeNull();
      expect(amount.getBoundingClientRect().right)
        .withContext('amount inside its row, the host attached at a fixed 311px so no window size decides it')
        .toBeLessThanOrEqual(item.getBoundingClientRect().right + 1);

      host.remove();
    });
  });

  describe('a category the catalog lacks (real template)', () => {
    it('names its panel in the reader\'s language, translated once like a named one', async () => {
      const realFixture = await renderRealTemplate(key => `‹${key}›`);
      realFixture.componentInstance.transactions = [
        mockTransactions[0],
        { ...mockTransactions[0], id: 'orphan', categoryId: 'gone', amount: 300, amountInBaseCurrency: 300 },
      ];
      realFixture.detectChanges();

      const names = Array.from((realFixture.nativeElement as HTMLElement).querySelectorAll('.category-name'))
        .map(el => (el.textContent ?? '').replace(/\s*\(\d+\)\s*$/, '').trim());
      expect(names)
        .withContext('the stub marks what it translates, so a name translated twice reads ‹‹…››')
        .toEqual(['‹common.unknownCategory›', '‹Food & Drinks›']);
    });
  });

  describe("the empty state's sentence, in each catalog's words (real template)", () => {
    async function emptyFor(locale: SupportedLocale, type: 'expense' | 'income'): Promise<string> {
      const sentence = (await emptyStateFor(locale, type)).querySelector('app-empty-state p');
      return sentence?.textContent?.trim() ?? '';
    }

    async function emptyStateFor(locale: SupportedLocale, type: 'expense' | 'income'): Promise<HTMLElement> {
      TestBed.resetTestingModule();
      await TestBed.configureTestingModule({
        imports: [CategoryBreakdownComponent],
        providers: [
          {
            provide: CurrencyService,
            useValue: {
              currencies: signal([{ code: 'USD', name: 'US Dollar', symbol: '$' }]),
              getCurrencyInfo: () => ({ code: 'USD', name: 'US Dollar', symbol: '$' }),
              convert: (amount: number) => amount,
              amountInBase: (t: Transaction) => t.amountInBaseCurrency,
              formatCurrency: (a: number, c: string) => `${c} ${a.toFixed(2)}`
            }
          },
          {
            provide: TranslationService,
            useValue: { ...catalogTranslationStub(locale), getIntlLocale: () => INTL_LOCALES[locale] }
          },
          provideNoMotion()
        ]
      })
        .overrideComponent(CategoryBreakdownComponent, {
          remove: { imports: [SpendingChartComponent] },
          add: { imports: [SpendingChartStubComponent] }
        })
        .compileComponents();

      const rendered = TestBed.createComponent(CategoryBreakdownComponent);
      rendered.componentInstance.categories = mockCategories;
      rendered.componentInstance.transactions = [];
      rendered.componentInstance.selectedType.set(type);
      rendered.detectChanges();
      return rendered.nativeElement as HTMLElement;
    }

    const cases: readonly [SupportedLocale, 'expense' | 'income', string][] = [
      ['en', 'expense', 'No expense transactions found for this period.'],
      ['en', 'income', 'No income transactions found for this period.'],
      ['ja', 'expense', 'この期間の支出取引はありません。'],
      ['ja', 'income', 'この期間の収入取引はありません。'],
      ['tc', 'expense', '此期間沒有支出交易。'],
      ['tc', 'income', '此期間沒有收入交易。'],
    ];

    for (const [locale, type, words] of cases) {
      it(`reads "${words}" for an empty ${type} side in ${locale}`, async () => {
        expect(await emptyFor(locale, type)).toBe(words);
      });
    }

    for (const [type, title] of [['expense', 'No expenses'], ['income', 'No income']] as const) {
      it(`titles an empty ${type} side "${title}" and offers Add Transaction, through the quick-add seam`, async () => {
        const host = await emptyStateFor('en', type);
        const open = spyOn(TestBed.inject(QuickAddService), 'openAddTransaction');

        const action = host.querySelector<HTMLButtonElement>('app-empty-state button');
        expect(host.querySelector('app-empty-state h2')?.textContent?.trim()).withContext('its title').toBe(title);
        expect(action?.textContent?.replace('add', '').trim()).withContext('its words').toBe('Add Transaction');

        action?.click();

        expect(open).toHaveBeenCalledTimes(1);
      });
    }
  });

  describe("a share of the spending, in each catalog's words (real template)", () => {
    const UNDER_ONE: Record<SupportedLocale, string> = { en: '<1%', ja: '1%未満', tc: '不到 1%' };
    const FACE = "Verdana, 'DejaVu Sans', sans-serif";
    let realFixture: ComponentFixture<CategoryBreakdownComponent>;
    let host: HTMLElement;

    const expense = (id: string, categoryId: string, amount: number): Transaction => ({
      ...mockTransactions[0],
      id,
      categoryId,
      amount,
      amountInBaseCurrency: amount,
    });

    async function renderIn(locale: SupportedLocale, amounts: [number, number, number, number]): Promise<void> {
      realFixture = await renderRealTemplate(catalogTranslator(locale));
      host = realFixture.nativeElement as HTMLElement;
      host.style.display = 'block';
      host.style.fontFamily = FACE;
      document.body.appendChild(host);
      realFixture.componentInstance.transactions = [
        expense('s1', 'cat1', amounts[0]),
        expense('s2', 'cat2', amounts[1]),
        expense('s3', 'other', amounts[2]),
        expense('s4', 'idle', amounts[3]),
      ];
      realFixture.detectChanges();
    }

    afterEach(() => host?.remove());

    const rowShares = () =>
      Array.from(host.querySelectorAll('.category-percentage')).map(el => (el.textContent ?? '').trim());
    const panelShares = () =>
      Array.from(host.querySelectorAll('.stat-item:nth-child(3) .stat-value')).map(el => (el.textContent ?? '').trim());

    for (const locale of ['en', 'ja', 'tc'] as const) {
      it(`reads 100% for 99.5% of the spending, the under-one words for 0.3% and 0.2%, and 0% for nothing, in the row and the opened panel, in ${locale}`, async () => {
        await renderIn(locale, [995, 3, 2, 0]);
        const want = ['100%', UNDER_ONE[locale], UNDER_ONE[locale], '0%'];

        expect(rowShares()).withContext('the row').toEqual(want);
        expect(panelShares()).withContext("the opened panel's % of Total").toEqual(want);
      });
    }

    for (const locale of ['ja', 'tc'] as const) {
      it(`holds the under-one words on one line inside the row as the tab narrows from 360px to 280px, in ${locale}`, async () => {
        await renderIn(locale, [995, 3, 2, 0]);
        const chips = Array.from(host.querySelectorAll('.category-percentage')) as HTMLElement[];
        const under = chips.filter(chip => chip.textContent?.trim() === UNDER_ONE[locale]);
        expect(under.length).withContext('the two rows that read the under-one words').toBe(2);

        for (const width of [360, 340, 320, 300, 280]) {
          host.style.width = `${width}px`;
          for (const chip of under) {
            const header = chip.closest('mat-expansion-panel-header') as HTMLElement;
            expect(textLines(chip)).withContext(`${width}px: the words on one line`).toBe(1);
            expect(chip.scrollWidth).withContext(`${width}px: nothing of the chip cut off`).toBeLessThanOrEqual(chip.clientWidth);
            expect(chip.getBoundingClientRect().right)
              .withContext(`${width}px: the chip inside its row`)
              .toBeLessThanOrEqual(header.getBoundingClientRect().right + 0.5);
          }
        }
      });
    }
  });

  describe("an open row's four figures at a phone's width (real template)", () => {
    const FACE = "Verdana, 'DejaVu Sans', sans-serif";
    let realFixture: ComponentFixture<CategoryBreakdownComponent>;
    let host: HTMLElement;

    async function renderIn(locale: SupportedLocale): Promise<void> {
      realFixture = await renderRealTemplate(catalogTranslator(locale));
      host = realFixture.nativeElement as HTMLElement;
      host.style.display = 'block';
      host.style.fontFamily = FACE;
      document.body.appendChild(host);
    }

    afterEach(() => {
      host?.remove();
      document.documentElement.style.removeProperty('--app-font-scale');
    });

    const textBox = (element: Element) => {
      const range = document.createRange();
      range.selectNodeContents(element);
      return range.getBoundingClientRect();
    };

    for (const [tabWidth, locale, intl, scale] of [
      [240, 'en', 'en-US', '1'],
      [240, 'en', 'en-US', '1.3'],
      [240, 'tc', 'zh-TW', '1.3'],
      [326, 'en', 'en-US', '1.3'],
      [326, 'tc', 'zh-TW', '1.3'],
    ] as const) {
      it(`keeps each figure inside its own tile in a ${tabWidth}px tab, in ${locale} at text size ${scale}`, async () => {
        await renderIn(locale);
        document.documentElement.style.setProperty('--app-font-scale', scale);
        host.style.width = `${tabWidth}px`;
        const currency = TestBed.inject(CurrencyService) as unknown as { formatCurrency: (a: number, c: string) => string };
        currency.formatCurrency = (a, c) => new Intl.NumberFormat(intl, { style: 'currency', currency: c }).format(a);
        realFixture.componentInstance.transactions = [
          { ...mockTransactions[0], id: 'big1', amount: 423180.35, amountInBaseCurrency: 423180.35 },
          { ...mockTransactions[0], id: 'big2', amount: 423180.35, amountInBaseCurrency: 423180.35 },
        ];
        realFixture.detectChanges();
        realFixture.debugElement.query(By.css('mat-expansion-panel')).componentInstance.open();
        realFixture.detectChanges();

        const details = host.querySelector('.category-details') as HTMLElement;
        expect(Math.round(details.getBoundingClientRect().width))
          .withContext("the open panel's details, inside its body's padding")
          .toBe(tabWidth - 24);
        const items = Array.from(host.querySelectorAll('.stat-item')) as HTMLElement[];
        expect(items.length).withContext('the four figures').toBe(4);
        for (const item of items) {
          const value = item.querySelector('.stat-value') as HTMLElement;
          const label = value.textContent?.trim();
          const tile = item.getBoundingClientRect();
          const text = textBox(value);
          expect(text.left).withContext(`${label}: starts inside its tile`).toBeGreaterThanOrEqual(tile.left - 0.5);
          expect(text.right).withContext(`${label}: ends inside its tile`).toBeLessThanOrEqual(tile.right + 0.5);
        }
        const panel = host.querySelector('mat-expansion-panel') as HTMLElement;
        expect(panel.scrollWidth).withContext('nothing in the open panel runs past its edge').toBeLessThanOrEqual(panel.clientWidth);
      });
    }
  });

  describe("a row's four figures in a 232px tab, a 320px window's, at Extra large set through the app's own service (#673, real template)", () => {
    const FACE = "Verdana, 'DejaVu Sans', sans-serif";
    let realFixture: ComponentFixture<CategoryBreakdownComponent>;
    let host: HTMLElement;

    afterEach(() => host?.remove());

    const textBox = (element: Element): DOMRect => {
      const range = document.createRange();
      range.selectNodeContents(element);
      return range.getBoundingClientRect();
    };

    for (const locale of ['en', 'ja', 'tc'] as const) {
      it(`shows nothing of a collapsed panel's figures, which the overflow probe reads as cut downward, and each whole inside its tile once the panel opens, in ${locale}`, async () => {
        realFixture = await renderRealTemplate(catalogTranslator(locale));
        host = realFixture.nativeElement as HTMLElement;
        host.style.display = 'block';
        host.style.width = '232px';
        host.style.fontFamily = FACE;
        document.body.appendChild(host);
        atExtraLarge(realFixture);
        realFixture.componentInstance.transactions = [
          { ...mockTransactions[0], id: 'g1', amount: 423180.35, amountInBaseCurrency: 423180.35 },
          { ...mockTransactions[0], id: 'g2', amount: 423180.35, amountInBaseCurrency: 423180.35 },
        ];
        realFixture.detectChanges();

        const values = (): HTMLElement[] => Array.from(host.querySelectorAll<HTMLElement>('.stat-item .stat-value'));
        const body = host.querySelector('.mat-expansion-panel-content') as HTMLElement;
        expect(values().length).withContext('the four figures, rendered while the panel is shut').toBe(4);
        for (const value of values()) {
          const name = value.textContent?.trim();
          expect(textBox(value).bottom)
            .withContext(`${name}: its text reaches below the shut panel's body, what the probe names`)
            .toBeGreaterThan(body.getBoundingClientRect().bottom);
          expect(value.checkVisibility({ visibilityProperty: true }))
            .withContext(`${name}: shown while its panel is shut`)
            .toBeFalse();
        }

        realFixture.debugElement.query(By.css('mat-expansion-panel')).componentInstance.open();
        realFixture.detectChanges();
        settleAnimations(document);

        const open = body.getBoundingClientRect();
        for (const value of values()) {
          const name = value.textContent?.trim();
          const tile = (value.closest('.stat-item') as HTMLElement).getBoundingClientRect();
          const text = textBox(value);
          expect(value.checkVisibility({ visibilityProperty: true })).withContext(`${name}: shown once its panel is open`).toBeTrue();
          expect(text.left).withContext(`${name}: starts inside its tile`).toBeGreaterThanOrEqual(tile.left - 0.5);
          expect(text.right).withContext(`${name}: ends inside its tile`).toBeLessThanOrEqual(tile.right + 0.5);
          expect(text.top).withContext(`${name}: its top inside its tile`).toBeGreaterThanOrEqual(tile.top - 0.5);
          expect(text.bottom).withContext(`${name}: its foot inside its tile`).toBeLessThanOrEqual(tile.bottom + 0.5);
          expect(text.bottom).withContext(`${name}: its foot inside the open panel's body`).toBeLessThanOrEqual(open.bottom + 0.5);
          expect(value.scrollWidth).withContext(`${name}: nothing of it to scroll sideways`).toBeLessThanOrEqual(value.clientWidth);
        }
        const panel = host.querySelector('mat-expansion-panel') as HTMLElement;
        expect(panel.scrollWidth).withContext('nothing in the open panel runs past its edge').toBeLessThanOrEqual(panel.clientWidth);
      });
    }
  });

  describe("an open row's four labels at a phone's width, in each catalog's words (real template)", () => {
    const FACE = "Verdana, 'DejaVu Sans', sans-serif";
    let realFixture: ComponentFixture<CategoryBreakdownComponent>;
    let host: HTMLElement;

    /**
     * Renders a category of two transactions in `locale`'s words at text size
     * `scale` in a tab `tabWidth` wide, and opens its panel: 232 at a 320px
     * window and 287 at 375, as the second reading measured them, and 326 at
     * 414. The open panel's details are 24px narrower, inside its body's
     * padding. The face is pinned as docs/testing.md *Karma serves no fonts*
     * says. Answers the four tiles.
     */
    async function openIn(tabWidth: number, locale: SupportedLocale, scale: string): Promise<HTMLElement[]> {
      realFixture = await renderRealTemplate(catalogTranslator(locale));
      host = realFixture.nativeElement as HTMLElement;
      host.style.display = 'block';
      host.style.width = `${tabWidth}px`;
      host.style.fontFamily = FACE;
      document.body.appendChild(host);
      document.documentElement.style.setProperty('--app-font-scale', scale);
      realFixture.componentInstance.transactions = [
        { ...mockTransactions[0], id: 'g1', amount: 423180.35, amountInBaseCurrency: 423180.35 },
        { ...mockTransactions[0], id: 'g2', amount: 423180.35, amountInBaseCurrency: 423180.35 },
      ];
      realFixture.detectChanges();
      realFixture.debugElement.query(By.css('mat-expansion-panel')).componentInstance.open();
      realFixture.detectChanges();
      const details = host.querySelector('.category-details') as HTMLElement;
      expect(Math.round(details.getBoundingClientRect().width)).withContext("the open panel's details").toBe(tabWidth - 24);
      return Array.from(host.querySelectorAll('.stat-item')) as HTMLElement[];
    }

    afterEach(() => {
      host?.remove();
      document.documentElement.style.removeProperty('--app-font-scale');
    });

    /** The text box of each word of `element`'s text, a word broken by a line giving more than one line. */
    function wordsOf(element: Element): { word: string; lines: number; right: number }[] {
      const text = Array.from(element.childNodes).find(node => node.nodeType === Node.TEXT_NODE) as Text;
      return Array.from(text.data.matchAll(/\S+/g)).map(match => {
        const range = document.createRange();
        range.setStart(text, match.index);
        range.setEnd(text, match.index + match[0].length);
        const rects = Array.from(range.getClientRects()).filter(rect => rect.width > 0);
        return {
          word: match[0],
          lines: new Set(rects.map(rect => Math.round(rect.top))).size,
          right: Math.max(...rects.map(rect => rect.right)),
        };
      });
    }

    /** Fails unless each tile's label keeps its words whole and inside the tile, and the grid has nothing to scroll. */
    function expectLabelsInside(items: HTMLElement[]): void {
      expect(items.length).withContext('the four figures').toBe(4);
      for (const item of items) {
        const label = item.querySelector('.stat-label') as HTMLElement;
        const name = label.textContent?.trim();
        const tile = item.getBoundingClientRect();
        for (const { word, lines, right } of wordsOf(label)) {
          expect(lines).withContext(`${name}: "${word}" whole on one line`).toBe(1);
          expect(right).withContext(`${name}: "${word}" ends inside its tile`).toBeLessThanOrEqual(tile.right + 0.5);
        }
      }
      const grid = items[0].parentElement as HTMLElement;
      expect(grid.scrollWidth).withContext('the grid has nothing to scroll sideways').toBeLessThanOrEqual(grid.clientWidth);
    }

    for (const [tabWidth, viewport, locale, scale] of [
      [232, 320, 'en', '1'],
      [232, 320, 'en', '1.3'],
      [232, 320, 'ja', '1.3'],
      [232, 320, 'tc', '1.3'],
      [287, 375, 'en', '1.3'],
    ] as const) {
      it(`keeps each label's words whole inside its tile in a ${tabWidth}px tab (a ${viewport}px window), in ${locale} at text size ${scale}`, async () => {
        expectLabelsInside(await openIn(tabWidth, locale, scale));
      });
    }

    it("sets the share and the count one under the other, each the grid's width, in a 287px tab (a 375px window) in en at text size 1, where two would fit", async () => {
      const items = await openIn(287, 'en', '1');
      expectLabelsInside(items);
      const grid = (items[0].parentElement as HTMLElement).getBoundingClientRect();
      const [share, count] = items.filter(item => !item.classList.contains('amount-stat')).map(item => item.getBoundingClientRect());
      expect(count.top).withContext('the count under the share').toBeGreaterThanOrEqual(share.bottom);
      expect(Math.round(share.width)).withContext("the share the grid's width").toBe(Math.round(grid.width));
      expect(Math.round(count.width)).withContext("the count the grid's width").toBe(Math.round(grid.width));
    });

    it('keeps the share and the count side by side, each label inside its tile, in a 326px tab (a 414px window) in en at text size 1.3', async () => {
      const items = await openIn(326, 'en', '1.3');
      expectLabelsInside(items);
      const [share, count] = items.filter(item => !item.classList.contains('amount-stat')).map(item => item.getBoundingClientRect());
      expect(Math.round(count.top)).withContext("the count on the share's row").toBe(Math.round(share.top));
      expect(count.left).withContext('the count after the share').toBeGreaterThanOrEqual(share.right);
    });
  });

  describe("a row's header at a phone's width (real template)", () => {
    const FACE = "Verdana, 'DejaVu Sans', sans-serif";
    let realFixture: ComponentFixture<CategoryBreakdownComponent>;
    let host: HTMLElement;

    beforeEach(async () => {
      realFixture = await renderRealTemplate();
      host = realFixture.nativeElement as HTMLElement;
      host.style.display = 'block';
      host.style.fontFamily = FACE;
      for (const token of [
        '--mat-sys-body-large-font',
        '--mat-sys-body-small-font',
        '--mat-sys-label-large-font',
        '--mat-sys-title-medium-font',
      ]) {
        host.style.setProperty(token, FACE);
      }
      document.body.appendChild(host);
    });

    afterEach(() => {
      host.remove();
      document.documentElement.style.removeProperty('--app-font-scale');
    });

    for (const [width, scale] of [[240, '1'], [295, '1'], [240, '1.3']] as const) {
      it(`keeps a long name and its count clear of the share chip, and the chip whole, in a ${width}px tab at text size ${scale}`, () => {
        document.documentElement.style.setProperty('--app-font-scale', scale);
        host.style.width = `${width}px`;
        realFixture.componentInstance.categories = [
          ...mockCategories,
          { ...mockCategories[0], id: 'games', name: 'Board games & tabletop', isDefault: false },
          { ...mockCategories[0], id: 'subs', name: 'サブスクリプション', isDefault: false },
        ];
        realFixture.componentInstance.transactions = [
          { ...mockTransactions[0], id: 'g1', categoryId: 'games', amount: 40, amountInBaseCurrency: 40 },
          { ...mockTransactions[0], id: 'g2', categoryId: 'games', amount: 20, amountInBaseCurrency: 20 },
          { ...mockTransactions[0], id: 's1', categoryId: 'subs', amount: 15, amountInBaseCurrency: 15 },
          { ...mockTransactions[0], id: 's2', categoryId: 'subs', amount: 9, amountInBaseCurrency: 9 },
          { ...mockTransactions[0], id: 'f1', categoryId: 'cat1', amount: 300, amountInBaseCurrency: 300 },
        ];
        realFixture.detectChanges();

        const headers = Array.from(host.querySelectorAll('mat-expansion-panel-header')) as HTMLElement[];
        expect(headers.length).withContext('one header a category').toBe(3);
        for (const header of headers) {
          const name = header.querySelector('.category-name') as HTMLElement;
          const label = name.textContent?.trim();
          const content = header.querySelector('.mat-content') as HTMLElement;
          const chip = header.querySelector('.category-percentage') as HTMLElement;
          const nameBox = name.getBoundingClientRect();
          const countBox = (header.querySelector('.category-count') as HTMLElement).getBoundingClientRect();
          const chipBox = chip.getBoundingClientRect();

          expect(Math.max(nameBox.right, countBox.right))
            .withContext(`${label}: the name and its count end before the chip`)
            .toBeLessThanOrEqual(chipBox.left + 0.5);
          expect(chip.scrollWidth).withContext(`${label}: the chip holds its figure`).toBeLessThanOrEqual(chip.clientWidth);
          expect(content.scrollWidth)
            .withContext(`${label}: nothing in the header runs past its edge`)
            .toBeLessThanOrEqual(content.clientWidth);
        }
      });
    }
  });

  describe("a row's header and its name, closed in a 232 or 326px tab in each catalog's words and under the rules from 768px, open at the height its name needs and never under 64px (real template, with the real chip)", () => {
    const FACE = "Verdana, 'DejaVu Sans', sans-serif";
    const WIDE = 'min-width: 768px';
    const LONG = 'Board games, puzzles & tabletop';
    const NARROWEST_TAB_PX = 160;
    let realFixture: ComponentFixture<CategoryBreakdownComponent>;
    let host: HTMLElement;

    /**
     * The names of the second reading's month that wrapped at 320 and text
     * size 1.3, by their catalog keys so each locale reads its own words; a
     * custom name longer than that reading's Board games & tabletop, which in
     * a 326px tab at text size 1 ran only 3px past its line in Verdana and
     * could keep one line in another face, so that every case has a name that
     * wraps; and a custom Tea, short enough to keep one line at every width
     * and size here. Listed largest total first, so Tea's panel is the last.
     */
    const NAMES = [
      'categoryNames.bills',
      'categoryNames.subscriptions',
      'categoryNames.taxiAndRideShare',
      'categoryNames.homeAndGarden',
      'categoryNames.health',
      'categoryNames.moviesAndShows',
      'categoryNames.booksAndSupplies',
      'categoryNames.groceries',
      LONG,
      'Tea',
    ];

    /**
     * Renders a category of one transaction for each of NAMES in `locale`'s
     * words at text size `scale`, in a tab `tabWidth` wide: 232 at a 320px
     * window and 326 at 414, as the second reading measured them. The chip is
     * the real one, its 40px tile setting a one-line row's height; the face is
     * pinned as docs/testing.md *Karma serves no fonts* says. Fails unless
     * each panel, in NAMES order, shows its name in `locale`'s words: the stub
     * answers a key its catalog lacks with the key, which would be measured in
     * their place. Answers the panels, every one closed.
     */
    async function layOut(tabWidth: number, locale: SupportedLocale, scale: string): Promise<HTMLElement[]> {
      TestBed.resetTestingModule();
      await TestBed.configureTestingModule({
        imports: [CategoryBreakdownComponent],
        providers: [
          {
            provide: CurrencyService,
            useValue: {
              currencies: signal([{ code: 'USD', name: 'US Dollar', symbol: '$' }]),
              getCurrencyInfo: () => ({ code: 'USD', name: 'US Dollar', symbol: '$' }),
              convert: (amount: number) => amount,
              amountInBase: (t: Transaction) => t.amountInBaseCurrency,
              formatCurrency: (a: number, c: string) => `${c} ${a.toFixed(2)}`
            }
          },
          {
            provide: TranslationService,
            useValue: { ...catalogTranslationStub(locale), getIntlLocale: () => INTL_LOCALES[locale] }
          },
          provideNoMotion()
        ]
      })
        .overrideComponent(CategoryBreakdownComponent, {
          remove: { imports: [SpendingChartComponent] },
          add: { imports: [SpendingChartStubComponent] }
        })
        .compileComponents();

      realFixture = TestBed.createComponent(CategoryBreakdownComponent);
      host = realFixture.nativeElement as HTMLElement;
      host.style.display = 'block';
      host.style.width = `${tabWidth}px`;
      host.style.fontFamily = FACE;
      for (const token of [
        '--mat-sys-body-large-font',
        '--mat-sys-body-small-font',
        '--mat-sys-label-large-font',
        '--mat-sys-title-medium-font',
      ]) {
        host.style.setProperty(token, FACE);
      }
      document.body.appendChild(host);
      document.documentElement.style.setProperty('--app-font-scale', scale);
      realFixture.componentInstance.categories = NAMES.map((name, i) => ({ ...mockCategories[0], id: `c${i}`, name, isDefault: false }));
      realFixture.componentInstance.transactions = NAMES.map((_, i) => ({
        ...mockTransactions[0],
        id: `t${i}`,
        categoryId: `c${i}`,
        amount: 200 - i,
        amountInBaseCurrency: 200 - i,
      }));
      realFixture.detectChanges();
      const panels = Array.from(host.querySelectorAll('mat-expansion-panel')) as HTMLElement[];
      expect(panels.length).withContext('one panel a category').toBe(NAMES.length);
      const words = catalogTranslator(locale, { strict: true });
      NAMES.forEach((key, i) => {
        const shown = key.startsWith('categoryNames.') ? words(key) : key;
        expect(nameOf(panels[i]).textContent?.trim()).withContext(`${locale}: ${key} in its words`).toBe(`${shown} (1)`);
      });
      return panels;
    }

    afterEach(() => {
      host?.remove();
      document.documentElement.style.removeProperty('--app-font-scale');
    });

    /**
     * An entry of NAMES that wraps in a 232px tab at text size 1.3, for each
     * language an open row is read in: the long custom name in en, and in ja
     * the catalog's own サブスクリプション, since a custom name is data and
     * reads the same in every language.
     */
    const WRAPPING = [['en', LONG], ['ja', 'categoryNames.subscriptions']] as const;

    const headerOf = (panel: HTMLElement) => panel.querySelector('mat-expansion-panel-header') as HTMLElement;
    const nameOf = (panel: HTMLElement) => panel.querySelector('.category-name') as HTMLElement;
    const heightOf = (element: HTMLElement) => element.getBoundingClientRect().height;

    /**
     * Opens `panel`, one of `panels`, which closes whichever of them was open
     * (the accordion keeps one), and fails unless its header then says so.
     */
    function openRow(panels: HTMLElement[], panel: HTMLElement): void {
      realFixture.debugElement.queryAll(By.css('mat-expansion-panel'))[panels.indexOf(panel)].componentInstance.open();
      realFixture.detectChanges();
      expect(headerOf(panel).getAttribute('aria-expanded')).withContext(`${nameOf(panel).textContent?.trim()}: open`).toBe('true');
    }

    /**
     * The px a header adds to the height of its name's lines: its own padding
     * above and below, and the name's margin above and below, as computed.
     */
    function roomAround(panel: HTMLElement): number {
      const header = getComputedStyle(headerOf(panel));
      const name = getComputedStyle(nameOf(panel));
      return [header.paddingTop, header.paddingBottom, name.marginTop, name.marginBottom].reduce((sum, px) => sum + parseFloat(px), 0);
    }

    /**
     * Opens each row in turn and fails unless its header is then its name's
     * lines and `room` px above and below them, or 64px where those are less,
     * `room` being half of what the header's padding and the name's margin
     * come to as computed.
     */
    function expectEachOpenRowTheHeightItsNameNeeds(panels: HTMLElement[], room: number): void {
      for (const panel of panels) {
        openRow(panels, panel);
        const label = `${nameOf(panel).textContent?.trim()}, open`;
        expect(roomAround(panel))
          .withContext(`${label}: the header's padding and the name's margin, above and below together, px`)
          .toBe(2 * room);
        expect(heightOf(headerOf(panel)))
          .withContext(`${label}: the header its name's lines and ${room}px above and below them, or 64px`)
          .toBeCloseTo(Math.max(64, heightOf(nameOf(panel)) + roomAround(panel)), 0);
      }
    }

    /**
     * Lays the tab out as `layOut` does and answers its panels with the one
     * that shows `key`, an entry of NAMES, its name wrapped. Whether a name
     * wraps in a tab is the face's to say, and the Linux runner's face is
     * narrower than the one pinned here, so where the name keeps one line the
     * tab is narrowed 8px at a time until it breaks. Fails unless it does.
     */
    async function layOutWrapped(
      tabWidth: number,
      locale: SupportedLocale,
      scale: string,
      key = LONG
    ): Promise<{ panels: HTMLElement[]; row: HTMLElement }> {
      const panels = await layOut(tabWidth, locale, scale);
      const row = panels[NAMES.indexOf(key)];
      let width = tabWidth;
      while (textLines(nameOf(row)) < 2 && width - 8 >= NARROWEST_TAB_PX) {
        width -= 8;
        host.style.width = `${width}px`;
      }
      expect(textLines(nameOf(row)))
        .withContext(`${nameOf(row).textContent?.trim()}: the lines of its name in a ${width}px tab`)
        .toBeGreaterThan(1);
      return { panels, row };
    }

    /** The attribute emulated encapsulation writes on the breakdown's own nodes and into its selectors. */
    const scopeOf = (panels: HTMLElement[]) =>
      Array.from(nameOf(panels[0]).attributes).find(attribute => attribute.name.startsWith('_ngcontent'))?.name;

    /** Where `sheet` stands among the page's sheets, a later one winning a tie of weight; -1 for none. */
    const placeOf = (sheet: CSSStyleSheet | null) => Array.from(document.styleSheets).indexOf(sheet as CSSStyleSheet);

    /**
     * Runs `fn` with `rules` written again in a sheet of their own at the end
     * of `<head>`, after every component's sheet and outside any media query,
     * and hands it that sheet. Each rule keeps its selector, so its weight,
     * and gains the later place: a rule from 768px is then in force in Karma's
     * 756px window through the cascade, where `underRule` lays it inline,
     * above every selector, and a rule that still loses to an earlier one
     * loses by weight. Fails unless the copy stands after the sheet each rule
     * came from.
     */
    async function writtenLast(rules: readonly CSSStyleRule[], fn: (copy: CSSStyleSheet) => unknown): Promise<void> {
      const style = document.createElement('style');
      style.textContent = rules.map(rule => rule.cssText).join('\n');
      document.head.append(style);
      try {
        const copy = style.sheet as CSSStyleSheet;
        expect(copy.cssRules.length).withContext('the rules written again').toBe(rules.length);
        for (const rule of rules) {
          expect(placeOf(copy))
            .withContext(`${rule.selectorText}: the copy's sheet against the one it came from`)
            .toBeGreaterThan(placeOf(rule.parentStyleSheet));
        }
        await fn(copy);
      } finally {
        style.remove();
      }
    }

    /**
     * Fails unless some row's name wraps and some row's keeps one line, and
     * each closed panel holds its name and its count whole inside its header
     * and inside the panel, the share bar 4 to 7px above the panel's foot
     * under both, the two ending before the % chip, and its header is the
     * name's lines with `room` px above and below them, or `floor` px where
     * those are less: a name on one line keeps the row its 40px tile sets.
     */
    function expectEachClosedRowHoldsItsName(panels: HTMLElement[], floor: number, room: number): void {
      expect(panels.some(panel => textLines(nameOf(panel)) > 1)).withContext('a row whose name wraps').toBeTrue();
      expect(panels.some(panel => textLines(nameOf(panel)) === 1)).withContext('a row whose name keeps one line').toBeTrue();
      for (const panel of panels) {
        const header = headerOf(panel);
        const name = nameOf(panel);
        const label = `${name.textContent?.trim()} on ${textLines(name)} lines`;
        const box = panel.getBoundingClientRect();
        const headerBox = header.getBoundingClientRect();
        const nameBox = name.getBoundingClientRect();
        const countBox = (name.querySelector('.category-count') as HTMLElement).getBoundingClientRect();
        const bar = (header.querySelector('.row-bar') as HTMLElement).getBoundingClientRect();
        const chip = (header.querySelector('.category-percentage') as HTMLElement).getBoundingClientRect();

        expect(header.getAttribute('aria-expanded')).withContext(`${label}: closed`).toBe('false');
        expect(box.bottom - bar.bottom).withContext(`${label}: the share bar's foot 4px above the panel's`).toBeCloseTo(4, 0);
        expect(box.bottom - bar.top).withContext(`${label}: the share bar's top 7px above the panel's foot`).toBeCloseTo(7, 0);
        for (const [part, rect] of [['name', nameBox], ['count', countBox]] as const) {
          for (const [frame, frameBox] of [['header', headerBox], ['panel', box]] as const) {
            expect(rect.top).withContext(`${label}: its ${part} starts inside the ${frame}`).toBeGreaterThanOrEqual(frameBox.top - 0.5);
            expect(rect.bottom).withContext(`${label}: its ${part} ends inside the ${frame}`).toBeLessThanOrEqual(frameBox.bottom + 0.5);
          }
          expect(rect.bottom).withContext(`${label}: its ${part} above the share bar`).toBeLessThanOrEqual(bar.top + 0.5);
          expect(rect.right).withContext(`${label}: its ${part} ends before the % chip`).toBeLessThanOrEqual(chip.left + 0.5);
        }
        expect(headerBox.height)
          .withContext(`${label}: the header its name's lines and ${room}px above and below them, or ${floor}px`)
          .toBeCloseTo(Math.max(floor, nameBox.height + 2 * room), 0);
      }
    }

    for (const [tabWidth, viewport] of [[232, 320], [326, 414]] as const) {
      for (const locale of ['en', 'ja', 'tc'] as const) {
        for (const scale of ['1', '1.3']) {
          it(`holds each closed row's name and count inside its header and above the share bar 4px from its foot, a wrapped name's header its lines and 8px above and below them, a one-line row 48px, in a ${tabWidth}px tab (a ${viewport}px window), in ${locale} at text size ${scale}`, async () => {
            expectEachClosedRowHoldsItsName(await layOut(tabWidth, locale, scale), 48, 8);
          });
        }
      }
    }

    for (const [tabWidth, scale] of [[232, '1.3'], [326, '1']] as const) {
      it(`an open row's header is the height its name needs and never under 64px in a ${tabWidth}px tab, in en at text size ${scale}`, async () => {
        const panels = await layOut(tabWidth, 'en', scale);
        const tea = panels[panels.length - 1];
        expect(nameOf(tea).textContent?.trim()).withContext('the last panel').toBe('Tea (1)');

        expectEachOpenRowTheHeightItsNameNeeds(panels, 8);
        expect(heightOf(headerOf(tea))).withContext("a one-line name's open header").toBeCloseTo(64, 0);
      });
    }

    it("cuts nothing of an open row's wrapped name above its header or below it, in a 232px tab in en at text size 1.3", async () => {
      const { panels, row } = await layOutWrapped(232, 'en', '1.3');
      openRow(panels, row);
      const header = headerOf(row).getBoundingClientRect();
      const name = nameOf(row).getBoundingClientRect();

      expect(name.top).withContext("the name's top against its open header's").toBeGreaterThanOrEqual(header.top - 0.5);
      expect(name.bottom).withContext("the name's foot against its open header's").toBeLessThanOrEqual(header.bottom + 0.5);
      expect(name.top)
        .withContext("the name's top against the panel's, which cuts what passes it")
        .toBeGreaterThanOrEqual(row.getBoundingClientRect().top - 0.5);
    });

    for (const [locale, key] of WRAPPING) {
      it(`holds an open row's name and its count inside its header and above the share bar, under each name that wraps, in a 232px tab in ${locale} at text size 1.3`, async () => {
        const { panels, row } = await layOutWrapped(232, locale, '1.3', key);
        const wrapped = panels.filter(panel => textLines(nameOf(panel)) > 1);
        expect(wrapped.includes(row)).withContext(`${nameOf(row).textContent?.trim()} among the rows whose names wrap`).toBeTrue();

        for (const panel of wrapped) {
          openRow(panels, panel);
          const label = `${nameOf(panel).textContent?.trim()}, open`;
          const header = headerOf(panel).getBoundingClientRect();
          const nameBox = nameOf(panel).getBoundingClientRect();
          const countBox = (nameOf(panel).querySelector('.category-count') as HTMLElement).getBoundingClientRect();
          const bar = (headerOf(panel).querySelector('.row-bar') as HTMLElement).getBoundingClientRect();

          expect(header.bottom - bar.bottom).withContext(`${label}: the share bar's foot 4px above the header's`).toBeCloseTo(4, 0);
          for (const [part, rect] of [['name', nameBox], ['count', countBox]] as const) {
            expect(rect.top).withContext(`${label}: its ${part} starts inside the header`).toBeGreaterThanOrEqual(header.top - 0.5);
            expect(rect.bottom).withContext(`${label}: its ${part} ends above the share bar`).toBeLessThanOrEqual(bar.top + 0.5);
          }
        }
      });
    }

    for (const [locale, key] of WRAPPING) {
      it(`opening a row whose name wraps leaves its header no shorter than it was closed, in a 232px tab in ${locale} at text size 1.3`, async () => {
        const { panels, row } = await layOutWrapped(232, locale, '1.3', key);
        const wrapped = panels.filter(panel => textLines(nameOf(panel)) > 1);
        expect(wrapped.includes(row)).withContext(`${nameOf(row).textContent?.trim()} among the rows whose names wrap`).toBeTrue();

        for (const panel of wrapped) {
          const closed = heightOf(headerOf(panel));
          openRow(panels, panel);
          expect(heightOf(headerOf(panel)))
            .withContext(`${nameOf(panel).textContent?.trim()}: its open header against the ${closed}px it had closed`)
            .toBeGreaterThanOrEqual(closed - 0.5);
        }
      });
    }

    it("takes an open header's height from the breakdown's own rule by its weight, not its place: with Material's expanded height written again after it, a wrapped name's open header is still the height the name needs, in a 232px tab in en at text size 1.3", async () => {
      const { panels, row } = await layOutWrapped(232, 'en', '1.3');
      const heightRules = (selector: string) =>
        styleRules()
          .filter(({ media, rule }) => media === null && rule.selectorText === selector && rule.style.height !== '')
          .map(({ rule }) => rule);
      const own = heightRules(`.categories-accordion[${scopeOf(panels)}] .mat-expansion-panel-header`);
      const material = heightRules('.mat-expansion-panel-header.mat-expanded');
      expectOneRule(own);
      expectOneRule(material);
      expect(own[0]?.style.height).withContext("the breakdown's height for a header, closed or open").toBe('auto');
      expect(material[0]?.style.height).withContext("Material's height for an open header").toContain('64px');
      openRow(panels, row);

      await writtenLast(material.slice(0, 1), copy => {
        expect(placeOf(copy))
          .withContext("Material's rule written again, against the breakdown's own sheet")
          .toBeGreaterThan(placeOf(own[0]?.parentStyleSheet ?? null));
        expect(headerOf(row).computedStyleMap().get('height')?.toString()).withContext("the open header's computed height").toBe('auto');
        expect(heightOf(headerOf(row)))
          .withContext("the open header against its name's lines and what stands around them")
          .toBeCloseTo(heightOf(nameOf(row)) + roomAround(row), 0);
        expect(heightOf(headerOf(row))).withContext("the open header against Material's 64px").toBeGreaterThan(64);
      });
    });

    it("holds each closed name above the bar, a wrapped name's header its lines and 12px above and below them and a one-line row at 56px under the rules from 768px, laid on the nodes, in a 326px tab in en at text size 1.3", async () => {
      const panels = await layOut(326, 'en', '1.3');
      const scope = Array.from(nameOf(panels[0]).attributes).find(attribute => attribute.name.startsWith('_ngcontent'))?.name;
      const headerRules = rulesUnder(WIDE, text => text.includes(`.categories-accordion[${scope}] .mat-expansion-panel-header`));
      const nameRules = rulesUnder(WIDE, text => text === `.category-name[${scope}]`);
      expectOneRule(headerRules);
      expectOneRule(nameRules);

      await underRule(headerRules[0], panels.map(headerOf), 'the header rule from 768px', () =>
        underRule(nameRules[0], panels.map(nameOf), 'the name rule from 768px', () => expectEachClosedRowHoldsItsName(panels, 56, 12))
      );
    });

    it("keeps an open one-line row at 64px over the closed row's 56px and grows a wrapped name's open header to its lines and 12px above and below them under the rules from 768px, written after the breakdown's own, in a 326px tab in en at text size 1.3", async () => {
      const { panels, row } = await layOutWrapped(326, 'en', '1.3');
      const tea = panels[panels.length - 1];
      expect(nameOf(tea).textContent?.trim()).withContext('the last panel').toBe('Tea (1)');
      const headerRules = rulesUnder(WIDE, text => text.includes(`.categories-accordion[${scopeOf(panels)}] .mat-expansion-panel-header`));
      const nameRules = rulesUnder(WIDE, text => text === `.category-name[${scopeOf(panels)}]`);
      expectOneRule(headerRules);
      expectOneRule(nameRules);

      await writtenLast([headerRules[0], nameRules[0]], () => {
        expect(textLines(nameOf(tea))).withContext("Tea's lines under the rules from 768px").toBe(1);
        expect(textLines(nameOf(row))).withContext(`${LONG}'s lines under the rules from 768px`).toBeGreaterThan(1);
        expect(getComputedStyle(headerOf(tea)).minHeight).withContext("a closed header's floor from 768px").toBe('56px');
        expect(heightOf(headerOf(tea))).withContext("a one-line name's closed header").toBeCloseTo(56, 0);

        expectEachOpenRowTheHeightItsNameNeeds(panels, 12);
        expect(getComputedStyle(headerOf(tea)).minHeight).withContext("an open header's floor from 768px").toBe('64px');
        expect(heightOf(headerOf(tea))).withContext("a one-line name's open header").toBeCloseTo(64, 0);
        openRow(panels, row);
        expect(heightOf(headerOf(row))).withContext("a wrapped name's open header against 64px").toBeGreaterThan(64);
      });
    });
  });

  describe('its headings (real template, with the real donut)', () => {
    let realFixture: ComponentFixture<CategoryBreakdownComponent>;
    const outline = () => headingOutline(realFixture.nativeElement);

    beforeEach(async () => {
      TestBed.resetTestingModule();
      await TestBed.configureTestingModule({
        imports: [CategoryBreakdownComponent],
        providers: [
          provideAppCharts(),
          {
            provide: CurrencyService,
            useValue: {
              currencies: signal([{ code: 'USD', name: 'US Dollar', symbol: '$' }]),
              getCurrencyInfo: () => ({ code: 'USD', name: 'US Dollar', symbol: '$' }),
              convert: (amount: number) => amount,
              amountInBase: (t: Transaction) => t.amountInBaseCurrency,
              formatCurrency: (a: number, c: string) => `${c} ${a.toFixed(2)}`
            }
          },
          { provide: TranslationService, useValue: { t: (key: string) => key, currentLocale: signal('en') } },
          {
            provide: AuthService,
            useValue: {
              currentUser: signal({
                preferences: { baseCurrency: 'USD', theme: 'light', language: 'en', dateFormat: 'MM/DD/YYYY' }
              })
            }
          },
          provideNoMotion()
        ]
      }).compileComponents();

      realFixture = TestBed.createComponent(CategoryBreakdownComponent);
      realFixture.componentInstance.categories = mockCategories;
    });

    afterEach(() => realFixture.destroy());

    it("heads the empty state one level under the page's own heading", () => {
      realFixture.componentInstance.transactions = [];
      realFixture.detectChanges();

      expect(outline()).toEqual(['h2 reports.noExpenses']);
    });

    it("heads each panel's recent transactions one level under the donut's title", () => {
      realFixture.componentInstance.transactions = mockTransactions;
      realFixture.detectChanges();

      expect(outline()).toEqual([
        'h2 dashboard.spendingByCategory',
        'h3 reports.recentTransactions',
        'h3 reports.recentTransactions'
      ]);
    });
  });

  describe('colours, as painted (real template)', () => {
    const THEMES = ['light', 'dark'] as const;
    let realFixture: ComponentFixture<CategoryBreakdownComponent>;
    const part = (selector: string) =>
      (realFixture.nativeElement as HTMLElement).querySelector(selector) as HTMLElement;

    beforeEach(async () => {
      realFixture = await renderRealTemplate();
      (realFixture.nativeElement as HTMLElement).style.backgroundColor = 'var(--surface-card)';
    });

    it('paints the count beside a category name in --text-muted at AA or better on its panel, in both themes', () => {
      for (const theme of THEMES) {
        withTheme(theme, () => {
          expectPainted(part('.category-count'), '--text-muted', `${theme} count`);
        });
      }
    });

    it('paints the total label on the page, and the name and share on each panel, in the text tokens, in both themes', () => {
      for (const theme of THEMES) {
        withTheme(theme, () => {
          expectPainted(part('.total-label'), '--text-muted', `${theme} total label`);
          expectPainted(part('.category-name'), '--text-primary', `${theme} name`);
          expectPainted(part('.category-percentage'), '--text-muted', `${theme} share`);
          expect(getComputedStyle(part('.category-amount')).color)
            .withContext(`${theme} amount`)
            .toBe(tokenValue('--text-primary'));
        });
      }
    });

    it('paints the stats and recent transactions of an open panel in the text tokens on their tiles, in both themes', () => {
      realFixture.debugElement.query(By.css('mat-expansion-panel')).componentInstance.open();
      realFixture.detectChanges();

      for (const theme of THEMES) {
        withTheme(theme, () => {
          expectPainted(part('.stat-label'), '--text-muted', `${theme} stat label`);
          expectPainted(part('.stat-value'), '--text-primary', `${theme} stat value`);
          expectPainted(part('.section-title'), '--text-muted', `${theme} section title`);
          expectPainted(part('.transaction-description'), '--text-primary', `${theme} description`);
          expectPainted(part('.transaction-date'), '--text-muted', `${theme} date`);
          expectPainted(part('.transaction-amount'), '--text-primary', `${theme} amount`);
        });
      }
    });
  });

  describe('its Expense / Income pair in a 248px row, the 280px shell less the tab content\'s 16px a side, as at a 320px window', () => {
    const ROW_WIDTH = 248;

    for (const locale of ['en', 'ja', 'tc'] as const) {
      for (const scale of [1, 1.3] as const) {
        it(`holds the pair to its row with every word whole and the checked one at weight 600, in ${locale} at text size ${scale}`, async () => {
          const rendered = await renderRealTemplate(catalogTranslator(locale));
          const host = rendered.nativeElement as HTMLElement;
          document.body.appendChild(host);
          try {
            const group = host.querySelector('.type-toggle mat-button-toggle-group') as HTMLElement;
            const first = group.querySelector('mat-button-toggle .mat-button-toggle-label-content')?.cloneNode(true) as HTMLElement;
            first.querySelectorAll('mat-icon').forEach(icon => icon.remove());
            expect(first.textContent?.trim()).withContext('the first choice reads Expense in the catalog').toBe(CATALOGS[locale].common.expense);

            expectGroupHeldToRow({
              fixture: rendered,
              row: host.querySelector('.type-toggle') as HTMLElement,
              width: ROW_WIDTH,
              scale,
              group,
            });
          } finally {
            host.remove();
          }
        });
      }
    }
  });
});
