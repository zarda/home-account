import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NO_ERRORS_SCHEMA, inject, signal } from '@angular/core';
import { of, Subject, throwError } from 'rxjs';
import { InsightsTabComponent } from './insights-tab.component';
import { AuthService } from '../../../core/services/auth.service';
import { CategoryService } from '../../../core/services/category.service';
import { CurrencyService } from '../../../core/services/currency.service';
import { ClientGoneService } from '../../../core/services/client-gone.service';
import { FirestoreService } from '../../../core/services/firestore.service';
import { PAGE_RELOAD } from '../../../core/services/page-reload';
import { PwaService } from '../../../core/services/pwa.service';
import { InsightSnapshotService } from '../../../core/services/insight-snapshot.service';
import { InsightsService } from '../../../core/services/insights.service';
import { StaleReadsService } from '../../../core/services/stale-reads.service';
import { TransactionService } from '../../../core/services/transaction.service';
import { INTL_LOCALES, SupportedLocale, TranslationService } from '../../../core/services/translation.service';
import { NotificationService } from '../../../core/services/notification.service';
import { ClientShutDownError } from '../../../core/utils/firebase-error.utils';
import { RecurringService } from '../../../core/services/recurring.service';
import { MatDialog } from '@angular/material/dialog';
import { Router } from '@angular/router';
import { InsightFacts, InsightSnapshot, StorableRecurringGroup, Transaction, User } from '../../../models';
import { buildInsightCards } from '../../../core/utils/insight-card.utils';
import { InsightCardComponent } from './insight-card/insight-card.component';
import { RecurringListComponent } from './recurring-list/recurring-list.component';
import { createCategory, createTimestamp, createTransaction, createUser } from '../../../core/services/testing/test-data';
import {
  PeriodSelection,
} from '../../../shared/components/period-selector/period-selector.component';
import { MatButtonModule } from '@angular/material/button';
import { MatExpansionModule } from '@angular/material/expansion';
import { MatIconModule } from '@angular/material/icon';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { LoadFailedComponent } from '../../../shared/components/load-failed/load-failed.component';
import { LoadingSpinnerComponent } from '../../../shared/components/loading-spinner/loading-spinner.component';
import { TranslatePipe } from '../../../shared/pipes/translate.pipe';
import {
  type TranslationStub,
  catalogTranslationStub,
  catalogTranslator,
  createTranslationStub,
  headingOutline,
  provideNoMotion,
  textLines,
} from '../../../core/services/testing';

function expenseRow(date: Date, amount: number, overrides: Partial<Transaction> = {}): Transaction {
  return createTransaction({
    type: 'expense', amount, amountInBaseCurrency: amount,
    date: createTimestamp(date), ...overrides,
  });
}

/** Six months of a subscription and a coffee habit — enough to trip the gates. */
function historyRows(): Transaction[] {
  const rows: Transaction[] = [];
  for (let month = 0; month < 6; month += 1) {
    rows.push(expenseRow(new Date(2026, month, 5), 15.99, {
      description: 'Netflix', categoryId: 'subscriptions_streaming_services',
    }));
    for (let day = 1; day <= 10; day += 1) {
      rows.push(expenseRow(new Date(2026, month, day * 2), 3.5, {
        description: 'Coffee', categoryId: 'food_restaurants',
      }));
    }
  }
  return rows;
}

function storedSnapshotFixture(monthKey: string): InsightSnapshot {
  return {
    id: monthKey, userId: 'u1', monthKey,
    detectorVersion: 1, schemaVersion: 1, status: 'complete',
    fingerprint: { tx: 'x:1', count: 1, timeZone: 'UTC', baseCurrency: 'USD' },
    totals: { income: 0, expense: 0, balance: 0, count: 0 },
    byCategory: [],
    facts: {} as InsightSnapshot['facts'],
    cards: [],
    generatedAt: createTimestamp(new Date(2026, 6, 1)),
    createdAt: createTimestamp(new Date(2026, 6, 1)),
    revision: 1,
  };
}

describe('InsightsTabComponent', () => {
  let component: InsightsTabComponent;
  let fixture: ComponentFixture<InsightsTabComponent>;
  let transactionService: jasmine.SpyObj<TransactionService>;
  let snapshotService: jasmine.SpyObj<InsightSnapshotService>;
  let notifications: jasmine.SpyObj<NotificationService>;
  let dialog: jasmine.SpyObj<MatDialog>;
  let currentUser: ReturnType<typeof signal<User | null>>;
  let storedSnapshots: ReturnType<typeof signal<InsightSnapshot[]>>;

  const period: PeriodSelection = {
    option: 'lastMonth',
    start: new Date(2026, 5, 1),
    end: new Date(2026, 5, 30, 23, 59, 59, 999),
    label: 'June 2026',
  };

  function expense(date: Date, amount: number, overrides: Partial<Transaction> = {}): Transaction {
    return createTransaction({
      type: 'expense', amount, amountInBaseCurrency: amount,
      date: createTimestamp(date), ...overrides,
    });
  }

  function history(): Transaction[] {
    const transactions: Transaction[] = [];
    for (let month = 0; month < 6; month += 1) {
      transactions.push(expense(new Date(2026, month, 5), 15.99, {
        description: 'Netflix', categoryId: 'subscriptions_streaming_services',
      }));
      for (let day = 1; day <= 10; day += 1) {
        transactions.push(expense(new Date(2026, month, day * 2), 3.5, {
          description: 'Coffee', categoryId: 'food_restaurants',
        }));
      }
    }
    return transactions;
  }

  async function build(transactions: Transaction[]): Promise<void> {
    transactionService.getTransactionsInRange.and.returnValue(of(transactions));
    fixture = TestBed.createComponent(InsightsTabComponent);
    fixture.componentRef.setInput('period', period);
    fixture.componentRef.setInput('currency', 'USD');
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  beforeEach(async () => {
    sessionStorage.clear();
    currentUser = signal<User | null>(createUser());
    storedSnapshots = signal<InsightSnapshot[]>([]);

    transactionService = jasmine.createSpyObj<TransactionService>(
      'TransactionService', ['getTransactionsInRange']);
    transactionService.getTransactionsInRange.and.returnValue(of([]));

    snapshotService = jasmine.createSpyObj<InsightSnapshotService>(
      'InsightSnapshotService',
      ['generateClosedMonths', 'watch', 'get', 'staleness', 'regenerate'],
      { snapshots: storedSnapshots });
    snapshotService.generateClosedMonths.and.returnValue(Promise.resolve([]));
    snapshotService.watch.and.returnValue(of([]));
    snapshotService.get.and.returnValue(null);
    snapshotService.staleness.and.returnValue(Promise.resolve(null));
    snapshotService.regenerate.and.returnValue(Promise.resolve(null));

    notifications = jasmine.createSpyObj<NotificationService>(
      'NotificationService', ['success', 'error', 'info']);
    dialog = jasmine.createSpyObj<MatDialog>('MatDialog', ['open']);
    dialog.open.and.returnValue({ afterClosed: () => of(true) } as never);

    await TestBed.configureTestingModule({
      imports: [InsightsTabComponent],
      providers: [
        { provide: TransactionService, useValue: transactionService },
        { provide: AuthService, useValue: { currentUser } },
        { provide: PwaService, useValue: { isOnline: signal(true) } },
        { provide: FirestoreService, useValue: { clientGone: signal(false) } },
        { provide: PAGE_RELOAD, useValue: jasmine.createSpy('reload') },
        { provide: InsightSnapshotService, useValue: snapshotService },
        { provide: NotificationService, useValue: notifications },
        { provide: MatDialog, useValue: dialog },
        {
          provide: RecurringService,
          useValue: {
            recurringTransactions: signal([]),
            getRecurring: () => of([]),
            createRecurring: () => Promise.resolve('id'),
          },
        },
        {
          provide: CurrencyService,
          useValue: {
            amountInBase: (t: Transaction) => t.amountInBaseCurrency ?? t.amount,
            showsCodeBesideFigure: () => true,
          },
        },
        { provide: CategoryService, useValue: { categories: signal([]) } },
        {
          provide: TranslationService,
          useValue: {
            t: (key: string) => key,
            getIntlLocale: () => 'en-US',
            currentLocale: signal('en'),
          },
        },
        provideNoMotion(),
      ],
      schemas: [NO_ERRORS_SCHEMA],
    })
      .overrideComponent(InsightsTabComponent, { set: { template: '<div></div>' } })
      .compileComponents();
  });

  afterEach(() => sessionStorage.clear());

  it('creates and loads exactly once on init', async () => {
    await build(history());
    expect(component).toBeTruthy();
    expect(transactionService.getTransactionsInRange).toHaveBeenCalledTimes(1);
  });

  it('releases the previous window listener when the period moves', async () => {
    await build(history());
    const created: Subject<Transaction[]>[] = [];
    transactionService.getTransactionsInRange.and.callFake(() => {
      const stream = new Subject<Transaction[]>();
      created.push(stream);
      return stream;
    });

    fixture.componentRef.setInput('period', {
      ...period,
      option: 'thisYear',
      start: new Date(2026, 0, 1),
    } satisfies PeriodSelection);
    fixture.detectChanges();
    expect(created.length).toBe(1);
    expect(created[0].observed).toBeTrue();

    fixture.componentRef.setInput('period', {
      ...period,
      option: 'lastMonth',
      start: new Date(2026, 4, 1),
    } satisfies PeriodSelection);
    fixture.detectChanges();

    expect(created.length).toBe(2);
    expect(created[0].observed).toBeFalse();
    expect(created[1].observed).toBeTrue();
  });

  it('produces cards from a rich history', async () => {
    await build(history());
    expect(component.hasCards()).toBeTrue();
    expect(component.transactionCount()).toBe(66);
  });

  it('states the window it computed over', async () => {
    (TestBed.inject(TranslationService) as unknown as { t: (key: string, params?: Record<string, string | number>) => string })
      .t = catalogTranslator('en');
    await build(history());
    expect(component.windowLabel()).toContain('2026');
    expect(component.windowLabel()).toContain('–');
  });

  for (const locale of ['ja', 'tc'] as const) {
    it(`joins the window's first and last month by the language's range pattern, in ${locale}`, async () => {
      const translation = TestBed.inject(TranslationService) as unknown as {
        t: (key: string, params?: Record<string, string | number>) => string;
        getIntlLocale: () => string;
      };
      translation.t = catalogTranslator(locale);
      translation.getIntlLocale = () => INTL_LOCALES[locale];
      await build(history());
      const months = fixture.debugElement.injector.get(InsightsService).window()?.months ?? [];
      const month = (key: string) => {
        const [year, index] = key.split('-').map(Number);
        return new Date(year, index - 1, 1).toLocaleDateString(INTL_LOCALES[locale], { month: 'short', year: 'numeric' });
      };

      expect(months.length).withContext('a window of more than one month').toBeGreaterThan(1);
      expect(component.windowLabel()).toBe(catalogTranslator(locale)('common.dateRange', {
        start: month(months[0]),
        end: month(months[months.length - 1]),
      }));
    });
  }

  it('names what is missing rather than looking empty', async () => {
    await build([
      expense(new Date(2026, 5, 2), 10),
      expense(new Date(2026, 5, 3), 10),
    ]);
    expect(component.hasCards()).toBeFalse();
    const missing = component.missingRequirements();
    expect(missing.length).toBeGreaterThan(0);
    expect(missing.some(text => text.includes('needTransactions'))).toBeTrue();
  });

  it('lists no missing requirements once the gates are met', async () => {
    await build(history());
    expect(component.missingRequirements()).toEqual([]);
  });

  it('exposes the recurring summary only when there is something in it', async () => {
    await build(history());
    expect(component.recurringSummary()).not.toBeNull();

    await build([expense(new Date(2026, 5, 2), 10)]);
    expect(component.recurringSummary()).toBeNull();
  });

  it('reloads when the period input changes', async () => {
    await build(history());
    transactionService.getTransactionsInRange.calls.reset();

    fixture.componentRef.setInput('period', {
      ...period,
      option: 'thisYear',
      start: new Date(2026, 0, 1),
    } satisfies PeriodSelection);
    fixture.detectChanges();

    expect(transactionService.getTransactionsInRange).toHaveBeenCalled();
  });

  it('refresh recomputes', async () => {
    await build(history());
    transactionService.getTransactionsInRange.calls.reset();
    component.refresh();
    expect(transactionService.getTransactionsInRange).toHaveBeenCalled();
  });

  describe('viewing a stored month', () => {
    const archived: InsightSnapshot = {
      id: '2026-03', userId: 'u1', monthKey: '2026-03',
      detectorVersion: 1, schemaVersion: 1, status: 'complete',
      fingerprint: { tx: 'x:4', count: 4, timeZone: 'UTC', baseCurrency: 'JPY' },
      totals: { income: 0, expense: 400, balance: -400, count: 4 },
      byCategory: [],
      facts: {
        recurring: { groups: [], groupCount: 0 },
      } as unknown as InsightSnapshot['facts'],
      cards: [{
        id: 'smallDrip', kind: 'smallDrip',
        titleKey: 'insights.smallDripTitle', bodyKey: 'insights.smallDripBody',
        params: { count: 4, percent: 20, months: 1 },
        metrics: { total: 80 },
        categoryIds: [], transactionCount: 4,
        drillDown: { mode: 'none' }, weight: 50,
      }],
      generatedAt: createTimestamp(new Date(2026, 3, 1)),
      createdAt: createTimestamp(new Date(2026, 3, 1)),
      revision: 1,
    };

    beforeEach(() => {
      snapshotService.get.and.callFake(
        (month: string) => (month === '2026-03' ? archived : null));
    });

    it('renders the stored cards rather than recomputing', async () => {
      await build(history());
      component.onMonthSelected('2026-03');

      expect(component.isViewingArchive()).toBeTrue();
      expect(component.cards().map(card => card.id)).toEqual(['smallDrip']);
    });

    it('shows the currency the month was computed in, not today\'s', async () => {
      await build(history());
      component.onMonthSelected('2026-03');
      expect(component.displayCurrency()).toBe('JPY');
    });

    it('resolves staleness only for the month opened', async () => {
      await build(history());
      expect(snapshotService.staleness).not.toHaveBeenCalled();

      component.onMonthSelected('2026-03');
      expect(snapshotService.staleness).toHaveBeenCalledOnceWith('2026-03');
    });

    it('returns to the live computation', async () => {
      await build(history());
      component.onMonthSelected('2026-03');
      component.onMonthSelected(null);

      expect(component.isViewingArchive()).toBeFalse();
      expect(component.staleness()).toBeNull();
      expect(component.cards().length).toBeGreaterThan(1);
    });

    it('regenerates behind a confirmation', async () => {
      await build(history());
      component.onRegenerate('2026-03');

      expect(dialog.open).toHaveBeenCalled();
      expect(snapshotService.regenerate).toHaveBeenCalledWith('2026-03');

      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
      expect(notifications.success).toHaveBeenCalled();
      expect(component.isRegenerating()).toBeFalse();
    });

    it('does not regenerate when the confirmation is declined', async () => {
      dialog.open.and.returnValue({ afterClosed: () => of(false) } as never);
      await build(history());
      component.onRegenerate('2026-03');

      expect(snapshotService.regenerate).not.toHaveBeenCalled();
    });

    it('reports a failed regeneration', async () => {
      snapshotService.regenerate.and.returnValue(Promise.reject(new Error('denied')));
      await build(history());
      component.onRegenerate('2026-03');
      await Promise.resolve();
      await Promise.resolve();

      expect(notifications.error).toHaveBeenCalled();
    });

    it('says to reload when a shut-down client refuses the regeneration (#675)', async () => {
      snapshotService.regenerate.and.rejectWith(new ClientShutDownError());
      await build(history());
      component.onRegenerate('2026-03');
      await new Promise(resolve => setTimeout(resolve));

      expect(notifications.error.calls.allArgs()).toEqual([['insights.clientGoneTitle']]);
      expect(notifications.success).not.toHaveBeenCalled();
    });
  });
});

describe('InsightsTabComponent, through its own template, its five feature children left unresolved', () => {
  let fixture: ComponentFixture<InsightsTabComponent>;
  let component: InsightsTabComponent;
  let transactions: jasmine.SpyObj<TransactionService>;
  let snapshots: jasmine.SpyObj<InsightSnapshotService>;
  let stored: ReturnType<typeof signal<InsightSnapshot[]>>;
  let online: ReturnType<typeof signal<boolean>>;
  let reload: jasmine.Spy;

  const el = () => fixture.nativeElement as HTMLElement;
  const text = (selector: string) => el().querySelector(selector)?.textContent?.trim() ?? null;
  const emptyState = () => el().querySelector('app-empty-state') as HTMLElement | null;

  /** The client shuts down: the one flag FirestoreService hands on and every failed state reads. */
  const clientGoes = () => TestBed.inject(ClientGoneService).mark();

  const windowPeriod: PeriodSelection = {
    option: 'lastMonth',
    start: new Date(2026, 5, 1),
    end: new Date(2026, 5, 30, 23, 59, 59, 999),
    label: 'June 2026',
  };

  function render(rows: Transaction[] = []): void {
    transactions.getTransactionsInRange.and.returnValue(of(rows));
    fixture = TestBed.createComponent(InsightsTabComponent);
    fixture.componentRef.setInput('period', windowPeriod);
    fixture.componentRef.setInput('currency', 'USD');
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  beforeEach(async () => {
    sessionStorage.clear();
    stored = signal<InsightSnapshot[]>([]);
    online = signal(true);
    reload = jasmine.createSpy('reload');

    transactions = jasmine.createSpyObj<TransactionService>('TransactionService', ['getTransactionsInRange']);
    transactions.getTransactionsInRange.and.returnValue(of([]));

    snapshots = jasmine.createSpyObj<InsightSnapshotService>(
      'InsightSnapshotService',
      ['generateClosedMonths', 'watch', 'get', 'staleness', 'regenerate'],
      { snapshots: stored });
    snapshots.generateClosedMonths.and.resolveTo([]);
    snapshots.watch.and.returnValue(of([]));
    snapshots.get.and.returnValue(null);
    snapshots.staleness.and.resolveTo(null);
    snapshots.regenerate.and.resolveTo(null);

    await TestBed.configureTestingModule({
      imports: [InsightsTabComponent],
      providers: [
        { provide: TransactionService, useValue: transactions },
        { provide: AuthService, useValue: { currentUser: signal(createUser()) } },
        { provide: PwaService, useValue: { isOnline: online } },
        { provide: FirestoreService, useFactory: () => ({ clientGone: inject(ClientGoneService).gone }) },
        { provide: PAGE_RELOAD, useValue: reload },
        { provide: InsightSnapshotService, useValue: snapshots },
        { provide: NotificationService, useValue: jasmine.createSpyObj('NotificationService', ['success', 'error', 'info']) },
        { provide: MatDialog, useValue: jasmine.createSpyObj('MatDialog', ['open']) },
        {
          provide: RecurringService,
          useValue: {
            recurringTransactions: signal([]),
            getRecurring: () => of([]),
            createRecurring: () => Promise.resolve('id'),
          },
        },
        {
          provide: CurrencyService,
          useValue: {
            amountInBase: (t: Transaction) => t.amountInBaseCurrency ?? t.amount,
            showsCodeBesideFigure: () => true,
          },
        },
        { provide: CategoryService, useValue: { categories: signal([]) } },
        {
          provide: TranslationService,
          useValue: { ...createTranslationStub(), getIntlLocale: () => 'en-US' },
        },
        provideNoMotion(),
      ],
      schemas: [NO_ERRORS_SCHEMA],
    })
      .overrideComponent(InsightsTabComponent, {
        set: {
          imports: [
            MatButtonModule,
            MatExpansionModule,
            MatIconModule,
            EmptyStateComponent,
            LoadFailedComponent,
            LoadingSpinnerComponent,
            TranslatePipe,
          ],
          schemas: [NO_ERRORS_SCHEMA],
        },
      })
      .compileComponents();
  });

  afterEach(() => sessionStorage.clear());

  it('shows the computing spinner while the window is still being read', () => {
    const pending = new Subject<Transaction[]>();
    transactions.getTransactionsInRange.and.returnValue(pending.asObservable());
    fixture = TestBed.createComponent(InsightsTabComponent);
    fixture.componentRef.setInput('period', windowPeriod);
    fixture.componentRef.setInput('currency', 'USD');
    fixture.detectChanges();

    expect(el().querySelector('app-loading-spinner')?.textContent).toContain('insights.computing');
    expect(emptyState()).toBeNull();
    expect(el().querySelector('.window-banner')).toBeNull();
  });

  describe('when the window could not be read', () => {
    const alert = () => el().querySelector('app-load-failed [role="alert"]') as HTMLElement | null;
    const action = () => el().querySelector<HTMLButtonElement>('app-load-failed button');
    const actionWords = () => {
      const label = action()!.cloneNode(true) as HTMLElement;
      label.querySelector('mat-icon')?.remove();
      return label.textContent?.trim();
    };

    /** Renders the tab over a read that fails as it opens, in `locale`'s words when one is given. */
    function renderFailed(locale?: SupportedLocale): void {
      if (locale) {
        const translation = TestBed.inject(TranslationService) as unknown as TranslationStub;
        translation.t = catalogTranslator(locale, { strict: true });
        translation.currentLocale.set(locale);
      }
      transactions.getTransactionsInRange.and.returnValue(throwError(() => new Error('offline')));
      fixture = TestBed.createComponent(InsightsTabComponent);
      fixture.componentRef.setInput('period', windowPeriod);
      fixture.componentRef.setInput('currency', 'USD');
      component = fixture.componentInstance;
      fixture.detectChanges();
    }

    it('says so in an alert, with no spinner and no empty state, and Try again runs the read again', () => {
      renderFailed();
      const refreshed = spyOn(component, 'refresh');

      expect(component.hasFailed()).toBeTrue();
      expect(alert()?.textContent?.trim()).toBe('insights.errorTitle');
      expect(actionWords()).toBe('insights.retry');
      expect(el().querySelector('app-loading-spinner')).toBeNull();
      expect(emptyState()).withContext('an empty state, a polite status').toBeNull();

      action()!.click();

      expect(refreshed).toHaveBeenCalledTimes(1);
      expect(reload).not.toHaveBeenCalled();
    });

    it("opens the reads held stale again on Try again, and is itself opened again by the shell's Refresh, but not while it holds its patterns", () => {
      renderFailed();
      const stale = TestBed.inject(StaleReadsService);
      const refreshed = spyOn(stale, 'refresh').and.callThrough();
      transactions.getTransactionsInRange.calls.reset();

      action()!.click();

      expect(refreshed).withContext('the marked reads, asked for').toHaveBeenCalledTimes(1);
      expect(transactions.getTransactionsInRange).withContext('its own read, on Try again').toHaveBeenCalledTimes(1);
      expect(component.hasFailed()).withContext('failed again').toBeTrue();
      transactions.getTransactionsInRange.and.returnValue(of(historyRows()));

      stale.reopenStopped();

      expect(transactions.getTransactionsInRange).withContext('its own read, on Refresh').toHaveBeenCalledTimes(2);
      expect(component.hasFailed()).withContext('failed, once answered').toBeFalse();

      stale.reopenStopped();
      expect(transactions.getTransactionsInRange).withContext('its own read, over its patterns').toHaveBeenCalledTimes(2);
    });

    it('offers a reload in place of a retry once the client has shut down, since no read on this page can answer', () => {
      clientGoes();
      renderFailed();
      const refreshed = spyOn(component, 'refresh');

      expect(alert()?.textContent?.trim()).toBe('insights.clientGoneTitle');
      expect(actionWords()).toBe('common.reloadPage');

      action()!.click();

      expect(reload).toHaveBeenCalledTimes(1);
      expect(refreshed).not.toHaveBeenCalled();
    });

    it('turns the banner\'s refresh into a reload on a tab that had loaded before the shutdown, since a refresh would only clear its cards', () => {
      render(historyRows());
      expect(el().querySelector('.window-banner')).not.toBeNull();
      const refreshed = spyOn(component, 'refresh');
      clientGoes();
      fixture.detectChanges();
      transactions.getTransactionsInRange.calls.reset();

      const button = el().querySelector('.window-banner .refresh-button') as HTMLButtonElement;
      expect(button.getAttribute('aria-label')).toBe('common.reloadPage');
      button.click();
      fixture.detectChanges();

      expect(reload).toHaveBeenCalledTimes(1);
      expect(refreshed).not.toHaveBeenCalled();
      expect(transactions.getTransactionsInRange).not.toHaveBeenCalled();
      expect(el().querySelector('.window-banner')).withContext('the banner and its cards, still shown').not.toBeNull();
      expect(alert()).withContext('a failed state').toBeNull();
    });

    for (const [locale, word] of [['en', 'Reload page'], ['ja', 'ページを再読み込み'], ['tc', '重新載入頁面']] as const) {
      it(`names that reload in the catalog's words: ${locale}`, () => {
        const translation = TestBed.inject(TranslationService) as unknown as TranslationStub;
        translation.t = catalogTranslator(locale, { strict: true });
        translation.currentLocale.set(locale);
        render(historyRows());
        clientGoes();
        fixture.detectChanges();

        expect(el().querySelector('.window-banner .refresh-button')?.getAttribute('aria-label')).toBe(word);
      });
    }

    it('lands there from a period change after the shutdown', () => {
      render(historyRows());
      clientGoes();
      transactions.getTransactionsInRange.calls.reset();

      fixture.componentRef.setInput('period', {
        option: 'custom',
        start: new Date(2026, 4, 1),
        end: new Date(2026, 4, 31, 23, 59, 59, 999),
        label: 'May 2026',
      } satisfies PeriodSelection);
      fixture.detectChanges();

      expect(el().querySelector('app-loading-spinner')).withContext('the spinner').toBeNull();
      expect(alert()?.textContent?.trim()).toBe('insights.clientGoneTitle');
      expect(transactions.getTransactionsInRange).not.toHaveBeenCalled();
    });

    for (const [locale, sentence, retry] of [
      ['en', 'Could not load your insights', 'Try again'],
      ['ja', 'インサイトを読み込めませんでした', '再試行'],
      ['tc', '無法載入洞察', '重新嘗試'],
    ] as const) {
      it(`reads in the catalog's words: ${locale}`, () => {
        renderFailed(locale);

        expect(alert()?.textContent?.trim()).toBe(sentence);
        expect(actionWords()).toBe(retry);
      });
    }

    for (const [locale, sentence, word] of [
      ['en', 'This page lost its connection to your data. Reload to carry on.', 'Reload page'],
      ['ja', 'このページとデータの接続が切れました。続けるには再読み込みしてください。', 'ページを再読み込み'],
      ['tc', '此頁面與你資料的連線已中斷。請重新載入以繼續。', '重新載入頁面'],
    ] as const) {
      it(`reads in the catalog's words once the client has shut down: ${locale}`, () => {
        clientGoes();
        renderFailed(locale);

        expect(alert()?.textContent?.trim()).toBe(sentence);
        expect(actionWords()).toBe(word);
      });
    }

    describe('on a device, where the app has no page to reload', () => {
      beforeEach(() => TestBed.overrideProvider(PAGE_RELOAD, { useValue: null }));

      it('still offers Try again over an ordinary failure', () => {
        renderFailed();
        const refreshed = spyOn(component, 'refresh');

        expect(alert()?.textContent?.trim()).toBe('insights.errorTitle');
        action()!.click();

        expect(refreshed).toHaveBeenCalledTimes(1);
      });

      it('tells the shell its failed state holds the way out, though the sentence that says it is given no action', () => {
        clientGoes();
        renderFailed();
        TestBed.tick();

        expect(alert()?.textContent?.trim()).toBe('insights.clientGoneReopen');
        expect(TestBed.inject(ClientGoneService).wayOutOffered()).toBeTrue();
      });

      it('tells the shell nothing of the kind over cards that loaded before the shutdown', () => {
        render(historyRows());
        clientGoes();
        fixture.detectChanges();
        TestBed.tick();

        expect(TestBed.inject(ClientGoneService).wayOutOffered()).toBeFalse();
      });

      it('draws no button in the banner of a tab that had loaded before the shutdown, and keeps its cards', () => {
        render(historyRows());
        expect(el().querySelector('.window-banner .refresh-button')).withContext('the refresh, while the client runs').not.toBeNull();

        clientGoes();
        fixture.detectChanges();

        expect(el().querySelector('.window-banner')).not.toBeNull();
        expect(el().querySelector('.window-banner button')).toBeNull();
      });

      for (const [locale, sentence] of [
        ['en', 'This page lost its connection to your data. Close the app and open it again.'],
        ['ja', 'このページとデータの接続が切れました。アプリを閉じて、もう一度開いてください。'],
        ['tc', '此頁面與你資料的連線已中斷。請關閉應用程式後再重新開啟。'],
      ] as const) {
        it(`draws no action once the client has shut down, and says to open the app again: ${locale}`, () => {
          clientGoes();
          renderFailed(locale);

          expect(alert()?.textContent?.trim()).toBe(sentence);
          expect(el().querySelector('app-load-failed button')).toBeNull();
        });
      }
    });
  });

  describe('when the client goes under a focused control', () => {
    const failed = () => el().querySelector<HTMLElement>('app-load-failed');
    const sentence = () => failed()?.querySelector<HTMLElement>('[role="alert"]') ?? null;
    const failedButton = () => failed()?.querySelector<HTMLButtonElement>('button') ?? null;
    const bannerButton = () => el().querySelector<HTMLButtonElement>('.window-banner .refresh-button');
    const bannerSentence = () => el().querySelector<HTMLElement>('.window-banner span');

    /** The tab over a read that failed, or over cards that loaded, on a client that runs. */
    function renderOver(state: 'failed' | 'banner', device: boolean): void {
      if (device) TestBed.overrideProvider(PAGE_RELOAD, { useValue: null });
      if (state === 'banner') {
        render(historyRows());
        return;
      }
      transactions.getTransactionsInRange.and.returnValue(throwError(() => new Error('offline')));
      fixture = TestBed.createComponent(InsightsTabComponent);
      fixture.componentRef.setInput('period', windowPeriod);
      fixture.componentRef.setInput('currency', 'USD');
      fixture.detectChanges();
    }

    function clientGoesUnder(): void {
      clientGoes();
      fixture.detectChanges();
      TestBed.tick();
    }

    it('keeps the failed state and its button through the change on the web, so focus stays and it reads Reload page', () => {
      renderOver('failed', false);
      const state = failed();
      const button = failedButton()!;
      expect(sentence()?.textContent?.trim()).toBe('insights.errorTitle');
      button.focus();

      clientGoesUnder();

      expect(failed()).withContext('the failed state is the one that was there').toBe(state);
      expect(failedButton()).withContext('the button is the one that was there').toBe(button);
      expect(document.activeElement).withContext('focus stays on it').toBe(button);
      expect(button.textContent).toContain('common.reloadPage');
      expect(sentence()?.textContent?.trim()).toBe('insights.clientGoneTitle');
    });

    it('hands focus from the failed state\'s button to its sentence on a device, which says to open the app again once', () => {
      renderOver('failed', true);
      const state = failed();
      failedButton()!.focus();
      expect(document.activeElement).withContext('focus, on the retry').toBe(failedButton());

      clientGoesUnder();

      expect(failed()).withContext('the failed state is the one that was there').toBe(state);
      expect(failedButton()).toBeNull();
      expect(sentence()?.textContent?.trim()).toBe('insights.clientGoneReopen');
      expect(document.activeElement).withContext('focus, on the sentence').toBe(sentence());
    });

    it("hands focus from the banner's refresh to its reload on the web", () => {
      renderOver('banner', false);
      const refresh = bannerButton()!;
      refresh.focus();
      expect(document.activeElement).withContext('focus, on the refresh').toBe(refresh);

      clientGoesUnder();

      expect(refresh.isConnected).withContext('the refresh, still drawn').toBeFalse();
      expect(bannerButton()?.getAttribute('aria-label')).toBe('common.reloadPage');
      expect(document.activeElement).withContext('focus, on the reload').toBe(bannerButton());
    });

    it("hands focus from the banner's refresh to the banner's sentence on a device, focusable from code only then", () => {
      renderOver('banner', true);
      expect(bannerSentence()?.hasAttribute('tabindex')).withContext('tabindex while the client runs').toBeFalse();
      bannerButton()!.focus();
      expect(document.activeElement).withContext('focus, on the refresh').toBe(bannerButton());

      clientGoesUnder();

      expect(bannerButton()).toBeNull();
      expect(bannerSentence()?.getAttribute('tabindex')).toBe('-1');
      expect(document.activeElement).withContext('focus, on the sentence').toBe(bannerSentence());
    });

    for (const state of ['failed', 'banner'] as const) {
      for (const device of [false, true]) {
        const where = `with the ${state === 'failed' ? 'failed state' : 'banner'} up, ${device ? 'on a device' : 'on the web'}`;

        it(`leaves focus put elsewhere where it is, ${where}`, () => {
          renderOver(state, device);
          const elsewhere = document.body.appendChild(document.createElement('button'));
          try {
            elsewhere.focus();

            clientGoesUnder();

            expect(document.activeElement).toBe(elsewhere);
          } finally {
            elsewhere.remove();
          }
        });

        it(`moves no focus where it stood nowhere, ${where}`, () => {
          renderOver(state, device);
          expect(document.activeElement).withContext('focus before').toBe(document.body);

          clientGoesUnder();

          expect(document.activeElement).withContext('focus after').toBe(document.body);
        });
      }
    }
  });

  it('says offline rather than "no data" on a cold cache', () => {
    online.set(false);
    render([]);

    expect(component.isOfflineWithoutData()).toBeTrue();
    expect(emptyState()?.textContent).toContain('insights.offlineTitle');
    expect(emptyState()?.textContent).toContain('insights.offlineBody');
    expect(el().textContent).not.toContain('insights.noPatternsTitle');
    expect(el().textContent).not.toContain('insights.gettingStartedTitle');
  });

  it('names the window and its count, with a refresh beside them', () => {
    render(historyRows());

    expect(component.windowLabel()).toBeTruthy();
    expect(text('.window-banner span'))
      .toBe(`insights.basedOn:${JSON.stringify({ range: component.windowLabel(), count: component.transactionCount() })}`);

    const refresh = el().querySelector('.refresh-button') as HTMLButtonElement;
    expect(refresh.getAttribute('aria-label')).toBe('insights.retry');
    const refreshed = spyOn(component, 'refresh');
    refresh.click();
    expect(refreshed).toHaveBeenCalled();
  });

  it('names the gaps rather than looking broken on a young account', () => {
    render([expenseRow(new Date(2026, 5, 3), 10)]);

    expect(component.missingRequirements().length).toBeGreaterThan(0);
    expect(el().querySelector('.getting-started')).not.toBeNull();
    expect(emptyState()?.textContent).toContain('insights.gettingStartedTitle');
    expect(Array.from(el().querySelectorAll('.requirement-list li')).map(n => n.textContent?.trim()))
      .toEqual(component.missingRequirements());
  });

  it('renders one card per insight once there are cards', () => {
    render(historyRows());

    expect(component.hasCards()).toBeTrue();
    expect(el().querySelectorAll('.insight-grid app-insight-card').length)
      .toBe(component.cards().length);
    expect(el().querySelector('.getting-started')).toBeNull();
  });

  it('keeps the narrative off a frozen month and on the live view', () => {
    const frozen = storedSnapshotFixture('2026-05');
    stored.set([frozen]);
    snapshots.get.and.returnValue(frozen);
    render(historyRows());

    expect(el().querySelector('app-insight-narrative')).not.toBeNull();

    component.onMonthSelected('2026-05');
    fixture.detectChanges();

    expect(component.isViewingArchive()).toBeTrue();
    expect(el().querySelector('app-insight-narrative')).toBeNull();
  });

  it('says the archive is empty rather than showing the live empty state', () => {
    const frozen = storedSnapshotFixture('2026-05');
    stored.set([frozen]);
    snapshots.get.and.returnValue(frozen);
    render(historyRows());

    component.onMonthSelected('2026-05');
    fixture.detectChanges();

    expect(component.hasCards()).toBeFalse();
    expect(el().textContent).toContain('insights.archiveEmptyTitle');
    expect(el().textContent).not.toContain('insights.gettingStartedTitle');
    expect(el().textContent).not.toContain('insights.noPatternsTitle');
  });

  describe('its headings', () => {
    const outline = () => headingOutline(el());

    it("heads the offline, young-account and empty-archive states one level under the page's own heading, and the failed state with nothing", () => {
      transactions.getTransactionsInRange.and.returnValue(throwError(() => new Error('offline')));
      fixture = TestBed.createComponent(InsightsTabComponent);
      fixture.componentRef.setInput('period', windowPeriod);
      fixture.componentRef.setInput('currency', 'USD');
      fixture.detectChanges();
      expect(outline()).withContext('failed, an alert and no heading').toEqual([]);

      online.set(false);
      render([]);
      expect(outline()).withContext('offline').toEqual(['h2 insights.offlineTitle']);

      online.set(true);
      render([expenseRow(new Date(2026, 5, 3), 10)]);
      expect(outline()).withContext('young account').toEqual(['h2 insights.gettingStartedTitle']);

      const frozen = storedSnapshotFixture('2026-05');
      stored.set([frozen]);
      snapshots.get.and.returnValue(frozen);
      render(historyRows());
      component.onMonthSelected('2026-05');
      fixture.detectChanges();
      expect(outline()).withContext('empty archive').toEqual(['h2 insights.archiveEmptyTitle']);
    });

    it("heads the no-patterns state one level under the page's own heading", () => {
      TestBed.overrideProvider(InsightsService, {
        useValue: {
          isLoading: signal(false),
          hasFailed: signal(false),
          needsReload: signal(false),
          window: signal(null),
          facts: signal(null),
          cards: signal([]),
          drillDownIds: signal({}),
          transactionLookup: signal(new Map()),
          windowTransactionCount: signal(0),
          isOfflineWithoutData: signal(false),
          load: () => undefined,
          refresh: () => undefined,
        },
      });
      render([]);

      expect(outline()).toEqual(['h2 insights.noPatternsTitle']);
    });
  });

  it('keeps the history accordion out until a month has been stored', () => {
    render(historyRows());
    expect(el().querySelector('.history-accordion')).toBeNull();

    stored.set([storedSnapshotFixture('2026-05'), storedSnapshotFixture('2026-04')]);
    fixture.detectChanges();

    expect(el().querySelector('.history-accordion')).not.toBeNull();
    expect(text('mat-panel-title')).toContain('insights.historyTitle');
    expect(text('mat-panel-description')).toBe('insights.historyCount:{"count":2}');
    expect(el().querySelector('app-snapshot-timeline')).not.toBeNull();
    expect(el().querySelector('app-snapshot-compare')).not.toBeNull();
  });

  describe("the history panel's header at a panel's width, in each catalog's words", () => {
    const FACE = "Verdana, 'DejaVu Sans', sans-serif";
    const SEVEN_MONTHS = ['2026-05', '2026-04', '2026-03', '2026-02', '2026-01', '2025-12', '2025-11'];

    /**
     * Renders the tab with seven stored months in `locale`'s words at text
     * size `scale`, its history panel `panelWidth` wide: 232 at a 320px
     * window and 287 at 375, as the second reading measured them; 700 stands
     * for a tablet. The face is pinned as docs/testing.md *Karma serves no
     * fonts* says. Answers the panel's header.
     */
    function layOut(panelWidth: number, locale: SupportedLocale, scale: string): HTMLElement {
      const translation = TestBed.inject(TranslationService) as unknown as TranslationStub;
      translation.t = catalogTranslator(locale);
      translation.currentLocale.set(locale);
      stored.set(SEVEN_MONTHS.map(storedSnapshotFixture));
      document.documentElement.style.setProperty('--app-font-scale', scale);
      render([]);
      const host = el();
      host.style.display = 'block';
      host.style.width = `${panelWidth}px`;
      host.style.fontFamily = FACE;
      for (const token of [
        '--mat-sys-body-large-font',
        '--mat-sys-body-small-font',
        '--mat-sys-label-large-font',
        '--mat-sys-title-medium-font',
      ]) {
        host.style.setProperty(token, FACE);
      }
      return host.querySelector('mat-expansion-panel-header') as HTMLElement;
    }

    afterEach(() => document.documentElement.style.removeProperty('--app-font-scale'));

    /** Opens the panel by a click on its header, as a reader does, and answers the header. */
    function open(header: HTMLElement): HTMLElement {
      header.click();
      fixture.detectChanges();
      expect(header.getAttribute('aria-expanded')).withContext('the panel opened').toBe('true');
      return header;
    }

    /** Material's margin between a header's words and its toggle, which the words keep in either layout. */
    const TOGGLE_MARGIN_PX = 16;

    /** How many lines each word of `element`'s text is laid out on: one for a word kept whole. */
    function linesPerWord(element: Element): { word: string; lines: number }[] {
      const text = Array.from(element.childNodes).find(
        node => node.nodeType === Node.TEXT_NODE && !!node.textContent?.trim(),
      ) as Text;
      return Array.from(text.data.matchAll(/\S+/g)).map(match => {
        const range = document.createRange();
        range.setStart(text, match.index);
        range.setEnd(text, match.index + match[0].length);
        const tops = new Set(
          Array.from(range.getClientRects()).filter(rect => rect.width > 0).map(rect => Math.round(rect.top)),
        );
        return { word: match[0], lines: tops.size };
      });
    }

    /** Reads `header` in `state`: the description under the title, each the header's width less the toggle's margin, the description's words each whole, all inside it. */
    function expectStacked(state: string, header: HTMLElement): void {
      const content = header.querySelector('.mat-content') as HTMLElement;
      const title = (header.querySelector('mat-panel-title') as HTMLElement).getBoundingClientRect();
      const description = header.querySelector('mat-panel-description') as HTMLElement;
      const under = description.getBoundingClientRect();
      const box = header.getBoundingClientRect();
      const measure = content.getBoundingClientRect().width - TOGGLE_MARGIN_PX;

      expect(under.top).withContext(`${state}: the description under the title`).toBeGreaterThanOrEqual(title.bottom - 0.5);
      expect(title.width).withContext(`${state}: the title the header's width`).toBeGreaterThanOrEqual(measure - 0.5);
      expect(under.width).withContext(`${state}: the description the header's width`).toBeGreaterThanOrEqual(measure - 0.5);
      for (const { word, lines } of linesPerWord(description)) {
        expect(lines).withContext(`${state}: the description's "${word}" whole on one line`).toBe(1);
      }
      expect(title.top).withContext(`${state}: the title starts inside the header`).toBeGreaterThanOrEqual(box.top - 0.5);
      expect(under.bottom).withContext(`${state}: the description ends inside the header`).toBeLessThanOrEqual(box.bottom + 0.5);
      expect(content.scrollWidth).withContext(`${state}: nothing clipped at the side`).toBeLessThanOrEqual(content.clientWidth);
      expect(content.scrollHeight).withContext(`${state}: nothing clipped below`).toBeLessThanOrEqual(content.clientHeight);
      expect(box.height).withContext(`${state}: the header a 48px target or more`).toBeGreaterThanOrEqual(48);
    }

    /** Reads `header` in `state`: the title on one line, the description after it on the same line, both inside the header. */
    function expectBeside(state: string, header: HTMLElement): void {
      const title = header.querySelector('mat-panel-title') as HTMLElement;
      const titleBox = title.getBoundingClientRect();
      const beside = (header.querySelector('mat-panel-description') as HTMLElement).getBoundingClientRect();
      const box = header.getBoundingClientRect();
      const middle = (rect: DOMRect) => rect.top + rect.height / 2;

      expect(textLines(title)).withContext(`${state}: the title on one line`).toBe(1);
      expect(beside.left).withContext(`${state}: the description after the title`).toBeGreaterThanOrEqual(titleBox.right);
      expect(Math.abs(middle(beside) - middle(titleBox))).withContext(`${state}: on the title's line`).toBeLessThanOrEqual(1);
      expect(titleBox.top).withContext(`${state}: the title starts inside the header`).toBeGreaterThanOrEqual(box.top - 0.5);
      expect(titleBox.bottom).withContext(`${state}: the title ends inside the header`).toBeLessThanOrEqual(box.bottom + 0.5);
    }

    for (const [panelWidth, viewport, locale, scale] of [
      [232, 320, 'en', '1'],
      [232, 320, 'en', '1.3'],
      [232, 320, 'ja', '1.3'],
      [232, 320, 'tc', '1.3'],
      [287, 375, 'en', '1'],
    ] as const) {
      it(`sets the description under the title, each the header's width and inside it, the description's words whole, closed and open, in a ${panelWidth}px panel (a ${viewport}px window) in ${locale} at text size ${scale}`, () => {
        const header = layOut(panelWidth, locale, scale);
        expectStacked('closed', header);
        expectStacked('open', open(header));
      });
    }

    /**
     * The panels that keep one line: the tablet's 700; 648, a 1024px
     * window's, less the docked 256px menu, an 8px scrollbar, the page's two
     * 24px gutters and the tab's two 32px; and 640, the narrowest that sets
     * the title and the description side by side.
     */
    const BESIDE: readonly (readonly [number, SupportedLocale, string])[] = [
      [700, 'en', '1'],
      [700, 'ja', '1.3'],
      [648, 'en', '1.3'],
      [640, 'en', '1.3'],
    ];

    for (const [panelWidth, locale, scale] of BESIDE) {
      it(`keeps the title on one line with the description beside it in a ${panelWidth}px panel, closed and open, in ${locale} at text size ${scale}`, () => {
        const header = layOut(panelWidth, locale, scale);
        expectBeside('closed', header);
        expectBeside('open', open(header));
      });
    }
  });
});

describe('InsightsTabComponent, with its cards and its recurring list drawn', () => {
  let translation: TranslationStub & { getIntlLocale: () => string };

  const windowPeriod: PeriodSelection = {
    option: 'lastMonth',
    start: new Date(2026, 5, 1),
    end: new Date(2026, 5, 30, 23, 59, 59, 999),
    label: 'June 2026',
  };

  function payment(slug: string, label: string): StorableRecurringGroup {
    return {
      key: `rec:detected:subscriptions:${slug}`,
      source: 'detected',
      categoryId: 'subscriptions',
      label,
      cadence: 'monthly',
      medianIntervalDays: 30,
      occurrenceCount: 3,
      medianAmount: 9.99,
      monthlyEquivalent: 9.99,
      firstSeen: '2026-05-05',
      lastSeen: '2026-06-28',
      priceIncreased: false,
      userFlaggedCount: 0,
    };
  }

  function fallingTrend(categoryId: string): InsightFacts['trends'][number] {
    return {
      categoryId,
      direction: 'falling',
      changeRatio: -0.2,
      windowShare: 0.3,
      firstHalfMean: 100,
      secondHalfMean: 80,
      meanMonthly: 90,
      slopePerMonth: -4,
      relativeSlope: -0.04,
      activeMonths: 6,
      transactionCount: 12,
      series: [100, 100, 100, 80, 80, 80],
    };
  }

  /**
   * What made pairs of the tab's headings read alike, in one fact bundle:
   * two falling trends, two new recurring payments of one category and
   * amount, and a portfolio over the same payments the list shows. The
   * cards come from it through the card builder, and they and the list are
   * drawn by their own templates, as a reader moving by heading meets them.
   */
  function factBundle(): InsightFacts {
    const groups = [payment('tunebox', 'Tunebox'), payment('reelhouse', 'Reelhouse')];
    return {
      detectorVersion: 1,
      window: { start: '2026-01-01', end: '2026-06-30', months: ['2026-01', '2026-02', '2026-03', '2026-04', '2026-05', '2026-06'] },
      baseCurrency: 'USD',
      timeZone: 'UTC',
      totals: { income: 0, expense: 600, balance: -600, count: 60 },
      byCategory: [],
      recurring: {
        groups,
        groupCount: 2,
        declaredGroupCount: 0,
        detectedGroupCount: 2,
        totalMonthlyEquivalent: 19.98,
        declaredMonthlyEquivalent: 0,
        detectedMonthlyEquivalent: 19.98,
        newGroupCount: 2,
        increasedGroupCount: 0,
      },
      trends: [fallingTrend('food_groceries'), fallingTrend('restaurants')],
      rhythms: { hasEnoughData: false },
      drip: { isNotable: false },
    } as unknown as InsightFacts;
  }

  beforeEach(async () => {
    sessionStorage.clear();
    translation = { ...createTranslationStub(), getIntlLocale: () => 'en-US' };
    const facts = factBundle();
    const snapshots = jasmine.createSpyObj<InsightSnapshotService>(
      'InsightSnapshotService',
      ['generateClosedMonths', 'watch', 'get', 'staleness', 'regenerate'],
      { snapshots: signal<InsightSnapshot[]>([]) });
    snapshots.generateClosedMonths.and.resolveTo([]);
    snapshots.watch.and.returnValue(of([]));
    snapshots.get.and.returnValue(null);

    await TestBed.configureTestingModule({
      imports: [InsightsTabComponent],
      providers: [
        { provide: InsightSnapshotService, useValue: snapshots },
        { provide: PAGE_RELOAD, useValue: null },
        { provide: NotificationService, useValue: jasmine.createSpyObj('NotificationService', ['success', 'error', 'info']) },
        { provide: MatDialog, useValue: jasmine.createSpyObj('MatDialog', ['open']) },
        { provide: Router, useValue: jasmine.createSpyObj<Router>('Router', ['navigate']) },
        {
          provide: RecurringService,
          useValue: {
            recurringTransactions: signal([]),
            getRecurring: () => of([]),
            createRecurring: () => Promise.resolve('id'),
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
          provide: CategoryService,
          useValue: {
            categories: signal([
              createCategory({ id: 'food_groceries', name: 'categoryNames.groceries' }),
              createCategory({ id: 'restaurants', name: 'categoryNames.restaurants' }),
              createCategory({ id: 'subscriptions', name: 'categoryNames.subscriptions' }),
            ]),
          },
        },
        { provide: TranslationService, useValue: translation },
        provideNoMotion(),
      ],
    })
      .overrideComponent(InsightsTabComponent, {
        set: {
          imports: [
            MatButtonModule,
            MatExpansionModule,
            MatIconModule,
            EmptyStateComponent,
            LoadFailedComponent,
            LoadingSpinnerComponent,
            TranslatePipe,
            InsightCardComponent,
            RecurringListComponent,
          ],
          schemas: [NO_ERRORS_SCHEMA],
        },
      })
      .overrideProvider(InsightsService, {
        useValue: {
          isLoading: signal(false),
          hasFailed: signal(false),
          needsReload: signal(false),
          window: signal(null),
          facts: signal(facts),
          cards: signal(buildInsightCards(facts)),
          drillDownIds: signal({}),
          transactionLookup: signal(new Map()),
          windowTransactionCount: signal(60),
          isOfflineWithoutData: signal(false),
          load: () => undefined,
          refresh: () => undefined,
        },
      })
      .compileComponents();
  });

  afterEach(() => sessionStorage.clear());

  const tabHeadings = {
    en: [
      'Recurring payments',
      'A new recurring payment: Reelhouse, Subscriptions, USD 9.99 per month',
      'A new recurring payment: Tunebox, Subscriptions, USD 9.99 per month',
      'Falling: Groceries',
      'Falling: Restaurants',
      'All recurring payments',
    ],
    ja: [
      '定期的な支払い',
      '新しい定期的な支払い：Reelhouse、サブスクリプション、1か月あたりUSD 9.99',
      '新しい定期的な支払い：Tunebox、サブスクリプション、1か月あたりUSD 9.99',
      '減少傾向：食料品',
      '減少傾向：レストラン',
      'すべての定期的な支払い',
    ],
    tc: [
      '定期支出',
      '新的定期支出：Reelhouse，訂閱服務，每月 USD 9.99',
      '新的定期支出：Tunebox，訂閱服務，每月 USD 9.99',
      '下降中：雜貨',
      '下降中：餐廳',
      '所有定期支出',
    ],
  } as const;
  for (const locale of ['en', 'ja', 'tc'] as const) {
    it(`reads every h2 on the tab in words of its own in ${locale}`, () => {
      const t = catalogTranslator(locale, { strict: true });
      Object.assign(translation, catalogTranslationStub(locale));
      const fixture = TestBed.createComponent(InsightsTabComponent);
      fixture.componentRef.setInput('period', windowPeriod);
      fixture.componentRef.setInput('currency', 'USD');
      fixture.detectChanges();
      const el = fixture.nativeElement as HTMLElement;

      expect(el.querySelectorAll('app-insight-card > mat-card').length).withContext('the cards drawn').toBe(5);
      expect(el.querySelectorAll('app-recurring-list mat-card').length).withContext('the list drawn').toBe(1);
      const read = headingOutline(el).filter(line => line.startsWith('h2 ')).map(line => line.slice(3));

      expect(read).withContext('pinned').toEqual([...tabHeadings[locale]]);
      expect(new Set(read).size).withContext(`no two of ${JSON.stringify(read)} alike`).toBe(read.length);
      expect(read[0]).withContext('the portfolio card keeps its title').toBe(t('insights.recurringPortfolioTitle'));
      expect(read[5]).withContext("the list's title").toBe(t('insights.recurringListTitle'));
      expect(read[1].replace('Reelhouse', 'Tunebox'))
        .withContext('two payments of one kind, category and amount differ by their merchants alone')
        .toBe(read[2]);
    });
  }
});
