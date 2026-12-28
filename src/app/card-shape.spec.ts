import { ChangeDetectionStrategy, Component, Type } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatCardModule } from '@angular/material/card';
import { PALETTES, componentRules, inPalette, provideNoMotion, selectorsOf, tokenValue } from './core/services/testing';
import { withAppCascade } from './core/services/testing/app-cascade';
import { AboutComponent } from './features/about/about.component';
import { ImportHistoryComponent } from './features/ai/import/import-history/import-history.component';
import { ImportWizardComponent } from './features/ai/import/import-wizard/import-wizard.component';
import { TransactionPreviewTableComponent } from './features/ai/import/transaction-preview-table/transaction-preview-table.component';
import { AppLockComponent } from './features/auth/app-lock/app-lock.component';
import { LoginComponent } from './features/auth/login/login.component';
import { BudgetOverviewComponent } from './features/budgets/budget-overview/budget-overview.component';
import { BudgetProgressCardComponent } from './features/budgets/budget-progress-card/budget-progress-card.component';
import { GoalProgressCardComponent } from './features/budgets/goals/goal-progress-card/goal-progress-card.component';
import { RecurringTransactionsComponent } from './features/budgets/recurring-transactions/recurring-transactions.component';
import { AiSummaryComponent } from './features/dashboard/ai-summary/ai-summary.component';
import { BudgetProgressComponent } from './features/dashboard/budget-progress/budget-progress.component';
import { RecentTransactionsComponent } from './features/dashboard/recent-transactions/recent-transactions.component';
import { SpendingChartComponent } from './features/dashboard/spending-chart/spending-chart.component';
import { UpcomingBillsComponent } from './features/dashboard/upcoming-bills/upcoming-bills.component';
import { WeeklyRecapComponent } from './features/dashboard/weekly-recap/weekly-recap.component';
import { DataManagementComponent } from './features/data/data-management/data-management.component';
import { HouseholdMembersComponent } from './features/household/household-members/household-members.component';
import { HouseholdOverviewComponent } from './features/household/household-overview/household-overview.component';
import { HouseholdPlansComponent } from './features/household/household-plans/household-plans.component';
import { HouseholdSetupComponent } from './features/household/household-setup/household-setup.component';
import { HouseholdComponent } from './features/household/household.component';
import { CountryBreakdownComponent } from './features/reports/country-breakdown/country-breakdown.component';
import { ForecastComponent } from './features/reports/forecast/forecast.component';
import { InsightCardComponent } from './features/reports/insights/insight-card/insight-card.component';
import { InsightNarrativeComponent } from './features/reports/insights/insight-narrative/insight-narrative.component';
import { RecurringListComponent } from './features/reports/insights/recurring-list/recurring-list.component';
import { MonthlyComparisonComponent } from './features/reports/monthly-comparison/monthly-comparison.component';
import { RecurringBreakdownComponent } from './features/reports/recurring-breakdown/recurring-breakdown.component';
import { ReportsComponent } from './features/reports/reports.component';
import { SpendingAnalysisComponent } from './features/reports/spending-analysis/spending-analysis.component';
import { AiSettingsPageComponent } from './features/settings/ai-settings-page/ai-settings-page.component';
import { SettingsComponent } from './features/settings/settings.component';
import { TransactionFiltersComponent } from './features/transactions/transaction-filters/transaction-filters.component';
import { TransactionListComponent } from './features/transactions/transaction-list/transaction-list.component';
import { StatCardComponent } from './shared/components/stat-card/stat-card.component';

/**
 * Every card draws one corner, `--radius-card`. A `mat-card` takes it from
 * Material's three container-shape tokens, so the rendered host below reads
 * a card of each appearance with no rule of its own, and a card nested in
 * another keeps the tighter 12px. A component's own card is held through its
 * compiled stylesheet (`componentRules`), read without rendering it: a `mat-card` class declares no radius, so the token is what it draws,
 * and a `div` drawn as a card declares the token itself.
 */
@Component({
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatCardModule, StatCardComponent],
  template: `
    <div class="page">
      <mat-card class="elevated"><mat-card-content>Elevated</mat-card-content></mat-card>
      <mat-card class="outlined" appearance="outlined"><mat-card-content>Outlined</mat-card-content></mat-card>
      <mat-card class="filled" appearance="filled"><mat-card-content>Filled</mat-card-content></mat-card>
      <app-stat-card class="alone" label="Spent" value="120" />
      <mat-card class="outer">
        <mat-card-content>
          <app-stat-card class="inner" appearance="outlined" label="Spent" value="120" />
        </mat-card-content>
      </mat-card>
    </div>
  `,
  styles: [
    `
      .page {
        display: flex;
        flex-direction: column;
        gap: 16px;
        padding: 16px;
        inline-size: 360px;
      }
    `,
  ],
})
class CardShapeHostComponent {}

/**
 * The radii a component's stylesheet declares for the element that carries
 * `cls`: each `border-radius` of a rule whose selector ends on that class,
 * leaving out a pseudo-element's.
 */
function declaredRadii(component: Type<unknown>, cls: string): string[] {
  const subject = new RegExp(`\\.${cls}(?![\\w-])[^\\s>+~]*$`);
  return componentRules(component)
    .filter(rule => selectorsOf(rule.selectorText).some(selector => !selector.includes('::') && subject.test(selector)))
    .map(rule => rule.style.getPropertyValue('border-radius').trim())
    .filter(value => value !== '');
}

function namesItsClass(component: Type<unknown>, cls: string): boolean {
  return componentRules(component).some(rule => rule.selectorText.includes(`.${cls}`));
}

interface CompiledComponent {
  ɵcmp: { selectors: readonly (readonly unknown[])[]; consts: unknown; template: unknown };
}

/** The component's element name, which a bundler leaves alone where it may rename the class. */
function tagOf(component: Type<unknown>): string {
  return String((component as unknown as CompiledComponent).ɵcmp.selectors[0][0]);
}

/**
 * Whether the component's compiled template writes `cls` on an element: as
 * one of the class names its constants hold, or as the name of a class
 * binding in its template function.
 */
function templateNamesClass(component: Type<unknown>, cls: string): boolean {
  const { consts, template } = (component as unknown as CompiledComponent).ɵcmp;
  const compiled = `${typeof consts === 'function' ? String(consts) : JSON.stringify(consts)}${String(template)}`;
  return compiled.includes(`"${cls}"`) || compiled.includes(`'${cls}'`);
}

const MATERIAL_CARDS: readonly (readonly [Type<unknown>, string])[] = [
  [BudgetProgressCardComponent, 'budget-card'],
  [GoalProgressCardComponent, 'goal-card'],
  [ForecastComponent, 'forecast-card'],
  [MonthlyComparisonComponent, 'chart-card'],
  [MonthlyComparisonComponent, 'table-card'],
  [SpendingAnalysisComponent, 'chart-card'],
  [SpendingAnalysisComponent, 'categories-card'],
  [CountryBreakdownComponent, 'country-breakdown'],
  [RecurringBreakdownComponent, 'recurring-breakdown'],
  [ImportHistoryComponent, 'history-item'],
  [AiSettingsPageComponent, 'status-card'],
  [AiSettingsPageComponent, 'provider-card'],
  [AboutComponent, 'info-card'],
  [AboutComponent, 'copyright-card'],
  [AboutComponent, 'privacy-card'],
  [AboutComponent, 'welcome-card'],
  [AboutComponent, 'install-card'],
  [AboutComponent, 'feedback-card'],
  [AboutComponent, 'donate-card'],
  [AboutComponent, 'tech-card'],
  [RecentTransactionsComponent, 'card'],
  [UpcomingBillsComponent, 'card'],
  [BudgetProgressComponent, 'card'],
  [WeeklyRecapComponent, 'card'],
  [SpendingChartComponent, 'card'],
  [AiSummaryComponent, 'ai-summary-card'],
  [InsightCardComponent, 'insight-card'],
  [InsightNarrativeComponent, 'narrative-card'],
  [RecurringListComponent, 'recurring-card'],
];

const DRAWN_CARDS: readonly (readonly [Type<unknown>, string])[] = [
  [BudgetOverviewComponent, 'budget-summary'],
  [RecurringTransactionsComponent, 'recurring-card'],
  [SettingsComponent, 'user-card'],
  [SettingsComponent, 'settings-link-card'],
  [HouseholdComponent, 'household-not-loaded'],
  [HouseholdMembersComponent, 'members'],
  [HouseholdPlansComponent, 'plan-card'],
  [HouseholdOverviewComponent, 'overview-card'],
  [HouseholdSetupComponent, 'setup-card'],
  [DataManagementComponent, 'smart-import-section'],
  [DataManagementComponent, 'danger-zone'],
  [ReportsComponent, 'reports-tabs'],
  [TransactionListComponent, 'desktop-view'],
  [TransactionListComponent, 'mobile-list'],
  [TransactionFiltersComponent, 'filters-container'],
  [AppLockComponent, 'lock-card'],
  [ImportWizardComponent, 'summary-card'],
];

describe('one corner for every card', () => {
  let fixture: ComponentFixture<CardShapeHostComponent>;
  let root: HTMLElement;

  const corner = (selector: string): string => {
    const found = root.querySelector<HTMLElement>(selector);
    if (!found) throw new Error(`card-shape: no ${selector} in the host`);
    return getComputedStyle(found).borderTopLeftRadius;
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [CardShapeHostComponent],
      providers: [provideNoMotion()],
    }).compileComponents();
    fixture = TestBed.createComponent(CardShapeHostComponent);
    fixture.detectChanges();
    root = fixture.nativeElement as HTMLElement;
  });

  it('holds --radius-card at the 16px of --radius-lg in every palette', () => {
    for (const { name, classes } of PALETTES) {
      inPalette(classes, () => {
        expect(tokenValue('--radius-card', 'border-top-left-radius')).withContext(name).toBe('16px');
        expect(tokenValue('--radius-card', 'border-top-left-radius'))
          .withContext(`${name}: the large radius`)
          .toBe(tokenValue('--radius-lg', 'border-top-left-radius'));
      });
    }
  });

  for (const appearance of ['elevated', 'outlined', 'filled']) {
    it(`draws an ${appearance} mat-card with no rule of its own at --radius-card, under the app's sheet order`, () => {
      withAppCascade(() => {
        expect(corner(`.${appearance}`)).toBe(tokenValue('--radius-card', 'border-top-left-radius'));
        expect(corner(`.${appearance}`)).withContext('px').toBe('16px');
      });
    });
  }

  it("carries a high-contrast card's edge round the same corner", () => {
    withAppCascade(() => {
      inPalette(['light-theme', 'high-contrast'], () => {
        const card = root.querySelector<HTMLElement>('.elevated')!;
        expect(getComputedStyle(card, '::after').borderTopLeftRadius).toBe('16px');
      });
    });
  });

  it('draws a stat card at --radius-card on a page and at the tighter --radius-md inside another card', () => {
    withAppCascade(() => {
      expect(corner('.alone .stat-card')).withContext('on the page').toBe('16px');
      expect(corner('.outer')).withContext('the card around it').toBe('16px');
      expect(corner('.inner .stat-card'))
        .withContext('inside a card')
        .toBe(tokenValue('--radius-md', 'border-top-left-radius'));
      expect(corner('.inner .stat-card')).withContext('inside a card, px').toBe('12px');
    });
  });

  for (const [component, cls] of MATERIAL_CARDS) {
    it(`leaves ${tagOf(component)}'s mat-card .${cls} to the token: its template writes the class and its stylesheet declares no radius for it`, () => {
      expect(templateNamesClass(component, cls)).withContext('the template writes the class').toBeTrue();
      expect(declaredRadii(component, cls)).toEqual([]);
    });
  }

  for (const [component, cls] of DRAWN_CARDS) {
    it(`draws ${tagOf(component)}'s .${cls} at --radius-card`, () => {
      expect(namesItsClass(component, cls)).withContext('the stylesheet styles the class').toBeTrue();
      expect(declaredRadii(component, cls)).toEqual(['var(--radius-card)']);
    });
  }

  it('keeps the sign-in card at its own 24px', () => {
    const radii = declaredRadii(LoginComponent, 'login-card');
    expect(radii.length).toBeGreaterThan(0);
    expect(new Set(radii)).toEqual(new Set(['var(--radius-xl)']));
  });

  it("keeps the import review's row panel, a box inside a dialog, at 12px", () => {
    expect(declaredRadii(TransactionPreviewTableComponent, 'transaction-card')).toEqual(['var(--radius-md)']);
  });
});
