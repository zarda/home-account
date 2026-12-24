import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FinancialSummaryComponent } from './financial-summary.component';
import { CurrencyService } from '../../../core/services/currency.service';
import { SupportedLocale, TranslationService } from '../../../core/services/translation.service';
import { FitTextRegistry } from '../../../shared/directives/fit-text.registry';
import { catalogTranslator, provideNoMotion } from '../../../core/services/testing';

describe('FinancialSummaryComponent', () => {
  let component: FinancialSummaryComponent;
  let fixture: ComponentFixture<FinancialSummaryComponent>;
  let mockCurrencyService: jasmine.SpyObj<CurrencyService>;

  beforeEach(async () => {
    mockCurrencyService = jasmine.createSpyObj('CurrencyService', ['formatCurrency', 'showsCodeBesideFigure']);
    mockCurrencyService.showsCodeBesideFigure.and.returnValue(true);
    mockCurrencyService.formatCurrency.and.callFake(
      (amount: number, currency: string) => `${currency} ${amount.toFixed(2)}`,
    );
    const translation = jasmine.createSpyObj('TranslationService', ['t']);
    translation.t.and.callFake((key: string) => key);

    await TestBed.configureTestingModule({
      imports: [FinancialSummaryComponent],
      providers: [
        { provide: CurrencyService, useValue: mockCurrencyService },
        { provide: TranslationService, useValue: translation },
        provideNoMotion(),
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(FinancialSummaryComponent);
    component = fixture.componentInstance;
  });

  it('should create with default inputs', () => {
    fixture.detectChanges();
    expect(component).toBeTruthy();
    expect(component.income()).toBe(0);
    expect(component.currency()).toBe('USD');
  });

  it('reflects provided inputs', () => {
    fixture.componentRef.setInput('income', 1000);
    fixture.componentRef.setInput('expenses', 400);
    fixture.componentRef.setInput('balance', 600);
    fixture.componentRef.setInput('currency', 'EUR');
    fixture.detectChanges();

    expect(component.income()).toBe(1000);
    expect(component.expenses()).toBe(400);
    expect(component.balance()).toBe(600);
  });

  it('formatAmount delegates to the currency service with the active currency', () => {
    fixture.componentRef.setInput('currency', 'JPY');
    fixture.detectChanges();
    expect(component.formatAmount(250)).toBe('JPY 250.00');
    expect(mockCurrencyService.formatCurrency).toHaveBeenCalledWith(250, 'JPY');
  });

  describe('period-over-period deltas', () => {
    function setPeriodInputs(inputs: Record<string, number | null>): void {
      for (const [name, value] of Object.entries(inputs)) {
        fixture.componentRef.setInput(name, value);
      }
    }

    it('computes income and expense % change from the previous period', () => {
      setPeriodInputs({ income: 1200, expenses: 300, previousIncome: 1000, previousExpenses: 400 });
      fixture.detectChanges();

      expect(component.incomeChange()).toBeCloseTo(20, 5);
      expect(component.expensesChange()).toBeCloseTo(-25, 5);
    });

    it('computes balance % change against the absolute previous balance', () => {
      setPeriodInputs({
        income: 1200,
        expenses: 300,
        balance: 900,
        previousIncome: 1000,
        previousExpenses: 400,
      });
      fixture.detectChanges();

      expect(component.balanceChange()).toBeCloseTo(50, 5);
    });

    it('uses |previous balance| as denominator when the previous balance was negative', () => {
      setPeriodInputs({ balance: 300, previousIncome: 100, previousExpenses: 400 });
      fixture.detectChanges();

      expect(component.balanceChange()).toBeCloseTo(200, 5);
    });

    it('returns null for every change when no previous period data is provided', () => {
      fixture.detectChanges();

      expect(component.incomeChange()).toBeNull();
      expect(component.expensesChange()).toBeNull();
      expect(component.balanceChange()).toBeNull();
    });

    it('returns null when previous values are zero', () => {
      setPeriodInputs({ income: 1200, expenses: 300, previousIncome: 0, previousExpenses: 0 });
      fixture.detectChanges();

      expect(component.incomeChange()).toBeNull();
      expect(component.expensesChange()).toBeNull();
      expect(component.balanceChange()).toBeNull();
    });

    it('returns null balance change when the previous balance nets to zero', () => {
      setPeriodInputs({ balance: 100, previousIncome: 500, previousExpenses: 500 });
      fixture.detectChanges();

      expect(component.balanceChange()).toBeNull();
    });

    it('renders shared stat-card delta chips with direction classes and formatted percentages', () => {
      setPeriodInputs({
        income: 1200,
        expenses: 300,
        balance: 900,
        previousIncome: 1000,
        previousExpenses: 400,
      });
      fixture.detectChanges();

      const chips: NodeListOf<HTMLElement> = fixture.nativeElement.querySelectorAll('.delta-chip');
      expect(chips.length).toBe(3);

      const [incomeChip, expensesChip, balanceChip] = Array.from(chips);
      expect(incomeChip.classList.contains('positive')).toBeTrue();
      expect(incomeChip.querySelector('mat-icon')?.textContent).toContain('arrow_upward');
      expect(incomeChip.textContent).toContain('20.0%');

      expect(expensesChip.classList.contains('positive')).toBeTrue();
      expect(expensesChip.querySelector('mat-icon')?.textContent).toContain('arrow_downward');
      expect(expensesChip.textContent).toContain('-25.0%');

      expect(balanceChip.classList.contains('positive')).toBeTrue();
      expect(balanceChip.textContent).toContain('50.0%');
    });

    it('marks rising expenses as negative while keeping the arrow factual', () => {
      setPeriodInputs({ expenses: 500, previousExpenses: 400 });
      fixture.detectChanges();

      const chip: HTMLElement = fixture.nativeElement.querySelector('.delta-chip');
      expect(chip.classList.contains('negative')).toBeTrue();
      expect(chip.classList.contains('positive')).toBeFalse();
      expect(chip.querySelector('mat-icon')?.textContent).toContain('arrow_upward');
      expect(chip.textContent).toContain('25.0%');
    });

    it('keeps the semantic icon tiles regardless of delta presence', () => {
      fixture.detectChanges();

      expect(fixture.nativeElement.querySelectorAll('.delta-chip').length).toBe(0);
      const text = fixture.nativeElement.textContent;
      expect(text).toContain('trending_up');
      expect(text).toContain('trending_down');
      expect(text).toContain('account_balance_wallet');
    });

    it('captions each chip with the vs-previous-period translation key', () => {
      setPeriodInputs({
        income: 1200,
        expenses: 300,
        balance: 900,
        previousIncome: 1000,
        previousExpenses: 400,
      });
      fixture.detectChanges();

      const captions: NodeListOf<HTMLElement> =
        fixture.nativeElement.querySelectorAll('.delta-caption');
      expect(captions.length).toBe(3);
      expect(captions[0].textContent).toContain('dashboard.vsPreviousPeriod');
    });
  });

  describe('the three totals at the strip\'s own width (real stat cards)', () => {
    /** The strip a 1024px window leaves beside the docked sidebar, the shell's padding and its 8px scrollbar: 1024 - 256 - 48 - 8. */
    const THREE_UP_FROM_PX = 712;

    const FACE = "Verdana, 'DejaVu Sans', sans-serif";

    afterEach(() => document.documentElement.style.removeProperty('--app-font-scale'));

    function renderAt(widthPx: number, scale = 1): { host: HTMLElement; cards: HTMLElement[] } {
      document.documentElement.style.setProperty('--app-font-scale', String(scale));
      mockCurrencyService.formatCurrency.and.callFake(
        (amount: number, currency: string) =>
          `${currency} ${amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
      );
      (TestBed.inject(TranslationService) as jasmine.SpyObj<TranslationService>).t.and.callFake(catalogTranslator('en'));
      const host = fixture.nativeElement as HTMLElement;
      host.style.display = 'block';
      host.style.width = `${widthPx}px`;
      host.style.fontFamily = FACE;
      for (const token of ['--mat-sys-body-large-font', '--mat-sys-body-small-font', '--mat-sys-label-large-font']) {
        host.style.setProperty(token, FACE);
      }
      fixture.componentRef.setInput('income', 6777218.5);
      fixture.componentRef.setInput('expenses', 6777218.5);
      fixture.componentRef.setInput('balance', 6777218.5);
      fixture.componentRef.setInput('previousIncome', 6800);
      fixture.componentRef.setInput('previousExpenses', 3400);
      fixture.detectChanges();
      TestBed.inject(FitTextRegistry).flush();
      return { host, cards: Array.from(host.querySelectorAll<HTMLElement>('.stat-card')) };
    }

    /** 720px is the strip a 768px tablet leaves without a scrollbar's width taken out; 712px is the same tablet, and a 1024px desktop window, with one. */
    const STRIP_WIDTHS_PX = [280, 552, 711, 712, 720, 1000];

    for (const widthPx of STRIP_WIDTHS_PX) {
      it(`lays the three cards in one row or one column, never two and one, in a ${widthPx} px strip`, () => {
        const { cards } = renderAt(widthPx);
        expect(cards.length).toBe(3);
        const tops = cards.map((card) => Math.round(card.getBoundingClientRect().top));
        const lefts = cards.map((card) => Math.round(card.getBoundingClientRect().left));
        const oneRow = new Set(tops).size === 1;
        const oneColumn = new Set(lefts).size === 1;
        expect(oneRow || oneColumn).withContext(`tops ${tops}, lefts ${lefts}`).toBeTrue();
        expect(oneRow).withContext(`a row at ${widthPx} px`).toBe(widthPx >= THREE_UP_FROM_PX);
      });
    }

    it('keeps each figure, label and comparison line inside its card in the narrowest three-up strip at text size 1.3', () => {
      const { cards } = renderAt(THREE_UP_FROM_PX, 1.3);
      for (const card of cards) {
        const right = card.getBoundingClientRect().right + 1;
        for (const selector of ['.stat-value', '.stat-label', '.delta-caption']) {
          const part = card.querySelector<HTMLElement>(selector);
          expect(part).withContext(selector).toBeTruthy();
          if (!part) continue;
          const range = document.createRange();
          range.selectNodeContents(part);
          expect(range.getBoundingClientRect().right)
            .withContext(`${selector} "${part.textContent?.trim()}" right edge, px, against its card's right plus 1`)
            .toBeLessThanOrEqual(right);
        }
      }
    });
  });
});

describe('FinancialSummaryComponent, with the real currency service', () => {
  let fixture: ComponentFixture<FinancialSummaryComponent>;
  let translation: TranslationService;

  beforeEach(async () => {
    localStorage.removeItem('home-account.exchangeRates');
    spyOn(window, 'fetch').and.rejectWith(new Error('network disabled in specs'));

    await TestBed.configureTestingModule({
      imports: [FinancialSummaryComponent],
      providers: [provideNoMotion()],
    }).compileComponents();

    translation = TestBed.inject(TranslationService);
    fixture = TestBed.createComponent(FinancialSummaryComponent);
    fixture.componentRef.setInput('income', 1234);
    fixture.componentRef.setInput('expenses', 1234);
    fixture.componentRef.setInput('balance', 1234);
  });

  afterEach(() => document.documentElement.style.removeProperty('--app-font-scale'));

  function render(locale: SupportedLocale, currency: string): HTMLElement {
    translation.currentLocale.set(locale);
    fixture.componentRef.setInput('currency', currency);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  const codes = (host: HTMLElement): (string | null)[] =>
    Array.from(host.querySelectorAll('app-stat-card'))
      .map(card => card.querySelector('.stat-label-suffix')?.textContent?.trim() ?? null);

  const figures = (host: HTMLElement): string[] =>
    Array.from(host.querySelectorAll('.stat-value')).map(value => value.textContent?.trim() ?? '');

  it('names the currency beside each label where the figure carries a bare sign', () => {
    const host = render('en', 'USD');

    expect(figures(host)).toEqual(['$1,234.00', '$1,234.00', '$1,234.00']);
    expect(codes(host)).toEqual(['USD', 'USD', 'USD']);
  });

  it("leaves the code out of all three cards where the figure's own sign names the currency", () => {
    const host = render('en', 'TWD');

    expect(figures(host)).toEqual(['NT$1,234', 'NT$1,234', 'NT$1,234']);
    expect(codes(host)).toEqual([null, null, null]);
    expect(codes(render('en', 'CHF'))).withContext('a figure written with the code').toEqual([null, null, null]);
  });

  it('follows a language switch with the figure, both ways', () => {
    expect(codes(render('en', 'USD'))).withContext('en').toEqual(['USD', 'USD', 'USD']);

    translation.currentLocale.set('tc');
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    expect(figures(host)).withContext('tc').toEqual(['US$1,234.00', 'US$1,234.00', 'US$1,234.00']);
    expect(codes(host)).withContext('tc').toEqual([null, null, null]);

    translation.currentLocale.set('ja');
    fixture.detectChanges();
    expect(codes(host)).withContext('ja').toEqual(['USD', 'USD', 'USD']);
  });

  for (const [locale, currency] of [['en', 'USD'], ['en', 'TWD'], ['tc', 'USD'], ['tc', 'TWD']] as const) {
    it(`keeps each label and figure inside its card in a 280px strip at text size 1.3, ${currency} in ${locale}`, () => {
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
      for (const input of ['income', 'expenses', 'balance']) fixture.componentRef.setInput(input, 6777218.5);
      render(locale, currency);
      TestBed.inject(FitTextRegistry).flush();

      const cards = Array.from(host.querySelectorAll<HTMLElement>('.stat-card'));
      expect(cards.length).toBe(3);
      const code = (locale === 'en') === (currency === 'USD') ? currency : null;
      expect(codes(host)).withContext('the code beside each label').toEqual([code, code, code]);
      for (const card of cards) {
        const right = card.getBoundingClientRect().right + 1;
        for (const selector of ['.stat-label', '.stat-value']) {
          const part = card.querySelector<HTMLElement>(selector)!;
          const range = document.createRange();
          range.selectNodeContents(part);
          expect(range.getBoundingClientRect().right)
            .withContext(`${selector} "${part.textContent?.trim()}" right edge, px, against its card's right plus 1`)
            .toBeLessThanOrEqual(right);
        }
      }
    });
  }
});
