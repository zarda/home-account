import { ComponentFixture, TestBed, fakeAsync, flushMicrotasks, tick } from '@angular/core/testing';
import { Component, NO_ERRORS_SCHEMA, NgZone, WritableSignal, input, output } from '@angular/core';
import { By } from '@angular/platform-browser';
import { LiveAnnouncer } from '@angular/cdk/a11y';
import { BreakpointObserver, BreakpointState } from '@angular/cdk/layout';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { APP_BREAKPOINTS } from '../../core/layout/breakpoints';
import { PageHeaderComponent } from '../../shared/components/page-header/page-header.component';
import { LoadingSpinnerComponent } from '../../shared/components/loading-spinner/loading-spinner.component';
import { FitTextDirective } from '../../shared/directives/fit-text.directive';
import { TranslatePipe } from '../../shared/pipes/translate.pipe';
import { signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { MatDialog, MatDialogState, type MatDialogConfig, type MatDialogRef } from '@angular/material/dialog';
import { Timestamp } from '@angular/fire/firestore';
import { of, Subject, BehaviorSubject, EMPTY, firstValueFrom } from 'rxjs';
import { TransactionsComponent } from './transactions.component';
import { DeleteLandedError, TransactionService, TransactionMutation } from '../../core/services/transaction.service';
import { clearKeptDeletes, readKeptDeletes } from '../../core/services/pending-delete-store';
import { CountBasis, TransactionWindowService, WindowLoadError } from '../../core/services/transaction-window.service';
import { PeriodTotalsService, PeriodTotalsStatus } from '../../core/services/period-totals.service';
import { AuthService } from '../../core/services/auth.service';
import { CategoryService } from '../../core/services/category.service';
import { CurrencyService } from '../../core/services/currency.service';
import { LocaleFormatService } from '../../core/services/locale-format.service';
import { INTL_LOCALES, SupportedLocale, TranslationService } from '../../core/services/translation.service';
import {
  NOTICE_MS_PER_EXTRA_SENTENCE,
  NOTIFICATION_DURATION_MS,
  NotificationService,
} from '../../core/services/notification.service';
import { PendingDeleteService, UNDO_WINDOW_MS } from '../../core/services/pending-delete.service';
import { ANNOUNCEMENT_GAP_MS, AnnouncerService } from '../../core/services/announcer.service';
import { QuickAddService } from '../../core/services/quick-add.service';
import { TransactionFormComponent } from './transaction-form/transaction-form.component';
import { TransactionListComponent } from './transaction-list/transaction-list.component';
import { Category, SavedSearch, Transaction, TransactionFilters, User } from '../../models';
import { TypeTotals } from '../../core/utils/transaction-aggregation.utils';
import {
  FakeNotice,
  accessibleName,
  catalogTranslationStub,
  catalogTranslator,
  closeEveryDialog,
  holdsShownWords,
  createTransaction,
  createCategory,
  createTranslationStub,
  createMockUser,
  echoTranslation,
  keepThePageWhereFound,
  pressKey,
  provideAppDatepickerForTests,
  provideNoMotion,
} from '../../core/services/testing';
import { PageArrivalService } from '../../core/services/page-arrival.service';
import { SearchHistoryService } from '../../core/services/search-history.service';
import { GoalService } from '../../core/services/goal.service';
import { AnalyticsService } from '../../core/services/analytics.service';
import { TransactionFiltersComponent } from './transaction-filters/transaction-filters.component';
import { DateFormatService } from '../../core/services/date-format.service';
import { CategoryHelperService } from '../../core/services/category-helper.service';
import { ClientGoneService } from '../../core/services/client-gone.service';
import { FirestoreService } from '../../core/services/firestore.service';
import { PAGE_RELOAD } from '../../core/services/page-reload';
import { HeldAnswer, StaleReadsService } from '../../core/services/stale-reads.service';
import { ClientShutDownError } from '../../core/utils/firebase-error.utils';
import { keptDeletesKey } from '../../core/services/pending-delete-store';
import { provideAppDialogs } from '../../core/config/dialog.config';

function createMockWindowSource() {
  return {
    window: signal<Transaction[]>([]),
    visibleWindow: signal<Transaction[]>([]),
    isInitialLoading: signal(false),
    reachedStart: signal(true),
    reachedEnd: signal(true),
    totalCount: signal<number | null>(null),
    countBasis: signal<CountBasis | null>(null),
    countReadsStarted: jasmine.createSpy('countReadsStarted').and.returnValue(0),
    loadError: signal<WindowLoadError | null>(null),
    retry: jasmine.createSpy('retry').and.resolveTo(undefined),
    resetSeq: signal(0),
    reset: jasmine.createSpy('reset').and.resolveTo(undefined),
    refresh: jasmine.createSpy('refresh').and.resolveTo(undefined),
    jumpTo: jasmine.createSpy('jumpTo').and.resolveTo(undefined),
    settled: jasmine.createSpy('settled').and.resolveTo(undefined),
    isInLoadedRange: jasmine.createSpy('isInLoadedRange').and.returnValue(true),
    requestScrollTo: jasmine.createSpy('requestScrollTo'),
  };
}

/**
 * The filters panel in the rendered describe: an empty template carrying the
 * inputs the page binds, so what the page hands the panel can be read back.
 */
@Component({ selector: 'app-transaction-filters', standalone: true, template: '' })
class TransactionFiltersStubComponent {
  categories = input<Category[]>([]);
  incomeCategories = input<Category[]>([]);
  initialDate = input<Date | undefined>(undefined);
  presetFilters = input<TransactionFilters | undefined>(undefined);
  showAll = input(false);
  floor = input<Date | null>(null);
  filtersChanged = output<TransactionFilters>();
}

/**
 * The insight chips in the rendered describe: an empty template carrying the input the page binds
 * and the output it listens to, so what the page hands the chips can be read back.
 */
@Component({ selector: 'app-insight-chips', standalone: true, template: '' })
class InsightChipsStubComponent {
  exclude = input<ReadonlySet<string>>(new Set());
  chipSelected = output<TransactionFilters>();
}

/**
 * The list in the rendered describe: an empty template carrying the inputs the page binds and the
 * outputs it listens to, so what the page hands the list can be read back.
 */
@Component({ selector: 'app-transaction-list', standalone: true, template: '' })
class TransactionListStubComponent {
  transactions = input<Transaction[]>([]);
  categories = input<Map<string, Category>>(new Map());
  dateSortDirection = input<'asc' | 'desc'>('desc');
  accountHasRows = input(true);
  dateSortChange = output<'asc' | 'desc'>();
  edit = output<Transaction>();
  delete = output<Transaction>();
  reloadPage = output<void>();
}

function createMockPeriodTotals() {
  return {
    status: signal<PeriodTotalsStatus>({ kind: 'idle' }),
    totals: signal<TypeTotals | null>(null),
    exclude: signal<ReadonlySet<string>>(new Set()),
    reset: jasmine.createSpy('reset').and.resolveTo(undefined),
    refresh: jasmine.createSpy('refresh').and.resolveTo(undefined),
    calculate: jasmine.createSpy('calculate').and.resolveTo(true),
    retry: jasmine.createSpy('retry').and.resolveTo(true),
  };
}

describe('TransactionsComponent', () => {
  let transactionService: {
    transactions: ReturnType<typeof signal<Transaction[]>>;
    isLoading: ReturnType<typeof signal<boolean>>;
    lastMutation: ReturnType<typeof signal<TransactionMutation | null>>;
    deleteTransaction: jasmine.Spy;
    getTransactionOnce: jasmine.Spy;
    getEarliestTransactionDateFromServer: jasmine.Spy;
  };
  let windowSource: ReturnType<typeof createMockWindowSource>;
  let periodTotals: ReturnType<typeof createMockPeriodTotals>;
  let authUser: ReturnType<typeof signal<User | null>>;
  let categoryService: {
    expenseCategories: ReturnType<typeof signal<unknown[]>>;
    incomeCategories: ReturnType<typeof signal<unknown[]>>;
    categories: ReturnType<typeof signal<ReturnType<typeof createCategory>[]>>;
    loadCategories: jasmine.Spy;
  };
  let announcer: jasmine.SpyObj<AnnouncerService>;
  let dialog: jasmine.SpyObj<MatDialog>;
  let quickAdd: jasmine.SpyObj<QuickAddService>;
  let router: jasmine.SpyObj<Router>;
  let queryParams$: Subject<Record<string, string>>;
  let routeSnapshotParams: Record<string, string>;
  let mutationSeq: number;
  let notifications: jasmine.SpyObj<NotificationService>;
  /** Every Undo notice the page's deletes opened, oldest first. */
  let notices: FakeNotice[];

  function build() {
    const fixture = TestBed.createComponent(TransactionsComponent);
    return fixture;
  }

  function emitMutation(mutation: Omit<TransactionMutation, 'seq'>): void {
    transactionService.lastMutation.set({ ...mutation, seq: ++mutationSeq });
  }

  afterEach(() => clearKeptDeletes('user-1'));

  beforeEach(async () => {
    transactionService = {
      transactions: signal<Transaction[]>([]),
      isLoading: signal(false),
      lastMutation: signal<TransactionMutation | null>(null),
      deleteTransaction: jasmine.createSpy('deleteTransaction').and.resolveTo(undefined),
      getTransactionOnce: jasmine.createSpy('getTransactionOnce').and.resolveTo(null),
      getEarliestTransactionDateFromServer: jasmine
        .createSpy('getEarliestTransactionDateFromServer')
        .and.resolveTo(null),
    };
    windowSource = createMockWindowSource();
    periodTotals = createMockPeriodTotals();
    authUser = signal<User | null>({ preferences: { baseCurrency: 'USD' } } as User);
    mutationSeq = 0;
    categoryService = {
      expenseCategories: signal<unknown[]>([]),
      incomeCategories: signal<unknown[]>([]),
      categories: signal([createCategory({ id: 'c1' })]),
      loadCategories: jasmine.createSpy('loadCategories').and.returnValue(of([])),
    };
    const translation = jasmine.createSpyObj('TranslationService', ['t']);
    translation.t.and.callFake((k: string) => k);
    announcer = jasmine.createSpyObj('AnnouncerService', ['announce']);
    notices = [];
    notifications = jasmine.createSpyObj('NotificationService', ['success', 'error', 'info', 'withAction']);
    notifications.withAction.and.callFake((message: string, action: string) => {
      const notice = new FakeNotice(message, action);
      notices.push(notice);
      return notice;
    });
    dialog = jasmine.createSpyObj('MatDialog', ['open'], { openDialogs: [], afterOpened: EMPTY, afterAllClosed: EMPTY });
    dialog.open.and.returnValue({ afterClosed: () => of(undefined) } as never);
    quickAdd = jasmine.createSpyObj('QuickAddService', [
      'openAddTransaction',
      'openScanReceipt',
      'openImportPhotos',
    ]);
    router = jasmine.createSpyObj('Router', ['navigate'], { events: EMPTY });
    queryParams$ = new Subject<Record<string, string>>();
    routeSnapshotParams = {};

    const activatedRoute = {
      snapshot: { queryParamMap: { get: (k: string) => routeSnapshotParams[k] ?? null } },
      queryParams: queryParams$.asObservable(),
    };
    const userId = signal<string | null>('user-1');

    await TestBed.configureTestingModule({
      imports: [TransactionsComponent],
      providers: [
        { provide: TransactionService, useValue: transactionService },
        { provide: CategoryService, useValue: categoryService },
        {
          provide: AuthService,
          useValue: { currentUser: authUser, userId, stillSignedInAs: (uid: string) => userId() === uid },
        },
        {
          provide: CurrencyService,
          useValue: { formatCurrency: (value: number, code: string) => `${code} ${value}` }
        },
        {
          provide: DateFormatService,
          useValue: { formatRange: jasmine.createSpy('formatRange').and.returnValue('RANGE') }
        },
        { provide: TranslationService, useValue: translation },
        { provide: NotificationService, useValue: notifications },
        { provide: AnnouncerService, useValue: announcer },
        { provide: MatDialog, useValue: dialog },
        { provide: QuickAddService, useValue: quickAdd },
        { provide: ActivatedRoute, useValue: activatedRoute },
        { provide: Router, useValue: router },
      ],
    })
      .overrideComponent(TransactionsComponent, {
        set: {
          imports: [],
          template: '',
          providers: [
            { provide: TransactionWindowService, useValue: windowSource },
            { provide: PeriodTotalsService, useValue: periodTotals },
          ],
        },
      })
      .compileComponents();
  });

  it('should create', () => {
    expect(build().componentInstance).toBeTruthy();
  });

  it('computes categories map', () => {
    const component = build().componentInstance;
    expect(component.categoriesMap().get('c1')?.id).toBe('c1');
  });

  describe('transactionCount', () => {
    it('prefers the exact server-side total', () => {
      const component = build().componentInstance;
      windowSource.totalCount.set(240);
      expect(component.transactionCount()).toBe('240');
    });

    it('marks the loaded count as partial while more pages remain', () => {
      const component = build().componentInstance;
      windowSource.visibleWindow.set([createTransaction(), createTransaction()]);
      windowSource.reachedEnd.set(false);
      expect(component.transactionCount()).toBe('2+');
    });

    it('uses the visible count for client-only filters', () => {
      const component = build().componentInstance;
      windowSource.totalCount.set(240);
      windowSource.visibleWindow.set([createTransaction()]);
      component.onFiltersChanged({ searchQuery: 'coffee' });
      expect(component.transactionCount()).toBe('1');
    });

    it('keeps the exact server total after an amount box is cleared', () => {
      const component = build().componentInstance;
      windowSource.totalCount.set(240);
      component.onFiltersChanged({
        minAmount: null as unknown as number,
        maxAmount: null as unknown as number,
      });
      expect(component.transactionCount())
        .withContext('ngModel writes null for an emptied number box, which is no client-only filter, so no "N+" form')
        .toBe('240');
    });

    it('treats a tag filter as client-only and marks a partial window', () => {
      const component = build().componentInstance;
      windowSource.totalCount.set(240);
      windowSource.visibleWindow.set([createTransaction()]);
      windowSource.reachedEnd.set(false);
      component.onFiltersChanged({ tags: ['travel'] });
      expect(component.transactionCount()).toBe('1+');
    });

    it('shows no count once a reset whose page and count both failed has left the rows of the filters before', () => {
      const component = build().componentInstance;
      windowSource.totalCount.set(300);
      windowSource.countBasis.set({ seq: 1, filters: {} });
      windowSource.visibleWindow.set([createTransaction(), createTransaction()]);
      windowSource.reachedEnd.set(false);
      expect(component.transactionCount()).withContext('the count of the filters before').toBe('300');

      const income: TransactionFilters = { type: 'income' };
      component.onFiltersChanged(income);
      windowSource.totalCount.set(null);
      windowSource.countBasis.set({ seq: 2, filters: income });
      windowSource.loadError.set('initial');
      expect(windowSource.visibleWindow().length).withContext('the rows the filters before loaded, kept').toBe(2);
      expect(component.transactionCount())
        .withContext('no count read under the new filters, and no row read under them either')
        .toBeNull();
    });

    it('shows no count under a search once the first page of a reset has failed, though its count landed', () => {
      const component = build().componentInstance;
      windowSource.visibleWindow.set([createTransaction(), createTransaction()]);
      windowSource.reachedEnd.set(false);

      const searched: TransactionFilters = { type: 'income', searchQuery: 'salary' };
      component.onFiltersChanged(searched);
      windowSource.totalCount.set(3);
      windowSource.countBasis.set({ seq: 2, filters: searched });
      windowSource.loadError.set('initial');
      expect(component.transactionCount())
        .withContext('a count the search never narrows, beside a page that failed: the rows still loaded are the filters before\'s')
        .toBeNull();
    });
  });

  it('ngOnInit loads categories', () => {
    const fixture = build();
    fixture.detectChanges();
    expect(categoryService.loadCategories).toHaveBeenCalled();
  });

  it('ngOnInit honours the showAll and date query params', () => {
    routeSnapshotParams = { showAll: 'true', date: '2026-06-15' };
    const fixture = build();
    fixture.detectChanges();
    expect(fixture.componentInstance.showAll()).toBeTrue();
    expect(fixture.componentInstance.initialDate()).toEqual(jasmine.any(Date));
  });

  it('ngOnInit ignores an invalid date param', () => {
    routeSnapshotParams = { date: 'not-a-date' };
    const fixture = build();
    fixture.detectChanges();
    expect(fixture.componentInstance.initialDate()).toBeUndefined();
  });

  it('opens the add dialog when the action=add query param arrives', fakeAsync(() => {
    const fixture = build();
    fixture.detectChanges();
    queryParams$.next({ action: 'add' });
    tick(100);
    expect(quickAdd.openAddTransaction).toHaveBeenCalled();
  }));

  describe('the filters\' picker floor read', () => {
    it('reads the oldest row\'s date once on init, not again on a filter change', () => {
      const fixture = build();
      fixture.detectChanges();
      expect(transactionService.getEarliestTransactionDateFromServer).toHaveBeenCalledTimes(1);

      fixture.componentInstance.onFiltersChanged({ type: 'expense' });

      expect(transactionService.getEarliestTransactionDateFromServer).toHaveBeenCalledTimes(1);
    });
  });

  it('onFiltersChanged resets the window and the period totals with the same filters', () => {
    const component = build().componentInstance;
    component.onFiltersChanged({ type: 'expense' });
    expect(windowSource.reset).toHaveBeenCalledWith({ type: 'expense' }, 'desc');
    expect(periodTotals.reset).toHaveBeenCalledWith({ type: 'expense' });
  });

  describe('the tx query param', () => {
    it('opens, scrolls to and edits the transaction named by the tx query param after the first window seed', fakeAsync(() => {
      const txn = createTransaction({ id: 'tx-9' });
      transactionService.getTransactionOnce.and.resolveTo(txn);
      windowSource.isInLoadedRange.and.returnValue(false);
      routeSnapshotParams = { tx: 'tx-9' };

      const fixture = build();
      fixture.detectChanges();
      fixture.componentInstance.onFiltersChanged({});
      tick();

      expect(transactionService.getTransactionOnce).toHaveBeenCalledWith('tx-9');
      expect(windowSource.jumpTo).toHaveBeenCalledWith(txn.date);
      expect(windowSource.requestScrollTo).toHaveBeenCalledWith('tx-9');
      expect(dialog.open).toHaveBeenCalledWith(TransactionFormComponent, jasmine.objectContaining({
        data: { mode: 'edit', transaction: txn },
      }));
    }));

    it('keeps the window in place when the target is already listed', fakeAsync(() => {
      const txn = createTransaction({ id: 'tx-5' });
      transactionService.getTransactionOnce.and.resolveTo(txn);
      windowSource.isInLoadedRange.and.returnValue(true);
      windowSource.visibleWindow.set([txn]);
      routeSnapshotParams = { tx: 'tx-5' };

      const fixture = build();
      fixture.detectChanges();
      fixture.componentInstance.onFiltersChanged({});
      tick();

      expect(windowSource.jumpTo).not.toHaveBeenCalled();
      expect(windowSource.refresh).not.toHaveBeenCalled();
      expect(windowSource.requestScrollTo).toHaveBeenCalledWith('tx-5');
      expect(dialog.open).toHaveBeenCalledWith(TransactionFormComponent, jasmine.objectContaining({
        data: { mode: 'edit', transaction: txn },
      }));
    }));

    it('toasts and opens nothing when the linked transaction is gone', fakeAsync(() => {
      transactionService.getTransactionOnce.and.resolveTo(null);
      routeSnapshotParams = { tx: 'tx-missing' };

      const fixture = build();
      fixture.detectChanges();
      fixture.componentInstance.onFiltersChanged({});
      tick();

      expect(notifications.info).toHaveBeenCalledWith('import.linkedTransactionGone');
      expect(dialog.open).not.toHaveBeenCalled();
      expect(windowSource.requestScrollTo).not.toHaveBeenCalled();
    }));

    it('says the transaction could not be opened when the linked-transaction fetch rejects', fakeAsync(() => {
      transactionService.getTransactionOnce.and.rejectWith(new Error('offline'));
      routeSnapshotParams = { tx: 'tx-err' };

      const fixture = build();
      fixture.detectChanges();
      fixture.componentInstance.onFiltersChanged({});
      tick();

      expect(notifications.error).toHaveBeenCalledWith('transactions.viewFailed', { durationMs: NOTIFICATION_DURATION_MS.error });
      expect(dialog.open).not.toHaveBeenCalled();
    }));

    it('consumes the tx param once', fakeAsync(() => {
      const txn = createTransaction({ id: 'tx-1' });
      transactionService.getTransactionOnce.and.resolveTo(txn);
      routeSnapshotParams = { tx: 'tx-1' };

      const fixture = build();
      fixture.detectChanges();
      fixture.componentInstance.onFiltersChanged({});
      tick();
      expect(dialog.open).toHaveBeenCalledTimes(1);

      dialog.open.calls.reset();
      transactionService.getTransactionOnce.calls.reset();
      fixture.componentInstance.onFiltersChanged({ type: 'expense' });
      tick();

      expect(transactionService.getTransactionOnce).not.toHaveBeenCalled();
      expect(dialog.open).not.toHaveBeenCalled();
    }));

    it('resolves the tx target with no live listener to fall back to', fakeAsync(() => {
      const txn = createTransaction({ id: 'tx-42' });
      transactionService.getTransactionOnce.and.resolveTo(txn);
      routeSnapshotParams = { tx: 'tx-42' };

      const fixture = build();
      fixture.detectChanges();
      fixture.componentInstance.onFiltersChanged({});
      tick();

      expect(windowSource.requestScrollTo)
        .withContext('only the one-shot read is stubbed: a read through the listener would call an undefined spy and throw first')
        .toHaveBeenCalledWith('tx-42');
    }));

    it('opens a tx that arrives with the page already up where the page stands, and strips it', fakeAsync(() => {
      const txn = createTransaction({ id: 'tx-7' });
      transactionService.getTransactionOnce.and.resolveTo(txn);
      windowSource.isInLoadedRange.and.returnValue(true);
      const fixture = build();
      fixture.detectChanges();

      queryParams$.next({ tx: 'tx-7' });
      tick();

      expect(windowSource.requestScrollTo).toHaveBeenCalledWith('tx-7');
      expect(dialog.open).toHaveBeenCalledWith(TransactionFormComponent, jasmine.objectContaining({
        data: { mode: 'edit', transaction: txn },
      }));
      expect(router.navigate).toHaveBeenCalledOnceWith([], jasmine.objectContaining({
        queryParams: { tx: null, action: null },
        queryParamsHandling: 'merge',
        replaceUrl: true,
      }));
    }));

    it("leaves the arrival's tx to the first window seed when the route's first answer carries it, and opens it again when it arrives later", fakeAsync(() => {
      const txn = createTransaction({ id: 'tx-9' });
      transactionService.getTransactionOnce.and.resolveTo(txn);
      routeSnapshotParams = { tx: 'tx-9' };
      const fixture = build();
      fixture.detectChanges();

      queryParams$.next({ tx: 'tx-9' });
      tick();
      expect(transactionService.getTransactionOnce).withContext('before the window is seeded').not.toHaveBeenCalled();
      expect(router.navigate).toHaveBeenCalledTimes(1);

      fixture.componentInstance.onFiltersChanged({});
      tick();
      expect(dialog.open).toHaveBeenCalledTimes(1);

      queryParams$.next({});
      queryParams$.next({ tx: 'tx-9' });
      tick();
      expect(dialog.open).withContext('the same row, asked for again').toHaveBeenCalledTimes(2);
    }));

    it('says so when a tx that arrives later cannot be read', fakeAsync(() => {
      transactionService.getTransactionOnce.and.rejectWith(new Error('offline'));
      const fixture = build();
      fixture.detectChanges();

      queryParams$.next({ tx: 'tx-err' });
      tick();

      expect(notifications.error).toHaveBeenCalledWith('transactions.viewFailed', { durationMs: NOTIFICATION_DURATION_MS.error });
      expect(dialog.open).not.toHaveBeenCalled();
    }));

    for (const [locale, words] of [
      ['en', "Couldn't open that transaction. Try again."],
      ['ja', 'その取引を開けませんでした。もう一度お試しください。'],
      ['tc', '無法開啟該筆交易。請再試一次。'],
    ] as [SupportedLocale, string][]) {
      it(`reads "${words}" in ${locale} for a tx that cannot be read, up long enough for its two sentences`, fakeAsync(() => {
        (TestBed.inject(TranslationService) as jasmine.SpyObj<TranslationService>).t.and.callFake(
          catalogTranslator(locale, { strict: true })
        );
        transactionService.getTransactionOnce.and.rejectWith(new Error('offline'));
        const fixture = build();
        fixture.detectChanges();

        queryParams$.next({ tx: 'tx-err' });
        tick();

        expect(notifications.error).toHaveBeenCalledOnceWith(words, {
          durationMs: NOTIFICATION_DURATION_MS.error + NOTICE_MS_PER_EXTRA_SENTENCE,
        });
        expect(announcer.announce).withContext('the notice is what announces it').not.toHaveBeenCalled();
      }));
    }

    it('widens to all dates when arriving with a tx target', () => {
      routeSnapshotParams = { tx: 'tx-9' };
      const fixture = build();
      fixture.detectChanges();
      expect(fixture.componentInstance.showAll()).toBeTrue();
    });

    it('the tx target wins over a date pre-filter', () => {
      routeSnapshotParams = { tx: 'tx-9', date: '2026-08-01' };
      const fixture = build();
      fixture.detectChanges();
      expect(fixture.componentInstance.showAll()).toBeTrue();
      expect(fixture.componentInstance.initialDate()).toBeUndefined();
    });

    describe('with a dialog already open', () => {
      /** A dialog as MatDialog lists it: what it holds and where its close stands. */
      const standing = (componentInstance: unknown, state: MatDialogState): void => {
        const ref = { componentInstance, getState: () => state } as MatDialogRef<unknown>;
        (dialog.openDialogs as MatDialogRef<unknown>[]).push(ref);
      };
      const aTransactionForm = (): unknown => Object.create(TransactionFormComponent.prototype);

      it('a tx that arrives in place while a transaction form is open asks for the scroll and opens no second form', fakeAsync(() => {
        transactionService.getTransactionOnce.and.resolveTo(createTransaction({ id: 'tx-7' }));
        standing(aTransactionForm(), MatDialogState.OPEN);
        const fixture = build();
        fixture.detectChanges();

        queryParams$.next({ tx: 'tx-7' });
        tick();

        expect(windowSource.requestScrollTo).toHaveBeenCalledOnceWith('tx-7');
        expect(dialog.open).not.toHaveBeenCalled();
      }));

      it('an arrival from another page with a transaction form still open asks for the scroll and opens no second form', fakeAsync(() => {
        transactionService.getTransactionOnce.and.resolveTo(createTransaction({ id: 'tx-9' }));
        standing(aTransactionForm(), MatDialogState.OPEN);
        routeSnapshotParams = { tx: 'tx-9' };
        const fixture = build();
        fixture.detectChanges();

        fixture.componentInstance.onFiltersChanged({});
        tick();

        expect(windowSource.requestScrollTo).toHaveBeenCalledOnceWith('tx-9');
        expect(dialog.open).not.toHaveBeenCalled();
      }));

      it('a transaction form that is closing does not stand in the way', fakeAsync(() => {
        const txn = createTransaction({ id: 'tx-7' });
        transactionService.getTransactionOnce.and.resolveTo(txn);
        standing(aTransactionForm(), MatDialogState.CLOSING);
        const fixture = build();
        fixture.detectChanges();

        queryParams$.next({ tx: 'tx-7' });
        tick();

        expect(windowSource.requestScrollTo).toHaveBeenCalledOnceWith('tx-7');
        expect(dialog.open).toHaveBeenCalledOnceWith(TransactionFormComponent, jasmine.objectContaining({
          data: { mode: 'edit', transaction: txn },
        }));
      }));

      it('another kind of dialog does not stand in the way', fakeAsync(() => {
        const txn = createTransaction({ id: 'tx-7' });
        transactionService.getTransactionOnce.and.resolveTo(txn);
        standing({}, MatDialogState.OPEN);
        const fixture = build();
        fixture.detectChanges();

        queryParams$.next({ tx: 'tx-7' });
        tick();

        expect(dialog.open).toHaveBeenCalledOnceWith(TransactionFormComponent, jasmine.objectContaining({
          data: { mode: 'edit', transaction: txn },
        }));
      }));

      it('a transaction form open behind another dialog still counts', fakeAsync(() => {
        transactionService.getTransactionOnce.and.resolveTo(createTransaction({ id: 'tx-7' }));
        standing(aTransactionForm(), MatDialogState.OPEN);
        standing({}, MatDialogState.OPEN);
        const fixture = build();
        fixture.detectChanges();

        queryParams$.next({ tx: 'tx-7' });
        tick();

        expect(windowSource.requestScrollTo).toHaveBeenCalledOnceWith('tx-7');
        expect(dialog.open).not.toHaveBeenCalled();
      }));
    });
  });

  describe('a tx whose row the filters hide', () => {
    const lunch = createTransaction({ id: 'tx-7', description: 'Lunch', categoryId: 'c1' });
    const hiding: TransactionFilters = { categoryId: 'c2' };
    const inJune: Transaction = { ...lunch, date: Timestamp.fromDate(new Date(2026, 5, 10)) };
    const december: TransactionFilters = { startDate: new Date(2026, 11, 1), endDate: new Date(2026, 11, 31) };
    const june: TransactionFilters = { startDate: new Date(2026, 5, 1), endDate: new Date(2026, 5, 30) };
    let page: TransactionsComponent;
    let standing: ReturnType<typeof build>;

    /** The window as a reset leaves it: the row is listed unless a category filter is set. */
    const resetShowsTheRowOnceUnfiltered = (): void => {
      windowSource.reset.and.callFake((filters: TransactionFilters = {}) => {
        windowSource.visibleWindow.set(filters.categoryId ? [] : [lunch]);
        return Promise.resolve();
      });
    };

    /** The page up, under `filters`, with the first window seed behind it. */
    const standingUnder = (filters: TransactionFilters): void => {
      const fixture = build();
      standing = fixture;
      fixture.detectChanges();
      page = fixture.componentInstance;
      page.onFiltersChanged(filters);
      tick();
      windowSource.reset.calls.reset();
    };

    const echo = (): void => {
      (TestBed.inject(TranslationService) as jasmine.SpyObj<TranslationService>).t.and.callFake(echoTranslation);
    };

    beforeEach(() => {
      transactionService.getTransactionOnce.and.resolveTo(lunch);
      windowSource.isInLoadedRange.and.returnValue(true);
    });

    it('clears the filters, says so once with the name, and lands on the row after the reset the clear causes', fakeAsync(() => {
      echo();
      resetShowsTheRowOnceUnfiltered();
      standingUnder(hiding);

      queryParams$.next({ tx: 'tx-7' });
      tick();

      expect(page.externalFilters()).toEqual({});
      expect(notifications.info).toHaveBeenCalledOnceWith(
        echoTranslation('transactions.filtersClearedToShow', { description: 'Lunch' })
      );
      expect(windowSource.requestScrollTo).withContext('before the cleared filters have reset the window').not.toHaveBeenCalled();
      expect(dialog.open).withContext('before the cleared filters have reset the window').not.toHaveBeenCalled();

      page.onFiltersChanged({});
      tick();

      expect(windowSource.reset).toHaveBeenCalledOnceWith({}, 'desc');
      expect(windowSource.reset).toHaveBeenCalledBefore(windowSource.requestScrollTo);
      expect(windowSource.requestScrollTo).toHaveBeenCalledOnceWith('tx-7');
      expect(dialog.open).toHaveBeenCalledOnceWith(TransactionFormComponent, jasmine.objectContaining({
        data: { mode: 'edit', transaction: lunch },
      }));
      expect(notifications.info).toHaveBeenCalledTimes(1);
    }));

    it('clears nothing, says nothing and opens nothing once the page has been left while the row was read', fakeAsync(() => {
      echo();
      resetShowsTheRowOnceUnfiltered();
      standingUnder(hiding);
      let answer: (row: Transaction) => void = () => undefined;
      transactionService.getTransactionOnce.and.returnValue(new Promise<Transaction>(resolve => (answer = resolve)));

      queryParams$.next({ tx: 'tx-7' });
      tick();
      standing.destroy();
      answer(lunch);
      tick();

      expect(page.externalFilters()).withContext('no cleared set handed to the panel').toBeUndefined();
      expect(notifications.info).not.toHaveBeenCalled();
      expect(windowSource.requestScrollTo).not.toHaveBeenCalled();
      expect(dialog.open).not.toHaveBeenCalled();
    }));

    it('raises no notice for a transaction that is gone once the page has been left while it was read', fakeAsync(() => {
      standingUnder({});
      let answer: (row: Transaction | null) => void = () => undefined;
      transactionService.getTransactionOnce.and.returnValue(
        new Promise<Transaction | null>(resolve => (answer = resolve))
      );

      queryParams$.next({ tx: 'tx-gone' });
      tick();
      standing.destroy();
      answer(null);
      tick();

      expect(notifications.info).not.toHaveBeenCalled();
      expect(announcer.announce).not.toHaveBeenCalled();
    }));

    it('raises no notice for a read that fails once the page has been left', fakeAsync(() => {
      standingUnder({});
      let fail: (error: Error) => void = () => undefined;
      transactionService.getTransactionOnce.and.returnValue(new Promise<Transaction | null>((_, reject) => (fail = reject)));

      queryParams$.next({ tx: 'tx-7' });
      tick();
      standing.destroy();
      fail(new Error('unavailable'));
      tick();

      expect(notifications.error).not.toHaveBeenCalled();
      expect(notifications.info).not.toHaveBeenCalled();
    }));

    it('opens no form over the next page when the page is left during the jump to a row the filters let through', fakeAsync(() => {
      transactionService.getTransactionOnce.and.resolveTo(inJune);
      let land: () => void = () => undefined;
      windowSource.jumpTo.and.returnValue(new Promise<void>(resolve => (land = resolve)));
      standingUnder(june);

      queryParams$.next({ tx: 'tx-7' });
      tick();
      expect(windowSource.jumpTo).withContext('the jump, out').toHaveBeenCalledTimes(1);
      standing.destroy();
      land();
      tick();

      expect(windowSource.requestScrollTo).not.toHaveBeenCalled();
      expect(dialog.open).not.toHaveBeenCalled();
      expect(notifications.info).not.toHaveBeenCalled();
    }));

    it('names an untitled row by the words for one', fakeAsync(() => {
      echo();
      transactionService.getTransactionOnce.and.resolveTo({ ...lunch, description: '' });
      standingUnder(hiding);

      queryParams$.next({ tx: 'tx-7' });
      tick();

      expect(notifications.info).toHaveBeenCalledOnceWith(
        echoTranslation('transactions.filtersClearedToShow', { description: 'transactions.untitledRow' })
      );
    }));

    describe('says which it was, the dates widened or the filters cleared', () => {
      const today = new Date();
      const datedToday: Transaction = { ...lunch, date: Timestamp.fromDate(today) };
      const lastMonth: TransactionFilters = {
        startDate: new Date(today.getFullYear(), today.getMonth() - 1, 1),
        endDate: new Date(today.getFullYear(), today.getMonth(), 0, 23, 59, 59, 999),
      };
      const widened = echoTranslation('transactions.datesWidenedToShow', { description: 'Lunch' });
      const cleared = echoTranslation('transactions.filtersClearedToShow', { description: 'Lunch' });

      for (const [label, filters, row, words] of [
        ['only a month set, the row dated outside it', december, inJune, widened],
        ['a start date alone, the row dated before it', { startDate: december.startDate }, inJune, widened],
        ['an end date alone, the row dated after it', { endDate: new Date(2026, 0, 31) }, inJune, widened],
        ["last month's window alone, the page left open over the 1st", lastMonth, datedToday, widened],
        ['a month and emptied boxes beside it', { ...december, searchQuery: '', tags: [], minAmount: null as unknown as number }, inJune, widened],
        ['a month and a type', { ...december, type: 'expense' }, inJune, cleared],
        ['a month and a search', { ...december, searchQuery: 'lun' }, inJune, cleared],
      ] as [string, TransactionFilters, Transaction, string][]) {
        it(`clears the filters and says "${words}" with ${label}`, fakeAsync(() => {
          echo();
          transactionService.getTransactionOnce.and.resolveTo(row);
          standingUnder(filters);

          queryParams$.next({ tx: 'tx-7' });
          tick();

          expect(page.externalFilters()).toEqual({});
          expect(notifications.info).toHaveBeenCalledOnceWith(words);
        }));
      }

      it('names an untitled row by the words for one when the dates were widened', fakeAsync(() => {
        echo();
        transactionService.getTransactionOnce.and.resolveTo({ ...inJune, description: '' });
        standingUnder(december);

        queryParams$.next({ tx: 'tx-7' });
        tick();

        expect(notifications.info).toHaveBeenCalledOnceWith(
          echoTranslation('transactions.datesWidenedToShow', { description: 'transactions.untitledRow' })
        );
      }));
    });

    it('changes no filter and says nothing for a row already shown', fakeAsync(() => {
      windowSource.visibleWindow.set([lunch]);
      standingUnder({ type: 'expense' });

      queryParams$.next({ tx: 'tx-7' });
      tick();

      expect(page.externalFilters()).toBeUndefined();
      expect(notifications.info).not.toHaveBeenCalled();
      expect(windowSource.refresh).not.toHaveBeenCalled();
      expect(windowSource.requestScrollTo).toHaveBeenCalledOnceWith('tx-7');
      expect(dialog.open).toHaveBeenCalledTimes(1);
    }));

    for (const [label, filters] of [
      ['no filter', {}],
      ['an amount box emptied to null', { minAmount: null as unknown as number, maxAmount: null as unknown as number }],
      ['an empty tag list and an empty search', { tags: [], searchQuery: '' }],
    ] as [string, TransactionFilters][]) {
      it(`clears nothing and says nothing with ${label} set, whether or not the row is shown`, fakeAsync(() => {
        standingUnder(filters);

        queryParams$.next({ tx: 'tx-7' });
        tick();

        expect(page.externalFilters()).toBeUndefined();
        expect(notifications.info).not.toHaveBeenCalled();
        expect(windowSource.requestScrollTo).toHaveBeenCalledOnceWith('tx-7');
        expect(dialog.open).toHaveBeenCalledTimes(1);
      }));
    }

    it('refreshes a window that holds the date before it looks for the row, and clears nothing when the refresh brings it', fakeAsync(() => {
      windowSource.refresh.and.callFake(() => {
        windowSource.visibleWindow.set([lunch]);
        return Promise.resolve();
      });
      standingUnder({ type: 'expense' });

      queryParams$.next({ tx: 'tx-7' });
      tick();

      expect(windowSource.refresh).toHaveBeenCalledTimes(1);
      expect(windowSource.jumpTo).not.toHaveBeenCalled();
      expect(windowSource.refresh).toHaveBeenCalledBefore(windowSource.requestScrollTo);
      expect(page.externalFilters()).toBeUndefined();
      expect(notifications.info).not.toHaveBeenCalled();
      expect(dialog.open).toHaveBeenCalledTimes(1);
    }));

    it('clears the filters when the refresh does not bring the row', fakeAsync(() => {
      standingUnder(hiding);

      queryParams$.next({ tx: 'tx-7' });
      tick();

      expect(windowSource.refresh).toHaveBeenCalledTimes(1);
      expect(page.externalFilters()).toEqual({});
      expect(notifications.info).toHaveBeenCalledTimes(1);
    }));

    it('jumps to a date the window does not hold, and clears the filters when their dates leave the row out', fakeAsync(() => {
      transactionService.getTransactionOnce.and.resolveTo(inJune);
      windowSource.isInLoadedRange.and.returnValue(false);
      standingUnder(december);

      queryParams$.next({ tx: 'tx-7' });
      tick();

      expect(windowSource.jumpTo).toHaveBeenCalledOnceWith(inJune.date);
      expect(windowSource.refresh).not.toHaveBeenCalled();
      expect(page.externalFilters()).toEqual({});
      expect(notifications.info).toHaveBeenCalledTimes(1);
    }));

    it('clears nothing when the jump brings the row', fakeAsync(() => {
      windowSource.isInLoadedRange.and.returnValue(false);
      windowSource.jumpTo.and.callFake(() => {
        windowSource.visibleWindow.set([lunch]);
        return Promise.resolve();
      });
      standingUnder({ type: 'expense' });

      queryParams$.next({ tx: 'tx-7' });
      tick();

      expect(page.externalFilters()).toBeUndefined();
      expect(notifications.info).not.toHaveBeenCalled();
      expect(windowSource.requestScrollTo).toHaveBeenCalledOnceWith('tx-7');
    }));

    it('jumps to a row the filters let through and the window lacks, clears nothing and says nothing', fakeAsync(() => {
      transactionService.getTransactionOnce.and.resolveTo(inJune);
      standingUnder(june);

      queryParams$.next({ tx: 'tx-7' });
      tick();

      expect(windowSource.refresh).toHaveBeenCalledTimes(1);
      expect(windowSource.jumpTo).toHaveBeenCalledOnceWith(inJune.date);
      expect(windowSource.refresh).toHaveBeenCalledBefore(windowSource.jumpTo);
      expect(windowSource.jumpTo).toHaveBeenCalledBefore(windowSource.requestScrollTo);
      expect(page.externalFilters()).toBeUndefined();
      expect(notifications.info).not.toHaveBeenCalled();
      expect(windowSource.requestScrollTo).toHaveBeenCalledOnceWith('tx-7');
      expect(dialog.open).toHaveBeenCalledTimes(1);
    }));

    it('jumps once to a date the window does not hold and clears nothing when the filters let the row through', fakeAsync(() => {
      transactionService.getTransactionOnce.and.resolveTo(inJune);
      windowSource.isInLoadedRange.and.returnValue(false);
      windowSource.jumpTo.and.callFake(() => {
        windowSource.isInLoadedRange.and.returnValue(true);
        return Promise.resolve();
      });
      standingUnder({ ...june, type: 'expense', searchQuery: 'lun' });

      queryParams$.next({ tx: 'tx-7' });
      tick();

      expect(windowSource.jumpTo).toHaveBeenCalledOnceWith(inJune.date);
      expect(page.externalFilters()).toBeUndefined();
      expect(notifications.info).not.toHaveBeenCalled();
      expect(dialog.open).toHaveBeenCalledTimes(1);
    }));

    for (const [label, failing] of [
      ['a refresh', 'refresh'],
      ['a jump', 'jumpTo'],
    ] as [string, 'refresh' | 'jumpTo'][]) {
      it(`clears nothing and says nothing when ${label} fails, whatever the filters`, fakeAsync(() => {
        windowSource.isInLoadedRange.and.returnValue(failing === 'refresh');
        windowSource[failing].and.callFake(() => {
          windowSource.loadError.set('initial');
          return Promise.resolve();
        });
        standingUnder(hiding);

        queryParams$.next({ tx: 'tx-7' });
        tick();

        expect(windowSource[failing]).toHaveBeenCalledTimes(1);
        expect(page.externalFilters()).toBeUndefined();
        expect(notifications.info).not.toHaveBeenCalled();
        expect(windowSource.requestScrollTo).toHaveBeenCalledOnceWith('tx-7');
        expect(dialog.open).toHaveBeenCalledTimes(1);
      }));
    }

    for (const [label, filters] of [
      ['a search the row does not answer', { searchQuery: 'dinner' }],
      ['an amount floor above the row', { minAmount: lunch.amount + 1 }],
      ['a tag the row does not carry', { tags: ['work'] }],
      ['a type the row is not', { type: 'income' }],
    ] as [string, TransactionFilters][]) {
      it(`clears the filters under ${label}`, fakeAsync(() => {
        standingUnder(filters);

        queryParams$.next({ tx: 'tx-7' });
        tick();

        expect(windowSource.jumpTo).not.toHaveBeenCalled();
        expect(page.externalFilters()).toEqual({});
        expect(notifications.info).toHaveBeenCalledTimes(1);
      }));
    }

    it('clears the filters for a row the window holds and its search leaves out, though the row alone would answer it', fakeAsync(() => {
      windowSource.refresh.and.callFake(() => {
        windowSource.window.set([lunch]);
        return Promise.resolve();
      });
      standingUnder({ searchQuery: 'lunch' });

      queryParams$.next({ tx: 'tx-7' });
      tick();

      expect(windowSource.jumpTo).not.toHaveBeenCalled();
      expect(page.externalFilters()).toEqual({});
      expect(notifications.info).toHaveBeenCalledTimes(1);
    }));

    describe("a row that answers the search by its typo pass alone and that the window lacks (#678)", () => {
      const exact = createTransaction({ id: 'tx-9', description: 'Lunxh bar', categoryId: 'c1' });

      /** The jump brings the row beside one that answers the search exactly, which leaves the typo-only row out. */
      const jumpBringsItUnlisted = (): void => {
        windowSource.jumpTo.and.callFake(() => {
          windowSource.window.set([exact, lunch]);
          return Promise.resolve();
        });
      };

      it('looks again after the jump, and clears the filters when the row came in unlisted', fakeAsync(() => {
        echo();
        jumpBringsItUnlisted();
        standingUnder({ searchQuery: 'lunxh' });

        queryParams$.next({ tx: 'tx-7' });
        tick();

        expect(windowSource.jumpTo).withContext('the jump, taken since the row alone answers the search').toHaveBeenCalledOnceWith(lunch.date);
        expect(page.externalFilters()).withContext('the filters, cleared after the jump').toEqual({});
        expect(notifications.info).toHaveBeenCalledOnceWith(
          echoTranslation('transactions.filtersClearedToShow', { description: 'Lunch' })
        );
        expect(dialog.open).withContext('before the cleared set').not.toHaveBeenCalled();

        page.onFiltersChanged({});
        tick();

        expect(windowSource.requestScrollTo).toHaveBeenCalledOnceWith('tx-7');
        expect(dialog.open).toHaveBeenCalledTimes(1);
        expect(notifications.info).toHaveBeenCalledTimes(1);
      }));

      it('clears nothing after the jump when the row came in listed', fakeAsync(() => {
        windowSource.jumpTo.and.callFake(() => {
          windowSource.window.set([lunch]);
          windowSource.visibleWindow.set([lunch]);
          return Promise.resolve();
        });
        standingUnder({ searchQuery: 'lunxh' });

        queryParams$.next({ tx: 'tx-7' });
        tick();

        expect(page.externalFilters()).toBeUndefined();
        expect(notifications.info).not.toHaveBeenCalled();
        expect(dialog.open).toHaveBeenCalledTimes(1);
      }));

      it('clears nothing after a jump that failed', fakeAsync(() => {
        windowSource.jumpTo.and.callFake(() => {
          windowSource.window.set([exact, lunch]);
          windowSource.loadError.set('initial');
          return Promise.resolve();
        });
        standingUnder({ searchQuery: 'lunxh' });

        queryParams$.next({ tx: 'tx-7' });
        tick();

        expect(page.externalFilters()).toBeUndefined();
        expect(notifications.info).not.toHaveBeenCalled();
      }));

      it('does not clear a second time on the pass after a clear, when the search is typed again during that pass\'s jump', fakeAsync(() => {
        jumpBringsItUnlisted();
        standingUnder({ searchQuery: 'lunxh' });
        queryParams$.next({ tx: 'tx-7' });
        tick();
        const cleared = page.externalFilters();
        windowSource.jumpTo.calls.reset();
        windowSource.jumpTo.and.callFake(() => {
          page.onFiltersChanged({ searchQuery: 'lunxh' });
          windowSource.window.set([exact, lunch]);
          return Promise.resolve();
        });

        page.onFiltersChanged({ searchQuery: '' });
        tick();

        expect(windowSource.jumpTo).withContext('the jump of the pass after the clear').toHaveBeenCalledTimes(1);
        expect(page.externalFilters()).withContext('the one clear').toBe(cleared);
        expect(notifications.info).toHaveBeenCalledTimes(1);
        expect(dialog.open).withContext('a form under the search the reader typed since').not.toHaveBeenCalled();
      }));
    });

    it('reads a search against the category name the row shows', fakeAsync(() => {
      categoryService.categories.set([createCategory({ id: 'c1', name: 'Eating out' })]);
      standingUnder({ searchQuery: 'eating' });

      queryParams$.next({ tx: 'tx-7' });
      tick();

      expect(windowSource.jumpTo).toHaveBeenCalledOnceWith(lunch.date);
      expect(page.externalFilters()).toBeUndefined();
      expect(notifications.info).not.toHaveBeenCalled();
    }));

    describe('with another read of the window out (#678)', () => {
      it("waits for the refresh a save started before it looks at the window, and reads no second time when that refresh brought the row", fakeAsync(() => {
        standingUnder(hiding);
        let land: () => void = () => undefined;
        windowSource.settled.and.returnValue(new Promise<void>(resolve => (land = resolve)));
        windowSource.isInLoadedRange.calls.reset();

        queryParams$.next({ tx: 'tx-7' });
        tick();

        expect(windowSource.isInLoadedRange).withContext('the window, read while the save\'s refresh is out').not.toHaveBeenCalled();
        expect(windowSource.refresh).withContext('a refresh that would replace the save\'s').not.toHaveBeenCalled();
        expect(page.externalFilters()).withContext('filters cleared on the stale window').toBeUndefined();
        expect(notifications.info).not.toHaveBeenCalled();

        windowSource.visibleWindow.set([lunch]);
        windowSource.settled.and.resolveTo(undefined);
        land();
        tick();

        expect(windowSource.refresh).withContext('reads of its own, the row listed').not.toHaveBeenCalled();
        expect(windowSource.jumpTo).not.toHaveBeenCalled();
        expect(page.externalFilters()).toBeUndefined();
        expect(notifications.info).not.toHaveBeenCalled();
        expect(windowSource.requestScrollTo).toHaveBeenCalledOnceWith('tx-7');
        expect(dialog.open).toHaveBeenCalledTimes(1);
      }));

      for (const [label, read] of [['refresh', 'refresh'], ['jump', 'jumpTo']] as const) {
        it(`waits again when a newer read replaced its own ${label} unanswered, and decides on what that one drew`, fakeAsync(() => {
          standingUnder(hiding);
          windowSource.isInLoadedRange.and.returnValue(read === 'refresh');
          let land: () => void = () => undefined;
          windowSource[read].and.callFake(() => {
            windowSource.settled.and.returnValue(new Promise<void>(resolve => (land = resolve)));
            return Promise.resolve();
          });

          queryParams$.next({ tx: 'tx-7' });
          tick();

          expect(windowSource[read]).toHaveBeenCalledTimes(1);
          expect(page.externalFilters()).withContext('filters cleared while the newer read is out').toBeUndefined();
          expect(dialog.open).not.toHaveBeenCalled();

          windowSource.visibleWindow.set([lunch]);
          windowSource.settled.and.resolveTo(undefined);
          land();
          tick();

          expect(page.externalFilters()).toBeUndefined();
          expect(notifications.info).not.toHaveBeenCalled();
          expect(windowSource.requestScrollTo).toHaveBeenCalledOnceWith('tx-7');
          expect(dialog.open).toHaveBeenCalledTimes(1);
        }));
      }

      it('does nothing once the page has been left while it waited', fakeAsync(() => {
        standingUnder(hiding);
        let land: () => void = () => undefined;
        windowSource.settled.and.returnValue(new Promise<void>(resolve => (land = resolve)));

        queryParams$.next({ tx: 'tx-7' });
        tick();
        standing.destroy();
        land();
        tick();

        expect(windowSource.refresh).not.toHaveBeenCalled();
        expect(page.externalFilters()).toBeUndefined();
        expect(notifications.info).not.toHaveBeenCalled();
        expect(dialog.open).not.toHaveBeenCalled();
      }));

      it('says at once that a transaction is gone, without waiting for the window', fakeAsync(() => {
        standingUnder({});
        transactionService.getTransactionOnce.and.resolveTo(null);
        windowSource.settled.and.returnValue(new Promise<void>(() => undefined));

        queryParams$.next({ tx: 'tx-gone' });
        tick();

        expect(notifications.info).toHaveBeenCalledTimes(1);
      }));
    });

    describe('a row on a day the window holds only part of, with no filter set (#678)', () => {
      it('jumps to its date once the refresh has not brought it, clears nothing and says nothing', fakeAsync(() => {
        standingUnder({});

        queryParams$.next({ tx: 'tx-7' });
        tick();

        expect(windowSource.refresh).toHaveBeenCalledTimes(1);
        expect(windowSource.jumpTo).toHaveBeenCalledOnceWith(lunch.date);
        expect(windowSource.refresh).toHaveBeenCalledBefore(windowSource.jumpTo);
        expect(windowSource.jumpTo).toHaveBeenCalledBefore(windowSource.requestScrollTo);
        expect(page.externalFilters()).toBeUndefined();
        expect(notifications.info).not.toHaveBeenCalled();
        expect(windowSource.requestScrollTo).toHaveBeenCalledOnceWith('tx-7');
        expect(dialog.open).toHaveBeenCalledTimes(1);
      }));

      it('does not jump when the refresh brought the row', fakeAsync(() => {
        windowSource.refresh.and.callFake(() => {
          windowSource.visibleWindow.set([lunch]);
          return Promise.resolve();
        });
        standingUnder({});

        queryParams$.next({ tx: 'tx-7' });
        tick();

        expect(windowSource.jumpTo).not.toHaveBeenCalled();
        expect(dialog.open).toHaveBeenCalledTimes(1);
      }));

      it('does not jump when the refresh failed: the list says so, and a second read would take its error down', fakeAsync(() => {
        windowSource.refresh.and.callFake(() => {
          windowSource.loadError.set('initial');
          return Promise.resolve();
        });
        standingUnder({});

        queryParams$.next({ tx: 'tx-7' });
        tick();

        expect(windowSource.jumpTo).not.toHaveBeenCalled();
      }));

      it('does not jump a second time to a date the window did not hold', fakeAsync(() => {
        windowSource.isInLoadedRange.and.returnValue(false);
        windowSource.jumpTo.and.callFake(() => {
          windowSource.isInLoadedRange.and.returnValue(true);
          return Promise.resolve();
        });
        standingUnder({});

        queryParams$.next({ tx: 'tx-7' });
        tick();

        expect(windowSource.jumpTo).toHaveBeenCalledTimes(1);
        expect(windowSource.refresh).not.toHaveBeenCalled();
        expect(dialog.open).toHaveBeenCalledTimes(1);
      }));

      it('jumps again when its own jump was replaced, the sort flipped before it landed, and the window that settled does not hold the date', fakeAsync(() => {
        windowSource.isInLoadedRange.and.returnValue(false);
        windowSource.jumpTo.and.callFake(() => {
          windowSource.jumpTo.and.callFake(() => {
            windowSource.isInLoadedRange.and.returnValue(true);
            windowSource.visibleWindow.set([lunch]);
            return Promise.resolve();
          });
          page.onDateSortChange('asc');
          return Promise.resolve();
        });
        standingUnder({});

        queryParams$.next({ tx: 'tx-7' });
        tick();

        expect(windowSource.jumpTo).withContext('the jump the sort replaced, and the one after it').toHaveBeenCalledTimes(2);
        expect(windowSource.refresh).not.toHaveBeenCalled();
        expect(windowSource.requestScrollTo).toHaveBeenCalledOnceWith('tx-7');
        expect(dialog.open).toHaveBeenCalledTimes(1);
      }));

      it('jumps after the clear too, for a row the cleared window still lacks', fakeAsync(() => {
        standingUnder(hiding);
        queryParams$.next({ tx: 'tx-7' });
        tick();
        expect(windowSource.jumpTo).withContext('before the cleared set').not.toHaveBeenCalled();

        page.onFiltersChanged({});
        tick();

        expect(windowSource.jumpTo).toHaveBeenCalledOnceWith(lunch.date);
        expect(windowSource.jumpTo).toHaveBeenCalledBefore(windowSource.requestScrollTo);
        expect(notifications.info).withContext('the one notice, of the clear').toHaveBeenCalledTimes(1);
        expect(dialog.open).toHaveBeenCalledTimes(1);
      }));

      it('opens no form over the next page when the page is left during that jump', fakeAsync(() => {
        let land: () => void = () => undefined;
        windowSource.jumpTo.and.returnValue(new Promise<void>(resolve => (land = resolve)));
        standingUnder({});

        queryParams$.next({ tx: 'tx-7' });
        tick();
        expect(windowSource.jumpTo).withContext('the jump, out').toHaveBeenCalledTimes(1);
        standing.destroy();
        land();
        tick();

        expect(windowSource.requestScrollTo).not.toHaveBeenCalled();
        expect(dialog.open).not.toHaveBeenCalled();
      }));
    });

    it('clears once: a row still not shown after the reset is asked for and opened, with no second clear or notice', fakeAsync(() => {
      standingUnder(hiding);
      queryParams$.next({ tx: 'tx-7' });
      tick();
      const cleared = page.externalFilters();

      page.onFiltersChanged({});
      tick();

      expect(page.externalFilters()).withContext('the one clear, not a second').toBe(cleared);
      expect(notifications.info).toHaveBeenCalledTimes(1);
      expect(windowSource.requestScrollTo).toHaveBeenCalledOnceWith('tx-7');
      expect(dialog.open).toHaveBeenCalledTimes(1);
    }));

    it('lands once after the clear: a later filter change replays nothing, and a later View may clear again', fakeAsync(() => {
      resetShowsTheRowOnceUnfiltered();
      standingUnder(hiding);
      queryParams$.next({ tx: 'tx-7' });
      tick();
      page.onFiltersChanged({});
      tick();
      expect(dialog.open).toHaveBeenCalledTimes(1);

      page.onFiltersChanged(hiding);
      tick();
      expect(dialog.open).withContext('a filter change after the landing').toHaveBeenCalledTimes(1);
      expect(notifications.info).toHaveBeenCalledTimes(1);

      queryParams$.next({});
      queryParams$.next({ tx: 'tx-7' });
      tick();
      expect(notifications.info).withContext('View pressed again under a filter that hides the row').toHaveBeenCalledTimes(2);
    }));

    for (const [label, between] of [
      ['a search the panel committed on its timer', { ...hiding, searchQuery: 'dinner' }],
      ['an amount the panel committed on its timer', { ...hiding, minAmount: 5 }],
      ['the filters that hid the row, sent again', hiding],
    ] as [string, TransactionFilters][]) {
      it(`keeps the landing when ${label} arrives before the panel has taken the cleared set, opens nothing under it, and lands on the cleared set (#678)`, fakeAsync(() => {
        resetShowsTheRowOnceUnfiltered();
        standingUnder(hiding);
        queryParams$.next({ tx: 'tx-7' });
        tick();
        transactionService.getTransactionOnce.calls.reset();

        page.onFiltersChanged(between);
        tick();

        expect(windowSource.reset).toHaveBeenCalledOnceWith(between, 'desc');
        expect(transactionService.getTransactionOnce).withContext('under the set that is not the cleared one').not.toHaveBeenCalled();
        expect(dialog.open).withContext('under the set that is not the cleared one').not.toHaveBeenCalled();

        page.onFiltersChanged({});
        tick();

        expect(windowSource.requestScrollTo).toHaveBeenCalledOnceWith('tx-7');
        expect(dialog.open).toHaveBeenCalledTimes(1);

        page.onFiltersChanged({ type: 'income' });
        tick();
        page.onFiltersChanged({});
        tick();

        expect(dialog.open).withContext('on any later set').toHaveBeenCalledTimes(1);
        expect(page.externalFilters()).withContext('the one clear').toEqual({});
        expect(notifications.info).toHaveBeenCalledTimes(1);
      }));
    }

    for (const [label, handed] of [
      ['an insight chip', { searchQuery: 'dinner' }],
      ['a filter set that would show the row', { type: 'expense' }],
    ] as [string, TransactionFilters][]) {
      it(`lets go of the landing when ${label} is handed to the panel in the place of the cleared set, and opens nothing later`, fakeAsync(() => {
        resetShowsTheRowOnceUnfiltered();
        standingUnder(hiding);
        queryParams$.next({ tx: 'tx-7' });
        tick();
        transactionService.getTransactionOnce.calls.reset();

        page.applyExternalFilters(handed);
        page.onFiltersChanged(handed);
        tick();

        expect(windowSource.reset).toHaveBeenCalledOnceWith(handed, 'desc');
        expect(transactionService.getTransactionOnce).withContext('under the set that is not the cleared one').not.toHaveBeenCalled();

        page.onFiltersChanged({});
        tick();
        page.onFiltersChanged({ type: 'income' });
        tick();

        expect(transactionService.getTransactionOnce).withContext('on any later set').not.toHaveBeenCalled();
        expect(windowSource.requestScrollTo).not.toHaveBeenCalled();
        expect(dialog.open).not.toHaveBeenCalled();
        expect(notifications.info).toHaveBeenCalledTimes(1);
      }));
    }

    it("opens no form when the reader's own search is committed while the pass after the clear still reads the window", fakeAsync(() => {
      resetShowsTheRowOnceUnfiltered();
      standingUnder(hiding);
      queryParams$.next({ tx: 'tx-7' });
      tick();
      let land: () => void = () => undefined;
      windowSource.settled.and.returnValue(new Promise<void>(resolve => (land = resolve)));

      page.onFiltersChanged({});
      tick();
      expect(windowSource.settled).withContext('the pass after the clear, waiting on the window').toHaveBeenCalled();
      expect(dialog.open).not.toHaveBeenCalled();

      page.onFiltersChanged({ searchQuery: 'dinner' });
      windowSource.settled.and.resolveTo(undefined);
      land();
      tick();

      expect(windowSource.requestScrollTo).withContext('a row the reader\'s search leaves out').not.toHaveBeenCalled();
      expect(dialog.open).withContext('a form over a list without its row').not.toHaveBeenCalled();
      expect(notifications.info).withContext('the one notice, of the clear').toHaveBeenCalledTimes(1);
    }));

    it('takes a set whose keys hold nothing as the cleared set', fakeAsync(() => {
      resetShowsTheRowOnceUnfiltered();
      standingUnder(hiding);
      queryParams$.next({ tx: 'tx-7' });
      tick();

      page.onFiltersChanged({ searchQuery: '', tags: [] });
      tick();

      expect(windowSource.requestScrollTo).toHaveBeenCalledOnceWith('tx-7');
      expect(dialog.open).toHaveBeenCalledTimes(1);
    }));

    it('a second View before the cleared set takes the place of the first, and only its row is opened', fakeAsync(() => {
      const dinner = createTransaction({ id: 'tx-8', description: 'Dinner', categoryId: 'c1' });
      transactionService.getTransactionOnce.and.callFake((id: string) => Promise.resolve(id === 'tx-8' ? dinner : lunch));
      standingUnder(hiding);
      queryParams$.next({ tx: 'tx-7' });
      tick();
      queryParams$.next({});
      queryParams$.next({ tx: 'tx-8' });
      tick();

      page.onFiltersChanged({});
      tick();
      page.onFiltersChanged({});
      tick();

      expect(windowSource.requestScrollTo).toHaveBeenCalledOnceWith('tx-8');
      expect(dialog.open).toHaveBeenCalledOnceWith(TransactionFormComponent, jasmine.objectContaining({
        data: { mode: 'edit', transaction: dinner },
      }));
    }));

    it("lands an arrival's tx on the first set the panel sends, whatever it holds", fakeAsync(() => {
      windowSource.visibleWindow.set([lunch]);
      routeSnapshotParams = { tx: 'tx-7' };
      const fixture = build();
      fixture.detectChanges();

      fixture.componentInstance.onFiltersChanged({ type: 'expense' });
      tick();

      expect(windowSource.requestScrollTo).toHaveBeenCalledOnceWith('tx-7');
      expect(dialog.open).toHaveBeenCalledTimes(1);
    }));

    describe("while a delete's Undo waits", () => {
      const coffee = createTransaction({ id: 'coffee', description: 'Coffee' });
      const list = jasmine.createSpyObj<Pick<TransactionListComponent, 'deleteFailed' | 'deleteUndone' | 'deleteTooLate'>>(
        'list',
        ['deleteFailed', 'deleteUndone', 'deleteTooLate']
      );

      it('clears the filters and lands on the row with no notice to take the place of the Undo', fakeAsync(() => {
        resetShowsTheRowOnceUnfiltered();
        standingUnder(hiding);
        void page.onDeleteTransaction(coffee, list);

        queryParams$.next({ tx: 'tx-7' });
        tick();

        expect(page.externalFilters()).toEqual({});
        expect(notifications.info).not.toHaveBeenCalled();

        page.onFiltersChanged({});
        tick();

        expect(windowSource.requestScrollTo).toHaveBeenCalledOnceWith('tx-7');
        expect(dialog.open).toHaveBeenCalledTimes(1);
        expect(notifications.info).not.toHaveBeenCalled();
        expect(notices.length).withContext('the Undo notice, the only one').toBe(1);
        expect(transactionService.deleteTransaction).not.toHaveBeenCalled();

        tick(UNDO_WINDOW_MS);
      }));

      it('widens the dates and raises neither notice in the place of the Undo', fakeAsync(() => {
        echo();
        transactionService.getTransactionOnce.and.resolveTo(inJune);
        standingUnder(december);
        void page.onDeleteTransaction(coffee, list);

        queryParams$.next({ tx: 'tx-7' });
        tick();

        expect(page.externalFilters()).toEqual({});
        expect(notifications.info).not.toHaveBeenCalled();
        expect(notices.length).withContext('the Undo notice, the only one').toBe(1);

        tick(UNDO_WINDOW_MS);
      }));

      it('says the filters were cleared once the delete has been undone', fakeAsync(() => {
        standingUnder(hiding);
        void page.onDeleteTransaction(coffee, list);
        notices[0].press();
        flushMicrotasks();

        queryParams$.next({ tx: 'tx-7' });
        tick();

        expect(page.externalFilters()).toEqual({});
        expect(notifications.info).toHaveBeenCalledTimes(1);
      }));

      it('says the filters were cleared once the delete has been carried out', fakeAsync(() => {
        standingUnder(hiding);
        void page.onDeleteTransaction(coffee, list);
        tick(UNDO_WINDOW_MS);
        expect(transactionService.deleteTransaction).toHaveBeenCalledTimes(1);

        queryParams$.next({ tx: 'tx-7' });
        tick();

        expect(page.externalFilters()).toEqual({});
        expect(notifications.info).toHaveBeenCalledTimes(1);
      }));

      it('opens nothing and raises no notice for a transaction that is gone', fakeAsync(() => {
        transactionService.getTransactionOnce.and.resolveTo(null);
        standingUnder({});
        void page.onDeleteTransaction(coffee, list);

        queryParams$.next({ tx: 'tx-gone' });
        tick();

        expect(notifications.info).not.toHaveBeenCalled();
        expect(dialog.open).not.toHaveBeenCalled();

        tick(UNDO_WINDOW_MS);
      }));

      it('says once, as an event, that the transaction is gone, and leaves the Undo and its window', fakeAsync(() => {
        transactionService.getTransactionOnce.and.resolveTo(null);
        standingUnder({});
        void page.onDeleteTransaction(coffee, list);

        queryParams$.next({ tx: 'tx-gone' });
        tick();

        expect(announcer.announce).toHaveBeenCalledOnceWith('import.linkedTransactionGone');
        expect(notifications.info).not.toHaveBeenCalled();
        expect(dialog.open).not.toHaveBeenCalled();
        expect(notices.length).withContext('the Undo notice, the only one').toBe(1);

        tick(UNDO_WINDOW_MS - 1);
        expect(transactionService.deleteTransaction).withContext('before the window has run out').not.toHaveBeenCalled();
        tick(1);
        expect(transactionService.deleteTransaction).toHaveBeenCalledTimes(1);
      }));

      it('keeps the sentence for a transaction that is gone when a count is announced before its turn', fakeAsync(() => {
        const placed: string[] = [];
        spyOn(TestBed.inject(LiveAnnouncer), 'announce').and.callFake((message: string) => {
          placed.push(message);
          return Promise.resolve();
        });
        const real = TestBed.runInInjectionContext(() => new AnnouncerService());
        announcer.announce.and.callFake((...said) => real.announce(...said));
        transactionService.getTransactionOnce.and.resolveTo(null);
        standingUnder({});
        void page.onDeleteTransaction(coffee, list);
        real.announce('Transaction deleted');

        queryParams$.next({ tx: 'tx-gone' });
        flushMicrotasks();
        real.announce('12 transactions', 'polite', 'replace');
        expect(placed).withContext('while the first still has the region').toEqual(['Transaction deleted']);
        tick(3 * ANNOUNCEMENT_GAP_MS);

        expect(placed).toEqual(['Transaction deleted', 'import.linkedTransactionGone', '12 transactions']);

        tick(UNDO_WINDOW_MS);
      }));

      for (const [label, key, row, filters] of [
        ['the filters were cleared', 'transactions.filtersClearedToShow', lunch, hiding],
        ['all dates are shown', 'transactions.datesWidenedToShow', inJune, december],
      ] as [string, string, Transaction, TransactionFilters][]) {
        it(`says once, as an event, that ${label}, and opens the row`, fakeAsync(() => {
          echo();
          transactionService.getTransactionOnce.and.resolveTo(row);
          standingUnder(filters);
          void page.onDeleteTransaction(coffee, list);

          queryParams$.next({ tx: 'tx-7' });
          tick();
          page.onFiltersChanged({});
          tick();

          expect(announcer.announce).toHaveBeenCalledOnceWith(echoTranslation(key, { description: 'Lunch' }));
          expect(notifications.info).not.toHaveBeenCalled();
          expect(notices.length).withContext('the Undo notice, the only one').toBe(1);
          expect(dialog.open).toHaveBeenCalledOnceWith(TransactionFormComponent, jasmine.objectContaining({
            data: { mode: 'edit', transaction: row },
          }));

          tick(UNDO_WINDOW_MS);
        }));
      }

      it('takes the row that is itself waiting for one that is gone: says so, clears no filter and opens no form', fakeAsync(() => {
        standingUnder(hiding);
        void page.onDeleteTransaction(lunch, list);

        queryParams$.next({ tx: 'tx-7' });
        tick();

        expect(announcer.announce).toHaveBeenCalledOnceWith('import.linkedTransactionGone');
        expect(notifications.info).not.toHaveBeenCalled();
        expect(page.externalFilters()).toBeUndefined();
        expect(windowSource.requestScrollTo).not.toHaveBeenCalled();
        expect(dialog.open).not.toHaveBeenCalled();

        tick(UNDO_WINDOW_MS);
      }));

      it('opens the row again once its own delete has been undone', fakeAsync(() => {
        windowSource.visibleWindow.set([lunch]);
        standingUnder({});
        void page.onDeleteTransaction(lunch, list);
        notices[0].press();
        flushMicrotasks();
        announcer.announce.calls.reset();

        queryParams$.next({ tx: 'tx-7' });
        tick();

        expect(announcer.announce).not.toHaveBeenCalled();
        expect(dialog.open).toHaveBeenCalledTimes(1);
      }));

      for (const [label, read, filters] of [
        ['the jump to its date is out', 'jumpTo', {}],
        ['the refresh is out', 'refresh', {}],
        ['the jump is out, under filters that hide it', 'jumpTo', hiding],
      ] as [string, 'jumpTo' | 'refresh', TransactionFilters][]) {
        it(`opens no form over a row confirmed for deletion while ${label}, and says it is gone`, fakeAsync(() => {
          let land: () => void = () => undefined;
          windowSource.isInLoadedRange.and.returnValue(read === 'refresh');
          windowSource[read].and.returnValue(new Promise<void>(resolve => (land = resolve)));
          standingUnder(filters);

          queryParams$.next({ tx: 'tx-7' });
          tick();
          expect(windowSource[read]).toHaveBeenCalledTimes(1);
          void page.onDeleteTransaction(lunch, list);
          windowSource[read].and.resolveTo(undefined);
          land();
          tick();

          expect(announcer.announce).toHaveBeenCalledOnceWith('import.linkedTransactionGone');
          expect(notifications.info).not.toHaveBeenCalled();
          expect(page.externalFilters()).toBeUndefined();
          expect(windowSource.requestScrollTo).not.toHaveBeenCalled();
          expect(dialog.open).not.toHaveBeenCalled();

          tick(UNDO_WINDOW_MS);
        }));
      }

      it('says nothing over the page the reader went to while the row was read', fakeAsync(() => {
        standingUnder({});
        transactionService.deleteTransaction.and.returnValue(new Promise<void>(() => undefined));
        let answer: (row: Transaction | null) => void = () => undefined;
        transactionService.getTransactionOnce.and.returnValue(
          new Promise<Transaction | null>(resolve => (answer = resolve))
        );
        void page.onDeleteTransaction(coffee, list);
        queryParams$.next({ tx: 'tx-gone' });
        tick();

        standing.destroy();
        answer(null);
        tick();

        expect(announcer.announce).not.toHaveBeenCalled();
        expect(notifications.info).not.toHaveBeenCalled();

        tick(UNDO_WINDOW_MS);
      }));

      it('says assertively that a row could not be read, raising no notice, so the delete can still be undone', fakeAsync(() => {
        transactionService.getTransactionOnce.and.rejectWith(new Error('offline'));
        standingUnder({});
        void page.onDeleteTransaction(coffee, list);
        list.deleteUndone.calls.reset();

        queryParams$.next({ tx: 'tx-err' });
        tick();

        expect(announcer.announce).toHaveBeenCalledOnceWith('transactions.viewFailed', 'assertive');
        expect(notifications.error).not.toHaveBeenCalled();
        expect(notifications.info).not.toHaveBeenCalled();
        expect(notices.length).withContext('the Undo notice, the only one').toBe(1);
        expect(notices[0].dismissCalls).withContext('the Undo notice, still up').toBe(0);

        notices[0].press();
        flushMicrotasks();
        expect(list.deleteUndone).toHaveBeenCalledOnceWith('coffee');

        tick(UNDO_WINDOW_MS);
        expect(transactionService.deleteTransaction).not.toHaveBeenCalled();
      }));

      it('shows the notice that the transaction is gone, and announces nothing beside it, once the delete has been undone', fakeAsync(() => {
        transactionService.getTransactionOnce.and.resolveTo(null);
        standingUnder({});
        void page.onDeleteTransaction(coffee, list);
        notices[0].press();
        flushMicrotasks();
        announcer.announce.calls.reset();

        queryParams$.next({ tx: 'tx-gone' });
        tick();

        expect(notifications.info).toHaveBeenCalledOnceWith('import.linkedTransactionGone');
        expect(announcer.announce).not.toHaveBeenCalled();
      }));
    });

    it('says so when the landing after the clear cannot read the row', fakeAsync(() => {
      standingUnder(hiding);
      queryParams$.next({ tx: 'tx-7' });
      tick();
      transactionService.getTransactionOnce.and.rejectWith(new Error('offline'));

      page.onFiltersChanged({});
      tick();

      expect(notifications.error).toHaveBeenCalledOnceWith('transactions.viewFailed', { durationMs: NOTIFICATION_DURATION_MS.error });
      expect(dialog.open).not.toHaveBeenCalled();
    }));

    it('clears for a row a transaction form stands over, and after the reset scrolls to it and opens no second form', fakeAsync(() => {
      resetShowsTheRowOnceUnfiltered();
      const form = { componentInstance: Object.create(TransactionFormComponent.prototype), getState: () => MatDialogState.OPEN };
      (dialog.openDialogs as unknown[]).push(form);
      standingUnder(hiding);

      queryParams$.next({ tx: 'tx-7' });
      tick();
      page.onFiltersChanged({});
      tick();

      expect(notifications.info).toHaveBeenCalledTimes(1);
      expect(windowSource.requestScrollTo).toHaveBeenCalledOnceWith('tx-7');
      expect(dialog.open).not.toHaveBeenCalled();
    }));

    it("leaves an arrival's own tx as it was: shown under all dates, nothing cleared, nothing said", fakeAsync(() => {
      resetShowsTheRowOnceUnfiltered();
      routeSnapshotParams = { tx: 'tx-7' };
      const fixture = build();
      fixture.detectChanges();

      fixture.componentInstance.onFiltersChanged({});
      tick();

      expect(fixture.componentInstance.externalFilters()).toBeUndefined();
      expect(notifications.info).not.toHaveBeenCalled();
      expect(windowSource.requestScrollTo).toHaveBeenCalledOnceWith('tx-7');
      expect(dialog.open).toHaveBeenCalledTimes(1);
    }));

    for (const [locale, words] of [
      ['en', 'Filters cleared to show Lunch'],
      ['ja', 'Lunchを表示するため、フィルターをクリアしました。'],
      ['tc', '已清除篩選條件，以顯示「Lunch」。'],
    ] as [SupportedLocale, string][]) {
      it(`reads "${words}" in ${locale}`, fakeAsync(() => {
        (TestBed.inject(TranslationService) as jasmine.SpyObj<TranslationService>).t.and.callFake(
          catalogTranslator(locale, { strict: true })
        );
        standingUnder(hiding);

        queryParams$.next({ tx: 'tx-7' });
        tick();

        expect(notifications.info).toHaveBeenCalledOnceWith(words);
      }));
    }

    for (const [locale, words] of [
      ['en', 'Showing all dates to show Lunch'],
      ['ja', 'Lunchを表示するため、日付の絞り込みを解除しました。'],
      ['tc', '已取消日期範圍，以顯示「Lunch」。'],
    ] as [SupportedLocale, string][]) {
      it(`reads "${words}" in ${locale} when only the dates were set`, fakeAsync(() => {
        (TestBed.inject(TranslationService) as jasmine.SpyObj<TranslationService>).t.and.callFake(
          catalogTranslator(locale, { strict: true })
        );
        transactionService.getTransactionOnce.and.resolveTo(inJune);
        standingUnder(december);

        queryParams$.next({ tx: 'tx-7' });
        tick();

        expect(notifications.info).toHaveBeenCalledOnceWith(words);
      }));
    }
  });

  describe('stripping consumed params', () => {
    it('strips tx from the URL once captured', () => {
      routeSnapshotParams = { tx: 'tx-9' };
      const fixture = build();
      fixture.detectChanges();

      expect(router.navigate).toHaveBeenCalledTimes(1);
      expect(router.navigate).toHaveBeenCalledWith([], jasmine.objectContaining({
        relativeTo: TestBed.inject(ActivatedRoute),
        queryParams: { tx: null, action: null },
        queryParamsHandling: 'merge',
        replaceUrl: true,
      }));
    });

    it('strips action after scheduling the add dialog', fakeAsync(() => {
      const fixture = build();
      fixture.detectChanges();
      queryParams$.next({ action: 'add' });
      tick(100);

      expect(quickAdd.openAddTransaction).toHaveBeenCalled();
      expect(router.navigate).toHaveBeenCalledWith([], jasmine.objectContaining({
        queryParams: { tx: null, action: null },
        queryParamsHandling: 'merge',
        replaceUrl: true,
      }));
    }));

    it('a clean reload opens nothing and strips nothing', () => {
      const fixture = build();
      fixture.detectChanges();
      queryParams$.next({});

      expect(quickAdd.openAddTransaction).not.toHaveBeenCalled();
      expect(router.navigate).not.toHaveBeenCalled();
    });

    it('leaves showAll and date alone', () => {
      routeSnapshotParams = { showAll: 'true' };
      const fixture = build();
      fixture.detectChanges();

      expect(router.navigate).not.toHaveBeenCalled();
    });
  });

  it('onDateSortChange resets the window only when the direction changes', () => {
    const component = build().componentInstance;
    component.onDateSortChange('desc');
    expect(windowSource.reset).not.toHaveBeenCalled();

    component.onDateSortChange('asc');
    expect(windowSource.reset).toHaveBeenCalledWith({}, 'asc');
    expect(periodTotals.reset).not.toHaveBeenCalled();
  });

  describe('mutation handling', () => {
    it('refreshes in place for a mutation inside the loaded range', fakeAsync(() => {
      const fixture = build();
      fixture.detectChanges();

      windowSource.isInLoadedRange.and.returnValue(true);
      emitMutation({ kind: 'add', id: 'tx-1', date: Timestamp.now() });
      fixture.detectChanges();
      tick();

      expect(windowSource.refresh).toHaveBeenCalled();
      expect(windowSource.jumpTo).not.toHaveBeenCalled();
      expect(windowSource.requestScrollTo).toHaveBeenCalledWith('tx-1');
    }));

    it('jumps the window to a mutation outside the loaded range', fakeAsync(() => {
      const fixture = build();
      fixture.detectChanges();

      const date = Timestamp.now();
      windowSource.isInLoadedRange.and.returnValue(false);
      emitMutation({ kind: 'update', id: 'tx-2', date });
      fixture.detectChanges();
      tick();

      expect(windowSource.jumpTo).toHaveBeenCalledWith(date);
      expect(windowSource.refresh).not.toHaveBeenCalled();
      expect(windowSource.requestScrollTo).toHaveBeenCalledWith('tx-2');
    }));

    it('refreshes without scrolling for deletes', fakeAsync(() => {
      const fixture = build();
      fixture.detectChanges();

      emitMutation({ kind: 'delete', id: 'tx-3' });
      fixture.detectChanges();
      tick();

      expect(windowSource.refresh).toHaveBeenCalled();
      expect(windowSource.requestScrollTo).not.toHaveBeenCalled();
    }));

    it('ignores mutations recorded before the page was opened', fakeAsync(() => {
      emitMutation({ kind: 'add', id: 'tx-old', date: Timestamp.now() });
      const fixture = build();
      fixture.detectChanges();
      tick();

      expect(windowSource.refresh).not.toHaveBeenCalled();
      expect(windowSource.jumpTo).not.toHaveBeenCalled();
      expect(periodTotals.refresh).not.toHaveBeenCalled();
    }));

    it('refreshes the period totals for every mutation kind, jumped or not', fakeAsync(() => {
      const fixture = build();
      fixture.detectChanges();

      windowSource.isInLoadedRange.and.returnValue(true);
      emitMutation({ kind: 'add', id: 'tx-1', date: Timestamp.now() });
      fixture.detectChanges();
      tick();

      windowSource.isInLoadedRange.and.returnValue(false);
      emitMutation({ kind: 'update', id: 'tx-2', date: Timestamp.now() });
      fixture.detectChanges();
      tick();

      emitMutation({ kind: 'delete', id: 'tx-3' });
      fixture.detectChanges();
      tick();

      expect(periodTotals.refresh).toHaveBeenCalledTimes(3);
    }));
  });

  describe('period totals figures', () => {
    const settledTotals: TypeTotals = { income: 500, expense: 300, balance: 200, count: 8 };

    function settle(totals: TypeTotals = settledTotals): void {
      periodTotals.totals.set(totals);
      periodTotals.status.set({ kind: 'ready' });
    }

    it('shows Spent and Net when no type filter is active', () => {
      const component = build().componentInstance;
      settle();
      expect(component.totalsFigures()).toEqual([
        { labelKey: 'common.totalExpenses', value: 'USD 300' },
        { labelKey: 'common.netBalance', value: 'USD 200' },
      ]);
    });

    it('shows only Spent under an expense filter', () => {
      const component = build().componentInstance;
      component.onFiltersChanged({ type: 'expense' });
      settle();
      expect(component.totalsFigures()).toEqual([
        { labelKey: 'common.totalExpenses', value: 'USD 300' },
      ]);
    });

    it('shows only Income under an income filter', () => {
      const component = build().componentInstance;
      component.onFiltersChanged({ type: 'income' });
      settle();
      expect(component.totalsFigures()).toEqual([
        { labelKey: 'common.totalIncome', value: 'USD 500' },
      ]);
    });

    it('renders nothing while the sweep has not settled', () => {
      const component = build().componentInstance;
      expect(component.totalsState()).toBe('hidden');
      expect(component.totalsFigures()).toEqual([]);

      periodTotals.status.set({ kind: 'computing' });
      expect(component.totalsState()).toBe('computing');
      expect(component.totalsFigures()).toEqual([]);
    });

    it('snaps a sub-unit negative net to an unsigned zero', () => {
      authUser.set({ preferences: { baseCurrency: 'JPY' } } as User);
      const component = build().componentInstance;
      settle({ income: 100, expense: 100.4, balance: -0.4, count: 2 });

      const net = component.totalsFigures()[1];
      expect(net.value).toBe('JPY 0');
      expect(net.value).not.toContain('-');
    });

    it('ignores the sliding window entirely', () => {
      const component = build().componentInstance;
      settle();
      const before = component.totalsFigures();

      windowSource.visibleWindow.set([createTransaction(), createTransaction()]);
      windowSource.reachedEnd.set(false);
      windowSource.reachedStart.set(false);

      expect(component.totalsFigures()).toEqual(before);
    });
  });

  it('announces the plain result count when totals were never wired for the reset', fakeAsync(() => {
    const fixture = build();
    fixture.detectChanges();
    expect(announcer.announce).not.toHaveBeenCalled();

    windowSource.resetSeq.set(1);
    fixture.detectChanges();
    tick();
    expect(announcer.announce).toHaveBeenCalledTimes(1);
    expect(announcer.announce).toHaveBeenCalledWith('transactions.resultCountAnnouncement', 'polite', 'replace');
  }));

  it('announces count and totals as one message, once per reset, after the sweep settles', fakeAsync(() => {
    const fixture = build();
    fixture.detectChanges();

    periodTotals.status.set({ kind: 'computing' });
    windowSource.resetSeq.set(1);
    fixture.detectChanges();
    tick();
    expect(announcer.announce).not.toHaveBeenCalled();

    periodTotals.totals.set({ income: 500, expense: 300, balance: 200, count: 8 });
    periodTotals.status.set({ kind: 'ready' });
    fixture.detectChanges();
    tick();
    expect(announcer.announce).toHaveBeenCalledTimes(1);
    expect(announcer.announce).toHaveBeenCalledWith('transactions.resultWithTotalsAnnouncement', 'polite', 'replace');

    periodTotals.totals.set({ income: 500, expense: 300, balance: 150, count: 8 });
    fixture.detectChanges();
    tick();
    expect(announcer.announce).toHaveBeenCalledTimes(1);
  }));

  it('announces the over-cap state as the reset outcome', fakeAsync(() => {
    const fixture = build();
    fixture.detectChanges();

    periodTotals.status.set({ kind: 'over-cap', serverCount: 1200 });
    windowSource.resetSeq.set(1);
    fixture.detectChanges();
    tick();

    expect(announcer.announce).toHaveBeenCalledTimes(1);
    expect(announcer.announce).toHaveBeenCalledWith('transactions.resultWithTotalsAnnouncement', 'polite', 'replace');
  }));

  it('onCalculateTotals announces the totals once the explicit sweep lands', async () => {
    const component = build().componentInstance;
    periodTotals.status.set({ kind: 'over-cap', serverCount: 1200 });
    periodTotals.calculate.and.callFake(async () => {
      periodTotals.totals.set({ income: 500, expense: 300, balance: 200, count: 8 });
      periodTotals.status.set({ kind: 'ready' });
      return true;
    });

    await component.onCalculateTotals();

    expect(periodTotals.calculate).toHaveBeenCalled();
    expect(announcer.announce).toHaveBeenCalledWith('transactions.totalsAnnouncement', 'polite', 'replace');
  });

  it('onCalculateTotals stays silent when the sweep was superseded', async () => {
    const component = build().componentInstance;
    periodTotals.calculate.and.resolveTo(false);

    await component.onCalculateTotals();

    expect(announcer.announce).not.toHaveBeenCalled();
  });

  it('openEditDialog opens the form in edit mode', () => {
    const component = build().componentInstance;
    const txn = createTransaction();
    component.openEditDialog(txn);
    expect(dialog.open).toHaveBeenCalledWith(TransactionFormComponent, jasmine.objectContaining({
      data: { mode: 'edit', transaction: txn },
    }));
  });

  describe('a deleted row', () => {
    const coffee = createTransaction({ id: 'coffee', description: 'Coffee' });
    const rent = createTransaction({ id: 'rent', description: 'Rent' });
    const tea = createTransaction({ id: 'tea', description: 'Tea' });
    let list: jasmine.SpyObj<Pick<TransactionListComponent, 'deleteFailed' | 'deleteUndone' | 'deleteTooLate'>>;
    let fixture: ComponentFixture<TransactionsComponent>;
    let component: TransactionsComponent;

    /** The rows as the window holds them, with no client-only filter between it and the list. */
    function load(rows: Transaction[]): void {
      windowSource.window.set(rows);
      windowSource.visibleWindow.set(rows);
      fixture.detectChanges();
    }

    const listed = (): string[] => component.transactions().map(row => row.id);

    /** The count reads the window has started, which `countReadsStarted()` answers. */
    let reads: number;

    /** A count read started, as a reset, a refresh or a jump starts one; it lands with `land`. */
    function started(): number {
      return ++reads;
    }

    /** A started count read landing: its total, null for a read that failed, and the filters it read under. */
    function land(seq: number, total: number | null, filters: TransactionFilters = {}): void {
      windowSource.totalCount.set(total);
      windowSource.countBasis.set({ seq, filters });
    }

    /** A count read started and landed at once. */
    function counted(total: number, filters: TransactionFilters = {}): void {
      land(started(), total, filters);
    }

    beforeEach(() => {
      list = jasmine.createSpyObj('list', ['deleteFailed', 'deleteUndone', 'deleteTooLate']);
      reads = 0;
      windowSource.countReadsStarted.and.callFake(() => reads);
      fixture = build();
      component = fixture.componentInstance;
      counted(3);
      load([coffee, rent, tea]);
    });

    it('leaves the list, the count and the totals the moment it is confirmed, and is not deleted yet', fakeAsync(() => {
      expect(component.transactionCount()).withContext('the count, before').toBe('3');

      void component.onDeleteTransaction(rent, list);

      expect(listed()).toEqual(['coffee', 'tea']);
      expect(component.transactionCount()).withContext('the server count, less the row it still holds').toBe('2');
      expect([...periodTotals.exclude()]).withContext('the rows the totals leave out').toEqual(['rent']);
      expect(notices.map(notice => [notice.message, notice.action])).toEqual([['transactions.deleted', 'common.undo']]);
      expect(transactionService.deleteTransaction).not.toHaveBeenCalled();

      tick(UNDO_WINDOW_MS);
    }));

    it('comes back on Undo, heard as restored, with focus offered to it, and is never deleted', fakeAsync(() => {
      void component.onDeleteTransaction(rent, list);

      notices[0].press();
      flushMicrotasks();

      expect(listed()).toEqual(['coffee', 'rent', 'tea']);
      expect(component.transactionCount()).toBe('3');
      expect(periodTotals.exclude().size).withContext('the rows the totals leave out').toBe(0);
      expect(announcer.announce).toHaveBeenCalledWith('transactions.restored', 'polite');
      expect(announcer.announce.calls.allArgs().filter(([message]) => message === 'transactions.restored').length)
        .withContext('heard once')
        .toBe(1);
      expect(list.deleteUndone).toHaveBeenCalledOnceWith('rent');
      expect(list.deleteFailed).not.toHaveBeenCalled();

      tick(UNDO_WINDOW_MS);
      expect(transactionService.deleteTransaction).not.toHaveBeenCalled();
    }));

    it('stays gone when its Undo came too late, and the count is read again, since the read before the press already lacked the row', fakeAsync(() => {
      void component.onDeleteTransaction(rent, list);
      TestBed.inject(PendingDeleteService).finishingKept('rent', Promise.resolve());
      flushMicrotasks();
      counted(2);
      fixture.detectChanges();
      windowSource.refresh.calls.reset();
      windowSource.refresh.and.callFake(() => {
        counted(2);
        return Promise.resolve();
      });

      notices[0].press();
      flushMicrotasks();
      fixture.detectChanges();

      expect(windowSource.refresh).withContext('a count read started after the row left the server').toHaveBeenCalledTimes(1);
      expect(listed()).toEqual(['coffee', 'tea']);
      expect(component.transactionCount()).withContext('the header, not one too low').toBe('2');
      expect(list.deleteTooLate).toHaveBeenCalledOnceWith('rent');
      expect(list.deleteUndone).not.toHaveBeenCalled();
      expect(list.deleteFailed).not.toHaveBeenCalled();
      expect(transactionService.deleteTransaction).withContext('a delete of the page\'s own').not.toHaveBeenCalled();

      tick(UNDO_WINDOW_MS);
    }));

    it('stays gone when its window ends over a delete made before it, and the count is read again, since no mutation follows to start a read', fakeAsync(() => {
      void component.onDeleteTransaction(rent, list);
      TestBed.inject(PendingDeleteService).finishingKept('rent', Promise.resolve());
      flushMicrotasks();
      counted(2);
      fixture.detectChanges();
      windowSource.refresh.calls.reset();
      windowSource.refresh.and.callFake(() => {
        counted(2);
        return Promise.resolve();
      });
      const noticesBefore = notices.length;

      tick(UNDO_WINDOW_MS);
      flushMicrotasks();
      fixture.detectChanges();

      expect(windowSource.refresh).withContext('a count read started after the row left the server').toHaveBeenCalledTimes(1);
      expect(listed()).toEqual(['coffee', 'tea']);
      expect(component.transactionCount()).withContext('the header, not one too low').toBe('2');
      expect(notices.length).withContext('a notice more').toBe(noticesBefore);
      expect(list.deleteTooLate).not.toHaveBeenCalled();
      expect(list.deleteUndone).not.toHaveBeenCalled();
      expect(list.deleteFailed).not.toHaveBeenCalled();
      expect(transactionService.deleteTransaction).withContext('a delete of the page\'s own').not.toHaveBeenCalled();
    }));

    it('is deleted once, as the window runs out', fakeAsync(() => {
      void component.onDeleteTransaction(rent, list);

      tick(UNDO_WINDOW_MS - 1);
      expect(transactionService.deleteTransaction).not.toHaveBeenCalled();

      tick(1);
      flushMicrotasks();
      expect(transactionService.deleteTransaction).toHaveBeenCalledOnceWith('rent');
      expect(notices[0].dismissCalls).withContext('the notice, taken down').toBe(1);

      tick(UNDO_WINDOW_MS);
      expect(transactionService.deleteTransaction).toHaveBeenCalledTimes(1);
      expect(list.deleteUndone).not.toHaveBeenCalled();
      expect(list.deleteFailed).not.toHaveBeenCalled();
    }));

    it('stays hidden, and moves no focus, when a client known gone keeps its delete for after the reload', fakeAsync(() => {
      spyOn(console, 'warn');
      TestBed.inject(ClientGoneService).mark();
      transactionService.deleteTransaction.and.rejectWith(new ClientShutDownError());
      void component.onDeleteTransaction(rent, list);

      tick(UNDO_WINDOW_MS);
      flushMicrotasks();

      expect(listed()).toEqual(['coffee', 'tea']);
      expect(component.transactionCount()).toBe('2');
      expect(list.deleteFailed).not.toHaveBeenCalled();
      expect(list.deleteUndone).not.toHaveBeenCalled();
      expect(list.deleteTooLate).not.toHaveBeenCalled();
      expect(windowSource.refresh).withContext('no read of a client that is gone').not.toHaveBeenCalled();
      localStorage.removeItem(keptDeletesKey('user-1'));
    }));

    it('leaves the count while its delete waits, even once the window has let it go', fakeAsync(() => {
      void component.onDeleteTransaction(rent, list);

      load([coffee, tea]);
      expect(component.transactionCount()).withContext('a server count that still holds it').toBe('2');

      tick(UNDO_WINDOW_MS);
    }));

    it('stays hidden while its delete waits, even through a window that left it out for a while', fakeAsync(() => {
      void component.onDeleteTransaction(rent, list);

      component.onFiltersChanged({ type: 'income' });
      counted(2, { type: 'income' });
      load([coffee, tea]);
      expect(component.transactionCount()).withContext('a server count that never held it').toBe('2');

      component.onFiltersChanged({});
      counted(3);
      load([coffee, rent, tea]);
      expect(listed()).toEqual(['coffee', 'tea']);
      expect([...periodTotals.exclude()]).toEqual(['rent']);
      expect(component.transactionCount()).toBe('2');

      tick(UNDO_WINDOW_MS);
    }));

    it('stays hidden after its delete through a refresh that failed, and is let go once the window lacks it', fakeAsync(() => {
      void component.onDeleteTransaction(rent, list);
      tick(UNDO_WINDOW_MS);
      flushMicrotasks();
      expect(transactionService.deleteTransaction).toHaveBeenCalledOnceWith('rent');

      emitMutation({ kind: 'delete', id: 'rent' });
      fixture.detectChanges();
      tick();
      expect(windowSource.refresh).toHaveBeenCalled();
      expect(listed()).toEqual(['coffee', 'tea']);
      expect(component.transactionCount()).toBe('2');
      expect([...periodTotals.exclude()]).toEqual(['rent']);

      counted(2);
      load([coffee, tea]);
      expect(periodTotals.exclude().size).withContext('the rows the totals leave out').toBe(0);
      expect(component.transactionCount()).toBe('2');

      load([coffee, rent, tea]);
      expect(listed()).toEqual(['coffee', 'rent', 'tea']);
    }));

    it('counts a waiting row out of a new filter that holds it beyond the first page', fakeAsync(() => {
      void component.onDeleteTransaction(rent, list);

      const expenses: TransactionFilters = { type: 'expense' };
      component.onFiltersChanged(expenses);
      counted(3, expenses);
      windowSource.reachedEnd.set(false);
      load([coffee, tea]);
      expect(component.transactionCount())
        .withContext('a count under the new filter, which holds the waiting row past its first page')
        .toBe('2');

      tick(UNDO_WINDOW_MS);
    }));

    it('does not count a settled row back in before a count read after its delete lands', fakeAsync(() => {
      void component.onDeleteTransaction(rent, list);
      load([coffee, tea]);
      expect(component.transactionCount()).withContext('a scroll trimmed the row while its delete waits').toBe('2');

      tick(UNDO_WINDOW_MS);
      flushMicrotasks();
      fixture.detectChanges();
      expect(transactionService.deleteTransaction).toHaveBeenCalledOnceWith('rent');
      expect(component.transactionCount())
        .withContext('its delete made, under the one count landed, read before it')
        .toBe('2');
      expect([...periodTotals.exclude()]).withContext('the rows the totals leave out').toEqual(['rent']);

      counted(2);
      fixture.detectChanges();
      expect(component.transactionCount()).withContext('a count read after its delete').toBe('2');
      expect(periodTotals.exclude().size).withContext('the row, let go').toBe(0);
    }));

    it('decides a waiting row by the filters its count was read under, not ones whose reset has not landed', fakeAsync(() => {
      void component.onDeleteTransaction(rent, list);

      component.onFiltersChanged({ type: 'income' });
      expect(component.transactionCount())
        .withContext('the count read under the filters before, which hold the row, until the reset lands')
        .toBe('2');

      tick(UNDO_WINDOW_MS);
    }));

    it('counts a settled row out of a count read started before its delete was made, even one landing after', fakeAsync(() => {
      void component.onDeleteTransaction(rent, list);
      component.onFiltersChanged({});
      const resetRead = started();

      tick(UNDO_WINDOW_MS);
      flushMicrotasks();
      expect(transactionService.deleteTransaction).toHaveBeenCalledOnceWith('rent');

      land(resetRead, 3);
      load([coffee, rent, tea]);
      expect(listed()).toEqual(['coffee', 'tea']);
      expect(component.transactionCount())
        .withContext('a count started while the row waited, which still holds it')
        .toBe('2');
    }));

    it('takes a count read after its delete whole, even while the window still holds the row', fakeAsync(() => {
      void component.onDeleteTransaction(rent, list);
      tick(UNDO_WINDOW_MS);
      flushMicrotasks();
      expect(transactionService.deleteTransaction).toHaveBeenCalledOnceWith('rent');

      counted(2);
      fixture.detectChanges();
      expect(listed()).withContext('the window, still holding the row, which stays hidden').toEqual(['coffee', 'tea']);
      expect(component.transactionCount()).withContext('a count read after its delete, which lacks it').toBe('2');

      load([coffee, tea]);
      expect(periodTotals.exclude().size).withContext('the row, let go once the window lacks it').toBe(0);
    }));

    it('leaves the count of a reset whose page failed whole for a waiting row its filters lack, though the old window holds it', fakeAsync(() => {
      void component.onDeleteTransaction(rent, list);

      const income: TransactionFilters = { type: 'income' };
      component.onFiltersChanged(income);
      counted(5, income);
      fixture.detectChanges();
      expect(windowSource.window()).withContext('the window of the filters before, kept').toContain(rent);
      expect(component.transactionCount())
        .withContext('the count of the new filters, which never held the waiting row')
        .toBe('5');

      tick(UNDO_WINDOW_MS);
    }));

    it('lets a settled row go on a count read that failed, so a run of failed counts keeps none', fakeAsync(() => {
      void component.onDeleteTransaction(rent, list);
      tick(UNDO_WINDOW_MS);
      flushMicrotasks();

      land(started(), null);
      load([coffee, tea]);
      expect(periodTotals.exclude().size).withContext('the row, let go').toBe(0);
      expect(component.transactionCount()).withContext('the listed rows, with no count to read').toBe('2');
    }));

    it('counts the listed rows under a search, so a waiting row the search holds is never taken off the server count', fakeAsync(() => {
      void component.onDeleteTransaction(rent, list);

      component.onFiltersChanged({ searchQuery: 'Rent' });
      counted(3, { searchQuery: 'Rent' });
      windowSource.visibleWindow.set([rent]);
      fixture.detectChanges();
      expect(component.transactionCount())
        .withContext('the rows the search lists, the waiting one left out')
        .toBe('0');

      tick(UNDO_WINDOW_MS);
    }));

    it('is made real at once when the page goes', fakeAsync(() => {
      void component.onDeleteTransaction(rent, list);

      fixture.destroy();

      expect(transactionService.deleteTransaction).toHaveBeenCalledOnceWith('rent');
      expect(notices[0].dismissCalls).withContext('the notice, taken down with the page').toBe(1);
      tick(UNDO_WINDOW_MS);
      flushMicrotasks();
      expect(transactionService.deleteTransaction).toHaveBeenCalledTimes(1);
      expect(list.deleteUndone).not.toHaveBeenCalled();
      expect(list.deleteFailed).not.toHaveBeenCalled();
    }));

    it('is made real at once when the page is hidden, not when it shows', fakeAsync(() => {
      const visibility = spyOnProperty(document, 'visibilityState').and.returnValue('visible');
      void component.onDeleteTransaction(rent, list);

      document.dispatchEvent(new Event('visibilitychange'));
      expect(transactionService.deleteTransaction).withContext('shown').not.toHaveBeenCalled();

      visibility.and.returnValue('hidden');
      document.dispatchEvent(new Event('visibilitychange'));
      expect(transactionService.deleteTransaction).toHaveBeenCalledOnceWith('rent');

      tick(UNDO_WINDOW_MS);
      flushMicrotasks();
      expect(transactionService.deleteTransaction).toHaveBeenCalledTimes(1);
    }));

    it('comes back with the error notice naming it when its delete fails', fakeAsync(() => {
      transactionService.deleteTransaction.and.rejectWith(new Error('nope'));
      spyOn(console, 'error');
      void component.onDeleteTransaction(rent, list);

      tick(UNDO_WINDOW_MS);
      flushMicrotasks();

      expect(listed()).toEqual(['coffee', 'rent', 'tea']);
      expect(component.transactionCount()).toBe('3');
      expect(periodTotals.exclude().size).withContext('the rows the totals leave out').toBe(0);
      expect(notifications.error).toHaveBeenCalledOnceWith('transactions.deleteFailed');
      expect(console.error).toHaveBeenCalled();
      expect(list.deleteFailed).withContext('the list, told the delete failed').toHaveBeenCalledOnceWith('rent');
      expect(list.deleteUndone).not.toHaveBeenCalled();
    }));

    it('stays gone when its commit landed and only its budget step failed, with no error notice, until the count its mutation starts lands', fakeAsync(() => {
      const warn = spyOn(console, 'warn');
      transactionService.deleteTransaction.and.callFake((id: string) => {
        emitMutation({ kind: 'delete', id });
        return Promise.reject(new DeleteLandedError(id, { cause: new Error('unavailable') }));
      });
      let read = 0;
      windowSource.refresh.and.callFake(() => {
        read = started();
        return Promise.resolve();
      });
      void component.onDeleteTransaction(rent, list);

      tick(UNDO_WINDOW_MS);
      flushMicrotasks();

      expect(listed()).toEqual(['coffee', 'tea']);
      expect(component.transactionCount()).withContext('the count read before it, less the row').toBe('2');
      expect([...periodTotals.exclude()]).withContext('the rows the totals leave out').toEqual(['rent']);

      fixture.detectChanges();
      tick();
      expect(read).withContext('the count read its mutation starts').toBeGreaterThan(0);
      expect([...periodTotals.exclude()]).withContext('while that read is out').toEqual(['rent']);

      land(read, 2);
      load([coffee, tea]);
      expect(listed()).toEqual(['coffee', 'tea']);
      expect(component.transactionCount()).toBe('2');
      expect(periodTotals.exclude().size).withContext('let go of once that read has landed').toBe(0);

      expect(warn).toHaveBeenCalled();
      expect(readKeptDeletes('user-1')).withContext('its budget, owed on the device').toEqual([jasmine.objectContaining({ id: 'rent', landed: true })]);
      expect(notifications.error).not.toHaveBeenCalled();
      expect(list.deleteFailed).withContext('the list keeps focus where a made delete leaves it').not.toHaveBeenCalled();
      expect(list.deleteUndone).not.toHaveBeenCalled();
    }));

    it('comes back when its delete fails under the next row\'s Undo, which stays up and keeps its own window', fakeAsync(() => {
      transactionService.deleteTransaction.and.callFake((id: string) =>
        id === 'coffee' ? Promise.reject(new Error('nope')) : Promise.resolve()
      );
      spyOn(console, 'error');
      void component.onDeleteTransaction(coffee, list);
      void component.onDeleteTransaction(rent, list);
      flushMicrotasks();

      expect(listed()).withContext('the row whose delete failed, back').toEqual(['coffee', 'tea']);
      expect(list.deleteFailed).toHaveBeenCalledOnceWith('coffee');
      expect(notifications.error).withContext('while the next Undo is up').not.toHaveBeenCalled();
      expect(notices[1].dismissCalls).toBe(0);
      expect(transactionService.deleteTransaction).not.toHaveBeenCalledWith('rent');

      tick(UNDO_WINDOW_MS);
      flushMicrotasks();
      expect(transactionService.deleteTransaction).toHaveBeenCalledWith('rent');
      expect(notifications.error).toHaveBeenCalledOnceWith('transactions.deleteFailed');
    }));
  });

  it('navigateToImportFile delegates to the quick-add service', () => {
    build().componentInstance.navigateToImportFile();
    expect(quickAdd.openImportPhotos).toHaveBeenCalled();
  });

  it('openCameraDialog delegates to the quick-add service', () => {
    build().componentInstance.openCameraDialog();
    expect(quickAdd.openScanReceipt).toHaveBeenCalled();
  });

  it('ngOnDestroy cleans up subscriptions', () => {
    const fixture = build();
    fixture.detectChanges();
    expect(() => fixture.destroy()).not.toThrow();
  });
});

describe('TransactionsComponent, through its own template', () => {
  let fixture: ComponentFixture<TransactionsComponent>;
  let component: TransactionsComponent;
  let totals: ReturnType<typeof createMockPeriodTotals>;
  let windowMock: ReturnType<typeof createMockWindowSource>;
  let quickAddSpy: jasmine.SpyObj<QuickAddService>;
  let viewport$: BehaviorSubject<BreakpointState>;
  let earliestRead: jasmine.Spy;
  let lastMutation: ReturnType<typeof signal<TransactionMutation | null>>;

  const el = () => fixture.nativeElement as HTMLElement;
  const text = (selector: string) => el().querySelector(selector)?.textContent?.trim() ?? null;
  const mobile = (matches: boolean) => {
    viewport$.next({ matches, breakpoints: { [APP_BREAKPOINTS.mobile]: matches } });
    fixture.detectChanges();
  };

  function render(): void {
    fixture = TestBed.createComponent(TransactionsComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  /** The add menu renders into the CDK overlay, outside the fixture. */
  function openAddMenu(): HTMLElement {
    (el().querySelector('.add-fab') as HTMLButtonElement).click();
    fixture.detectChanges();
    return document.querySelector('.mat-mdc-menu-panel') as HTMLElement;
  }

  afterEach(() => {
    document.querySelectorAll('.cdk-overlay-container').forEach(node => node.remove());
  });

  beforeEach(async () => {
    windowMock = createMockWindowSource();
    totals = createMockPeriodTotals();
    viewport$ = new BehaviorSubject<BreakpointState>({ matches: false, breakpoints: {} });
    quickAddSpy = jasmine.createSpyObj('QuickAddService', [
      'openAddTransaction', 'openScanReceipt', 'openImportPhotos',
    ]);
    earliestRead = jasmine.createSpy('getEarliestTransactionDateFromServer').and.resolveTo(null);
    lastMutation = signal<TransactionMutation | null>(null);
    const userId = signal<string | null>('user-1');

    await TestBed.configureTestingModule({
      imports: [TransactionsComponent],
      providers: [
        {
          provide: TransactionService,
          useValue: {
            transactions: signal<Transaction[]>([]),
            isLoading: signal(false),
            lastMutation,
            deleteTransaction: jasmine.createSpy('deleteTransaction').and.resolveTo(undefined),
            getTransactionOnce: jasmine.createSpy('getTransactionOnce').and.resolveTo(null),
            getEarliestTransactionDateFromServer: earliestRead,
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
            currentUser: signal<User | null>({ preferences: { baseCurrency: 'USD' } } as User),
            userId,
            stillSignedInAs: (uid: string) => userId() === uid,
          },
        },
        { provide: CurrencyService, useValue: { formatCurrency: (value: number, code: string) => `${code} ${value}` } },
        {
          provide: DateFormatService,
          useValue: { formatRange: jasmine.createSpy('formatRange').and.returnValue('RANGE') },
        },
        { provide: TranslationService, useValue: createTranslationStub() },
        {
          provide: NotificationService,
          useValue: jasmine.createSpyObj('NotificationService', ['success', 'error', 'info', 'withAction']),
        },
        { provide: AnnouncerService, useValue: jasmine.createSpyObj('AnnouncerService', ['announce']) },
        {
          provide: MatDialog,
          useValue: jasmine.createSpyObj(
            'MatDialog',
            { open: { afterClosed: () => of(undefined) } },
            { openDialogs: [], afterOpened: EMPTY, afterAllClosed: EMPTY }
          ),
        },
        { provide: QuickAddService, useValue: quickAddSpy },
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: { queryParamMap: { get: () => null } },
            queryParams: new Subject<Record<string, string>>().asObservable(),
          },
        },
        { provide: Router, useValue: jasmine.createSpyObj('Router', ['navigate'], { events: EMPTY }) },
        { provide: BreakpointObserver, useValue: { observe: () => viewport$.asObservable() } },
        provideNoMotion(),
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
            LoadingSpinnerComponent,
            FitTextDirective,
            TranslatePipe,
            TransactionFiltersStubComponent,
            InsightChipsStubComponent,
            TransactionListStubComponent,
          ],
          schemas: [NO_ERRORS_SCHEMA],
          providers: [
            { provide: TransactionWindowService, useValue: windowMock },
            { provide: PeriodTotalsService, useValue: totals },
          ],
        },
      })
      .compileComponents();
  });

  it('counts the transactions beside the page title', () => {
    windowMock.totalCount.set(37);
    render();

    expect(text('[header-title-suffix]')).toBe(`(${component.transactionCount()})`);
    expect(el().querySelector('[header-title-suffix]')?.classList.contains('transaction-count'))
      .toBeTrue();
  });

  it('leaves the count out beside the title while the first page has failed and no count stands', () => {
    windowMock.loadError.set('initial');
    render();

    expect(el().querySelector('[header-title-suffix]')).withContext('the count beside the title').toBeNull();
    expect(text('h1.page-title')).withContext('the title, with no empty brackets').toBe(text('h1.page-title > span'));
  });

  it('shows the spinner instead of the list while the first window loads', () => {
    windowMock.isInitialLoading.set(true);
    render();

    expect(el().querySelector('app-loading-spinner')).not.toBeNull();
    expect(el().querySelector('app-transaction-list')).toBeNull();

    windowMock.isInitialLoading.set(false);
    fixture.detectChanges();

    expect(el().querySelector('app-loading-spinner')).toBeNull();
    expect(el().querySelector('app-transaction-list')).not.toBeNull();
  });

  it("reloads the page when the list's failed row asks for it, as its own totals' reload does", () => {
    const reload = jasmine.createSpy('reload');
    TestBed.overrideProvider(PAGE_RELOAD, { useValue: reload });
    render();
    windowMock.isInitialLoading.set(false);
    fixture.detectChanges();

    (fixture.debugElement.query(By.directive(TransactionListStubComponent))
      .componentInstance as TransactionListStubComponent).reloadPage.emit();

    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('puts the add affordance in exactly one place at each width', () => {
    render();
    expect(el().querySelector('.add-fab')).not.toBeNull();

    mobile(true);

    expect(el().querySelector('.add-fab')).toBeNull();
  });

  it('shows nothing where the totals go while they are idle', () => {
    render();

    expect(el().querySelector('.period-totals')).toBeNull();
    expect(el().querySelector('.period-totals-placeholder')).toBeNull();
    expect(el().querySelector('.period-totals-note')).toBeNull();
    expect(el().querySelector('.period-totals-calc')).toBeNull();
  });

  it('holds a placeholder rather than a stale figure while computing', () => {
    render();
    totals.status.set({ kind: 'computing' });
    fixture.detectChanges();

    const placeholder = el().querySelector('.period-totals-placeholder') as HTMLElement;
    expect(placeholder).not.toBeNull();
    expect(placeholder.getAttribute('aria-hidden')).toBe('true');
    expect(el().querySelector('.period-totals')).toBeNull();
  });

  it('renders the exact figures once a fold is ready', () => {
    render();
    totals.totals.set({ expense: 120, income: 400, balance: 280 } as TypeTotals);
    totals.status.set({ kind: 'ready' });
    fixture.detectChanges();

    const figures = Array.from(el().querySelectorAll('.period-totals-figure')) as HTMLElement[];
    expect(figures.length).toBe(2);
    expect(figures.map(f => f.querySelector('dt')?.textContent?.trim()))
      .toEqual(['common.totalExpenses', 'common.netBalance']);
    expect(figures[0].querySelector('dd')?.textContent?.trim()).toBe('USD 120');
  });

  it('stays on the placeholder when a ready status carries no fold', () => {
    render();
    totals.totals.set(null);
    totals.status.set({ kind: 'ready' });
    fixture.detectChanges();

    expect(el().querySelector('.period-totals')).toBeNull();
    expect(el().querySelector('.period-totals-placeholder')).not.toBeNull();
  });

  it('says the totals are unavailable rather than printing a zero', () => {
    render();
    totals.status.set({ kind: 'unavailable' });
    fixture.detectChanges();

    expect(text('.period-totals-note')).toBe('transactions.totalsUnavailable');
    expect(el().querySelector('.period-totals')).toBeNull();
  });

  it('asks before sweeping when the range is over the cap', () => {
    render();
    totals.status.set({ kind: 'over-cap' } as PeriodTotalsStatus);
    fixture.detectChanges();

    const ask = el().querySelector('.period-totals-calc') as HTMLButtonElement;
    expect(ask.textContent?.trim()).toBe('transactions.calculateTotals');

    const calculate = spyOn(component, 'onCalculateTotals');
    ask.click();
    expect(calculate).toHaveBeenCalled();
  });

  it('moves the figures onto the subtitle line on a phone', () => {
    render();
    totals.totals.set({ expense: 120, income: 400, balance: 280 } as TypeTotals);
    totals.status.set({ kind: 'ready' });
    mobile(true);

    expect(el().querySelector('.period-totals')).toBeNull();
    const line = el().querySelector('.period-totals-line') as HTMLElement;
    expect(line).not.toBeNull();
    expect(Array.from(line.querySelectorAll('.period-figure-label')).map(n => n.textContent?.trim()))
      .toEqual(['common.totalExpenses', 'common.netBalance']);
  });

  it('captions the phone figures only when the filter carries both bounds', () => {
    render();
    totals.totals.set({ expense: 120, income: 400, balance: 280 } as TypeTotals);
    totals.status.set({ kind: 'ready' });
    mobile(true);
    expect(el().querySelector('.period-caption')).toBeNull();

    component.onFiltersChanged({
      startDate: new Date('2026-03-01'),
      endDate: new Date('2026-03-31'),
    } as never);
    fixture.detectChanges();

    expect(text('.period-caption')).toBe('RANGE');
  });

  it('keeps the subtitle line out entirely while the totals are hidden', () => {
    render();
    mobile(true);

    expect(el().querySelector('.period-totals-line')).toBeNull();
  });

  describe("the phone's caption, in the account's Date format", () => {
    const start = new Date(2026, 10, 1);
    const end = new Date(2026, 10, 30);
    const PINNED = {
      en: '11/01/2026 – 11/30/2026',
      ja: '11/01/2026〜11/30/2026',
      tc: '11/01/2026 至 11/30/2026',
    } as const;

    function captionIn(l: SupportedLocale, dateFormat: string): string | null {
      TestBed.overrideProvider(TranslationService, {
        useValue: { ...catalogTranslationStub(l), getIntlLocale: () => INTL_LOCALES[l] },
      });
      TestBed.overrideProvider(DateFormatService, { useFactory: () => new DateFormatService() });
      (TestBed.inject(AuthService).currentUser as WritableSignal<User | null>)
        .set({ preferences: { baseCurrency: 'USD', dateFormat } } as User);
      render();
      totals.totals.set({ expense: 120, income: 400, balance: 280 } as TypeTotals);
      totals.status.set({ kind: 'ready' });
      mobile(true);
      component.onFiltersChanged({ startDate: start, endDate: end } as never);
      fixture.detectChanges();
      return text('.period-caption');
    }

    for (const l of ['en', 'ja', 'tc'] as const) {
      it(`reads the two dates the filters' From and To show on MM/DD/YYYY, in ${l}`, () => {
        const caption = captionIn(l, 'MM/DD/YYYY');
        const dates = TestBed.inject(DateFormatService);

        expect(caption).toBe(PINNED[l]);
        expect(caption).toContain(dates.formatDate(start));
        expect(caption).toContain(dates.formatDate(end));
      });

      it(`reads the language's own short dates on Automatic, in ${l}`, () => {
        const caption = captionIn(l, 'auto');
        const locale = TestBed.inject(LocaleFormatService);

        expect(caption).toBe(catalogTranslator(l)('common.dateRange', {
          start: locale.formatDate(start, 'short'),
          end: locale.formatDate(end, 'short'),
        }));
      });
    }
  });

  describe("the phone's totals line, wrapped", () => {
    const RANGES = { en: '03/01/2026 – 03/31/2026', ja: '03/01/2026〜03/31/2026', tc: '03/01/2026 至 03/31/2026' } as const;
    /** A 320px screen's page: less the main container's 8px scrollbar and the layout's 16px gutter a side. */
    const PHONE_PAGE_PX = 320 - 8 - 2 * 16;
    /** The app's focus outline at its widest, under high contrast: 2px out and 3px wide. */
    const OUTLINE_OFFSET_PX = 2;
    const OUTLINE_WIDTH_PX = 3;

    /** The page laid out as on a phone, its gutter kept, so the room before the line is inside the window. */
    function phonePage(): HTMLElement {
      const host = el();
      host.style.display = 'block';
      host.style.width = `${PHONE_PAGE_PX}px`;
      host.style.marginInlineStart = '16px';
      host.style.fontFamily = "Verdana, 'DejaVu Sans', sans-serif";
      return host;
    }

    /**
     * Brings the page's host to the window's top, or as near as the page
     * scrolls, once its line is laid out. A fixture starts at the page's
     * top, but a case may stand page above it (`withPageAbove`), which puts
     * the line below the window.
     * Each case puts the page's scroll back where it found it.
     */
    function intoTheWindow(): void {
      el().scrollIntoView({ block: 'start', inline: 'nearest', behavior: 'instant' });
    }
    keepThePageWhereFound();

    /**
     * Runs `body` with `px` of page standing above the fixture, as content
     * above the list would, which the test page never does by itself. The
     * spacer goes on the page before `body` renders, so the fixture lands
     * below it, and comes off when `body` ends.
     */
    function withPageAbove(px: number, body: () => void): void {
      const spacer = document.body.appendChild(document.createElement('div'));
      spacer.style.height = `${px}px`;
      try {
        body();
      } finally {
        spacer.remove();
      }
    }

    /**
     * The element a pointer reaches at a point inside the window. What the line's clip cuts is read
     * this way because Chrome clips hit testing where it clips painting, while a clip margin the
     * browser does not apply still reads back from getComputedStyle, so a declared value proves nothing.
     */
    function reached(x: number, y: number): Element | null {
      expect(x >= 0 && y >= 0 && x < window.innerWidth && y < window.innerHeight)
        .withContext(`the point (${Math.round(x)}, ${Math.round(y)}), inside the window`)
        .toBeTrue();
      return document.elementFromPoint(x, y);
    }

    function renderLine(l: 'en' | 'ja' | 'tc', captioned: boolean): HTMLElement {
      TestBed.overrideProvider(TranslationService, { useValue: catalogTranslationStub(l) });
      render();
      phonePage();
      totals.totals.set({ expense: 1234.56, income: 4000, balance: 2765.44 } as TypeTotals);
      totals.status.set({ kind: 'ready' });
      if (captioned) {
        (TestBed.inject(DateFormatService).formatRange as jasmine.Spy).and.returnValue(RANGES[l]);
        component.onFiltersChanged({ startDate: new Date('2026-03-01'), endDate: new Date('2026-03-31') } as never);
      }
      mobile(true);
      const line = el().querySelector('.period-totals-line') as HTMLElement;
      expect(line).withContext('the subtitle line').not.toBeNull();
      return line;
    }

    /** Whether two boxes stand on one line: they share most of their height. */
    const oneLine = (a: DOMRect, b: DOMRect) => Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > Math.min(a.height, b.height) / 2;

    function expectNoDotLeads(line: HTMLElement, where: string): void {
      intoTheWindow();
      const edges = line.getBoundingClientRect();
      const parts = Array.from(line.querySelectorAll<HTMLElement>('.period-caption, .period-figure')).map(part => part.getBoundingClientRect());
      const dotEls = Array.from(line.querySelectorAll<HTMLElement>('.period-sep'));
      const dots = dotEls.map(dot => dot.getBoundingClientRect());
      expect(dots.length).withContext(`${where}: dots, one between each two parts at least`).toBeGreaterThanOrEqual(parts.length - 1);

      const lineTops = parts.map(part => part.top).sort((a, b) => a - b).filter((top, i, all) => i === 0 || top - all[i - 1] > 4);
      expect(lineTops.length).withContext(`${where}: the lines the parts stand on, so the line does wrap`).toBeGreaterThan(1);

      for (const [i, part] of parts.entries()) {
        expect(part.right).withContext(`${where}: part ${i + 1}'s end against the line's`).toBeLessThanOrEqual(edges.right + 0.5);
        expect(part.left).withContext(`${where}: part ${i + 1}'s start against the line's`).toBeGreaterThanOrEqual(edges.left - 0.5);
      }
      for (const [i, dot] of dots.entries()) {
        const middle = (dot.top + dot.bottom) / 2;
        const shown = dot.right > edges.left + 0.5 && dot.left < edges.right - 0.5;
        if (!shown) {
          const nearest = dot.right <= edges.left + 0.5 ? dot.right - 0.5 : dot.left + 0.5;
          const hit = reached(nearest, middle);
          expect(hit !== null && dotEls[i].contains(hit))
            .withContext(`${where}: dot ${i + 1}, outside the line, reached at its edge nearest the line`)
            .toBeFalse();
          continue;
        }
        const hit = reached((dot.left + dot.right) / 2, middle);
        expect(hit !== null && dotEls[i].contains(hit)).withContext(`${where}: dot ${i + 1}, shown, reached at its middle`).toBeTrue();
        expect(dot.right).withContext(`${where}: dot ${i + 1}'s end against the line's`).toBeLessThanOrEqual(edges.right + 0.5);
        expect(parts.some(part => oneLine(part, dot) && part.right <= dot.left + 0.5))
          .withContext(`${where}: dot ${i + 1}, shown at [${Math.round(dot.left)}, ${Math.round(dot.top)}], after a part on its line`)
          .toBeTrue();
      }
    }

    for (const l of ['en', 'ja', 'tc'] as const) {
      it(`starts no line with a dot at a 320px page, the range before the figures, in ${l}`, () => {
        const line = renderLine(l, true);
        expectNoDotLeads(line, `${l} at 320px`);
      });

      it(`starts no line with a dot where the first figure fills its line, in ${l}`, () => {
        const line = renderLine(l, false);
        const first = line.querySelector('.period-figure') as HTMLElement;
        line.style.width = `${first.getBoundingClientRect().width + 6}px`;
        expectNoDotLeads(line, `${l}, the line as wide as the first figure and 6px, under the 8px gap and the dot after it`);
      });
    }

    it('reads its line inside the window with 3000px of page above the fixture', () => {
      withPageAbove(3000, () => expectNoDotLeads(renderLine('en', true), 'en at 320px, 3000px down the page'));
    });

    /**
     * A line clips what stands outside it, so an action at either end of a
     * line must keep the app's focus outline inside the clip. An outline is
     * not hit-tested, so a probe laid over the band it is drawn in stands in
     * for it: reached at the band's outer edge, the outline is painted whole
     * on that side.
     */
    function expectOutlineBandReached(action: HTMLElement, side: 'start' | 'end', where: string): void {
      const band = document.createElement('span');
      band.style.position = 'absolute';
      band.style.insetBlock = '0';
      band.style.setProperty(`inset-inline-${side}`, `-${OUTLINE_OFFSET_PX + OUTLINE_WIDTH_PX}px`);
      band.style.inlineSize = `${OUTLINE_WIDTH_PX}px`;
      band.style.zIndex = '1';
      action.appendChild(band);
      const box = action.getBoundingClientRect();
      const outer = side === 'start'
        ? box.left - OUTLINE_OFFSET_PX - OUTLINE_WIDTH_PX + 0.5
        : box.right + OUTLINE_OFFSET_PX + OUTLINE_WIDTH_PX - 0.5;
      expect(reached(outer, (box.top + box.bottom) / 2))
        .withContext(`${where}: the outline's ${side} side, reached at its outer edge`)
        .toBe(band);
      band.remove();
    }

    for (const above of [0, 3000] as const) {
      const where = above ? `, with ${above}px of page above the fixture` : '';

      it(`keeps the whole focus outline of an action that starts the line, and its tap overhang${where}`, () => {
        withPageAbove(above, () => {
          TestBed.overrideProvider(TranslationService, { useValue: catalogTranslationStub('en') });
          render();
          phonePage();
          totals.status.set({ kind: 'over-cap', serverCount: 1200 } as PeriodTotalsStatus);
          mobile(true);

          const line = el().querySelector('.period-totals-line') as HTMLElement;
          const action = line.querySelector('.period-totals-calc-link') as HTMLElement;
          intoTheWindow();
          const box = action.getBoundingClientRect();
          expect(box.left).withContext('Calculate, first on the line').toBeCloseTo(line.getBoundingClientRect().left, 0);
          expectOutlineBandReached(action, 'start', 'Calculate, first on the line');

          const overhang = (40 - box.height) / 2;
          const middle = (box.left + box.right) / 2;
          for (const [what, y] of [['above', box.top - overhang + 0.5], ['below', box.bottom + overhang - 0.5]] as const) {
            const hit = reached(middle, y);
            expect(hit !== null && action.contains(hit)).withContext(`Calculate's tap target, reached ${what} the line`).toBeTrue();
          }
        });
      });

      it(`keeps the whole focus outline of an action that ends the line${where}`, () => {
        withPageAbove(above, () => {
          TestBed.overrideProvider(TranslationService, { useValue: catalogTranslationStub('en') });
          render();
          phonePage();
          totals.status.set({ kind: 'unavailable' });
          mobile(true);

          const line = el().querySelector('.period-totals-line') as HTMLElement;
          const action = line.querySelector('.period-totals-retry-link') as HTMLElement;
          line.style.width = `${Math.ceil(action.getBoundingClientRect().right - line.getBoundingClientRect().left)}px`;
          intoTheWindow();
          const box = action.getBoundingClientRect();
          const edges = line.getBoundingClientRect();
          expect(edges.right - box.right).withContext('Retry, last on the line, px before its end').toBeLessThan(1);
          expect(box.top).withContext('Retry, still on the first line').toBeLessThan(edges.top + box.height / 2);
          expectOutlineBandReached(action, 'end', 'Retry, last on the line');
        });
      });
    }
  });

  const inlineActions: [PeriodTotalsStatus, string][] = [
    [{ kind: 'unavailable' }, '.period-totals-retry-link'],
    [{ kind: 'over-cap', serverCount: 1200 }, '.period-totals-calc-link'],
  ];
  for (const [status, selector] of inlineActions) {
    it(`gives the phone's ${selector} a 40 px tap target without growing the line`, () => {
      render();
      totals.status.set(status);
      mobile(true);

      const action = el().querySelector(selector) as HTMLElement;
      const box = action.getBoundingClientRect();
      const overhang = getComputedStyle(action, '::after');
      const px = (value: string) => parseFloat(value) || 0;
      expect(overhang.position).withContext('an overhang laid over the link').toBe('absolute');
      expect(box.height - px(overhang.top) - px(overhang.bottom)).toBeGreaterThanOrEqual(40);
      expect(box.width - px(overhang.left) - px(overhang.right)).toBeGreaterThanOrEqual(40);
      expect(box.height).withContext('the visible box stays the text\'s').toBeLessThan(40);
    });
  }

  for (const placement of ['desktop', 'phone'] as const) {
    describe(`Retry on unavailable totals (${placement})`, () => {
      const retryButton = () =>
        el().querySelector(
          placement === 'phone' ? '.period-totals-retry-link' : '.period-totals-retry'
        ) as HTMLButtonElement | null;
      const totalsLine = () =>
        el().querySelector(
          placement === 'phone' ? '.period-totals-line' : '.period-totals-slot'
        ) as HTMLElement | null;
      const announcer = () => TestBed.inject(AnnouncerService) as jasmine.SpyObj<AnnouncerService>;

      function renderUnavailable(): void {
        render();
        totals.status.set({ kind: 'unavailable' });
        mobile(placement === 'phone');
      }

      function settleReadyOnRetry(): void {
        totals.retry.and.callFake(async () => {
          totals.totals.set({ expense: 120, income: 400, balance: 280 } as TypeTotals);
          totals.status.set({ kind: 'ready' });
          return true;
        });
      }

      const tickInZone = () => TestBed.inject(NgZone).run(() => TestBed.tick());

      afterEach(() => (document.activeElement as HTMLElement | null)?.blur());

      it('offers Retry beside the unavailable note', () => {
        renderUnavailable();

        expect(retryButton()?.textContent?.trim()).toBe('common.retry');
        expect(totalsLine()?.textContent).toContain('transactions.totalsUnavailable');
      });

      it('calls onRetryTotals on a click', () => {
        renderUnavailable();
        const retry = spyOn(component, 'onRetryTotals');

        retryButton()!.click();

        expect(retry).toHaveBeenCalled();
      });

      it("opens the list's failed page and the reads held stale again on a press, and the totals once", () => {
        renderUnavailable();
        settleReadyOnRetry();
        windowMock.loadError.set('initial');
        const refreshed = spyOn(TestBed.inject(StaleReadsService), 'refresh').and.callThrough();

        retryButton()!.click();

        expect(totals.retry).withContext('recounts').toHaveBeenCalledTimes(1);
        expect(windowMock.retry).withContext("the list's page").toHaveBeenCalledTimes(1);
        expect(refreshed).withContext('the marked reads').toHaveBeenCalledTimes(1);
      });

      it("is recounted by the shell's Refresh with the list's failed page, and neither while they stand", () => {
        render();
        mobile(placement === 'phone');
        const stale = TestBed.inject(StaleReadsService);
        stale.reopenStopped();
        expect(totals.retry).withContext('recounts, over figures').not.toHaveBeenCalled();
        expect(windowMock.retry).withContext('pages, over rows').not.toHaveBeenCalled();
        totals.status.set({ kind: 'unavailable' });
        windowMock.loadError.set('initial');

        stale.reopenStopped();

        expect(totals.retry).withContext('recounts').toHaveBeenCalledTimes(1);
        expect(windowMock.retry).withContext("the list's page").toHaveBeenCalledTimes(1);
      });

      for (const edge of ['next', 'prev'] as const) {
        it(`leaves the list's failed ${edge} page, whose rows would move the list under the reader, to its own Retry`, () => {
          renderUnavailable();
          settleReadyOnRetry();
          windowMock.loadError.set(edge);

          retryButton()!.click();
          TestBed.inject(StaleReadsService).reopenStopped();

          expect(totals.retry).withContext('recounts').toHaveBeenCalledTimes(1);
          expect(windowMock.retry).withContext("the list's page").not.toHaveBeenCalled();
        });
      }

      describe('once the client has shut down', () => {
        let reload: jasmine.Spy;

        /** The page over a double of the page reload, or over none as on a device, its totals unavailable. */
        function renderUnavailableOver(device: boolean, locale?: 'en' | 'ja' | 'tc'): void {
          reload = jasmine.createSpy('reload');
          TestBed.overrideProvider(PAGE_RELOAD, { useValue: device ? null : reload });
          if (locale) TestBed.overrideProvider(TranslationService, { useValue: catalogTranslationStub(locale) });
          renderUnavailable();
        }

        function clientGoes(): void {
          TestBed.inject(ClientGoneService).mark();
          fixture.detectChanges();
        }

        const lineWords = () => totalsLine()?.textContent?.replace(/\s+/g, ' ').trim();

        it('turns Retry into Reload page, named by the words it shows, which reloads and recounts nothing', () => {
          renderUnavailableOver(false);
          const retry = spyOn(component, 'onRetryTotals');

          clientGoes();

          expect(retryButton()?.textContent?.trim()).toBe('common.reloadPage');
          expect(retryButton()?.hasAttribute('aria-label')).withContext("Retry's own name, kept on a reload").toBeFalse();
          expect(totalsLine()?.textContent).toContain('transactions.totalsUnavailable');

          retryButton()!.click();

          expect(reload).toHaveBeenCalledTimes(1);
          expect(retry).not.toHaveBeenCalled();
          expect(totals.retry).not.toHaveBeenCalled();
        });

        it("tells the shell the way out is offered here while the totals or the list say they failed", () => {
          renderUnavailableOver(false);
          const client = TestBed.inject(ClientGoneService);
          TestBed.tick();
          expect(client.wayOutOffered()).withContext('the totals unavailable').toBeTrue();

          totals.status.set({ kind: 'computing' });
          fixture.detectChanges();
          TestBed.tick();
          expect(client.wayOutOffered()).withContext('neither failed').toBeFalse();

          windowMock.loadError.set('next');
          fixture.detectChanges();
          TestBed.tick();
          expect(client.wayOutOffered()).withContext("the list's edge failed").toBeTrue();
        });

        it('draws no button on a device, and says to open the app again', () => {
          renderUnavailableOver(true);
          expect(retryButton()?.textContent?.trim()).withContext('Retry, while the client runs').toBe('common.retry');

          clientGoes();

          expect(totalsLine()?.querySelector('button')).toBeNull();
          expect(lineWords()).toContain('transactions.totalsUnavailable');
          expect(totalsLine()?.querySelector('.period-totals-reopen')?.textContent?.trim()).toBe('common.reopenApp');
        });

        for (const device of [false, true]) {
          const where = device ? 'on a device' : 'on the web';
          const replacement = device ? 'the totals themselves' : 'Reload page';

          it(`hands focus from Retry to ${replacement} when the client goes under it, ${where}`, () => {
            renderUnavailableOver(device);
            const retry = retryButton()!;
            retry.focus();
            expect(document.activeElement).withContext('focus, on Retry').toBe(retry);

            clientGoes();
            tickInZone();

            expect(retry.isConnected).withContext('Retry, still drawn').toBeFalse();
            const landing = device ? totalsLine() : retryButton();
            expect(landing).withContext(replacement).not.toBeNull();
            expect(document.activeElement).withContext(`focus, on ${replacement}`).toBe(landing);
          });

          it(`leaves focus put elsewhere where it is when the client goes, ${where}`, () => {
            renderUnavailableOver(device);
            const elsewhere = document.body.appendChild(document.createElement('button'));
            try {
              elsewhere.focus();

              clientGoes();
              tickInZone();

              expect(document.activeElement).withContext('focus, where the reader put it').toBe(elsewhere);
            } finally {
              elsewhere.remove();
            }
          });

          it(`moves no focus when the client goes with focus nowhere, ${where}`, () => {
            renderUnavailableOver(device);
            expect(document.activeElement).withContext('focus before').toBe(document.body);

            clientGoes();
            tickInZone();

            expect(document.activeElement).withContext('focus after').toBe(document.body);
          });
        }

        for (const [locale, word, sentence] of [
          ['en', 'Reload page', 'Close the app and open it again.'],
          ['ja', 'ページを再読み込み', 'アプリを閉じて、もう一度開いてください。'],
          ['tc', '重新載入頁面', '請關閉應用程式後再重新開啟。'],
        ] as const) {
          it(`names the reload in the catalog's words: ${locale}`, () => {
            renderUnavailableOver(false, locale);
            clientGoes();

            expect(retryButton()?.textContent?.trim()).toBe(word);
          });

          it(`says to open the app again in the catalog's words: ${locale}`, () => {
            renderUnavailableOver(true, locale);
            clientGoes();

            expect(totalsLine()?.querySelector('.period-totals-reopen')?.textContent?.trim()).toBe(sentence);
          });
        }
      });

      it('announces the settled line once the recount lands', async () => {
        renderUnavailable();
        settleReadyOnRetry();

        await component.onRetryTotals();

        expect(totals.retry).toHaveBeenCalled();
        expect(announcer().announce).toHaveBeenCalledOnceWith(
          'transactions.totalsAnnouncement:{"spent":"USD 120","net":"USD 280"}',
          'polite',
          'replace'
        );
      });

      it('moves focus to the totals line once the settled line renders', async () => {
        renderUnavailable();
        settleReadyOnRetry();
        retryButton()!.focus();

        await component.onRetryTotals();
        tickInZone();

        expect(retryButton()).toBeNull();
        const line = totalsLine()!;
        expect(line.getAttribute('tabindex')).toBe('-1');
        expect(document.activeElement).toBe(line);
      });

      it("cancels a held Enter's repeats on the totals line it focused", async () => {
        renderUnavailable();
        settleReadyOnRetry();
        retryButton()!.focus();

        await component.onRetryTotals();
        tickInZone();

        expect(document.activeElement).withContext('focus, on the totals line').toBe(totalsLine());
        expect(pressKey(document.activeElement!, 'Enter', { repeat: true }).defaultPrevented)
          .withContext("a held Enter's repeat")
          .toBeTrue();
      });

      it('leaves focus where the viewer put it while the recount was out', async () => {
        renderUnavailable();
        settleReadyOnRetry();
        const elsewhere = document.body.appendChild(document.createElement('button'));
        try {
          elsewhere.focus();

          await component.onRetryTotals();
          tickInZone();

          expect(document.activeElement).toBe(elsewhere);
        } finally {
          elsewhere.remove();
        }
      });

      it("says nothing and leaves focus on the shell's Refresh when that asked for the recount", async () => {
        renderUnavailable();
        settleReadyOnRetry();
        const refresh = document.body.appendChild(document.createElement('button'));
        try {
          refresh.focus();

          TestBed.inject(StaleReadsService).reopenStopped();
          await new Promise(resolve => setTimeout(resolve));
          tickInZone();

          expect(totals.retry).withContext('recounts').toHaveBeenCalledTimes(1);
          expect(retryButton()).withContext('Retry, gone with the settled line').toBeNull();
          expect(announcer().announce).not.toHaveBeenCalled();
          expect(document.activeElement).withContext('focus').toBe(refresh);
        } finally {
          refresh.remove();
        }
      });

      it('stays silent and leaves focus alone when the recount was superseded', async () => {
        renderUnavailable();
        totals.retry.and.resolveTo(false);

        await component.onRetryTotals();
        tickInZone();

        expect(announcer().announce).not.toHaveBeenCalled();
        expect(document.activeElement).not.toBe(totalsLine());
      });

      for (const locale of ['en', 'ja', 'tc'] as const) {
        it(`names Retry by the totals it loads again, holding the word it shows, apart from the list's Retry, in ${locale}`, () => {
          const say = catalogTranslator(locale);
          const words = (key: string): string => {
            const text = say(key);
            expect(text).withContext(`${locale} holds ${key}`).not.toBe(key);
            return text;
          };
          TestBed.overrideProvider(TranslationService, { useValue: catalogTranslationStub(locale) });
          renderUnavailable();

          const retry = retryButton();
          expect(retry).withContext("the totals' Retry").toBeTruthy();
          if (!retry) return;
          const shown = (retry.querySelector('.mdc-button__label') ?? retry).textContent?.replace(/\s+/g, ' ').trim() ?? '';
          const name = accessibleName(retry);
          expect(shown).withContext("Retry shows the catalog's word").toBe(words('common.retry'));
          expect(holdsShownWords(name, shown, locale)).withContext(`"${name}" holds "${shown}" whole`).toBeTrue();
          if (locale !== 'ja') {
            expect(name.startsWith(shown)).withContext(`"${name}" opens with "${shown}", as ${locale} lets the verb lead`).toBeTrue();
          }
          expect(name).withContext("the catalog's words for transactions.retryTotals").toBe(words('transactions.retryTotals'));
          expect(name)
            .withContext("the list's Retry, which can stand on the page beside it, reads transactions.retryList")
            .not.toBe(words('transactions.retryList'));
        });
      }
    });
  }

  for (const placement of ['desktop', 'phone'] as const) {
    describe(`focus through a calculation of the totals (${placement})`, () => {
      const phone = placement === 'phone';
      const group = () =>
        el().querySelector(phone ? '.period-totals-line' : '.period-totals-slot') as HTMLElement;
      const retryButton = () =>
        el().querySelector(phone ? '.period-totals-retry-link' : '.period-totals-retry') as HTMLButtonElement;
      const calculateButton = () =>
        el().querySelector(phone ? '.period-totals-calc-link' : '.period-totals-calc') as HTMLButtonElement;
      const announced = () =>
        (TestBed.inject(AnnouncerService) as jasmine.SpyObj<AnnouncerService>).announce;
      const tickInZone = () => TestBed.inject(NgZone).run(() => TestBed.tick());

      afterEach(() => (document.activeElement as HTMLElement | null)?.blur());

      for (const locale of ['en', 'ja', 'tc'] as const) {
        it(`is a group named by the catalog whatever it shows, in ${locale}`, () => {
          TestBed.overrideProvider(TranslationService, { useValue: catalogTranslationStub(locale) });
          render();
          mobile(phone);
          totals.totals.set({ expense: 120, income: 400, balance: 280 } as TypeTotals);
          const name = { en: 'Period totals', ja: '期間の合計', tc: '期間總計' }[locale];

          for (const status of [
            { kind: 'computing' }, { kind: 'ready' }, { kind: 'unavailable' }, { kind: 'over-cap', serverCount: 1200 },
          ] as PeriodTotalsStatus[]) {
            totals.status.set(status);
            fixture.detectChanges();

            expect(group().getAttribute('role')).withContext(`role, ${status.kind}`).toBe('group');
            expect(accessibleName(group())).withContext(`name, ${status.kind}`).toBe(name);
          }
        });
      }

      for (const { ask, method, from, button } of [
        {
          ask: 'Calculate totals',
          method: 'calculate',
          from: { kind: 'over-cap', serverCount: 1200 },
          button: calculateButton,
        },
        { ask: 'Retry', method: 'retry', from: { kind: 'unavailable' }, button: retryButton },
      ] as const) {
        describe(`${ask} pressed`, () => {
          let resolveSweep: (settled: boolean) => void;

          beforeEach(() => {
            render();
            totals.status.set(from);
            mobile(phone);
            totals[method].and.callFake(() => {
              totals.status.set({ kind: 'computing' });
              return new Promise<boolean>(resolve => (resolveSweep = resolve));
            });
          });

          function press(held: boolean): void {
            if (held) button().focus();
            button().click();
            tickInZone();
            expect(button()).withContext('the pressed button, gone while the sweep is out').toBeNull();
          }

          async function settle(kind: 'ready' | 'unavailable' | 'over-cap', current = true): Promise<void> {
            if (kind === 'ready') {
              totals.totals.set({ expense: 120, income: 400, balance: 280 } as TypeTotals);
            }
            totals.status.set(kind === 'over-cap' ? { kind, serverCount: 1200 } : { kind });
            resolveSweep(current);
            await new Promise(resolve => setTimeout(resolve));
          }

          it('keeps focus on the group while the sweep is out and after it lands', async () => {
            press(true);
            expect(document.activeElement).withContext('while the sweep is out').toBe(group());

            await settle('ready');
            tickInZone();

            expect(document.activeElement).withContext('after it lands').toBe(group());
            expect(announced()).toHaveBeenCalledOnceWith(
              'transactions.totalsAnnouncement:{"spent":"USD 120","net":"USD 280"}', 'polite', 'replace'
            );
          });

          it('announces a sweep that fails and moves focus from the group to Retry', async () => {
            press(true);
            await settle('unavailable');
            tickInZone();

            expect(announced()).toHaveBeenCalledOnceWith('transactions.totalsUnavailable', 'polite', 'replace');
            expect(retryButton()).not.toBeNull();
            expect(document.activeElement).toBe(retryButton());
          });

          it('leaves focus moved elsewhere while the sweep was out, landed or failed', async () => {
            const elsewhere = document.body.appendChild(document.createElement('button'));
            try {
              for (const kind of ['ready', 'unavailable'] as const) {
                totals.status.set(from);
                tickInZone();
                press(true);
                elsewhere.focus();
                await settle(kind);
                tickInZone();

                expect(document.activeElement).withContext(kind).toBe(elsewhere);
              }
            } finally {
              elsewhere.remove();
            }
          });

          it('moves no focus at any point for a press that held none in the totals', async () => {
            for (const kind of ['ready', 'unavailable'] as const) {
              totals.status.set(from);
              tickInZone();
              press(false);
              expect(document.activeElement).withContext(`${kind}, while the sweep is out`).toBe(document.body);

              await settle(kind);
              tickInZone();

              expect(document.activeElement).withContext(`${kind}, settled`).toBe(document.body);
            }
            expect(announced()).withContext('both settled lines, still announced').toHaveBeenCalledTimes(2);
          });

          if (ask === 'Retry') {
            it("lands as it does alone with a read held stale and the list's failed page opened again by the same press", async () => {
              const lined: Subject<HeldAnswer<string>>[] = [];
              TestBed.inject(StaleReadsService)
                .hold('Goals', 'rows kept elsewhere', () => {
                  const listener = new Subject<HeldAnswer<string>>();
                  lined.push(listener);
                  return listener;
                })
                .subscribe();
              lined[0].next({ value: 'kept', fromServer: true });
              spyOn(console, 'warn');
              lined[0].error(Object.assign(new Error('stopped'), { code: 'unavailable' }));
              windowMock.loadError.set('initial');
              windowMock.retry.and.callFake(async () => windowMock.loadError.set(null));

              press(true);
              expect(lined.length).withContext('listeners on the stale read').toBe(2);
              expect(windowMock.retry).withContext("the list's page").toHaveBeenCalledTimes(1);
              lined[1].next({ value: 'newer', fromServer: true });
              tickInZone();
              expect(document.activeElement).withContext('focus, while the recount is out').toBe(group());

              await settle('unavailable');
              tickInZone();
              expect(document.activeElement).withContext('focus, once the recount failed again').toBe(retryButton());

              press(true);
              await settle('ready');
              tickInZone();
              expect(document.activeElement).withContext('focus, once the recount landed').toBe(group());
            });
          }

          it('stays on the group and says nothing when something newer superseded the sweep', async () => {
            press(true);
            await settle('unavailable', false);
            tickInZone();

            expect(announced()).not.toHaveBeenCalled();
            expect(document.activeElement).toBe(group());
          });

          it('lands in the other placement when the width changed while the sweep was out', async () => {
            press(true);
            mobile(!phone);
            await settle('ready');
            tickInZone();

            expect(document.activeElement)
              .toBe(el().querySelector(phone ? '.period-totals-slot' : '.period-totals-line'));
          });

          it('lands on the Retry of the other placement when the width changed while a sweep that then fails was out', async () => {
            press(true);
            mobile(!phone);
            await settle('unavailable');
            tickInZone();

            const other = el().querySelector<HTMLElement>(phone ? '.period-totals-retry' : '.period-totals-retry-link');
            expect(other).withContext("the other placement's Retry").not.toBeNull();
            expect(retryButton()).withContext("the first placement's Retry, gone with it").toBeNull();
            expect(announced()).toHaveBeenCalledOnceWith('transactions.totalsUnavailable', 'polite', 'replace');
            expect(document.activeElement).toBe(other);
          });

          it('moves and announces nothing once the page is left mid-sweep', async () => {
            press(true);
            fixture.destroy();
            const left = document.activeElement;
            const focus = spyOn(HTMLElement.prototype, 'focus').and.callThrough();
            await settle('unavailable');
            tickInZone();

            expect(announced()).not.toHaveBeenCalled();
            expect(focus).not.toHaveBeenCalled();
            expect(document.activeElement).toBe(left);
          });

          if (method === 'retry') {
            it('stays on the group when the recount lands over the cap', async () => {
              press(true);
              await settle('over-cap');
              tickInZone();

              expect(announced())
                .toHaveBeenCalledOnceWith('transactions.totalsOverCapAnnouncement', 'polite', 'replace');
              expect(document.activeElement).toBe(group());
            });
          }
        });
      }
    });
  }

  it('says the totals are still unavailable when the recount fails again', async () => {
    render();
    totals.status.set({ kind: 'unavailable' });
    fixture.detectChanges();
    totals.retry.and.resolveTo(true);

    await component.onRetryTotals();

    expect((TestBed.inject(AnnouncerService) as jasmine.SpyObj<AnnouncerService>).announce)
      .toHaveBeenCalledOnceWith('transactions.totalsUnavailable', 'polite', 'replace');
  });

  it('neither announces nor throws when the page goes before the recount lands', async () => {
    render();
    totals.status.set({ kind: 'unavailable' });
    fixture.detectChanges();
    let land!: (landed: boolean) => void;
    totals.retry.and.returnValue(new Promise<boolean>(resolve => (land = resolve)));

    const pending = component.onRetryTotals();
    fixture.destroy();
    land(true);

    await expectAsync(pending).toBeResolved();
    expect((TestBed.inject(AnnouncerService) as jasmine.SpyObj<AnnouncerService>).announce)
      .not.toHaveBeenCalled();
  });

  describe('the filters\' picker floor', () => {
    const filtersFloor = async () => {
      render();
      await fixture.whenStable();
      fixture.detectChanges();
      const filters = fixture.debugElement.query(By.directive(TransactionFiltersStubComponent))
        .componentInstance as TransactionFiltersStubComponent;
      return filters.floor();
    };

    it('hands the filters the date of the oldest row', async () => {
      const oldest = new Date(2024, 11, 5, 12);
      earliestRead.and.resolveTo(oldest);

      expect(await filtersFloor()).toEqual(oldest);
    });

    it('floors an account with no rows at the current year', async () => {
      earliestRead.and.resolveTo(null);

      expect(await filtersFloor()).toEqual(new Date(new Date().getFullYear(), 0, 1));
    });

    it('gives the filters no floor when the read fails', async () => {
      earliestRead.and.rejectWith(new Error('unavailable'));

      expect(await filtersFloor())
        .withContext('null is also the floor held before any read lands, so this catches only an error path that sets one')
        .toBeNull();
    });
  });

  describe('whether the account holds any row', () => {
    const rent = createTransaction({ id: 'rent', description: 'Rent' });
    const oldest = new Date(2024, 11, 5, 12);
    let notice: FakeNotice;
    let list: jasmine.SpyObj<Pick<TransactionListComponent, 'deleteFailed' | 'deleteUndone' | 'deleteTooLate'>>;

    const listGot = (): boolean =>
      (fixture.debugElement.query(By.directive(TransactionListStubComponent))
        .componentInstance as TransactionListStubComponent).accountHasRows();

    /** Renders the page and lets its first read of the oldest row land. */
    function renderSettled(): void {
      render();
      settle();
    }

    function settle(): void {
      flushMicrotasks();
      fixture.detectChanges();
    }

    function show(rows: Transaction[]): void {
      windowMock.window.set(rows);
      windowMock.visibleWindow.set(rows);
      fixture.detectChanges();
    }

    beforeEach(() => {
      notice = new FakeNotice('transactions.deleted', 'common.undo');
      (TestBed.inject(NotificationService) as jasmine.SpyObj<NotificationService>).withAction.and.returnValue(notice);
      list = jasmine.createSpyObj('list', ['deleteFailed', 'deleteUndone', 'deleteTooLate']);
    });

    it('tells the list the account has rows before the server has answered', fakeAsync(() => {
      earliestRead.and.returnValue(new Promise<Date | null>(() => undefined));
      renderSettled();

      expect(listGot()).toBeTrue();
    }));

    it('tells the list the account has no rows once the server answers that it has none', fakeAsync(() => {
      earliestRead.and.resolveTo(null);
      renderSettled();

      expect(listGot()).toBeFalse();
    }));

    it('tells the list the account has rows once the server answers with its oldest row', fakeAsync(() => {
      earliestRead.and.resolveTo(oldest);
      renderSettled();

      expect(listGot()).toBeTrue();
    }));

    it('keeps what it told the list when the first read fails', fakeAsync(() => {
      earliestRead.and.rejectWith(new Error('unavailable'));
      renderSettled();

      expect(listGot()).toBeTrue();
    }));

    it('tells the list the account has rows as soon as one is added, though the filtered list stays empty', fakeAsync(() => {
      earliestRead.and.resolveTo(null);
      renderSettled();
      expect(listGot()).withContext('before the add').toBeFalse();

      lastMutation.set({ kind: 'add', id: 'elsewhere', date: Timestamp.fromDate(new Date(2020, 0, 1)), seq: 1 });
      settle();

      expect(component.transactions()).withContext('the filtered list').toEqual([]);
      expect(listGot()).toBeTrue();
      expect(earliestRead).withContext('the server, not asked again for an add').toHaveBeenCalledTimes(1);
    }));

    it('leaves what it told the list alone when a row is only edited', fakeAsync(() => {
      earliestRead.and.resolveTo(null);
      renderSettled();

      lastMutation.set({ kind: 'update', id: 'elsewhere', seq: 1 });
      settle();

      expect(listGot()).toBeFalse();
      expect(earliestRead).toHaveBeenCalledTimes(1);
    }));

    it('takes a row the list shows as proof the account has rows, whatever the server last said', fakeAsync(() => {
      earliestRead.and.resolveTo(null);
      renderSettled();
      expect(listGot()).withContext('before a row shows').toBeFalse();

      show([rent]);
      expect(listGot()).withContext('with a row listed').toBeTrue();

      show([]);
      expect(listGot()).withContext('once a filter leaves the list empty again').toBeTrue();
    }));

    it('does not ask the server again while a delete waits out its Undo window', fakeAsync(() => {
      earliestRead.and.resolveTo(oldest);
      renderSettled();
      show([rent]);

      void component.onDeleteTransaction(rent, list);
      tick(UNDO_WINDOW_MS - 1);
      settle();

      expect(component.transactions()).withContext('the list, with the row hidden').toEqual([]);
      expect(earliestRead).withContext('reads of the oldest row').toHaveBeenCalledTimes(1);
      expect(listGot()).withContext('the adjust-filters words stand while Undo is offered').toBeTrue();

      tick(1);
      flushMicrotasks();
    }));

    it('asks the server again once a delete has landed, and tells the list the account has no rows when it answers none', fakeAsync(() => {
      earliestRead.and.resolveTo(oldest);
      renderSettled();
      show([rent]);
      earliestRead.and.resolveTo(null);

      void component.onDeleteTransaction(rent, list);
      tick(UNDO_WINDOW_MS);
      settle();

      expect(earliestRead).withContext('reads of the oldest row').toHaveBeenCalledTimes(2);
      expect(listGot()).toBeFalse();
    }));

    it('keeps telling the list the account has rows when the server answers one after a delete has landed', fakeAsync(() => {
      earliestRead.and.resolveTo(oldest);
      renderSettled();
      show([rent]);

      void component.onDeleteTransaction(rent, list);
      tick(UNDO_WINDOW_MS);
      settle();

      expect(earliestRead).toHaveBeenCalledTimes(2);
      expect(listGot()).toBeTrue();
    }));

    it('keeps what it told the list when the read after a delete fails', fakeAsync(() => {
      earliestRead.and.resolveTo(oldest);
      renderSettled();
      show([rent]);
      earliestRead.and.rejectWith(new Error('unavailable'));

      void component.onDeleteTransaction(rent, list);
      tick(UNDO_WINDOW_MS);
      settle();

      expect(earliestRead).toHaveBeenCalledTimes(2);
      expect(listGot()).toBeTrue();
    }));

    it('never asks the server again for a delete that was undone', fakeAsync(() => {
      earliestRead.and.resolveTo(oldest);
      renderSettled();
      show([rent]);

      void component.onDeleteTransaction(rent, list);
      notice.press();
      settle();
      tick(UNDO_WINDOW_MS);
      settle();

      expect(list.deleteUndone).toHaveBeenCalledOnceWith('rent');
      expect(earliestRead).withContext('reads of the oldest row').toHaveBeenCalledTimes(1);
      expect(listGot()).toBeTrue();
    }));

    it('does not let an answer asked for before an add overrule the add', fakeAsync(() => {
      earliestRead.and.resolveTo(oldest);
      renderSettled();
      show([rent]);
      let answer: (earliest: Date | null) => void = () => undefined;
      earliestRead.and.returnValue(new Promise<Date | null>(resolve => (answer = resolve)));

      void component.onDeleteTransaction(rent, list);
      tick(UNDO_WINDOW_MS);
      settle();
      expect(earliestRead).withContext('the read after the delete, still out').toHaveBeenCalledTimes(2);

      lastMutation.set({ kind: 'add', id: 'new', seq: 1 });
      settle();
      answer(null);
      settle();

      expect(listGot()).toBeTrue();
    }));
  });

  it('hands the insight chips the rows it hides', fakeAsync(() => {
    const notice = new FakeNotice('transactions.deleted', 'common.undo');
    (TestBed.inject(NotificationService) as jasmine.SpyObj<NotificationService>).withAction.and.returnValue(notice);
    render();
    const handed = (): string[] => [
      ...(fixture.debugElement.query(By.directive(InsightChipsStubComponent)).componentInstance as InsightChipsStubComponent)
        .exclude(),
    ];
    const rent = createTransaction({ id: 'rent', description: 'Rent' });

    void component.onDeleteTransaction(rent, jasmine.createSpyObj('list', ['deleteFailed', 'deleteUndone', 'deleteTooLate']));
    fixture.detectChanges();
    expect(handed()).withContext('while its delete waits').toEqual(['rent']);

    notice.press();
    flushMicrotasks();
    fixture.detectChanges();
    expect(handed()).withContext('back on Undo').toEqual([]);
  }));

  it('offers all three add entries from the desktop menu', () => {
    render();

    const panel = openAddMenu();
    const items = Array.from(panel.querySelectorAll('button[mat-menu-item]')) as HTMLButtonElement[];
    expect(items.map(b => b.textContent?.trim())).toEqual([
      'addtransactions.addTransaction',
      'photo_cameraimport.importFromCamera',
      'upload_fileimport.importFromFile',
    ]);

    items[1].click();
    expect(quickAddSpy.openScanReceipt).toHaveBeenCalled();
  });
});

describe('TransactionsComponent, a link to its saved searches (real template and filters)', () => {
  let fixture: ComponentFixture<TransactionsComponent>;
  let claim: jasmine.Spy;
  let router: jasmine.SpyObj<Router>;
  let snapshotParams: Record<string, string>;
  let queryParams$: Subject<Record<string, string>>;
  let savedSearches: ReturnType<typeof signal<SavedSearch[]>>;
  let windowMock: ReturnType<typeof createMockWindowSource>;

  const searchField = (): HTMLInputElement | null =>
    (fixture.nativeElement as HTMLElement).querySelector<HTMLInputElement>('app-transaction-filters .search-input');

  function open(params: Record<string, string>): void {
    snapshotParams = params;
    fixture = TestBed.createComponent(TransactionsComponent);
    document.body.appendChild(fixture.nativeElement);
    fixture.detectChanges();
    TestBed.tick();
    fixture.detectChanges();
    TestBed.tick();
    fixture.detectChanges();
  }

  afterEach(() => {
    fixture?.destroy();
    (fixture?.nativeElement as HTMLElement | undefined)?.remove();
  });

  beforeEach(async () => {
    claim = jasmine.createSpy('claim');
    router = jasmine.createSpyObj('Router', ['navigate'], { events: EMPTY });
    router.navigate.and.resolveTo(true);
    snapshotParams = {};
    queryParams$ = new Subject<Record<string, string>>();
    savedSearches = signal<SavedSearch[]>([]);
    windowMock = createMockWindowSource();
    const userId = signal<string | null>('user-1');
    const user = createMockUser('user-1');

    await TestBed.configureTestingModule({
      imports: [TransactionsComponent],
      providers: [
        provideAppDatepickerForTests(),
        {
          provide: TransactionService,
          useValue: {
            transactions: signal<Transaction[]>([]),
            isLoading: signal(false),
            lastMutation: signal<TransactionMutation | null>(null),
            deleteTransaction: jasmine.createSpy('deleteTransaction').and.resolveTo(undefined),
            getTransactionOnce: jasmine.createSpy('getTransactionOnce').and.resolveTo(null),
            getEarliestTransactionDateFromServer: jasmine.createSpy('getEarliest').and.resolveTo(null),
            getTransactionDatesForMonth: jasmine.createSpy('getTransactionDatesForMonth').and.returnValue(of([])),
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
            currentUser: signal<User | null>({ ...user, preferences: { ...user.preferences, baseCurrency: 'USD' } }),
            isLoading: signal(false),
            userId,
            stillSignedInAs: (uid: string) => userId() === uid,
          },
        },
        {
          provide: CurrencyService,
          useValue: {
            formatCurrency: (value: number, code: string) => `${code} ${value}`,
            getSupportedCurrencies: () => [{ code: 'USD', nameKey: 'currencies.usd', symbol: '$' }],
          },
        },
        {
          provide: NotificationService,
          useValue: jasmine.createSpyObj('NotificationService', ['success', 'error', 'info', 'withAction']),
        },
        { provide: AnnouncerService, useValue: jasmine.createSpyObj('AnnouncerService', ['announce']) },
        {
          provide: MatDialog,
          useValue: jasmine.createSpyObj(
            'MatDialog',
            { open: { afterClosed: () => of(undefined) } },
            { openDialogs: [], afterOpened: EMPTY, afterAllClosed: EMPTY }
          ),
        },
        {
          provide: QuickAddService,
          useValue: jasmine.createSpyObj('QuickAddService', ['openAddTransaction', 'openScanReceipt', 'openImportPhotos']),
        },
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: { queryParamMap: { get: (k: string) => snapshotParams[k] ?? null } },
            queryParams: queryParams$.asObservable(),
          },
        },
        { provide: Router, useValue: router },
        { provide: PageArrivalService, useValue: { claim } },
        {
          provide: SearchHistoryService,
          useValue: {
            savedSearches,
            recentSearches: signal<SavedSearch[]>([]),
            loadSearches: () => of([]),
            recordRecent: () => Promise.resolve(),
            saveSearch: () => Promise.resolve('saved-id'),
            touch: () => Promise.resolve(),
            deleteSearch: () => Promise.resolve(),
          },
        },
        { provide: GoalService, useValue: { goals: signal([]), activeGoals: signal([]), getGoals: () => of([]) } },
        { provide: AnalyticsService, useValue: jasmine.createSpyObj('AnalyticsService', ['trackTransactionSearch']) },
        provideNoMotion(),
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
            LoadingSpinnerComponent,
            FitTextDirective,
            TranslatePipe,
            TransactionFiltersComponent,
            InsightChipsStubComponent,
            TransactionListStubComponent,
          ],
          schemas: [NO_ERRORS_SCHEMA],
          providers: [
            { provide: TransactionWindowService, useValue: windowMock },
            { provide: PeriodTotalsService, useValue: createMockPeriodTotals() },
          ],
        },
      })
      .compileComponents();
  });

  it('claims the arrival and ends with focus in the filters\' search field', () => {
    open({ section: 'saved-searches' });

    expect(claim).toHaveBeenCalledTimes(1);
    expect(searchField()).withContext('the search field, which the filters panel shows only open').not.toBeNull();
    expect(document.activeElement).toBe(searchField());
  });

  it('shows the saved searches under the field it focused', () => {
    savedSearches.set([{
      id: 's1',
      userId: 'user-1',
      query: 'utilities',
      label: 'Bills',
      pinned: false,
      lastUsedAt: Timestamp.fromMillis(1_800_000_000_000),
    }]);
    open({ section: 'saved-searches' });

    expect(Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll('.search-suggestions .suggestion-text'),
      row => row.textContent?.trim()
    )).toEqual(['Bills']);
  });

  it('opens in its usual shape, claims nothing and focuses no search for a section it does not have', () => {
    open({ section: 'nonsense' });

    expect(claim).not.toHaveBeenCalled();
    expect(searchField()).withContext('the filters panel, left closed').toBeNull();
  });

  it('leaves section in the address when it strips a consumed action', fakeAsync(() => {
    open({ section: 'saved-searches' });
    queryParams$.next({ action: 'add', section: 'saved-searches' });
    tick(100);

    expect(router.navigate).toHaveBeenCalledTimes(1);
    const extras = router.navigate.calls.mostRecent().args[1]!;
    expect(extras.queryParamsHandling).toBe('merge');
    expect(Object.keys(extras.queryParams ?? {})).not.toContain('section');
  }));

  describe('a View whose row a filter hides', () => {
    const lunch = createTransaction({ id: 'tx-7', description: 'Lunch', categoryId: 'c1' });
    const yearsAgo: Transaction = { ...lunch, date: Timestamp.fromDate(new Date(2020, 2, 14)) };
    const panel = (): TransactionFiltersComponent =>
      fixture.debugElement.query(By.directive(TransactionFiltersComponent)).componentInstance as TransactionFiltersComponent;

    it("empties the panel's filters, and the panel's own emission resets the window before the row is scrolled to and opened", fakeAsync(() => {
      const transactions = TestBed.inject(TransactionService) as unknown as { getTransactionOnce: jasmine.Spy };
      const notifications = TestBed.inject(NotificationService) as jasmine.SpyObj<NotificationService>;
      const dialog = TestBed.inject(MatDialog) as jasmine.SpyObj<MatDialog>;
      transactions.getTransactionOnce.and.resolveTo(lunch);
      windowMock.reset.and.callFake((filters: TransactionFilters = {}) => {
        windowMock.visibleWindow.set(Object.keys(filters).length ? [] : [lunch]);
        return Promise.resolve();
      });
      open({});
      tick();
      fixture.componentInstance.applyExternalFilters({ categoryId: 'c2' });
      fixture.detectChanges();
      tick();
      expect(panel().filters).toEqual({ categoryId: 'c2' });
      expect(windowMock.reset.calls.mostRecent().args[0]).toEqual({ categoryId: 'c2' });
      windowMock.reset.calls.reset();

      queryParams$.next({ tx: 'tx-7' });
      tick();
      expect(windowMock.reset).withContext('until the panel has taken the cleared filters').not.toHaveBeenCalled();
      expect(windowMock.requestScrollTo).not.toHaveBeenCalled();

      fixture.detectChanges();
      tick();

      expect(panel().filters).toEqual({});
      expect(panel().activeQuickFilter()).toBeNull();
      expect(windowMock.reset).toHaveBeenCalledOnceWith({}, 'desc');
      expect(windowMock.reset).toHaveBeenCalledBefore(windowMock.requestScrollTo);
      expect(windowMock.requestScrollTo).toHaveBeenCalledOnceWith('tx-7');
      expect(dialog.open).toHaveBeenCalledOnceWith(TransactionFormComponent, jasmine.objectContaining({
        data: { mode: 'edit', transaction: lunch },
      }));
      expect(notifications.info).toHaveBeenCalledTimes(1);
    }));

    it("clears the month the panel opens on when the row is dated outside it, and says the dates were widened", fakeAsync(() => {
      const transactions = TestBed.inject(TransactionService) as unknown as { getTransactionOnce: jasmine.Spy };
      const notifications = TestBed.inject(NotificationService) as jasmine.SpyObj<NotificationService>;
      transactions.getTransactionOnce.and.resolveTo(yearsAgo);
      windowMock.reset.and.callFake((filters: TransactionFilters = {}) => {
        windowMock.visibleWindow.set(Object.keys(filters).length ? [] : [yearsAgo]);
        return Promise.resolve();
      });
      open({});
      tick();
      expect(Object.keys(panel().filters).sort()).withContext('this month, the panel\'s opening filter').toEqual(['endDate', 'startDate']);

      queryParams$.next({ tx: 'tx-7' });
      tick();
      fixture.detectChanges();
      tick();

      expect(panel().filters).toEqual({});
      expect(windowMock.requestScrollTo).toHaveBeenCalledOnceWith('tx-7');
      expect(notifications.info).toHaveBeenCalledOnceWith(
        echoTranslation('transactions.datesWidenedToShow', { description: 'Lunch' })
      );
    }));

    it('says the filters were cleared when the reader set a type beside the opening month', fakeAsync(() => {
      const transactions = TestBed.inject(TransactionService) as unknown as { getTransactionOnce: jasmine.Spy };
      const notifications = TestBed.inject(NotificationService) as jasmine.SpyObj<NotificationService>;
      transactions.getTransactionOnce.and.resolveTo(yearsAgo);
      windowMock.reset.and.callFake((filters: TransactionFilters = {}) => {
        windowMock.visibleWindow.set(Object.keys(filters).length ? [] : [yearsAgo]);
        return Promise.resolve();
      });
      open({});
      tick();
      panel().filters.type = 'expense';
      panel().onFilterChange();
      tick();
      expect(Object.keys(panel().filters).sort()).withContext('this month and the type').toEqual(['endDate', 'startDate', 'type']);

      queryParams$.next({ tx: 'tx-7' });
      tick();
      fixture.detectChanges();
      tick();

      expect(panel().filters).toEqual({});
      expect(notifications.info).toHaveBeenCalledOnceWith(
        echoTranslation('transactions.filtersClearedToShow', { description: 'Lunch' })
      );
    }));

    it('shows the cleared panel: the search box empty and no quick filter pressed', fakeAsync(() => {
      const transactions = TestBed.inject(TransactionService) as unknown as { getTransactionOnce: jasmine.Spy };
      open({});
      tick();
      const host = fixture.nativeElement as HTMLElement;
      const pressed = (): string[] => Array.from(
        host.querySelectorAll('app-transaction-filters .quick-btn'),
        button => `${button.getAttribute('aria-pressed')}/${button.classList.contains('active')}`
      ).filter(state => state !== 'false/false' && state !== 'null/false');
      const settle = (): void => {
        fixture.detectChanges();
        tick();
        fixture.detectChanges();
      };
      transactions.getTransactionOnce.and.resolveTo(yearsAgo);
      panel().expanded.set(true);
      settle();
      const box = searchField()!;
      box.value = 'dinner';
      box.dispatchEvent(new Event('input'));
      tick(250);
      host.querySelectorAll<HTMLButtonElement>('app-transaction-filters .quick-btn')[2].click();
      settle();
      expect(box.value).withContext('the search, before').toBe('dinner');
      expect(pressed()).withContext('this month, before').toEqual(['true/true']);
      expect(windowMock.reset.calls.mostRecent().args[0].searchQuery).toBe('dinner');

      queryParams$.next({ tx: 'tx-7' });
      tick();
      settle();

      expect(searchField()).withContext('the same box, still shown').toBe(box);
      expect(box.value).toBe('');
      expect(pressed()).toEqual([]);
      expect(windowMock.reset.calls.mostRecent().args[0]).toEqual({});
      expect(windowMock.requestScrollTo).toHaveBeenCalledOnceWith('tx-7');
    }));

    for (const [label, type] of [
      ['a search', (host: HTMLElement) => {
        const box = host.querySelector<HTMLInputElement>('app-transaction-filters .search-input')!;
        box.value = 'dinner';
        box.dispatchEvent(new Event('input'));
      }],
      ['an amount', () => {
        panel().filters.minAmount = 5;
        panel().onAmountInput();
      }],
    ] as [string, (host: HTMLElement) => void][]) {
      it(`still opens the row when ${label} typed just before View is committed by the panel's own timer before the panel has taken the cleared filters (#678)`, fakeAsync(() => {
        const transactions = TestBed.inject(TransactionService) as unknown as { getTransactionOnce: jasmine.Spy };
        const notifications = TestBed.inject(NotificationService) as jasmine.SpyObj<NotificationService>;
        const dialog = TestBed.inject(MatDialog) as jasmine.SpyObj<MatDialog>;
        transactions.getTransactionOnce.and.resolveTo(yearsAgo);
        windowMock.reset.and.callFake((filters: TransactionFilters = {}) => {
          windowMock.visibleWindow.set(Object.keys(filters).length ? [] : [yearsAgo]);
          return Promise.resolve();
        });
        open({});
        tick();
        panel().expanded.set(true);
        fixture.detectChanges();
        tick();
        fixture.detectChanges();
        windowMock.reset.calls.reset();

        type(fixture.nativeElement as HTMLElement);
        queryParams$.next({ tx: 'tx-7' });
        tick();
        expect(fixture.componentInstance.externalFilters()).withContext('the cleared set, handed to the panel').toEqual({});
        tick(250);

        expect(windowMock.reset).withContext("the timer's set, sent before the cleared one").toHaveBeenCalledTimes(1);
        expect(Object.keys(windowMock.reset.calls.mostRecent().args[0]).length).toBeGreaterThan(0);
        expect(dialog.open).withContext("under the timer's set").not.toHaveBeenCalled();

        fixture.detectChanges();
        tick();
        fixture.detectChanges();

        expect(panel().filters).toEqual({});
        expect(windowMock.reset.calls.mostRecent().args[0]).toEqual({});
        expect(windowMock.requestScrollTo).toHaveBeenCalledOnceWith('tx-7');
        expect(dialog.open).toHaveBeenCalledOnceWith(TransactionFormComponent, jasmine.objectContaining({
          data: { mode: 'edit', transaction: yearsAgo },
        }));
        expect(notifications.info).toHaveBeenCalledTimes(1);
      }));
    }

    it('leaves the month the panel opens on alone for a row dated inside it that the window lacks', fakeAsync(() => {
      const transactions = TestBed.inject(TransactionService) as unknown as { getTransactionOnce: jasmine.Spy };
      const notifications = TestBed.inject(NotificationService) as jasmine.SpyObj<NotificationService>;
      const dialog = TestBed.inject(MatDialog) as jasmine.SpyObj<MatDialog>;
      transactions.getTransactionOnce.and.resolveTo(lunch);
      open({});
      tick();
      const month = { ...panel().filters };
      windowMock.reset.calls.reset();

      queryParams$.next({ tx: 'tx-7' });
      tick();
      fixture.detectChanges();
      tick();

      expect(panel().filters).toEqual(month);
      expect(panel().activeQuickFilter()).toBe('thisMonth');
      expect(windowMock.reset).not.toHaveBeenCalled();
      expect(windowMock.jumpTo).toHaveBeenCalledOnceWith(lunch.date);
      expect(notifications.info).not.toHaveBeenCalled();
      expect(windowMock.requestScrollTo).toHaveBeenCalledOnceWith('tx-7');
      expect(dialog.open).toHaveBeenCalledTimes(1);
    }));
  });
});

/** The add form in the describe below: a dialog with one control, so focus has somewhere to go while it is open. */
@Component({ selector: 'app-add-form-stand-in', standalone: true, template: '<button type="button">Save</button>' })
class AddFormStandInComponent {}

describe('TransactionsComponent, focus once a form it opened, or one adding a row, has closed (real template, list and dialog)', () => {
  let fixture: ComponentFixture<TransactionsComponent>;
  let windowSource: ReturnType<typeof createMockWindowSource> & {
    scrollTarget: ReturnType<typeof signal<{ id: string; seq: number } | null>>;
  };
  let lastMutation: ReturnType<typeof signal<TransactionMutation | null>>;
  let mutationSeq: number;
  let queryParams$: Subject<Record<string, string>>;

  const added = createTransaction({ id: 'new', description: 'Lunch' });
  const el = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const heading = (): HTMLElement => el().querySelector<HTMLElement>('h1.page-title')!;
  const emptyStateButton = (): HTMLElement | null => el().querySelector<HTMLElement>('app-empty-state button');
  const newRowMenu = (): HTMLElement | null =>
    el().querySelector<HTMLElement>('[data-tx-id="new"] .action-btn, [data-tx-id="new"] .row-menu-btn');

  function render(): void {
    fixture = TestBed.createComponent(TransactionsComponent);
    document.body.appendChild(fixture.nativeElement);
    fixture.detectChanges();
    TestBed.tick();
  }

  /** Every queued task and microtask run, then a render, so the page's effects and render hooks have run. */
  async function settle(): Promise<void> {
    for (let pass = 0; pass < 3; pass++) {
      await new Promise(resolve => setTimeout(resolve));
      TestBed.tick();
    }
  }

  /** The add form opened from wherever focus is, with focus then inside it, as its focus trap puts it. */
  async function openForm(): Promise<MatDialogRef<AddFormStandInComponent>> {
    const ref = TestBed.inject(MatDialog).open(AddFormStandInComponent);
    TestBed.tick();
    await settle();
    expect(ref.componentInstance).withContext('the form, open').toBeTruthy();
    expect(document.querySelector('.cdk-overlay-container')?.contains(document.activeElement))
      .withContext('focus, inside the form').toBeTrue();
    return ref;
  }

  async function closeForm(ref: MatDialogRef<AddFormStandInComponent>): Promise<void> {
    const closed = firstValueFrom(ref.afterClosed());
    ref.close(true);
    TestBed.tick();
    await closed;
    await settle();
  }

  /** The form's save, as the service publishes it: the new id, while the form is still open. */
  function publishAdd(): void {
    lastMutation.set({ kind: 'add', id: added.id, seq: ++mutationSeq });
    TestBed.tick();
  }

  /** The refresh the add starts, drawing the rows the server answers with. */
  function refreshAnswers(rows: Transaction[]): void {
    windowSource.refresh.and.callFake(async () => {
      windowSource.window.set(rows);
      windowSource.visibleWindow.set(rows);
    });
  }

  afterEach(async () => {
    await closeEveryDialog();
    fixture?.destroy();
    (fixture?.nativeElement as HTMLElement | undefined)?.remove();
    document.querySelectorAll('.cdk-overlay-container').forEach(node => node.remove());
  });

  beforeEach(async () => {
    mutationSeq = 0;
    queryParams$ = new Subject<Record<string, string>>();
    lastMutation = signal<TransactionMutation | null>(null);
    const scrollTarget = signal<{ id: string; seq: number } | null>(null);
    windowSource = {
      ...createMockWindowSource(),
      scrollTarget,
      fetchingEdge: signal<'next' | 'prev' | null>(null),
      isFetching: signal(false),
      isReading: signal(false),
      fetchNext: jasmine.createSpy('fetchNext').and.resolveTo(0),
      fetchPrev: jasmine.createSpy('fetchPrev').and.resolveTo(0),
      retry: jasmine.createSpy('retry').and.resolveTo(undefined),
      searchReach: signal(null),
      mayRead: jasmine.createSpy('mayRead').and.returnValue(true),
      readOn: jasmine.createSpy('readOn'),
      clearScrollTarget: jasmine.createSpy('clearScrollTarget'),
    } as typeof windowSource;
    const userId = signal<string | null>('user-1');
    const user = createMockUser('user-1');
    const categoryHelper = jasmine.createSpyObj('CategoryHelperService', [
      'getCategoryName', 'getCategoryIcon', 'getCategoryColor',
    ]);
    categoryHelper.getCategoryName.and.returnValue('Cat');
    categoryHelper.getCategoryIcon.and.returnValue('icon');
    categoryHelper.getCategoryColor.and.returnValue('#000');
    const dateFormat = jasmine.createSpyObj('DateFormatService', ['formatDate', 'formatRelativeDate', 'formatRange']);
    dateFormat.formatDate.and.returnValue('date');
    dateFormat.formatRelativeDate.and.returnValue('rel');
    dateFormat.formatRange.and.returnValue('RANGE');

    await TestBed.configureTestingModule({
      imports: [TransactionsComponent],
      providers: [
        provideAppDialogs(),
        {
          provide: TransactionService,
          useValue: {
            transactions: signal<Transaction[]>([]),
            isLoading: signal(false),
            lastMutation,
            deleteTransaction: jasmine.createSpy('deleteTransaction').and.resolveTo(undefined),
            getTransactionOnce: jasmine.createSpy('getTransactionOnce').and.resolveTo(null),
            getEarliestTransactionDateFromServer: jasmine.createSpy('getEarliest').and.resolveTo(null),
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
            currentUser: signal<User | null>({ ...user, preferences: { ...user.preferences, baseCurrency: 'USD' } }),
            isLoading: signal(false),
            userId,
            stillSignedInAs: (uid: string) => userId() === uid,
          },
        },
        {
          provide: CurrencyService,
          useValue: {
            formatCurrency: (value: number, code: string) => `${code} ${value}`,
            amountInBase: (row: { amount: number; amountInBaseCurrency?: number }) => row.amountInBaseCurrency ?? row.amount,
          },
        },
        { provide: DateFormatService, useValue: dateFormat },
        { provide: CategoryHelperService, useValue: categoryHelper },
        { provide: FirestoreService, useValue: { subscribeToCollection: () => of([]) } },
        { provide: TranslationService, useValue: createTranslationStub() },
        {
          provide: NotificationService,
          useValue: jasmine.createSpyObj('NotificationService', ['success', 'error', 'info', 'withAction']),
        },
        { provide: AnnouncerService, useValue: jasmine.createSpyObj('AnnouncerService', ['announce']) },
        {
          provide: QuickAddService,
          useValue: jasmine.createSpyObj('QuickAddService', ['openAddTransaction', 'openScanReceipt', 'openImportPhotos']),
        },
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: { queryParamMap: { get: () => null } },
            queryParams: queryParams$.asObservable(),
          },
        },
        { provide: Router, useValue: jasmine.createSpyObj('Router', ['navigate'], { events: EMPTY }) },
        { provide: BreakpointObserver, useValue: { observe: () => of({ matches: false, breakpoints: {} }) } },
        provideNoMotion(),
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
            LoadingSpinnerComponent,
            FitTextDirective,
            TranslatePipe,
            TransactionFiltersStubComponent,
            InsightChipsStubComponent,
            TransactionListComponent,
          ],
          schemas: [NO_ERRORS_SCHEMA],
          providers: [
            { provide: TransactionWindowService, useValue: windowSource },
            { provide: PeriodTotalsService, useValue: createMockPeriodTotals() },
          ],
        },
      })
      .compileComponents();
  });

  it('lands on the new row\'s menu once the form closes back to the heading an ?action=add arrival focused', async () => {
    render();
    refreshAnswers([added]);
    heading().focus();
    const form = await openForm();

    publishAdd();
    await settle();
    expect(newRowMenu()).withContext('the new row, drawn while the form is open').not.toBeNull();
    expect(document.activeElement).withContext('focus, left in the open form').not.toBe(newRowMenu());

    await closeForm(form);

    expect(document.activeElement).toBe(newRowMenu());
  });

  it('lands on the new row\'s menu when the empty state\'s button that opened the form has gone', async () => {
    render();
    refreshAnswers([added]);
    emptyStateButton()!.focus();
    const form = await openForm();

    publishAdd();
    await settle();
    expect(emptyStateButton()).withContext('the empty state, gone with the new row').toBeNull();

    await closeForm(form);

    expect(document.activeElement).not.toBe(document.body);
    expect(document.activeElement).toBe(newRowMenu());
  });

  it('lands on the new row\'s menu when its row is drawn only after the form has closed', async () => {
    render();
    let answer!: () => void;
    windowSource.refresh.and.callFake(() => new Promise<void>(resolve => {
      answer = () => {
        windowSource.window.set([added]);
        windowSource.visibleWindow.set([added]);
        resolve();
      };
    }));
    emptyStateButton()!.focus();
    const form = await openForm();

    publishAdd();
    await settle();
    await closeForm(form);
    expect(newRowMenu()).withContext('the new row, not drawn yet').toBeNull();

    answer();
    await settle();

    expect(document.activeElement).toBe(newRowMenu());
  });

  it('lands on the empty state\'s button when the filters hide the new row, never on the page', async () => {
    render();
    refreshAnswers([]);
    heading().focus();
    const form = await openForm();

    publishAdd();
    await settle();
    await closeForm(form);

    expect(newRowMenu()).withContext('the new row, hidden by the filters').toBeNull();
    expect(emptyStateButton()).withContext('the empty state, still up').not.toBeNull();
    expect(document.activeElement).toBe(emptyStateButton());
  });

  it('leaves focus on another control the form closed back to', async () => {
    render();
    refreshAnswers([added]);
    const fab = el().querySelector<HTMLElement>('.add-fab')!;
    fab.focus();
    const form = await openForm();

    publishAdd();
    await settle();
    await closeForm(form);

    expect(document.activeElement).toBe(fab);
  });

  it('moves no focus and throws nothing when the page goes before the form closes', async () => {
    render();
    refreshAnswers([added]);
    heading().focus();
    const form = await openForm();
    publishAdd();
    await settle();

    fixture.destroy();
    (fixture.nativeElement as HTMLElement).remove();
    await closeForm(form);

    expect(document.activeElement).toBe(document.body);
  });

  describe('a form a View opened', () => {
    const rowMenu = (id: string): HTMLElement | null =>
      el().querySelector<HTMLElement>(`[data-tx-id="${id}"] .action-btn, [data-tx-id="${id}"] .row-menu-btn`);
    const viewed = createTransaction({ id: 'viewed', description: 'Refund' });
    const other = createTransaction({ id: 'other', description: 'Lunch' });

    /** View pressed on a notice that has left by the time the form is up, taking focus with it. */
    async function view(rows: Transaction[]): Promise<MatDialogRef<AddFormStandInComponent>> {
      const dialog = TestBed.inject(MatDialog);
      const open = dialog.open.bind(dialog);
      let ref: MatDialogRef<AddFormStandInComponent> | undefined;
      spyOn(dialog, 'open').and.callFake(((_form: unknown, config: MatDialogConfig) =>
        (ref = open(AddFormStandInComponent, config))) as unknown as typeof dialog.open);
      (TestBed.inject(TransactionService).getTransactionOnce as jasmine.Spy).and.resolveTo(viewed);
      windowSource.window.set(rows);
      windowSource.visibleWindow.set(rows);
      render();
      const notice = document.body.appendChild(document.createElement('button'));
      notice.focus();
      queryParams$.next({ tx: 'viewed' });
      await settle();
      notice.remove();
      expect(ref).withContext('the form, opened').toBeTruthy();
      return ref!;
    }

    it('gives focus to the menu of the row it was opened for, cancelled', async () => {
      const form = await view([other, viewed]);

      await closeForm(form);

      expect(document.activeElement).toBe(rowMenu('viewed'));
    });

    it('waits for the refresh a save starts, and gives focus to the row where that draws it', async () => {
      const form = await view([other, viewed]);
      let drawn!: () => void;
      windowSource.settled.and.returnValue(new Promise<void>(resolve => { drawn = resolve; }));

      await closeForm(form);
      windowSource.visibleWindow.set([{ ...viewed, description: 'Refund, dated earlier' }, other]);
      drawn();
      await settle();

      expect(document.activeElement).toBe(rowMenu('viewed'));
    });

    it('gives focus to the page\'s heading when the row is not in the list', async () => {
      const form = await view([other]);

      await closeForm(form);

      expect(rowMenu('viewed')).withContext('the row, not listed').toBeNull();
      expect(document.activeElement).toBe(heading());
    });

    it('goes to the row from the heading an arrival from another page focused', async () => {
      const form = await view([viewed]);
      const closed = firstValueFrom(form.afterClosed());
      form.close();
      heading().focus();
      TestBed.tick();
      await closed;
      await settle();

      expect(document.activeElement).toBe(rowMenu('viewed'));
    });

    it('leaves focus on a control the reader has gone to while the refresh was out', async () => {
      const form = await view([viewed]);
      let drawn!: () => void;
      windowSource.settled.and.returnValue(new Promise<void>(resolve => { drawn = resolve; }));
      await closeForm(form);
      const fab = el().querySelector<HTMLElement>('.add-fab')!;
      fab.focus();

      drawn();
      await settle();

      expect(document.activeElement).toBe(fab);
    });
  });
});
