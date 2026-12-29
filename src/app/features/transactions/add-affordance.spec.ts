/**
 * The transactions header's add FAB and the bottom nav's "+" rendered together
 * and driven from one fake BreakpointObserver: that sharing is what proves the
 * two gates answer the same question, which transactions.component.spec.ts,
 * with its empty template, cannot see.
 */
import { TestBed, ComponentFixture } from '@angular/core/testing';
import { NO_ERRORS_SCHEMA, signal } from '@angular/core';
import { BreakpointObserver, BreakpointState } from '@angular/cdk/layout';
import { ActivatedRoute, Router } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { BehaviorSubject, Subject, of, EMPTY } from 'rxjs';

import { APP_BREAKPOINTS } from '../../core/layout/breakpoints';
import { TransactionsComponent } from './transactions.component';
import { MainLayoutComponent } from '../../shared/layout/main-layout/main-layout.component';
import { TransactionService } from '../../core/services/transaction.service';
import { CountBasis, TransactionWindowService, WindowLoadError } from '../../core/services/transaction-window.service';
import { PeriodTotalsService, PeriodTotalsStatus } from '../../core/services/period-totals.service';
import { AuthService } from '../../core/services/auth.service';
import { CategoryService } from '../../core/services/category.service';
import { CurrencyService } from '../../core/services/currency.service';
import { DeviceService } from '../../core/services/device.service';
import { LocaleFormatService } from '../../core/services/locale-format.service';
import { TranslationService } from '../../core/services/translation.service';
import { NotificationService } from '../../core/services/notification.service';
import { AnnouncerService } from '../../core/services/announcer.service';
import { PageHeaderComponent } from '../../shared/components/page-header/page-header.component';
import { FitTextDirective } from '../../shared/directives/fit-text.directive';
import { FitTextRegistry } from '../../shared/directives/fit-text.registry';
import { TranslatePipe } from '../../shared/pipes/translate.pipe';
import { Transaction, User } from '../../models';
import { TypeTotals } from '../../core/utils/transaction-aggregation.utils';
import { createCategory, provideNoMotion } from '../../core/services/testing';

const MOBILE = APP_BREAKPOINTS.mobile;
const TABLET = APP_BREAKPOINTS.tablet;
const DESKTOP = APP_BREAKPOINTS.desktop;

type Width = 'mobile' | 'tablet' | 'desktop';

/**
 * One viewport in the shape both observers read: `matches` answers the single
 * mobile query (all injectIsMobileViewport asks for), and `breakpoints` is the
 * map MainLayout reads for its three-way split.
 */
function viewport(width: Width): BreakpointState {
  return {
    matches: width === 'mobile',
    breakpoints: {
      [MOBILE]: width === 'mobile',
      [TABLET]: width === 'tablet',
      [DESKTOP]: width === 'desktop',
    },
  };
}

describe('Add affordance (transactions header FAB + bottom nav)', () => {
  let viewport$: BehaviorSubject<BreakpointState>;
  let page: ComponentFixture<TransactionsComponent>;
  let layout: ComponentFixture<MainLayoutComponent>;
  let periodTotals: {
    status: ReturnType<typeof signal<PeriodTotalsStatus>>;
    totals: ReturnType<typeof signal<TypeTotals | null>>;
    exclude: ReturnType<typeof signal<ReadonlySet<string>>>;
    reset: jasmine.Spy;
    refresh: jasmine.Spy;
    calculate: jasmine.Spy;
  };

  function at(width: Width): void {
    viewport$.next(viewport(width));
    page.detectChanges();
    layout.detectChanges();
  }

  function headerFab(): HTMLElement | null {
    return page.nativeElement.querySelector('button[mat-fab]');
  }

  function bottomNavVisible(): boolean {
    const container = layout.nativeElement.querySelector('.bottom-nav-container') as HTMLElement;
    return getComputedStyle(container).display !== 'none';
  }

  beforeEach(async () => {
    localStorage.removeItem('homeaccount.sidebar-collapsed');
    viewport$ = new BehaviorSubject<BreakpointState>(viewport('desktop'));

    periodTotals = {
      status: signal<PeriodTotalsStatus>({ kind: 'idle' }),
      totals: signal<TypeTotals | null>(null),
      exclude: signal<ReadonlySet<string>>(new Set()),
      reset: jasmine.createSpy('reset').and.resolveTo(undefined),
      refresh: jasmine.createSpy('refresh').and.resolveTo(undefined),
      calculate: jasmine.createSpy('calculate').and.resolveTo(true),
    };

    const windowSource = {
      window: signal<Transaction[]>([]),
      visibleWindow: signal<Transaction[]>([]),
      isInitialLoading: signal(false),
      reachedStart: signal(true),
      reachedEnd: signal(true),
      totalCount: signal<number | null>(null),
      countBasis: signal<CountBasis | null>(null),
      countReadsStarted: jasmine.createSpy('countReadsStarted').and.returnValue(0),
      loadError: signal<WindowLoadError | null>(null),
      resetSeq: signal(0),
      reset: jasmine.createSpy('reset').and.resolveTo(undefined),
      refresh: jasmine.createSpy('refresh').and.resolveTo(undefined),
      jumpTo: jasmine.createSpy('jumpTo').and.resolveTo(undefined),
      settled: jasmine.createSpy('settled').and.resolveTo(undefined),
      isInLoadedRange: jasmine.createSpy('isInLoadedRange').and.returnValue(true),
      requestScrollTo: jasmine.createSpy('requestScrollTo'),
    };

    const translation = jasmine.createSpyObj('TranslationService', ['t']);
    translation.t.and.callFake((k: string) => k);

    const dialog = jasmine.createSpyObj('MatDialog', ['open', 'closeAll'], {
      openDialogs: [],
      afterOpened: EMPTY,
      afterAllClosed: EMPTY,
    });
    dialog.open.and.returnValue({ afterClosed: () => of(undefined) } as never);

    await TestBed.configureTestingModule({
      imports: [TransactionsComponent, MainLayoutComponent],
      providers: [
        provideNoMotion(),
        { provide: BreakpointObserver, useValue: { observe: () => viewport$.asObservable() } },
        {
          provide: DeviceService,
          useValue: { isMobile: () => true, supportsCameraCapture: () => true },
        },
        {
          provide: TransactionService,
          useValue: {
            transactions: signal<Transaction[]>([]),
            isLoading: signal(false),
            lastMutation: signal(null),
            deleteTransaction: jasmine.createSpy('deleteTransaction').and.resolveTo(undefined),
            getEarliestTransactionDateFromServer: () => Promise.resolve(null),
          },
        },
        {
          provide: CategoryService,
          useValue: {
            expenseCategories: signal<unknown[]>([]),
            incomeCategories: signal<unknown[]>([]),
            categories: signal([createCategory({ id: 'c1' })]),
            loadCategories: jasmine.createSpy('loadCategories').and.returnValue(of([])),
          },
        },
        {
          provide: AuthService,
          useValue: {
            currentUser: signal<User | null>({
              preferences: { baseCurrency: 'USD', onboardingCompleted: true },
            } as User),
            profileDegraded: signal(false),
          },
        },
        {
          provide: CurrencyService,
          useValue: {
            formatCurrency: (value: number, code: string) =>
              `${code} ${value.toLocaleString('en-US', { minimumFractionDigits: 2 })}`,
          },
        },
        {
          provide: LocaleFormatService,
          useValue: { formatRange: jasmine.createSpy('formatRange').and.returnValue('RANGE') },
        },
        { provide: TranslationService, useValue: translation },
        {
          provide: NotificationService,
          useValue: jasmine.createSpyObj('NotificationService', ['success', 'error', 'info']),
        },
        { provide: AnnouncerService, useValue: jasmine.createSpyObj('AnnouncerService', ['announce']) },
        { provide: MatDialog, useValue: dialog },
        { provide: Router, useValue: jasmine.createSpyObj('Router', ['navigate'], { events: EMPTY }) },
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: { queryParamMap: { get: () => null } },
            queryParams: new Subject<Record<string, string>>().asObservable(),
          },
        },
      ],
      schemas: [NO_ERRORS_SCHEMA],
    })
      .overrideComponent(TransactionsComponent, {
        set: {
          imports: [
            PageHeaderComponent,
            MatButtonModule,
            MatIconModule,
            MatMenuModule,
            FitTextDirective,
            TranslatePipe,
          ],
          schemas: [NO_ERRORS_SCHEMA],
          providers: [
            { provide: TransactionWindowService, useValue: windowSource },
            { provide: PeriodTotalsService, useValue: periodTotals },
          ],
        },
      })
      .overrideComponent(MainLayoutComponent, {
        set: { imports: [], schemas: [NO_ERRORS_SCHEMA] },
      })
      .compileComponents();

    page = TestBed.createComponent(TransactionsComponent);
    layout = TestBed.createComponent(MainLayoutComponent);

    document.body.appendChild(page.nativeElement);
    document.body.appendChild(layout.nativeElement);

    page.detectChanges();
    layout.detectChanges();
  });

  afterEach(() => {
    page.nativeElement.remove();
    layout.nativeElement.remove();
    localStorage.removeItem('homeaccount.sidebar-collapsed');
  });

  it('puts the add affordance in exactly one place at every width', () => {
    for (const width of ['mobile', 'tablet', 'desktop'] as const) {
      at(width);

      const present = [headerFab() !== null, bottomNavVisible()].filter(Boolean).length;
      expect(present).withContext(`${width}: exactly one add affordance, with a phone user agent at every width`).toBe(1);
    }
  });

  it('hands the add button from the bottom nav to the header when a phone turns sideways', () => {
    at('mobile');
    expect(bottomNavVisible()).withContext('portrait: bottom nav').toBeTrue();
    expect(headerFab()).withContext('portrait: no header FAB').toBeNull();

    at('tablet');
    expect(bottomNavVisible()).withContext('landscape: bottom nav is gone').toBeFalse();
    expect(headerFab()).withContext('landscape: header FAB takes over').not.toBeNull();
  });

  it('shows the period totals in exactly one place, on the same gate as the FAB', () => {
    periodTotals.totals.set({ income: 500, expense: 300, balance: 200 } as TypeTotals);
    periodTotals.status.set({ kind: 'ready' } as PeriodTotalsStatus);

    at('desktop');
    expect(page.nativeElement.querySelector('.page-header-actions .period-totals')).not.toBeNull();
    expect(page.nativeElement.querySelector('.period-totals-line')).toBeNull();

    at('mobile');
    expect(page.nativeElement.querySelector('.period-totals-line')).not.toBeNull();
    expect(page.nativeElement.querySelector('.page-header-actions .period-totals')).toBeNull();
  });

  it('keeps the add button whole when the totals crowd the row', () => {
    periodTotals.totals.set({
      income: 12345678.9,
      expense: 9876543.21,
      balance: 2469135.69,
    } as TypeTotals);
    periodTotals.status.set({ kind: 'ready' } as PeriodTotalsStatus);
    at('desktop');

    page.nativeElement.style.display = 'block';
    page.nativeElement.style.width = '320px';
    page.detectChanges();
    TestBed.inject(FitTextRegistry).flush();

    const button = headerFab()!;
    const actions = page.nativeElement.querySelector('.page-header-actions') as HTMLElement;

    expect(getComputedStyle(button).flexShrink).withContext('the button does not yield').toBe('0');
    expect(Math.round(button.getBoundingClientRect().width))
      .withContext('48px, the size !w-12 asks for')
      .toBe(48);
    expect(button.getBoundingClientRect().right)
      .withContext('and it stays inside the row it belongs to')
      .toBeLessThanOrEqual(actions.getBoundingClientRect().right + 1);
  });
});
