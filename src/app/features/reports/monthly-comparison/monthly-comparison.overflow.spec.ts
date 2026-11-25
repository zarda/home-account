import { ComponentFixture, TestBed } from '@angular/core/testing';
import { BreakpointObserver, BreakpointState } from '@angular/cdk/layout';
import { Timestamp } from '@angular/fire/firestore';
import { of } from 'rxjs';

import { MonthlyComparisonComponent } from './monthly-comparison.component';
import { provideAppCharts } from '../../../core/config/chart.config';
import { Transaction } from '../../../models';
import { CurrencyService } from '../../../core/services/currency.service';
import { TranslationService } from '../../../core/services/translation.service';
import { APP_BREAKPOINTS } from '../../../core/layout/breakpoints';
import { provideNoMotion, styleRules } from '../../../core/services/testing';

/**
 * The component spec blanks its own template (monthly-comparison.component.
 * spec.ts:171-172), so it cannot host a layout assertion — #450's tenth and
 * eleventh sites live in `.summary-stats`.
 */
describe('overflow guard: monthly-comparison grid tracks (#450)', () => {
  let fixture: ComponentFixture<MonthlyComparisonComponent>;
  let host: HTMLElement;

  const mockCurrencyService = {
    currencies: [{ code: 'USD', name: 'US Dollar', symbol: '$' }],
    getCurrencyInfo: (code: string) => ({ code, name: 'US Dollar', symbol: '$' }),
    convert: (amount: number) => amount,
    amountInBase: (t: { amount: number; amountInBaseCurrency?: number }) => t.amountInBaseCurrency ?? t.amount,
    formatCurrency: (a: number, c: string) => `${c} ${a.toFixed(2)}`,
  };

  const mockTranslationService = { t: (key: string) => key, getIntlLocale: () => 'en-US' };

  const mockTransactions: Transaction[] = [
    {
      id: 't1',
      userId: 'user1',
      type: 'income',
      amount: 1000,
      amountInBaseCurrency: 1000,
      exchangeRate: 1,
      currency: 'USD',
      categoryId: 'cat1',
      description: 'Salary',
      date: Timestamp.fromDate(new Date(2024, 5, 1)),
      createdAt: Timestamp.now(),
      updatedAt: Timestamp.now(),
      isRecurring: false,
    },
  ];

  function breakpointState(matches: boolean): BreakpointState {
    return { matches, breakpoints: { [APP_BREAKPOINTS.mobile]: matches } };
  }

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [MonthlyComparisonComponent],
      providers: [
        provideAppCharts(),
        { provide: CurrencyService, useValue: mockCurrencyService },
        { provide: TranslationService, useValue: mockTranslationService },
        { provide: BreakpointObserver, useValue: { observe: () => of(breakpointState(false)) } },
        provideNoMotion(),
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(MonthlyComparisonComponent);
    fixture.componentInstance.transactions = mockTransactions;
    fixture.componentInstance.dateRange = { start: new Date(2024, 5, 1), end: new Date(2024, 5, 30) };
    host = fixture.nativeElement as HTMLElement;
    document.body.appendChild(host);
    fixture.detectChanges();
  });

  afterEach(() => {
    host?.remove();
  });

  it('keeps the summary stats single-column at the Karma window, which reaches neither the >=768px rule nor the four-column width', () => {
    expect(window.innerWidth)
      .withContext('Karma window stays under 768px, so the base single-column rule is what renders here')
      .toBeLessThan(768);

    const grid = fixture.nativeElement.querySelector('.summary-stats') as HTMLElement;
    expect(grid).withContext('summary-stats rendered').not.toBeNull();
    expect(getComputedStyle(grid).gridTemplateColumns.split(' ').length)
      .withContext('.summary-stats computed column count; pins the unconditional base rule (the >=768px rule is unreachable here, the four-column one needs 1000px of the comparison)')
      .toBe(1);
  });

  /**
   * `.summary-stats`'s two-column rule (the >=768px one; the four-column
   * rule follows the comparison's own width and is read as layout below) lives entirely
   * inside a media query Karma's window never reaches as rendered layout
   * (see above), so `getComputedStyle` cannot distinguish the fixed
   * declaration from the broken one it replaced. The declaration is still
   * walkable through the CSSOM once Angular injects the component's own
   * emulated-encapsulation `<style>` element: an unparseable
   * `minmax(minmax())` serialises as the empty string (confirmed as the
   * RED by temporarily restoring the broken value and rerunning this
   * spec), a parseable one as its exact resolved value.
   */
  function summaryStatsRuleUnderMinWidth768(): string | null {
    const found = styleRules().find(
      ({ media, rule }) => !!media?.includes('min-width: 768px') && rule.selectorText.includes('.summary-stats'),
    );
    return found ? found.rule.style.gridTemplateColumns : null;
  }

  it('parses the two-column rule under >=768px (unobservable as layout at the Karma window)', () => {
    expect(summaryStatsRuleUnderMinWidth768())
      .withContext('.summary-stats >=768px grid-template-columns, read via CSSOM since Karma never renders this rule')
      .toBe('repeat(2, minmax(0px, 1fr))');
  });

  it("sets the four cards side by side by the tab's own width, which a 1024px window leaves too narrow for them", () => {
    const grid = host.querySelector('.summary-stats') as HTMLElement;
    const columnsAt = (width: number) => {
      host.style.display = 'block';
      host.style.width = `${width}px`;
      return getComputedStyle(grid).gridTemplateColumns.split(' ').length;
    };

    expect(columnsAt(648))
      .withContext("the grid's width beside the sidebar in a 1024px window, where four cards left each value 64px")
      .toBeLessThan(4);
    expect(columnsAt(1064)).withContext("the grid's width in a 1440px window").toBe(4);

    const fourUnderAWindowQuery = styleRules()
      .filter(({ media, rule }) => media !== null && rule.selectorText.includes('.summary-stats'))
      .filter(({ rule }) => rule.style.gridTemplateColumns.startsWith('repeat(4'))
      .map(({ media }) => media);
    expect(fourUnderAWindowQuery).withContext('a four-column rule keyed on the window').toEqual([]);
  });
});
