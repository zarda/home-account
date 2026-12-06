import { Type } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { Timestamp } from '@angular/fire/firestore';
import { EMPTY, Observable, of } from 'rxjs';

import { provideAppDialogs } from './core/config/dialog.config';
import { AnalyticsService } from './core/services/analytics.service';
import { AnnouncerService } from './core/services/announcer.service';
import { AuthService } from './core/services/auth.service';
import { BudgetService } from './core/services/budget.service';
import { CategoryService } from './core/services/category.service';
import { CurrencyService } from './core/services/currency.service';
import { DateFormatService } from './core/services/date-format.service';
import { FirestoreService } from './core/services/firestore.service';
import { LocaleFormatService } from './core/services/locale-format.service';
import { NlSearchService } from './core/services/nl-search.service';
import { NotificationService } from './core/services/notification.service';
import { PendingFiltersService } from './core/services/pending-filters.service';
import { SearchAnswerHistoryService } from './core/services/search-answer-history.service';
import { TransactionService } from './core/services/transaction.service';
import { TranslationService } from './core/services/translation.service';
import {
  FailingListener,
  MockAuthService,
  MockFirestoreService,
  catalogTranslationStub,
  catalogTranslator,
  closeEveryDialog,
  createBudget,
  createCategory,
  createLocaleFormatStub,
  createRecurring,
  failingListener,
  provideNoMotion,
  quietConsole,
} from './core/services/testing';
import { ImportHistoryComponent } from './features/ai/import/import-history/import-history.component';
import { SearchAnswerHistoryComponent } from './features/ai/search-history/search-answer-history.component';
import { BudgetsComponent } from './features/budgets/budgets.component';
import { GoalsComponent } from './features/budgets/goals/goals.component';
import { RecurringTransactionsComponent } from './features/budgets/recurring-transactions/recurring-transactions.component';
import { CategoryManagerComponent } from './features/settings/category-manager/category-manager.component';
import { Goal, ImportHistory, SEARCH_ANSWER_SCHEMA_VERSION, SearchAnswerRecord } from './models';

const USER = 'test-user-123';

/** A page whose read is failed at its listener, and what a case reads of it. */
interface Surface {
  name: string;
  component: Type<unknown>;
  /** The collection under the account that the page's read listens to. */
  collection: string;
  /** The catalog key of the sentence the failed state carries. */
  sentence: string;
  /** What the listener answers with when it answers with rows. */
  rows: () => unknown[];
  /** Where a row shows, and the words of the first of `rows` there. */
  row: { selector: string; text: string };
  /** The control focus lands on once a retried read has brought rows. */
  firstControl: string;
  /**
   * Another door's read of the same list, for a page that shows a list its
   * service shares: the read that fills the list before the page's own fails.
   */
  otherDoor?: () => Observable<unknown>;
  /**
   * Any caller's read of the same collection, for a service whose stopped
   * read is one fact every caller shares.
   */
  unrelatedRead?: () => Observable<unknown>;
}

const goal: Goal = {
  id: 'g1',
  userId: USER,
  kind: 'saving',
  name: 'Emergency fund',
  targetAmount: 3000,
  contributedAmount: 750,
  currency: 'USD',
  isActive: true,
  createdAt: Timestamp.fromMillis(1_000),
  updatedAt: Timestamp.fromMillis(1_000),
};

const imported: ImportHistory = {
  id: 'import1',
  userId: USER,
  importedAt: Timestamp.fromMillis(1_704_067_200_000),
  source: 'csv',
  fileType: 'generic_csv',
  fileName: 'transactions.csv',
  fileSize: 2048,
  transactionCount: 3,
  successCount: 3,
  skippedCount: 0,
  errorCount: 0,
  totalIncome: 0,
  totalExpenses: 300,
  duplicatesSkipped: 0,
  status: 'completed',
};

const answer: SearchAnswerRecord = {
  id: 'a-1',
  userId: USER,
  schemaVersion: SEARCH_ANSWER_SCHEMA_VERSION,
  kind: 'aggregate',
  query: 'taxi rides this month',
  operation: 'sum',
  limit: 3,
  scope: { startDate: '2026-08-01', endDate: '2026-08-31' },
  baseCurrency: 'USD',
  value: 42,
  currency: 'USD',
  transactionCount: 3,
  computedAt: Timestamp.fromMillis(1_000),
  lastUsedAt: Timestamp.fromMillis(1_000),
};

/**
 * The pages that own up to a failed read (#564). A page joins the cases by a
 * row here; what its real services and its template inject beyond the
 * doubles `provideReads` gives is added there.
 */
const SURFACES: readonly Surface[] = [
  {
    name: 'the Budgets tab',
    component: BudgetsComponent,
    collection: 'budgets',
    sentence: 'budget.loadFailed',
    rows: () => [createBudget({ id: 'books', name: 'Books' })],
    row: { selector: 'app-budget-progress-card .budget-name', text: 'Books' },
    firstControl: 'app-budget-progress-card .menu-btn',
    otherDoor: () => TestBed.inject(BudgetService).getBudgets(),
  },
  {
    name: 'the Recurring tab',
    component: RecurringTransactionsComponent,
    collection: 'recurring',
    sentence: 'settings.recurringLoadFailed',
    rows: () => [createRecurring({ id: 'rent', name: 'Monthly Rent' })],
    row: { selector: '.recurring-card .recurring-name', text: 'Monthly Rent' },
    firstControl: '.recurring-card .action-btn',
  },
  {
    name: 'the Goals tab',
    component: GoalsComponent,
    collection: 'goals',
    sentence: 'goal.loadFailed',
    rows: () => [goal],
    row: { selector: 'app-goal-progress-card', text: 'Emergency fund' },
    firstControl: 'app-goal-progress-card button',
  },
  {
    name: 'the category manager',
    component: CategoryManagerComponent,
    collection: 'categories',
    sentence: 'settings.categoriesLoadFailed',
    rows: () => [createCategory({ id: 'pets', userId: USER, name: 'Pets', order: -1, isDefault: false })],
    row: { selector: '.category-item .category-name', text: 'Pets' },
    firstControl: '.category-item button[aria-haspopup="menu"]',
    unrelatedRead: () => TestBed.inject(CategoryService).loadCategories(),
  },
  {
    name: 'the import history',
    component: ImportHistoryComponent,
    collection: 'imports',
    sentence: 'import.historyLoadFailed',
    rows: () => [imported],
    row: { selector: '.history-item [mat-card-title]', text: 'transactions.csv' },
    firstControl: '.history-item button',
  },
  {
    name: 'the saved answers',
    component: SearchAnswerHistoryComponent,
    collection: 'searchAnswers',
    sentence: 'aiSearch.historyLoadFailed',
    rows: () => [answer],
    row: { selector: '.history-row .history-query', text: 'taxi rides this month' },
    firstControl: '.history-row .history-open',
    otherDoor: () => TestBed.inject(SearchAnswerHistoryService).loadAnswers(),
  },
];

const coded = (code: string): Error => Object.assign(new Error(code), { code });

describe('A read that fails at its listener (#564)', () => {
  let firestore: MockFirestoreService;
  let listen: jasmine.Spy;
  let queued: Map<string, Observable<unknown[]>[]>;
  let fixture: ComponentFixture<unknown>;

  const pathOf = (surface: Surface): string => `users/${USER}/${surface.collection}`;
  const host = (): HTMLElement => fixture.nativeElement as HTMLElement;

  /**
   * Lines up the listener the next `subscribeToCollection` of the surface's
   * collection is answered with. A collection with none lined up answers an
   * empty list, as every other read a page opens does here.
   */
  function line<T>(surface: Surface, listener: FailingListener<T>): FailingListener<T> {
    const path = pathOf(surface);
    queued.set(path, [...(queued.get(path) ?? []), listener.stream as Observable<unknown[]>]);
    return listener;
  }

  /** How many listeners the surface's collection has been asked for. */
  function listeners(surface: Surface): number {
    return listen.calls.allArgs().filter(([path]) => path === pathOf(surface)).length;
  }

  function settle(): void {
    fixture.detectChanges();
    TestBed.tick();
  }

  function mount(surface: Surface): void {
    fixture = TestBed.createComponent(surface.component);
    settle();
  }

  /** The surface mounted over a listener that has not answered, and that listener. */
  function mountPending(surface: Surface): FailingListener<unknown> {
    const listener = line(surface, failingListener<unknown>());
    mount(surface);
    return listener;
  }

  function fail(listener: FailingListener<unknown>, code: string): void {
    listener.fail(coded(code));
    settle();
  }

  function expectRowShown(surface: Surface): void {
    const shown = Array.from(host().querySelectorAll(surface.row.selector)).map(each => each.textContent ?? '');
    expect(shown.some(text => text.includes(surface.row.text)))
      .withContext(`a row reading "${surface.row.text}" among ${JSON.stringify(shown)}`)
      .toBeTrue();
  }

  function expectNoFailedState(): void {
    expect(host().querySelector('app-load-failed')).withContext('the failed state').toBeNull();
  }

  beforeEach(async () => {
    quietConsole('warn', ['[Categories]', '[Recurring]', '[Goals]', '[SearchAnswerHistory]']);
    queued = new Map();
    firestore = new MockFirestoreService();
    listen = spyOn(firestore, 'subscribeToCollection').and.callFake(
      ((path: string) => queued.get(path)?.shift() ?? of([])) as never
    );
    const auth = new MockAuthService();
    auth.setAuthenticated(true, USER);

    await TestBed.configureTestingModule({
      providers: [
        { provide: FirestoreService, useValue: firestore },
        { provide: AuthService, useValue: auth },
        { provide: TranslationService, useValue: catalogTranslationStub('en') },
        { provide: LocaleFormatService, useValue: createLocaleFormatStub() },
        {
          provide: CurrencyService,
          useValue: {
            formatCurrency: (amount: number, code: string) => `${code} ${amount}`,
            ensureRatesLoaded: () => Promise.resolve(),
            amountInBase: (row: { amount: number }) => row.amount,
            convert: (amount: number) => amount,
          },
        },
        { provide: TransactionService, useValue: { getExpensesInRangeOnce: () => Promise.resolve([]) } },
        { provide: DateFormatService, useValue: { formatDate: (date: Date) => date.toISOString().slice(0, 10) } },
        { provide: NlSearchService, useValue: jasmine.createSpyObj('NlSearchService', ['replayAggregate']) },
        { provide: AnalyticsService, useValue: jasmine.createSpyObj('AnalyticsService', ['trackSearchHistoryUsed']) },
        { provide: AnnouncerService, useValue: jasmine.createSpyObj('AnnouncerService', ['announce']) },
        { provide: NotificationService, useValue: jasmine.createSpyObj('NotificationService', ['success', 'error', 'info']) },
        { provide: PendingFiltersService, useValue: jasmine.createSpyObj('PendingFiltersService', ['apply']) },
        { provide: Router, useValue: jasmine.createSpyObj('Router', ['navigate'], { events: EMPTY }) },
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: { queryParamMap: convertToParamMap({}) },
            queryParamMap: of(convertToParamMap({})),
          },
        },
        provideAppDialogs(),
        provideNoMotion(),
      ],
    }).compileComponents();
  });

  afterEach(closeEveryDialog);

  for (const surface of SURFACES) {
    describe(`under ${surface.name}`, () => {
      it('says the read failed, with no empty state and no spinner, when the listener is unavailable before it answers', () => {
        const listener = mountPending(surface);
        expect(host().querySelector('app-loading-spinner')).withContext('the spinner, while the read is out').not.toBeNull();

        fail(listener, 'unavailable');

        const alert = host().querySelector('app-load-failed [role="alert"]');
        expect(alert?.textContent?.trim())
          .withContext('the sentence, as an alert')
          .toBe(catalogTranslator('en', { strict: true })(surface.sentence));
        expect(host().querySelector('app-empty-state')).withContext('the empty state').toBeNull();
        expect(host().querySelector('app-loading-spinner')).withContext('the spinner').toBeNull();
      });

      for (const code of ['aborted', 'permission-denied']) {
        it(`says nothing of a failure when the listener ends ${code} before it answers`, () => {
          const listener = mountPending(surface);

          fail(listener, code);

          expectNoFailedState();
          expect(host().querySelector('app-loading-spinner')).withContext('the spinner').toBeNull();
        });
      }

      it('keeps the rows it showed when the listener is unavailable after it answered', () => {
        const listener = line(surface, failingListener<unknown>(surface.rows()));
        mount(surface);
        expectRowShown(surface);

        fail(listener, 'unavailable');

        expectRowShown(surface);
        expectNoFailedState();
      });

      it('opens a second listener on Retry, shows its rows and hands focus to the first of their controls', () => {
        const first = mountPending(surface);
        fail(first, 'unavailable');
        const second = line(surface, failingListener<unknown>());
        const asked = listeners(surface);
        const retry = host().querySelector<HTMLElement>('.load-failed-retry');
        expect(retry).withContext('the Retry').not.toBeNull();

        retry!.focus();
        retry!.click();
        settle();

        expect(listeners(surface)).withContext('listeners asked for').toBe(asked + 1);
        expectNoFailedState();

        second.emit(surface.rows());
        settle();

        expectRowShown(surface);
        expectNoFailedState();
        const landing = host().querySelector<HTMLElement>(surface.firstControl);
        expect(landing).withContext('the first loaded control').not.toBeNull();
        expect(document.activeElement).withContext('focus').toBe(landing);
      });

      it('hands focus back to Retry when the retried read fails again', () => {
        const first = mountPending(surface);
        fail(first, 'unavailable');
        const second = line(surface, failingListener<unknown>());
        const retry = host().querySelector<HTMLElement>('.load-failed-retry')!;

        retry.focus();
        retry.click();
        settle();
        fail(second, 'unavailable');

        const again = host().querySelector<HTMLElement>('.load-failed-retry');
        expect(again).withContext('the Retry, shown again').not.toBeNull();
        expect(document.activeElement).withContext('focus').toBe(again);
      });

      const otherDoor = surface.otherDoor;
      if (otherDoor) {
        it('shows the rows another door already read, not the failed state, when its own listener is unavailable', () => {
          line(surface, failingListener<unknown>(surface.rows()));
          const held = otherDoor().subscribe();
          const own = line(surface, failingListener<unknown>());
          mount(surface);

          fail(own, 'unavailable');

          expectRowShown(surface);
          expectNoFailedState();
          held.unsubscribe();
        });
      }

      const unrelatedRead = surface.unrelatedRead;
      if (unrelatedRead) {
        it("says nothing of a failure when another caller's listener is unavailable after its own answered", () => {
          line(surface, failingListener<unknown>(surface.rows()));
          mount(surface);
          const other = line(surface, failingListener<unknown>());
          const completed = jasmine.createSpy('complete');
          unrelatedRead().subscribe({ complete: completed });

          fail(other, 'unavailable');

          expect(completed).withContext("the other caller's read, ended").toHaveBeenCalled();
          expectRowShown(surface);
          expectNoFailedState();
        });
      }
    });
  }
});
