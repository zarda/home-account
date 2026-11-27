import { ComponentFixture, TestBed } from '@angular/core/testing';
import { computed, signal } from '@angular/core';
import { By } from '@angular/platform-browser';
import { BreakpointObserver } from '@angular/cdk/layout';
import { FocusMonitor } from '@angular/cdk/a11y';
import { MatDialog, type MatDialogRef } from '@angular/material/dialog';
import { MatTooltip } from '@angular/material/tooltip';
import { Sort } from '@angular/material/sort';
import { Timestamp } from '@angular/fire/firestore';
import { firstValueFrom, of } from 'rxjs';
import { TransactionListComponent } from './transaction-list.component';
import { TransactionRowComponent } from '../../../shared/components/transaction-row/transaction-row.component';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { TransactionWindowService } from '../../../core/services/transaction-window.service';
import { CurrencyService } from '../../../core/services/currency.service';
import { DateFormatService } from '../../../core/services/date-format.service';
import { CategoryHelperService } from '../../../core/services/category-helper.service';
import { TranslationService } from '../../../core/services/translation.service';
import { AuthService } from '../../../core/services/auth.service';
import { QuickAddService } from '../../../core/services/quick-add.service';
import { NoteDialogComponent } from '../note-dialog/note-dialog.component';
import { ReceiptViewerDialogComponent } from '../receipt-viewer/receipt-viewer-dialog.component';
import { ConfirmDialogComponent, ConfirmDialogData } from '../../../shared/components/confirm-dialog/confirm-dialog.component';
import { FirestoreService } from '../../../core/services/firestore.service';
import { LedgerShareRefusal, LedgerShareService } from '../../../core/services/ledger-share.service';
import { NotificationService } from '../../../core/services/notification.service';
import { AnnouncerService } from '../../../core/services/announcer.service';
import { PwaService } from '../../../core/services/pwa.service';
import { AnalyticsService } from '../../../core/services/analytics.service';
import { RowSharingService } from '../../../core/services/row-sharing.service';
import { ShareDialogComponent, ShareDialogData } from '../sharing/share-dialog.component';
import { MAX_BULK_SHARE, Transaction } from '../../../models';
import { provideAppDialogs } from '../../../core/config/dialog.config';
import {
  PALETTES,
  accessibleName,
  catalogTranslator,
  closeEveryDialog,
  createTransaction,
  createTranslationStub,
  createUser,
  echoTranslation,
  expectPainted,
  expectTapsWithin,
  expectToken,
  headingOutline,
  holdsShownWords,
  hoverValue,
  inPalette,
  keepThePageWhereFound,
  paintedBackground,
  paintedColor,
  pressKey,
  pressMenuEntry,
  provideNoMotion,
  ratio,
  runAxe,
  settleAnimations,
  styleRules,
  summarizeViolations,
  textLines,
  tokenValue,
  withTheme,
} from '../../../core/services/testing';

/** An account in no household: its index, as the share controls read it, is empty. */
const NO_HOUSEHOLDS = { subscribeToCollection: () => of([]) };

/** Quotation marks a sentence puts round a name: straight, curly and corner. */
const QUOTES = /["“”「」『』]/;

/** Signal-based stand-in for the page-provided window source. */
function createMockWindowSource() {
  const fetchingEdge = signal<'next' | 'prev' | null>(null);
  const scrollTarget = signal<{ id: string; seq: number } | null>(null);
  let scrollSeq = 0;
  return {
    window: signal<Transaction[]>([]),
    visibleWindow: signal<Transaction[]>([]),
    isInitialLoading: signal(false),
    fetchingEdge,
    isFetching: computed(() => fetchingEdge() !== null),
    reachedStart: signal(true),
    reachedEnd: signal(true),
    totalCount: signal<number | null>(null),
    loadError: signal<'initial' | 'prev' | 'next' | null>(null),
    scrollTarget,
    resetSeq: signal(0),
    // As the window does it: the list scrolls to the row and flashes it.
    requestScrollTo: jasmine
      .createSpy('requestScrollTo')
      .and.callFake((id: string) => scrollTarget.set({ id, seq: ++scrollSeq })),
    fetchNext: jasmine.createSpy('fetchNext').and.resolveTo(0),
    fetchPrev: jasmine.createSpy('fetchPrev').and.resolveTo(0),
    retry: jasmine.createSpy('retry').and.resolveTo(undefined),
    refresh: jasmine.createSpy('refresh').and.resolveTo(undefined),
    clearScrollTarget: jasmine.createSpy('clearScrollTarget'),
  };
}

describe('TransactionListComponent', () => {
  let component: TransactionListComponent;
  let fixture: ComponentFixture<TransactionListComponent>;
  let dialog: jasmine.SpyObj<MatDialog>;
  let translation: jasmine.SpyObj<TranslationService>;
  let windowSource: ReturnType<typeof createMockWindowSource>;
  let quickAdd: jasmine.SpyObj<QuickAddService>;

  const txns: Transaction[] = [
    createTransaction({ amount: 30, description: 'Banana', date: Timestamp.fromDate(new Date(2026, 0, 2)) }),
    createTransaction({ amount: 10, description: 'Apple', date: Timestamp.fromDate(new Date(2026, 0, 3)) }),
    createTransaction({ amount: 20, description: 'Cherry', date: Timestamp.fromDate(new Date(2026, 0, 1)) }),
  ];

  beforeEach(async () => {
    const currency = jasmine.createSpyObj('CurrencyService', ['formatCurrency', 'amountInBase']);
    currency.amountInBase.and.callFake(
      (t: { amount: number; amountInBaseCurrency?: number }) => t.amountInBaseCurrency ?? t.amount
    );
    currency.formatCurrency.and.callFake((a: number, c: string) => `${c} ${a}`);
    const dateFormat = jasmine.createSpyObj('DateFormatService', ['formatDate', 'formatRelativeDate']);
    dateFormat.formatDate.and.returnValue('date');
    dateFormat.formatRelativeDate.and.returnValue('rel');
    const categoryHelper = jasmine.createSpyObj('CategoryHelperService', [
      'getCategoryName', 'getCategoryIcon', 'getCategoryColor',
    ]);
    categoryHelper.getCategoryName.and.returnValue('Cat');
    categoryHelper.getCategoryIcon.and.returnValue('icon');
    categoryHelper.getCategoryColor.and.returnValue('#000');
    translation = jasmine.createSpyObj('TranslationService', ['t']);
    translation.t.and.callFake((k: string) => k);
    dialog = jasmine.createSpyObj('MatDialog', ['open']);
    windowSource = createMockWindowSource();
    quickAdd = jasmine.createSpyObj('QuickAddService', ['openAddTransaction']);

    await TestBed.configureTestingModule({
      imports: [TransactionListComponent],
      providers: [
        { provide: TransactionWindowService, useValue: windowSource },
        { provide: CurrencyService, useValue: currency },
        { provide: AuthService, useValue: { currentUser: signal(createUser()) } },
        { provide: DateFormatService, useValue: dateFormat },
        { provide: CategoryHelperService, useValue: categoryHelper },
        { provide: TranslationService, useValue: translation },
        { provide: MatDialog, useValue: dialog },
        { provide: QuickAddService, useValue: quickAdd },
        { provide: FirestoreService, useValue: NO_HOUSEHOLDS },
        provideNoMotion(),
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(TransactionListComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('transactions', txns);
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  describe('sortedTransactions', () => {
    it('passes the server-ordered window through for the default date sort', () => {
      expect(component.sortedTransactions().map((t) => t.description)).toEqual(['Banana', 'Apple', 'Cherry']);
    });

    it('emits dateSortChange instead of sorting locally when the date header toggles', () => {
      const spy = jasmine.createSpy('dateSortChange');
      component.dateSortChange.subscribe(spy);
      component.onSortChange({ active: 'date', direction: 'asc' } as Sort);
      expect(spy).toHaveBeenCalledWith('asc');
      expect(component.sortedTransactions().map((t) => t.description)).toEqual(['Banana', 'Apple', 'Cherry']);
    });

    it('sorts by amount ascending', () => {
      component.onSortChange({ active: 'amount', direction: 'asc' } as Sort);
      expect(component.sortedTransactions().map((t) => t.amount)).toEqual([10, 20, 30]);
    });

    it('sorts by description ascending', () => {
      component.onSortChange({ active: 'description', direction: 'asc' } as Sort);
      expect(component.sortedTransactions().map((t) => t.description)).toEqual(['Apple', 'Banana', 'Cherry']);
    });

    it('sorts descriptions as the account\'s language orders them, and again when the language changes', () => {
      // The collator is the account's, read through LocaleFormatService, and
      // the sort is a computed: a switch of language re-orders the list
      // without a second click on the header.
      const locale = signal('ja-JP');
      (translation as unknown as { getIntlLocale: () => string }).getIntlLocale = () => locale();
      fixture.componentRef.setInput('transactions', [
        createTransaction({ id: 'tokyo', description: '東京' }),
        createTransaction({ id: 'rent', description: '家賃' }),
      ]);
      component.onSortChange({ active: 'description', direction: 'asc' } as Sort);

      expect(component.sortedTransactions().map((t) => t.description)).toEqual(['家賃', '東京']);

      locale.set('zh-Hant-TW');

      expect(component.sortedTransactions().map((t) => t.description)).toEqual(['東京', '家賃']);
    });

    it('falls back to the server order when direction is cleared', () => {
      const spy = jasmine.createSpy('dateSortChange');
      component.dateSortChange.subscribe(spy);
      component.onSortChange({ active: 'amount', direction: 'asc' } as Sort);
      component.onSortChange({ active: 'amount', direction: '' } as Sort);
      expect(spy).toHaveBeenCalledWith('desc');
      expect(component.sortedTransactions().map((t) => t.description)).toEqual(['Banana', 'Apple', 'Cherry']);
    });
  });

  describe('window state', () => {
    it('treats a fully loaded window as sortable client-side', () => {
      expect(component.fullyLoaded()).toBeTrue();
      windowSource.reachedEnd.set(false);
      expect(component.fullyLoaded()).toBeFalse();
    });

    it('shows the empty state only for a settled, complete, empty window', () => {
      fixture.componentRef.setInput('transactions', []);
      expect(component.showEmptyState()).toBeTrue();

      windowSource.fetchingEdge.set('next');
      expect(component.showEmptyState()).toBeFalse();
      windowSource.fetchingEdge.set(null);

      windowSource.reachedEnd.set(false);
      expect(component.showEmptyState()).toBeFalse();
      windowSource.reachedEnd.set(true);

      windowSource.loadError.set('initial');
      expect(component.showEmptyState()).toBeFalse();
    });

    it('delegates retry to the window source', () => {
      component.onRetry();
      expect(windowSource.retry).toHaveBeenCalled();
    });

    it('hides both edge spinners: the row around each already carries the aria-hidden', () => {
      windowSource.fetchingEdge.set('prev');
      fixture.detectChanges();
      expect(
        fixture.nativeElement.querySelector('.edge-row mat-spinner').getAttribute('aria-hidden')
      ).toBe('true');

      windowSource.fetchingEdge.set('next');
      fixture.detectChanges();
      expect(
        fixture.nativeElement.querySelector('.edge-row mat-spinner').getAttribute('aria-hidden')
      ).toBe('true');
    });
  });

  describe("the list's Retry, in the words a reader sees", () => {
    for (const locale of ['en', 'ja', 'tc'] as const) {
      it(`names Retry by the list it loads again, holding the word it shows, apart from the totals' Retry, in ${locale}`, () => {
        const say = catalogTranslator(locale);
        const words = (key: string): string => {
          const text = say(key);
          expect(text).withContext(`${locale} holds ${key}`).not.toBe(key);
          return text;
        };
        translation.t.and.callFake(say);
        windowSource.loadError.set('initial');
        fixture.detectChanges();

        const retry = (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('.initial-error button');
        expect(retry).withContext("the list's Retry").toBeTruthy();
        if (!retry) return;
        const shown = retry.querySelector('.mdc-button__label')?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
        const name = accessibleName(retry);
        expect(shown).withContext("Retry shows the catalog's word").toBe(words('common.retry'));
        expect(holdsShownWords(name, shown, locale)).withContext(`"${name}" holds "${shown}" whole`).toBeTrue();
        if (locale !== 'ja') {
          expect(name.startsWith(shown)).withContext(`"${name}" opens with "${shown}", as ${locale} lets the verb lead`).toBeTrue();
        }
        expect(name).withContext("the catalog's words for transactions.retryList").toBe(words('transactions.retryList'));
        expect(name)
          .withContext("the period totals' Retry, which can stand on the page beside it, reads transactions.retryTotals")
          .not.toBe(words('transactions.retryTotals'));
      });
    }
  });

  describe('empty state CTA', () => {
    it('renders an add-transaction action and routes it through the quick-add seam', () => {
      fixture.componentRef.setInput('transactions', []);
      fixture.detectChanges();

      const emptyState = fixture.debugElement.query(By.directive(EmptyStateComponent));
      expect(emptyState).withContext('empty state renders once the window is settled and empty').toBeTruthy();

      const instance = emptyState.componentInstance as EmptyStateComponent;
      expect(instance.actionLabel).toBe('transactions.addTransaction');
      expect(instance.actionIcon).toBe('add');

      emptyState.triggerEventHandler('action', undefined);

      expect(quickAdd.openAddTransaction).toHaveBeenCalled();
    });

    // The list sits directly under the Transactions page's h1, with no
    // heading between.
    it("heads the empty state one level under the page's own heading", () => {
      fixture.componentRef.setInput('transactions', []);
      fixture.detectChanges();

      const outline = headingOutline(fixture.nativeElement);
      expect(outline).toEqual(['h2 transactions.noTransactions']);
    });
  });

  it('delegates category and formatting helpers', () => {
    expect(component.getCategoryName('c')).toBe('Cat');
    expect(component.getCategoryIcon('c')).toBe('icon');
    expect(component.getCategoryColor('c')).toBe('#000');
    expect(component.formatAmount(5, 'USD')).toBe('USD 5');
    expect(component.formatDate(Timestamp.now())).toBe('date');
    expect(component.formatRelativeDate(Timestamp.now())).toBe('rel');
  });

  describe('convertedAmount', () => {
    it('shows the base-currency value for foreign-currency rows', () => {
      const foreign = createTransaction({
        amount: 3800,
        currency: 'JPY',
        amountInBaseCurrency: 25.42
      });
      expect(component.convertedAmount(foreign)).toBe('≈ USD 25.42');
    });

    it('returns null for rows already in the base currency', () => {
      const usd = createTransaction({ amount: 10, currency: 'USD' });
      expect(component.convertedAmount(usd)).toBeNull();
    });
  });

  describe('mapsUrl', () => {
    it('links a location that carries coordinates', () => {
      const txn = createTransaction({ location: { name: 'Aoyama', lat: 35.66, lng: 139.71 } });
      expect(component.mapsUrl(txn)).toBe(
        'https://www.google.com/maps/search/?api=1&query=35.66,139.71'
      );
    });

    it('renders a country-only location without a maps link', () => {
      // 0068 lets a location exist with nothing but a country. It has no
      // coordinate to point at, so it takes the plain-text branch rather
      // than sending a country code to a maps search.
      const txn = createTransaction({ location: { country: 'KR' } });
      expect(component.mapsUrl(txn)).toBeNull();
    });

    it('renders a name-only location without a maps link', () => {
      const txn = createTransaction({ location: { name: 'Aoyama Market' } });
      expect(component.mapsUrl(txn)).toBeNull();
    });
  });

  describe('confirmDelete', () => {
    it('emits delete when confirmed', () => {
      dialog.open.and.returnValue({ afterClosed: () => of(true) } as never);
      const spy = jasmine.createSpy('delete');
      component.delete.subscribe(spy);
      component.confirmDelete(txns[0]);
      expect(spy).toHaveBeenCalledWith(txns[0]);
    });

    it('does not emit when cancelled', () => {
      dialog.open.and.returnValue({ afterClosed: () => of(false) } as never);
      const spy = jasmine.createSpy('delete');
      component.delete.subscribe(spy);
      component.confirmDelete(txns[0]);
      expect(spy).not.toHaveBeenCalled();
    });

    it('names a split part in the confirm message, not the whole-purchase wording', () => {
      dialog.open.and.returnValue({ afterClosed: () => of(false) } as never);
      const part = createTransaction({ description: 'Groceries', splitGroupId: 'group-1' });

      component.confirmDelete(part);

      expect(translation.t).toHaveBeenCalledWith(
        'transactions.deleteSplitPartMessage',
        { description: 'Groceries' }
      );
      expect(translation.t).not.toHaveBeenCalledWith(
        'transactions.deleteConfirmMessage',
        jasmine.anything()
      );
      const [, splitOptions] = dialog.open.calls.mostRecent().args as [unknown, { data: ConfirmDialogData }];
      expect(splitOptions.data.message).toBe(
        translation.t('transactions.deleteSplitPartMessage', { description: 'Groceries' })
      );
    });

    it('keeps the whole-purchase wording for a row that is not a split part', () => {
      dialog.open.and.returnValue({ afterClosed: () => of(false) } as never);

      component.confirmDelete(txns[0]);

      expect(translation.t).toHaveBeenCalledWith(
        'transactions.deleteConfirmMessage',
        { description: txns[0].description }
      );
      expect(translation.t).not.toHaveBeenCalledWith(
        'transactions.deleteSplitPartMessage',
        jasmine.anything()
      );
      const [, plainOptions] = dialog.open.calls.mostRecent().args as [unknown, { data: ConfirmDialogData }];
      expect(plainOptions.data.message).toBe(
        translation.t('transactions.deleteConfirmMessage', { description: txns[0].description })
      );
    });
  });

  /**
   * Both scroll corrections register an afterNextRender AFTER an await or an
   * effect hop, so the component can be gone by the time they run. A
   * registration on a destroyed injector throws NG0911 (registrations made
   * while the view is alive are safe — Angular cancels those with it), which
   * surfaced as intermittent teardown noise in the suite.
   */
  describe('post-destroy render guards', () => {
    interface Internals {
      maybeFetch(): Promise<void>;
      scrollToTarget(id: string): void;
      isNearEdge(edge: 'top' | 'bottom'): boolean;
    }
    const internals = (c: TransactionListComponent) => c as unknown as Internals;
    keepThePageWhereFound();

    /**
     * Starts a page fetch with the first row measured as its anchor, destroys
     * the view while the page is in flight, then lands the page, which must
     * resolve quietly. The row is scrolled to the middle of the viewport before
     * it is measured: an earlier spec can leave the page scrolled past the
     * fixture, where the row's bottom sits above the viewport's top and the
     * precondition fails before the guard is reached. The describe puts the
     * page back where each case found it.
     */
    async function landsQuietlyOnceDestroyed(): Promise<void> {
      windowSource.reachedEnd.set(false);

      // The anchor is measured before the fetch, so the correction path is
      // only entered when a row was measurable at that moment.
      const rows = fixture.nativeElement.querySelectorAll('[data-tx-id]');
      expect(rows.length).withContext('rows carry the anchor attribute').toBeGreaterThan(0);
      (rows[0] as HTMLElement).scrollIntoView({ block: 'center', behavior: 'instant' });
      expect(rows[0].getBoundingClientRect().bottom)
        .withContext('the anchor row is measurable, so runAnchored keeps an anchorId')
        .toBeGreaterThan(0);

      // The real edge check reads sentinel geometry, which shifts with the
      // runner's viewport and fonts — near on one machine, out of margin on
      // another. The guard under test sits past that check, so the check is
      // pinned: the bottom edge stays "near" and the loop ends on its own
      // added === 0 break below.
      spyOn(internals(component), 'isNearEdge').and.callFake(
        (edge: 'top' | 'bottom') => edge === 'bottom'
      );

      let landFetch!: (added: number) => void;
      windowSource.fetchNext.and.returnValues(
        new Promise<number>((resolve) => { landFetch = resolve; }),
        // Consumed by the loop's post-destroy iteration: the pinned edge
        // check keeps it asking, the empty page ends it.
        Promise.resolve(0)
      );

      const pending = internals(component).maybeFetch();
      expect(windowSource.fetchNext)
        .withContext('the near-edge check started a page fetch')
        .toHaveBeenCalled();

      // The user navigates away while the page is still in flight.
      fixture.destroy();
      landFetch(1);

      await expectAsync(pending)
        .withContext('the late fetch must not throw NG0911 out of its own promise chain')
        .toBeResolved();
    }

    it('lands a page fetch quietly when the view was destroyed mid-flight', () => landsQuietlyOnceDestroyed());

    it('lands a page fetch quietly when the view was destroyed mid-flight, with the page scrolled past the fixture', async () => {
      const host = fixture.nativeElement as HTMLElement;
      const spacer = document.createElement('div');
      spacer.style.height = '3000px';
      host.after(spacer);
      try {
        const page = document.scrollingElement ?? document.documentElement;
        page.scrollTo({ top: page.scrollHeight, behavior: 'instant' });
        expect(host.getBoundingClientRect().bottom)
          .withContext('the page is scrolled to its foot, past the fixture')
          .toBeLessThan(0);

        await landsQuietlyOnceDestroyed();
      } finally {
        spacer.remove();
      }
    });

    it('skips the scroll-into-view correction once the view is destroyed', () => {
      fixture.destroy();

      expect(() => internals(component).scrollToTarget(txns[0].id))
        .withContext('registering after destroy would throw NG0911')
        .not.toThrow();
    });

    // The correction is an afterNextRender hook, and render hooks run on an
    // application tick. Under zone change detection fixture.detectChanges()
    // checks the view without one; the tick that zone stability would bring
    // lands after a synchronous assertion whenever a microtask is still
    // pending, as it is on CI. TestBed.tick() runs it here.
    it('still runs the scroll-into-view correction while the view is alive', () => {
      internals(component).scrollToTarget(txns[0].id);
      TestBed.tick();

      expect(windowSource.clearScrollTarget)
        .withContext('the guard must not short-circuit the live path; the correction is a render hook, run by TestBed.tick, since zone-mode detectChanges runs none and the tick zone stability brings can land after this assertion')
        .toHaveBeenCalled();
    });

    it('clears the scroll target when the row has not rendered yet', () => {
      // The `if (el)` false arm: the target is a real id the window has not
      // paged in, so there is nothing to scroll to and nothing to highlight —
      // but the target still has to be cleared, or every later page keeps
      // trying to reach a row that will never arrive.
      internals(component).scrollToTarget('not-in-the-dom');
      TestBed.tick();

      expect(fixture.nativeElement.querySelector('[data-tx-id="not-in-the-dom"]'))
        .withContext('the premise: that row really is not rendered')
        .toBeNull();
      expect(windowSource.clearScrollTarget)
        .withContext('the target is cleared, or every later page keeps reaching for a row that never arrives')
        .toHaveBeenCalled();
      expect(component.highlightedId())
        .withContext('nothing was scrolled to, so nothing may be highlighted')
        .toBeNull();
    });
  });
});

/**
 * The mobile branch renders only below the table breakpoint, so this suite
 * pins the BreakpointObserver to "not desktop" and asserts the template
 * wiring between the list and its rows — the part the logic suite above
 * cannot see.
 */
describe('TransactionListComponent mobile row wiring', () => {
  let component: TransactionListComponent;
  let fixture: ComponentFixture<TransactionListComponent>;
  let dialog: jasmine.SpyObj<MatDialog>;
  let translation: jasmine.SpyObj<TranslationService>;

  const txns: Transaction[] = [
    createTransaction({
      id: 'a',
      amount: 30,
      description: 'Banana',
      note: 'Ripe by Friday\nfrom the corner stall',
      receiptUrl: 'https://storage.example.com/r.jpg',
    }),
    createTransaction({ id: 'b', amount: 10, description: 'Apple' }),
  ];

  /** Menu content is only instantiated once the overlay is open. */
  function menuItems(): HTMLElement[] {
    return Array.from(
      document.querySelectorAll<HTMLElement>('.mat-mdc-menu-panel button[mat-menu-item]')
    );
  }

  function menuLabels(): string[] {
    return menuItems().map(item => item.textContent!.trim());
  }

  function openRowMenu(index: number): void {
    const triggers: HTMLElement[] = Array.from(
      fixture.nativeElement.querySelectorAll('.row-menu-btn')
    );
    triggers[index].click();
    fixture.detectChanges();
  }

  beforeEach(async () => {
    const currency = jasmine.createSpyObj('CurrencyService', ['formatCurrency', 'amountInBase']);
    currency.amountInBase.and.callFake(
      (t: { amount: number; amountInBaseCurrency?: number }) => t.amountInBaseCurrency ?? t.amount
    );
    currency.formatCurrency.and.callFake((a: number, c: string) => `${c} ${a}`);
    const dateFormat = jasmine.createSpyObj('DateFormatService', ['formatDate', 'formatRelativeDate']);
    dateFormat.formatDate.and.returnValue('date');
    dateFormat.formatRelativeDate.and.returnValue('rel');
    const categoryHelper = jasmine.createSpyObj('CategoryHelperService', [
      'getCategoryName', 'getCategoryIcon', 'getCategoryColor',
    ]);
    categoryHelper.getCategoryName.and.returnValue('Cat');
    categoryHelper.getCategoryIcon.and.returnValue('icon');
    categoryHelper.getCategoryColor.and.returnValue('#000');
    translation = jasmine.createSpyObj('TranslationService', ['t']);
    translation.t.and.callFake((k: string) => k);
    dialog = jasmine.createSpyObj('MatDialog', ['open']);

    await TestBed.configureTestingModule({
      imports: [TransactionListComponent],
      providers: [
        { provide: TransactionWindowService, useValue: createMockWindowSource() },
        { provide: BreakpointObserver, useValue: { observe: () => of({ matches: false, breakpoints: {} }) } },
        { provide: CurrencyService, useValue: currency },
        { provide: AuthService, useValue: { currentUser: signal(createUser()) } },
        { provide: DateFormatService, useValue: dateFormat },
        { provide: CategoryHelperService, useValue: categoryHelper },
        { provide: TranslationService, useValue: translation },
        { provide: MatDialog, useValue: dialog },
        { provide: QuickAddService, useValue: jasmine.createSpyObj('QuickAddService', ['openAddTransaction']) },
        { provide: FirestoreService, useValue: NO_HOUSEHOLDS },
        provideNoMotion(),
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(TransactionListComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('transactions', txns);
    fixture.detectChanges();
  });

  it('opts every row into swipe actions', () => {
    const rows = fixture.debugElement.queryAll(By.directive(TransactionRowComponent));
    expect(rows.length).withContext('mobile rows rendered').toBe(2);
    for (const row of rows) {
      expect((row.componentInstance as TransactionRowComponent).swipeActions()).toBeTrue();
    }
  });

  it('routes a row delete through the confirm dialog, never around it', () => {
    dialog.open.and.returnValue({ afterClosed: () => of(true) } as never);
    const deleteSpy = jasmine.createSpy('delete');
    component.delete.subscribe(deleteSpy);

    const row = fixture.debugElement.queryAll(By.directive(TransactionRowComponent))[0];
    row.triggerEventHandler('delete', txns[0]);

    expect(dialog.open).withContext('swipe delete still asks first').toHaveBeenCalled();
    expect(deleteSpy).toHaveBeenCalledWith(txns[0]);
  });

  // No positive tabindex anywhere in a row, so Tab follows document order;
  // a synthetic Tab key moves nothing, so the order is read off the DOM.
  // .row-actions is the surface's first child because the reserve rules
  // select forward from it with ~, which puts the menu ahead of the row.
  it("puts a row's menu and then the row itself in the tab order, and nothing else", () => {
    const row = fixture.nativeElement.querySelector('app-transaction-row') as HTMLElement;
    const stops = Array.from(
      row.querySelectorAll<HTMLElement>('button, a[href], input, select, textarea, [tabindex]')
    ).filter(element => element.tabIndex >= 0 && !(element as HTMLButtonElement).disabled);

    expect(stops.map(element => element.className))
      .withContext('menu, then row')
      .toEqual([
        jasmine.stringContaining('row-menu-btn'),
        jasmine.stringContaining('row-activate'),
      ]);
  });

  it('names each row menu after the row it belongs to', () => {
    // The menu sits beside the row button, not inside a named row, so "More
    // actions" alone would leave a list of identical buttons.
    const menus: HTMLElement[] = Array.from(fixture.nativeElement.querySelectorAll('.row-menu-btn'));
    expect(menus.map(menu => menu.getAttribute('aria-label')))
      .toEqual(['common.moreActionsFor', 'common.moreActionsFor']);
    expect(translation.t).toHaveBeenCalledWith('common.moreActionsFor', { description: 'Banana' });
    expect(translation.t).toHaveBeenCalledWith('common.moreActionsFor', { description: 'Apple' });
  });

  it('re-emits a row edit', () => {
    const editSpy = jasmine.createSpy('edit');
    component.edit.subscribe(editSpy);

    const row = fixture.debugElement.queryAll(By.directive(TransactionRowComponent))[0];
    row.triggerEventHandler('edit', txns[0]);

    expect(editSpy).toHaveBeenCalledWith(txns[0]);
  });

  // The tooltip the desktop table hangs the note on has no touch equivalent,
  // so on a phone the trailing menu is the only way to the note at all.
  it('offers the note in the trailing menu of a row that has one', () => {
    openRowMenu(0);

    expect(menuLabels().some(label => label.includes('transactions.viewNote')))
      .withContext('the phone route to the note')
      .toBeTrue();
  });

  it('leaves the note entry out of a row with nothing to read', () => {
    openRowMenu(1);

    expect(menuLabels().some(label => label.includes('transactions.viewNote'))).toBeFalse();
  });

  it('opens the note dialog from the trailing menu', () => {
    openRowMenu(0);
    menuItems().find(item => item.textContent!.includes('transactions.viewNote'))!.click();

    expect(dialog.open).toHaveBeenCalledWith(
      NoteDialogComponent,
      jasmine.objectContaining({
        data: { note: 'Ripe by Friday\nfrom the corner stall', description: 'Banana' },
      })
    );
  });

  // The desktop table's icon door has no touch equivalent either, so the
  // trailing menu is the receipt's only route on a phone too.
  it('offers the receipt in the trailing menu of a row that has one', () => {
    openRowMenu(0);

    expect(menuLabels().some(label => label.includes('transactions.viewReceipt')))
      .withContext('the phone route to the receipt')
      .toBeTrue();
  });

  it('leaves the receipt entry out of a row with nothing to view', () => {
    openRowMenu(1);

    expect(menuLabels().some(label => label.includes('transactions.viewReceipt'))).toBeFalse();
  });

  it('opens the receipt viewer from the trailing menu', () => {
    openRowMenu(0);
    menuItems().find(item => item.textContent!.includes('transactions.viewReceipt'))!.click();

    expect(dialog.open).toHaveBeenCalledWith(
      ReceiptViewerDialogComponent,
      jasmine.objectContaining({ data: jasmine.objectContaining({ transaction: txns[0] }) })
    );
  });
});

/**
 * The desktop table renders only above the breakpoint, and Karma's context
 * iframe sits just under it, so this suite pins the observer to "desktop" the
 * way the mobile suite above pins it the other way. What it covers is the
 * note's two desktop doors — the icon in the description cell and the actions
 * menu — and the one thing both must not do: open the editor instead.
 */
describe('TransactionListComponent desktop note doors', () => {
  let component: TransactionListComponent;
  let fixture: ComponentFixture<TransactionListComponent>;
  let dialog: jasmine.SpyObj<MatDialog>;

  const withNote = createTransaction({
    id: 'a',
    amount: 30,
    description: 'Banana',
    note: 'Ripe by Friday\nfrom the corner stall',
    receiptUrl: 'https://storage.example.com/r.jpg',
  });
  const withoutNote = createTransaction({ id: 'b', amount: 10, description: 'Apple' });
  const txns: Transaction[] = [withNote, withoutNote];

  function noteButton(): HTMLElement | null {
    return fixture.nativeElement.querySelector('.note-button');
  }

  function menuItems(): HTMLElement[] {
    return Array.from(
      document.querySelectorAll<HTMLElement>('.mat-mdc-menu-panel button[mat-menu-item]')
    );
  }

  function openActionsMenu(index: number): void {
    const triggers: HTMLElement[] = Array.from(
      fixture.nativeElement.querySelectorAll('.action-btn')
    );
    triggers[index].click();
    fixture.detectChanges();
  }

  /**
   * The confirm the row menu's Delete opened, as the dialog was asked for it.
   * A closed menu's panel stays in the DOM until a later task, so the newest
   * panel's Delete is the one this row's menu opened: call it once per row,
   * in row order, and never reopen an earlier row.
   */
  function deleteConfirm(row: number): ConfirmDialogData {
    dialog.open.calls.reset();
    openActionsMenu(row);
    const item = Array.from(
      document.querySelectorAll<HTMLElement>('.mat-mdc-menu-panel .menu-item-destructive')
    ).at(-1);
    expect(item).withContext('the menu route to Delete').toBeDefined();
    item!.click();
    fixture.detectChanges();
    expect(dialog.open).toHaveBeenCalledOnceWith(ConfirmDialogComponent, jasmine.any(Object));
    return (dialog.open.calls.mostRecent().args[1] as { data: ConfirmDialogData }).data;
  }

  /** Has the list speak a locale from its catalog, from the next translation on. */
  function speak(locale: 'en' | 'ja' | 'tc'): void {
    (TestBed.inject(TranslationService) as jasmine.SpyObj<TranslationService>).t.and.callFake(catalogTranslator(locale));
  }

  beforeEach(async () => {
    const currency = jasmine.createSpyObj('CurrencyService', ['formatCurrency', 'amountInBase']);
    currency.amountInBase.and.callFake(
      (t: { amount: number; amountInBaseCurrency?: number }) => t.amountInBaseCurrency ?? t.amount
    );
    currency.formatCurrency.and.callFake((a: number, c: string) => `${c} ${a}`);
    const dateFormat = jasmine.createSpyObj('DateFormatService', ['formatDate', 'formatRelativeDate']);
    dateFormat.formatDate.and.returnValue('date');
    dateFormat.formatRelativeDate.and.returnValue('rel');
    const categoryHelper = jasmine.createSpyObj('CategoryHelperService', [
      'getCategoryName', 'getCategoryIcon', 'getCategoryColor',
    ]);
    categoryHelper.getCategoryName.and.returnValue('Cat');
    categoryHelper.getCategoryIcon.and.returnValue('icon');
    categoryHelper.getCategoryColor.and.returnValue('#000');
    const translation = jasmine.createSpyObj('TranslationService', ['t']);
    translation.t.and.callFake(echoTranslation);
    dialog = jasmine.createSpyObj('MatDialog', ['open']);

    await TestBed.configureTestingModule({
      imports: [TransactionListComponent],
      providers: [
        { provide: TransactionWindowService, useValue: createMockWindowSource() },
        { provide: BreakpointObserver, useValue: { observe: () => of({ matches: true, breakpoints: {} }) } },
        { provide: CurrencyService, useValue: currency },
        { provide: AuthService, useValue: { currentUser: signal(createUser()) } },
        { provide: DateFormatService, useValue: dateFormat },
        { provide: CategoryHelperService, useValue: categoryHelper },
        { provide: TranslationService, useValue: translation },
        { provide: MatDialog, useValue: dialog },
        { provide: QuickAddService, useValue: jasmine.createSpyObj('QuickAddService', ['openAddTransaction']) },
        { provide: FirestoreService, useValue: NO_HOUSEHOLDS },
        provideNoMotion(),
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(TransactionListComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('transactions', txns);
    fixture.detectChanges();
  });

  it('makes the note a control a keyboard can reach, named for what it does', () => {
    const button = noteButton();

    expect(button).withContext('the note icon was a decoration nothing could open').not.toBeNull();
    expect(button!.tagName).toBe('BUTTON');
    // Its visible content is one glyph, so the name has to come from the label.
    expect(button!.getAttribute('aria-label')).toBe('transactions.viewNoteFor:{"description":"Banana"}');
  });

  it('shows no note control on a row that has no note', () => {
    expect(fixture.nativeElement.querySelectorAll('.note-button').length).toBe(1);
  });

  it('opens the note dialog with the note and the row it belongs to', () => {
    noteButton()!.click();

    expect(dialog.open).toHaveBeenCalledWith(
      NoteDialogComponent,
      jasmine.objectContaining({
        width: '480px',
        maxWidth: '95vw',
        data: { note: 'Ripe by Friday\nfrom the corner stall', description: 'Banana' },
      })
    );
  });

  it('does not open the editor behind the note dialog', () => {
    const editSpy = jasmine.createSpy('edit');
    component.edit.subscribe(editSpy);

    // The button sits inside the row's own click target, so without
    // stopPropagation the editor opens under the dialog every time.
    noteButton()!.click();

    expect(editSpy).not.toHaveBeenCalled();
  });

  it('still opens the editor when the row itself is clicked', () => {
    const editSpy = jasmine.createSpy('edit');
    component.edit.subscribe(editSpy);

    (fixture.nativeElement.querySelector('tr.table-row') as HTMLElement).click();

    expect(editSpy).toHaveBeenCalledWith(withNote);
  });

  it('offers the note in the actions menu of a row that has one', () => {
    openActionsMenu(0);

    const item = menuItems().find(el => el.textContent!.includes('transactions.viewNote'));
    expect(item).withContext('the menu route to the note').toBeDefined();

    item!.click();

    expect(dialog.open).toHaveBeenCalledWith(NoteDialogComponent, jasmine.any(Object));
  });

  it('leaves the note entry out of a row with nothing to read', () => {
    openActionsMenu(1);

    expect(menuItems().some(el => el.textContent!.includes('transactions.viewNote'))).toBeFalse();
  });

  it('offers the receipt in the actions menu of a row that has one', () => {
    openActionsMenu(0);

    const item = menuItems().find(el => el.textContent!.includes('transactions.viewReceipt'));
    expect(item).withContext('the menu route to the receipt').toBeDefined();

    item!.click();

    expect(dialog.open).toHaveBeenCalledWith(ReceiptViewerDialogComponent, jasmine.any(Object));
  });

  it('leaves the receipt entry out of a row with nothing to view', () => {
    openActionsMenu(1);

    expect(menuItems().some(el => el.textContent!.includes('transactions.viewReceipt'))).toBeFalse();
  });

  // A screen reader moving down the actions column hears each button's own
  // name, so "More actions" alone repeats once per row with nothing to say
  // which row the menu edits or deletes.
  it('names each row menu after the row it belongs to', () => {
    const triggers: HTMLElement[] = Array.from(fixture.nativeElement.querySelectorAll('.action-btn'));

    expect(triggers.map(trigger => trigger.getAttribute('aria-label'))).toEqual([
      'common.moreActionsFor:{"description":"Banana"}',
      'common.moreActionsFor:{"description":"Apple"}',
    ]);
  });

  // tc quotes a row's description in 「」 in its note and receipt buttons'
  // names, and the catalog's words for an untitled row would read, in
  // quotes, as its name: an untitled row is named by those words bare.
  for (const blank of ['', '   ']) {
    it(`names a row whose description is ${JSON.stringify(blank)} by the catalog's words, unquoted, in its note and receipt buttons in tc, and a titled row in quotes`, () => {
      const t = catalogTranslator('tc', { strict: true });
      (TestBed.inject(TranslationService) as jasmine.SpyObj<TranslationService>).t.and.callFake(catalogTranslator('tc'));
      const untitled = createTransaction({
        id: 'c',
        amount: 5,
        description: blank,
        note: 'no idea what this was',
        receiptUrl: 'https://storage.example.com/c.jpg',
      });
      fixture = TestBed.createComponent(TransactionListComponent);
      fixture.componentRef.setInput('transactions', [withNote, untitled]);
      fixture.detectChanges();

      const named = (selector: string) =>
        Array.from(fixture.nativeElement.querySelectorAll(selector)).map(button => accessibleName(button as HTMLElement));
      const [notes, receipts] = [named('.note-button'), named('.receipt-icon-button')];
      const nameless = t('transactions.untitledRow');
      expect([notes[0], receipts[0]]).withContext('Banana keeps its quotes (pin)')
        .toEqual(['查看「Banana」的備註', '查看「Banana」的收據']);
      expect([notes[1], receipts[1]].filter(name => !name?.includes(nameless)))
        .withContext("each names it by the catalog's words")
        .toEqual([]);
      expect([notes[1], receipts[1]].filter(name => name?.includes(`「${nameless}」`)))
        .withContext("the catalog's words in quotes")
        .toEqual([]);
    });
  }

  // The note and receipt icons repeat down the description column as well,
  // so each names the row it opens, and an untitled row by the catalog's
  // words for one rather than by nothing.
  for (const locale of ['en', 'ja', 'tc'] as const) {
    it(`names each row's note and receipt button by the row's description in ${locale}`, () => {
      const t = catalogTranslator(locale, { strict: true });
      const translation = TestBed.inject(TranslationService) as jasmine.SpyObj<TranslationService>;
      translation.t.and.callFake(catalogTranslator(locale));
      const untitled = createTransaction({
        id: 'c',
        amount: 5,
        description: '  ',
        note: 'no idea what this was',
        receiptUrl: 'https://storage.example.com/c.jpg',
      });
      fixture = TestBed.createComponent(TransactionListComponent);
      fixture.componentRef.setInput('transactions', [withNote, withoutNote, untitled]);
      fixture.detectChanges();

      const named = (selector: string) =>
        Array.from(fixture.nativeElement.querySelectorAll(selector)).map(button => accessibleName(button as HTMLElement));
      const nameless = t('transactions.untitledRow');
      const banana = t('common.quotedName', { name: 'Banana' });
      expect(named('.note-button')).toEqual([
        t('transactions.viewNoteFor', { description: banana }),
        t('transactions.viewNoteFor', { description: nameless }),
      ]);
      expect(named('.receipt-icon-button')).toEqual([
        t('transactions.viewReceiptFor', { description: banana }),
        t('transactions.viewReceiptFor', { description: nameless }),
      ]);
    });
  }

  // A row with a description is quoted by its delete confirm, trimmed, in
  // every locale: a split part by the part's own description.
  for (const locale of ['en', 'ja', 'tc'] as const) {
    it(`quotes a titled row's description in its delete confirm in ${locale}`, () => {
      const say = catalogTranslator(locale, { strict: true });
      dialog.open.and.returnValue({ afterClosed: () => of(false) } as never);
      speak(locale);
      const part = createTransaction({ id: 'd', amount: 2, description: ' Groceries  ', splitGroupId: 'group-1' });
      fixture = TestBed.createComponent(TransactionListComponent);
      fixture.componentRef.setInput('transactions', [withNote, part]);
      fixture.detectChanges();

      expect(deleteConfirm(0).message).toBe(say('transactions.deleteConfirmMessage', { description: 'Banana' }));
      expect(deleteConfirm(1).message).toBe(say('transactions.deleteSplitPartMessage', { description: 'Groceries' }));
    });
  }

  // The note a row opens is handed the description as stored and names the
  // row itself, as its buttons do, so the name follows a language switch
  // made while the note is open (note-dialog.component.spec.ts). Its delete
  // confirm, a sentence that quotes a titled row's description, asks about
  // this untitled transaction instead, since the catalog's words in quotes
  // would read as the row's own name.
  for (const blank of ['', '   ']) {
    describe(`a row whose description is ${JSON.stringify(blank)}`, () => {
      const untitled = createTransaction({ id: 'c', amount: 5, description: blank, note: 'no idea what this was' });
      const part = createTransaction({ id: 'd', amount: 2, description: blank, splitGroupId: 'group-1' });

      beforeEach(() => {
        speak('en');
        dialog.open.and.returnValue({ afterClosed: () => of(false) } as never);
        fixture = TestBed.createComponent(TransactionListComponent);
        fixture.componentRef.setInput('transactions', [untitled, part]);
        fixture.detectChanges();
      });

      it('hands its note dialog the description as stored, for the dialog to name in the language it is read in', () => {
        noteButton()!.click();

        expect(dialog.open).toHaveBeenCalledWith(
          NoteDialogComponent,
          jasmine.objectContaining({ data: { note: 'no idea what this was', description: blank } })
        );
      });

      // The menu was rendered in en; the confirm is read in the locale when
      // Delete is clicked, and Delete is found by its class, not its words.
      for (const locale of ['en', 'ja', 'tc'] as const) {
        it(`asks in its delete confirm in ${locale} about this untitled transaction, quoting nothing`, () => {
          const say = catalogTranslator(locale, { strict: true });
          speak(locale);

          const whole = deleteConfirm(0).message;
          const piece = deleteConfirm(1).message;

          expect(whole).toBe(say('transactions.deleteUntitledMessage'));
          expect(piece).toBe(say('transactions.deleteUntitledSplitPartMessage'));
          expect([whole, piece].filter(message => QUOTES.test(message))).toEqual([]);
        });
      }
    });
  }
});

/**
 * The description cell's receipt icon — the desktop table's only route to a
 * stored photo, and the one door proved against the real template rather
 * than at method level (the form and manager specs blank theirs).
 */
describe('TransactionListComponent desktop receipt doors', () => {
  let fixture: ComponentFixture<TransactionListComponent>;
  let dialog: jasmine.SpyObj<MatDialog>;

  const withReceipt = createTransaction({
    id: 'a',
    amount: 30,
    description: 'Banana',
    receiptUrl: 'https://storage.example.com/r0.jpg',
  });
  const withMultipleReceipts = createTransaction({
    id: 'b',
    amount: 20,
    description: 'Cherry',
    receiptUrl: 'https://storage.example.com/r1.jpg',
    receiptUrls: ['https://storage.example.com/r1.jpg', 'https://storage.example.com/r2.jpg'],
    receiptCount: 2,
  });
  const withoutReceipt = createTransaction({ id: 'c', amount: 10, description: 'Apple' });
  const txns: Transaction[] = [withReceipt, withMultipleReceipts, withoutReceipt];

  function receiptButtons(): HTMLElement[] {
    return Array.from(fixture.nativeElement.querySelectorAll('.receipt-icon-button'));
  }

  beforeEach(async () => {
    const currency = jasmine.createSpyObj('CurrencyService', ['formatCurrency', 'amountInBase']);
    currency.amountInBase.and.callFake(
      (t: { amount: number; amountInBaseCurrency?: number }) => t.amountInBaseCurrency ?? t.amount
    );
    currency.formatCurrency.and.callFake((a: number, c: string) => `${c} ${a}`);
    const dateFormat = jasmine.createSpyObj('DateFormatService', ['formatDate', 'formatRelativeDate']);
    dateFormat.formatDate.and.returnValue('date');
    dateFormat.formatRelativeDate.and.returnValue('rel');
    const categoryHelper = jasmine.createSpyObj('CategoryHelperService', [
      'getCategoryName', 'getCategoryIcon', 'getCategoryColor',
    ]);
    categoryHelper.getCategoryName.and.returnValue('Cat');
    categoryHelper.getCategoryIcon.and.returnValue('icon');
    categoryHelper.getCategoryColor.and.returnValue('#000');
    const translation = jasmine.createSpyObj('TranslationService', ['t']);
    translation.t.and.callFake(echoTranslation);
    dialog = jasmine.createSpyObj('MatDialog', ['open']);

    await TestBed.configureTestingModule({
      imports: [TransactionListComponent],
      providers: [
        { provide: TransactionWindowService, useValue: createMockWindowSource() },
        { provide: BreakpointObserver, useValue: { observe: () => of({ matches: true, breakpoints: {} }) } },
        { provide: CurrencyService, useValue: currency },
        { provide: AuthService, useValue: { currentUser: signal(createUser()) } },
        { provide: DateFormatService, useValue: dateFormat },
        { provide: CategoryHelperService, useValue: categoryHelper },
        { provide: TranslationService, useValue: translation },
        { provide: MatDialog, useValue: dialog },
        { provide: QuickAddService, useValue: jasmine.createSpyObj('QuickAddService', ['openAddTransaction']) },
        { provide: FirestoreService, useValue: NO_HOUSEHOLDS },
        provideNoMotion(),
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(TransactionListComponent);
    fixture.componentRef.setInput('transactions', txns);
    fixture.detectChanges();
  });

  it('renders a real button for a row with a receipt, never a link', () => {
    const buttons = receiptButtons();
    expect(buttons.map(button => button.tagName)).withContext('one button per row that has a receipt')
      .toEqual(['BUTTON', 'BUTTON']);
    expect(buttons.map(button => button.getAttribute('aria-label'))).toEqual([
      'transactions.viewReceiptFor:{"description":"Banana"}',
      'transactions.viewReceiptFor:{"description":"Cherry"}',
    ]);
    expect(fixture.nativeElement.querySelector('a.receipt-icon-link')).toBeNull();
    expect(fixture.nativeElement.querySelector('.receipt-icon-button[target]')).toBeNull();
  });

  it('shows no receipt control on a row with nothing stored', () => {
    // Two of the three rows carry a receipt; a count past that would mean
    // the row with nothing stored grew a button of its own.
    expect(receiptButtons().length).toBe(2);
  });

  it('still renders the image count badge past one image', () => {
    const badges = fixture.nativeElement.querySelectorAll('.receipt-count-badge');
    expect(badges.length).withContext('only the multi-image row gets a badge').toBe(1);
    expect((badges[0] as HTMLElement).textContent!.trim()).toBe('2');
  });

  it('opens the receipt viewer with the row it belongs to', () => {
    receiptButtons()[0].click();

    expect(dialog.open).toHaveBeenCalledWith(
      ReceiptViewerDialogComponent,
      jasmine.objectContaining({ data: jasmine.objectContaining({ transaction: withReceipt }) })
    );
  });

  it('does not open the editor behind the receipt viewer', () => {
    const component = fixture.componentInstance;
    const editSpy = jasmine.createSpy('edit');
    component.edit.subscribe(editSpy);

    // Same hazard as the note button: it sits inside the row's own click
    // target, so without stopPropagation the editor opens under the viewer.
    receiptButtons()[0].click();

    expect(editSpy).not.toHaveBeenCalled();
  });
});

/**
 * Where focus goes once a dialog a row's menu opened has closed: back to that
 * row's menu trigger, never to the document. The real MatDialog renders the
 * confirm under the app's own dialog providers, so the container's restore
 * runs as it does in the app, and the menu's entry has left the page by the
 * time the confirm is cancelled. Three rows, so the trigger focus lands on is
 * the one whose menu was opened, not merely the first on the page, and a row
 * that leaves has one row after it and one before it.
 *
 * A confirmed delete gives focus back to the row's menu button too. The page
 * hides the row as the confirm closes, in the same task (the cases under
 * 'when the page hides the row the moment its delete is confirmed'); the
 * cases before those hand the list its rows a render or more later
 * (setInput), which the list allows for though the page never does it, so
 * each step of the hand-off can be seen on its own. Once the row has gone,
 * taking that button with it, focus goes to the menu button of the row now
 * in its place, else the row before it, else the empty state's button. The swipe drawer's Delete is the third door: the drawer shuts on
 * the press, which hides that button, so the confirm, cancelled or not, gives
 * focus to the row's menu button instead, as from the menus.
 */
describe('TransactionListComponent focus after a dialog a row menu opened (real template)', () => {
  let fixture: ComponentFixture<TransactionListComponent>;

  /**
   * Three rows, so the menu button focus lands on is the opened row's and not merely the first on the
   * page, and a row that leaves has one row after it and one before it.
   */
  const txns: Transaction[] = [
    createTransaction({ id: 'a', amount: 30, description: 'Banana' }),
    createTransaction({ id: 'b', amount: 10, description: 'Apple' }),
    createTransaction({ id: 'c', amount: 20, description: 'Cherry' }),
  ];
  const [banana, apple, cherry] = txns;

  for (const [door, desktop, triggerSelector, swipe] of [
    ['the desktop actions menu', true, '.action-btn', false],
    ["the phone's trailing menu", false, '.row-menu-btn', false],
    ["the phone's swipe drawer", false, '.row-menu-btn', true],
  ] as const) {
    describe(door, () => {
      let deleted: jasmine.Spy;

      /** A row's menu button: the trigger of a menu door, and where every door's hand-off lands. */
      function menuButton(id: string): HTMLElement {
        const button = (fixture.nativeElement as HTMLElement)
          .querySelector<HTMLElement>(`[data-tx-id="${id}"] ${triggerSelector}`);
        expect(button).withContext(`row ${id}'s menu button`).not.toBeNull();
        return button!;
      }

      /** The stand-in window source the list reads, whose edges a case moves. */
      function windowSource(): ReturnType<typeof createMockWindowSource> {
        return TestBed.inject(TransactionWindowService) as unknown as ReturnType<typeof createMockWindowSource>;
      }

      /**
       * Hands the list its rows and lets every render hook run, as the page's refresh would. A case
       * outside 'when the page hides the row the moment its delete is confirmed' calls it a render or
       * more after a confirm has closed, which the list allows for though the page never does, so each
       * step of the hand-off shows on its own.
       */
      function show(rows: readonly Transaction[]): void {
        fixture.componentRef.setInput('transactions', rows);
        fixture.detectChanges();
        TestBed.tick();
      }

      /**
       * The drawer's Delete, pressed. A synthetic click moves no focus, so it
       * is focused first, as a press focuses it; the drawer need not be
       * opened for that, since it shuts itself on the press either way, and
       * the confirm gives focus to the row's menu button, not to this one.
       */
      async function pressDrawerDelete(button: HTMLElement): Promise<MatDialogRef<unknown>> {
        const dialog = TestBed.inject(MatDialog);
        const before = new Set(dialog.openDialogs);
        button.focus();
        expect(document.activeElement).withContext("focus, on the drawer's Delete").toBe(button);
        button.click();
        fixture.detectChanges();
        TestBed.tick();
        const ref = dialog.openDialogs.find(open => !before.has(open));
        expect(ref).withContext('the confirm the drawer opened').toBeDefined();
        await firstValueFrom(ref!.afterOpened());
        expect(document.getElementById(ref!.id)?.contains(document.activeElement))
          .withContext('focus, in the dialog')
          .toBeTrue();
        return ref!;
      }

      /** Opens row `id`'s Delete confirm from this door: its menu's entry, or its drawer's Delete. */
      function openConfirmOf(id: string): Promise<MatDialogRef<unknown>> {
        if (!swipe) return pressMenuEntry(fixture, menuButton(id), '.menu-item-destructive');
        const button = (fixture.nativeElement as HTMLElement)
          .querySelector<HTMLElement>(`[data-tx-id="${id}"] .swipe-action-delete`);
        expect(button).withContext(`row ${id}'s drawer Delete`).not.toBeNull();
        return pressDrawerDelete(button!);
      }

      /** Presses one of the open confirm's two buttons and lets the close and every render hook run. */
      async function answerConfirm(ref: MatDialogRef<unknown>, answer: 'cancel' | 'delete'): Promise<void> {
        const buttons = document.getElementById(ref.id)?.querySelectorAll<HTMLElement>('mat-dialog-actions button');
        const button = buttons?.[answer === 'cancel' ? 0 : 1];
        expect(button?.textContent?.trim()).withContext(`the confirm's ${answer}`).toBe(`common.${answer}`);
        const closed = firstValueFrom(ref.afterClosed());
        button!.click();
        TestBed.tick();

        expect(await closed).withContext(answer === 'delete' ? 'confirmed' : 'cancelled').toBe(answer === 'delete');
        fixture.detectChanges();
        TestBed.tick();
      }

      /**
       * Deletes row `id` from this door, confirmed, and gives back the row's
       * menu button, where the confirm has put focus back while the row is
       * still listed: the trigger of a menu door, and for the drawer, which
       * shut on the press, the menu button in place of its own Delete.
       */
      async function confirmDeleteOf(id: string): Promise<HTMLElement> {
        await answerConfirm(await openConfirmOf(id), 'delete');

        expect(deleted).toHaveBeenCalledOnceWith(jasmine.objectContaining({ id }));
        expect(document.activeElement)
          .withContext("focus, on the row's menu button while its row is still listed")
          .toBe(menuButton(id));
        return menuButton(id);
      }

      beforeEach(async () => {
        const currency = jasmine.createSpyObj('CurrencyService', ['formatCurrency', 'amountInBase']);
        currency.amountInBase.and.callFake(
          (t: { amount: number; amountInBaseCurrency?: number }) => t.amountInBaseCurrency ?? t.amount
        );
        currency.formatCurrency.and.callFake((a: number, c: string) => `${c} ${a}`);
        const dateFormat = jasmine.createSpyObj('DateFormatService', ['formatDate', 'formatRelativeDate']);
        dateFormat.formatDate.and.returnValue('date');
        dateFormat.formatRelativeDate.and.returnValue('rel');
        const categoryHelper = jasmine.createSpyObj('CategoryHelperService', [
          'getCategoryName', 'getCategoryIcon', 'getCategoryColor',
        ]);
        categoryHelper.getCategoryName.and.returnValue('Cat');
        categoryHelper.getCategoryIcon.and.returnValue('icon');
        categoryHelper.getCategoryColor.and.returnValue('#000');

        await TestBed.configureTestingModule({
          imports: [TransactionListComponent],
          providers: [
            { provide: TransactionWindowService, useValue: createMockWindowSource() },
            { provide: BreakpointObserver, useValue: { observe: () => of({ matches: desktop, breakpoints: {} }) } },
            { provide: CurrencyService, useValue: currency },
            { provide: AuthService, useValue: { currentUser: signal(createUser()) } },
            { provide: DateFormatService, useValue: dateFormat },
            { provide: CategoryHelperService, useValue: categoryHelper },
            { provide: TranslationService, useValue: createTranslationStub() },
            { provide: QuickAddService, useValue: jasmine.createSpyObj('QuickAddService', ['openAddTransaction']) },
            { provide: FirestoreService, useValue: NO_HOUSEHOLDS },
            provideAppDialogs(),
            provideNoMotion(),
          ],
        }).compileComponents();

        fixture = TestBed.createComponent(TransactionListComponent);
        fixture.componentRef.setInput('transactions', txns);
        fixture.detectChanges();
        deleted = jasmine.createSpy('delete');
        fixture.componentInstance.delete.subscribe(deleted);
      });

      afterEach(closeEveryDialog);

      it("hands focus to the row's menu button when its Delete confirm is cancelled", async () => {
        const buttons = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>(triggerSelector));
        expect(buttons.length).withContext("each row's menu button").toBe(3);

        await answerConfirm(await openConfirmOf('b'), 'cancel');

        expect(deleted).not.toHaveBeenCalled();
        expect(document.activeElement)
          .withContext("focus, on the second row's menu button, not the first on the page")
          .toBe(buttons[1]);
      });

      it('puts focus on the menu button of the row now in the place of the one deleted', async () => {
        await confirmDeleteOf('b');

        show([banana, cherry]);

        expect(document.activeElement)
          .withContext("focus, on the menu button of the row that followed, now second")
          .toBe(menuButton('c'));

        // Handed on once: the row is no longer followed, so a later change of
        // the list leaves focus where it is, even on the document.
        (document.activeElement as HTMLElement).blur();
        show([cherry]);

        expect(document.activeElement)
          .withContext('focus, left on the document by a later list change')
          .toBe(document.body);
      });

      it("puts focus on the menu button of the row before when the last row is deleted", async () => {
        await confirmDeleteOf('c');

        show([banana, apple]);

        expect(document.activeElement)
          .withContext("focus, on the menu button of the row now last")
          .toBe(menuButton('b'));
      });

      it('puts focus on the menu button of the last row left when the refresh takes more than the row deleted', async () => {
        await confirmDeleteOf('c');

        show([banana]);

        expect(document.activeElement)
          .withContext('focus, on the menu button of the only row left')
          .toBe(menuButton('a'));
      });

      it("puts focus on the empty state's button when the only row is deleted", async () => {
        show([banana]);
        await confirmDeleteOf('a');

        show([]);

        const add = (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>('app-empty-state button');
        expect(add).withContext("the empty state's button").not.toBeNull();
        expect(document.activeElement).withContext("focus, on the empty state's button").toBe(add);
      });

      // A filter only the loaded rows are matched against (search, tags, an
      // amount) can leave a page with no row while older ones are still to
      // load: the list shows neither a row nor its empty state until they do.
      it("waits for the empty state when the only row leaves a list still loading", async () => {
        show([banana]);
        await confirmDeleteOf('a');
        windowSource().reachedEnd.set(false);

        show([]);

        const host = fixture.nativeElement as HTMLElement;
        expect(host.querySelector('app-empty-state')).withContext('the empty state, while rows are still to load').toBeNull();
        expect(document.activeElement).withContext('focus, on the document while nothing is listed').toBe(document.body);

        windowSource().reachedEnd.set(true);
        fixture.detectChanges();
        TestBed.tick();

        const add = host.querySelector<HTMLElement>('app-empty-state button');
        expect(add).withContext("the empty state's button").not.toBeNull();
        expect(document.activeElement).withContext("focus, on the empty state's button once it shows").toBe(add);
      });

      it('waits for rows when the only row leaves a list still loading', async () => {
        show([banana]);
        await confirmDeleteOf('a');
        windowSource().reachedEnd.set(false);
        show([]);
        expect(document.activeElement).withContext('focus, on the document while nothing is listed').toBe(document.body);

        show([cherry]);

        expect(document.activeElement)
          .withContext('focus, on the menu button of the first row to load')
          .toBe(menuButton('c'));
      });

      it('hands focus to Retry when the only row leaves a list whose next page failed', async () => {
        show([banana]);
        await confirmDeleteOf('a');
        windowSource().reachedEnd.set(false);
        windowSource().loadError.set('next');

        show([]);

        const host = fixture.nativeElement as HTMLElement;
        const retry = host.querySelector<HTMLElement>('.edge-row button');
        expect(retry).withContext("the next page's Retry").not.toBeNull();
        expect(document.activeElement).withContext("focus, on the next page's Retry").toBe(retry);

        windowSource().loadError.set(null);
        fixture.detectChanges();
        TestBed.tick();
        expect(host.querySelector('.edge-row button'))
          .withContext('Retry, gone as the refresh the delete starts at the end of its Undo window begins')
          .toBeNull();
        expect(document.activeElement).withContext('focus, on the document while that refresh loads').toBe(document.body);

        windowSource().reachedEnd.set(true);
        show([cherry]);

        expect(document.activeElement)
          .withContext('focus, on the menu button of the first row that refresh lists')
          .toBe(menuButton('c'));

        (document.activeElement as HTMLElement).blur();
        show([apple]);

        expect(document.activeElement)
          .withContext('focus, left on the document by a later list change: handed on to a row once, the row is followed no more')
          .toBe(document.body);
      });

      it('follows a press of that Retry to the next Retry when the page fails again, and to the first row once it loads', async () => {
        show([banana]);
        await confirmDeleteOf('a');
        windowSource().reachedEnd.set(false);
        windowSource().loadError.set('next');
        show([]);
        const host = fixture.nativeElement as HTMLElement;

        /** Presses the Retry holding focus, and lets the window start loading the page again. */
        function pressRetry(): void {
          const retry = host.querySelector<HTMLElement>('.edge-row button');
          expect(document.activeElement).withContext("focus, on the next page's Retry").toBe(retry);
          retry!.click();
          windowSource().loadError.set(null);
          windowSource().fetchingEdge.set('next');
          fixture.detectChanges();
          TestBed.tick();
          expect(host.querySelector('.edge-row mat-spinner')).withContext("the next page's spinner, in Retry's place").not.toBeNull();
          expect(document.activeElement).withContext('focus, on the document while the page loads').toBe(document.body);
        }

        pressRetry();
        windowSource().fetchingEdge.set(null);
        windowSource().loadError.set('next');
        fixture.detectChanges();
        TestBed.tick();

        const again = host.querySelector<HTMLElement>('.edge-row button');
        expect(again).withContext("the next page's Retry, back once the page failed again").not.toBeNull();
        expect(document.activeElement).withContext('focus, on the Retry of the page that failed again').toBe(again);

        pressRetry();
        windowSource().fetchingEdge.set(null);
        windowSource().reachedEnd.set(true);
        show([cherry]);

        expect(windowSource().retry).withContext('the window, asked to load the page again on each press').toHaveBeenCalledTimes(2);
        expect(document.activeElement)
          .withContext('focus, on the menu button of the first row the page loaded')
          .toBe(menuButton('c'));
      });

      it('hands focus to Retry when the row leaves as a refresh fails', async () => {
        const ref = await openConfirmOf('b');
        windowSource().loadError.set('initial');
        show([banana, cherry]);
        const host = fixture.nativeElement as HTMLElement;
        expect(host.querySelector('[data-tx-id]')).withContext('a row, while the failed load hides them all').toBeNull();
        expect(document.getElementById(ref.id)?.contains(document.activeElement))
          .withContext('focus, in the confirm as the refresh fails, not in the list')
          .toBeTrue();

        await answerConfirm(ref, 'delete');

        expect(deleted).toHaveBeenCalledOnceWith(jasmine.objectContaining({ id: 'b' }));
        const retry = host.querySelector<HTMLElement>('.initial-error button');
        expect(retry).withContext("the list's Retry").not.toBeNull();
        expect(document.activeElement)
          .withContext("focus, on the list's Retry once the confirm has closed, not on the page")
          .toBe(retry);

        windowSource().loadError.set(null);
        show([banana, cherry]);

        expect(host.querySelector('.initial-error')).withContext("the list's Retry, gone as a load starts").toBeNull();
        expect(document.activeElement)
          .withContext('focus, on the menu button of the row that followed once the rows show again')
          .toBe(menuButton('c'));
      });

      it('moves focus from the row it was handed to onto Retry when the refresh after the delete fails', async () => {
        await confirmDeleteOf('b');
        show([banana, cherry]);
        expect(document.activeElement)
          .withContext('focus, on the menu button of the row that followed')
          .toBe(menuButton('c'));

        windowSource().loadError.set('initial');
        fixture.detectChanges();
        TestBed.tick();

        const host = fixture.nativeElement as HTMLElement;
        expect(host.querySelector('[data-tx-id]')).withContext('a row, while the failed load hides them all').toBeNull();
        const retry = host.querySelector<HTMLElement>('.initial-error button');
        expect(retry).withContext("the list's Retry").not.toBeNull();
        expect(document.activeElement)
          .withContext("focus, on the list's Retry once the refresh the delete starts at the end of its Undo window failed")
          .toBe(retry);
      });

      for (const [edge, page] of [['prev', 'previous'], ['next', 'next']] as const) {
        it(`lands on the row now in its place, ahead of Retry, when the ${page} page failed and rows remain`, async () => {
          await confirmDeleteOf('b');
          windowSource()[edge === 'prev' ? 'reachedStart' : 'reachedEnd'].set(false);
          windowSource().loadError.set(edge);

          show([banana, cherry]);

          const host = fixture.nativeElement as HTMLElement;
          expect(host.querySelector('.edge-row button')).withContext(`the ${page} page's Retry`).not.toBeNull();
          expect(document.activeElement)
            .withContext('focus, on the menu button of the row that followed, not on Retry')
            .toBe(menuButton('c'));
        });
      }

      it('hands focus to the Retry above when the only row leaves a list whose previous page failed', async () => {
        show([banana]);
        await confirmDeleteOf('a');
        windowSource().reachedStart.set(false);
        windowSource().loadError.set('prev');

        show([]);

        const host = fixture.nativeElement as HTMLElement;
        const retry = host.querySelector<HTMLElement>('.edge-row button');
        expect(retry).withContext("the previous page's Retry").not.toBeNull();
        expect(host.querySelector('.window-sentinel + .edge-row button'))
          .withContext('the Retry right below the top edge')
          .toBe(retry);
        expect(document.activeElement).withContext("focus, on the previous page's Retry").toBe(retry);
      });

      it('waits under the spinner of a next page still loading, and hands focus to its Retry once that page fails', async () => {
        show([banana]);
        await confirmDeleteOf('a');
        windowSource().reachedEnd.set(false);
        windowSource().fetchingEdge.set('next');

        show([]);

        const host = fixture.nativeElement as HTMLElement;
        expect(host.querySelector('.edge-row mat-spinner')).withContext("the next page's spinner").not.toBeNull();
        expect(host.querySelector('.edge-row button')).withContext('a button in an edge row while the page loads').toBeNull();
        expect(document.activeElement).withContext('focus, on the document while the page loads').toBe(document.body);

        windowSource().fetchingEdge.set(null);
        windowSource().loadError.set('next');
        fixture.detectChanges();
        TestBed.tick();

        const retry = host.querySelector<HTMLElement>('.edge-row button');
        expect(retry).withContext("the next page's Retry").not.toBeNull();
        expect(document.activeElement).withContext("focus, on the next page's Retry once that page failed").toBe(retry);
      });

      it("hands focus to the list's Retry when the only row leaves a list still loading and its load fails", async () => {
        show([banana]);
        await confirmDeleteOf('a');
        windowSource().reachedEnd.set(false);

        show([]);

        const host = fixture.nativeElement as HTMLElement;
        expect(host.querySelector('app-empty-state')).withContext('the empty state, while rows are still to load').toBeNull();
        expect(document.activeElement).withContext('focus, on the document while nothing is listed').toBe(document.body);

        windowSource().loadError.set('initial');
        fixture.detectChanges();
        TestBed.tick();

        const retry = host.querySelector<HTMLElement>('.initial-error button');
        expect(retry).withContext("the list's Retry").not.toBeNull();
        expect(document.activeElement).withContext("focus, on the list's Retry once the list's load failed").toBe(retry);
      });

      it("cancels a held Enter's repeats on the Retry it handed focus to", async () => {
        show([banana]);
        await confirmDeleteOf('a');
        windowSource().reachedEnd.set(false);
        windowSource().loadError.set('next');

        show([]);

        const retry = (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>('.edge-row button');
        expect(document.activeElement).withContext("focus, on the next page's Retry").toBe(retry);
        expect(pressKey(document.activeElement!, 'Enter', { repeat: true }).defaultPrevented)
          .withContext("a held Enter's repeat")
          .toBeTrue();
        expect(windowSource().retry).withContext('Retry, pressed by the repeat').not.toHaveBeenCalled();
      });

      it('leaves focus the reader took off Retry where it is when the rows load in its place', async () => {
        show([banana]);
        await confirmDeleteOf('a');
        windowSource().reachedEnd.set(false);
        windowSource().loadError.set('next');
        show([]);
        expect(document.activeElement)
          .withContext("focus, on the next page's Retry")
          .toBe((fixture.nativeElement as HTMLElement).querySelector<HTMLElement>('.edge-row button'));
        const elsewhere = document.createElement('button');
        elsewhere.type = 'button';
        elsewhere.textContent = 'Search';
        document.body.append(elsewhere);
        try {
          elsewhere.focus();

          windowSource().loadError.set(null);
          fixture.detectChanges();
          TestBed.tick();
          windowSource().reachedEnd.set(true);
          show([cherry]);

          expect(document.activeElement).withContext('focus, where the reader put it').toBe(elsewhere);
        } finally {
          elsewhere.remove();
        }
      });

      it('leaves focus on the document when a load fails with focus nowhere in the list, as a first load can', () => {
        (document.activeElement as HTMLElement | null)?.blur();
        expect(document.activeElement).withContext('focus, on the document as the list shows').toBe(document.body);

        windowSource().loadError.set('initial');
        fixture.detectChanges();
        TestBed.tick();

        const host = fixture.nativeElement as HTMLElement;
        expect(host.querySelector('.initial-error button')).withContext("the list's Retry").not.toBeNull();
        expect(document.activeElement).withContext('focus, left on the document').toBe(document.body);
      });

      it('follows a row still listed once its confirm has closed as rows load above it', async () => {
        // The page never leaves a confirmed row listed (the rows loaded while
        // the confirm is open are held below), but the list follows one that
        // stays: the row in its place is the one that followed it, not the
        // one now at the index it was confirmed at.
        const own = await confirmDeleteOf('b');
        const earlier = createTransaction({ id: 'z', amount: 5, description: 'Date' });
        show([earlier, ...txns]);
        expect(document.activeElement)
          .withContext("focus, still on the row's menu button while its row is listed")
          .toBe(own);

        show([earlier, banana, cherry]);

        expect(document.activeElement)
          .withContext('focus, on the menu button of the row that followed, now third')
          .toBe(menuButton('c'));
      });

      it('lands on the row that followed when rows load above it in the change the row leaves', async () => {
        await confirmDeleteOf('b');
        const earlier = createTransaction({ id: 'z', amount: 5, description: 'Date' });

        show([earlier, banana, cherry]);

        expect(document.activeElement)
          .withContext('focus, on the menu button of the row that followed, now third, not the row now second')
          .toBe(menuButton('c'));
      });

      it('lands on the row before when the row that followed goes too in the change the row leaves', async () => {
        await confirmDeleteOf('b');
        const fig = createTransaction({ id: 'y', amount: 6, description: 'Fig' });
        const date = createTransaction({ id: 'z', amount: 5, description: 'Date' });

        show([fig, date, banana]);

        expect(document.activeElement)
          .withContext('focus, on the menu button of the row before, now third, not the row now second')
          .toBe(menuButton('a'));
      });

      it('lands on the row now at its place when neither row beside it is listed any more', async () => {
        await confirmDeleteOf('b');
        const elderberry = createTransaction({ id: 'd', amount: 40, description: 'Elderberry' });
        const grape = createTransaction({ id: 'e', amount: 50, description: 'Grape' });

        show([elderberry, grape]);

        expect(document.activeElement)
          .withContext('focus, on the menu button of the row now second, where the row stood')
          .toBe(menuButton('e'));
      });

      it('takes a row loaded below the last row while it is listed for the row that followed it', async () => {
        const own = await confirmDeleteOf('c');
        const elderberry = createTransaction({ id: 'd', amount: 40, description: 'Elderberry' });
        show([...txns, elderberry]);
        expect(document.activeElement)
          .withContext("focus, still on the row's menu button while its row is listed")
          .toBe(own);

        show([banana, apple, elderberry]);

        expect(document.activeElement)
          .withContext('focus, on the menu button of the row loaded below it, the row that followed it as it left')
          .toBe(menuButton('d'));
      });

      it('lands on the row before the last row, not on rows loaded below it in the change it leaves', async () => {
        await confirmDeleteOf('c');
        const elderberry = createTransaction({ id: 'd', amount: 40, description: 'Elderberry' });
        const grape = createTransaction({ id: 'e', amount: 50, description: 'Grape' });

        show([banana, apple, elderberry, grape]);

        expect(document.activeElement)
          .withContext('focus, on the menu button of the row before, as with no page loaded below, not the row now third')
          .toBe(menuButton('b'));
      });

      it('follows a row its Undo brought back no more, though rows load above it as it leaves again', async () => {
        const own = await confirmDeleteOf('b');
        fixture.componentInstance.deleteUndone('b');
        fixture.detectChanges();
        TestBed.tick();
        expect(document.activeElement).withContext('focus, still on the menu button of the row brought back').toBe(own);
        expect(windowSource().requestScrollTo).toHaveBeenCalledOnceWith('b');
        own.blur();
        const earlier = createTransaction({ id: 'z', amount: 5, description: 'Date' });

        show([earlier, banana, cherry]);

        expect(document.activeElement)
          .withContext('focus, left on the document: the row its Undo brought back is followed no more, nor are its neighbours')
          .toBe(document.body);
      });

      it('keeps the place a row had as its confirm opened, when the row leaves while it is open', async () => {
        const ref = await openConfirmOf('b');
        show([banana, cherry]);

        await answerConfirm(ref, 'delete');

        expect(deleted).toHaveBeenCalledOnceWith(jasmine.objectContaining({ id: 'b' }));
        expect(document.activeElement)
          .withContext('focus, on the menu button of the row that followed it')
          .toBe(menuButton('c'));
      });

      it('leaves focus where the reader moved it before the row left', async () => {
        await confirmDeleteOf('b');
        const moved = menuButton('a');
        moved.focus();

        show([banana, cherry]);

        expect(document.activeElement).withContext('focus, where the reader put it').toBe(moved);
      });

      it('stops following a row whose delete failed', async () => {
        await confirmDeleteOf('b');
        fixture.componentInstance.deleteFailed('b');

        // The row stays, and leaves later for a reason of its own: a filter,
        // or the window trimming it as the reader scrolls.
        show([banana, cherry]);

        expect(document.activeElement)
          .withContext('focus, left on the document, since no delete took the row')
          .toBe(document.body);
      });

      it("keeps following the row when another row's delete is reported failed", async () => {
        await confirmDeleteOf('b');
        fixture.componentInstance.deleteFailed('a');

        show([banana, cherry]);

        expect(document.activeElement)
          .withContext('focus, on the menu button of the row that followed, now second')
          .toBe(menuButton('c'));
      });

      // The page hides a confirmed row at once, while its delete waits out
      // the Undo window, so the row leaves as the confirm closes.
      describe('when the page hides the row the moment its delete is confirmed', () => {
        let scrolledTo: jasmine.Spy;

        /** Row `id`'s delete, confirmed, with the row hidden as the page hides it. */
        async function confirmAndHide(id: string): Promise<void> {
          deleted.and.callFake(() => fixture.componentRef.setInput('transactions', txns.filter(row => row.id !== id)));
          await answerConfirm(await openConfirmOf(id), 'delete');
          expect(deleted).toHaveBeenCalledOnceWith(jasmine.objectContaining({ id }));
        }

        /** The page brings row `id` back and tells the list why. */
        function bringBack(id: string, why: 'deleteUndone' | 'deleteFailed'): void {
          fixture.componentRef.setInput('transactions', txns);
          fixture.componentInstance[why](id);
          fixture.detectChanges();
          TestBed.tick();
        }

        beforeEach(() => {
          scrolledTo = spyOn(HTMLElement.prototype, 'scrollIntoView');
        });

        it('hands focus on as the confirm closes', async () => {
          await confirmAndHide('b');

          expect(document.activeElement)
            .withContext('focus, on the menu button of the row that followed, now second')
            .toBe(menuButton('c'));
        });

        it('lands on the row that followed when rows loaded above it while its confirm was open', async () => {
          const earlier = createTransaction({ id: 'z', amount: 5, description: 'Date' });
          const ref = await openConfirmOf('b');
          // A scroll prefetch lands while the confirm is open: the row moves
          // down a place.
          show([earlier, ...txns]);
          deleted.and.callFake(() => fixture.componentRef.setInput('transactions', [earlier, banana, cherry]));

          await answerConfirm(ref, 'delete');

          expect(deleted).toHaveBeenCalledOnceWith(jasmine.objectContaining({ id: 'b' }));
          expect(document.activeElement)
            .withContext('focus, on the menu button of the row that followed, now third, not the row before')
            .toBe(menuButton('c'));
        });

        it('lands on the row that followed when the window trimmed rows above it while its confirm was open', async () => {
          const earlier = createTransaction({ id: 'z', amount: 5, description: 'Date' });
          const later = createTransaction({ id: 'd', amount: 40, description: 'Elderberry' });
          show([earlier, ...txns, later]);
          const ref = await openConfirmOf('b');
          // A scroll down trims the window's top while the confirm is open:
          // the row moves up a place.
          show([...txns, later]);
          deleted.and.callFake(() => fixture.componentRef.setInput('transactions', [banana, cherry, later]));

          await answerConfirm(ref, 'delete');

          expect(deleted).toHaveBeenCalledOnceWith(jasmine.objectContaining({ id: 'b' }));
          expect(document.activeElement)
            .withContext('focus, on the menu button of the row that followed, now second, not the one after it')
            .toBe(menuButton('c'));
        });

        it("after Undo, puts focus that dropped back on the row's menu button and scrolls to the row", async () => {
          await confirmAndHide('b');
          (document.activeElement as HTMLElement).blur();

          bringBack('b', 'deleteUndone');

          expect(document.activeElement).withContext("focus, on the restored row's menu button").toBe(menuButton('b'));
          expect(windowSource().requestScrollTo).toHaveBeenCalledOnceWith('b');
          const row = (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>('[data-tx-id="b"]');
          expect(row).withContext('the restored row').not.toBeNull();
          expect(scrolledTo.calls.mostRecent()?.object as HTMLElement | undefined)
            .withContext('the row scrolled into view')
            .toBe(row!);
        });

        it('after Undo, leaves focus where the reader put it, and still scrolls to the row', async () => {
          await confirmAndHide('b');
          const moved = menuButton('a');
          moved.focus();

          bringBack('b', 'deleteUndone');

          expect(document.activeElement).withContext('focus, where the reader put it').toBe(moved);
          expect(windowSource().requestScrollTo).toHaveBeenCalledOnceWith('b');
        });

        it('after Undo pressed in the notice, moves focus off the notice as it leaves', async () => {
          await confirmAndHide('b');
          // The notice lives outside the list, in the overlay, and its Undo
          // keeps focus while the notice plays its way out, which Material
          // marks on the container as the notice starts to leave.
          const notice = document.createElement('div');
          notice.className = 'mat-mdc-snack-bar-container';
          notice.setAttribute('mat-exit', '');
          const undo = document.createElement('button');
          notice.append(undo);
          document.body.append(notice);
          try {
            undo.focus();
            expect(document.activeElement).withContext('focus, on Undo').toBe(undo);

            bringBack('b', 'deleteUndone');

            expect(document.activeElement).withContext("focus, on the restored row's menu button").toBe(menuButton('b'));
          } finally {
            notice.remove();
          }
        });

        it('after a failed delete, offers focus to the row that came back and scrolls to it', async () => {
          await confirmAndHide('b');
          (document.activeElement as HTMLElement).blur();

          bringBack('b', 'deleteFailed');

          expect(document.activeElement).withContext("focus, on the returned row's menu button").toBe(menuButton('b'));
          expect(windowSource().requestScrollTo).toHaveBeenCalledOnceWith('b');
        });

        it("after a failed delete, leaves focus in the next row's Undo notice, which is still up", async () => {
          await confirmAndHide('b');
          // The row's own notice went as its delete began; the one up now is
          // the next row's, whose opening began that delete, and the reader
          // is in it to press its Undo.
          const notice = document.createElement('div');
          notice.className = 'mat-mdc-snack-bar-container';
          const undo = document.createElement('button');
          notice.append(undo);
          document.body.append(notice);
          try {
            undo.focus();
            expect(document.activeElement).withContext("focus, on the next row's Undo").toBe(undo);

            bringBack('b', 'deleteFailed');

            expect(document.activeElement).withContext("focus, still on the next row's Undo").toBe(undo);
            expect(windowSource().requestScrollTo).toHaveBeenCalledOnceWith('b');
          } finally {
            notice.remove();
          }
        });
      });
    });
  }
});

describe("TransactionListComponent a first load that failed: its words said at once, and focus after its Retry (real template)", () => {
  let fixture: ComponentFixture<TransactionListComponent>;
  let host: HTMLElement;
  let windowSource: ReturnType<typeof createMockWindowSource>;

  const banana = createTransaction({ id: 'a', amount: 30, description: 'Banana' });
  const apple = createTransaction({ id: 'b', amount: 10, description: 'Apple' });
  const cherry = createTransaction({ id: 'c', amount: 20, description: 'Cherry' });

  async function render(desktop: boolean, rows: readonly Transaction[] = []): Promise<void> {
    await TestBed.configureTestingModule({
      imports: [TransactionListComponent],
      providers: [
        { provide: TransactionWindowService, useValue: windowSource },
        { provide: BreakpointObserver, useValue: { observe: () => of({ matches: desktop, breakpoints: {} }) } },
        {
          provide: CurrencyService,
          useValue: { formatCurrency: (a: number, c: string) => `${c} ${a}`, amountInBase: (t: { amount: number }) => t.amount },
        },
        { provide: AuthService, useValue: { currentUser: signal(createUser()) } },
        { provide: DateFormatService, useValue: { formatDate: () => 'date', formatRelativeDate: () => 'rel' } },
        {
          provide: CategoryHelperService,
          useValue: { getCategoryName: () => 'Cat', getCategoryIcon: () => 'icon', getCategoryColor: () => '#000' },
        },
        { provide: TranslationService, useValue: createTranslationStub() },
        { provide: MatDialog, useValue: jasmine.createSpyObj('MatDialog', ['open']) },
        { provide: QuickAddService, useValue: jasmine.createSpyObj('QuickAddService', ['openAddTransaction']) },
        { provide: FirestoreService, useValue: NO_HOUSEHOLDS },
        provideNoMotion(),
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(TransactionListComponent);
    host = fixture.nativeElement as HTMLElement;
    document.body.appendChild(host);
    show(rows);
  }

  /** Hands the list its rows and lets every render hook run, as the page does once the window publishes. */
  function show(rows: readonly Transaction[]): void {
    fixture.componentRef.setInput('transactions', rows);
    fixture.detectChanges();
    TestBed.tick();
  }

  /** Focuses the list's Retry and presses it; the window clears its failure as the load starts, as the real one does. */
  function pressRetry(): void {
    const retry = host.querySelector<HTMLElement>('.initial-error button');
    expect(retry).withContext("the list's Retry").not.toBeNull();
    retry!.focus();
    retry!.click();
    expect(windowSource.retry).withContext('the window, asked to load again').toHaveBeenCalledTimes(1);
    fixture.detectChanges();
    TestBed.tick();
    expect(host.querySelector('.initial-error')).withContext("the list's Retry, gone as the load starts").toBeNull();
    expect(document.activeElement).withContext('focus, on the document while the load runs').toBe(document.body);
  }

  /** The load Retry started has landed: the window counts one more reset and publishes its rows. */
  function landWith(rows: readonly Transaction[]): void {
    windowSource.reachedEnd.set(true);
    windowSource.resetSeq.update(seq => seq + 1);
    show(rows);
  }

  /**
   * The load Retry started has landed a full first page that a search, tag
   * or amount leaves with no row: the window counts one more reset, lists
   * nothing and fills on, its next page loading under a spinner.
   */
  function landStillFilling(): void {
    windowSource.reachedEnd.set(false);
    windowSource.fetchingEdge.set('next');
    windowSource.resetSeq.update(seq => seq + 1);
    show([]);
    expect(host.querySelector('app-empty-state')).withContext('the empty state, while the list fills').toBeNull();
    expect(host.querySelector('.edge-row button')).withContext('a button in an edge row while the list fills').toBeNull();
    expect(document.activeElement).withContext('focus, on the document while the list fills').toBe(document.body);
  }

  beforeEach(() => {
    windowSource = createMockWindowSource();
    windowSource.reachedEnd.set(false);
    windowSource.loadError.set('initial');
    windowSource.retry.and.callFake(async () => windowSource.loadError.set(null));
  });

  afterEach(() => {
    host?.remove();
  });

  for (const [view, desktop, menu] of [['phone', false, '.row-menu-btn'], ['desktop', true, '.action-btn']] as const) {
    it(`says the load failed in an alert, its Retry outside it, on the ${view} view`, async () => {
      await render(desktop);
      const alert = host.querySelector('.initial-error [role="alert"]');
      expect(alert?.textContent?.trim()).withContext('the words in the alert').toBe('transactions.loadMoreError');
      expect(alert?.querySelector('button')).withContext('Retry, inside the alert').toBeNull();
      expect(host.querySelector('.initial-error button')).withContext("the list's Retry").not.toBeNull();
    });

    it(`hands focus to the first row's menu button once the load its Retry started lands, on the ${view} view`, async () => {
      await render(desktop);
      pressRetry();

      landWith([cherry, apple]);

      expect(document.activeElement)
        .withContext('focus, on the menu button of the first row the load listed')
        .toBe(host.querySelector(`[data-tx-id="c"] ${menu}`));
    });

    it(`waits past the rows a failed reset left in the window for the load its Retry started, on the ${view} view`, async () => {
      await render(desktop, [banana, apple]);
      pressRetry();
      expect(host.querySelector('[data-tx-id="a"]')).withContext('a row the window still held, shown while the load runs').not.toBeNull();

      landWith([cherry]);

      expect(document.activeElement)
        .withContext('focus, on the menu button of the first row the load listed, not one it replaced')
        .toBe(host.querySelector(`[data-tx-id="c"] ${menu}`));
    });

    it(`waits while the load its Retry started fills past a search, tag or amount, then hands focus to the first row it lists, on the ${view} view`, async () => {
      await render(desktop);
      pressRetry();
      landStillFilling();

      windowSource.fetchingEdge.set(null);
      windowSource.reachedEnd.set(true);
      show([cherry]);

      expect(document.activeElement)
        .withContext('focus, on the menu button of the first row the fill listed')
        .toBe(host.querySelector(`[data-tx-id="c"] ${menu}`));
    });
  }

  it("hands focus to the empty state's button when the load its Retry started fills to the end with no row", async () => {
    await render(false);
    pressRetry();
    landStillFilling();

    windowSource.fetchingEdge.set(null);
    windowSource.reachedEnd.set(true);
    show([]);

    const add = host.querySelector<HTMLElement>('app-empty-state button');
    expect(add).withContext("the empty state's button").not.toBeNull();
    expect(document.activeElement).withContext("focus, on the empty state's button once the fill ended").toBe(add);
  });

  it("hands focus to the next page's Retry when a page fails while the load its Retry started fills", async () => {
    await render(false);
    pressRetry();
    landStillFilling();

    windowSource.fetchingEdge.set(null);
    windowSource.loadError.set('next');
    fixture.detectChanges();
    TestBed.tick();

    const retry = host.querySelector<HTMLElement>('.edge-row button');
    expect(retry).withContext("the next page's Retry").not.toBeNull();
    expect(document.activeElement).withContext("focus, on the next page's Retry once that page failed").toBe(retry);
  });

  it("hands focus to the empty state's button when the load its Retry started lands with no row", async () => {
    await render(false);
    pressRetry();

    landWith([]);

    const add = host.querySelector<HTMLElement>('app-empty-state button');
    expect(add).withContext("the empty state's button").not.toBeNull();
    expect(document.activeElement).withContext("focus, on the empty state's button").toBe(add);
  });

  it('hands focus to the Retry that shows again when the load its Retry started fails again', async () => {
    await render(false);
    pressRetry();

    windowSource.loadError.set('initial');
    show([]);

    const again = host.querySelector<HTMLElement>('.initial-error button');
    expect(again).withContext("the list's Retry, back").not.toBeNull();
    expect(document.activeElement).withContext('focus, on the Retry of the load that failed again').toBe(again);
  });

  it('leaves focus the reader put elsewhere while the load ran where it is', async () => {
    await render(false);
    pressRetry();
    const elsewhere = document.createElement('button');
    elsewhere.type = 'button';
    elsewhere.textContent = 'Search';
    document.body.append(elsewhere);
    try {
      elsewhere.focus();

      landWith([cherry]);

      expect(document.activeElement).withContext('focus, where the reader put it').toBe(elsewhere);
    } finally {
      elsewhere.remove();
    }
  });
});

/**
 * The category cell — the desktop table's stand-in for the mobile row's
 * description badge — since no query backs the group, the badge is driven
 * purely by the field the row already carries.
 */
describe('TransactionListComponent desktop category cell', () => {
  let fixture: ComponentFixture<TransactionListComponent>;

  const part = createTransaction({ id: 'a', amount: 30, description: 'Banana', splitGroupId: 'group-1' });
  const whole = createTransaction({ id: 'b', amount: 10, description: 'Apple' });
  const txns: Transaction[] = [part, whole];

  beforeEach(async () => {
    const currency = jasmine.createSpyObj('CurrencyService', ['formatCurrency', 'amountInBase']);
    currency.amountInBase.and.callFake(
      (t: { amount: number; amountInBaseCurrency?: number }) => t.amountInBaseCurrency ?? t.amount
    );
    currency.formatCurrency.and.callFake((a: number, c: string) => `${c} ${a}`);
    const dateFormat = jasmine.createSpyObj('DateFormatService', ['formatDate', 'formatRelativeDate']);
    dateFormat.formatDate.and.returnValue('date');
    dateFormat.formatRelativeDate.and.returnValue('rel');
    const categoryHelper = jasmine.createSpyObj('CategoryHelperService', [
      'getCategoryName', 'getCategoryIcon', 'getCategoryColor',
    ]);
    categoryHelper.getCategoryName.and.returnValue('Cat');
    categoryHelper.getCategoryIcon.and.returnValue('icon');
    categoryHelper.getCategoryColor.and.returnValue('#000');
    const translation = jasmine.createSpyObj('TranslationService', ['t']);
    translation.t.and.callFake((k: string) => k);

    await TestBed.configureTestingModule({
      imports: [TransactionListComponent],
      providers: [
        { provide: TransactionWindowService, useValue: createMockWindowSource() },
        { provide: BreakpointObserver, useValue: { observe: () => of({ matches: true, breakpoints: {} }) } },
        { provide: CurrencyService, useValue: currency },
        { provide: AuthService, useValue: { currentUser: signal(createUser()) } },
        { provide: DateFormatService, useValue: dateFormat },
        { provide: CategoryHelperService, useValue: categoryHelper },
        { provide: TranslationService, useValue: translation },
        { provide: MatDialog, useValue: jasmine.createSpyObj('MatDialog', ['open']) },
        { provide: QuickAddService, useValue: jasmine.createSpyObj('QuickAddService', ['openAddTransaction']) },
        { provide: FirestoreService, useValue: NO_HOUSEHOLDS },
        provideNoMotion(),
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(TransactionListComponent);
    fixture.componentRef.setInput('transactions', txns);
    fixture.detectChanges();
  });

  it('marks a split part in the category cell, and leaves a whole purchase unmarked', () => {
    const cells: HTMLElement[] = Array.from(fixture.nativeElement.querySelectorAll('.category-cell'));
    expect(cells.length).toBe(2);

    const indicator = cells[0].querySelector('.split-indicator');
    expect(indicator).not.toBeNull();
    expect(indicator!.getAttribute('role')).toBe('img');
    expect(indicator!.getAttribute('aria-label')).toBe('transactions.splitPart');
    // MatIcon hides itself from assistive technology unless the template
    // says otherwise; without a literal override the label above is never read.
    expect(indicator!.getAttribute('aria-hidden')).toBe('false');

    expect(cells[1].querySelector('.split-indicator')).toBeNull();
  });
});

/**
 * Each sortable column header describes its action to a screen reader as the
 * CDK's AriaDescriber does: a hidden message the header's button names in
 * `aria-describedby`. Material's own text is the English word "Sort", read to
 * a reader of any language unless the template binds the account's words.
 */
describe('TransactionListComponent desktop sort headers', () => {
  let fixture: ComponentFixture<TransactionListComponent>;

  beforeEach(async () => {
    const currency = jasmine.createSpyObj('CurrencyService', ['formatCurrency', 'amountInBase']);
    currency.amountInBase.and.callFake(
      (t: { amount: number; amountInBaseCurrency?: number }) => t.amountInBaseCurrency ?? t.amount
    );
    currency.formatCurrency.and.callFake((a: number, c: string) => `${c} ${a}`);
    const dateFormat = jasmine.createSpyObj('DateFormatService', ['formatDate', 'formatRelativeDate']);
    dateFormat.formatDate.and.returnValue('date');
    dateFormat.formatRelativeDate.and.returnValue('rel');
    const categoryHelper = jasmine.createSpyObj('CategoryHelperService', [
      'getCategoryName', 'getCategoryIcon', 'getCategoryColor',
    ]);
    categoryHelper.getCategoryName.and.returnValue('Cat');
    categoryHelper.getCategoryIcon.and.returnValue('icon');
    categoryHelper.getCategoryColor.and.returnValue('#000');
    const translation = jasmine.createSpyObj('TranslationService', ['t']);
    translation.t.and.callFake((k: string) => k);

    await TestBed.configureTestingModule({
      imports: [TransactionListComponent],
      providers: [
        { provide: TransactionWindowService, useValue: createMockWindowSource() },
        { provide: BreakpointObserver, useValue: { observe: () => of({ matches: true, breakpoints: {} }) } },
        { provide: CurrencyService, useValue: currency },
        { provide: AuthService, useValue: { currentUser: signal(createUser()) } },
        { provide: DateFormatService, useValue: dateFormat },
        { provide: CategoryHelperService, useValue: categoryHelper },
        { provide: TranslationService, useValue: translation },
        { provide: MatDialog, useValue: jasmine.createSpyObj('MatDialog', ['open']) },
        { provide: QuickAddService, useValue: jasmine.createSpyObj('QuickAddService', ['openAddTransaction']) },
        { provide: FirestoreService, useValue: NO_HOUSEHOLDS },
        provideNoMotion(),
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(TransactionListComponent);
    fixture.componentRef.setInput('transactions', [createTransaction({ id: 'a', description: 'Apple' })]);
    fixture.detectChanges();
  });

  /** The text of every message a sort header's button is described by. */
  const described = (button: Element): (string | undefined)[] =>
    (button.getAttribute('aria-describedby') ?? '')
      .split(' ')
      .filter(id => id.length > 0)
      .map(id => document.getElementById(id)?.textContent?.trim());

  it('describes the sort action of the date, description and amount columns with the catalog key', () => {
    const buttons: Element[] = Array.from(
      fixture.nativeElement.querySelectorAll('th[mat-sort-header] .mat-sort-header-container')
    );

    expect(buttons.length).withContext('the sortable columns').toBe(3);
    for (const [index, button] of buttons.entries()) {
      expect(described(button)).withContext(`the description of sortable column ${index + 1}`).toEqual(['transactions.sortBy']);
    }
  });
});

/**
 * The three inline controls a table cell can carry are all glyph-sized (32,
 * 32, 18), too small on their own for the 40px floor. Each carries a
 * clamped `::after` overhang instead of fattening the glyph box itself — the
 * same idiom as transaction-preview-table.overflow.spec.ts, reconstructed
 * the same way, since a pseudo-element has no rect of its own to measure.
 * The fixture is attached to the document so the pseudo box has geometry;
 * detached elements never get layout.
 */
describe('TransactionListComponent desktop hit boxes', () => {
  let fixture: ComponentFixture<TransactionListComponent>;
  let host: HTMLElement;

  const withNote = createTransaction({
    id: 'a',
    amount: 30,
    description: 'Banana',
    note: 'Ripe by Friday',
    receiptUrl: 'https://storage.example.com/r.jpg',
  });
  const withoutNote = createTransaction({ id: 'b', amount: 10, description: 'Apple' });
  const txns: Transaction[] = [withNote, withoutNote];

  /**
   * The button's target, read as its rect less its `::after` insets: a pseudo-element has no rect of
   * its own, and the host is attached to the document since a detached element gets no layout.
   */
  function hitBox(el: HTMLElement): { width: number; height: number } {
    const rect = el.getBoundingClientRect();
    const after = getComputedStyle(el, '::after');
    return {
      width: rect.width
        - parseFloat(after.getPropertyValue('inset-inline-start'))
        - parseFloat(after.getPropertyValue('inset-inline-end')),
      height: rect.height - parseFloat(after.top) - parseFloat(after.bottom),
    };
  }

  beforeEach(async () => {
    const currency = jasmine.createSpyObj('CurrencyService', ['formatCurrency', 'amountInBase']);
    currency.amountInBase.and.callFake(
      (t: { amount: number; amountInBaseCurrency?: number }) => t.amountInBaseCurrency ?? t.amount
    );
    currency.formatCurrency.and.callFake((a: number, c: string) => `${c} ${a}`);
    const dateFormat = jasmine.createSpyObj('DateFormatService', ['formatDate', 'formatRelativeDate']);
    dateFormat.formatDate.and.returnValue('date');
    dateFormat.formatRelativeDate.and.returnValue('rel');
    const categoryHelper = jasmine.createSpyObj('CategoryHelperService', [
      'getCategoryName', 'getCategoryIcon', 'getCategoryColor',
    ]);
    categoryHelper.getCategoryName.and.returnValue('Cat');
    categoryHelper.getCategoryIcon.and.returnValue('icon');
    categoryHelper.getCategoryColor.and.returnValue('#000');
    const translation = jasmine.createSpyObj('TranslationService', ['t']);
    translation.t.and.callFake((k: string) => k);

    await TestBed.configureTestingModule({
      imports: [TransactionListComponent],
      providers: [
        { provide: TransactionWindowService, useValue: createMockWindowSource() },
        { provide: BreakpointObserver, useValue: { observe: () => of({ matches: true, breakpoints: {} }) } },
        { provide: CurrencyService, useValue: currency },
        { provide: AuthService, useValue: { currentUser: signal(createUser()) } },
        { provide: DateFormatService, useValue: dateFormat },
        { provide: CategoryHelperService, useValue: categoryHelper },
        { provide: TranslationService, useValue: translation },
        { provide: MatDialog, useValue: jasmine.createSpyObj('MatDialog', ['open']) },
        { provide: QuickAddService, useValue: jasmine.createSpyObj('QuickAddService', ['openAddTransaction']) },
        { provide: FirestoreService, useValue: NO_HOUSEHOLDS },
        provideNoMotion(),
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(TransactionListComponent);
    host = fixture.nativeElement as HTMLElement;
    document.body.appendChild(host);
    fixture.componentRef.setInput('transactions', txns);
    fixture.detectChanges();
  });

  afterEach(() => {
    host?.remove();
  });

  it('reaches 40px on the note button through the overhang while the glyph box stays 32', () => {
    const button = host.querySelector('.note-button') as HTMLElement;
    const box = button.getBoundingClientRect();
    expect(box.width).withContext('note button glyph box width unchanged').toBeCloseTo(32, 0);
    expect(box.height).withContext('note button glyph box height unchanged').toBeCloseTo(32, 0);

    const hit = hitBox(button);
    expect(hit.width).withContext('note button hit area width').toBeGreaterThanOrEqual(40);
    expect(hit.height).withContext('note button hit area height').toBeGreaterThanOrEqual(40);
  });

  it('reaches 40px on the receipt icon through the overhang while the visible box stays 32', () => {
    const button = host.querySelector('.receipt-icon-button') as HTMLElement;
    const box = button.getBoundingClientRect();
    expect(box.width).withContext('receipt icon visible box width unchanged').toBeCloseTo(32, 0);
    expect(box.height).withContext('receipt icon visible box height unchanged').toBeCloseTo(32, 0);

    const hit = hitBox(button);
    expect(hit.width).withContext('receipt icon hit area width').toBeGreaterThanOrEqual(40);
    expect(hit.height).withContext('receipt icon hit area height').toBeGreaterThanOrEqual(40);
  });

  it("keeps the receipt icon's overhang out of the note button's visible box", () => {
    const note = host.querySelector('.note-button') as HTMLElement;
    const receipt = host.querySelector('.receipt-icon-button') as HTMLElement;
    const noteRect = note.getBoundingClientRect();
    const receiptRect = receipt.getBoundingClientRect();
    const receiptAfter = getComputedStyle(receipt, '::after');
    const receiptHitLeft = receiptRect.left + parseFloat(receiptAfter.getPropertyValue('inset-inline-start'));

    expect(receiptHitLeft)
      .withContext("receipt hit box must not reach left of the note button's visible right edge")
      .toBeGreaterThanOrEqual(noteRect.right);
  });

  it('reaches 40px on the row actions trigger through the overhang while the glyph box stays 32', () => {
    const button = host.querySelectorAll('.action-btn')[0] as HTMLElement;
    const box = button.getBoundingClientRect();
    expect(box.width).withContext('action button glyph box width unchanged').toBeCloseTo(32, 0);
    expect(box.height).withContext('action button glyph box height unchanged').toBeCloseTo(32, 0);

    const hit = hitBox(button);
    expect(hit.width).withContext('action button hit area width').toBeGreaterThanOrEqual(40);
    expect(hit.height).withContext('action button hit area height').toBeGreaterThanOrEqual(40);
  });

  describe('where a tap on the row actions trigger lands', () => {
    keepThePageWhereFound();

    it("takes a tap 20px from the row actions trigger's centre each way, its box 32, in the page's 24px gutter", () => {
      host.style.padding = '24px';
      const button = host.querySelector<HTMLElement>('.action-btn');
      expect(button).withContext('the first row actions trigger').not.toBeNull();
      if (!button) return;
      const box = button.getBoundingClientRect();
      expect(box.width).withContext("the trigger's box's width").toBeCloseTo(32, 0);
      expect(box.height).withContext("the trigger's box's height").toBeCloseTo(32, 0);
      expectTapsWithin(button, 40);
    });
  });
});

/**
 * 704px is the floor .desktop-table's own comment derives: 720 (the content
 * width at the 768px breakpoint) less up to 16px a classic scrollbar takes
 * from .main-container. Below that floor the table would need its own
 * horizontal scrollbar just to clear a scrollbar one level up.
 */
describe('TransactionListComponent desktop table width floor', () => {
  let fixture: ComponentFixture<TransactionListComponent>;
  let host: HTMLElement;
  let dateFormat: jasmine.SpyObj<DateFormatService>;

  const txns: Transaction[] = [createTransaction({ id: 'a', amount: 10, description: 'Apple' })];

  beforeEach(async () => {
    const currency = jasmine.createSpyObj('CurrencyService', ['formatCurrency', 'amountInBase']);
    currency.amountInBase.and.callFake(
      (t: { amount: number; amountInBaseCurrency?: number }) => t.amountInBaseCurrency ?? t.amount
    );
    currency.formatCurrency.and.callFake((a: number, c: string) => `${c} ${a}`);
    dateFormat = jasmine.createSpyObj('DateFormatService', ['formatDate', 'formatRelativeDate']);
    dateFormat.formatDate.and.returnValue('date');
    dateFormat.formatRelativeDate.and.returnValue('rel');
    const categoryHelper = jasmine.createSpyObj('CategoryHelperService', [
      'getCategoryName', 'getCategoryIcon', 'getCategoryColor',
    ]);
    categoryHelper.getCategoryName.and.returnValue('Cat');
    categoryHelper.getCategoryIcon.and.returnValue('icon');
    categoryHelper.getCategoryColor.and.returnValue('#000');
    // Real header text, not the raw keys the other suites in this file get
    // away with: table-layout is auto, so an unrealistically long header
    // string (the key itself) stretches a column past what real English
    // ever asks of it, and the floor this measures would come out wrong.
    const HEADER_LABELS: Record<string, string> = {
      'transactions.date': 'Date',
      'transactions.category': 'Category',
      'transactions.description': 'Description',
      'transactions.amount': 'Amount',
    };
    const translation = jasmine.createSpyObj('TranslationService', ['t']);
    translation.t.and.callFake((k: string) => HEADER_LABELS[k] ?? k);

    await TestBed.configureTestingModule({
      imports: [TransactionListComponent],
      providers: [
        { provide: TransactionWindowService, useValue: createMockWindowSource() },
        { provide: BreakpointObserver, useValue: { observe: () => of({ matches: true, breakpoints: {} }) } },
        { provide: CurrencyService, useValue: currency },
        { provide: AuthService, useValue: { currentUser: signal(createUser()) } },
        { provide: DateFormatService, useValue: dateFormat },
        { provide: CategoryHelperService, useValue: categoryHelper },
        { provide: TranslationService, useValue: translation },
        { provide: MatDialog, useValue: jasmine.createSpyObj('MatDialog', ['open']) },
        { provide: QuickAddService, useValue: jasmine.createSpyObj('QuickAddService', ['openAddTransaction']) },
        { provide: FirestoreService, useValue: NO_HOUSEHOLDS },
        provideNoMotion(),
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(TransactionListComponent);
    host = fixture.nativeElement as HTMLElement;
    host.style.display = 'block';
    host.style.width = '704px';
    document.body.appendChild(host);
    fixture.componentRef.setInput('transactions', txns);
    fixture.detectChanges();
  });

  afterEach(() => {
    host?.remove();
  });

  it('fits the desktop table at its floor width without a sideways scrollbar', () => {
    const scroll = host.querySelector('.table-scroll') as HTMLElement;
    expect(scroll.scrollWidth)
      .withContext('table-scroll scrollWidth vs clientWidth at the 704px floor')
      .toBeLessThanOrEqual(scroll.clientWidth + 1);
  });

  /**
   * A row older than a week shows a short localized date: 10月11日 in ja, and
   * the same string in tc. The date column's 90 px box leaves 66 px of text,
   * which holds it at the default font scale, but the text grows with the
   * account's font scale and the box did not: at Large (1.15) a four-digit
   * date ran onto a second line, and at Extra large (1.3) a three-digit one
   * too. CJK text breaks between any two characters, so the cell's min-content
   * stayed small and the auto table layout never widened the column for it.
   *
   * Karma serves none of the app's fonts, so the host is pinned to Verdana,
   * whose digits the Linux runner's DejaVu Sans matches; the table's cells
   * take their face from the --mat-sys tokens rather than from the host. CJK
   * glyphs fall back to whatever face the machine has, and to a narrower
   * missing-glyph box where there is none, so the four-digit date at Extra
   * large is the one wide enough to wrap in either.
   */
  describe('a Japanese date at the larger font scales', () => {
    /**
     * The runner's face, pinned on the host and on the tokens the cells take their face from. A CJK
     * glyph still falls back to whatever face the machine has, or to a narrower missing-glyph box where
     * there is none, so the four-digit date at Extra large is the one wide enough to wrap on either.
     */
    const FACE = "Verdana, 'DejaVu Sans', sans-serif";

    afterEach(() => document.documentElement.style.removeProperty('--app-font-scale'));

    /** The date cells of one row per date in `shown`, at the given font scale. */
    function renderDates(shown: string[], scale: number): HTMLElement[] {
      document.documentElement.style.setProperty('--app-font-scale', String(scale));
      host.style.fontFamily = FACE;
      for (const token of ['--mat-sys-body-medium-font', '--mat-sys-title-small-font']) {
        host.style.setProperty(token, FACE);
      }
      dateFormat.formatRelativeDate.and.callFake(date => shown[(date as Timestamp).toMillis()]);
      fixture.componentRef.setInput(
        'transactions',
        shown.map((_, i) => createTransaction({ id: `d${i}`, amount: 10, description: 'Apple', date: Timestamp.fromMillis(i) }))
      );
      fixture.detectChanges();
      const cells = Array.from(host.querySelectorAll<HTMLElement>('td .date-text'));
      expect(cells.map(cell => cell.textContent?.trim()).sort()).withContext('the dates shown').toEqual([...shown].sort());
      return cells;
    }

    /** Each date on one line, and the table still inside its 704 px floor. */
    function expectOneLineEach(cells: HTMLElement[], scale: number): void {
      for (const cell of cells) {
        expect(textLines(cell)).withContext(`${cell.textContent?.trim()} at ${scale}: lines`).toBe(1);
      }
      const scroll = host.querySelector('.table-scroll') as HTMLElement;
      expect(scroll.scrollWidth)
        .withContext(`at ${scale}: table-scroll scrollWidth vs clientWidth at the 704px floor`)
        .toBeLessThanOrEqual(scroll.clientWidth + 1);
    }

    it('keeps a four-digit date on one line at the Large font scale', () => {
      expectOneLineEach(renderDates(['10月11日'], 1.15), 1.15);
    });

    it('keeps three- and four-digit dates on one line at the Extra large font scale', () => {
      expectOneLineEach(renderDates(['10月1日', '10月11日'], 1.3), 1.3);
    });
  });
});

describe('TransactionListComponent the row a save lands on, marked still where motion is reduced', () => {
  let fixture: ComponentFixture<TransactionListComponent>;
  let host: HTMLElement;

  const txns: Transaction[] = [
    createTransaction({ id: 'a', amount: 30, description: 'Banana' }),
    createTransaction({ id: 'b', amount: 10, description: 'Apple' }),
  ];

  async function render(desktop: boolean): Promise<void> {
    await TestBed.configureTestingModule({
      imports: [TransactionListComponent],
      providers: [
        { provide: TransactionWindowService, useValue: createMockWindowSource() },
        { provide: BreakpointObserver, useValue: { observe: () => of({ matches: desktop, breakpoints: {} }) } },
        {
          provide: CurrencyService,
          useValue: { formatCurrency: (a: number, c: string) => `${c} ${a}`, amountInBase: (t: { amount: number }) => t.amount },
        },
        { provide: AuthService, useValue: { currentUser: signal(createUser()) } },
        { provide: DateFormatService, useValue: { formatDate: () => 'date', formatRelativeDate: () => 'rel' } },
        {
          provide: CategoryHelperService,
          useValue: { getCategoryName: () => 'Cat', getCategoryIcon: () => 'icon', getCategoryColor: () => '#000' },
        },
        { provide: TranslationService, useValue: { t: (k: string) => k } },
        { provide: MatDialog, useValue: jasmine.createSpyObj('MatDialog', ['open']) },
        { provide: QuickAddService, useValue: jasmine.createSpyObj('QuickAddService', ['openAddTransaction']) },
        { provide: FirestoreService, useValue: NO_HOUSEHOLDS },
        provideNoMotion(),
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(TransactionListComponent);
    host = fixture.nativeElement as HTMLElement;
    document.body.appendChild(host);
    fixture.componentRef.setInput('transactions', txns);
    fixture.detectChanges();
  }

  /** Marks row `id` as the one a save landed on, as the list does once it has scrolled to it, and lets its flash run out. */
  function landOn(id: string | null): HTMLElement | null {
    fixture.componentInstance.highlightedId.set(id);
    fixture.detectChanges();
    settleAnimations(document);
    return host.querySelector<HTMLElement>('[data-tx-id="a"]');
  }

  /** The background of row b, which no save lands on in these cases. */
  const unmarked = (): string => getComputedStyle(host.querySelector('[data-tx-id="b"]')!).backgroundColor;

  afterEach(() => {
    document.documentElement.classList.remove('reduced-motion');
    host?.remove();
  });

  for (const [view, desktop] of [['phone', false], ['desktop', true]] as const) {
    it(`keeps the ${view} row a save lands on in --surface-muted while it is marked, under the in-app reduced motion, and lets it go with the mark`, async () => {
      await render(desktop);
      document.documentElement.classList.add('reduced-motion');

      const row = landOn('a');
      expect(row?.classList.contains('row-highlight')).withContext('the row the save landed on, marked').toBeTrue();
      expectToken(row, '--surface-muted', `the ${view} row, its flash collapsed to a frame`, 'background-color');

      landOn(null);
      expect(row ? getComputedStyle(row).backgroundColor : null)
        .withContext(`the ${view} row once the mark is let go, against a row never marked`)
        .toBe(unmarked());
    });

    it(`flashes the ${view} row for two seconds where motion is not reduced, and holds no mark past the flash`, async () => {
      await render(desktop);
      fixture.componentInstance.highlightedId.set('a');
      fixture.detectChanges();
      const row = host.querySelector<HTMLElement>('[data-tx-id="a"]');
      const flash = row?.getAnimations().find(animation => /(^|_)row-flash$/.test((animation as CSSAnimation).animationName));
      expect(flash?.effect?.getComputedTiming().duration).withContext('the flash, ms').toBe(2000);

      settleAnimations(document);
      expect(row ? getComputedStyle(row).backgroundColor : null)
        .withContext(`the ${view} row once its flash has run, against a row never marked`)
        .toBe(unmarked());
    });
  }

  it("keeps the mark still under the system's reduced motion too, as the stylesheet's own query says", async () => {
    await render(false);
    const still = styleRules().filter(
      ({ media, rule }) =>
        media?.includes('prefers-reduced-motion: reduce') &&
        /\.row-highlight\[_ngcontent-[^\]]+\]/.test(rule.selectorText) &&
        rule.style.backgroundColor === 'var(--surface-muted)'
    );
    expect(still.length).withContext("the list's still mark under prefers-reduced-motion").toBe(1);
  });
});

describe("TransactionListComponent desktop tag chips, three and a +N after the description cell's words, each a typed word kept whole", () => {
  /** The face the cases measure in, since Karma serves none of the app's fonts; the Linux runner's DejaVu Sans matches Verdana. */
  const FACE = "Verdana, 'DejaVu Sans', sans-serif";
  let fixture: ComponentFixture<TransactionListComponent>;
  let host: HTMLElement;

  const tagged = createTransaction({
    id: 'tagged',
    amount: 123,
    description: 'Weekly grocery run',
    tags: ['weekly-grocery-run', 'organic-produce', 'household-supplies', 'travel', 'reimbursable'],
  });

  beforeEach(async () => {
    const currency = jasmine.createSpyObj('CurrencyService', ['formatCurrency', 'amountInBase']);
    currency.amountInBase.and.callFake((t: { amount: number }) => t.amount);
    currency.formatCurrency.and.callFake((a: number, c: string) => `${c} ${a}`);
    const dateFormat = jasmine.createSpyObj('DateFormatService', ['formatDate', 'formatRelativeDate']);
    dateFormat.formatRelativeDate.and.returnValue('Today');
    const categoryHelper = jasmine.createSpyObj('CategoryHelperService', [
      'getCategoryName', 'getCategoryIcon', 'getCategoryColor',
    ]);
    categoryHelper.getCategoryName.and.returnValue('Groceries');
    categoryHelper.getCategoryIcon.and.returnValue('icon');
    categoryHelper.getCategoryColor.and.returnValue('#000');

    await TestBed.configureTestingModule({
      imports: [TransactionListComponent],
      providers: [
        { provide: TransactionWindowService, useValue: createMockWindowSource() },
        { provide: BreakpointObserver, useValue: { observe: () => of({ matches: true, breakpoints: {} }) } },
        { provide: CurrencyService, useValue: currency },
        { provide: AuthService, useValue: { currentUser: signal(createUser()) } },
        { provide: DateFormatService, useValue: dateFormat },
        { provide: CategoryHelperService, useValue: categoryHelper },
        { provide: TranslationService, useValue: createTranslationStub({ t: catalogTranslator('en') }) },
        { provide: MatDialog, useValue: jasmine.createSpyObj('MatDialog', ['open']) },
        { provide: QuickAddService, useValue: jasmine.createSpyObj('QuickAddService', ['openAddTransaction']) },
        { provide: FirestoreService, useValue: NO_HOUSEHOLDS },
        provideNoMotion(),
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(TransactionListComponent);
    host = fixture.nativeElement as HTMLElement;
    host.style.display = 'block';
    host.style.fontFamily = FACE;
    for (const token of ['--mat-sys-body-medium-font', '--mat-sys-title-small-font']) {
      host.style.setProperty(token, FACE);
    }
    document.body.appendChild(host);
    fixture.componentRef.setInput('transactions', [tagged]);
    fixture.detectChanges();
  });

  afterEach(() => {
    host?.remove();
  });

  /** Sets the table's width and reads each chip there: its word on one line, inside its box and inside the cell's content; returns the chips. */
  function chipsAt(width: number): HTMLElement[] {
    host.style.width = `${width}px`;
    const cell = host.querySelector<HTMLElement>('td.col-description');
    const chips = Array.from(host.querySelectorAll<HTMLElement>('.cell-tags .tag-chip'));
    expect(chips.map(chip => chip.textContent?.trim()))
      .withContext('the chips shown')
      .toEqual(['weekly-grocery-run', 'organic-produce', 'household-supplies', '+2']);
    expect(cell).withContext('the description cell').not.toBeNull();
    if (!cell) return chips;
    const end = cell.getBoundingClientRect().right - parseFloat(getComputedStyle(cell).paddingInlineEnd);
    for (const chip of chips) {
      const word = chip.textContent?.trim();
      expect(textLines(chip)).withContext(`${word}: its lines`).toBe(1);
      expect(chip.scrollWidth).withContext(`${word}: its words, px, against its box`).toBeLessThanOrEqual(chip.clientWidth);
      expect(chip.getBoundingClientRect().right).withContext(`${word}: its end, px, against the cell's content end`).toBeLessThanOrEqual(end + 0.5);
    }
    return chips;
  }

  /**
   * How many lines the chips stand on, in their order: a chip that starts
   * below the bottom of every chip before it opens a new line. Tops alone
   * cannot tell, since the row centres chips of unequal height on one line.
   */
  function linesOf(chips: readonly HTMLElement[]): number {
    let lines = 0;
    let bottom = -Infinity;
    for (const box of chips.map(chip => chip.getBoundingClientRect())) {
      if (box.top >= bottom - 0.5) lines++;
      bottom = Math.max(bottom, box.bottom);
    }
    return lines;
  }

  it("wraps a tag chip with no room left onto the next line whole, each chip's word on one line, in a 704 px table", () => {
    const chips = chipsAt(704);
    expect(linesOf(chips)).withContext('the lines the chips stand on').toBeGreaterThan(1);
  });

  it('keeps the tag chips side by side on one line, each word whole, in a 1024 px table', () => {
    const chips = chipsAt(1024);
    expect(linesOf(chips)).withContext('the lines the chips stand on').toBe(1);
  });
});

/** How long a case waits for the sharing code before it fails on that rather than on its own timeout. */
const SHARING_LOAD_BOUND_MS = 2_000;

/**
 * Records each load of the sharing code RowSharingService starts from now on
 * (its dynamic import of LedgerShareService), and returns a wait that ends
 * once every load recorded so far has arrived. A case waits on the load
 * itself rather than a count of turns: the first case to load the code waits
 * on the module's fetch, which no zone tracks, and on a loaded machine that
 * outlasts any fixed count. A load still out after SHARING_LOAD_BOUND_MS
 * fails an expectation that says so. Call it once the component is created.
 */
function recordSharingLoads(): () => Promise<void> {
  // The loader is private; the spy only records what it returns.
  const sharing = TestBed.inject(RowSharingService) as unknown as {
    loadLedger: (failed: () => string) => Promise<unknown>;
  };
  const loads = spyOn(sharing, 'loadLedger').and.callThrough();
  return async () => {
    let bound: ReturnType<typeof setTimeout> | undefined;
    const outOfTime = new Promise<'still loading'>(resolve => {
      bound = setTimeout(() => resolve('still loading'), SHARING_LOAD_BOUND_MS);
    });
    const arrived = Promise.all(loads.calls.all().map(call => call.returnValue)).then(() => 'arrived' as const);
    const outcome = await Promise.race([arrived, outOfTime]);
    clearTimeout(bound);
    expect(outcome).withContext('the sharing code each share run loads').toBe('arrived');
  };
}

/**
 * The row menu's door to sharing, on both views. The memberships come from
 * the account's own index (FirestoreService stands in for it); the shares
 * change through the sharing code, reached lazily, which LedgerShareService
 * stands in for.
 */
describe('TransactionListComponent sharing', () => {
  let fixture: ComponentFixture<TransactionListComponent>;
  let dialog: jasmine.SpyObj<MatDialog>;
  let index: Record<string, unknown>[];
  let ledger: jasmine.SpyObj<Pick<LedgerShareService, 'share' | 'unshare'>>;
  let notifications: jasmine.SpyObj<NotificationService>;
  let windowSource: ReturnType<typeof createMockWindowSource>;
  let desktop: boolean;
  let online: ReturnType<typeof signal<boolean>>;
  let analytics: jasmine.SpyObj<AnalyticsService>;
  let sharingLoaded: () => Promise<void>;

  const joined = Timestamp.fromMillis(1_000);
  const HOME = { id: 'h1', name: 'Home', role: 'owner', since: joined, joinedAt: joined };
  const OFFICE = { id: 'h2', name: 'Office', role: 'member', since: joined, joinedAt: Timestamp.fromMillis(2_000) };

  const txns: Transaction[] = [
    createTransaction({ id: 'a', amount: 30, description: 'Banana', sharedWith: ['households/h1'] }),
    createTransaction({ id: 'b', amount: 10, description: 'Apple' }),
    // Its only key is for a household the account has left: nothing to stop.
    createTransaction({ id: 'c', amount: 20, description: 'Cherry', sharedWith: ['households/h9'] }),
    createTransaction({
      id: 'd', amount: 40, description: 'Dates', sharedWith: ['households/h2', 'households/h9', 'households/h1'],
    }),
  ];

  function menuItems(): HTMLElement[] {
    return Array.from(document.querySelectorAll<HTMLElement>('.mat-mdc-menu-panel button[mat-menu-item]'));
  }

  function shareItem(): HTMLElement | undefined {
    return menuItems().find(item => item.textContent!.includes('transactions.share.menu'));
  }

  function stopItem(): HTMLElement | undefined {
    return menuItems().find(item => item.textContent!.includes('transactions.share.stop'));
  }

  /** The confirm Stop sharing opened, as the dialog was asked for it. */
  function stopConfirm(): ConfirmDialogData {
    const call = dialog.open.calls.all().find(each => each.args[0] === ConfirmDialogComponent);
    expect(call).withContext('the confirm opened').toBeDefined();
    return (call!.args[1] as { data: ConfirmDialogData }).data;
  }

  function openRowMenu(index: number): void {
    const triggers: HTMLElement[] = Array.from(
      fixture.nativeElement.querySelectorAll(desktop ? '.action-btn' : '.row-menu-btn')
    );
    triggers[index].click();
    fixture.detectChanges();
  }

  async function render(): Promise<void> {
    await TestBed.configureTestingModule({
      imports: [TransactionListComponent],
      providers: [
        { provide: TransactionWindowService, useValue: windowSource },
        { provide: BreakpointObserver, useValue: { observe: () => of({ matches: desktop, breakpoints: {} }) } },
        {
          provide: CurrencyService,
          useValue: { formatCurrency: (a: number, c: string) => `${c} ${a}`, amountInBase: (t: { amount: number }) => t.amount },
        },
        { provide: AuthService, useValue: { currentUser: signal(createUser({ id: 'u1' })) } },
        { provide: DateFormatService, useValue: { formatDate: () => 'date', formatRelativeDate: () => 'rel' } },
        {
          provide: CategoryHelperService,
          useValue: { getCategoryName: () => 'Cat', getCategoryIcon: () => 'icon', getCategoryColor: () => '#000' },
        },
        {
          provide: TranslationService,
          useValue: { t: (k: string, p?: Record<string, unknown>) => (p ? `${k}:${JSON.stringify(p)}` : k) },
        },
        { provide: MatDialog, useValue: dialog },
        { provide: QuickAddService, useValue: jasmine.createSpyObj('QuickAddService', ['openAddTransaction']) },
        { provide: FirestoreService, useValue: { subscribeToCollection: () => of(index) } },
        { provide: LedgerShareService, useValue: ledger },
        { provide: NotificationService, useValue: notifications },
        { provide: PwaService, useValue: { isOnline: online } },
        { provide: AnalyticsService, useValue: analytics },
        provideNoMotion(),
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(TransactionListComponent);
    sharingLoaded = recordSharingLoads();
    fixture.componentRef.setInput('transactions', txns);
    fixture.detectChanges();
  }

  /** Waits for the sharing code a share run loads (recordSharingLoads), then for the run's calls to settle. */
  async function settle(): Promise<void> {
    await fixture.whenStable();
    await sharingLoaded();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  beforeEach(() => {
    dialog = jasmine.createSpyObj('MatDialog', ['open']);
    index = [HOME, OFFICE];
    ledger = jasmine.createSpyObj('LedgerShareService', ['share', 'unshare']);
    ledger.share.and.resolveTo(undefined);
    ledger.unshare.and.resolveTo(undefined);
    notifications = jasmine.createSpyObj('NotificationService', ['success', 'error', 'info']);
    windowSource = createMockWindowSource();
    desktop = false;
    online = signal(true);
    analytics = jasmine.createSpyObj('AnalyticsService', ['trackHouseholdAction']);
  });

  describe('on a phone', () => {
    it('offers no Share entry while the account belongs to no household', async () => {
      index = [];
      await render();

      openRowMenu(0);

      expect(menuItems().length).withContext('the menu opened').toBeGreaterThan(0);
      expect(shareItem()).toBeUndefined();
    });

    it("hands each row the names of the account's live households", async () => {
      await render();

      const rows = fixture.debugElement.queryAll(By.directive(TransactionRowComponent));
      const names = (rows[0].componentInstance as TransactionRowComponent).householdNames();
      expect([...names]).toEqual([['h1', 'Home'], ['h2', 'Office']]);
    });

    it('opens the share dialog pre-set from the row', async () => {
      dialog.open.and.returnValue({ afterClosed: () => of(undefined) } as never);
      await render();

      openRowMenu(0);
      shareItem()!.click();

      expect(dialog.open).toHaveBeenCalledWith(
        ShareDialogComponent,
        jasmine.objectContaining({
          data: {
            description: 'Banana',
            targets: [{ householdId: 'h1', name: 'Home' }, { householdId: 'h2', name: 'Office' }],
            shared: ['h1'],
          },
        })
      );
    });

    it('turns the choice into exactly the shares and unshares it differs by', async () => {
      dialog.open.and.returnValue({ afterClosed: () => of(['h2']) } as never);
      await render();

      openRowMenu(0);
      shareItem()!.click();
      await settle();

      expect(ledger.share).toHaveBeenCalledOnceWith(['a'], 'h2');
      expect(ledger.unshare).toHaveBeenCalledOnceWith(['a'], 'h1');
      // The window reads the row again, so its chip shows the new shares.
      expect(windowSource.refresh).toHaveBeenCalled();
    });

    it('changes nothing when the dialog is dismissed', async () => {
      dialog.open.and.returnValue({ afterClosed: () => of(undefined) } as never);
      await render();

      openRowMenu(0);
      shareItem()!.click();
      await settle();

      expect(ledger.share).not.toHaveBeenCalled();
      expect(ledger.unshare).not.toHaveBeenCalled();
      expect(windowSource.refresh).not.toHaveBeenCalled();
    });

    it('says which household refused a share when the membership has ended', async () => {
      ledger.share.and.rejectWith(new LedgerShareRefusal('notMember', 'not a member'));
      dialog.open.and.returnValue({ afterClosed: () => of(['h2']) } as never);
      await render();

      openRowMenu(1);
      shareItem()!.click();
      await settle();

      expect(notifications.error).toHaveBeenCalledOnceWith('transactions.share.notMember:{"name":"Office"}');
    });

    it('offers Stop sharing on a row shared with a live household', async () => {
      await render();

      openRowMenu(0);

      expect(stopItem()).toBeDefined();
    });

    it('offers no Stop sharing on a private row', async () => {
      await render();

      openRowMenu(1);

      expect(menuItems().length).withContext('the menu opened').toBeGreaterThan(0);
      expect(stopItem()).toBeUndefined();
    });

    it('offers no Stop sharing on a row whose only key is for a household the account has left', async () => {
      await render();

      openRowMenu(2);

      expect(menuItems().length).withContext('the menu opened').toBeGreaterThan(0);
      expect(stopItem()).toBeUndefined();
    });

    it('stops sharing with every live household the row names, once confirmed', async () => {
      dialog.open.and.returnValue({ afterClosed: () => of(true) } as never);
      await render();

      openRowMenu(3);
      stopItem()!.click();
      await settle();

      const data = stopConfirm();
      expect(data.title).toContain('transactions.share.stopTitle');
      expect(data.title).toContain('Office');
      expect(data.title).toContain('Home');
      expect(data.message).toBe('transactions.share.stopMessage:{"description":"Dates"}');
      expect(data.confirmLabel).toBe('transactions.share.stop');
      expect(data.icon).toBe('group_remove');
      expect(ledger.unshare).toHaveBeenCalledTimes(2);
      expect(ledger.unshare).toHaveBeenCalledWith(['d'], 'h1');
      expect(ledger.unshare).toHaveBeenCalledWith(['d'], 'h2');
      expect(ledger.share).not.toHaveBeenCalled();
      // The window reads the row again, so its chip goes.
      expect(windowSource.refresh).toHaveBeenCalled();
    });

    it('stops nothing when the confirm is dismissed', async () => {
      dialog.open.and.returnValue({ afterClosed: () => of(false) } as never);
      await render();

      openRowMenu(0);
      stopItem()!.click();
      await settle();

      expect(dialog.open).toHaveBeenCalled();
      expect(ledger.unshare).not.toHaveBeenCalled();
    });

    it('says, offline, that the household keeps seeing the row until the device reconnects', async () => {
      online.set(false);
      dialog.open.and.returnValue({ afterClosed: () => of(true) } as never);
      await render();

      openRowMenu(0);
      stopItem()!.click();
      await settle();

      expect(stopConfirm().message).toBe('transactions.share.stopMessageOffline:{"description":"Banana"}');
      expect(ledger.unshare).toHaveBeenCalledOnceWith(['a'], 'h1');
    });

    /**
     * Renders the list in a locale with one shared row, the only row whose
     * menu a case opens: a closed menu's panel stays in the DOM until a later
     * task, so a second row's lookup would find the first row's items.
     */
    async function renderOneRow(locale: 'en' | 'ja' | 'tc', description: string): Promise<void> {
      TestBed.overrideProvider(TranslationService, { useValue: { t: catalogTranslator(locale) } });
      dialog.open.and.returnValue({ afterClosed: () => of(undefined) } as never);
      await render();
      fixture.componentRef.setInput('transactions', [
        createTransaction({ id: 'u', amount: 5, description, sharedWith: ['households/h1'] }),
      ]);
      fixture.detectChanges();
    }

    /** The message the one row's Stop sharing confirm opened with, found by its words in the locale. */
    function stopMessage(say: (key: string) => string): string {
      dialog.open.calls.reset();
      openRowMenu(0);
      const item = menuItems().find(each => each.textContent!.includes(say('transactions.share.stop')));
      expect(item).withContext('the menu route to Stop sharing').toBeDefined();
      item!.click();
      return stopConfirm().message;
    }

    // The share dialog is handed the row's description as stored and names it
    // itself, by the rule its menu reads, so the name follows a language
    // switch made while the dialog is open (share-dialog.component.spec.ts).
    // Its stop-sharing confirms, sentences that quote a titled row's
    // description, say this untitled transaction instead, unquoted, since
    // the catalog's words in quotes would read as the row's own name.
    for (const blank of ['', '   ']) {
      for (const locale of ['en', 'ja', 'tc'] as const) {
        it(`hands its share dialog the description ${JSON.stringify(blank)} as stored, and asks about this untitled transaction in its stop-sharing confirms in ${locale}`, async () => {
          const say = catalogTranslator(locale, { strict: true });
          await renderOneRow(locale, blank);

          openRowMenu(0);
          const share = menuItems().find(each => each.textContent!.includes(say('transactions.share.menu')));
          expect(share).withContext('the menu route to Share').toBeDefined();
          share!.click();
          expect(dialog.open).toHaveBeenCalledWith(
            ShareDialogComponent,
            jasmine.objectContaining({
              data: {
                description: blank,
                targets: [{ householdId: 'h1', name: 'Home' }, { householdId: 'h2', name: 'Office' }],
                shared: ['h1'],
              },
            })
          );

          const untitledOnline = stopMessage(say);
          online.set(false);
          const untitledOffline = stopMessage(say);

          expect(untitledOnline).withContext('online').toBe(say('transactions.share.stopUntitledMessage'));
          expect(untitledOffline).withContext('offline').toBe(say('transactions.share.stopUntitledMessageOffline'));
          expect([untitledOnline, untitledOffline].filter(message => QUOTES.test(message))).toEqual([]);
        });
      }
    }

    // A row with a description is quoted by both confirms, trimmed.
    for (const locale of ['en', 'ja', 'tc'] as const) {
      it(`quotes a titled row's description in its stop-sharing confirms in ${locale}`, async () => {
        const say = catalogTranslator(locale, { strict: true });
        await renderOneRow(locale, ' Banana ');

        const titledOnline = stopMessage(say);
        online.set(false);
        const titledOffline = stopMessage(say);

        expect(titledOnline).withContext('online').toBe(say('transactions.share.stopMessage', { description: 'Banana' }));
        expect(titledOffline)
          .withContext('offline')
          .toBe(say('transactions.share.stopMessageOffline', { description: 'Banana' }));
      });
    }

    /**
     * One event per kind the menu's change went through for, however many
     * households it touched: a household id or a count would say more
     * than the action.
     */
    describe('household_action', () => {
      it('reports one share and one unshare for a row moved between households', async () => {
        dialog.open.and.returnValue({ afterClosed: () => of(['h2']) } as never);
        await render();

        openRowMenu(0);
        shareItem()!.click();
        await settle();

        expect(analytics.trackHouseholdAction.calls.allArgs()).toEqual([[{ action: 'share' }], [{ action: 'unshare' }]]);
      });

      it('reports nothing when the share dialog is dismissed', async () => {
        dialog.open.and.returnValue({ afterClosed: () => of(undefined) } as never);
        await render();

        openRowMenu(0);
        shareItem()!.click();
        await settle();

        expect(analytics.trackHouseholdAction).not.toHaveBeenCalled();
      });

      it('reports nothing when the only share is refused', async () => {
        ledger.share.and.rejectWith(new LedgerShareRefusal('notMember', 'not a member'));
        dialog.open.and.returnValue({ afterClosed: () => of(['h2']) } as never);
        await render();

        openRowMenu(1);
        shareItem()!.click();
        await settle();

        expect(analytics.trackHouseholdAction).not.toHaveBeenCalled();
      });

      it('reports one unshare for Stop sharing with two households, once confirmed', async () => {
        dialog.open.and.returnValue({ afterClosed: () => of(true) } as never);
        await render();

        openRowMenu(3);
        stopItem()!.click();
        await settle();

        expect(analytics.trackHouseholdAction).toHaveBeenCalledOnceWith({ action: 'unshare' });
      });

      it('reports nothing when Stop sharing is not confirmed', async () => {
        dialog.open.and.returnValue({ afterClosed: () => of(false) } as never);
        await render();

        openRowMenu(0);
        stopItem()!.click();
        await settle();

        expect(analytics.trackHouseholdAction).not.toHaveBeenCalled();
      });

      it('reports nothing when Stop sharing fails', async () => {
        ledger.unshare.and.rejectWith(new Error('unavailable'));
        spyOn(console, 'warn');
        dialog.open.and.returnValue({ afterClosed: () => of(true) } as never);
        await render();

        openRowMenu(0);
        stopItem()!.click();
        await settle();

        expect(analytics.trackHouseholdAction).not.toHaveBeenCalled();
      });
    });
  });

  describe('on a desktop', () => {
    beforeEach(() => {
      desktop = true;
    });

    it('offers Stop sharing in the actions menu of a shared row, and stops sharing once confirmed', async () => {
      dialog.open.and.returnValue({ afterClosed: () => of(true) } as never);
      await render();

      openRowMenu(0);
      stopItem()!.click();
      await settle();

      expect(stopConfirm().message).toBe('transactions.share.stopMessage:{"description":"Banana"}');
      expect(ledger.unshare).toHaveBeenCalledOnceWith(['a'], 'h1');
    });

    it('offers no Stop sharing on a private row', async () => {
      await render();

      openRowMenu(1);

      expect(menuItems().length).withContext('the menu opened').toBeGreaterThan(0);
      expect(stopItem()).toBeUndefined();
    });

    it('offers no Stop sharing on a row whose only key is for a household the account has left', async () => {
      await render();

      openRowMenu(2);

      expect(menuItems().length).withContext('the menu opened').toBeGreaterThan(0);
      expect(stopItem()).toBeUndefined();
    });

    it('offers Share with… in the actions menu', async () => {
      dialog.open.and.returnValue({ afterClosed: () => of(['h1', 'h2']) } as never);
      await render();

      openRowMenu(1);
      shareItem()!.click();
      await settle();

      expect(ledger.share).toHaveBeenCalledWith(['b'], 'h1');
      expect(ledger.share).toHaveBeenCalledWith(['b'], 'h2');
      expect(ledger.unshare).not.toHaveBeenCalled();
    });

    it('offers no Share entry while the account belongs to no household', async () => {
      index = [];
      await render();

      openRowMenu(0);

      expect(menuItems().length).withContext('the menu opened').toBeGreaterThan(0);
      expect(shareItem()).toBeUndefined();
    });

    it('marks a shared row in its description cell, named for its households', async () => {
      await render();

      const cells: HTMLElement[] = Array.from(fixture.nativeElement.querySelectorAll('td.col-description'));
      const shared = cells[0].querySelector('.shared-chip');
      expect(shared?.querySelector('.shared-chip-text')?.textContent?.trim()).toBe('transactions.share.chip:{"name":"Home"}');
      expect(shared?.getAttribute('role')).toBe('img');
      expect(shared?.getAttribute('aria-label')).toContain('transactions.share.chipLabel');
      expect(cells[1].querySelector('.shared-chip')).withContext('a private row').toBeNull();
    });
  });
});

/**
 * The select mode: many rows chosen at once, then shared into or taken out
 * of the account's households together. The memberships come from the
 * account's own index (FirestoreService stands in for it); the shares change
 * through the sharing code, reached lazily, which LedgerShareService stands
 * in for.
 */
describe('TransactionListComponent select mode', () => {
  let fixture: ComponentFixture<TransactionListComponent>;
  let host: HTMLElement;
  let dialog: jasmine.SpyObj<MatDialog>;
  let index: Record<string, unknown>[];
  let ledger: jasmine.SpyObj<Pick<LedgerShareService, 'share' | 'unshare'>>;
  let notifications: jasmine.SpyObj<NotificationService>;
  let announcer: jasmine.SpyObj<AnnouncerService>;
  let windowSource: ReturnType<typeof createMockWindowSource>;
  let desktop: boolean;
  let online: ReturnType<typeof signal<boolean>>;
  let rows: Transaction[];
  let edited: jasmine.Spy;
  let labels: Record<string, string>;
  let analytics: jasmine.SpyObj<AnalyticsService>;
  let sharingLoaded: () => Promise<void>;

  const joined = Timestamp.fromMillis(1_000);
  const HOME = { id: 'h1', name: 'Home', role: 'owner', since: joined, joinedAt: joined };
  const OFFICE = { id: 'h2', name: 'Office', role: 'member', since: joined, joinedAt: Timestamp.fromMillis(2_000) };

  const toggle = () => host.querySelector<HTMLButtonElement>('button.select-toggle');
  /** The toggle's words, without its icon's ligature. */
  const toggleText = () => toggle()?.querySelector('.mdc-button__label')?.textContent?.trim();
  const bar = () => host.querySelector<HTMLElement>('.select-bar');
  const count = () => host.querySelector('.select-count')?.textContent?.trim();
  const barButton = (name: string) => host.querySelector<HTMLButtonElement>(`.select-bar button.${name}`)!;
  const progress = () => host.querySelector<HTMLElement>('.select-bar mat-progress-bar');
  const capped = () => host.querySelector('.select-capped')?.textContent?.trim();
  const rowOf = (id: string) => host.querySelector<HTMLElement>(`[data-tx-id="${id}"]`)!;
  const boxOf = (id: string) => rowOf(id).querySelector<HTMLInputElement>('.row-select input[type="checkbox"]')!;
  const boxes = () => Array.from(host.querySelectorAll<HTMLInputElement>('.row-select input[type="checkbox"]'));

  async function render(): Promise<void> {
    await TestBed.configureTestingModule({
      imports: [TransactionListComponent],
      providers: [
        { provide: TransactionWindowService, useValue: windowSource },
        { provide: BreakpointObserver, useValue: { observe: () => of({ matches: desktop, breakpoints: {} }) } },
        {
          provide: CurrencyService,
          useValue: { formatCurrency: (a: number, c: string) => `${c} ${a}`, amountInBase: (t: { amount: number }) => t.amount },
        },
        { provide: AuthService, useValue: { currentUser: signal(createUser({ id: 'u1' })) } },
        { provide: DateFormatService, useValue: { formatDate: () => 'date', formatRelativeDate: () => 'rel' } },
        {
          provide: CategoryHelperService,
          useValue: { getCategoryName: () => 'Cat', getCategoryIcon: () => 'icon', getCategoryColor: () => '#000' },
        },
        {
          provide: TranslationService,
          useValue: {
            t: (k: string, p?: Record<string, unknown>) => labels[k] ?? (p ? `${k}:${JSON.stringify(p)}` : k),
          },
        },
        { provide: MatDialog, useValue: dialog },
        { provide: QuickAddService, useValue: jasmine.createSpyObj('QuickAddService', ['openAddTransaction']) },
        { provide: FirestoreService, useValue: { subscribeToCollection: () => of(index) } },
        { provide: LedgerShareService, useValue: ledger },
        { provide: NotificationService, useValue: notifications },
        { provide: AnnouncerService, useValue: announcer },
        { provide: PwaService, useValue: { isOnline: online } },
        { provide: AnalyticsService, useValue: analytics },
        provideNoMotion(),
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(TransactionListComponent);
    sharingLoaded = recordSharingLoads();
    host = fixture.nativeElement as HTMLElement;
    document.body.appendChild(host);
    fixture.componentInstance.edit.subscribe(edited);
    fixture.componentRef.setInput('transactions', rows);
    fixture.detectChanges();
  }

  /** Waits for the sharing code a share run loads (recordSharingLoads), then for the run's calls to settle. */
  async function settle(): Promise<void> {
    await fixture.whenStable();
    await sharingLoaded();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  function enter(): void {
    toggle()!.focus();
    toggle()!.click();
    fixture.detectChanges();
  }

  function pick(...ids: string[]): void {
    for (const id of ids) boxOf(id).click();
    fixture.detectChanges();
  }

  /** The dialog the bulk bar opened, as it was asked for it. */
  function dialogData(): ShareDialogData {
    const call = dialog.open.calls.all().find(each => each.args[0] === ShareDialogComponent);
    expect(call).withContext('the share dialog opened').toBeDefined();
    return (call!.args[1] as { data: ShareDialogData }).data;
  }

  const closesWith = (chosen: string[] | undefined) =>
    dialog.open.and.returnValue({ afterClosed: () => of(chosen) } as never);

  beforeEach(() => {
    dialog = jasmine.createSpyObj('MatDialog', ['open']);
    index = [HOME, OFFICE];
    ledger = jasmine.createSpyObj('LedgerShareService', ['share', 'unshare']);
    ledger.share.and.resolveTo(undefined);
    ledger.unshare.and.resolveTo(undefined);
    notifications = jasmine.createSpyObj('NotificationService', ['success', 'error', 'info']);
    announcer = jasmine.createSpyObj('AnnouncerService', ['announce']);
    windowSource = createMockWindowSource();
    desktop = false;
    online = signal(true);
    analytics = jasmine.createSpyObj('AnalyticsService', ['trackHouseholdAction']);
    edited = jasmine.createSpy('edit');
    labels = { 'transactions.share.separator': ', ' };
    rows = [
      createTransaction({ id: 'a', amount: 30, description: 'Banana', sharedWith: ['households/h1'] }),
      createTransaction({ id: 'b', amount: 10, description: 'Apple' }),
      // Its other key is for a household the account has left.
      createTransaction({ id: 'c', amount: 20, description: 'Cherry', sharedWith: ['households/h2', 'households/h9'] }),
    ];
  });

  afterEach(() => host?.remove());

  describe('on a phone', () => {
    it('offers no Select while the account belongs to no household', async () => {
      index = [];
      await render();

      expect(toggle()).toBeNull();
      expect(bar()).toBeNull();
      expect(boxes()).toEqual([]);
    });

    it('offers Select, a 40px control, in a labelled region', async () => {
      await render();

      expect(toggleText()).toBe('transactions.select.start');
      expect(bar()?.getAttribute('role')).toBe('region');
      expect(bar()?.getAttribute('aria-label')).toBe('transactions.select.barLabel');
      expect(toggle()!.getBoundingClientRect().height).toBeGreaterThanOrEqual(40);
      expect(boxes()).withContext('rows open, not select, until the mode is on').toEqual([]);
    });

    it('offers no Select over an empty list', async () => {
      rows = [];
      await render();

      expect(toggle()).toBeNull();
    });

    it("enters the mode with focus kept on the toggle, each row's menu becoming a checkbox named for the row", async () => {
      await render();

      enter();

      expect(toggleText()).toBe('transactions.select.done');
      expect(document.activeElement).withContext('focus stays on the toggle').toBe(toggle());
      expect(count()).toBe('transactions.select.count:{"count":0}');
      expect(host.querySelector('.row-menu-btn')).withContext('the row menus give way').toBeNull();
      expect(boxes().length).toBe(3);
      const name = boxOf('a').getAttribute('aria-label')!;
      expect(name).toContain('transactions.rowLabel');
      expect(name).toContain('Banana');
      expect(boxes().every(box => !box.checked)).toBeTrue();
      const row = fixture.debugElement.queryAll(By.directive(TransactionRowComponent))[0];
      expect((row.componentInstance as TransactionRowComponent).swipeActions()).withContext('no swipe drawer').toBeFalse();
    });

    it("names each checkbox exactly as its row's own button is named", async () => {
      rows = [
        createTransaction({ id: 'in', type: 'income', amount: 5, currency: 'EUR', description: 'Refund' }),
        createTransaction({ id: 'out', type: 'expense', amount: 7, currency: 'USD', description: 'Lunch' }),
      ];
      await render();
      enter();

      for (const id of ['in', 'out']) {
        const button = rowOf(id).querySelector('.row-activate')!.getAttribute('aria-label');
        expect(button).withContext(`${id}: the row button is named`).toBeTruthy();
        expect(boxOf(id).getAttribute('aria-label')).withContext(id).toBe(button);
      }
    });

    // An untitled row is named by the catalog's words for one on every
    // control that names it, so its menu never reads "More actions for "
    // and its checkbox and row button never open on a bare comma.
    it("names an untitled row's menu, checkbox and row button by the catalog's words for one", async () => {
      const t = catalogTranslator('en', { strict: true });
      TestBed.overrideProvider(TranslationService, { useValue: { t: catalogTranslator('en') } });
      rows = [createTransaction({ id: 'u', amount: 5, currency: 'USD', description: '  ' })];
      await render();
      const nameless = t('transactions.untitledRow');

      const menu = rowOf('u').querySelector<HTMLElement>('.row-menu-btn');
      expect(menu).withContext('the row menu, outside the mode').not.toBeNull();
      expect(accessibleName(menu!)).withContext('the row menu').toBe(t('common.moreActionsFor', { description: nameless }));

      enter();
      const row = t('transactions.rowLabel', { description: nameless, amount: '-USD 5', date: 'rel' });
      expect(accessibleName(boxOf('u'))).withContext('the checkbox').toBe(row);
      expect(accessibleName(rowOf('u').querySelector<HTMLElement>('.row-activate')!)).withContext('the row button').toBe(row);
    });

    it('gives each row checkbox a 40px target', async () => {
      await render();
      enter();

      const box = rowOf('a').querySelector<HTMLElement>('mat-checkbox .mdc-checkbox')!.getBoundingClientRect();
      expect(box.width).toBeGreaterThanOrEqual(40);
      expect(box.height).toBeGreaterThanOrEqual(40);
    });

    it('selects a row on its own click instead of opening it, and deselects it on a second', async () => {
      await render();
      enter();

      rowOf('b').click();
      fixture.detectChanges();
      expect(boxOf('b').checked).toBeTrue();
      expect(rowOf('b').classList).toContain('row-selected');
      expect(getComputedStyle(rowOf('b'), '::before').width).withContext('the leading bar').toBe('3px');
      expect(count()).toBe('transactions.select.count:{"count":1}');

      // Enter on the row's button arrives as the button's click.
      rowOf('b').querySelector<HTMLButtonElement>('.row-activate')!.click();
      fixture.detectChanges();
      expect(boxOf('b').checked).toBeFalse();
      expect(count()).toBe('transactions.select.count:{"count":0}');
      expect(edited).not.toHaveBeenCalled();
    });

    it('selects a row from its checkbox once, never twice through the row behind it', async () => {
      await render();
      enter();

      pick('a');

      expect(boxOf('a').checked).toBeTrue();
      expect(count()).toBe('transactions.select.count:{"count":1}');
      expect(edited).not.toHaveBeenCalled();
    });

    it('selects a row with Enter on its checkbox', async () => {
      await render();
      enter();

      boxOf('c').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      fixture.detectChanges();

      expect(boxOf('c').checked).toBeTrue();
      expect(edited).not.toHaveBeenCalled();
    });

    it('still opens a row outside the mode', async () => {
      await render();

      rowOf('b').click();

      expect(edited).toHaveBeenCalledOnceWith(rows[1]);
    });

    it('announces the count as it changes, each one replacing a count not yet spoken', async () => {
      await render();
      enter();
      announcer.announce.calls.reset();

      pick('a', 'b');

      expect(announcer.announce.calls.allArgs()).toEqual([
        ['transactions.select.count:{"count":1}', 'polite', 'replace'],
        ['transactions.select.count:{"count":2}', 'polite', 'replace'],
      ]);
    });

    it('leaves with Done: the selection cleared, the menus back, focus still on the toggle', async () => {
      await render();
      enter();
      pick('a');

      toggle()!.click();
      fixture.detectChanges();

      expect(toggleText()).toBe('transactions.select.start');
      expect(document.activeElement).toBe(toggle());
      expect(boxes()).toEqual([]);
      expect(host.querySelectorAll('.row-menu-btn').length).toBe(3);

      enter();
      expect(count()).withContext('the selection went with the mode').toBe('transactions.select.count:{"count":0}');
    });

    it('leaves on Escape from anywhere in the list, focus returning to the toggle', async () => {
      await render();
      enter();
      pick('a');
      boxOf('a').focus();

      boxOf('a').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      fixture.detectChanges();

      expect(boxes()).toEqual([]);
      expect(toggleText()).toBe('transactions.select.start');
      expect(document.activeElement).toBe(toggle());
    });

    it('keeps the toggle, and focus on it, when the mode is left over a list with no rows', async () => {
      await render();
      enter();
      fixture.componentRef.setInput('transactions', []);
      fixture.detectChanges();
      expect(toggleText()).withContext('the mode holds the bar').toBe('transactions.select.done');

      toggle()!.click();
      fixture.detectChanges();

      expect(toggleText()).toBe('transactions.select.start');
      expect(document.activeElement).withContext('focus is not dropped to the page').toBe(toggle());

      enter();
      toggle()!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      fixture.detectChanges();
      expect(document.activeElement).withContext('nor by Escape').toBe(toggle());

      fixture.componentRef.setInput('transactions', rows);
      fixture.detectChanges();
      fixture.componentRef.setInput('transactions', []);
      fixture.detectChanges();
      expect(toggle()).withContext('an empty list offers no Select once rows have come and gone').toBeNull();
    });

    it('selects every row shown with Select all shown', async () => {
      await render();
      enter();
      pick('b');

      barButton('select-all').click();
      fixture.detectChanges();

      expect(boxes().every(box => box.checked)).toBeTrue();
      expect(count()).toBe('transactions.select.count:{"count":3}');
      expect(capped()).withContext('nothing was left out').toBeUndefined();
    });

    it(`selects at most ${MAX_BULK_SHARE} with Select all shown, saying how many were left out`, async () => {
      rows = Array.from({ length: MAX_BULK_SHARE + 3 }, (_, i) =>
        createTransaction({ id: `t${i}`, amount: i + 1, description: `Row ${i}` }));
      await render();
      enter();
      announcer.announce.calls.reset();

      barButton('select-all').click();
      fixture.detectChanges();

      expect(count()).toBe(`transactions.select.count:{"count":${MAX_BULK_SHARE}}`);
      expect(boxes().filter(box => box.checked).length).toBe(MAX_BULK_SHARE);
      expect(boxOf(`t${MAX_BULK_SHARE}`).checked).withContext('the first rows shown are the ones taken').toBeFalse();
      expect(capped()).toBe(`transactions.select.capped:{"max":${MAX_BULK_SHARE},"count":3}`);
      // The count and the note are one message, so a later state replaces
      // both rather than a note per refused choice piling up behind it.
      expect(announcer.announce.calls.allArgs()).toEqual([[
        `transactions.select.count:{"count":${MAX_BULK_SHARE}}` +
          ` transactions.select.capped:{"max":${MAX_BULK_SHARE},"count":3}`,
        'polite',
        'replace',
      ]]);

      // One more past the cap is refused the same way, and says why again.
      announcer.announce.calls.reset();
      boxOf(`t${MAX_BULK_SHARE + 1}`).click();
      fixture.detectChanges();
      expect(boxOf(`t${MAX_BULK_SHARE + 1}`).checked).toBeFalse();
      expect(count()).toBe(`transactions.select.count:{"count":${MAX_BULK_SHARE}}`);
      expect(capped()).toBe(`transactions.select.capped:{"max":${MAX_BULK_SHARE},"count":1}`);
      expect(announcer.announce.calls.allArgs()).toEqual([[
        `transactions.select.count:{"count":${MAX_BULK_SHARE}}` +
          ` transactions.select.capped:{"max":${MAX_BULK_SHARE},"count":1}`,
        'polite',
        'replace',
      ]]);
    });

    it('holds Share with… and Stop sharing, still focusable, until a row is selected', async () => {
      await render();
      enter();

      for (const name of ['select-share', 'select-stop']) {
        const button = barButton(name);
        expect(button.getAttribute('aria-disabled')).withContext(name).toBe('true');
        expect(button.disabled).withContext(`${name} stays in the tab order`).toBeFalse();
        button.click();
      }
      expect(dialog.open).not.toHaveBeenCalled();

      pick('a');
      expect(barButton('select-share').getAttribute('aria-disabled')).toBeNull();
      expect(barButton('select-stop').getAttribute('aria-disabled')).toBeNull();
    });

    it('shares the selected rows into each household chosen: one call per household, exactly those rows', async () => {
      closesWith(['h1', 'h2']);
      await render();
      enter();
      pick('b', 'a');

      barButton('select-share').click();
      await settle();

      expect(dialogData()).toEqual({
        description: 'transactions.select.dialogRows:{"count":2}',
        targets: [{ householdId: 'h1', name: 'Home' }, { householdId: 'h2', name: 'Office' }],
        shared: [],
        mode: 'share',
      });
      expect(ledger.share.calls.allArgs().map(([ids, hid]) => [ids, hid])).toEqual([[['b', 'a'], 'h1'], [['b', 'a'], 'h2']]);
      expect(ledger.unshare).not.toHaveBeenCalled();
      expect(notifications.success).toHaveBeenCalledOnceWith(
        'transactions.select.shared:{"count":2,"names":"Home, Office"}'
      );
    });

    it('offers the only household already chosen when the account belongs to one', async () => {
      index = [HOME];
      closesWith(undefined);
      await render();
      enter();
      pick('b');

      barButton('select-share').click();
      await settle();

      expect(dialogData().shared).toEqual(['h1']);
      expect(ledger.share).not.toHaveBeenCalled();
    });

    it('stops sharing the selected rows with each household chosen, pre-set from the rows', async () => {
      closesWith(['h1']);
      await render();
      enter();
      pick('a', 'c');

      barButton('select-stop').click();
      await settle();

      expect(dialogData()).toEqual({
        description: 'transactions.select.dialogRows:{"count":2}',
        targets: [{ householdId: 'h1', name: 'Home' }, { householdId: 'h2', name: 'Office' }],
        // The live households the rows name, never a key for one the account has left.
        shared: ['h1', 'h2'],
        mode: 'unshare',
      });
      expect(ledger.unshare.calls.allArgs().map(([ids, hid]) => [ids, hid])).toEqual([[['a', 'c'], 'h1']]);
      expect(ledger.share).not.toHaveBeenCalled();
      expect(notifications.success).toHaveBeenCalledOnceWith('transactions.select.unshared:{"count":2,"names":"Home"}');
    });

    it('changes nothing when the dialog is dismissed or closes with no household', async () => {
      await render();
      enter();
      pick('a');

      closesWith(undefined);
      barButton('select-share').click();
      closesWith([]);
      barButton('select-stop').click();
      await settle();

      expect(ledger.share).not.toHaveBeenCalled();
      expect(ledger.unshare).not.toHaveBeenCalled();
      expect(count()).toBe('transactions.select.count:{"count":1}');
    });

    it('shows determinate progress while the shares run, holding the actions, and clears the selection after', async () => {
      let finish!: () => void;
      ledger.share.and.callFake((_ids, _hid, report) => {
        report?.(1, 4);
        return new Promise<void>(resolve => (finish = resolve));
      });
      closesWith(['h1']);
      await render();
      enter();
      pick('a', 'b');

      barButton('select-share').focus();
      barButton('select-share').click();
      await settle();

      const meter = progress()!;
      expect(meter).withContext('progress shows while the shares run').not.toBeNull();
      expect(meter.getAttribute('mode')).toBe('determinate');
      expect(meter.getAttribute('aria-valuenow')).toBe('25');
      expect(meter.getAttribute('aria-label')).toBe('transactions.select.progress');
      expect(barButton('select-share').getAttribute('aria-disabled')).toBe('true');
      expect(barButton('select-stop').getAttribute('aria-disabled')).toBe('true');

      finish();
      await settle();

      expect(progress()).toBeNull();
      expect(count()).withContext('the selection clears once it went through').toBe('transactions.select.count:{"count":0}');
      expect(boxes().some(box => box.checked)).toBeFalse();
      expect(toggleText()).withContext('still selecting').toBe('transactions.select.done');
      expect(meter.isConnected).toBeFalse();
      expect(bar()!.contains(document.activeElement)).withContext('focus stays in the bar').toBeTrue();
      // The window reads the rows again, so their chips show the shares as changed.
      expect(windowSource.refresh).toHaveBeenCalled();
      // The result is announced once, by the notification alone.
      expect(notifications.success).toHaveBeenCalledTimes(1);
      expect(announcer.announce).not.toHaveBeenCalledWith(jasmine.stringMatching('transactions.select.shared'), jasmine.anything(), jasmine.anything());
      expect(announcer.announce).not.toHaveBeenCalledWith(jasmine.stringMatching('transactions.select.shared'));
    });

    it('hands focus lost during a run to the bar\'s first control, and leaves focus the reader moved alone', async () => {
      let finish!: () => void;
      ledger.share.and.callFake(() => new Promise<void>(resolve => (finish = resolve)));
      closesWith(['h1']);
      await render();
      enter();
      pick('a');
      barButton('select-share').click();
      await settle();

      (document.activeElement as HTMLElement | null)?.blur();
      finish();
      await settle();
      expect(document.activeElement).toBe(toggle());

      pick('b');
      barButton('select-share').click();
      await settle();
      boxOf('c').focus();
      finish();
      await settle();
      expect(document.activeElement).toBe(boxOf('c'));
    });

    it("cancels a held Enter's repeats on the toggle a run handed focus to", async () => {
      let finish!: () => void;
      ledger.share.and.callFake(() => new Promise<void>(resolve => (finish = resolve)));
      closesWith(['h1']);
      await render();
      enter();
      pick('a');
      barButton('select-share').click();
      await settle();

      (document.activeElement as HTMLElement | null)?.blur();
      finish();
      await settle();

      expect(document.activeElement).withContext('focus, on the toggle').toBe(toggle());
      expect(pressKey(document.activeElement!, 'Enter', { repeat: true }).defaultPrevented)
        .withContext("a held Enter's repeat")
        .toBeTrue();
    });

    it('leaves a selection made after leaving and re-entering the mode alone when an earlier run finishes', async () => {
      let finish!: () => void;
      ledger.share.and.callFake(() => new Promise<void>(resolve => (finish = resolve)));
      closesWith(['h1']);
      await render();
      enter();
      pick('a', 'b');
      barButton('select-share').click();
      await settle();
      expect(progress()).withContext('a run under way').not.toBeNull();

      // Done, then Select again: a fresh selection, one of the run's rows among it.
      toggle()!.click();
      fixture.detectChanges();
      enter();
      pick('a');
      expect(count()).toBe('transactions.select.count:{"count":1}');

      finish();
      await settle();

      expect(count()).withContext('the new choice is not the run\'s to clear').toBe('transactions.select.count:{"count":1}');
      expect(boxOf('a').checked).toBeTrue();
      expect(notifications.success).toHaveBeenCalledTimes(1);
    });

    it('keeps the selection when too many rows are refused, saying so in its own words', async () => {
      ledger.share.and.rejectWith(new LedgerShareRefusal('tooMany', 'too many'));
      closesWith(['h1']);
      await render();
      enter();
      pick('a', 'b');

      barButton('select-share').click();
      await settle();

      expect(notifications.error).toHaveBeenCalledOnceWith(`transactions.select.tooMany:{"max":${MAX_BULK_SHARE}}`);
      expect(count()).toBe('transactions.select.count:{"count":2}');
      expect(progress()).toBeNull();
    });

    it('names the household that refused the rows because the membership has ended', async () => {
      ledger.share.and.rejectWith(new LedgerShareRefusal('notMember', 'not a member'));
      closesWith(['h2']);
      await render();
      enter();
      pick('b');

      barButton('select-share').click();
      await settle();

      expect(notifications.error).toHaveBeenCalledOnceWith('transactions.select.notMember:{"name":"Office"}');
      expect(count()).toBe('transactions.select.count:{"count":1}');
    });

    it('says, offline, that the households see the rows once the device is back online', async () => {
      online.set(false);
      closesWith(['h1']);
      await render();
      enter();
      pick('a', 'b');

      barButton('select-share').click();
      await settle();

      expect(ledger.share).toHaveBeenCalledTimes(1);
      expect(notifications.info).toHaveBeenCalledOnceWith(
        'transactions.select.sharedOffline:{"count":2,"names":"Home"}'
      );
    });

    it('stops sharing offline, saying the households keep seeing the rows until the device reconnects', async () => {
      online.set(false);
      closesWith(['h2']);
      await render();
      enter();
      pick('c');

      barButton('select-stop').click();
      await settle();

      expect(ledger.unshare).toHaveBeenCalledTimes(1);
      expect(notifications.success).toHaveBeenCalledOnceWith(
        'transactions.select.unsharedOffline:{"count":1,"names":"Office"}'
      );
    });

    /**
     * A run of the bar is one action however many rows and households it
     * covers, and is reported only once it went through for at least one
     * household: a count or a household id would say more than the action.
     */
    describe('household_action', () => {
      it('reports one share for rows shared into two households', async () => {
        closesWith(['h1', 'h2']);
        await render();
        enter();
        pick('b', 'a');

        barButton('select-share').click();
        await settle();

        expect(analytics.trackHouseholdAction).toHaveBeenCalledOnceWith({ action: 'share' });
      });

      it('reports one unshare for rows taken out of a household', async () => {
        closesWith(['h1']);
        await render();
        enter();
        pick('a', 'c');

        barButton('select-stop').click();
        await settle();

        expect(analytics.trackHouseholdAction).toHaveBeenCalledOnceWith({ action: 'unshare' });
      });

      it('reports one share when only one of the households took the rows', async () => {
        ledger.share.and.callFake((_ids, householdId) => householdId === 'h2'
          ? Promise.reject(new LedgerShareRefusal('notMember', 'not a member'))
          : Promise.resolve());
        closesWith(['h1', 'h2']);
        await render();
        enter();
        pick('b');

        barButton('select-share').click();
        await settle();

        expect(analytics.trackHouseholdAction).toHaveBeenCalledOnceWith({ action: 'share' });
      });

      it('reports nothing when the dialog is dismissed or closes with no household', async () => {
        await render();
        enter();
        pick('a');

        closesWith(undefined);
        barButton('select-share').click();
        closesWith([]);
        barButton('select-stop').click();
        await settle();

        expect(analytics.trackHouseholdAction).not.toHaveBeenCalled();
      });

      it('reports nothing when the rows are refused', async () => {
        ledger.share.and.rejectWith(new LedgerShareRefusal('tooMany', 'too many'));
        closesWith(['h1']);
        await render();
        enter();
        pick('a', 'b');

        barButton('select-share').click();
        await settle();

        expect(analytics.trackHouseholdAction).not.toHaveBeenCalled();
      });
    });

    // Choosing hides the row's menu button behind its checkbox, so a row
    // its Undo brings back while the reader chooses has no menu button for
    // focus to land on.
    it("puts focus that dropped on the checkbox of a row its Undo brings back while choosing", async () => {
      await render();
      // Deleted, and hidden by the page while its Undo is offered.
      fixture.componentRef.setInput('transactions', rows.filter(row => row.id !== 'b'));
      fixture.detectChanges();
      enter();
      (document.activeElement as HTMLElement | null)?.blur();

      fixture.componentRef.setInput('transactions', rows);
      fixture.componentInstance.deleteUndone('b');
      fixture.detectChanges();
      TestBed.tick();

      expect(rowOf('b').querySelector('.row-menu-btn')).withContext('no menu button while choosing').toBeNull();
      expect(document.activeElement).withContext("focus, on the restored row's checkbox").toBe(boxOf('b'));
    });
  });

  describe('under the axe sweep', () => {
    /** A share of the chosen rows that has reported half its rows and never finishes. */
    function runStalls(): void {
      ledger.share.and.callFake((_ids, _hid, report) => {
        report?.(1, 2);
        return new Promise<void>(() => undefined);
      });
      closesWith(['h1']);
    }

    /** The mode with rows chosen and a run under way. */
    async function busyMode(): Promise<void> {
      runStalls();
      await render();
      enter();
      pick('a', 'c');
      barButton('select-share').click();
      await settle();
      expect(progress()).withContext('a run under way').not.toBeNull();
    }

    /**
     * A phone row's date. The phone pass leaves a picked row's date undecided
     * (pseudoContent): axe cannot tell whether the row's bar, a pseudo-element,
     * sits under the words. So the date is read as painted, on a picked row
     * and on one that is not.
     */
    const dateOf = (id: string) => rowOf(id).querySelector('.row-date');

    it('finds nothing on a phone', async () => {
      await busyMode();

      expect(summarizeViolations(await runAxe(host))).toEqual([]);
    });

    it("paints a phone row's date at AA, picked or not, in the four palettes", async () => {
      await busyMode();
      expect(rowOf('a').classList).withContext('row a is picked').toContain('row-selected');
      expect(rowOf('b').classList).withContext('row b is not').not.toContain('row-selected');

      for (const { name, classes } of PALETTES) {
        inPalette(classes, () => {
          expectPainted(dateOf('a'), '--text-muted', `${name}: date of the picked row`);
          expectPainted(dateOf('b'), '--text-muted', `${name}: date of a row not picked`);
        });
      }
    });

    it("finds nothing on a desktop, the select column's header included", async () => {
      desktop = true;
      await busyMode();

      expect(host.querySelector('th.col-select')).withContext('the swept table has the select column').not.toBeNull();
      expect(summarizeViolations(await runAxe(host))).toEqual([]);
    });

    it("finds nothing in the bar with the cap's note beside a run under way", async () => {
      rows = Array.from({ length: MAX_BULK_SHARE + 1 }, (_, i) =>
        createTransaction({ id: `t${i}`, amount: i + 1, description: `Row ${i}` }));
      runStalls();
      await render();
      enter();
      barButton('select-all').click();
      fixture.detectChanges();
      expect(capped()).withContext('the note shows').toBeDefined();
      barButton('select-share').click();
      await settle();
      expect(progress()).withContext('a run under way').not.toBeNull();
      expect(capped()).withContext('the note still shows').toBeDefined();

      // The bar alone: the rows are swept above, and five hundred of them
      // would only slow the pass.
      expect(summarizeViolations(await runAxe(bar()!))).toEqual([]);
    });
  });

  describe('on a desktop', () => {
    beforeEach(() => {
      desktop = true;
    });

    it('adds a checkbox column named for each row, and a row click selects instead of opening', async () => {
      await render();
      expect(host.querySelector('th.col-select')).withContext('no column outside the mode').toBeNull();

      enter();

      expect(host.querySelector('th.col-select')?.textContent?.trim()).toBe('transactions.select.start');
      expect(boxOf('a').getAttribute('aria-label')).toContain('Banana');
      rowOf('b').click();
      fixture.detectChanges();
      expect(boxOf('b').checked).toBeTrue();
      expect(rowOf('b').classList).toContain('row-selected');
      pick('b');
      expect(boxOf('b').checked).withContext('the checkbox alone, once').toBeFalse();
      expect(edited).not.toHaveBeenCalled();

      boxOf('a').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      fixture.detectChanges();
      expect(host.querySelector('th.col-select')).toBeNull();
      rowOf('b').click();
      expect(edited).toHaveBeenCalledOnceWith(rows[1]);
    });

    // As on a phone: the actions column's menu and the select column's
    // checkbox name an untitled row by the catalog's words for one.
    it("names an untitled row's menu and checkbox by the catalog's words for one", async () => {
      const t = catalogTranslator('en', { strict: true });
      TestBed.overrideProvider(TranslationService, { useValue: { t: catalogTranslator('en') } });
      rows = [createTransaction({ id: 'u', amount: 5, currency: 'USD', description: '  ' })];
      await render();
      const nameless = t('transactions.untitledRow');

      const menu = rowOf('u').querySelector<HTMLElement>('.action-btn');
      expect(menu).withContext('the row menu').not.toBeNull();
      expect(accessibleName(menu!)).withContext('the row menu').toBe(t('common.moreActionsFor', { description: nameless }));

      enter();
      expect(accessibleName(boxOf('u'))).withContext('the checkbox')
        .toBe(t('transactions.rowLabel', { description: nameless, amount: '-USD 5', date: 'rel' }));
    });

    // The select column's header shows no words, and the hidden ones are its
    // only name. They are clipped by the a11y mixin's inset(50%), not by
    // Tailwind's screen-reader utility, whose clip: rect() leaves clip-path at
    // none, and clipped in place they still name the header. The pin reads
    // the clip's computed shape, not where it is declared, so a hand-written
    // copy of the mixin's rules would read the same here.
    // A pin. Mutations: the class dropped (clip none, a box wider than 1px),
    // the mixin swapped for Tailwind's screen-reader utility (clip none, the
    // box still 1px), the mixin swapped for display: none (clip none, the
    // name empty).
    it("clips the select column header's words as every visually hidden label is, and keeps them its name", async () => {
      await render();
      enter();

      const header = host.querySelector<HTMLElement>('th.col-select');
      expect(header).withContext('the select column').not.toBeNull();
      const words = header!.querySelector<HTMLElement>(':scope > span');
      expect(words).withContext("the header's words").not.toBeNull();
      expect(getComputedStyle(words!).clipPath).withContext("the mixin's clip").toBe('inset(50%)');
      expect(words!.getBoundingClientRect().width).withContext("the words' box, px").toBeLessThanOrEqual(1);
      expect(accessibleName(header!)).withContext("the header's name").toBe('transactions.select.start');
    });

    it('lets Escape close a note\'s tooltip without leaving the mode or dropping the selection', async () => {
      rows[0] = createTransaction({ id: 'a', amount: 30, description: 'Banana', note: 'Paid in cash', sharedWith: ['households/h1'] });
      await render();
      enter();
      pick('a', 'b');
      const note = rowOf('a').querySelector<HTMLButtonElement>('button.note-button')!;
      const tip = fixture.debugElement.query(By.css('button.note-button')).injector.get(MatTooltip);
      /** Escape as a keyboard sends it: the overlay reads its key code. */
      const escape = () => {
        const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
        Object.defineProperty(event, 'keyCode', { get: () => 27 });
        return event;
      };

      TestBed.inject(FocusMonitor).focusVia(note, 'keyboard');
      await settle();
      expect(tip._isTooltipVisible()).withContext('the tooltip shows for keyboard focus').toBeTrue();

      note.dispatchEvent(escape());
      await settle();

      expect(tip._isTooltipVisible()).withContext('Escape closed it').toBeFalse();
      expect(toggleText()).toBe('transactions.select.done');
      expect(count()).toBe('transactions.select.count:{"count":2}');

      // With no tooltip showing, Escape leaves the mode as it does anywhere in the list.
      note.dispatchEvent(escape());
      fixture.detectChanges();
      expect(toggleText()).toBe('transactions.select.start');
    });

    it('fits the table and its checkbox column at the 704px floor without a sideways scrollbar', async () => {
      labels = {
        ...labels,
        'transactions.date': 'Date',
        'transactions.category': 'Category',
        'transactions.description': 'Description',
        'transactions.amount': 'Amount',
        'transactions.select.start': 'Select',
        'transactions.select.done': 'Done',
      };
      await render();
      host.style.display = 'block';
      host.style.width = '704px';
      enter();

      const scroll = host.querySelector('.table-scroll') as HTMLElement;
      expect(scroll.scrollWidth).toBeLessThanOrEqual(scroll.clientWidth + 1);
    });
  });

  describe('at a phone width', () => {
    const face = "Verdana, 'DejaVu Sans', sans-serif";
    const within = (inner: DOMRect, outer: DOMRect) =>
      inner.left >= outer.left - 0.5 && inner.right <= outer.right + 0.5;

    beforeEach(() => {
      const long = (letter: string) => letter.repeat(100);
      index = [{ ...HOME, name: long('H') }, { ...OFFICE, name: long('O') }];
      labels = {
        ...labels,
        'transactions.select.start': 'Select',
        'transactions.select.done': 'Done',
        'transactions.select.selectAll': 'Select all shown',
        'transactions.share.menu': 'Share with…',
        'transactions.share.stop': 'Stop sharing',
      };
    });

    async function renderNarrow(): Promise<void> {
      await render();
      // 375px less the app shell's 16px gutters and the page's 16px gutters.
      host.style.display = 'block';
      host.style.width = '311px';
      // Karma serves none of the app's fonts, so each platform measures in its
      // own fallback. The Linux runner's is DejaVu Sans, which Verdana matches
      // to within a few pixels. Material's buttons take their face from the
      // --mat-sys tokens rather than from the host.
      host.style.fontFamily = face;
      for (const token of ['--mat-sys-body-large-font', '--mat-sys-body-small-font', '--mat-sys-label-large-font']) {
        host.style.setProperty(token, face);
      }
      fixture.detectChanges();
    }

    it('keeps the bar, the count, the note and every control inside 311px, with long household names', async () => {
      rows = Array.from({ length: MAX_BULK_SHARE + 12 }, (_, i) => createTransaction({
        id: `t${i}`,
        amount: 1_234_567.89,
        description: `Row ${i}`,
        sharedWith: ['households/h1', 'households/h2'],
      }));
      labels['transactions.select.count'] = `${MAX_BULK_SHARE} transactions selected`;
      labels['transactions.select.capped'] = `Only ${MAX_BULK_SHARE} can be selected at once, so 12 shown transactions weren't selected.`;
      await renderNarrow();
      enter();
      barButton('select-all').click();
      fixture.detectChanges();

      const region = bar()!.getBoundingClientRect();
      expect(region.width).toBeLessThanOrEqual(311.5);
      const parts = Array.from(bar()!.querySelectorAll<HTMLElement>('.select-count, .select-capped, button'));
      expect(parts.length).withContext('the count, the note and four buttons').toBe(6);
      for (const part of parts) {
        const box = part.getBoundingClientRect();
        expect(within(box, region)).withContext(`${part.className} inside the bar`).toBeTrue();
        if (part.tagName === 'BUTTON') {
          expect(box.height).withContext(`${part.className} target height`).toBeGreaterThanOrEqual(40);
        }
      }
      expect(host.scrollWidth).withContext('no sideways scroll').toBeLessThanOrEqual(host.clientWidth + 1);
      const firstRow = rowOf('t0').getBoundingClientRect();
      expect(within(firstRow, host.getBoundingClientRect())).withContext('a row with long shares').toBeTrue();
    });
  });
});

/**
 * The colours the list paints itself, read where Chrome paints them, in both
 * themes. Not the category tile: it paints the category's own colour.
 */
describe('TransactionListComponent colours', () => {
  let fixture: ComponentFixture<TransactionListComponent>;
  let host: HTMLElement;
  let windowSource: ReturnType<typeof createMockWindowSource>;

  const txns: Transaction[] = [
    createTransaction({
      id: 'a',
      amount: 30,
      description: 'Banana',
      note: 'Ripe by Friday',
      receiptUrl: 'https://storage.example.com/r1.jpg',
      receiptUrls: ['https://storage.example.com/r1.jpg', 'https://storage.example.com/r2.jpg'],
      receiptCount: 2,
    }),
    createTransaction({ id: 'b', amount: 10, description: 'Apple' }),
  ];

  function menuItems(): HTMLElement[] {
    return Array.from(document.querySelectorAll<HTMLElement>('.mat-mdc-menu-panel button[mat-menu-item]'));
  }

  /** The element whose own text node holds `text`: the one that paints it. */
  function paintedTextOf(root: Element, text: string): HTMLElement {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (node.textContent!.includes(text)) return node.parentElement!;
    }
    throw new Error(`no text node holds "${text}"`);
  }

  async function render(desktop: boolean): Promise<void> {
    await TestBed.configureTestingModule({
      imports: [TransactionListComponent],
      providers: [
        { provide: TransactionWindowService, useValue: windowSource },
        { provide: BreakpointObserver, useValue: { observe: () => of({ matches: desktop, breakpoints: {} }) } },
        {
          provide: CurrencyService,
          useValue: { formatCurrency: (a: number, c: string) => `${c} ${a}`, amountInBase: (t: { amount: number }) => t.amount },
        },
        { provide: AuthService, useValue: { currentUser: signal(createUser()) } },
        { provide: DateFormatService, useValue: { formatDate: () => 'date', formatRelativeDate: () => 'rel' } },
        {
          provide: CategoryHelperService,
          useValue: { getCategoryName: () => 'Cat', getCategoryIcon: () => 'icon', getCategoryColor: () => '#000' },
        },
        { provide: TranslationService, useValue: { t: (k: string) => k } },
        { provide: MatDialog, useValue: jasmine.createSpyObj('MatDialog', ['open']) },
        { provide: QuickAddService, useValue: jasmine.createSpyObj('QuickAddService', ['openAddTransaction']) },
        { provide: FirestoreService, useValue: NO_HOUSEHOLDS },
        provideNoMotion(),
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(TransactionListComponent);
    host = fixture.nativeElement as HTMLElement;
    document.body.appendChild(host);
    fixture.componentRef.setInput('transactions', txns);
    fixture.detectChanges();
  }

  beforeEach(() => {
    windowSource = createMockWindowSource();
  });

  afterEach(() => {
    host?.remove();
    document.querySelectorAll('.cdk-overlay-container').forEach(node => node.remove());
  });

  for (const [view, desktop, trigger] of [
    ['phone', false, '.row-menu-btn'],
    ['desktop', true, '.action-btn'],
  ] as const) {
    // Material colours a menu item's label and icon in rules that outrank a
    // utility on the item, so both are read where they are painted.
    it(`paints Delete's label and icon on the ${view} menu in --color-error-text, at AA, in both themes`, async () => {
      await render(desktop);
      (host.querySelector(trigger) as HTMLElement).click();
      fixture.detectChanges();

      const item = menuItems().find(el => el.textContent!.includes('common.delete'));
      expect(item).withContext('the delete item').toBeDefined();
      const label = paintedTextOf(item!, 'common.delete');
      const icon = item!.querySelector('mat-icon') as HTMLElement;

      for (const theme of ['light', 'dark'] as const) {
        withTheme(theme, () => {
          expectPainted(label, '--color-error-text', `${theme} label`);
          expectToken(icon, '--color-error-text', `${theme} icon`);
        });
      }
    });
  }

  // A plain button has no state layer, so its hover needs a fill of its own;
  // and it can only be hovered inside a hovered row, so that fill has to
  // differ from the row's.
  it('paints the receipt icon at AA at rest, and gives its button a hover fill of its own, in both themes', async () => {
    await render(true);
    const button = host.querySelector('.receipt-icon-button') as HTMLElement;
    const icon = button.querySelector('.receipt-icon') as HTMLElement;
    const row = button.closest('tr') as HTMLElement;

    for (const theme of ['light', 'dark'] as const) {
      withTheme(theme, () => {
        expect(ratio(paintedColor(icon), paintedBackground(icon)))
          .withContext(`${theme} icon at rest`)
          .toBeGreaterThanOrEqual(4.5);
        try {
          row.style.background = hoverValue(row, '.desktop-table .mat-mdc-row', 'background');
          button.style.backgroundColor = hoverValue(button, '.receipt-icon-button', 'background-color');
          icon.style.color = hoverValue(icon, '.receipt-icon-button', 'color');
          expect(paintedBackground(button))
            .withContext(`${theme} the hover fill against the hovered row`)
            .not.toEqual(paintedBackground(row));
          expect(ratio(paintedColor(icon), paintedBackground(icon)))
            .withContext(`${theme} icon hovered`)
            .toBeGreaterThanOrEqual(4.5);
        } finally {
          row.style.removeProperty('background');
          button.style.removeProperty('background-color');
          icon.style.removeProperty('color');
        }
      });
    }
  });

  it("paints the table's lines in their text tokens at AA, and its rules in --border-primary, in both themes", async () => {
    await render(true);
    const lines = [
      ['date', '.date-text', '--text-muted'],
      ['category name', '.category-name', '--text-secondary'],
      ['description', '.description-text', '--text-primary'],
      ['note icon', '.note-icon', '--text-muted'],
      ['receipt icon', '.receipt-icon', '--text-muted'],
      ['receipt count', '.receipt-count-badge', '--text-muted'],
    ] as const;
    const rules = [
      ['header cell', 'th.mat-mdc-header-cell'],
      ['body cell', 'td.mat-mdc-cell'],
    ] as const;

    for (const theme of ['light', 'dark'] as const) {
      withTheme(theme, () => {
        settleAnimations(document);
        for (const [label, selector, token] of lines) {
          expectPainted(host.querySelector(selector), token, `${theme} ${label}`);
        }
        const border = tokenValue('--border-primary');
        for (const [label, selector] of rules) {
          const cell = getComputedStyle(host.querySelector(selector) as HTMLElement);
          expect(cell.borderBlockEndStyle).withContext(`${theme} ${label} rule is drawn`).toBe('solid');
          expect(cell.borderBlockEndColor).withContext(`${theme} ${label} rule`).toBe(border);
        }
      });
    }
  });

  it('paints the failed-load line in --text-muted, at AA, in both themes', async () => {
    windowSource.loadError.set('initial');
    await render(true);
    const line = host.querySelector('.initial-error > span') as HTMLElement;
    expect(line).withContext('the failed-load line').toBeTruthy();

    for (const theme of ['light', 'dark'] as const) {
      withTheme(theme, () => {
        expectPainted(line, '--text-muted', `${theme} failed-load line`);
      });
    }
  });
});
