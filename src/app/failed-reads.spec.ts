import { ChangeDetectionStrategy, Component, NgZone, Type, WritableSignal, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { BreakpointObserver } from '@angular/cdk/layout';
import { MatExpansionModule } from '@angular/material/expansion';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { Timestamp } from '@angular/fire/firestore';
import { EMPTY, Observable, of, throwError } from 'rxjs';

import { provideAppCharts } from './core/config/chart.config';
import { provideAppDatepicker } from './core/config/datepicker.config';
import { provideAppDialogs } from './core/config/dialog.config';
import { AnalyticsService } from './core/services/analytics.service';
import { AnnouncerService } from './core/services/announcer.service';
import { AuthService } from './core/services/auth.service';
import { BudgetService } from './core/services/budget.service';
import { CategoryService } from './core/services/category.service';
import { ClientGoneService } from './core/services/client-gone.service';
import { CloudLLMProviderService } from './core/services/cloud-llm-provider.service';
import { CurrencyService } from './core/services/currency.service';
import { DateFormatService } from './core/services/date-format.service';
import { FirestoreService, QueryOptions } from './core/services/firestore.service';
import { GoalService } from './core/services/goal.service';
import { InsightSnapshotService } from './core/services/insight-snapshot.service';
import { InsightsService } from './core/services/insights.service';
import { LocaleFormatService } from './core/services/locale-format.service';
import { NlSearchService } from './core/services/nl-search.service';
import { NotificationService } from './core/services/notification.service';
import { PAGE_RELOAD } from './core/services/page-reload';
import { PendingFiltersService } from './core/services/pending-filters.service';
import { ReceiptQuotaService } from './core/services/receipt-quota.service';
import { RecurringService } from './core/services/recurring.service';
import { ReminderService } from './core/services/reminder.service';
import { RowSharingService } from './core/services/row-sharing.service';
import { SearchAnswerHistoryService } from './core/services/search-answer-history.service';
import { FailedRead, StaleReadsService } from './core/services/stale-reads.service';
import { StorageService } from './core/services/storage.service';
import { TransactionService } from './core/services/transaction.service';
import { TranslationService } from './core/services/translation.service';
import { WeeklyRecapService } from './core/services/weekly-recap.service';
import { WidgetSnapshotService } from './core/services/widget-snapshot.service';
import { APP_BREAKPOINTS } from './core/layout/breakpoints';
import { joinSentences } from './core/utils/import-review.utils';
import { addMonths, monthWindow } from './core/utils/transaction-date.utils';
import {
  FailingListener,
  MockAuthService,
  MockFirestoreService,
  MockStorageService,
  afterTwoFrames,
  catalogTranslationStub,
  catalogTranslator,
  closeEveryDialog,
  createBudget,
  createCategory,
  createLocaleFormatStub,
  createRecurring,
  createTransaction,
  failingListener,
  fromServer,
  provideNoMotion,
  quietConsole,
  keepThePageWhereFound,
} from './core/services/testing';
import { outlineClippedBy } from './core/services/testing/focus-indicator';
import { inView } from './shared/utils/focus-when-rendered';
import { ImportHistoryComponent } from './features/ai/import/import-history/import-history.component';
import { SearchAnswerHistoryComponent } from './features/ai/search-history/search-answer-history.component';
import { BudgetsComponent } from './features/budgets/budgets.component';
import { GoalsComponent } from './features/budgets/goals/goals.component';
import { RecurringTransactionsComponent } from './features/budgets/recurring-transactions/recurring-transactions.component';
import { DashboardComponent } from './features/dashboard/dashboard.component';
import { ForecastComponent } from './features/reports/forecast/forecast.component';
import { ReportsComponent } from './features/reports/reports.component';
import { CategoryManagerComponent } from './features/settings/category-manager/category-manager.component';
import {
  DASHBOARD_CARD_IDS,
  DashboardCardId,
  Goal,
  ImportHistory,
  SEARCH_ANSWER_SCHEMA_VERSION,
  SearchAnswerRecord,
} from './models';
import { PageHeaderComponent } from './shared/components/page-header/page-header.component';
import { StaleLineComponent } from './shared/layout/stale-line/stale-line.component';
import { defaultPeriodSelection } from './shared/components/period-selector/period-selector.component';
import { keepTheStorageWhereFound } from './core/services/testing/page-storage';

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
  /** What focus stands on while a retried read is out: the page's heading, or the header of the panel it is drawn in. */
  hold?: string;
  /** The page a surface with no heading of its own is drawn in, which the hold's cases mount in its place. */
  page?: Type<unknown>;
  /** True for a hold that is a tab stop of its own. */
  holdIsTabStop?: boolean;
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

/** The Goals tab as the Budgets page draws it, under the page's header. */
@Component({
  standalone: true,
  imports: [PageHeaderComponent, GoalsComponent],
  template: '<app-page-header titleKey="budget.title" /><div class="tab-body"><app-goals /></div>',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class GoalsOnItsPageComponent {}

/** The Recurring tab as the Budgets page draws it, under the page's header. */
@Component({
  standalone: true,
  imports: [PageHeaderComponent, RecurringTransactionsComponent],
  template: '<app-page-header titleKey="budget.title" /><div class="tab-body"><app-recurring-transactions /></div>',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class RecurringOnItsPageComponent {}

/** The category manager as Settings draws it, in an open panel under the page's header. */
@Component({
  standalone: true,
  imports: [PageHeaderComponent, MatExpansionModule, CategoryManagerComponent],
  template: `
    <app-page-header titleKey="settings.title" />
    <mat-expansion-panel [expanded]="true">
      <mat-expansion-panel-header>
        <mat-panel-title>Categories</mat-panel-title>
      </mat-expansion-panel-header>
      <app-category-manager />
    </mat-expansion-panel>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class CategoryManagerInItsPanelComponent {}

/** The forecast as Reports draws it, in a tab's body under the page's header. */
@Component({
  standalone: true,
  imports: [PageHeaderComponent, ForecastComponent],
  template: '<app-page-header titleKey="reports.title" /><div class="tab-body"><app-forecast /></div>',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class ForecastOnItsPageComponent {}

/** The Budgets page under the shell's stale line. */
@Component({
  standalone: true,
  imports: [StaleLineComponent, BudgetsComponent],
  template: '<app-stale-line /><app-budgets />',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class BudgetsUnderTheShellComponent {}

/** The Reports page under the shell's stale line. */
@Component({
  standalone: true,
  imports: [StaleLineComponent, ReportsComponent],
  template: '<app-stale-line /><app-reports />',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class ReportsUnderTheShellComponent {}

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
    hold: 'h1.page-title',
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
    hold: 'h1.page-title',
    page: RecurringOnItsPageComponent,
  },
  {
    name: 'the Goals tab',
    component: GoalsComponent,
    collection: 'goals',
    sentence: 'goal.loadFailed',
    rows: () => [goal],
    row: { selector: 'app-goal-progress-card', text: 'Emergency fund' },
    firstControl: 'app-goal-progress-card button',
    hold: 'h1.page-title',
    page: GoalsOnItsPageComponent,
  },
  {
    name: 'the category manager',
    component: CategoryManagerComponent,
    collection: 'categories',
    sentence: 'settings.categoriesLoadFailed',
    rows: () => [createCategory({ id: 'pets', userId: USER, name: 'Pets', order: -1, isDefault: false })],
    row: { selector: '.category-item .category-name', text: 'Pets' },
    firstControl: '.category-item button[aria-haspopup="menu"]',
    hold: 'mat-expansion-panel-header',
    page: CategoryManagerInItsPanelComponent,
    holdIsTabStop: true,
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
    hold: 'h1.page-title',
  },
  {
    name: 'the saved answers',
    component: SearchAnswerHistoryComponent,
    collection: 'searchAnswers',
    sentence: 'aiSearch.historyLoadFailed',
    rows: () => [answer],
    row: { selector: '.history-row .history-query', text: 'taxi rides this month' },
    firstControl: '.history-row .history-open',
    hold: 'h1.page-title',
    otherDoor: () => TestBed.inject(SearchAnswerHistoryService).loadAnswers(),
  },
];

const coded = (code: string): Error => Object.assign(new Error(code), { code });

/** A listener lined up for a read, as either of FirestoreService's two collection reads answers it. */
type LinedUp = Pick<FailingListener<unknown>, 'stream' | 'answers'>;

/** A read of the app's outside the surface, standing under the shell's stale mark. */
interface StaleElsewhere {
  /** How many listeners it has been given, the one that stopped included. */
  listeners: () => number;
  /** The server answers the listener a press opened. */
  answer: () => void;
  /** That listener fails as the first did. */
  fail: () => void;
}

/**
 * Holds a read that answered and then failed, as a list another card or the
 * shell reads does. A refresh of it runs outside the zone: its bound is a
 * timer of 15 seconds, and `whenStable` would wait that out while the read is
 * unanswered.
 */
function staleElsewhere(): StaleElsewhere {
  const lined: FailingListener<string>[] = [];
  const stale = TestBed.inject(StaleReadsService);
  const refresh = stale.refresh.bind(stale);
  spyOn(stale, 'refresh').and.callFake(() => TestBed.inject(NgZone).runOutsideAngular(refresh));
  stale
    .hold('Goals', 'rows kept elsewhere', () => {
      const listener = failingListener<string>();
      lined.push(listener);
      return listener.answers;
    })
    .subscribe();
  const last = (): FailingListener<string> => lined[lined.length - 1];
  last().emit(['kept']);
  last().fail(coded('unavailable'));
  expect(stale.stale()).withContext('the stale mark, before the press').toBeTrue();
  return {
    listeners: () => lined.length,
    answer: () => last().emit(['newer']),
    fail: () => last().fail(coded('unavailable')),
  };
}

/** A press of the shell's Refresh, whose line these pages are mounted without. */
const pressRefresh = (): void => TestBed.inject(StaleReadsService).reopenStopped();

/**
 * Turns round the order the page's failed reads were registered in, which is
 * the order a press opens them in. A page registers its period first, and the
 * period clears the failure of the read it opens with itself, so in that order
 * the read is opened once whether or not it asks about its period.
 */
function reverseRegistered(): void {
  const { failed } = TestBed.inject(StaleReadsService) as unknown as { failed: Set<FailedRead> };
  const registered = [...failed].reverse();
  failed.clear();
  registered.forEach(read => failed.add(read));
}

/** Every call the two stand-ins for FirestoreService's collection reads took. */
const opened = (...reads: jasmine.Spy[]): [string, QueryOptions | undefined][] =>
  reads.flatMap(read => read.calls.allArgs() as [string, QueryOptions | undefined][]);

/** A Retry, the read it reopens, and where focus stands while that read is out and after. */
interface HeldRetry {
  /** Mounts the surface with its read failed, and hands back the listener its Retry opens. */
  failedThenHeld: () => FailingListener<unknown> | Promise<FailingListener<unknown>>;
  /** Lines up the listener a second Retry opens, for a surface whose hold is a tab stop. */
  heldAgain?: () => FailingListener<unknown>;
  /** The mounted surface, or the host it was mounted in: every selector is looked for under it. */
  root: () => HTMLElement;
  /** Lets a render and its hooks run. */
  settle: () => void | Promise<void>;
  retry: string;
  /** What focus stands on while the read is out: a selector under `root`, or the element itself. */
  hold: string | (() => HTMLElement | null);
  /** True for a hold that is a tab stop of its own, as a panel's header is: its tabindex is not read. */
  tabStop?: boolean;
  /** True for a hold the page is not scrolled to. */
  withoutScroll?: boolean;
  /**
   * True for a landing that can stand a screen away from its Retry, as a
   * tab's label does from a table under it: the surface is then read in a
   * scroll port 120px high, where the landing is out of view.
   */
  farLanding?: boolean;
  answer: () => unknown[];
  landing: string;
}

/** The cases every Retry answers alike, from its press to its read's landing. */
function holdsFocusOnItsHeading({
  failedThenHeld,
  heldAgain,
  root,
  settle,
  retry,
  hold,
  tabStop = false,
  withoutScroll = false,
  farLanding = false,
  answer,
  landing,
}: HeldRetry): void {
  const found = (selector: string): HTMLElement => {
    const element = root().querySelector<HTMLElement>(selector);
    expect(element).withContext(selector).not.toBeNull();
    return element!;
  };

  const held = (): HTMLElement => {
    if (typeof hold === 'string') return found(hold);
    const element = hold();
    expect(element).withContext('what focus stands on meanwhile').not.toBeNull();
    return element!;
  };

  async function press(selector: string): Promise<void> {
    const control = found(selector);
    control.focus();
    control.click();
    await settle();
  }

  const putElsewhere: HTMLElement[] = [];
  afterEach(() => putElsewhere.splice(0).forEach(element => element.remove()));

  /** A control of the reader's outside the page, holding focus. */
  function focusElsewhere(): HTMLElement {
    const elsewhere = document.createElement('button');
    document.body.appendChild(elsewhere);
    putElsewhere.push(elsewhere);
    elsewhere.focus();
    expect(document.activeElement).withContext('focus, put elsewhere').toBe(elsewhere);
    return elsewhere;
  }

  it(`stands focus on its heading${tabStop ? '' : ', no tab stop,'} while the retried read is out, and hands it on once the read answers`, async () => {
    const second = await failedThenHeld();

    await press(retry);

    expect(root().querySelector(retry)).withContext('the Retry, while the read is out').toBeNull();
    expect(document.activeElement).withContext('focus, while the read is out').toBe(held());
    if (!tabStop) expect(held().tabIndex).withContext("the heading's tabindex").toBe(-1);

    second.emit(answer());
    await settle();

    expect(document.activeElement).withContext('focus, once the read answered').toBe(found(landing));
  });

  it('hands focus from its heading back to Retry when the retried read fails again', async () => {
    const second = await failedThenHeld();

    await press(retry);
    expect(document.activeElement).withContext('focus, while the read is out').toBe(held());
    second.fail(coded('unavailable'));
    await settle();

    expect(document.activeElement).withContext('focus, once the read failed again').toBe(found(retry));
  });

  it('leaves focus the reader moved off its heading while the retried read is out', async () => {
    const second = await failedThenHeld();

    await press(retry);
    const elsewhere = focusElsewhere();
    second.emit(answer());
    await settle();

    expect(document.activeElement).withContext('focus').toBe(elsewhere);
  });

  it('moves no focus from a Retry pressed while the reader holds focus elsewhere', async () => {
    const second = await failedThenHeld();
    const elsewhere = focusElsewhere();

    found(retry).click();
    await settle();
    expect(root().querySelector(retry)).withContext('the Retry, while the read is out').toBeNull();
    expect(document.activeElement).withContext('focus, while the read is out').toBe(elsewhere);

    second.emit(answer());
    await settle();

    expect(document.activeElement).withContext('focus, once the read answered').toBe(elsewhere);
  });

  it('leaves a reader who held focus elsewhere at the press and went to its heading while the read was out on it, the hold having never stood', async () => {
    const second = await failedThenHeld();
    focusElsewhere();

    found(retry).click();
    await settle();
    held().focus();
    expect(document.activeElement).withContext('focus, put on the heading by the reader').toBe(held());

    second.emit(answer());
    await settle();

    expect(document.activeElement).withContext('focus, once the read answered').toBe(held());
  });

  it(`leaves a reader who went elsewhere and came back to its heading${tabStop ? ', a tab stop,' : ''} on it once the read answers`, async () => {
    const second = await failedThenHeld();

    await press(retry);
    expect(document.activeElement).withContext('focus, while the read is out').toBe(held());
    focusElsewhere();
    held().focus();
    expect(document.activeElement).withContext('focus, brought back by the reader').toBe(held());

    second.emit(answer());
    await settle();

    expect(document.activeElement).withContext('focus, once the read answered').toBe(held());
  });

  it('leaves that reader on its heading when the retried read fails again', async () => {
    const second = await failedThenHeld();

    await press(retry);
    focusElsewhere();
    held().focus();

    second.fail(coded('unavailable'));
    await settle();

    expect(document.activeElement).withContext('focus, once the read failed again').toBe(held());
  });

  describe('with a read held stale opened again by the same press (#675)', () => {
    it("stands focus on its heading through the stale read's answer, and hands it on once its own read answers", async () => {
      const second = await failedThenHeld();
      const kept = staleElsewhere();

      await press(retry);
      expect(kept.listeners()).withContext('listeners on the stale read').toBe(2);
      expect(document.activeElement).withContext('focus, while both reads are out').toBe(held());
      kept.answer();
      await settle();
      expect(document.activeElement).withContext('focus, once the stale read alone answered').toBe(held());

      second.emit(answer());
      await settle();

      expect(document.activeElement).withContext('focus, once its own read answered').toBe(found(landing));
    });

    it('leaves focus where its own read landed it when the stale read answers after', async () => {
      const second = await failedThenHeld();
      const kept = staleElsewhere();

      await press(retry);
      second.emit(answer());
      await settle();
      expect(document.activeElement).withContext('focus, once its own read answered').toBe(found(landing));
      kept.answer();
      await settle();

      expect(document.activeElement).withContext('focus, once the stale read answered').toBe(found(landing));
    });

    it('hands focus from its heading back to Retry when both reads fail again', async () => {
      const second = await failedThenHeld();
      const kept = staleElsewhere();

      await press(retry);
      kept.fail();
      await settle();
      expect(document.activeElement).withContext('focus, once the stale read failed again').toBe(held());
      second.fail(coded('unavailable'));
      await settle();

      expect(document.activeElement).withContext('focus, once its own read failed again').toBe(found(retry));
    });
  });

  if (tabStop && heldAgain) {
    it('still hands focus on from a second Retry after a reader came back to its heading on the first', async () => {
      const second = await failedThenHeld();

      await press(retry);
      focusElsewhere();
      held().focus();
      second.fail(coded('unavailable'));
      await settle();
      const third = heldAgain();

      await press(retry);
      expect(document.activeElement).withContext('focus, while the second read is out').toBe(held());
      third.emit(answer());
      await settle();

      expect(document.activeElement).withContext('focus, once the second read answered').toBe(found(landing));
    });
  }

  if (!tabStop) {
    it("draws the app's one focus indicator whole on its heading while the retried read is out", async () => {
      await failedThenHeld();

      await press(retry);

      const title = held();
      expect(document.activeElement).withContext('focus, while the read is out').toBe(title);
      expect(title.matches(':focus-visible')).withContext('the heading, focused by the keyboard').toBeTrue();
      const style = getComputedStyle(title);
      const probe = document.createElement('span');
      probe.style.color = 'var(--color-primary)';
      title.appendChild(probe);
      const primary = getComputedStyle(probe).color;
      probe.remove();
      expect(style.outlineStyle).withContext('the outline').toBe('solid');
      expect(style.outlineWidth).withContext("the outline's width").toBe('2px');
      expect(style.outlineOffset).withContext("the outline's offset").toBe('2px');
      expect(style.outlineColor).withContext("the outline's colour").toBe(primary);
      expect(outlineClippedBy(title)).withContext('the boxes that cut the outline off').toEqual([]);
    });
  }

  if (farLanding) {
    it('focuses a landing that stands out of view where it stands, and leaves the page where the reader pressed', async () => {
      const second = await failedThenHeld();
      const port = root();
      port.style.display = 'block';
      port.style.height = '120px';
      port.style.overflowY = 'auto';
      await settle();

      await press(retry);
      expect(document.activeElement).withContext('focus, while the read is out').toBe(held());
      second.emit(answer());
      const before = port.scrollTop;
      const focus = spyOn(HTMLElement.prototype, 'focus').and.callThrough();
      await settle();

      const target = found(landing);
      expect(document.activeElement).withContext('focus, once the read answered').toBe(target);
      expect(focus.calls.all().filter(call => call.object === target).map(call => call.args))
        .withContext("the landing's focus")
        .toEqual([[{ preventScroll: true }]]);
      expect(inView(target)).withContext('the landing, in view').toBeFalse();
      expect(port.scrollTop).withContext('the port, where it stood as the read answered').toBe(before);
    });
  }

  if (withoutScroll) {
    it('stands focus on its heading without scrolling the page to it', async () => {
      await failedThenHeld();
      const focus = spyOn(held(), 'focus').and.callThrough();

      await press(retry);

      expect(document.activeElement).withContext('focus, while the read is out').toBe(held());
      expect(focus.calls.allArgs()).withContext("the heading's focus").toEqual([[{ preventScroll: true }]]);
    });
  }
}

describe('A read that fails at its listener (#564)', () => {
  let firestore: MockFirestoreService;
  let listen: jasmine.Spy;
  let listenForAnswers: jasmine.Spy;
  let queued: Map<string, LinedUp[]>;
  let fixture: ComponentFixture<unknown>;
  let reload: jasmine.Spy;
  /** True for a case set in the native app, which has no page to reload; read as the first failed state is built. */
  let onDevice: boolean;

  const pathOf = (surface: Surface): string => `users/${USER}/${surface.collection}`;
  const host = (): HTMLElement => fixture.nativeElement as HTMLElement;

  /**
   * Lines up the listener the next `subscribeToCollection` of the surface's
   * collection is answered with. A collection with none lined up answers an
   * empty list, as every other read a page opens does here.
   */
  function line<T>(surface: Surface, listener: FailingListener<T>): FailingListener<T> {
    const path = pathOf(surface);
    queued.set(path, [...(queued.get(path) ?? []), listener as LinedUp]);
    return listener;
  }

  /** How many listeners the surface's collection has been asked for. */
  function listeners(surface: Surface): number {
    return opened(listen, listenForAnswers).filter(([path]) => path === pathOf(surface)).length;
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
      ((path: string) => queued.get(path)?.shift()?.stream ?? of([])) as never
    );
    listenForAnswers = spyOn(firestore, 'subscribeToCollectionAnswers').and.callFake(
      ((path: string) => queued.get(path)?.shift()?.answers ?? of(fromServer([]))) as never
    );
    const auth = new MockAuthService();
    auth.setAuthenticated(true, USER);

    reload = jasmine.createSpy('reload');
    onDevice = false;

    await TestBed.configureTestingModule({
      providers: [
        { provide: FirestoreService, useValue: firestore },
        { provide: PAGE_RELOAD, useFactory: () => (onDevice ? null : reload) },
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
            showsCodeBesideFigure: () => true,
          },
        },
        { provide: TransactionService, useValue: { getExpensesInRangeOnce: () => Promise.resolve([]) } },
        {
          provide: DateFormatService,
          useValue: {
            formatDate: (date: Date) => date.toISOString().slice(0, 10),
            formatDateTime: (date: Date) => date.toISOString().slice(0, 16).replace('T', ' '),
          },
        },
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

      it('offers Reload page, with focus on it, when the retried read finds the client gone, and the reload opens no listener', () => {
        const first = mountPending(surface);
        fail(first, 'unavailable');
        const second = line(surface, failingListener<unknown>());
        const retry = host().querySelector<HTMLElement>('.load-failed-retry')!;

        retry.focus();
        retry.click();
        settle();
        TestBed.inject(ClientGoneService).mark();
        fail(second, 'failed-precondition');

        const say = catalogTranslator('en', { strict: true });
        const again = host().querySelector<HTMLElement>('app-load-failed button');
        expect(host().querySelector('app-load-failed [role="alert"]')?.textContent?.trim())
          .withContext("the page's own sentence")
          .toBe(say(surface.sentence));
        expect(again?.textContent).withContext("the button's words").toContain(say('common.reloadPage'));
        expect(again?.textContent).withContext("the button's words").not.toContain(say('common.retry'));
        expect(document.activeElement).withContext('focus').toBe(again);
        const asked = listeners(surface);

        again!.click();
        settle();

        expect(reload).toHaveBeenCalledTimes(1);
        expect(listeners(surface)).withContext('listeners asked for').toBe(asked);
      });

      it('hands focus to the sentence, which says to open the app again, when the retried read finds the client gone on a device', () => {
        onDevice = true;
        const first = mountPending(surface);
        fail(first, 'unavailable');
        const second = line(surface, failingListener<unknown>());
        const retry = host().querySelector<HTMLElement>('.load-failed-retry')!;

        retry.focus();
        retry.click();
        settle();
        TestBed.inject(ClientGoneService).mark();
        fail(second, 'failed-precondition');

        const say = catalogTranslator('en', { strict: true });
        const alert = host().querySelector<HTMLElement>('app-load-failed [role="alert"]');
        expect(host().querySelector('app-load-failed button')).withContext('a button that could do nothing').toBeNull();
        expect(alert?.textContent?.replace(/\s+/g, ' ').trim())
          .withContext('the alert')
          .toBe(joinSentences(say, say(surface.sentence), say('common.reopenApp')));
        expect(document.activeElement).withContext('focus').toBe(alert);
        expect(reload).not.toHaveBeenCalled();
      });

      const hold = surface.hold;
      if (hold) {
        describe('on its Retry', () => {
          holdsFocusOnItsHeading({
            failedThenHeld: () => {
              const first = line(surface, failingListener<unknown>());
              fixture = TestBed.createComponent(surface.page ?? surface.component);
              settle();
              fail(first, 'unavailable');
              return line(surface, failingListener<unknown>());
            },
            heldAgain: () => line(surface, failingListener<unknown>()),
            root: host,
            settle,
            retry: '.load-failed-retry',
            hold,
            tabStop: surface.holdIsTabStop,
            withoutScroll: true,
            answer: surface.rows,
            landing: surface.firstControl,
          });
        });
      }

      it('opens the reads held stale again on its Retry, and both kinds are clear once each has answered', () => {
        fail(mountPending(surface), 'unavailable');
        const kept = staleElsewhere();
        const second = line(surface, failingListener<unknown>());

        host().querySelector<HTMLElement>('.load-failed-retry')!.click();
        settle();

        expect(kept.listeners()).withContext('listeners on the stale read').toBe(2);
        second.emit(surface.rows());
        kept.answer();
        settle();
        expectNoFailedState();
        expectRowShown(surface);
        expect(TestBed.inject(StaleReadsService).stale()).withContext('the stale mark').toBeFalse();
      });

      it("opens its failed read again on the shell's Refresh, with one listener, and moves no focus once it answers", () => {
        fail(mountPending(surface), 'unavailable');
        const kept = staleElsewhere();
        const second = line(surface, failingListener<unknown>());
        const asked = listeners(surface);
        (document.activeElement as HTMLElement | null)?.blur();

        pressRefresh();
        settle();

        expect(listeners(surface)).withContext('listeners asked for').toBe(asked + 1);
        expect(kept.listeners()).withContext('listeners on the stale read').toBe(2);
        expectNoFailedState();
        second.emit(surface.rows());
        settle();
        expectRowShown(surface);
        expect(document.activeElement).withContext('focus, which no Retry of this page held').toBe(document.body);
      });

      it("opens nothing on the shell's Refresh over rows it holds, nor once the page has gone", () => {
        fail(mountPending(surface), 'unavailable');
        line(surface, failingListener<unknown>(surface.rows()));
        pressRefresh();
        settle();
        const asked = listeners(surface);

        pressRefresh();
        expect(listeners(surface)).withContext('listeners asked for, over rows').toBe(asked);

        fixture.destroy();
        fail(mountPending(surface), 'unavailable');
        fixture.destroy();
        const gone = listeners(surface);
        pressRefresh();
        expect(listeners(surface)).withContext('listeners asked for, the page gone').toBe(gone);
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

const TRANSACTIONS = `users/${USER}/transactions`;
const RULES = `users/${USER}/recurring`;
const BUDGETS = `users/${USER}/budgets`;
const GOALS = `users/${USER}/goals`;
const NEWEST = `${TRANSACTIONS}#newest`;

/**
 * Which read a listener on the account's transactions is. A page opens
 * several there at once (the period, the period before it, the baseline, the
 * year before, the newest rows), and they differ only by their query: the
 * newest rows carry a limit, and every window is named by the day it starts.
 * Any other collection is named by its path.
 */
function readOf(path: string, options?: QueryOptions): string {
  if (path !== TRANSACTIONS) return path;
  if (options?.limit) return `${path}#newest`;
  const from = options?.where?.find(clause => clause.field === 'date' && clause.op === '>=')?.value;
  return from instanceof Timestamp ? `${path}#from:${from.toMillis()}` : path;
}

/** The read of the window that starts on `start`. */
const windowFrom = (start: Date): string => `${TRANSACTIONS}#from:${start.getTime()}`;

describe("A period's read that fails at its listener (#564)", () => {
  keepTheStorageWhereFound();

  let listen: jasmine.Spy;
  let listenForAnswers: jasmine.Spy;
  let queued: Map<string, LinedUp[]>;
  let fixture: ComponentFixture<unknown>;

  const say = catalogTranslator('en', { strict: true });
  const host = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const thisMonth = (): string => windowFrom(defaultPeriodSelection().start);
  const lastMonth = (): string => {
    const now = new Date();
    return windowFrom(monthWindow({ year: now.getFullYear(), month: now.getMonth() - 1 }).start);
  };

  /** A row of this month that every figure reads as 42.50. */
  const lunch = () => [createTransaction({ id: 'lunch', amount: 42.5, date: Timestamp.fromDate(new Date()) })];

  /**
   * Lines up the listener the next `subscribeToCollection` of `read` is
   * answered with. A read with none lined up answers an empty list.
   */
  function line<T>(read: string, listener: FailingListener<T> = failingListener<T>()): FailingListener<T> {
    queued.set(read, [...(queued.get(read) ?? []), listener as LinedUp]);
    return listener;
  }

  /**
   * Lines up, for the next listener of `read`, what FirestoreService answers
   * on a client that shut down: a stream that ends `failed-precondition`
   * before the subscribe returns.
   */
  function lineShutDown(read: string): void {
    const refused = throwError(() => coded('failed-precondition'));
    queued.set(read, [...(queued.get(read) ?? []), { stream: refused, answers: refused }]);
  }

  /** How many listeners `read` has been asked for. */
  function listeners(read: string): number {
    return opened(listen, listenForAnswers).filter(([path, options]) => readOf(path, options) === read).length;
  }

  function settle(): void {
    fixture.detectChanges();
    TestBed.tick();
  }

  /** Past the renders a tab strip takes to draw the body it moved to. */
  async function landed(): Promise<void> {
    settle();
    await fixture.whenStable();
    settle();
  }

  function mount(component: Type<unknown>): void {
    fixture = TestBed.createComponent(component);
    settle();
  }

  function fail(listener: FailingListener<unknown>, code: string): void {
    listener.fail(coded(code));
    settle();
  }

  function press(selector: string): void {
    const control = host().querySelector<HTMLElement>(selector);
    expect(control).withContext(selector).not.toBeNull();
    control!.focus();
    control!.click();
    settle();
  }

  const choosePeriod = (option: string): void =>
    press(`app-period-selector mat-button-toggle[value="${option}"] button`);

  beforeEach(async () => {
    quietConsole('warn', ['[Recurring]', '[Categories]', '[Goals]', '[Dashboard]']);
    queued = new Map();
    const firestore = new MockFirestoreService();
    listen = spyOn(firestore, 'subscribeToCollection').and.callFake(
      ((path: string, options?: QueryOptions) => queued.get(readOf(path, options))?.shift()?.stream ?? of([])) as never
    );
    listenForAnswers = spyOn(firestore, 'subscribeToCollectionAnswers').and.callFake(
      ((path: string, options?: QueryOptions) =>
        queued.get(readOf(path, options))?.shift()?.answers ?? of(fromServer([]))) as never
    );
    const auth = new MockAuthService();
    auth.setAuthenticated(true, USER);
    const dollars = { code: 'USD', name: 'US Dollar', symbol: '$' };

    await TestBed.configureTestingModule({
      providers: [
        { provide: FirestoreService, useValue: firestore },
        { provide: AuthService, useValue: auth },
        { provide: StorageService, useValue: new MockStorageService() },
        { provide: ReceiptQuotaService, useValue: {} },
        { provide: TranslationService, useValue: { ...catalogTranslationStub('en'), getIntlLocale: () => 'en-US' } },
        { provide: LocaleFormatService, useValue: createLocaleFormatStub() },
        {
          provide: CurrencyService,
          useValue: {
            currencies: signal([dollars]),
            getCurrencyInfo: () => dollars,
            formatCurrency: (amount: number) => `$${amount.toFixed(2)}`,
            formatAmount: (amount: number) => amount.toFixed(2),
            ensureRatesLoaded: () => Promise.resolve(),
            amountInBase: (row: { amount: number }) => row.amount,
            convert: (amount: number) => amount,
            showsCodeBesideFigure: () => true,
            getExchangeRate: () => 1,
            canRepresentCurrency: () => true,
          },
        },
        {
          provide: AnalyticsService,
          useValue: jasmine.createSpyObj('AnalyticsService', [
            'trackReportView',
            'trackAiAssistUsed',
            'trackBudgetExceededViewed',
          ]),
        },
        { provide: AnnouncerService, useValue: jasmine.createSpyObj('AnnouncerService', ['announce']) },
        { provide: NotificationService, useValue: jasmine.createSpyObj('NotificationService', ['success', 'error', 'info']) },
        { provide: WidgetSnapshotService, useValue: jasmine.createSpyObj('WidgetSnapshotService', ['publish']) },
        { provide: CloudLLMProviderService, useValue: { hasAnyCloudProvider: signal(false) } },
        {
          provide: WeeklyRecapService,
          useValue: {
            load: () => Promise.resolve(),
            dismiss: () => undefined,
            weekKey: signal(''),
            visible: signal(false),
            figures: signal(null),
            window: signal(null),
            narrative: signal(''),
            narrativeStatus: signal('idle'),
          },
        },
        { provide: ReminderService, useValue: { sweep: () => Promise.resolve() } },
        { provide: RowSharingService, useValue: { targets: () => of([]) } },
        { provide: PAGE_RELOAD, useValue: jasmine.createSpy('reload') },
        {
          provide: InsightSnapshotService,
          useValue: {
            snapshots: signal([]),
            watch: () => of([]),
            generateClosedMonths: () => Promise.resolve([]),
          },
        },
        {
          provide: InsightsService,
          useValue: {
            isLoading: signal(true),
            hasFailed: signal(false),
            needsReload: signal(false),
            isOfflineWithoutData: signal(false),
            cards: signal([]),
            facts: signal(null),
            window: signal(null),
            windowTransactionCount: signal(0),
            transactionLookup: signal(new Map()),
            load: () => Promise.resolve(),
            refresh: () => Promise.resolve(),
          },
        },
        provideRouter([]),
        provideAppCharts(),
        provideAppDatepicker(),
        provideAppDialogs(),
        provideNoMotion(),
      ],
    }).compileComponents();

    spyOn(TestBed.inject(RecurringService), 'catchUpRecurringTransactions').and.resolveTo([]);
  });

  afterEach(closeEveryDialog);

  describe("under the shell's stale line, on a client that shut down", () => {
    const words = (): string => host().querySelector('app-stale-line p')?.textContent?.trim() ?? '';
    const drawn = (selector: string): number =>
      Array.from(host().querySelectorAll<HTMLElement>(selector)).filter(each => each.getClientRects().length > 0).length;

    async function openTab(strip: string, index: number): Promise<void> {
      host().querySelectorAll<HTMLElement>(`${strip} [role="tab"]`)[index].click();
      await landed();
      await landed();
    }

    it('speaks over the budgets still shown while Goals and Recurring stand failed in tabs not open, and leaves it to each once its tab is open', async () => {
      line(BUDGETS, failingListener<unknown>([createBudget({ id: 'books', name: 'Books' })]));
      lineShutDown(RULES);
      lineShutDown(GOALS);
      TestBed.inject(ClientGoneService).mark();

      mount(BudgetsUnderTheShellComponent);
      await landed();

      expect(drawn('app-budget-progress-card')).withContext('budgets shown').toBe(1);
      expect(drawn('app-load-failed')).withContext('failed states in sight').toBe(0);
      expect(words()).withContext('the line, over the budgets').toContain(say('shell.stale'));

      for (const index of [1, 2]) {
        await openTab('.budget-tabs', index);
        expect(drawn('app-load-failed')).withContext(`failed states in sight, tab ${index}`).toBe(1);
        expect(words()).withContext(`the line, over tab ${index}`).toBe('');
      }

      await openTab('.budget-tabs', 0);
      expect(words()).withContext('the line, back over the budgets').toContain(say('shell.stale'));
    });

    it("speaks over Spending Analysis while the year before stands failed in Monthly's tab, and leaves it to that state once the tab is open", async () => {
      const period = line(thisMonth(), failingListener<unknown>(lunch()));
      lineShutDown(windowFrom(addMonths(defaultPeriodSelection().start, -12)));
      mount(ReportsUnderTheShellComponent);
      await landed();
      TestBed.inject(ClientGoneService).mark();
      fail(period, 'aborted');
      await landed();

      expect(drawn('app-spending-analysis')).withContext('the period, shown').toBe(1);
      expect(drawn('app-load-failed')).withContext('failed states in sight').toBe(0);
      expect(words()).withContext('the line, over Spending Analysis').toContain(say('shell.stale'));

      await openTab('.reports-tabs', 2);
      expect(drawn('.prior-year-failed')).withContext('the comparison, failed').toBe(1);
      expect(words()).withContext('the line, over Monthly').toBe('');
    });
  });

  describe('under Reports', () => {
    const FED = [0, 1, 2, 4];
    const tabs = (): HTMLElement[] => Array.from(host().querySelectorAll<HTMLElement>('.reports-tabs [role="tab"]'));
    const body = (): HTMLElement => host().querySelector<HTMLElement>('.reports-tabs .mat-mdc-tab-body-active')!;

    async function openTab(index: number): Promise<void> {
      tabs()[index].click();
      await landed();
    }

    function expectFailedBody(): void {
      expect(body().querySelector('app-load-failed [role="alert"]')?.textContent?.trim())
        .withContext('the sentence, as an alert')
        .toBe(say('reports.loadFailed'));
      expect(body().querySelector('app-empty-state')).withContext('an empty state').toBeNull();
      for (const words of ['$0.00', say('reports.noDataAvailable'), say('reports.noExpenses')]) {
        expect(body().textContent).withContext('the body').not.toContain(words);
      }
    }

    it('says the period could not be loaded in each tab it feeds, with no empty state and no zero, and keeps every tab reachable', async () => {
      const period = line(thisMonth());
      mount(ReportsComponent);
      expect(host().querySelector('app-loading-spinner')).withContext('the spinner, while the read is out').not.toBeNull();

      fail(period, 'unavailable');
      await landed();

      expect(tabs().length).withContext('tabs in the strip').toBe(5);
      for (const index of FED) {
        await openTab(index);
        expectFailedBody();
      }

      await openTab(3);
      expect(body().querySelector('app-insights-tab')).withContext('the Patterns tab').not.toBeNull();
      expect(body().querySelector('app-load-failed')).withContext('a failed state under Patterns').toBeNull();

      expect(host().querySelector('app-forecast')).withContext('a forecast, under any tab').toBeNull();
    });

    for (const code of ['aborted', 'permission-denied']) {
      it(`says nothing of a failure when the period's listener ends ${code} before it answers`, async () => {
        const period = line(thisMonth());
        mount(ReportsComponent);

        fail(period, code);
        await landed();

        for (const index of FED) {
          await openTab(index);
          expect(body().querySelector('app-load-failed')).withContext(`the failed state under tab ${index}`).toBeNull();
        }
        expect(host().querySelector('app-loading-spinner')).withContext('the spinner').toBeNull();
      });
    }

    it("keeps the period's figures when its listener is unavailable after it answered", async () => {
      const period = line(thisMonth(), failingListener<unknown>(lunch()));
      mount(ReportsComponent);
      await landed();
      expect(body().textContent).withContext('the figures, before the stop').toContain('$42.50');

      fail(period, 'unavailable');
      await landed();

      expect(body().textContent).withContext('the figures, after the stop').toContain('$42.50');
      expect(host().querySelector('app-load-failed')).withContext('the failed state').toBeNull();
    });

    it("shows the failed state, not the period left's figures, when the next period's read is unavailable before it answers", async () => {
      line(thisMonth(), failingListener<unknown>(lunch()));
      mount(ReportsComponent);
      await landed();
      expect(body().textContent).withContext('the figures of the period left').toContain('$42.50');
      const next = line(lastMonth());

      choosePeriod('lastMonth');
      fail(next, 'unavailable');
      await landed();

      for (const index of FED) {
        await openTab(index);
        expectFailedBody();
        expect(body().textContent).withContext('the figures of the period left').not.toContain('$42.50');
      }
    });

    it('draws the tab strip and the failed state, never the spinner, when the period is changed over a client that shut down', async () => {
      line(thisMonth(), failingListener<unknown>(lunch()));
      mount(ReportsComponent);
      await landed();
      lineShutDown(lastMonth());

      choosePeriod('lastMonth');
      await landed();

      expect(host().querySelector('app-loading-spinner')).withContext('the spinner').toBeNull();
      expect(tabs().length).withContext('tabs in the strip').toBe(5);
      for (const index of FED) {
        await openTab(index);
        expectFailedBody();
      }

      await openTab(3);
      expect(tabs()[3].getAttribute('aria-selected')).withContext('the Patterns tab, selected').toBe('true');
      expect(body().querySelector('app-insights-tab')).withContext('the Patterns tab').not.toBeNull();

      await openTab(4);
      expect(tabs()[4].getAttribute('aria-selected')).withContext('the Forecast tab, selected').toBe('true');
      expectFailedBody();
      expect(body().querySelector('app-forecast')).withContext('a forecast under the failed state').toBeNull();
    });

    it("draws no forecast over the period left's rows while the next period's read stands failed, and draws it again once Retry is answered", async () => {
      line(thisMonth(), failingListener<unknown>(lunch()));
      mount(ReportsComponent);
      await landed();
      await openTab(4);
      expect(body().querySelector('app-forecast')).withContext('the forecast, over its own period').not.toBeNull();
      expect(body().querySelector('app-load-failed')).withContext('a failed state, before any read failed').toBeNull();
      const next = line(lastMonth());

      choosePeriod('lastMonth');
      fail(next, 'unavailable');
      await landed();

      expect(tabs()[4].getAttribute('aria-selected')).withContext('the Forecast tab, selected').toBe('true');
      expect(host().querySelector('app-forecast')).withContext("a forecast fed the period left's rows").toBeNull();
      expectFailedBody();
      const again = line(lastMonth());

      press('.reports-tabs .load-failed-retry');
      again.emit(lunch());
      await landed();

      expect(body().querySelector('app-forecast')).withContext('the forecast, once the period answered').not.toBeNull();
      expect(host().querySelector('app-load-failed')).withContext('the failed state').toBeNull();
    });

    it("opens a second listener on Retry, shows the period's figures and hands focus to the body's first control", async () => {
      const first = line(thisMonth());
      mount(ReportsComponent);
      fail(first, 'unavailable');
      await landed();
      await openTab(1);
      const second = line(thisMonth());
      const asked = listeners(thisMonth());

      press('.reports-tabs .load-failed-retry');

      expect(listeners(thisMonth())).withContext('listeners asked for').toBe(asked + 1);
      expect(host().querySelector('app-load-failed')).withContext('the failed state').toBeNull();

      second.emit(lunch());
      await landed();

      expect(body().querySelector('app-category-breakdown')?.textContent).withContext('the figures').toContain('$42.50');
      expect(host().querySelector('app-load-failed')).withContext('the failed state').toBeNull();
      const landing = body().querySelector<HTMLElement>('.type-toggle button');
      expect(landing).withContext("the breakdown's first toggle").not.toBeNull();
      expect(document.activeElement).withContext('focus').toBe(landing);
    });

    it("hands focus to the analysis's table toggle on Retry, the first control the body it loaded has", async () => {
      const first = line(thisMonth());
      mount(ReportsComponent);
      fail(first, 'unavailable');
      await landed();
      const second = line(thisMonth());

      press('.reports-tabs .load-failed-retry');
      second.emit(lunch());
      await landed();

      expect(body().querySelector('app-spending-analysis')).withContext('the analysis').not.toBeNull();
      expect(document.activeElement).withContext('focus').toBe(body().querySelector('app-chart-data-table button'));
    });

    describe("on the period's Retry", () => {
      holdsFocusOnItsHeading({
        failedThenHeld: async () => {
          const first = line(thisMonth());
          mount(ReportsComponent);
          fail(first, 'unavailable');
          await landed();
          return line(thisMonth());
        },
        root: host,
        settle: landed,
        retry: '.reports-tabs .mat-mdc-tab-body-active .load-failed-retry',
        hold: 'h1.page-title',
        withoutScroll: true,
        farLanding: true,
        answer: lunch,
        landing: '.reports-tabs .mat-mdc-tab-body-active app-chart-data-table button',
      });

      /** The period's first read failed, its Retry pressed with focus on it, and the retried read left out. */
      async function retriedAndOut(): Promise<void> {
        const first = line(thisMonth());
        mount(ReportsComponent);
        fail(first, 'unavailable');
        await landed();
        line(thisMonth());
        press('.reports-tabs .load-failed-retry');
        await landed();
        expect(document.activeElement).withContext('focus, while the retried read is out').toBe(host().querySelector('h1.page-title'));
      }

      const lastMonthsLunch = (): unknown[] => [
        createTransaction({
          id: 'supper',
          amount: 42.5,
          date: Timestamp.fromDate(new Date(new Date().getFullYear(), new Date().getMonth() - 1, 15)),
        }),
      ];

      it('hands focus on from its heading once the read that replaced the retried one answers, where the period was changed by a tap that took no focus', async () => {
        await retriedAndOut();
        const replacing = line(lastMonth());

        host().querySelector<HTMLElement>('app-period-selector mat-button-toggle[value="lastMonth"] button')!.click();
        await landed();
        expect(document.activeElement).withContext('focus, while the replacing read is out').toBe(host().querySelector('h1.page-title'));

        replacing.emit(lastMonthsLunch());
        await landed();

        const landing = body().querySelector<HTMLElement>('app-chart-data-table button');
        expect(landing).withContext("the body's first control").not.toBeNull();
        expect(document.activeElement).withContext('focus, once the replacing read answered').toBe(landing);
      });

      it('hands focus from its heading to Retry when the read that replaced the retried one fails', async () => {
        await retriedAndOut();
        const replacing = line(lastMonth());

        host().querySelector<HTMLElement>('app-period-selector mat-button-toggle[value="lastMonth"] button')!.click();
        await landed();
        fail(replacing, 'unavailable');
        await landed();

        const again = host().querySelector<HTMLElement>('.load-failed-retry');
        expect(again).withContext('the Retry, shown again').not.toBeNull();
        expect(document.activeElement).withContext('focus').toBe(again);
      });

      it('leaves focus on the period control a reader changed the period with, when the read that replaced the retried one answers', async () => {
        await retriedAndOut();
        const replacing = line(lastMonth());

        choosePeriod('lastMonth');
        await landed();
        const pressed = document.activeElement;
        expect(pressed?.closest('app-period-selector')).withContext('focus, on the period selector').not.toBeNull();
        replacing.emit(lastMonthsLunch());
        await landed();

        expect(document.activeElement).withContext('focus').toBe(pressed);
      });

      it('owes no landing to a period change that follows a retried read which answered', async () => {
        const first = line(thisMonth());
        mount(ReportsComponent);
        fail(first, 'unavailable');
        await landed();
        const second = line(thisMonth());
        press('.reports-tabs .load-failed-retry');
        second.emit(lunch());
        await landed();
        (document.activeElement as HTMLElement | null)?.blur();
        expect(document.activeElement).withContext('focus, left on the document before the change').toBe(document.body);
        const replacing = line(lastMonth());

        host().querySelector<HTMLElement>('app-period-selector mat-button-toggle[value="lastMonth"] button')!.click();
        await landed();
        replacing.emit(lastMonthsLunch());
        await landed();

        expect(document.activeElement)
          .withContext('focus, still on the document, where an owed landing would have taken it')
          .toBe(document.body);
      });
    });

    it("opens the failed period again on the shell's Refresh with the tab strip left where it is, the year before read once with it", async () => {
      const lastYear = windowFrom(addMonths(defaultPeriodSelection().start, -12));
      const first = line(thisMonth());
      const before = line(lastYear);
      mount(ReportsComponent);
      fail(before, 'unavailable');
      fail(first, 'unavailable');
      await landed();
      const kept = staleElsewhere();
      const second = line(thisMonth());
      const asked = { period: listeners(thisMonth()), before: listeners(lastYear) };
      tabs()[0].focus();

      pressRefresh();
      await landed();

      expect(listeners(thisMonth())).withContext('period listeners asked for').toBe(asked.period + 1);
      expect(listeners(lastYear)).withContext('listeners asked for, of the year before').toBe(asked.before + 1);
      expect(kept.listeners()).withContext('listeners on the stale read').toBe(2);
      expect(document.activeElement).withContext('focus, on a tab, while the read is out').toBe(tabs()[0]);
      expectFailedBody();

      second.emit(lunch());
      await landed();

      expect(host().querySelector('app-load-failed')).withContext('the failed state').toBeNull();
      expect(body().textContent).withContext("the period's figures").toContain('$42.50');
      expect(document.activeElement).withContext('focus, once the read answered').toBe(tabs()[0]);
    });

    it("opens the year before once on the shell's Refresh, with its failed period, though it is asked first", async () => {
      const lastYear = windowFrom(addMonths(defaultPeriodSelection().start, -12));
      const first = line(thisMonth());
      const before = line(lastYear);
      mount(ReportsComponent);
      fail(before, 'unavailable');
      fail(first, 'unavailable');
      await landed();
      reverseRegistered();
      const asked = { period: listeners(thisMonth()), before: listeners(lastYear) };

      pressRefresh();
      await landed();

      expect(listeners(thisMonth())).withContext('period listeners asked for').toBe(asked.period + 1);
      expect(listeners(lastYear)).withContext('listeners asked for, of the year before').toBe(asked.before + 1);
    });

    it("hands focus from the period's Retry to the first control of the body drawn when the read the shell's Refresh reopened answers under it", async () => {
      const first = line(thisMonth());
      mount(ReportsComponent);
      fail(first, 'unavailable');
      await landed();
      const second = line(thisMonth());
      pressRefresh();
      await landed();
      const retry = body().querySelector<HTMLElement>('.load-failed-retry')!;
      retry.focus();
      expect(document.activeElement).withContext("focus, on the period's Retry").toBe(retry);

      second.emit(lunch());
      await landed();

      expect(retry.isConnected).withContext("the period's Retry, still drawn").toBeFalse();
      const landing = body().querySelector<HTMLElement>('app-chart-data-table button');
      expect(landing).withContext("the body's first control").not.toBeNull();
      expect(document.activeElement).withContext('focus').toBe(landing);
    });

    it("leaves focus on the period's Retry when the read the shell's Refresh reopened fails again under it", async () => {
      const first = line(thisMonth());
      mount(ReportsComponent);
      fail(first, 'unavailable');
      await landed();
      const second = line(thisMonth());
      pressRefresh();
      await landed();
      const retry = body().querySelector<HTMLElement>('.load-failed-retry')!;
      retry.focus();

      fail(second, 'unavailable');
      await landed();

      expect(retry.isConnected).withContext("the period's Retry, still drawn").toBeTrue();
      expect(document.activeElement).withContext('focus').toBe(retry);
    });

    it("hands focus from the period's Retry to the empty state's button when the read the shell's Refresh reopened is refused, which takes the failed state away", async () => {
      const first = line(thisMonth());
      mount(ReportsComponent);
      fail(first, 'unavailable');
      await landed();
      const second = line(thisMonth());
      pressRefresh();
      await landed();
      const retry = body().querySelector<HTMLElement>('.load-failed-retry')!;
      retry.focus();
      expect(document.activeElement).withContext("focus, on the period's Retry").toBe(retry);

      fail(second, 'permission-denied');
      await landed();

      expect(retry.isConnected).withContext("the period's Retry, still drawn").toBeFalse();
      const landing = body().querySelector<HTMLElement>('app-empty-state button');
      expect(landing).withContext("the empty state's button").not.toBeNull();
      expect(document.activeElement).withContext('focus').toBe(landing);
    });

    it("opens the failed comparison alone on the shell's Refresh, and moves no focus once it answers", async () => {
      const lastYear = windowFrom(addMonths(defaultPeriodSelection().start, -12));
      line(thisMonth(), failingListener<unknown>(lunch()));
      const before = line(lastYear);
      mount(ReportsComponent);
      fail(before, 'unavailable');
      await landed();
      await openTab(2);
      const again = line(lastYear);
      const asked = listeners(thisMonth());
      (document.activeElement as HTMLElement | null)?.blur();

      pressRefresh();
      again.emit([createTransaction({ id: 'then', amount: 30, date: Timestamp.fromDate(addMonths(new Date(), -12)) })]);
      await landed();

      expect(host().querySelector('.prior-year-failed')).withContext('the sentence').toBeNull();
      expect(listeners(thisMonth())).withContext("listeners asked for, of the period's own read").toBe(asked);
      expect(document.activeElement).withContext('focus').toBe(document.body);
    });

    /**
     * Fails the period's first read, opens the Monthly tab in a page `width`px
     * wide, presses Retry and answers it, and hands back Monthly Details'
     * scroll container as the retried read drew it.
     */
    async function retryOnMonthly(width: number): Promise<HTMLElement> {
      const first = line(thisMonth());
      mount(ReportsComponent);
      host().style.display = 'block';
      host().style.width = `${width}px`;
      fail(first, 'unavailable');
      await landed();
      await openTab(2);
      const second = line(thisMonth());

      press('.reports-tabs .load-failed-retry');
      second.emit(lunch());
      await landed();

      const container = body().querySelector<HTMLElement>('app-monthly-comparison .table-container');
      expect(container).withContext("Monthly Details' scroll container").not.toBeNull();
      expect(tabs()[2].getAttribute('aria-selected')).withContext('the Monthly tab, selected').toBe('true');
      return container!;
    }

    it("hands focus to Monthly Details' scroll region on Retry in a page too narrow for the table, where the region is the body's first control", async () => {
      const container = await retryOnMonthly(320);

      expect(container.scrollWidth - container.clientWidth)
        .withContext('how far the table runs past its container, px')
        .toBeGreaterThan(1);
      expect(container.getAttribute('tabindex')).withContext('the container, a tab stop').toBe('0');
      expect(document.activeElement).withContext('focus').toBe(container);
    });

    it("hands focus to the Monthly tab's label on Retry in a page the table fits, where its container is no tab stop and the body has no control", async () => {
      const container = await retryOnMonthly(1100);

      expect(container.scrollWidth - container.clientWidth)
        .withContext('how far the table runs past its container, px')
        .toBeLessThanOrEqual(1);
      expect(container.hasAttribute('tabindex')).withContext('the container, a tab stop').toBeFalse();
      expect(document.activeElement).withContext('focus').toBe(tabs()[2]);
    });

    it('hands focus back to Retry when the retried read fails again', async () => {
      const first = line(thisMonth());
      mount(ReportsComponent);
      fail(first, 'unavailable');
      await landed();
      const second = line(thisMonth());

      press('.reports-tabs .load-failed-retry');
      fail(second, 'unavailable');
      await landed();

      const again = host().querySelector<HTMLElement>('.load-failed-retry');
      expect(again).withContext('the Retry, shown again').not.toBeNull();
      expect(document.activeElement).withContext('focus').toBe(again);
    });

    describe('in its comparison with last year (#640)', () => {
      const lastYear = (): string => windowFrom(addMonths(defaultPeriodSelection().start, -12));
      const lunchLastYear = () => [
        createTransaction({ id: 'lunch-then', amount: 30, date: Timestamp.fromDate(addMonths(new Date(), -12)) }),
      ];
      const comparison = (): HTMLElement | null => host().querySelector('app-monthly-comparison');
      const sentence = (): HTMLElement | null =>
        host().querySelector('app-monthly-comparison .table-card .prior-year-failed [role="alert"]');
      const retryButton = (): HTMLElement | null =>
        host().querySelector('app-monthly-comparison .prior-year-failed .load-failed-retry');
      const readYearBefore = (): number =>
        (fixture.componentInstance as ReportsComponent).priorYearTransactions().length;

      /**
       * Reports on its Monthly tab, `width`px wide, with this month's rows
       * read and the year before lined up. The frames let the table's
       * container, drawn as its tab moved in, hear of its size and become
       * the scroll region it is in a page that narrow.
       */
      async function mountOnMonthly(before: FailingListener<unknown>, width = 1100): Promise<void> {
        line(thisMonth(), failingListener<unknown>(lunch()));
        line(lastYear(), before);
        mount(ReportsComponent);
        host().style.display = 'block';
        host().style.width = `${width}px`;
        await landed();
        await openTab(2);
        await afterTwoFrames();
        settle();
      }

      function expectNothingSaid(): void {
        expect(comparison()).withContext('the Monthly tab').not.toBeNull();
        expect(host().querySelector('.prior-year-failed')).withContext('the sentence').toBeNull();
        expect(host().querySelector('app-load-failed')).withContext('a failed state').toBeNull();
        expect(body().textContent).withContext("the period's own figures").toContain('$42.50');
      }

      it("says last year's figures could not be loaded, with a Retry of its own under Monthly Details, when that read is unavailable before it answers", async () => {
        const before = failingListener<unknown>();
        await mountOnMonthly(before);

        fail(before, 'unavailable');
        await landed();

        expect(sentence()?.textContent?.trim()).withContext('the sentence, as an alert').toBe(say('reports.priorYearLoadFailed'));
        expect(retryButton()?.textContent?.trim()).withContext('its own Retry').toContain(say('common.retry'));
        const heading = host().querySelector('app-monthly-comparison #monthly-details-title')!;
        const table = host().querySelector('app-monthly-comparison .table-container')!;
        expect(heading.compareDocumentPosition(sentence()!) & Node.DOCUMENT_POSITION_FOLLOWING)
          .withContext('the sentence, after the heading')
          .toBeTruthy();
        expect(sentence()!.compareDocumentPosition(table) & Node.DOCUMENT_POSITION_FOLLOWING)
          .withContext('the table, after the sentence')
          .toBeTruthy();
        expect(body().textContent).withContext("the period's own figures").toContain('$42.50');
        expect(host().querySelector('.tab-content > app-load-failed')).withContext("the period's failed state").toBeNull();
        expect(readYearBefore()).withContext('rows of the year before').toBe(0);
      });

      it('reads as it does today for an account with no rows a year ago', async () => {
        await mountOnMonthly(failingListener<unknown>([]));

        expectNothingSaid();
      });

      for (const code of ['aborted', 'permission-denied']) {
        it(`says nothing when that read ends ${code} before it answers`, async () => {
          const before = failingListener<unknown>();
          await mountOnMonthly(before);

          fail(before, code);
          await landed();

          expectNothingSaid();
        });
      }

      it('keeps the comparison, and says nothing, when that read is unavailable after it answered', async () => {
        const before = failingListener<unknown>(lunchLastYear());
        await mountOnMonthly(before);
        expect(readYearBefore()).withContext('rows of the year before, before the stop').toBe(1);

        fail(before, 'unavailable');
        await landed();

        expect(readYearBefore()).withContext('rows of the year before, after the stop').toBe(1);
        expectNothingSaid();
      });

      /**
       * Fails the read of the year before in a page `width`px wide, presses
       * the comparison's Retry and answers it, and hands back Monthly
       * Details' scroll container as the retried read drew it. `whileFailed`
       * looks at the page as it stands before the press.
       */
      async function retryTheComparison(width: number, whileFailed?: () => Promise<void>): Promise<HTMLElement> {
        const before = failingListener<unknown>();
        await mountOnMonthly(before, width);
        fail(before, 'unavailable');
        await landed();
        await whileFailed?.();
        const again = line(lastYear());
        const asked = { before: listeners(lastYear()), period: listeners(thisMonth()) };

        press('app-monthly-comparison .prior-year-failed .load-failed-retry');

        expect(listeners(lastYear())).withContext('listeners asked for, of the year before').toBe(asked.before + 1);
        expect(listeners(thisMonth())).withContext("listeners asked for, of the period's own read").toBe(asked.period);
        expect(host().querySelector('.prior-year-failed')).withContext('the sentence, while the read is out').toBeNull();
        expect(host().querySelector('app-loading-spinner')).withContext("the page's spinner").toBeNull();
        expect(body().textContent).withContext("the period's own figures, while the read is out").toContain('$42.50');

        again.emit(lunchLastYear());
        await landed();

        expect(readYearBefore()).withContext('rows of the year before, once it answered').toBe(1);
        expect(host().querySelector('.prior-year-failed')).withContext('the sentence, once it answered').toBeNull();
        expect(tabs()[2].getAttribute('aria-selected')).withContext('the Monthly tab, selected').toBe('true');
        return host().querySelector<HTMLElement>('app-monthly-comparison .table-container')!;
      }

      it("opens that read alone on its Retry, and hands focus to Monthly Details' scroll region in a page too narrow for the table", async () => {
        const container = await retryTheComparison(320);

        expect(container.getAttribute('tabindex')).withContext('the container, a tab stop').toBe('0');
        expect(document.activeElement).withContext('focus').toBe(container);
      });

      it("opens that read alone on its Retry, brings the column back and hands focus to the Monthly tab's label in a page the table fits", async () => {
        const container = await retryTheComparison(1100);

        expect(container.hasAttribute('tabindex')).withContext('the container, a tab stop').toBeFalse();
        expect(document.activeElement).withContext('focus').toBe(tabs()[2]);
        if (!TestBed.inject(BreakpointObserver).isMatched(APP_BREAKPOINTS.mobile)) {
          expect(Array.from(container.querySelectorAll('th')).map(head => head.textContent?.trim()))
            .withContext('the column heads')
            .toContain(say('reports.yoyChange'));
        }
      });

      it("hands focus to Monthly Details' table, a region named by its title, where the column its Retry brings back is what makes the table scroll", async () => {
        if (TestBed.inject(BreakpointObserver).isMatched(APP_BREAKPOINTS.mobile)) {
          pending('a phone-wide window never draws the returning column');
          return;
        }
        const scrolledBy = (box: HTMLElement): number => box.scrollWidth - box.clientWidth;
        const SPARE_PX = 4;

        const container = await retryTheComparison(1100, async () => {
          const without = host().querySelector<HTMLElement>('app-monthly-comparison .table-container')!;
          const table = without.querySelector<HTMLElement>('table')!;
          table.style.minWidth = '0';
          table.style.width = 'min-content';
          const needed = table.offsetWidth;
          table.style.width = '';
          host().style.width = `${host().offsetWidth - without.clientWidth + needed + SPARE_PX}px`;
          await afterTwoFrames();
          settle();

          expect(without.clientWidth - needed).withContext('room left beside the table without the column, px').toBe(SPARE_PX);
          expect(scrolledBy(without)).withContext('the table without the column, past its container, px').toBeLessThanOrEqual(1);
          expect(without.hasAttribute('tabindex')).withContext('the container without the column, a tab stop').toBeFalse();
        });

        const returned = container.querySelector<HTMLElement>('th:last-child')!;
        expect(returned.textContent?.trim()).withContext('the returned column').toBe(say('reports.yoyChange'));
        expect(returned.offsetWidth).withContext('the returned column, wider than the room left, px').toBeGreaterThan(SPARE_PX + 1);
        expect(scrolledBy(container)).withContext('the table with the column, past its container, px').toBeGreaterThan(1);
        expect(container.getAttribute('tabindex')).withContext('the container, a tab stop').toBe('0');
        expect(container.getAttribute('role')).withContext("the container's role").toBe('region');
        expect(container.getAttribute('aria-labelledby')).withContext("the container's name").toBe('monthly-details-title');
        expect(document.activeElement).withContext('focus').toBe(container);
      });

      it("hands focus to Monthly Details' table at a width the app gives, the table keeping its 500px floor, where the returning column takes it 6px past its container", async () => {
        if (TestBed.inject(BreakpointObserver).isMatched(APP_BREAKPOINTS.mobile)) {
          pending('a phone-wide window never draws the returning column');
          return;
        }
        const scrolledBy = (box: HTMLElement): number => box.scrollWidth - box.clientWidth;
        const FLOOR_PX = 500;
        const PAST_PX = 6;
        const face = "Verdana, 'DejaVu Sans', sans-serif";
        const pinFace = (): void => {
          host().style.fontFamily = face;
          for (const token of ['--mat-sys-body-large-font', '--mat-sys-body-small-font', '--mat-sys-label-large-font']) {
            host().style.setProperty(token, face);
          }
        };
        /** The narrowest the table can be laid, read with its floor and its width taken off for the reading alone. */
        const narrowest = (table: HTMLElement): number => {
          const { minWidth, width } = table.style;
          table.style.minWidth = '0';
          table.style.width = 'min-content';
          const read = table.offsetWidth;
          table.style.minWidth = minWidth;
          table.style.width = width;
          return read;
        };

        const wide = await retryTheComparison(1100, async () => pinFace());
        const withColumn = narrowest(wide.querySelector<HTMLElement>('table')!);
        fixture.destroy();
        if (withColumn - PAST_PX < FLOOR_PX) {
          pending(`this face lays the table with its column in ${withColumn}px, under the 500px floor that would then absorb the column`);
          return;
        }

        const container = await retryTheComparison(1100, async () => {
          pinFace();
          const without = host().querySelector<HTMLElement>('app-monthly-comparison .table-container')!;
          host().style.width = `${host().offsetWidth - without.clientWidth + withColumn - PAST_PX}px`;
          await afterTwoFrames();
          settle();

          expect(without.clientWidth).withContext('the container, px').toBe(withColumn - PAST_PX);
          expect(getComputedStyle(without.querySelector('table')!).minWidth).withContext("the table's floor, as the app sets it").toBe(`${FLOOR_PX}px`);
          expect(scrolledBy(without)).withContext('the table without the column, past its container, px').toBeLessThanOrEqual(1);
          expect(without.hasAttribute('tabindex')).withContext('the container without the column, a tab stop').toBeFalse();
        });

        expect(container.querySelector<HTMLElement>('th:last-child')!.textContent?.trim())
          .withContext('the returned column')
          .toBe(say('reports.yoyChange'));
        expect(scrolledBy(container)).withContext('the table with the column, past its container, px').toBeGreaterThan(1);
        expect(container.getAttribute('tabindex')).withContext('the container, a tab stop').toBe('0');
        expect(container.getAttribute('role')).withContext("the container's role").toBe('region');
        expect(document.activeElement).withContext('focus').toBe(container);
      });

      it('hands focus back to its Retry when the retried read fails again', async () => {
        const before = failingListener<unknown>();
        await mountOnMonthly(before);
        fail(before, 'unavailable');
        await landed();
        const again = line(lastYear());

        press('app-monthly-comparison .prior-year-failed .load-failed-retry');
        fail(again, 'unavailable');
        await landed();

        expect(retryButton()).withContext('the Retry, shown again').not.toBeNull();
        expect(document.activeElement).withContext('focus').toBe(retryButton());
      });

      describe('on its own Retry', () => {
        holdsFocusOnItsHeading({
          failedThenHeld: async () => {
            const before = failingListener<unknown>();
            await mountOnMonthly(before);
            fail(before, 'unavailable');
            await landed();
            return line(lastYear());
          },
          root: host,
          settle: landed,
          retry: 'app-monthly-comparison .prior-year-failed .load-failed-retry',
          hold: 'app-monthly-comparison #monthly-details-title',
          withoutScroll: true,
          farLanding: true,
          answer: lunchLastYear,
          landing: '.reports-tabs [role="tab"][aria-selected="true"]',
        });
      });

      it('says nothing more once the period is changed', async () => {
        const before = failingListener<unknown>();
        await mountOnMonthly(before);
        fail(before, 'unavailable');
        await landed();
        expect(sentence()).withContext('the sentence, before the change').not.toBeNull();
        const lastMonthStart = new Date(new Date().getFullYear(), new Date().getMonth() - 1, 15);
        line(lastMonth(), failingListener<unknown>([
          createTransaction({ id: 'supper', amount: 42.5, date: Timestamp.fromDate(lastMonthStart) }),
        ]));

        choosePeriod('lastMonth');
        await landed();

        expectNothingSaid();
      });
    });
  });

  describe('under the Forecast tab', () => {
    const rules = () => [createRecurring({ id: 'rent', name: 'Monthly Rent' })];

    function expectFailedForecast(): void {
      expect(host().querySelector('app-load-failed [role="alert"]')?.textContent?.trim())
        .withContext('the sentence, as an alert')
        .toBe(say('reports.forecastLoadFailed'));
      expect(host().querySelector('app-empty-state')).withContext('the empty state').toBeNull();
      expect(host().querySelector('.forecast-summary')).withContext('the projected net').toBeNull();
      expect(host().textContent).withContext('the tab').not.toContain('$0.00');
    }

    it('says the forecast could not be loaded, with no empty state and no zero, when the rules listener is unavailable before it answers', () => {
      const listener = line(RULES);
      mount(ForecastComponent);

      fail(listener, 'unavailable');

      expectFailedForecast();
    });

    for (const code of ['aborted', 'permission-denied']) {
      it(`says nothing of a failure when the rules listener ends ${code} before it answers`, () => {
        const listener = line(RULES);
        mount(ForecastComponent);

        fail(listener, code);

        expect(host().querySelector('app-load-failed')).withContext('the failed state').toBeNull();
      });
    }

    it('keeps the projection when the rules listener is unavailable after it answered', () => {
      const listener = line(RULES, failingListener<unknown>(rules()));
      mount(ForecastComponent);
      expect(host().querySelector('.forecast-summary')).withContext('the projected net, before the stop').not.toBeNull();

      fail(listener, 'unavailable');

      expect(host().querySelector('.forecast-summary')).withContext('the projected net, after the stop').not.toBeNull();
      expect(host().querySelector('app-load-failed')).withContext('the failed state').toBeNull();
    });

    it("shows the failed state, not the horizon left's projection, when the next horizon's read is unavailable before it answers", () => {
      line(RULES, failingListener<unknown>(rules()));
      mount(ForecastComponent);
      const next = line(RULES);

      press('.horizon-toggle mat-button-toggle:nth-of-type(2) button');
      fail(next, 'unavailable');

      expectFailedForecast();
    });

    it('opens a second listener on Retry, shows the projection and hands focus to the chosen horizon', () => {
      const first = line(RULES);
      mount(ForecastComponent);
      fail(first, 'unavailable');
      const second = line(RULES);
      const asked = listeners(RULES);

      press('.load-failed-retry');

      expect(listeners(RULES)).withContext('listeners asked for').toBe(asked + 1);
      expect(host().querySelector('app-load-failed')).withContext('the failed state').toBeNull();

      second.emit(rules());
      settle();

      expect(host().querySelector('.forecast-summary')).withContext('the projected net').not.toBeNull();
      const landing = host().querySelector<HTMLElement>('.horizon-toggle .mat-button-toggle-checked button');
      expect(landing).withContext('the chosen horizon').not.toBeNull();
      expect(document.activeElement).withContext('focus').toBe(landing);
    });

    it('hands focus back to Retry when the retried read fails again', () => {
      const first = line(RULES);
      mount(ForecastComponent);
      fail(first, 'unavailable');
      const second = line(RULES);

      press('.load-failed-retry');
      fail(second, 'unavailable');

      const again = host().querySelector<HTMLElement>('.load-failed-retry');
      expect(again).withContext('the Retry, shown again').not.toBeNull();
      expect(document.activeElement).withContext('focus').toBe(again);
    });

    it("opens its failed read again on the shell's Refresh, and moves no focus once it answers", () => {
      const first = line(RULES);
      mount(ForecastComponent);
      fail(first, 'unavailable');
      const second = line(RULES);
      const asked = listeners(RULES);
      (document.activeElement as HTMLElement | null)?.blur();

      pressRefresh();
      settle();
      expect(listeners(RULES)).withContext('listeners asked for').toBe(asked + 1);
      second.emit(rules());
      settle();

      expect(host().querySelector('.forecast-summary')).withContext('the projected net').not.toBeNull();
      expect(document.activeElement).withContext('focus').toBe(document.body);
    });

    describe('on its Retry, drawn under the Reports header', () => {
      const HORIZON = '.horizon-toggle .mat-button-toggle-checked button';

      holdsFocusOnItsHeading({
        failedThenHeld: () => {
          const first = line(RULES);
          mount(ForecastOnItsPageComponent);
          fail(first, 'unavailable');
          return line(RULES);
        },
        root: host,
        settle,
        retry: '.load-failed-retry',
        hold: 'h1.page-title',
        withoutScroll: true,
        answer: rules,
        landing: HORIZON,
      });

      it("stands focus on the page's heading while the retried read of a horizon change is out, and hands it on to the horizon chosen", () => {
        line(RULES, failingListener<unknown>(rules()));
        mount(ForecastOnItsPageComponent);
        const next = line(RULES);
        press('.horizon-toggle mat-button-toggle:nth-of-type(2) button');
        fail(next, 'unavailable');
        expect(document.activeElement).withContext('focus, once the change failed').toBe(host().querySelector('.load-failed-retry'));
        const again = line(RULES);
        const heading = host().querySelector<HTMLElement>('h1.page-title')!;
        const focus = spyOn(heading, 'focus').and.callThrough();

        press('.load-failed-retry');

        expect(host().querySelector('.load-failed-retry')).withContext('the Retry, while the read is out').toBeNull();
        expect(document.activeElement).withContext('focus, while the read is out').toBe(heading);
        expect(focus.calls.allArgs()).withContext("the heading's focus").toEqual([[{ preventScroll: true }]]);

        again.emit(rules());
        settle();

        const chosen = host().querySelector<HTMLElement>(HORIZON);
        expect(chosen?.closest('mat-button-toggle')?.matches(':nth-of-type(2)')).withContext('the second horizon, chosen').toBeTrue();
        expect(document.activeElement).withContext('focus, once the read answered').toBe(chosen);
      });

      describe('with the retried read replaced by a horizon change before it answered', () => {
        /** The first read failed, its Retry pressed with focus on it, and the horizon changed while that read is out. */
        function replaced(): FailingListener<unknown> {
          const first = line(RULES);
          mount(ForecastOnItsPageComponent);
          fail(first, 'unavailable');
          line(RULES);
          press('.load-failed-retry');
          const replacing = line(RULES);
          (fixture.debugElement.query(By.directive(ForecastComponent)).componentInstance as ForecastComponent).setHorizon(60);
          settle();
          expect(document.activeElement).withContext('focus, while the replacing read is out').toBe(host().querySelector('h1.page-title'));
          return replacing;
        }

        it('hands focus on from the heading to the horizon chosen once that read answers', () => {
          const replacing = replaced();

          replacing.emit(rules());
          settle();

          const chosen = host().querySelector<HTMLElement>(HORIZON);
          expect(chosen?.closest('mat-button-toggle')?.matches(':nth-of-type(2)')).withContext('the second horizon, chosen').toBeTrue();
          expect(document.activeElement).withContext('focus').toBe(chosen);
        });

        it('hands focus from the heading to Retry when that read fails', () => {
          fail(replaced(), 'unavailable');

          const again = host().querySelector<HTMLElement>('.load-failed-retry');
          expect(again).withContext('the Retry, shown again').not.toBeNull();
          expect(document.activeElement).withContext('focus').toBe(again);
        });
      });

      it("leaves focus the reader put on the page's heading when, after a Retry that landed, a horizon change's read fails", () => {
        const first = line(RULES);
        mount(ForecastOnItsPageComponent);
        fail(first, 'unavailable');
        line(RULES, failingListener<unknown>(rules()));
        press('.load-failed-retry');
        expect(document.activeElement).withContext('focus, once the Retry landed').toBe(host().querySelector(HORIZON));
        const next = line(RULES);
        press('.horizon-toggle mat-button-toggle:nth-of-type(2) button');
        const heading = host().querySelector<HTMLElement>('h1.page-title')!;
        heading.focus();

        fail(next, 'unavailable');

        expect(host().querySelector('.load-failed-retry')).withContext('the Retry, shown').not.toBeNull();
        expect(document.activeElement).withContext('focus, once the change failed').toBe(heading);
      });
    });
  });

  describe('under the dashboard', () => {
    beforeEach(() => {
      line(BUDGETS, failingListener<unknown>([createBudget({ id: 'books', name: 'Books' })]));
    });

    const page = (): DashboardComponent => fixture.componentInstance as DashboardComponent;

    /** Writes the account's arrangement of the cards, as the editor would. */
    function arrange(order: DashboardCardId[], hidden: DashboardCardId[] = []): void {
      const auth = TestBed.inject(AuthService) as unknown as MockAuthService;
      const user = auth.currentUser()!;
      auth.currentUser.set({ ...user, preferences: { ...user.preferences, dashboardLayout: { order, hidden } } });
    }

    const hide = (card: DashboardCardId): void => arrange([...DASHBOARD_CARD_IDS], [card]);

    /**
     * Ends `listener` as a client that shut down ends one: FirestoreService
     * marks the client gone before the listener ends `aborted`.
     */
    function shutDown(listener: FailingListener<unknown>): void {
      TestBed.inject(ClientGoneService).mark();
      fail(listener, 'aborted');
    }

    /** The page's words but Budget Progress's, whose own read draws a spent of its own. */
    function wordsOutsideBudgets(): string {
      const page = host().cloneNode(true) as HTMLElement;
      page.querySelector('app-budget-progress')?.remove();
      return page.textContent ?? '';
    }

    function expectTotals(): void {
      expect(host().querySelector('app-financial-summary')?.textContent).withContext('the totals').toContain('$42.50');
      expect(host().querySelector('app-spending-chart')).withContext('the spending chart').not.toBeNull();
      expect(host().querySelector('app-ai-summary')).withContext('the summary of the period').not.toBeNull();
      expect(host().querySelector('app-load-failed')).withContext('the failed state').toBeNull();
    }

    function expectFailedPeriod(): void {
      expect(host().querySelector('app-load-failed [role="alert"]')?.textContent?.trim())
        .withContext('the sentence, as an alert')
        .toBe(say('dashboard.loadFailed'));
      expect(host().querySelector('app-loading-spinner')).withContext('the spinner').toBeNull();
      expect(host().querySelector('app-financial-summary')).withContext('the totals').toBeNull();
      expect(host().querySelector('app-stat-card')).withContext('a total').toBeNull();
      expect(host().textContent).withContext('the page').not.toContain(say('dashboard.vsPreviousPeriod'));
      expect(wordsOutsideBudgets()).withContext('the page, Budget Progress aside').not.toContain('$0.00');
      expect(host().querySelector('app-spending-chart')).withContext('the spending chart').toBeNull();
      expect(host().querySelector('app-ai-summary')).withContext('the summary of the period').toBeNull();
      expect(host().querySelector('app-page-header')).withContext('the header').not.toBeNull();
      expect(host().querySelector('app-period-selector')).withContext('the period selector').not.toBeNull();
      expect(host().querySelector('app-recent-transactions')).withContext('Recent Transactions').not.toBeNull();
      expect(host().querySelector('app-budget-progress')?.textContent).withContext('Budget Progress').toContain('Books');
    }

    const found = (selector: string): HTMLElement => {
      const element = host().querySelector<HTMLElement>(selector);
      expect(element).withContext(selector).not.toBeNull();
      return element!;
    };

    /** Mounts the page with the read failed, and hands back the listener its Retry opens. */
    async function failedThenHeld(read: string): Promise<FailingListener<unknown>> {
      const first = line(read);
      mount(DashboardComponent);
      fail(first, 'unavailable');
      await landed();
      return line(read);
    }

    /** The dashboard, mounted over `read` failed, as holdsFocusOnItsHeading takes a surface. */
    const onTheDashboard = (read: () => string): Pick<HeldRetry, 'failedThenHeld' | 'root' | 'settle'> => ({
      failedThenHeld: () => failedThenHeld(read()),
      root: host,
      settle,
    });

    it("says the period's figures could not be loaded where the totals stood, with no zero, and keeps the cards that read for themselves", () => {
      const period = line(thisMonth());
      mount(DashboardComponent);
      expect(host().querySelector('app-loading-spinner')).withContext('the spinner, while the read is out').not.toBeNull();

      fail(period, 'unavailable');

      expectFailedPeriod();
    });

    for (const code of ['aborted', 'permission-denied']) {
      it(`says nothing of a failure when the period's listener ends ${code} before it answers`, () => {
        const period = line(thisMonth());
        mount(DashboardComponent);

        fail(period, code);

        expect(host().querySelector('app-load-failed')).withContext('the failed state').toBeNull();
        expect(host().querySelector('app-loading-spinner')).withContext('the spinner').toBeNull();
      });
    }

    it("keeps the period's totals when its listener is unavailable after it answered", () => {
      const period = line(thisMonth(), failingListener<unknown>(lunch()));
      mount(DashboardComponent);
      expectTotals();

      fail(period, 'unavailable');

      expectTotals();
    });

    it("shows the failed state, not the period left's totals, when the next period's read is unavailable before it answers", () => {
      line(thisMonth(), failingListener<unknown>(lunch()));
      mount(DashboardComponent);
      expectTotals();
      const next = line(lastMonth());

      choosePeriod('lastMonth');
      fail(next, 'unavailable');

      expectFailedPeriod();
      expect(host().textContent).withContext('the totals of the period left').not.toContain('$42.50');
    });

    it('opens a second period listener on Retry, shows the totals and hands focus to the chosen period', () => {
      const first = line(thisMonth());
      mount(DashboardComponent);
      fail(first, 'unavailable');
      const second = line(thisMonth());
      const asked = listeners(thisMonth());

      press('.load-failed-retry');

      expect(listeners(thisMonth())).withContext('listeners asked for').toBe(asked + 1);
      expect(host().querySelector('app-load-failed')).withContext('the failed state').toBeNull();
      expect(host().querySelector('app-stat-card')).withContext('a total, while the retried read is out').toBeNull();

      second.emit(lunch());
      settle();

      expectTotals();
      const landing = host().querySelector<HTMLElement>('app-period-selector .mat-button-toggle-checked button');
      expect(landing).withContext('the chosen period').not.toBeNull();
      expect(document.activeElement).withContext('focus').toBe(landing);
    });

    it('hands focus back to Retry when the retried read fails again', () => {
      const first = line(thisMonth());
      mount(DashboardComponent);
      fail(first, 'unavailable');
      const second = line(thisMonth());

      press('.load-failed-retry');
      fail(second, 'unavailable');

      const again = host().querySelector<HTMLElement>('.load-failed-retry');
      expect(again).withContext('the Retry, shown again').not.toBeNull();
      expect(document.activeElement).withContext('focus').toBe(again);
    });

    describe('with several of its reads stopped at once (#675)', () => {
      const BILLS_RETRY = 'app-upcoming-bills .load-failed-retry';
      const rent = (): unknown[] => [createRecurring({ id: 'rent', name: 'Rent' })];

      /** Mounts the page with each of `reads` failed before it answered. */
      function mountFailed(...reads: string[]): void {
        queued.delete(BUDGETS);
        const first = reads.map(read => line(read));
        mount(DashboardComponent);
        first.forEach(listener => fail(listener, 'unavailable'));
      }

      it("opens every failed read and the stale one on a card's Retry, the period's under its failed state, with focus held on the card's heading and landed on its first row", () => {
        mountFailed(RULES, BUDGETS, GOALS, NEWEST, thisMonth());
        const kept = staleElsewhere();
        const reads = [RULES, BUDGETS, GOALS, NEWEST, thisMonth()];
        const asked = reads.map(read => listeners(read));
        const [bills, , , , period] = reads.map(read => line(read));

        press(BILLS_RETRY);

        reads.forEach((read, index) =>
          expect(listeners(read)).withContext(`listeners asked for, of ${read}`).toBe(asked[index] + 1)
        );
        expect(kept.listeners()).withContext('listeners on the stale read').toBe(2);
        expect(document.activeElement).withContext('focus, while the reads are out').toBe(found('app-upcoming-bills h2'));
        expect(host().querySelector('.period-load-failed')).withContext("the period's failed state, while its read is out").not.toBeNull();
        expect(host().querySelector('.refetch-bar')).withContext('the bar that says a read is out').not.toBeNull();

        bills.emit(rent());
        settle();
        expect(document.activeElement).withContext('focus, once the bills answered').toBe(found('app-upcoming-bills .bill-row'));

        period.emit(lunch());
        settle();
        expectTotalsDrawn();
        expect(document.activeElement).withContext('focus, once the period answered').toBe(found('app-upcoming-bills .bill-row'));
      });

      function expectTotalsDrawn(): void {
        expect(host().querySelector('.period-load-failed')).withContext("the period's failed state").toBeNull();
        expect(host().querySelector('.refetch-bar')).withContext('the bar that says a read is out').toBeNull();
        expect(host().querySelector('app-financial-summary')?.textContent).withContext('the totals').toContain('$42.50');
      }

      it("keeps the period's failed state and its Retry when a card's Retry reopened that read and it failed again", () => {
        mountFailed(RULES, thisMonth());
        const bills = line(RULES);
        const period = line(thisMonth());

        press(BILLS_RETRY);
        fail(period, 'unavailable');

        expect(host().querySelector('.period-load-failed .load-failed-retry')).withContext("the period's Retry").not.toBeNull();
        expect(host().querySelector('.refetch-bar')).withContext('the bar that says a read is out').toBeNull();
        expect(document.activeElement).withContext('focus').toBe(found('app-upcoming-bills h2'));
        bills.emit(rent());
        settle();
        expect(document.activeElement).withContext('focus, once the bills answered').toBe(found('app-upcoming-bills .bill-row'));
      });

      it("hands focus from the period's Retry to the chosen period, without leaving where the reader is, when the read a card's Retry reopened answers under it", () => {
        mountFailed(RULES, thisMonth());
        const kept = document.createElement('div');
        kept.style.cssText = 'height: 400px; overflow-y: auto; position: fixed; inset: 0 0 auto 0';
        const page = host();
        page.replaceWith(kept);
        kept.append(page);
        try {
          line(RULES);
          const period = line(thisMonth());
          press(BILLS_RETRY);
          const retry = found('.period-load-failed .load-failed-retry');
          retry.focus();
          retry.scrollIntoView({ block: 'start' });
          const chosen = found('app-period-selector .mat-button-toggle-checked button');
          const focused = spyOn(chosen, 'focus').and.callThrough();
          expect(chosen.getBoundingClientRect().bottom).withContext('the chosen period, above the scroll port').toBeLessThanOrEqual(0);

          period.emit(lunch());
          settle();

          expect(retry.isConnected).withContext("the period's Retry, still drawn").toBeFalse();
          expect(document.activeElement).withContext('focus').toBe(chosen);
          expect(focused.calls.mostRecent().args).withContext("the chosen period's focus").toEqual([{ preventScroll: true }]);
        } finally {
          kept.replaceWith(page);
        }
      });

      it("leaves focus on the period's Retry when the read a card's Retry reopened fails again under it", () => {
        mountFailed(RULES, thisMonth());
        line(RULES);
        const period = line(thisMonth());
        press(BILLS_RETRY);
        const retry = found('.period-load-failed .load-failed-retry');
        retry.focus();
        const heading = spyOn(found('h1.page-title'), 'focus').and.callThrough();

        fail(period, 'unavailable');

        expect(document.activeElement).withContext('focus').toBe(retry);
        expect(heading).withContext("the page's heading").not.toHaveBeenCalled();
      });

      it("hands focus from the period's Retry to the chosen period when the read reopened under it is refused, which takes the failed state away", () => {
        mountFailed(RULES, thisMonth());
        line(RULES);
        const period = line(thisMonth());
        press(BILLS_RETRY);
        found('.period-load-failed .load-failed-retry').focus();

        fail(period, 'permission-denied');

        expect(document.activeElement).withContext('focus').toBe(found('app-period-selector .mat-button-toggle-checked button'));
      });

      it("opens each failed read once on the shell's Refresh, the period before with its period, and moves no focus", () => {
        mountFailed(RULES, BUDGETS, GOALS, NEWEST, lastMonth(), thisMonth());
        const reads = [RULES, BUDGETS, GOALS, NEWEST, lastMonth(), thisMonth()];
        const asked = reads.map(read => listeners(read));
        const again = reads.map(read => line(read));
        (document.activeElement as HTMLElement | null)?.blur();

        pressRefresh();
        settle();

        reads.forEach((read, index) =>
          expect(listeners(read)).withContext(`listeners asked for, of ${read}`).toBe(asked[index] + 1)
        );
        again[0].emit(rent());
        again[5].emit(lunch());
        settle();
        expectTotalsDrawn();
        expect(document.activeElement).withContext('focus').toBe(document.body);
      });

      it("opens the period before once on the shell's Refresh, with its failed period, though it is asked first", () => {
        mountFailed(lastMonth(), thisMonth());
        reverseRegistered();
        const asked = [lastMonth(), thisMonth()].map(read => listeners(read));

        pressRefresh();

        expect(listeners(thisMonth())).withContext('period listeners asked for').toBe(asked[1] + 1);
        expect(listeners(lastMonth())).withContext('listeners asked for, of the period before').toBe(asked[0] + 1);
      });

      it("opens the period before alone on the shell's Refresh when it alone failed, and says so again when it is refused", () => {
        line(thisMonth(), failingListener<unknown>(lunch()));
        mountFailed(lastMonth());
        const again = line(lastMonth());
        const asked = listeners(thisMonth());

        pressRefresh();
        settle();
        expect(host().querySelector('.previous-period-failed')).withContext('the line, while the read is out').toBeNull();
        fail(again, 'permission-denied');

        expect(host().querySelector('.previous-period-failed .load-failed-retry')).withContext('its Retry').not.toBeNull();
        expect(listeners(thisMonth())).withContext('period listeners asked for').toBe(asked);
      });
    });

    describe("on the period's own Retry", () => {
      holdsFocusOnItsHeading({
        ...onTheDashboard(() => thisMonth()),
        retry: '.period-load-failed .load-failed-retry',
        hold: 'h1.page-title',
        farLanding: true,
        answer: lunch,
        landing: 'app-period-selector .mat-button-toggle-checked button',
      });

      const LAST_MONTH = 'app-period-selector mat-button-toggle[value="lastMonth"] button';
      const CHOSEN = 'app-period-selector .mat-button-toggle-checked button';

      /** Changes the period by a tap that takes no focus, as in a browser that focuses no tapped button. */
      function tapLastMonth(): void {
        found(LAST_MONTH).click();
        settle();
      }

      /** The period's first read failed, its Retry pressed with focus on it, and the retried read left out. */
      async function retriedAndOut(): Promise<FailingListener<unknown>> {
        const retried = await failedThenHeld(thisMonth());
        press('.period-load-failed .load-failed-retry');
        expect(document.activeElement).withContext('focus, while the retried read is out').toBe(found('h1.page-title'));
        return retried;
      }

      it('hands focus on from its heading once the read that replaced the retried one answers', async () => {
        await retriedAndOut();
        const replacing = line(lastMonth());

        tapLastMonth();
        expect(document.activeElement).withContext('focus, while the replacing read is out').toBe(found('h1.page-title'));
        replacing.emit(lunch());
        settle();

        expect(document.activeElement).withContext('focus, once the replacing read answered').toBe(found(CHOSEN));
        expect(found(CHOSEN)).withContext('the chosen period').toBe(found(LAST_MONTH));
      });

      it('hands focus from its heading to Retry when the read that replaced the retried one fails', async () => {
        await retriedAndOut();
        const replacing = line(lastMonth());

        tapLastMonth();
        fail(replacing, 'unavailable');

        expect(document.activeElement).withContext('focus').toBe(found('.period-load-failed .load-failed-retry'));
      });

      it('leaves focus the reader put on its heading while the replacing read was out', async () => {
        await retriedAndOut();
        const replacing = line(lastMonth());
        choosePeriod('lastMonth');
        found('h1.page-title').focus();

        replacing.emit(lunch());
        settle();

        expect(document.activeElement).withContext('focus').toBe(found('h1.page-title'));
      });

      it('owes no landing to a period change that follows a retried read which answered', async () => {
        const retried = await retriedAndOut();
        retried.emit(lunch());
        settle();
        (document.activeElement as HTMLElement | null)?.blur();
        const replacing = line(lastMonth());

        tapLastMonth();
        replacing.emit(lunch());
        settle();

        expect(document.activeElement)
          .withContext('focus, still on the document, where an owed landing would have taken it')
          .toBe(document.body);
      });

      it("owes no landing to a period change that follows the comparison's Retry, once its read answered", async () => {
        line(thisMonth(), failingListener<unknown>(lunch()));
        const compared = await failedThenHeld(lastMonth());
        press('.previous-period-failed .load-failed-retry');
        compared.emit(lunch());
        settle();
        expect(document.activeElement).withContext("focus, once the comparison's read answered").toBe(found(CHOSEN));
        (document.activeElement as HTMLElement).blur();
        const replacing = line(lastMonth());

        tapLastMonth();
        replacing.emit(lunch());
        settle();

        expect(document.activeElement)
          .withContext('focus, still on the document, where an owed landing would have taken it')
          .toBe(document.body);
      });

      for (const ends of ['answers', 'fails'] as const) {
        it(`takes over the comparison's landing when a period change replaces its retried read, and the new period's read ${ends}`, () => {
          line(thisMonth(), failingListener<unknown>(lunch()));
          const before = line(lastMonth());
          mount(DashboardComponent);
          fail(before, 'unavailable');
          line(lastMonth());
          press('.previous-period-failed .load-failed-retry');
          expect(document.activeElement).withContext("focus, while the comparison's read is out").toBe(found('h1.page-title'));
          const replacing = line(lastMonth());

          tapLastMonth();
          expect(document.activeElement).withContext('focus, while the replacing read is out').toBe(found('h1.page-title'));
          if (ends === 'answers') {
            replacing.emit(lunch());
            settle();
          } else {
            fail(replacing, 'unavailable');
          }

          expect(document.activeElement)
            .withContext('focus, once it landed')
            .toBe(found(ends === 'answers' ? CHOSEN : '.period-load-failed .load-failed-retry'));
        });
      }

      it("keeps the comparison's landing owed when the period's read, owed one of its own, lands first, so a further period change takes it over", () => {
        const now = new Date();
        const twoMonthsAgo = windowFrom(monthWindow({ year: now.getFullYear(), month: now.getMonth() - 2 }).start);
        line(thisMonth(), failingListener<unknown>(lunch()));
        const before = line(lastMonth());
        mount(DashboardComponent);
        fail(before, 'unavailable');
        line(lastMonth());
        press('.previous-period-failed .load-failed-retry');
        const replacing = line(lastMonth());
        const compared = line(twoMonthsAgo);
        tapLastMonth();
        fail(compared, 'unavailable');
        line(twoMonthsAgo);
        press('.previous-period-failed .load-failed-retry');
        expect(document.activeElement).withContext('focus, while both reads are out').toBe(found('h1.page-title'));
        replacing.emit(lunch());
        settle();
        expect(document.activeElement).withContext("focus, held for the comparison's read, once the period's answered").toBe(found('h1.page-title'));
        const last = line(thisMonth());

        found('app-period-selector mat-button-toggle[value="thisMonth"] button').click();
        settle();
        last.emit(lunch());
        settle();

        expect(document.activeElement).withContext("focus, once the last period's read answered").toBe(found(CHOSEN));
      });

      it("hands focus on from its own hold when it is pressed while the comparison's retried read is still out", () => {
        const now = new Date();
        const twoMonthsAgo = windowFrom(monthWindow({ year: now.getFullYear(), month: now.getMonth() - 2 }).start);
        line(thisMonth(), failingListener<unknown>(lunch()));
        mount(DashboardComponent);
        const changed = line(lastMonth());
        const before = line(twoMonthsAgo);
        choosePeriod('lastMonth');
        fail(before, 'unavailable');
        line(twoMonthsAgo);
        press('.previous-period-failed .load-failed-retry');
        expect(listeners(twoMonthsAgo)).withContext('reads of the period before, one out again').toBe(2);
        fail(changed, 'unavailable');
        const retried = line(lastMonth());

        press('.period-load-failed .load-failed-retry');
        expect(document.activeElement).withContext("focus, while the period's read is out").toBe(found('h1.page-title'));
        retried.emit(lunch());
        settle();

        expect(document.activeElement).withContext("focus, once the period's read answered").toBe(found(CHOSEN));
      });
    });

    describe('in its comparison with the period before (#675)', () => {
      const LINE = '.previous-period-failed';
      const RETRY = `${LINE} .load-failed-retry`;
      const sentence = (): string | undefined => host().querySelector(`${LINE} [role="alert"]`)?.textContent?.trim();
      const compared = (): boolean => (host().querySelector('app-financial-summary')?.textContent ?? '').includes(say('dashboard.vsPreviousPeriod'));
      const supper = (): unknown[] => [
        createTransaction({
          id: 'supper',
          amount: 40,
          date: Timestamp.fromDate(new Date(new Date().getFullYear(), new Date().getMonth() - 1, 15)),
        }),
      ];

      beforeEach(() => {
        line(thisMonth(), failingListener<unknown>(lunch()));
      });

      it('says the period before could not be loaded, under the totals it leaves standing, with a Retry', () => {
        const before = line(lastMonth());
        mount(DashboardComponent);
        expect(host().querySelector(LINE)).withContext('the line, while the read is out').toBeNull();

        fail(before, 'unavailable');

        expect(sentence()).withContext('the sentence, as an alert').toBe(say('dashboard.previousPeriodLoadFailed'));
        expect(host().querySelector(RETRY)?.textContent).withContext('the button').toContain(say('common.retry'));
        expect(host().querySelector('app-financial-summary')?.textContent).withContext('the totals').toContain('$42.50');
        expect(compared()).withContext('a comparison drawn').toBeFalse();
        const order = host().querySelector('app-financial-summary')!.compareDocumentPosition(host().querySelector(LINE)!);
        expect(order & Node.DOCUMENT_POSITION_FOLLOWING).withContext('the line, after the totals').toBeTruthy();
      });

      for (const code of ['aborted', 'permission-denied']) {
        it(`says nothing when the first read of the period before stops with ${code}, which is no failure`, () => {
          const before = line(lastMonth());
          mount(DashboardComponent);

          fail(before, code);

          expect(host().querySelector(LINE)).toBeNull();
        });
      }

      it('says nothing of a read that stops after it answered, and keeps the comparison', () => {
        const before = line(lastMonth());
        mount(DashboardComponent);
        before.emit(supper());
        settle();
        expect(compared()).withContext('the comparison, once answered').toBeTrue();

        fail(before, 'permission-denied');

        expect(host().querySelector(LINE)).toBeNull();
        expect(compared()).withContext('the comparison, after the stop').toBeTrue();
      });

      it('takes the line away while its Retry is out, and draws the comparison once that answers', async () => {
        const second = await failedThenHeld(lastMonth());

        press(RETRY);

        expect(listeners(lastMonth())).withContext('reads of the period before').toBe(2);
        expect(host().querySelector(LINE)).withContext('the line, while the read is out').toBeNull();

        second.emit(supper());
        settle();

        expect(host().querySelector(LINE)).withContext('the line, once answered').toBeNull();
        expect(compared()).withContext('the comparison').toBeTrue();
      });

      for (const code of ['unavailable', 'permission-denied']) {
        it(`stands failed again, focus back on its Retry, when the retried read stops with ${code}`, async () => {
          const second = await failedThenHeld(lastMonth());

          press(RETRY);
          fail(second, code);

          expect(sentence()).toBe(say('dashboard.previousPeriodLoadFailed'));
          expect(document.activeElement).withContext('focus').toBe(host().querySelector(RETRY));
        });
      }

      it('lets the line go with the period it was of, when another period is chosen', async () => {
        await failedThenHeld(lastMonth());
        expect(sentence()).withContext('the line, before the change').toBeDefined();

        host().querySelector<HTMLElement>('app-period-selector mat-button-toggle[value="lastMonth"] button')!.click();
        settle();

        expect(host().querySelector(LINE)).toBeNull();
      });

      describe("as the chosen period's own read fails under it", () => {
        const PERIOD_RETRY = '.period-load-failed .load-failed-retry';
        const monthBeforeLast = (): string => {
          const now = new Date();
          return windowFrom(monthWindow({ year: now.getFullYear(), month: now.getMonth() - 2 }).start);
        };

        /** Another period chosen, its comparison failed first, and the period's own read still out. */
        function comparisonFailedFirst(): FailingListener<unknown> {
          mount(DashboardComponent);
          const period = line(lastMonth());
          const before = line(monthBeforeLast());
          choosePeriod('lastMonth');
          fail(before, 'unavailable');
          expect(host().querySelector(PERIOD_RETRY)).withContext("the period's Retry, its read still out").toBeNull();
          return period;
        }

        it("hands focus from the comparison's Retry, tabbed to, to the period's", () => {
          const period = comparisonFailedFirst();
          found(RETRY).focus();

          fail(period, 'unavailable');

          expect(host().querySelector(LINE)).withContext("the comparison's line, with the totals gone").toBeNull();
          expect(document.activeElement).withContext('focus').toBe(found(PERIOD_RETRY));
        });

        it("hands focus from the comparison's Retry, landed on by a retried read that failed again, to the period's", () => {
          const period = comparisonFailedFirst();
          const again = line(monthBeforeLast());
          press(RETRY);
          fail(again, 'unavailable');
          expect(document.activeElement).withContext('focus, once the comparison failed again').toBe(found(RETRY));

          fail(period, 'unavailable');

          expect(document.activeElement).withContext('focus').toBe(found(PERIOD_RETRY));
        });

        it('leaves focus the reader holds anywhere else', () => {
          const period = comparisonFailedFirst();
          const chosen = found('app-period-selector .mat-button-toggle-checked button');
          chosen.focus();

          fail(period, 'unavailable');

          expect(document.activeElement).withContext('focus').toBe(chosen);
        });
      });

      it("reads the period before again on the period's own Retry, and stands failed again if that is refused", () => {
        const period = line(thisMonth());
        queued.set(thisMonth(), [period as LinedUp]);
        const before = line(lastMonth());
        mount(DashboardComponent);
        fail(before, 'unavailable');
        fail(period, 'unavailable');
        expect(host().querySelector(LINE)).withContext('the line, with the totals gone').toBeNull();
        line(thisMonth(), failingListener<unknown>(lunch()));
        const second = line(lastMonth());

        press('.period-load-failed .load-failed-retry');
        fail(second, 'permission-denied');

        expect(listeners(lastMonth())).withContext('reads of the period before').toBe(2);
        expect(sentence()).withContext('the line, the totals back').toBe(say('dashboard.previousPeriodLoadFailed'));
      });

      holdsFocusOnItsHeading({
        ...onTheDashboard(() => lastMonth()),
        retry: RETRY,
        hold: 'h1.page-title',
        withoutScroll: true,
        answer: supper,
        landing: 'app-period-selector .mat-button-toggle-checked button',
      });
    });

    it("stands focus on the page's heading without scrolling to it while the period's retried read is out", async () => {
      await failedThenHeld(thisMonth());
      const focus = spyOn(found('h1.page-title'), 'focus').and.callThrough();

      press('.period-load-failed .load-failed-retry');

      expect(document.activeElement).withContext('focus, while the read is out').toBe(found('h1.page-title'));
      expect(focus.calls.allArgs()).withContext("the heading's focus").toEqual([[{ preventScroll: true }]]);
    });

    it("leaves the browser to scroll to a card's heading as focus stands on it while the card's retried read is out", async () => {
      await failedThenHeld(RULES);
      const focus = spyOn(found('app-upcoming-bills h2'), 'focus').and.callThrough();

      press('app-upcoming-bills .load-failed-retry');

      expect(document.activeElement).withContext('focus, while the read is out').toBe(found('app-upcoming-bills h2'));
      expect(focus.calls.allArgs()).withContext("the heading's focus").toEqual([[]]);
    });

    for (const { card, read, heading } of [
      { card: 'app-recent-transactions', read: NEWEST, heading: 'app-recent-transactions h2' },
      { card: 'app-upcoming-bills', read: RULES, heading: 'app-upcoming-bills h2' },
      { card: 'app-budget-progress', read: BUDGETS, heading: 'app-budget-progress h2' },
    ]) {
      it(`draws the app's one focus indicator whole on the heading of ${card} while its retried read is out`, async () => {
        queued.delete(BUDGETS);
        await failedThenHeld(read);

        press(`${card} .load-failed-retry`);

        const title = found(heading);
        expect(title.matches(':focus-visible')).withContext('the heading, focused by the keyboard').toBeTrue();
        const style = getComputedStyle(title);
        const probe = document.createElement('span');
        probe.style.color = 'var(--color-primary)';
        title.appendChild(probe);
        expect(style.outlineStyle).withContext('the outline').toBe('solid');
        expect(style.outlineWidth).withContext("the outline's width").toBe('2px');
        expect(style.outlineOffset).withContext("the outline's offset").toBe('2px');
        expect(style.outlineColor).withContext("the outline's colour").toBe(getComputedStyle(probe).color);
        probe.remove();
        const reach = 4;
        const drawn = title.getBoundingClientRect();
        const clip = found(`${card} mat-card`).getBoundingClientRect();
        expect(drawn.left - reach).withContext('its left edge, in the card').toBeGreaterThanOrEqual(clip.left);
        expect(drawn.top - reach).withContext('its top edge, in the card').toBeGreaterThanOrEqual(clip.top);
        expect(drawn.right + reach).withContext('its right edge, in the card').toBeLessThanOrEqual(clip.right);
      });
    }

    describe('in a page whose scroll port is shorter than the card retried (#708)', () => {
      keepThePageWhereFound();

      const PORT = 120;
      const inside = (element: HTMLElement): boolean => {
        const box = element.getBoundingClientRect();
        const port = host().getBoundingClientRect();
        return box.top >= port.top && box.bottom <= port.bottom;
      };

      for (const { card, read, answer, landing } of [
        {
          card: 'app-recent-transactions',
          read: () => NEWEST,
          answer: () => [1, 2, 3, 4, 5].map(n => createTransaction({ id: `row-${n}`, date: Timestamp.fromDate(new Date()) })),
          landing: 'app-recent-transactions app-transaction-row .row-activate',
        },
        {
          card: 'app-upcoming-bills',
          read: () => RULES,
          answer: () => ['rent', 'water', 'power'].map(id => createRecurring({ id, name: id })),
          landing: 'app-upcoming-bills .bill-row',
        },
        {
          card: 'app-budget-progress',
          read: () => BUDGETS,
          answer: () => ['books', 'food', 'fuel'].map(id => createBudget({ id, name: id })),
          landing: 'app-budget-progress .view-all-link',
        },
      ]) {
        /** Mounts the page with the card's read failed, in the short port, its Retry scrolled to and pressed. */
        async function pressedInTheShortPort(): Promise<FailingListener<unknown>> {
          queued.delete(BUDGETS);
          const retried = await failedThenHeld(read());
          const port = host();
          port.style.display = 'block';
          port.style.height = `${PORT}px`;
          port.style.overflowY = 'auto';
          expect(found(card).getBoundingClientRect().height).withContext('the card, taller than the port').toBeGreaterThan(PORT);
          const retry = found(`${card} .load-failed-retry`);
          retry.scrollIntoView({ block: 'end' });

          press(`${card} .load-failed-retry`);

          const heading = found(`${card} h2`);
          expect(document.activeElement).withContext('focus, while the read is out').toBe(heading);
          expect(inside(heading)).withContext('the heading, whole in the port').toBeTrue();
          return retried;
        }

        it(`keeps the heading of ${card} in view under focus while its retried read is out, and lands in view once it answers`, async () => {
          const retried = await pressedInTheShortPort();

          retried.emit(answer());
          settle();

          expect(document.activeElement).withContext('focus, once the read answered').toBe(found(landing));
          expect(inView(found(landing))).withContext('the landing, in view').toBeTrue();
        });

        it(`lands on the Retry of ${card}, in view, when its retried read fails again`, async () => {
          const retried = await pressedInTheShortPort();

          fail(retried, 'unavailable');

          expect(document.activeElement).withContext('focus, once the read failed again').toBe(found(`${card} .load-failed-retry`));
          expect(inView(found(`${card} .load-failed-retry`))).withContext('the Retry, in view').toBeTrue();
        });
      }
    });

    describe('in its Recent Transactions card, which reads for itself', () => {
      const PERIOD_RETRY = '.period-load-failed .load-failed-retry';
      const CARD_RETRY = 'app-recent-transactions .load-failed-retry';
      const card = (): HTMLElement => host().querySelector<HTMLElement>('app-recent-transactions')!;
      const rows = (): number => card().querySelectorAll('app-transaction-row').length;

      function expectFailedCard(): void {
        expect(card().querySelector('app-load-failed [role="alert"]')?.textContent?.trim())
          .withContext('the sentence, as an alert')
          .toBe(say('dashboard.recentLoadFailed'));
        expect(card().querySelector('app-empty-state')).withContext('the empty state').toBeNull();
        expect(card().textContent).withContext('the card').not.toContain(say('transactions.noneYet'));
        expect(card().querySelector('h2')?.textContent?.trim())
          .withContext("the card's heading")
          .toBe(say('dashboard.recentTransactions'));
      }

      it('says the recent transactions could not be loaded, with no empty state, when its listener is unavailable before it answers', () => {
        const recent = line(NEWEST);
        mount(DashboardComponent);

        fail(recent, 'unavailable');

        expectFailedCard();
        expect(host().querySelector('.period-load-failed')).withContext("the period's failed state").toBeNull();
        expect(host().querySelector('app-financial-summary')).withContext('the totals').not.toBeNull();
      });

      for (const code of ['aborted', 'permission-denied']) {
        it(`says nothing of a failure when its listener ends ${code} before it answers`, () => {
          const recent = line(NEWEST);
          mount(DashboardComponent);

          fail(recent, code);

          expect(card().querySelector('app-load-failed')).withContext('the failed state').toBeNull();
        });
      }

      it('keeps the rows it showed when its listener is unavailable after it answered', () => {
        const recent = line(NEWEST, failingListener<unknown>(lunch()));
        mount(DashboardComponent);
        expect(rows()).withContext('rows, before the stop').toBe(1);

        fail(recent, 'unavailable');

        expect(rows()).withContext('rows, after the stop').toBe(1);
        expect(card().querySelector('app-load-failed')).withContext('the failed state').toBeNull();
      });

      it('opens a second listener on its own Retry, shows the rows and hands focus to the first of them', () => {
        const first = line(NEWEST);
        mount(DashboardComponent);
        fail(first, 'unavailable');
        const second = line(NEWEST);
        const asked = listeners(NEWEST);
        const period = listeners(thisMonth());

        press(CARD_RETRY);

        expect(listeners(NEWEST)).withContext('recent listeners asked for').toBe(asked + 1);
        expect(listeners(thisMonth())).withContext('period listeners asked for').toBe(period);
        expect(card().querySelector('app-load-failed')).withContext('the failed state').toBeNull();

        second.emit(lunch());
        settle();

        expect(rows()).withContext('rows').toBe(1);
        const landing = card().querySelector<HTMLElement>('app-transaction-row .row-activate');
        expect(landing).withContext("the first row's button").not.toBeNull();
        expect(document.activeElement).withContext('focus').toBe(landing);
      });

      it("hands focus to the empty state's button when the retried read answers with no row", () => {
        const first = line(NEWEST);
        mount(DashboardComponent);
        fail(first, 'unavailable');
        const second = line(NEWEST);

        press(CARD_RETRY);
        second.emit([]);
        settle();

        const landing = card().querySelector<HTMLElement>('app-empty-state button');
        expect(landing).withContext("the empty state's button").not.toBeNull();
        expect(document.activeElement).withContext('focus').toBe(landing);
      });

      it('hands focus back to its Retry when the retried read fails again', () => {
        const first = line(NEWEST);
        mount(DashboardComponent);
        fail(first, 'unavailable');
        const second = line(NEWEST);

        press(CARD_RETRY);
        fail(second, 'unavailable');

        expectFailedCard();
        expect(document.activeElement).withContext('focus').toBe(host().querySelector(CARD_RETRY));
      });

      holdsFocusOnItsHeading({
        ...onTheDashboard(() => NEWEST),
        retry: CARD_RETRY,
        hold: 'app-recent-transactions h2',
        answer: lunch,
        landing: 'app-recent-transactions app-transaction-row .row-activate',
      });

      it("opens the recent read again on the period's Retry when both failed, and hands focus to the chosen period, not to the card", () => {
        const period = line(thisMonth());
        const recent = line(NEWEST);
        mount(DashboardComponent);
        fail(recent, 'unavailable');
        fail(period, 'unavailable');
        expectFailedCard();
        const nextPeriod = line(thisMonth());
        const nextRecent = line(NEWEST);
        const asked = listeners(NEWEST);

        press(PERIOD_RETRY);

        expect(listeners(NEWEST)).withContext('recent listeners asked for').toBe(asked + 1);
        expect(host().querySelector('app-load-failed')).withContext('a failed state, while both reads are out').toBeNull();

        fail(nextRecent, 'unavailable');
        nextPeriod.emit(lunch());
        settle();

        expectFailedCard();
        expect(rows()).withContext('rows').toBe(0);
        const landing = host().querySelector<HTMLElement>('app-period-selector .mat-button-toggle-checked button');
        expect(document.activeElement).withContext('focus').toBe(landing);
      });

      it("leaves a recent read that answered alone on the period's Retry", () => {
        const period = line(thisMonth());
        line(NEWEST, failingListener<unknown>(lunch()));
        mount(DashboardComponent);
        fail(period, 'unavailable');
        const next = line(thisMonth());
        const asked = listeners(NEWEST);

        press(PERIOD_RETRY);
        next.emit(lunch());
        settle();

        expect(listeners(NEWEST)).withContext('recent listeners asked for').toBe(asked);
        expect(rows()).withContext('rows').toBe(1);
      });
    });

    describe('in its Upcoming Bills card (#637)', () => {
      const PERIOD_RETRY = '.period-load-failed .load-failed-retry';
      const CARD_RETRY = 'app-upcoming-bills .load-failed-retry';
      const card = (): HTMLElement => host().querySelector<HTMLElement>('app-upcoming-bills')!;
      const rows = (): number => card().querySelectorAll('.bill-row').length;
      const rent = () => [createRecurring({ id: 'rent', name: 'Rent' })];

      function expectFailedCard(words: (key: string) => string = say): void {
        expect(card().querySelector('app-load-failed [role="alert"]')?.textContent?.trim())
          .withContext('the sentence, as an alert')
          .toBe(words('dashboard.upcomingLoadFailed'));
        expect(card().querySelector('.load-failed-retry')?.textContent?.trim()).withContext('the button').toContain(words('common.retry'));
        expect(card().querySelector('app-empty-state')).withContext('the empty state').toBeNull();
        expect(card().textContent).withContext('the card').not.toContain(words('dashboard.noUpcomingBills'));
        expect(card().textContent).withContext('the card').not.toContain(words('settings.addRecurringShort'));
        expect(card().querySelector('app-loading-spinner')).withContext('the spinner').toBeNull();
      }

      function expectEmptyCard(): void {
        expect(card().querySelector('app-load-failed')).withContext('the failed state').toBeNull();
        expect(card().querySelector('app-loading-spinner')).withContext('the spinner').toBeNull();
        expect(card().textContent).withContext('the card').toContain(say('dashboard.noUpcomingBills'));
      }

      function expectReadOut(): void {
        expect(card().querySelector('app-loading-spinner')).withContext('the spinner, while the read is out').not.toBeNull();
        expect(card().querySelector('app-empty-state')).withContext('the empty state').toBeNull();
        expect(card().textContent).withContext('the card').not.toContain(say('dashboard.noUpcomingBills'));
        expect(card().querySelector('app-load-failed')).withContext('the failed state').toBeNull();
      }

      for (const locale of ['en', 'ja', 'tc'] as const) {
        it(`says in ${locale} that the upcoming bills could not be loaded, with a Retry and no empty state, when the rules listener is unavailable before it answers`, () => {
          const words = catalogTranslator(locale, { strict: true });
          spyOn(TestBed.inject(TranslationService), 't').and.callFake(words);
          const rules = line(RULES);
          mount(DashboardComponent);

          fail(rules, 'unavailable');

          expectFailedCard(words);
          expect(card().querySelector('h2')?.textContent?.trim()).withContext("the card's heading").toBe(words('dashboard.upcomingBills'));
          expect(host().querySelector('.period-load-failed')).withContext("the period's failed state").toBeNull();
        });
      }

      for (const code of ['aborted', 'permission-denied']) {
        it(`says nothing is scheduled, and nothing of a failure, when the rules listener ends ${code} before it answers`, () => {
          const rules = line(RULES);
          mount(DashboardComponent);
          expectReadOut();

          fail(rules, code);

          expectEmptyCard();
          expect(page().billsNotRead()).withContext('bills not read').toBeFalse();
        });
      }

      it('draws its spinner from the opening of its first read, and its failed state, not a standing spinner, when the rules listener is unavailable before it answers', () => {
        const rules = line(RULES);
        mount(DashboardComponent);
        expectReadOut();
        expect(card().querySelector('mat-spinner')?.getAttribute('aria-label'))
          .withContext("the spinner's name")
          .toBe(say('dashboard.loadingUpcomingBills'));

        fail(rules, 'unavailable');

        expectFailedCard();
      });

      it('says nothing is scheduled only once its first read has answered with no rule', () => {
        const rules = line(RULES);
        mount(DashboardComponent);
        expectReadOut();

        rules.emit([]);
        settle();

        expectEmptyCard();
      });

      it('keeps the rows it showed when the rules listener is unavailable after it answered', () => {
        const rules = line(RULES, failingListener<unknown>(rent()));
        mount(DashboardComponent);
        expect(rows()).withContext('rows, before the stop').toBe(1);

        fail(rules, 'unavailable');

        expect(rows()).withContext('rows, after the stop').toBe(1);
        expect(card().querySelector('app-load-failed')).withContext('the failed state').toBeNull();
        expect(page().billsNotRead()).withContext('bills not read').toBeFalse();
      });

      it('opens one new listener on its own Retry, shows a spinner and never the empty state while it is out, then the rows with focus on the first', () => {
        const first = line(RULES);
        mount(DashboardComponent);
        fail(first, 'unavailable');
        expect(page().billsNotRead()).withContext('bills not read, once failed').toBeTrue();
        const second = line(RULES);
        const asked = listeners(RULES);
        const period = listeners(thisMonth());
        const budgets = listeners(BUDGETS);

        press(CARD_RETRY);

        expect(listeners(RULES)).withContext('rules listeners asked for').toBe(asked + 1);
        expect(listeners(thisMonth())).withContext('period listeners asked for').toBe(period);
        expect(listeners(BUDGETS)).withContext('budgets listeners asked for').toBe(budgets);
        expectReadOut();
        expect(page().billsNotRead()).withContext('bills not read, while the retried read is out').toBeTrue();

        second.emit(rent());
        settle();

        expect(rows()).withContext('rows').toBe(1);
        expect(card().querySelector('app-loading-spinner')).withContext('the spinner').toBeNull();
        expect(page().billsNotRead()).withContext('bills not read, once answered').toBeFalse();
        const landing = card().querySelector<HTMLElement>('.bill-row');
        expect(document.activeElement).withContext('focus').toBe(landing);
      });

      it("hands focus to the empty state's button when the retried read answers with no rule", () => {
        const first = line(RULES);
        mount(DashboardComponent);
        fail(first, 'unavailable');
        const second = line(RULES);

        press(CARD_RETRY);
        second.emit([]);
        settle();

        expectEmptyCard();
        const landing = card().querySelector<HTMLElement>('app-empty-state button');
        expect(landing).withContext("the empty state's button").not.toBeNull();
        expect(document.activeElement).withContext('focus').toBe(landing);
      });

      it('hands focus back to its Retry when the retried read fails again', () => {
        const first = line(RULES);
        mount(DashboardComponent);
        fail(first, 'unavailable');
        const second = line(RULES);

        press(CARD_RETRY);
        fail(second, 'unavailable');

        expectFailedCard();
        expect(page().billsNotRead()).withContext('bills not read').toBeTrue();
        expect(document.activeElement).withContext('focus').toBe(host().querySelector(CARD_RETRY));
      });

      it('shows its failed state again, with its Retry and focus on it, when the retried read is refused', () => {
        const first = line(RULES);
        mount(DashboardComponent);
        fail(first, 'unavailable');
        const second = line(RULES);

        press(CARD_RETRY);
        expectReadOut();
        fail(second, 'permission-denied');

        expectFailedCard();
        expect(page().billsNotRead()).withContext('bills not read').toBeTrue();
        expect(document.activeElement).withContext('focus').toBe(host().querySelector(CARD_RETRY));
      });

      it('shows its failed state again, offering Reload page, when the retried read ends as the client shuts down', () => {
        const first = line(RULES);
        mount(DashboardComponent);
        fail(first, 'unavailable');
        const second = line(RULES);

        press(CARD_RETRY);
        expectReadOut();
        shutDown(second);

        expect(card().querySelector('app-load-failed [role="alert"]')?.textContent?.trim())
          .withContext('the sentence, as an alert')
          .toBe(say('dashboard.upcomingLoadFailed'));
        expect(card().querySelector('.load-failed-retry')?.textContent?.trim()).withContext('the button').toContain(say('common.reloadPage'));
        expect(card().querySelector('app-loading-spinner')).withContext('the spinner').toBeNull();
        expect(card().querySelector('app-empty-state')).withContext('the empty state').toBeNull();
        expect(page().billsNotRead()).withContext('bills not read').toBeTrue();
      });

      holdsFocusOnItsHeading({
        ...onTheDashboard(() => RULES),
        retry: CARD_RETRY,
        hold: 'app-upcoming-bills h2',
        answer: rent,
        landing: 'app-upcoming-bills .bill-row',
      });

      it('ends on its first row when the retried read answers as it is opened', async () => {
        const first = line(RULES);
        mount(DashboardComponent);
        fail(first, 'unavailable');
        line(RULES, failingListener<unknown>(rent()));

        press(CARD_RETRY);

        expect(rows()).withContext('rows').toBe(1);
        expect(document.activeElement).withContext('focus').toBe(found('app-upcoming-bills .bill-row'));
      });

      it('lands a bill link that waited on the failed read once Retry is answered', async () => {
        await TestBed.inject(Router).navigateByUrl('/?bill=rent');
        const first = line(RULES);
        mount(DashboardComponent);
        fail(first, 'unavailable');
        await landed();
        expectFailedCard();
        const second = line(RULES);

        press(CARD_RETRY);
        second.emit(rent());
        await landed();

        const row = card().querySelector<HTMLElement>('.bill-row[data-rule-id="rent"]');
        expect(row).withContext("the linked rule's row").not.toBeNull();
        expect(document.activeElement).withContext('focus').toBe(row);
        expect(TestBed.inject(Router).url).withContext('the page').not.toContain('budgets');
      });

      it('opens no rules listener for a hidden card, on the first load or on the period\'s Retry, and draws no failed state for it', () => {
        hide('upcoming');
        const period = line(thisMonth());
        mount(DashboardComponent);
        fail(period, 'unavailable');
        line(thisMonth());

        press(PERIOD_RETRY);

        expect(listeners(RULES)).withContext('rules listeners asked for').toBe(0);
        expect(host().querySelector('app-upcoming-bills')).withContext('the card').toBeNull();
        expect(page().billsNotRead()).withContext('bills not read').toBeFalse();
      });

      it('is no longer not read once the failed card is hidden, and opens one more rules listener, with no failed state, when it is shown again', () => {
        const first = line(RULES);
        mount(DashboardComponent);
        fail(first, 'unavailable');
        expect(page().billsNotRead()).withContext('bills not read, once failed').toBeTrue();
        const asked = listeners(RULES);

        hide('upcoming');
        settle();

        expect(page().billsNotRead()).withContext('bills not read, once hidden').toBeFalse();
        expect(listeners(RULES)).withContext('rules listeners asked for').toBe(asked);
        const second = line(RULES);

        arrange([...DASHBOARD_CARD_IDS]);
        settle();

        expect(host().querySelector('app-upcoming-bills')).withContext('the card, shown again').not.toBeNull();
        expect(listeners(RULES)).withContext('rules listeners asked for, once shown again').toBe(asked + 1);
        expect(host().querySelector('app-upcoming-bills app-load-failed'))
          .withContext('the failed state, over the read just opened')
          .toBeNull();

        second.emit([createRecurring({ id: 'rent', name: 'Rent' })]);
        settle();

        expect(listeners(RULES)).withContext('rules listeners asked for, once answered').toBe(asked + 1);
        expect(host().querySelector('app-upcoming-bills app-load-failed')).withContext('the failed state, once answered').toBeNull();
      });
    });

    describe('in its Budget Progress card (#637)', () => {
      const CARD_RETRY = 'app-budget-progress .load-failed-retry';
      const card = (): HTMLElement | null => host().querySelector<HTMLElement>('app-budget-progress');
      const books = () => [createBudget({ id: 'books', name: 'Books' })];

      beforeEach(() => queued.delete(BUDGETS));

      function expectFailedCard(words: (key: string) => string = say): void {
        expect(card()).withContext('the card').not.toBeNull();
        expect(card()!.querySelector('app-load-failed [role="alert"]')?.textContent?.trim())
          .withContext('the sentence, as an alert')
          .toBe(words('budget.loadFailed'));
        expect(card()!.querySelector('.load-failed-retry')?.textContent?.trim()).withContext('the button').toContain(words('common.retry'));
        expect(card()!.querySelector('.budget-item')).withContext('a row').toBeNull();
        expect(card()!.querySelector('app-loading-spinner')).withContext('the spinner').toBeNull();
      }

      for (const locale of ['en', 'ja', 'tc'] as const) {
        it(`keeps the card on the page and says in ${locale} that the budgets could not be loaded, with a Retry, when the budgets listener is unavailable before it answers`, () => {
          const words = catalogTranslator(locale, { strict: true });
          spyOn(TestBed.inject(TranslationService), 't').and.callFake(words);
          const budgets = line(BUDGETS);
          mount(DashboardComponent);
          expect(card()).withContext('the card, before the read answers').toBeNull();

          fail(budgets, 'unavailable');

          expectFailedCard(words);
          expect(card()!.querySelector('h2')?.textContent?.trim()).withContext("the card's heading").toBe(words('dashboard.budgetProgress'));
          expect(card()!.classList).withContext("the card's place in the grid").toContain('area-budgets');
          expect(host().querySelector('.period-load-failed')).withContext("the period's failed state").toBeNull();
        });
      }

      for (const code of ['aborted', 'permission-denied']) {
        it(`leaves the page as it stood when the budgets listener ends ${code} before it answers`, () => {
          const budgets = line(BUDGETS);
          mount(DashboardComponent);

          fail(budgets, code);

          expect(card()).withContext('the card').toBeNull();
          expect(host().querySelector('app-load-failed')).withContext('a failed state').toBeNull();
          expect(page().budgetsNotRead()).withContext('budgets not read').toBeFalse();
        });
      }

      it('shows the rows another page left held, and no failed state, when its own listener is unavailable before it answers', () => {
        TestBed.inject(BudgetService).budgets.set(books());
        const budgets = line(BUDGETS);
        mount(DashboardComponent);

        fail(budgets, 'unavailable');

        expect(card()!.textContent).withContext('the card').toContain('Books');
        expect(card()!.querySelector('app-load-failed')).withContext('the failed state').toBeNull();
        expect(card()!.querySelector('app-loading-spinner')).withContext('the spinner').toBeNull();
        expect(page().budgetsNotRead()).withContext('budgets not read').toBeFalse();
      });

      it('keeps the rows it showed when the budgets listener is unavailable after it answered', () => {
        const budgets = line(BUDGETS, failingListener<unknown>(books()));
        mount(DashboardComponent);

        fail(budgets, 'unavailable');

        expect(card()!.textContent).withContext('the card').toContain('Books');
        expect(card()!.querySelector('app-load-failed')).withContext('the failed state').toBeNull();
      });

      it('opens one new listener on its own Retry, keeps its place under a spinner while it is out, then shows the rows with focus on Manage', () => {
        const first = line(BUDGETS);
        mount(DashboardComponent);
        fail(first, 'unavailable');
        expect(page().budgetsNotRead()).withContext('budgets not read, once failed').toBeTrue();
        const second = line(BUDGETS);
        const asked = listeners(BUDGETS);
        const rules = listeners(RULES);
        const period = listeners(thisMonth());

        press(CARD_RETRY);

        expect(listeners(BUDGETS)).withContext('budgets listeners asked for').toBe(asked + 1);
        expect(listeners(RULES)).withContext('rules listeners asked for').toBe(rules);
        expect(listeners(thisMonth())).withContext('period listeners asked for').toBe(period);
        expect(card()).withContext('the card, while the retried read is out').not.toBeNull();
        expect(card()!.classList).withContext("the card's place in the grid").toContain('area-budgets');
        expect(card()!.querySelector('app-loading-spinner')).withContext('the spinner').not.toBeNull();
        expect(card()!.querySelector('app-load-failed')).withContext('the failed state').toBeNull();
        expect(page().budgetsNotRead()).withContext('budgets not read, while the retried read is out').toBeTrue();

        second.emit(books());
        settle();

        expect(card()!.textContent).withContext('the card').toContain('Books');
        expect(card()!.querySelector('app-loading-spinner')).withContext('the spinner').toBeNull();
        expect(page().budgetsNotRead()).withContext('budgets not read, once answered').toBeFalse();
        const landing = card()!.querySelector<HTMLElement>('.view-all-link');
        expect(landing).withContext('Manage').not.toBeNull();
        expect(document.activeElement).withContext('focus').toBe(landing);
      });

      it('hands focus back to its Retry when the retried read fails again', () => {
        const first = line(BUDGETS);
        mount(DashboardComponent);
        fail(first, 'unavailable');
        const second = line(BUDGETS);

        press(CARD_RETRY);
        fail(second, 'unavailable');

        expectFailedCard();
        expect(document.activeElement).withContext('focus').toBe(host().querySelector(CARD_RETRY));
      });

      it('shows its failed state again, with its Retry and focus on it, when the retried read is refused', () => {
        const first = line(BUDGETS);
        mount(DashboardComponent);
        fail(first, 'unavailable');
        const second = line(BUDGETS);

        press(CARD_RETRY);
        expect(card()!.querySelector('app-loading-spinner')).withContext('the spinner, while the retried read is out').not.toBeNull();
        fail(second, 'permission-denied');

        expectFailedCard();
        expect(page().budgetsNotRead()).withContext('budgets not read').toBeTrue();
        expect(document.activeElement).withContext('focus').toBe(host().querySelector(CARD_RETRY));
      });

      it('shows its failed state again, offering Reload page, when the retried read ends as the client shuts down', () => {
        const first = line(BUDGETS);
        mount(DashboardComponent);
        fail(first, 'unavailable');
        const second = line(BUDGETS);

        press(CARD_RETRY);
        shutDown(second);

        expect(card()!.querySelector('app-load-failed [role="alert"]')?.textContent?.trim())
          .withContext('the sentence, as an alert')
          .toBe(say('budget.loadFailed'));
        expect(card()!.querySelector('.load-failed-retry')?.textContent?.trim()).withContext('the button').toContain(say('common.reloadPage'));
        expect(card()!.querySelector('app-loading-spinner')).withContext('the spinner').toBeNull();
        expect(page().budgetsNotRead()).withContext('budgets not read').toBeTrue();
      });

      holdsFocusOnItsHeading({
        ...onTheDashboard(() => BUDGETS),
        retry: CARD_RETRY,
        hold: 'app-budget-progress h2',
        answer: books,
        landing: 'app-budget-progress .view-all-link',
      });

      it('removes the card when the retried read answers with no budget, and hands focus to Customize when no card with a menu follows', () => {
        const first = line(BUDGETS);
        mount(DashboardComponent);
        fail(first, 'unavailable');
        const second = line(BUDGETS);

        press(CARD_RETRY);
        second.emit([]);
        settle();

        expect(card()).withContext('the card').toBeNull();
        expect(page().budgetsNotRead()).withContext('budgets not read').toBeFalse();
        const landing = host().querySelector<HTMLElement>('.customize-link');
        expect(landing).withContext('Customize').not.toBeNull();
        expect(document.activeElement).withContext('focus').toBe(landing);
      });

      it("removes the card when the retried read answers with no budget, and hands focus to the next card's menu", () => {
        arrange(['budgets', 'recent', 'upcoming', 'chart', 'insights']);
        const first = line(BUDGETS);
        mount(DashboardComponent);
        fail(first, 'unavailable');
        const second = line(BUDGETS);

        press(CARD_RETRY);
        second.emit([]);
        settle();

        expect(card()).withContext('the card').toBeNull();
        const landing = host().querySelector<HTMLElement>('.area-recent .card-menu-trigger');
        expect(landing).withContext("the next card's menu").not.toBeNull();
        expect(document.activeElement).withContext('focus').toBe(landing);
      });

      it('draws no failed state for a hidden card', () => {
        hide('budgets');
        const budgets = line(BUDGETS);
        mount(DashboardComponent);

        fail(budgets, 'unavailable');

        expect(card()).withContext('the card').toBeNull();
        expect(host().querySelector('app-load-failed')).withContext('a failed state').toBeNull();
      });
    });

    describe("on the period's Retry (#637)", () => {
      const PERIOD_RETRY = '.period-load-failed .load-failed-retry';
      const bills = (): HTMLElement => host().querySelector<HTMLElement>('app-upcoming-bills')!;
      const progress = (): HTMLElement | null => host().querySelector<HTMLElement>('app-budget-progress');

      beforeEach(() => queued.delete(BUDGETS));

      it('opens the bills, budgets and goals reads again when each failed, and hands focus to the chosen period, not to a card', () => {
        const period = line(thisMonth());
        const rules = line(RULES);
        const budgets = line(BUDGETS);
        const goals = line(GOALS);
        mount(DashboardComponent);
        fail(rules, 'unavailable');
        fail(budgets, 'unavailable');
        fail(goals, 'unavailable');
        fail(period, 'unavailable');
        expect(page().goalsNotRead()).withContext('goals not read, once failed').toBeTrue();
        const nextPeriod = line(thisMonth());
        const nextRules = line(RULES);
        const nextBudgets = line(BUDGETS);
        const nextGoals = line(GOALS);
        const asked = { rules: listeners(RULES), budgets: listeners(BUDGETS), goals: listeners(GOALS) };

        press(PERIOD_RETRY);

        expect(listeners(RULES)).withContext('rules listeners asked for').toBe(asked.rules + 1);
        expect(listeners(BUDGETS)).withContext('budgets listeners asked for').toBe(asked.budgets + 1);
        expect(listeners(GOALS)).withContext('goals listeners asked for').toBe(asked.goals + 1);
        expect(page().billsNotRead()).withContext('bills not read, while the reads are out').toBeTrue();
        expect(page().budgetsNotRead()).withContext('budgets not read, while the reads are out').toBeTrue();
        expect(page().goalsNotRead()).withContext('goals not read, while the reads are out').toBeTrue();

        nextPeriod.emit(lunch());
        settle();

        expect(bills().querySelector('app-loading-spinner')).withContext("the bills' spinner").not.toBeNull();
        expect(progress()?.querySelector('app-loading-spinner')).withContext("the budgets' spinner").not.toBeNull();
        expect(host().querySelector('app-load-failed')).withContext('a failed state').toBeNull();

        nextRules.emit([createRecurring({ id: 'rent', name: 'Rent' })]);
        nextBudgets.emit([createBudget({ id: 'books', name: 'Books' })]);
        nextGoals.emit([goal]);
        settle();

        expect(bills().querySelectorAll('.bill-row').length).withContext('bill rows').toBe(1);
        expect(progress()!.textContent).withContext('Budget Progress').toContain('Books');
        expect(page().billsNotRead()).withContext('bills not read').toBeFalse();
        expect(page().budgetsNotRead()).withContext('budgets not read').toBeFalse();
        expect(page().goalsNotRead()).withContext('goals not read').toBeFalse();
        const landing = host().querySelector<HTMLElement>('app-period-selector .mat-button-toggle-checked button');
        expect(document.activeElement).withContext('focus').toBe(landing);
      });

      it('leaves the bills, budgets and goals reads that answered alone', () => {
        const period = line(thisMonth());
        line(BUDGETS, failingListener<unknown>([createBudget({ id: 'books', name: 'Books' })]));
        mount(DashboardComponent);
        fail(period, 'unavailable');
        const next = line(thisMonth());
        const asked = { rules: listeners(RULES), budgets: listeners(BUDGETS), goals: listeners(GOALS) };

        press(PERIOD_RETRY);
        next.emit(lunch());
        settle();

        expect(listeners(RULES)).withContext('rules listeners asked for').toBe(asked.rules);
        expect(listeners(BUDGETS)).withContext('budgets listeners asked for').toBe(asked.budgets);
        expect(listeners(GOALS)).withContext('goals listeners asked for').toBe(asked.goals);
      });

      it('leaves each card its failed state and its Retry when the reads the period\'s Retry reopened are refused', () => {
        const period = line(thisMonth());
        const rules = line(RULES);
        const budgets = line(BUDGETS);
        const goals = line(GOALS);
        mount(DashboardComponent);
        fail(rules, 'unavailable');
        fail(budgets, 'unavailable');
        fail(goals, 'unavailable');
        fail(period, 'unavailable');
        const nextPeriod = line(thisMonth());
        const nextRules = line(RULES);
        const nextBudgets = line(BUDGETS);
        const nextGoals = line(GOALS);

        press(PERIOD_RETRY);
        fail(nextRules, 'permission-denied');
        fail(nextBudgets, 'permission-denied');
        fail(nextGoals, 'permission-denied');
        nextPeriod.emit(lunch());
        settle();

        expect(bills().querySelector('.load-failed-retry')).withContext("the bills' Retry").not.toBeNull();
        expect(bills().textContent).withContext('Upcoming Bills').not.toContain(say('dashboard.noUpcomingBills'));
        expect(progress()?.querySelector('.load-failed-retry')).withContext("the budgets' Retry").not.toBeNull();
        expect(page().goalsNotRead()).withContext('goals not read').toBeTrue();
        expect(page().goalsReadFailed()).withContext('goals read failed').toBeTrue();
        const asked = { rules: listeners(RULES), budgets: listeners(BUDGETS), goals: listeners(GOALS) };
        line(thisMonth(), failingListener<unknown>(lunch()));

        page().retryPeriod();
        settle();

        expect(listeners(RULES)).withContext('rules listeners asked for').toBe(asked.rules + 1);
        expect(listeners(BUDGETS)).withContext('budgets listeners asked for').toBe(asked.budgets + 1);
        expect(listeners(GOALS)).withContext('goals listeners asked for').toBe(asked.goals + 1);
      });
    });

    describe('in what it tells the weekly recap (#637)', () => {
      const recapLine = (selector: string): HTMLElement | null =>
        host().querySelector<HTMLElement>(`app-weekly-recap ${selector}`);

      beforeEach(() => {
        queued.delete(BUDGETS);
        const recap = TestBed.inject(WeeklyRecapService) as unknown as {
          visible: WritableSignal<boolean>;
          figures: WritableSignal<unknown>;
          window: WritableSignal<unknown>;
        };
        const now = new Date();
        recap.window.set({ start: new Date(now.getFullYear(), now.getMonth(), 1), end: now });
        recap.figures.set({ spend: 320, income: 1000, count: 12, previousSpend: 400, spendDelta: -0.2, topCategories: [] });
        recap.visible.set(true);
      });

      it('leaves the bills line out while the rules read is not read, a held Retry included, and brings it back once it answers', () => {
        const first = line(RULES);
        mount(DashboardComponent);
        expect(recapLine('.recap-bills')).withContext('the bills line, before the first answer').toBeNull();

        fail(first, 'unavailable');

        expect(recapLine('.recap-bills')).withContext('the bills line, once failed').toBeNull();
        expect(recapLine('.recap-budgets')).withContext('the budgets line, once the bills failed').not.toBeNull();
        const second = line(RULES);

        press('app-upcoming-bills .load-failed-retry');

        expect(recapLine('.recap-bills')).withContext('the bills line, while the retried read is out').toBeNull();

        second.emit([createRecurring({ id: 'rent', name: 'Rent' })]);
        settle();

        expect(recapLine('.recap-bills')).withContext('the bills line, once answered').not.toBeNull();
      });

      it('leaves the budgets line out while the budgets read is not read, a held Retry included, and brings it back once it answers', () => {
        const first = line(BUDGETS);
        mount(DashboardComponent);
        expect(recapLine('.recap-budgets')).withContext('the budgets line, while the first read is out').toBeNull();

        fail(first, 'unavailable');

        expect(recapLine('.recap-budgets')).withContext('the budgets line, once failed').toBeNull();
        expect(host().textContent).withContext('the page').not.toContain(say('recap.budgetsOnTrack'));
        expect(recapLine('.recap-bills')).withContext('the bills line, once the budgets failed').not.toBeNull();
        const second = line(BUDGETS);

        press('app-budget-progress .load-failed-retry');

        expect(recapLine('.recap-budgets')).withContext('the budgets line, while the retried read is out').toBeNull();

        second.emit([createBudget({ id: 'books', name: 'Books' })]);
        settle();

        expect(recapLine('.recap-budgets')).withContext('the budgets line, once answered').not.toBeNull();
      });

      it('shows the budgets line over budgets another page left held, whatever became of its own read', () => {
        TestBed.inject(BudgetService).budgets.set([createBudget({ id: 'books', name: 'Books' })]);
        const budgets = line(BUDGETS);
        mount(DashboardComponent);

        fail(budgets, 'unavailable');

        expect(recapLine('.recap-budgets')).withContext('the budgets line').not.toBeNull();
      });
    });

    describe('in what it publishes to the widget (#637)', () => {
      const publish = (): jasmine.Spy => TestBed.inject(WidgetSnapshotService).publish as jasmine.Spy;
      const published = (): { upcoming: unknown[]; budgets: unknown[]; hidden: string[] } =>
        publish().calls.mostRecent().args[0];

      beforeEach(() => queued.delete(BUDGETS));

      it('publishes nothing while the bills are not read, a held Retry included, and once after the mend', () => {
        const period = line(thisMonth(), failingListener<unknown>(lunch()));
        const first = line(RULES);
        mount(DashboardComponent);
        fail(first, 'unavailable');
        publish().calls.reset();

        period.emit(lunch());
        settle();

        expect(publish()).withContext('publishes, while the read stands failed').not.toHaveBeenCalled();
        const second = line(RULES);

        press('app-upcoming-bills .load-failed-retry');
        period.emit(lunch());
        settle();

        expect(publish()).withContext('publishes, while the retried read is out').not.toHaveBeenCalled();

        second.emit([createRecurring({ id: 'rent', name: 'Rent' })]);
        settle();

        expect(publish()).withContext('publishes, once answered').toHaveBeenCalledTimes(1);
        expect(published().upcoming.length).withContext('occurrences published').toBe(1);
      });

      it('publishes nothing while the budgets are not read, a held Retry included, and once after the mend', () => {
        const period = line(thisMonth(), failingListener<unknown>(lunch()));
        const first = line(BUDGETS);
        mount(DashboardComponent);
        fail(first, 'unavailable');
        publish().calls.reset();

        period.emit(lunch());
        settle();

        expect(publish()).withContext('publishes, while the read stands failed').not.toHaveBeenCalled();
        const second = line(BUDGETS);

        press('app-budget-progress .load-failed-retry');
        period.emit(lunch());
        settle();

        expect(publish()).withContext('publishes, while the retried read is out').not.toHaveBeenCalled();

        second.emit([createBudget({ id: 'books', name: 'Books' })]);
        settle();

        expect(publish()).withContext('publishes, once answered').toHaveBeenCalledTimes(1);
        expect(published().budgets.length).withContext('budgets published').toBe(1);
      });

      it("publishes nothing when the bills' Retry is refused, as a sign-out under way refuses it, and once after the Retry the card still offers", () => {
        const period = line(thisMonth(), failingListener<unknown>(lunch()));
        const first = line(RULES);
        mount(DashboardComponent);
        fail(first, 'unavailable');
        const second = line(RULES);
        press('app-upcoming-bills .load-failed-retry');

        fail(second, 'permission-denied');
        period.emit(lunch());
        settle();

        expect(host().querySelector('app-upcoming-bills app-loading-spinner')).withContext("the card's spinner").toBeNull();
        expect(host().querySelector('app-upcoming-bills app-load-failed')).withContext("the card's failed state").not.toBeNull();
        expect(publish()).withContext('publishes, of bills nobody read').not.toHaveBeenCalled();
        const third = line(RULES);

        press('app-upcoming-bills .load-failed-retry');
        third.emit([]);
        settle();

        expect(publish()).withContext('publishes, once the bills answered').toHaveBeenCalledTimes(1);
        expect(published().upcoming).withContext('bills published').toEqual([]);
      });

      it("publishes nothing when the budgets' Retry is refused, and once after the Retry the card still offers", () => {
        const period = line(thisMonth(), failingListener<unknown>(lunch()));
        const first = line(BUDGETS);
        mount(DashboardComponent);
        fail(first, 'unavailable');
        const second = line(BUDGETS);
        press('app-budget-progress .load-failed-retry');

        fail(second, 'permission-denied');
        period.emit(lunch());
        settle();

        expect(host().querySelector('app-budget-progress app-loading-spinner')).withContext("the card's spinner").toBeNull();
        expect(host().querySelector('app-budget-progress app-load-failed')).withContext("the card's failed state").not.toBeNull();
        expect(publish()).withContext('publishes, of budgets nobody read').not.toHaveBeenCalled();
        const third = line(BUDGETS);

        press('app-budget-progress .load-failed-retry');
        third.emit([createBudget({ id: 'books', name: 'Books' })]);
        settle();

        expect(publish()).withContext('publishes, once the budgets answered').toHaveBeenCalledTimes(1);
        expect(published().budgets.length).withContext('budgets published').toBe(1);
      });

      it('goes on publishing over budgets another page left held, whatever became of its own read', () => {
        TestBed.inject(BudgetService).budgets.set([createBudget({ id: 'books', name: 'Books' })]);
        const period = line(thisMonth(), failingListener<unknown>(lunch()));
        const budgets = line(BUDGETS);
        mount(DashboardComponent);
        fail(budgets, 'unavailable');
        publish().calls.reset();

        period.emit(lunch());
        settle();

        expect(publish()).withContext('publishes').toHaveBeenCalledTimes(1);
        expect(published().budgets.length).withContext('budgets published').toBe(1);
      });

      it('publishes at once when Upcoming Bills is hidden while its read, which the recap keeps open, is not read', () => {
        const auth = TestBed.inject(AuthService) as unknown as MockAuthService;
        const user = auth.currentUser()!;
        auth.currentUser.set({ ...user, preferences: { ...user.preferences, enableWeeklyRecap: true } });
        const period = line(thisMonth(), failingListener<unknown>(lunch()));
        const rules = line(RULES);
        mount(DashboardComponent);
        fail(rules, 'unavailable');
        publish().calls.reset();
        period.emit(lunch());
        settle();
        expect(publish()).withContext('publishes, with the card shown').not.toHaveBeenCalled();

        hide('upcoming');
        settle();

        expect(page().billsNotRead()).withContext('bills not read, for the recap').toBeTrue();
        expect(publish()).withContext('publishes, once hidden').toHaveBeenCalledTimes(1);
        expect(published().hidden).withContext('the hidden cards published').toEqual(['upcoming']);
      });

      it('publishes at once when Budget Progress is hidden while the budgets are not read', () => {
        const period = line(thisMonth(), failingListener<unknown>(lunch()));
        const budgets = line(BUDGETS);
        mount(DashboardComponent);
        fail(budgets, 'unavailable');
        publish().calls.reset();
        period.emit(lunch());
        settle();
        expect(publish()).withContext('publishes, with the card shown').not.toHaveBeenCalled();

        hide('budgets');
        settle();

        expect(page().budgetsNotRead()).withContext('budgets not read, for the recap and the insights').toBeTrue();
        expect(publish()).withContext('publishes, once hidden').toHaveBeenCalledTimes(1);
        expect(published().hidden).withContext('the hidden cards published').toEqual(['budgets']);
      });

      it('publishes nothing while a card that is shown is not read, though the other failed read\'s card is hidden', () => {
        hide('budgets');
        const period = line(thisMonth(), failingListener<unknown>(lunch()));
        const budgets = line(BUDGETS);
        const rules = line(RULES);
        mount(DashboardComponent);
        fail(budgets, 'unavailable');
        fail(rules, 'unavailable');
        publish().calls.reset();

        period.emit(lunch());
        settle();

        expect(publish()).withContext('publishes').not.toHaveBeenCalled();
      });

      it('publishes nothing from a cold open to the failure of the bills read, the period having answered meanwhile', () => {
        line(thisMonth(), failingListener<unknown>(lunch()));
        const rules = line(RULES);
        mount(DashboardComponent);

        expect(publish()).withContext('publishes, while the bills read is out').not.toHaveBeenCalled();

        fail(rules, 'unavailable');

        expect(publish()).withContext('publishes, from the mount to the failure').not.toHaveBeenCalled();
      });

      it('publishes nothing from a cold open to the failure of the budgets read, the period having answered meanwhile', () => {
        line(thisMonth(), failingListener<unknown>(lunch()));
        const budgets = line(BUDGETS);
        mount(DashboardComponent);

        expect(publish()).withContext('publishes, while the budgets read is out').not.toHaveBeenCalled();

        fail(budgets, 'unavailable');

        expect(publish()).withContext('publishes, from the mount to the failure').not.toHaveBeenCalled();
      });

      it('publishes nothing on a cold open until the bills and the budgets reads have both answered, then once what they hold', () => {
        line(thisMonth(), failingListener<unknown>(lunch()));
        const rules = line(RULES);
        const budgets = line(BUDGETS);
        mount(DashboardComponent);

        expect(publish()).withContext('publishes, while both reads are out').not.toHaveBeenCalled();

        rules.emit([createRecurring({ id: 'rent', name: 'Rent' })]);
        settle();

        expect(publish()).withContext('publishes, while the budgets read is out').not.toHaveBeenCalled();

        budgets.emit([createBudget({ id: 'books', name: 'Books' })]);
        settle();

        expect(publish()).withContext('publishes, once both answered').toHaveBeenCalledTimes(1);
        expect(published().upcoming.length).withContext('occurrences published').toBe(1);
        expect(published().budgets.length).withContext('budgets published').toBe(1);
      });

      it('publishes an account with no rule and no budget once both reads have answered empty', () => {
        line(thisMonth(), failingListener<unknown>(lunch()));
        const rules = line(RULES);
        const budgets = line(BUDGETS);
        mount(DashboardComponent);

        rules.emit([]);
        budgets.emit([]);
        settle();

        expect(publish()).withContext('publishes').toHaveBeenCalledTimes(1);
        expect(published().upcoming).withContext('occurrences published').toEqual([]);
        expect(published().budgets).withContext('budgets published').toEqual([]);
      });

      it('publishes on a cold open over budgets another page left held, while the budgets read is out', () => {
        TestBed.inject(BudgetService).budgets.set([createBudget({ id: 'books', name: 'Books' })]);
        line(thisMonth(), failingListener<unknown>(lunch()));
        line(BUDGETS);
        mount(DashboardComponent);

        expect(publish()).withContext('publishes').toHaveBeenCalledTimes(1);
        expect(published().budgets.length).withContext('budgets published').toBe(1);
      });

      it('publishes at once on a cold open with both cards hidden: the bills read is never opened, and the budgets read is still out', () => {
        arrange([...DASHBOARD_CARD_IDS], ['upcoming', 'budgets']);
        line(thisMonth(), failingListener<unknown>(lunch()));
        line(BUDGETS);
        const asked = listeners(RULES);
        mount(DashboardComponent);

        expect(listeners(RULES)).withContext('rules listeners asked for').toBe(asked);
        expect(publish()).withContext('publishes').toHaveBeenCalledTimes(1);
        expect(published().hidden).withContext('the hidden cards published').toEqual(['upcoming', 'budgets']);
      });

      it('holds a card shown again until the read it reopens answers', () => {
        hide('upcoming');
        line(thisMonth(), failingListener<unknown>(lunch()));
        mount(DashboardComponent);
        expect(publish()).withContext('publishes, with the card hidden').toHaveBeenCalledTimes(1);
        const rules = line(RULES);

        arrange([...DASHBOARD_CARD_IDS]);
        settle();

        expect(publish()).withContext('publishes, while the reopened read is out').toHaveBeenCalledTimes(1);

        rules.emit([createRecurring({ id: 'rent', name: 'Rent' })]);
        settle();

        expect(publish()).withContext('publishes, once answered').toHaveBeenCalledTimes(2);
        expect(published().upcoming.length).withContext('occurrences published').toBe(1);
      });

      for (const code of ['aborted', 'permission-denied']) {
        it(`publishes nothing of bills whose first read ends ${code} before it answers`, () => {
          line(thisMonth(), failingListener<unknown>(lunch()));
          const rules = line(RULES);
          mount(DashboardComponent);

          fail(rules, code);

          expect(publish()).withContext('publishes, of bills nobody read').not.toHaveBeenCalled();
        });
      }
    });

    describe('in its AI Insights card (#637)', () => {
      const NOTE = 'app-ai-summary .left-out-note';
      const NOTE_RETRY = `${NOTE} .load-failed-retry`;
      const card = (): HTMLElement | null => host().querySelector<HTMLElement>('app-ai-summary');
      const note = (): HTMLElement | null => host().querySelector<HTMLElement>(NOTE);
      const sentence = (): string | undefined => note()?.querySelector('[role="alert"]')?.textContent?.trim();
      const books = () => [createBudget({ id: 'books', name: 'Books' })];
      let summarise: jasmine.Spy;

      /** Three rows of this month: the fewest the card writes a summary of. */
      const threeRows = () =>
        ['a', 'b', 'c'].map(id => createTransaction({ id, amount: 10, date: Timestamp.fromDate(new Date()) }));

      /** The goals the summary was last asked to describe. */
      const goalsSummarised = (): unknown[] => summarise.calls.mostRecent().args[5];
      const budgetsSummarised = (): unknown[] => summarise.calls.mostRecent().args[4];

      function clearSummaries(): void {
        for (const key of Object.keys(sessionStorage)) {
          if (key.startsWith('ai-summary-')) sessionStorage.removeItem(key);
        }
      }

      beforeEach(() => {
        clearSummaries();
        queued.delete(BUDGETS);
        line(thisMonth(), failingListener<unknown>(threeRows()));
        const llm = TestBed.inject(CloudLLMProviderService) as unknown as {
          hasAnyCloudProvider: WritableSignal<boolean>;
          generateSpendingSummary: jasmine.Spy;
          getFinancialAdvice: jasmine.Spy;
        };
        llm.hasAnyCloudProvider.set(true);
        summarise = llm.generateSpendingSummary = jasmine.createSpy('generateSpendingSummary').and.resolveTo('A summary.');
        llm.getFinancialAdvice = jasmine.createSpy('getFinancialAdvice').and.resolveTo('A tip.');
      });

      afterEach(clearSummaries);

      for (const locale of ['en', 'ja', 'tc'] as const) {
        it(`still answers and says in ${locale} that the insights leave goals out, with a Retry, when the goals listener is unavailable before it answers`, async () => {
          const words = catalogTranslator(locale, { strict: true });
          spyOn(TestBed.inject(TranslationService), 't').and.callFake(words);
          const goals = line(GOALS);
          mount(DashboardComponent);

          fail(goals, 'unavailable');
          await landed();

          expect(sentence()).withContext('the sentence, as an alert').toBe(words('ai.goalsLeftOut'));
          expect(host().querySelector(NOTE_RETRY)?.textContent?.trim()).withContext('the button').toContain(words('common.retry'));
          expect(card()!.querySelector('.structured-content')?.textContent?.trim()).withContext('the summary').toBe('A summary.');
        });

        it(`says in ${locale} that the insights leave budgets out when the budgets listener is unavailable before it answers`, async () => {
          const words = catalogTranslator(locale, { strict: true });
          spyOn(TestBed.inject(TranslationService), 't').and.callFake(words);
          const budgets = line(BUDGETS);
          mount(DashboardComponent);

          fail(budgets, 'unavailable');
          await landed();

          expect(sentence()).withContext('the sentence, as an alert').toBe(words('ai.budgetsLeftOut'));
          expect(host().querySelector(NOTE_RETRY)?.textContent?.trim()).withContext('the button').toContain(words('common.retry'));
        });

        it(`says in ${locale} that the insights leave goals and budgets out when both listeners are unavailable before they answer`, async () => {
          const words = catalogTranslator(locale, { strict: true });
          spyOn(TestBed.inject(TranslationService), 't').and.callFake(words);
          const goals = line(GOALS);
          const budgets = line(BUDGETS);
          mount(DashboardComponent);

          fail(goals, 'unavailable');
          fail(budgets, 'unavailable');
          await landed();

          expect(sentence()).withContext('the sentence, as an alert').toBe(words('ai.goalsAndBudgetsLeftOut'));
        });
      }

      it('says nothing of goals for an account that simply has none', async () => {
        line(GOALS, failingListener<unknown>([]));
        line(BUDGETS, failingListener<unknown>([]));
        mount(DashboardComponent);
        await landed();

        expect(card()!.querySelector('.structured-content')?.textContent?.trim()).withContext('the summary').toBe('A summary.');
        expect(note()).withContext('the note').toBeNull();
      });

      for (const code of ['aborted', 'permission-denied']) {
        it(`says nothing when the goals and budgets listeners end ${code} before they answer`, async () => {
          const goals = line(GOALS);
          const budgets = line(BUDGETS);
          mount(DashboardComponent);

          fail(goals, code);
          fail(budgets, code);
          await landed();

          expect(note()).withContext('the note').toBeNull();
        });
      }

      it('says nothing when the reads failed but another page had filled both lists, and describes what is held', async () => {
        TestBed.inject(GoalService).goals.set([goal]);
        TestBed.inject(BudgetService).budgets.set(books());
        const goals = line(GOALS);
        const budgets = line(BUDGETS);
        mount(DashboardComponent);

        fail(goals, 'unavailable');
        fail(budgets, 'unavailable');
        await landed();

        expect(note()).withContext('the note').toBeNull();
        expect(goalsSummarised().length).withContext('goals summarised').toBe(1);
        expect(budgetsSummarised().length).withContext('budgets summarised').toBe(1);
      });

      it('reopens only the goals read on its Retry when only that failed, and keeps the sentence with no Retry while it is out', async () => {
        const first = line(GOALS);
        mount(DashboardComponent);
        fail(first, 'unavailable');
        await landed();
        line(GOALS);
        const asked = { goals: listeners(GOALS), budgets: listeners(BUDGETS), rules: listeners(RULES), period: listeners(thisMonth()) };

        press(NOTE_RETRY);

        expect(listeners(GOALS)).withContext('goals listeners asked for').toBe(asked.goals + 1);
        expect(listeners(BUDGETS)).withContext('budgets listeners asked for').toBe(asked.budgets);
        expect(listeners(RULES)).withContext('rules listeners asked for').toBe(asked.rules);
        expect(listeners(thisMonth())).withContext('period listeners asked for').toBe(asked.period);
        expect(sentence()).withContext('the sentence, while the retried read is out').toBe(say('ai.goalsLeftOut'));
        expect(host().querySelector(NOTE_RETRY)).withContext('the button, while the retried read is out').toBeNull();
      });

      it('reopens only the budgets read on its Retry when only that failed', async () => {
        const first = line(BUDGETS);
        mount(DashboardComponent);
        fail(first, 'unavailable');
        await landed();
        line(BUDGETS);
        const asked = { goals: listeners(GOALS), budgets: listeners(BUDGETS) };

        press(NOTE_RETRY);

        expect(listeners(BUDGETS)).withContext('budgets listeners asked for').toBe(asked.budgets + 1);
        expect(listeners(GOALS)).withContext('goals listeners asked for').toBe(asked.goals);
      });

      it('reopens both reads on its Retry when both failed, and names what is still missing as each answers', async () => {
        const goals = line(GOALS);
        const budgets = line(BUDGETS);
        mount(DashboardComponent);
        fail(goals, 'unavailable');
        fail(budgets, 'unavailable');
        await landed();
        const nextGoals = line(GOALS);
        const nextBudgets = line(BUDGETS);
        const asked = { goals: listeners(GOALS), budgets: listeners(BUDGETS) };

        press(NOTE_RETRY);

        expect(listeners(GOALS)).withContext('goals listeners asked for').toBe(asked.goals + 1);
        expect(listeners(BUDGETS)).withContext('budgets listeners asked for').toBe(asked.budgets + 1);

        nextGoals.emit([goal]);
        await landed();

        expect(sentence()).withContext('the sentence, once the goals answered').toBe(say('ai.budgetsLeftOut'));

        nextBudgets.emit(books());
        await landed();

        expect(note()).withContext('the note, once both answered').toBeNull();
      });

      it('writes the summary again once the retried goals read answers, over the goals, and hands focus to the card', async () => {
        const first = line(GOALS);
        mount(DashboardComponent);
        fail(first, 'unavailable');
        await landed();
        expect(goalsSummarised().length).withContext('goals summarised, while they are missing').toBe(0);
        const requests = summarise.calls.count();
        const second = line(GOALS);

        press(NOTE_RETRY);
        second.emit([goal]);
        settle();

        expect(note()).withContext('the note').toBeNull();
        expect(document.activeElement).withContext('focus, while the summary is written again').toBe(card()!.querySelector('.title'));
        await landed();
        expect(summarise.calls.count()).withContext('summaries asked for').toBe(requests + 1);
        expect(goalsSummarised().length).withContext('goals summarised').toBe(1);
      });

      it('does not serve the partial summary once the retried goals read answers with none', async () => {
        const first = line(GOALS);
        mount(DashboardComponent);
        fail(first, 'unavailable');
        await landed();
        const requests = summarise.calls.count();
        const second = line(GOALS);

        press(NOTE_RETRY);
        second.emit([]);
        await landed();

        expect(note()).withContext('the note').toBeNull();
        expect(summarise.calls.count()).withContext('summaries asked for').toBe(requests + 1);
      });

      it("writes no summary while the budgets' first read is out, and one, with the budgets, once it answers", async () => {
        const budgets = line(BUDGETS);
        mount(DashboardComponent);
        await landed();
        expect(summarise.calls.count()).withContext('summaries asked for, before the budgets').toBe(0);
        expect(card()?.querySelector('app-loading-spinner')).withContext("the card's spinner, meanwhile").not.toBeNull();

        budgets.emit(books());
        await landed();

        expect(summarise.calls.count()).withContext('summaries asked for').toBe(1);
        expect(budgetsSummarised().length).withContext('budgets summarised').toBe(1);
        expect(note()).withContext('the note').toBeNull();
      });

      it("writes one summary, with its note, once the budgets' first read fails", async () => {
        const budgets = line(BUDGETS);
        mount(DashboardComponent);
        await landed();
        expect(summarise.calls.count()).withContext('summaries asked for, before the stop').toBe(0);

        fail(budgets, 'unavailable');
        await landed();

        expect(summarise.calls.count()).withContext('summaries asked for').toBe(1);
        expect(sentence()).withContext('the sentence').toBe(say('ai.budgetsLeftOut'));
      });

      it("keeps the summary drawn and asks for no second one while a Retry of the failed budgets read is out, and once it fails again", async () => {
        const budgets = line(BUDGETS);
        mount(DashboardComponent);
        fail(budgets, 'unavailable');
        await landed();
        expect(summarise.calls.count()).withContext('summaries asked for, before the Retry').toBe(1);
        const again = line(BUDGETS);

        press(NOTE_RETRY);
        await landed();

        expect(card()!.querySelector('.structured-content')?.textContent?.trim()).withContext('the summary, with the Retry out').toBe('A summary.');
        expect(card()!.querySelector('app-loading-spinner')).withContext("the card's spinner, with the Retry out").toBeNull();

        fail(again, 'unavailable');
        await landed();

        expect(summarise.calls.count()).withContext('summaries asked for').toBe(1);
        expect(card()!.querySelector('.structured-content')?.textContent?.trim()).withContext('the summary, once the Retry failed').toBe('A summary.');
        expect(sentence()).withContext('the sentence').toBe(say('ai.budgetsLeftOut'));
      });

      it("writes one summary, with no note, once the budgets' first read is refused", async () => {
        const budgets = line(BUDGETS);
        mount(DashboardComponent);
        await landed();

        fail(budgets, 'permission-denied');
        await landed();

        expect(summarise.calls.count()).withContext('summaries asked for').toBe(1);
        expect(note()).withContext('the note').toBeNull();
      });

      it('writes the summary again when a budget is added after it was written', async () => {
        const budgets = line(BUDGETS);
        mount(DashboardComponent);
        budgets.emit([]);
        await landed();
        const requests = summarise.calls.count();
        expect(requests).withContext('summaries asked for, with no budget').toBe(1);

        budgets.emit(books());
        await landed();

        expect(summarise.calls.count()).withContext('summaries asked for').toBe(requests + 1);
        expect(budgetsSummarised().length).withContext('budgets summarised').toBe(1);
      });

      it('hands focus back to its Retry when the retried read fails again', async () => {
        const first = line(GOALS);
        mount(DashboardComponent);
        fail(first, 'unavailable');
        await landed();
        const second = line(GOALS);

        press(NOTE_RETRY);
        fail(second, 'unavailable');

        expect(sentence()).withContext('the sentence').toBe(say('ai.goalsLeftOut'));
        expect(document.activeElement).withContext('focus').toBe(host().querySelector(NOTE_RETRY));
      });

      holdsFocusOnItsHeading({
        ...onTheDashboard(() => GOALS),
        retry: NOTE_RETRY,
        hold: 'app-ai-summary .title',
        answer: () => [goal],
        landing: 'app-ai-summary .title',
      });

      it('keeps the note, with its Retry and focus on it, when the retried read is refused', async () => {
        const first = line(GOALS);
        mount(DashboardComponent);
        fail(first, 'unavailable');
        await landed();
        const second = line(GOALS);

        press(NOTE_RETRY);
        fail(second, 'permission-denied');

        expect(sentence()).withContext('the sentence').toBe(say('ai.goalsLeftOut'));
        expect(document.activeElement).withContext('focus').toBe(host().querySelector(NOTE_RETRY));
      });

      it('offers Reload page in the note when the retried read ends as the client shuts down', async () => {
        const first = line(GOALS);
        mount(DashboardComponent);
        fail(first, 'unavailable');
        await landed();
        const second = line(GOALS);

        press(NOTE_RETRY);
        shutDown(second);

        expect(sentence()).withContext('the sentence').toBe(say('ai.goalsLeftOut'));
        expect(host().querySelector(NOTE_RETRY)?.textContent?.trim()).withContext('the button').toContain(say('common.reloadPage'));
      });
    });

    describe('in what it tells of the goals read (#637)', () => {
      it('holds the goals not read from a failure before an answer until a retried read answers, on one new listener', () => {
        const first = line(GOALS);
        mount(DashboardComponent);
        expect(page().goalsNotRead()).withContext('goals not read, before the stop').toBeFalse();
        fail(first, 'unavailable');
        expect(page().goalsNotRead()).withContext('goals not read, once failed').toBeTrue();
        const second = line(GOALS);
        const asked = listeners(GOALS);

        page().retryInsights();
        settle();

        expect(listeners(GOALS)).withContext('goals listeners asked for').toBe(asked + 1);
        expect(page().goalsNotRead()).withContext('goals not read, while the retried read is out').toBeTrue();

        second.emit([]);
        settle();

        expect(page().goalsNotRead()).withContext('goals not read, once answered').toBeFalse();
      });

      for (const code of ['aborted', 'permission-denied']) {
        it(`does not hold the goals not read when their listener ends ${code} before it answers`, () => {
          const goals = line(GOALS);
          mount(DashboardComponent);

          fail(goals, code);

          expect(page().goalsNotRead()).withContext('goals not read').toBeFalse();
        });
      }

      it('stands failed again, and still not read, when the retried goals read is refused', () => {
        const first = line(GOALS);
        mount(DashboardComponent);
        fail(first, 'unavailable');
        const second = line(GOALS);

        page().retryInsights();
        settle();
        fail(second, 'permission-denied');

        expect(page().goalsNotRead()).withContext('goals not read').toBeTrue();
        expect(page().goalsReadFailed()).withContext('goals read failed').toBeTrue();
      });

      it('stands failed again when the retried goals read ends as the client shuts down', () => {
        const first = line(GOALS);
        mount(DashboardComponent);
        fail(first, 'unavailable');
        const second = line(GOALS);

        page().retryInsights();
        settle();
        expect(page().goalsReadFailed()).withContext('goals read failed, while the retried read is out').toBeFalse();
        shutDown(second);

        expect(page().goalsNotRead()).withContext('goals not read').toBeTrue();
        expect(page().goalsReadFailed()).withContext('goals read failed').toBeTrue();
      });

      it('does not hold the goals not read while another page left some held', () => {
        TestBed.inject(GoalService).goals.set([goal]);
        const goals = line(GOALS);
        mount(DashboardComponent);

        fail(goals, 'unavailable');

        expect(page().goalsNotRead()).withContext('goals not read').toBeFalse();
      });
    });
  });
});
