import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { By } from '@angular/platform-browser';
import { BreakpointObserver } from '@angular/cdk/layout';
import { FocusMonitor } from '@angular/cdk/a11y';
import { MatDialog, MatDialogModule, type MatDialogRef } from '@angular/material/dialog';
import { MatTooltip } from '@angular/material/tooltip';
import { Sort } from '@angular/material/sort';
import { Timestamp } from '@angular/fire/firestore';
import { firstValueFrom, of } from 'rxjs';
import { TransactionListComponent } from './transaction-list.component';
import { TransactionRowComponent } from '../../../shared/components/transaction-row/transaction-row.component';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { PageHeaderComponent } from '../../../shared/components/page-header/page-header.component';
import { SearchReach, TransactionWindowService } from '../../../core/services/transaction-window.service';
import { CurrencyService } from '../../../core/services/currency.service';
import { DateFormatService } from '../../../core/services/date-format.service';
import { CategoryHelperService } from '../../../core/services/category-helper.service';
import { CategoryService } from '../../../core/services/category.service';
import { TranslationService } from '../../../core/services/translation.service';
import { AuthService } from '../../../core/services/auth.service';
import { QuickAddService } from '../../../core/services/quick-add.service';
import { NoteDialogComponent } from '../note-dialog/note-dialog.component';
import { ReceiptViewerDialogComponent } from '../receipt-viewer/receipt-viewer-dialog.component';
import { ConfirmDialogComponent, ConfirmDialogData } from '../../../shared/components/confirm-dialog/confirm-dialog.component';
import { ClientGoneService } from '../../../core/services/client-gone.service';
import { StaleReadsService } from '../../../core/services/stale-reads.service';
import { FirestoreService } from '../../../core/services/firestore.service';
import { PAGE_RELOAD } from '../../../core/services/page-reload';
import { LedgerShareRefusal, LedgerShareService } from '../../../core/services/ledger-share.service';
import { NotificationService } from '../../../core/services/notification.service';
import { AnnouncerService } from '../../../core/services/announcer.service';
import { PwaService } from '../../../core/services/pwa.service';
import { AnalyticsService } from '../../../core/services/analytics.service';
import { RowSharingService } from '../../../core/services/row-sharing.service';
import { ShareDialogComponent, ShareDialogData } from '../sharing/share-dialog.component';
import { MAX_BULK_SHARE, Transaction, TransactionFilters } from '../../../models';
import { dayKey } from '../../../core/utils/transaction-date.utils';
import { provideAppDialogs } from '../../../core/config/dialog.config';
import {
  MockAuthService,
  MockFirestoreService,
  PALETTES,
  accessibleName,
  atExtraLarge,
  catalogTranslationStub,
  catalogTranslator,
  channels,
  closeEveryDialog,
  createTransaction,
  createTranslationStub,
  createUser,
  echoTranslation,
  expectPainted,
  expectTapsWithin,
  expectEdgeFirmInHighContrast,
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
  needsMotion,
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
    isReading: computed(() => fetchingEdge() !== null),
    reachedStart: signal(true),
    reachedEnd: signal(true),
    totalCount: signal<number | null>(null),
    loadError: signal<'initial' | 'prev' | 'next' | null>(null),
    scrollTarget,
    resetSeq: signal(0),
    searchReach: signal<SearchReach | null>(null),
    mayRead: jasmine.createSpy('mayRead').and.returnValue(true),
    readOn: jasmine.createSpy('readOn'),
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

/** A form's shape: two fields, and an action row a notice can stand over. */
@Component({
  selector: 'app-list-form-dialog',
  imports: [MatDialogModule],
  template: `
    <mat-dialog-content><input class="amount" /><input class="note" /></mat-dialog-content>
    <mat-dialog-actions><button type="button">Save</button></mat-dialog-actions>
  `,
})
class ListFormDialogComponent {}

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
    dialog = jasmine.createSpyObj('MatDialog', ['open'], { openDialogs: [] });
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

  describe('the scroll anchor of a page fetch while the list scrolls under it (#678)', () => {
    interface Paging {
      maybeFetch(): Promise<void>;
      isNearEdge(edge: 'top' | 'bottom'): boolean;
      scrollParent: HTMLElement | null;
    }
    let scroller: HTMLElement;
    let above: HTMLElement;
    let below: HTMLElement;
    let inside: ComponentFixture<TransactionListComponent>;
    let list: Paging;

    /**
     * A list of its own inside a box that scrolls, as the shell's `.main-container` holds the page's,
     * with room to scroll either way. The describe's own list is taken down first: the two would share
     * one window, and each answer queued for a fetch here could go to the other.
     */
    function aListInAScrollingBox(): void {
      fixture.destroy();
      scroller = document.createElement('div');
      scroller.style.cssText = 'height: 300px; overflow-y: auto; position: relative;';
      above = document.createElement('div');
      above.style.height = '1000px';
      below = document.createElement('div');
      below.style.height = '4000px';
      inside = TestBed.createComponent(TransactionListComponent);
      scroller.append(above, inside.nativeElement, below);
      document.body.appendChild(scroller);
      inside.componentRef.setInput('transactions', txns);
      inside.detectChanges();
      TestBed.tick();
      list = inside.componentInstance as unknown as Paging;
      const first = scroller.querySelector<HTMLElement>('[data-tx-id]')!;
      scroller.scrollTop += first.getBoundingClientRect().top - scroller.getBoundingClientRect().top - 40;
    }

    beforeEach(aListInAScrollingBox);

    afterEach(() => {
      inside.destroy();
      scroller.remove();
    });

    /**
     * A page fetch at `edge`, held while `meanwhile` runs, then landed with one row and rendered.
     * `asItRenders` runs once the page is in and before the render, where the window's own trim
     * changes the rows. Gives back where the box stood as the fetch began.
     */
    async function fetchWhile(
      edge: 'top' | 'bottom',
      meanwhile: () => void,
      asItRenders: () => void = () => undefined
    ): Promise<number> {
      expect(list.scrollParent).withContext('the box the list pages in').toBe(scroller);
      windowSource.reachedEnd.set(false);
      windowSource.reachedStart.set(false);
      spyOn(list, 'isNearEdge').and.callFake(asked => asked === edge);
      let land!: (added: number) => void;
      (edge === 'bottom' ? windowSource.fetchNext : windowSource.fetchPrev).and.returnValues(
        new Promise<number>(resolve => (land = resolve)),
        Promise.resolve(0)
      );
      const began = scroller.scrollTop;

      const fetching = list.maybeFetch();
      meanwhile();
      land(1);
      for (let turn = 0; turn < 10; turn++) await Promise.resolve();
      asItRenders();
      TestBed.tick();
      await fetching;
      return began;
    }

    it('leaves the list where a scroll took it while a page was appended: a row being scrolled to is not pulled back', async () => {
      const began = await fetchWhile('bottom', () => (scroller.scrollTop += 200));

      expect(scroller.scrollTop).withContext('the box, px, 200 on from where the fetch began').toBe(began + 200);
    });

    it('still moves the list by what a prepended page pushed the rows down', async () => {
      scroller.style.overflowAnchor = 'none';
      const began = await fetchWhile('top', () => (above.style.height = '1300px'));

      expect(scroller.scrollTop).withContext('the box, px, 300 on: the rows stand where they stood').toBe(began + 300);
    });

    it('moves the list by the prepended rows alone when it also scrolled meanwhile', async () => {
      scroller.style.overflowAnchor = 'none';
      const began = await fetchWhile('top', () => {
        above.style.height = '1300px';
        scroller.scrollTop += 200;
      });

      expect(scroller.scrollTop).withContext('the box, px: 200 scrolled and 300 pushed').toBe(began + 500);
    });

    it('keeps the anchor row in its place when an appended page trims more above it than it adds, the box near its bottom: the browser\'s own clamp is not read as a scroll', async () => {
      scroller.style.overflowAnchor = 'none';
      below.style.height = '100px';
      scroller.scrollTop = scroller.scrollHeight;
      const row = scroller.querySelector<HTMLElement>('[data-tx-id]')!;
      const boxTop = scroller.getBoundingClientRect().top;
      const stood = row.getBoundingClientRect().top - boxTop;
      expect(row.getBoundingClientRect().bottom).withContext('the first row, in view as the anchor').toBeGreaterThan(boxTop);

      const began = await fetchWhile(
        'bottom',
        () => undefined,
        () => {
          above.style.height = '400px';
          below.style.height = '200px';
        }
      );

      expect(row.getBoundingClientRect().top - boxTop).withContext('the anchor row, px from the box\'s top').toBeCloseTo(stood, 0);
      expect(scroller.scrollTop).withContext('the box, px: the 600 trimmed above the row, once').toBe(began - 600);
    });

    describe('with a scroll to a row View named still out', () => {
      keepThePageWhereFound();

      /** Resolves once the box has stood at one place for twelve frames, or after 240 of them. */
      async function atRest(): Promise<void> {
        let stood = scroller.scrollTop;
        let still = 0;
        for (let frame = 0; frame < 240 && still < 12; frame++) {
          await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
          still = scroller.scrollTop === stood ? still + 1 : 0;
          stood = scroller.scrollTop;
        }
      }

      /** How far the middle of row `id` stands from the middle of the box, px. */
      function offCentre(id: string): number {
        const row = scroller.querySelector<HTMLElement>(`[data-tx-id="${id}"]`)!.getBoundingClientRect();
        const box = scroller.getBoundingClientRect();
        return Math.abs((row.top + row.bottom) / 2 - (box.top + box.bottom) / 2);
      }

      /** The box at its top, the rows below its fold, and a scroll to the first row started. */
      function startTheScroll(): string {
        scroller.style.overflowAnchor = 'none';
        scroller.scrollTop = 0;
        const id = txns[0].id;
        (inside.componentInstance as unknown as { scrollToTarget(id: string): void }).scrollToTarget(id);
        TestBed.tick();
        return id;
      }

      it('ends on the row when a prepended page lands under the scroll: the anchor\'s write ends the glide, and the scroll is asked for again', async () => {
        const id = startTheScroll();

        await fetchWhile('top', () => (above.style.height = '1300px'));
        await atRest();

        expect(offCentre(id)).withContext('the row\'s middle from the box\'s middle, px').toBeLessThan(2);
      });

      it('leaves the list where the anchor put it once the reader has turned the wheel: the scroll is not asked for again', async () => {
        startTheScroll();
        scroller.dispatchEvent(new WheelEvent('wheel', { bubbles: true, deltaY: 1 }));

        await fetchWhile('top', () => (above.style.height = '1300px'));
        const written = scroller.scrollTop;
        await atRest();

        expect(scroller.scrollTop).withContext('the box, px, where the anchor wrote it').toBe(written);
      });
    });
  });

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

      const rows = fixture.nativeElement.querySelectorAll('[data-tx-id]');
      expect(rows.length).withContext('rows carry the anchor attribute').toBeGreaterThan(0);
      (rows[0] as HTMLElement).scrollIntoView({ block: 'center', behavior: 'instant' });
      expect(rows[0].getBoundingClientRect().bottom)
        .withContext('the anchor row is measurable, so runAnchored keeps an anchorId')
        .toBeGreaterThan(0);

      spyOn(internals(component), 'isNearEdge').and.callFake(
        (edge: 'top' | 'bottom') => edge === 'bottom'
      );

      let landFetch!: (added: number) => void;
      windowSource.fetchNext.and.returnValues(
        new Promise<number>((resolve) => { landFetch = resolve; }),
        Promise.resolve(0)
      );

      const pending = internals(component).maybeFetch();
      expect(windowSource.fetchNext)
        .withContext('the near-edge check started a page fetch')
        .toHaveBeenCalled();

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

    it('still runs the scroll-into-view correction while the view is alive', () => {
      internals(component).scrollToTarget(txns[0].id);
      TestBed.tick();

      expect(windowSource.clearScrollTarget)
        .withContext('the guard must not short-circuit the live path; the correction is a render hook, run by TestBed.tick, since zone-mode detectChanges runs none and the tick zone stability brings can land after this assertion')
        .toHaveBeenCalled();
    });

    it('clears the scroll target when the row has not rendered yet', () => {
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
    dialog = jasmine.createSpyObj('MatDialog', ['open'], { openDialogs: [] });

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

  it('parts its rows by the border token: 3:1 on the list in both high-contrast palettes, as it was in light and dark', () => {
    const dividers = (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>('.mobile-divider');
    expect(dividers.length).withContext('one divider between two rows').toBe(1);
    expectEdgeFirmInHighContrast(dividers[0], 'background-color', 'the divider between the rows');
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
    dialog = jasmine.createSpyObj('MatDialog', ['open'], { openDialogs: [] });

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
        data: { note: 'Ripe by Friday\nfrom the corner stall', description: 'Banana' },
      })
    );
    const options = dialog.open.calls.mostRecent().args[1] as Record<string, unknown>;
    for (const key of ['width', 'maxWidth', 'minWidth']) {
      expect(Object.keys(options))
        .withContext(`the note dialog opens at the default size, so its options carry no ${key}`)
        .not.toContain(key);
    }
  });

  it('does not open the editor behind the note dialog', () => {
    const editSpy = jasmine.createSpy('edit');
    component.edit.subscribe(editSpy);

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

  it('names each row menu after the row it belongs to', () => {
    const triggers: HTMLElement[] = Array.from(fixture.nativeElement.querySelectorAll('.action-btn'));

    expect(triggers.map(trigger => trigger.getAttribute('aria-label'))).toEqual([
      'common.moreActionsFor:{"description":"Banana"}',
      'common.moreActionsFor:{"description":"Apple"}',
    ]);
  });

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
    dialog = jasmine.createSpyObj('MatDialog', ['open'], { openDialogs: [] });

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

    receiptButtons()[0].click();

    expect(editSpy).not.toHaveBeenCalled();
  });
});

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

        describe('with a dialog open over the list', () => {
          const field = (): HTMLElement => document.querySelector<HTMLElement>('app-list-form-dialog .note')!;

          /** Row 'b' deleted, a form opened over its Undo with focus in the second field, and Undo pressed as a mouse presses it. */
          async function pressUndoOverForm(pressed: () => void): Promise<void> {
            await confirmAndHide('b');
            TestBed.inject(NotificationService).withAction('Deleted Apple', 'Undo').onAction(pressed);
            const form = TestBed.inject(MatDialog).open(ListFormDialogComponent);
            fixture.detectChanges();
            TestBed.tick();
            await firstValueFrom(form.afterOpened());
            field().focus();
            scrolledTo.calls.reset();
            const undo = document.querySelector<HTMLElement>('.mat-mdc-snack-bar-container button')!;
            undo.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
            undo.focus();
            undo.click();
            fixture.detectChanges();
            TestBed.tick();
          }

          it('after Undo, lists the row, scrolls nothing and leaves focus in the field that held it', async () => {
            await pressUndoOverForm(() => bringBack('b', 'deleteUndone'));

            expect((fixture.nativeElement as HTMLElement).querySelector('[data-tx-id="b"]')).withContext('the restored row').not.toBeNull();
            expect(document.activeElement).withContext("focus, in the form's field").toBe(field());
            expect(windowSource().requestScrollTo).not.toHaveBeenCalled();
            expect(scrolledTo).withContext('a scroll of the list under the form').not.toHaveBeenCalled();
          });

          it('after an Undo that came too late, leaves focus in the field that held it', async () => {
            await pressUndoOverForm(() => fixture.componentInstance.deleteTooLate('b'));

            expect(document.activeElement).withContext("focus, in the form's field").toBe(field());
          });

          for (const why of ['deleteUndone', 'deleteFailed', 'deleteTooLate'] as const) {
            it(`offers no row focus that dropped, nor a scroll, on ${why}`, async () => {
              await confirmAndHide('b');
              const form = TestBed.inject(MatDialog).open(ListFormDialogComponent);
              fixture.detectChanges();
              TestBed.tick();
              await firstValueFrom(form.afterOpened());
              (document.activeElement as HTMLElement).blur();

              if (why === 'deleteTooLate') fixture.componentInstance.deleteTooLate('b');
              else bringBack('b', why);
              fixture.detectChanges();
              TestBed.tick();

              expect((fixture.nativeElement as HTMLElement).contains(document.activeElement))
                .withContext('focus, in the list under the form')
                .toBeFalse();
              expect(windowSource().requestScrollTo).not.toHaveBeenCalled();
            });
          }
        });

        it('after an Undo that came too late, moves focus off the notice as it leaves, to the row that followed the one gone', async () => {
          await confirmAndHide('b');
          const notice = document.createElement('div');
          notice.className = 'mat-mdc-snack-bar-container';
          notice.setAttribute('mat-exit', '');
          const undo = document.createElement('button');
          notice.append(undo);
          document.body.append(notice);
          try {
            undo.focus();

            fixture.componentInstance.deleteTooLate('b');
            fixture.detectChanges();
            TestBed.tick();

            expect(document.activeElement).withContext('focus, on the menu button of the row that followed').toBe(menuButton('c'));
            expect(windowSource().requestScrollTo).withContext('a scroll to a row that is gone').not.toHaveBeenCalled();
          } finally {
            notice.remove();
          }
        });

        it('after an Undo that came too late, leaves focus where the reader put it', async () => {
          await confirmAndHide('b');
          const moved = menuButton('a');
          moved.focus();

          fixture.componentInstance.deleteTooLate('b');
          fixture.detectChanges();
          TestBed.tick();

          expect(document.activeElement).withContext('focus, where the reader put it').toBe(moved);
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

/** The list as the Transactions page draws it, under the page's header. */
@Component({
  standalone: true,
  imports: [PageHeaderComponent, TransactionListComponent],
  template: '<app-page-header titleKey="transactions.title" /><app-transaction-list [transactions]="rows()" />',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class ListOnItsPageComponent {
  readonly rows = signal<Transaction[]>([]);
}

describe("TransactionListComponent a first load that failed: its words said at once, and focus after its Retry (real template)", () => {
  let fixture: ComponentFixture<TransactionListComponent>;
  let host: HTMLElement;
  let windowSource: ReturnType<typeof createMockWindowSource>;
  let reload: jasmine.Spy;
  let onDevice: boolean;
  let households: Record<string, unknown>[];

  const banana = createTransaction({ id: 'a', amount: 30, description: 'Banana' });
  const apple = createTransaction({ id: 'b', amount: 10, description: 'Apple' });
  const cherry = createTransaction({ id: 'c', amount: 20, description: 'Cherry' });

  async function configure(desktop: boolean): Promise<void> {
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
        { provide: MatDialog, useValue: jasmine.createSpyObj('MatDialog', ['open'], { openDialogs: [] }) },
        { provide: QuickAddService, useValue: jasmine.createSpyObj('QuickAddService', ['openAddTransaction']) },
        { provide: FirestoreService, useValue: { subscribeToCollection: () => of(households) } },
        { provide: PAGE_RELOAD, useValue: onDevice ? null : reload },
        provideNoMotion(),
      ],
    }).compileComponents();
  }

  async function render(desktop: boolean, rows: readonly Transaction[] = []): Promise<void> {
    await configure(desktop);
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
    reload = jasmine.createSpy('reload');
    onDevice = false;
    households = [];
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

  for (const [place, failing] of [['in place of the rows', 'initial'], ['above the rows', 'prev'], ['below the rows', 'next']] as const) {
    it(`opens every read that stopped on its Retry ${place}: its own once, another's failed one with no focus of its own, and the ones held stale (#675)`, async () => {
      windowSource.loadError.set(failing);
      windowSource.reachedStart.set(failing !== 'prev');
      await render(false, failing === 'initial' ? [] : [banana, apple]);
      const reads = TestBed.inject(StaleReadsService);
      const refreshed = spyOn(reads, 'refresh').and.callThrough();
      const reopened: boolean[] = [];
      TestBed.runInInjectionContext(() => {
        reads.registerFailed({ stands: () => true, reopen: retried => reopened.push(retried) });
        reads.registerFailed({ stands: () => false, reopen: () => fail('opened a read that does not stand failed') });
      });

      host.querySelector<HTMLElement>('.edge-row button')!.click();

      expect(windowSource.retry).withContext("the list's own read").toHaveBeenCalledTimes(1);
      expect(reopened).withContext("another page read's own opening, told it was not pressed").toEqual([false]);
      expect(refreshed).withContext('the reads held stale').toHaveBeenCalledTimes(1);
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

  for (const [shown, gone] of [['Retry', false], ['Reload page', true]] as const) {
    it(`describes the list's ${shown} by the sentence that says the load failed`, async () => {
      await render(false);
      if (gone) TestBed.inject(ClientGoneService).mark();
      fixture.detectChanges();

      const button = host.querySelector<HTMLButtonElement>('.initial-error button');
      const alert = host.querySelector<HTMLElement>('.initial-error [role="alert"]');
      const described = button?.getAttribute('aria-describedby');
      expect(described).withContext(`the id ${shown} is described by`).toBeTruthy();
      expect(document.getElementById(described ?? '')).withContext('the element that id names').toBe(alert);
      expect(alert?.textContent?.trim()).withContext('its words').toBe('transactions.loadMoreError');
      expect(button?.getAttribute('aria-label')).withContext('its own name').toBe(gone ? null : 'transactions.retryList');
    });
  }

  it('gives the sentence of each list on the page an id of its own', async () => {
    await render(false);
    const second = TestBed.createComponent(TransactionListComponent);
    second.detectChanges();

    const other = (second.nativeElement as HTMLElement).querySelector('.initial-error [role="alert"]')?.id;
    expect(other).withContext("the second list's sentence id").toBeTruthy();
    expect(other).not.toBe(host.querySelector('.initial-error [role="alert"]')?.id);
  });

  describe("drawn in a page, under the page's heading", () => {
    let page: ComponentFixture<ListOnItsPageComponent>;
    const heading = (): HTMLElement => host.querySelector<HTMLElement>('h1.page-title')!;
    const listRetry = (): HTMLElement | null => host.querySelector<HTMLElement>('.initial-error button');
    const menuOf = (id: string): HTMLElement | null => host.querySelector<HTMLElement>(`[data-tx-id="${id}"] .row-menu-btn`);

    function draw(): void {
      page.detectChanges();
      TestBed.tick();
    }

    function list(rows: readonly Transaction[]): void {
      page.componentInstance.rows.set([...rows]);
      draw();
    }

    async function renderOnPage(rows: readonly Transaction[] = []): Promise<void> {
      await configure(false);
      page = TestBed.createComponent(ListOnItsPageComponent);
      host = page.nativeElement as HTMLElement;
      document.body.appendChild(host);
      list(rows);
      expect(heading()).withContext("the page's heading").not.toBeNull();
    }

    /** Presses the list's Retry, focused first as a press focuses it, unless `held` is false. */
    function pressListRetry(held = true): void {
      const retry = listRetry();
      expect(retry).withContext("the list's Retry").not.toBeNull();
      if (held) retry!.focus();
      retry!.click();
      draw();
      expect(listRetry()).withContext("the list's Retry, gone as the load starts").toBeNull();
    }

    function landOnPageWith(rows: readonly Transaction[]): void {
      windowSource.reachedEnd.set(true);
      windowSource.resetSeq.update(seq => seq + 1);
      list(rows);
    }

    it("stands focus on the page's heading, no tab stop, while the load its Retry started is out, and hands it on to the first row", async () => {
      await renderOnPage();

      pressListRetry();

      expect(document.activeElement).withContext('focus, while the load is out').toBe(heading());
      expect(heading().tabIndex).withContext("the heading's tabindex").toBe(-1);

      landOnPageWith([cherry, apple]);

      expect(menuOf('c')).withContext("the first row's menu button").not.toBeNull();
      expect(document.activeElement).withContext('focus, once the load landed').toBe(menuOf('c'));
    });

    it("stands focus on the page's heading without scrolling the page to it", async () => {
      await renderOnPage();
      const focus = spyOn(heading(), 'focus').and.callThrough();

      pressListRetry();

      expect(focus.calls.allArgs()).withContext("the heading's focus").toEqual([[{ preventScroll: true }]]);
    });

    it("hands focus from the page's heading back to Retry when the load fails again", async () => {
      await renderOnPage();
      pressListRetry();
      expect(document.activeElement).withContext('focus, while the load is out').toBe(heading());

      windowSource.loadError.set('initial');
      draw();

      expect(listRetry()).withContext("the list's Retry, back").not.toBeNull();
      expect(document.activeElement).withContext('focus, once the load failed again').toBe(listRetry());
    });

    it("hands focus from the page's heading to the empty state's button when the load lands with no row", async () => {
      await renderOnPage();
      pressListRetry();

      landOnPageWith([]);

      const add = host.querySelector<HTMLElement>('app-empty-state button');
      expect(add).withContext("the empty state's button").not.toBeNull();
      expect(document.activeElement).toBe(add);
    });

    it("leaves focus the reader moved off the page's heading while the load was out", async () => {
      await renderOnPage();
      pressListRetry();
      const elsewhere = document.body.appendChild(document.createElement('button'));
      elsewhere.type = 'button';
      try {
        elsewhere.focus();

        landOnPageWith([cherry]);

        expect(document.activeElement).withContext('focus, where the reader put it').toBe(elsewhere);
      } finally {
        elsewhere.remove();
      }
    });

    it('moves no focus from a Retry pressed while the reader holds focus elsewhere', async () => {
      await renderOnPage();
      const elsewhere = document.body.appendChild(document.createElement('button'));
      elsewhere.type = 'button';
      try {
        elsewhere.focus();

        pressListRetry(false);
        expect(document.activeElement).withContext('focus, while the load is out').toBe(elsewhere);

        landOnPageWith([cherry]);

        expect(document.activeElement).withContext('focus, once the load landed').toBe(elsewhere);
      } finally {
        elsewhere.remove();
      }
    });

    it("leaves focus an arrival stood on the page's heading there when the first load fails", async () => {
      windowSource.loadError.set(null);
      await renderOnPage();
      heading().focus();

      windowSource.loadError.set('initial');
      draw();

      expect(listRetry()).withContext("the list's Retry").not.toBeNull();
      expect(document.activeElement).withContext('focus, once the first load failed').toBe(heading());
    });

    for (const [edge, beside, place] of [['prev', 'a', 'first'], ['next', 'c', 'last']] as const) {
      it(`stands focus on the ${place} row, not on the page's heading, while the ${edge} page its Retry asked for is out`, async () => {
        windowSource.reachedStart.set(edge !== 'prev');
        windowSource.reachedEnd.set(edge !== 'next');
        windowSource.loadError.set(edge);
        windowSource.retry.and.callFake(async () => {
          windowSource.loadError.set(null);
          windowSource.fetchingEdge.set(edge);
        });
        await renderOnPage([banana, apple, cherry]);
        const retry = host.querySelector<HTMLElement>('.edge-row:not(.initial-error) button');
        expect(retry).withContext("the edge row's Retry").not.toBeNull();

        retry!.focus();
        retry!.click();
        draw();

        expect(document.activeElement).withContext(`focus, on the ${place} row's menu button`).toBe(menuOf(beside));
      });
    }
  });

  describe("an edge row's Retry", () => {
    const rows = [banana, apple, cherry];
    const joined = Timestamp.fromMillis(1_000);
    const edgeButton = () => host.querySelector<HTMLButtonElement>('.edge-row:not(.initial-error) button');
    const inRowOf = (id: string, selector: string) => host.querySelector<HTMLElement>(`[data-tx-id="${id}"] ${selector}`);

    /** The list over `listed`, its page at `edge` failed. */
    async function renderFailed(edge: 'prev' | 'next', listed: readonly Transaction[] = rows, desktop = false): Promise<void> {
      windowSource.reachedStart.set(edge !== 'prev');
      windowSource.reachedEnd.set(edge !== 'next');
      windowSource.loadError.set(edge);
      windowSource.retry.and.callFake(async () => {
        windowSource.loadError.set(null);
        windowSource.fetchingEdge.set(edge);
      });
      await render(desktop, listed);
    }

    /** Presses the edge row's Retry, focused first as a press focuses it, unless `held` is false. */
    function press(held = true): void {
      const retry = edgeButton();
      expect(retry).withContext("the edge row's Retry").not.toBeNull();
      if (held) retry!.focus();
      retry!.click();
      fixture.detectChanges();
      TestBed.tick();
      expect(retry!.isConnected).withContext('Retry, still drawn once pressed').toBeFalse();
    }

    /** The page that is out fails, as the window records it. */
    function fail(edge: 'prev' | 'next'): void {
      windowSource.loadError.set(edge);
      windowSource.fetchingEdge.set(null);
      fixture.detectChanges();
      TestBed.tick();
    }

    /** The page that is out lands, and the list is handed `listed`. */
    function land(listed: readonly Transaction[]): void {
      windowSource.fetchingEdge.set(null);
      show(listed);
    }

    for (const [edge, beside, place] of [['prev', 'a', 'first'], ['next', 'c', 'last']] as const) {
      for (const [view, desktop, menu] of [['phone', false, '.row-menu-btn'], ['desktop', true, '.action-btn']] as const) {
        it(`keeps focus on the ${place} row's menu button while the ${edge} page is out, on the ${view} view`, async () => {
          await renderFailed(edge, rows, desktop);

          press();

          expect(document.activeElement).withContext(`focus, on the ${place} row's menu button`).toBe(inRowOf(beside, menu));
        });
      }

      it(`gives focus back to Retry each time the ${edge} page fails again`, async () => {
        await renderFailed(edge);

        for (const attempt of ['second', 'third']) {
          press();
          expect(document.activeElement).withContext(`focus during the ${attempt} attempt`).toBe(inRowOf(beside, '.row-menu-btn'));

          fail(edge);

          expect(edgeButton()).withContext('Retry, back').not.toBeNull();
          expect(document.activeElement).withContext(`focus once the ${attempt} attempt failed`).toBe(edgeButton());
        }
      });

      it(`leaves focus on the row once the ${edge} page lands, and through a later failure there`, async () => {
        await renderFailed(edge);
        press();
        const more = createTransaction({ id: 'z', amount: 5, description: 'Date' });

        land(edge === 'prev' ? [more, ...rows] : [...rows, more]);
        expect(document.activeElement).withContext('focus once the page landed').toBe(inRowOf(beside, '.row-menu-btn'));

        windowSource.fetchingEdge.set(edge);
        fixture.detectChanges();
        fail(edge);
        expect(document.activeElement)
          .withContext('focus once a page the reader did not retry failed')
          .toBe(inRowOf(beside, '.row-menu-btn'));
      });

      it(`lands on the ${place} row's checkbox while rows are being chosen on a phone, and returns from it`, async () => {
        households = [{ id: 'h1', name: 'Home', role: 'owner', since: joined, joinedAt: joined }];
        await renderFailed(edge);
        fixture.componentInstance.toggleSelectMode();
        fixture.detectChanges();

        press();
        const box = inRowOf(beside, '.row-select input');
        expect(box).withContext("the row's checkbox").not.toBeNull();
        expect(document.activeElement).withContext("focus, on the row's checkbox").toBe(box);

        fail(edge);
        expect(document.activeElement).withContext('focus once the page failed again').toBe(edgeButton());
      });
    }

    for (const [edge, beside] of [['prev', 'a'], ['next', 'c']] as const) {
      it(`gives focus back to Retry when the ${edge} page fails again on a desktop, where a row being chosen holds a checkbox ahead of its menu button`, async () => {
        households = [{ id: 'h1', name: 'Home', role: 'owner', since: joined, joinedAt: joined }];
        await renderFailed(edge, rows, true);
        fixture.componentInstance.toggleSelectMode();
        fixture.detectChanges();

        press();
        expect(inRowOf(beside, '.row-select input')).withContext("the row's checkbox").not.toBeNull();
        expect(document.activeElement).withContext("focus, on the row's menu button").toBe(inRowOf(beside, '.action-btn'));

        fail(edge);
        expect(edgeButton()).withContext('Retry, back').not.toBeNull();
        expect(document.activeElement).withContext('focus once the page failed again').toBe(edgeButton());
      });
    }

    it('leaves focus on the row when the retried page landed and the page after it, begun before the list was drawn again, fails', async () => {
      await renderFailed('next');
      press();
      const more = createTransaction({ id: 'z', amount: 5, description: 'Date' });

      windowSource.window.set([...rows, more]);
      windowSource.fetchingEdge.set('next');
      show([...rows, more]);
      fail('next');

      expect(edgeButton()).withContext("the later page's Retry").not.toBeNull();
      expect(document.activeElement).withContext('focus, still on the row').toBe(inRowOf('c', '.row-menu-btn'));
    });

    it('with no row listed, waits for the first row the page or the fill after it lists', async () => {
      await renderFailed('next', []);
      press();
      expect(document.activeElement).withContext('focus while the page is out').toBe(document.body);

      land([]);
      expect(document.activeElement).withContext('focus while the list has neither a row nor an empty state').toBe(document.body);

      windowSource.fetchingEdge.set('next');
      show([cherry, apple]);
      expect(document.activeElement).withContext('focus, on the first row').toBe(inRowOf('c', '.row-menu-btn'));
    });

    it("with no row listed, hands focus to the empty state's button when the page ends the list", async () => {
      await renderFailed('next', []);
      press();

      windowSource.reachedEnd.set(true);
      land([]);

      const add = host.querySelector<HTMLElement>('app-empty-state button');
      expect(add).withContext("the empty state's button").not.toBeNull();
      expect(document.activeElement).toBe(add);
    });

    it('with no row listed, gives focus back to Retry when the page fails again', async () => {
      await renderFailed('next', []);
      press();

      fail('next');

      expect(edgeButton()).withContext('Retry, back').not.toBeNull();
      expect(document.activeElement).toBe(edgeButton());
    });

    it('leaves focus on the row after a press that opens no fetch, and through a later failure there', async () => {
      await renderFailed('next');
      windowSource.retry.and.callFake(async () => windowSource.loadError.set(null));

      press();
      expect(document.activeElement).withContext('focus after the press').toBe(inRowOf('c', '.row-menu-btn'));

      fail('next');
      expect(document.activeElement).withContext('focus once a later page failed').toBe(inRowOf('c', '.row-menu-btn'));
    });

    it('leaves focus the reader moved to another row while the page was out where it is', async () => {
      await renderFailed('next');
      press();
      const moved = inRowOf('a', '.row-menu-btn')!;
      moved.focus();

      fail('next');

      expect(document.activeElement).toBe(moved);
    });

    it('moves no focus for a press that did not hold it, then or when the page fails again', async () => {
      await renderFailed('next');

      press(false);
      expect(document.activeElement).withContext('focus while the page is out').toBe(document.body);

      fail('next');
      expect(document.activeElement).withContext('focus once the page failed again').toBe(document.body);
    });

    /** Confirms `row`'s delete, which the list then follows until the row leaves. */
    function confirmDeleteOf(row: Transaction): void {
      const dialog = TestBed.inject(MatDialog) as jasmine.SpyObj<MatDialog>;
      dialog.open.and.returnValue({ afterClosed: () => of(true) } as never);
      fixture.componentInstance.confirmDelete(row);
    }

    it("leaves focus to a delete already being followed, whose row's neighbour it reaches", async () => {
      await renderFailed('next');
      confirmDeleteOf(banana);

      press();
      show([apple, cherry]);
      expect(document.activeElement).withContext('focus once the row left').toBe(inRowOf('b', '.row-menu-btn'));

      fail('next');
      expect(document.activeElement).withContext('focus once the page failed again').toBe(inRowOf('b', '.row-menu-btn'));
    });

    it('leaves focus where a delete confirmed while the page was out put it, when the page fails again', async () => {
      await renderFailed('next');
      press();
      inRowOf('b', '.row-menu-btn')!.focus();
      confirmDeleteOf(apple);
      show([banana, cherry]);
      expect(document.activeElement).withContext('focus once the row left').toBe(inRowOf('c', '.row-menu-btn'));

      fail('next');
      expect(document.activeElement).withContext('focus once the page failed again').toBe(inRowOf('c', '.row-menu-btn'));
    });
  });

  describe('once the client has shut down', () => {
    /** The client shuts down, as FirestoreService records it, and the list is drawn again. */
    function clientGoes(): void {
      TestBed.inject(ClientGoneService).mark();
      fixture.detectChanges();
      TestBed.tick();
    }

    /** How often the list has asked its page for a reload since this was called. */
    function reloadsAsked(): jasmine.Spy {
      const asked = jasmine.createSpy('reloadPage');
      fixture.componentInstance.reloadPage.subscribe(asked);
      return asked;
    }

    /** The list's words read from `locale`'s catalog from the next row drawn. */
    function speak(locale: 'en' | 'ja' | 'tc'): void {
      const translation = TestBed.inject(TranslationService) as unknown as ReturnType<typeof createTranslationStub>;
      translation.t = catalogTranslator(locale, { strict: true });
      translation.currentLocale.set(locale);
    }

    const words = (el: Element | null): string => {
      const copy = el?.cloneNode(true) as HTMLElement | undefined;
      copy?.querySelector('mat-icon')?.remove();
      return copy?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
    };

    it("turns the first load's Retry into Reload page, named by the words it shows, which asks the page for a reload and loads nothing", async () => {
      await render(false);
      const alert = host.querySelector('.initial-error [role="alert"]');
      const asked = reloadsAsked();

      clientGoes();

      const button = host.querySelector<HTMLButtonElement>('.initial-error button');
      expect(host.querySelector('.initial-error [role="alert"]')).withContext('the alert is the one that was there').toBe(alert);
      expect(words(alert)).toBe('transactions.loadMoreError');
      expect(words(button)).toBe('common.reloadPage');
      expect(button?.hasAttribute('aria-label')).withContext("Retry's own name, kept on a reload").toBeFalse();
      expect(button?.classList).toContain('load-failed-landing');

      button!.click();

      expect(asked).toHaveBeenCalledTimes(1);
      expect(windowSource.retry).not.toHaveBeenCalled();
    });

    for (const edge of ['prev', 'next'] as const) {
      it(`turns the ${edge} page's Retry into Reload page, which asks the page for a reload and loads nothing`, async () => {
        windowSource.loadError.set(edge);
        await render(false, [banana, apple]);
        const asked = reloadsAsked();

        clientGoes();

        const buttons = host.querySelectorAll<HTMLButtonElement>('.edge-row button');
        expect(buttons.length).withContext('buttons in the edge rows').toBe(1);
        expect(words(buttons[0])).toBe('transactions.loadMoreError · common.reloadPage');

        buttons[0].click();

        expect(asked).toHaveBeenCalledTimes(1);
        expect(windowSource.retry).not.toHaveBeenCalled();
      });
    }

    for (const [device, landing] of [[false, 'button'], [true, '[role="alert"]']] as const) {
      const where = device ? 'on a device' : 'on the web';
      const replacement = device ? 'the sentence' : 'Reload page';

      for (const [error, rowSelector] of [
        ['initial', '.initial-error'],
        ['prev', '.edge-row:not(.initial-error)'],
        ['next', '.edge-row:not(.initial-error)'],
      ] as const) {
        const rows = error === 'initial' ? [] : [banana, apple];
        const inRow = (selector: string) => host.querySelector<HTMLElement>(`${rowSelector} ${selector}`);

        /** The list with this row failed, drawn over a client that runs. */
        async function renderFailed(): Promise<void> {
          onDevice = device;
          windowSource.loadError.set(error);
          await render(false, rows);
        }

        it(`hands focus from the ${error} row's Retry to ${replacement} when the client goes under it, ${where}`, async () => {
          await renderFailed();
          const retry = inRow('button')!;
          retry.focus();
          expect(document.activeElement).withContext('focus, on Retry').toBe(retry);

          clientGoes();

          expect(retry.isConnected).withContext('Retry, still drawn').toBeFalse();
          expect(inRow(landing)).withContext(replacement).not.toBeNull();
          expect(document.activeElement).withContext(`focus, on ${replacement}`).toBe(inRow(landing));
        });

        it(`leaves focus put elsewhere where it is when the client goes with the ${error} row up, ${where}`, async () => {
          await renderFailed();
          const elsewhere = document.body.appendChild(document.createElement('button'));
          try {
            elsewhere.focus();

            clientGoes();

            expect(document.activeElement).withContext('focus, where the reader put it').toBe(elsewhere);
          } finally {
            elsewhere.remove();
          }
        });

        it(`moves no focus when the client goes with the ${error} row up and focus nowhere, ${where}`, async () => {
          await renderFailed();
          expect(document.activeElement).withContext('focus before').toBe(document.body);

          clientGoes();

          expect(document.activeElement).withContext('focus after').toBe(document.body);
        });
      }
    }

    it("keeps an edge row's Reload page inside a 240px row at text size 1.3: en", async () => {
      const face = "Verdana, 'DejaVu Sans', sans-serif";
      document.documentElement.style.setProperty('--app-font-scale', '1.3');
      windowSource.loadError.set(null);
      await render(false, [banana, apple]);
      speak('en');
      host.style.display = 'block';
      host.style.width = '240px';
      host.style.fontFamily = face;
      for (const token of ['--mat-sys-label-large-font', '--mat-sys-body-medium-font']) {
        host.style.setProperty(token, face);
      }
      TestBed.inject(ClientGoneService).mark();
      windowSource.loadError.set('next');
      show([banana, apple]);

      try {
        const row = host.querySelector<HTMLElement>('.edge-row')!;
        const button = row.querySelector<HTMLButtonElement>('button')!;
        expect(words(button)).toBe("Couldn't load transactions · Reload page");
        const bounds = row.getBoundingClientRect();
        const box = button.getBoundingClientRect();
        expect(bounds.width).withContext('the row is as wide as its host').toBeLessThanOrEqual(240.5);
        expect(box.width).withContext('the button is laid out').toBeGreaterThan(0);
        expect(box.left).withContext('the button starts inside the row').toBeGreaterThanOrEqual(bounds.left - 0.5);
        expect(box.right).withContext('the button ends inside the row').toBeLessThanOrEqual(bounds.right + 0.5);
        expect(row.scrollWidth).withContext('the row scrolls sideways').toBeLessThanOrEqual(row.clientWidth);
      } finally {
        document.documentElement.style.removeProperty('--app-font-scale');
      }
    });

    for (const [locale, first, page] of [
      ['en', 'Reload page', "Couldn't load transactions · Reload page"],
      ['ja', 'ページを再読み込み', '取引を読み込めませんでした · ページを再読み込み'],
      ['tc', '重新載入頁面', '無法載入交易 · 重新載入頁面'],
    ] as const) {
      it(`reads in the catalog's words: ${locale}`, async () => {
        windowSource.loadError.set(null);
        await render(false, [banana, apple]);
        speak(locale);
        TestBed.inject(ClientGoneService).mark();

        windowSource.loadError.set('next');
        show([banana, apple]);
        expect(words(host.querySelector('.edge-row button'))).toBe(page);

        windowSource.loadError.set('initial');
        show([]);
        expect(words(host.querySelector('.initial-error button'))).toBe(first);
      });
    }

    describe('on a device, where the app has no page to reload', () => {
      /** The stop the spec's translation gives joinSentences to put between two sentences. */
      const STOP = '.';

      beforeEach(() => {
        onDevice = true;
      });

      it('still offers Retry while the client runs', async () => {
        await render(false);

        expect(words(host.querySelector('.initial-error button'))).toBe('common.retry');
        expect(host.querySelector('.initial-error [role="alert"]')?.hasAttribute('tabindex')).toBeFalse();
      });

      it("draws no button for the first load, and says inside the alert to open the app again", async () => {
        await render(false);
        const alert = host.querySelector<HTMLElement>('.initial-error [role="alert"]');

        clientGoes();

        expect(host.querySelector('.initial-error [role="alert"]')).withContext('the alert is the one that was there').toBe(alert);
        expect(host.querySelector('.initial-error button')).toBeNull();
        expect(words(alert)).withContext('the two sentences, joined by the catalog\'s stop').toBe(`transactions.loadMoreError${STOP} common.reopenApp`);
        expect(alert?.getAttribute('tabindex')).toBe('-1');
        expect(alert?.classList).toContain('load-failed-landing');
      });

      for (const edge of ['prev', 'next'] as const) {
        it(`draws no button for the ${edge} page, and says in an alert to open the app again`, async () => {
          windowSource.loadError.set(edge);
          await render(false, [banana, apple]);

          clientGoes();

          const said = host.querySelector<HTMLElement>('.edge-row [role="alert"]');
          expect(host.querySelector('.edge-row button')).toBeNull();
          expect(words(said)).withContext('the two sentences, joined by the catalog\'s stop').toBe(`transactions.loadMoreError${STOP} common.reopenApp`);
          expect(said?.getAttribute('tabindex')).toBe('-1');
          expect(said?.classList).toContain('load-failed-landing');
        });
      }

      it('hands focus to the sentence when the load its Retry started finds the client gone', async () => {
        await render(false);
        pressRetry();

        TestBed.inject(ClientGoneService).mark();
        windowSource.loadError.set('initial');
        show([]);

        const alert = host.querySelector<HTMLElement>('.initial-error [role="alert"]');
        expect(host.querySelector('.initial-error button')).toBeNull();
        expect(document.activeElement).withContext('focus, on the sentence, there being no button').toBe(alert);
      });

      for (const [locale, said] of [
        ['en', "Couldn't load transactions. Close the app and open it again."],
        ['ja', '取引を読み込めませんでした。 アプリを閉じて、もう一度開いてください。'],
        ['tc', '無法載入交易。 請關閉應用程式後再重新開啟。'],
      ] as const) {
        it(`reads its two sentences with the catalog's stop between them: ${locale}`, async () => {
          windowSource.loadError.set(null);
          await render(false, [banana, apple]);
          speak(locale);
          TestBed.inject(ClientGoneService).mark();

          windowSource.loadError.set('next');
          show([banana, apple]);
          expect(words(host.querySelector('.edge-row [role="alert"]'))).toBe(said);

          windowSource.loadError.set('initial');
          show([]);
          expect(words(host.querySelector('.initial-error [role="alert"]'))).toBe(said);
        });
      }
    });
  });
});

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
        { provide: MatDialog, useValue: jasmine.createSpyObj('MatDialog', ['open'], { openDialogs: [] }) },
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
    expect(indicator!.getAttribute('aria-hidden')).toBe('false');

    expect(cells[1].querySelector('.split-indicator')).toBeNull();
  });
});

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
        { provide: MatDialog, useValue: jasmine.createSpyObj('MatDialog', ['open'], { openDialogs: [] }) },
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

  describe('what a header says of the order the rows are in', () => {
    type Column = 'date' | 'description' | 'amount';
    let asked: string[];

    beforeEach(() => {
      asked = [];
      fixture.componentInstance.dateSortChange.subscribe(direction => asked.push(direction));
    });

    const header = (column: Column): HTMLElement =>
      (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(`th.col-${column}`)!;
    const says = (column: Column): string | null => header(column).getAttribute('aria-sort');

    function press(column: Column): void {
      header(column).querySelector<HTMLElement>('.mat-sort-header-container')!.click();
      fixture.detectChanges();
    }

    it('reads descending on the Date header as the list opens', () => {
      expect(says('date')).toBe('descending');
    });

    it('turns the Date header from descending to ascending and back, press by press: none is never said over rows in date order', () => {
      const said: (string | null)[] = [];
      for (let presses = 0; presses < 4; presses++) {
        press('date');
        said.push(says('date'));
      }

      expect(said).withContext("the Date header's aria-sort after each press").toEqual(['ascending', 'descending', 'ascending', 'descending']);
      expect(asked).withContext('the date order asked of the page').toEqual(['asc', 'desc', 'asc', 'desc']);
    });

    for (const column of ['description', 'amount'] as const) {
      it(`gives the order back to the Date header, descending, when the third press on ${column} clears its sort`, () => {
        press(column);
        expect([says(column), says('date')]).withContext('after one press').toEqual(['ascending', 'none']);
        press(column);
        expect([says(column), says('date')]).withContext('after two').toEqual(['descending', 'none']);
        expect(asked).withContext('the date order asked while the column sorts').toEqual([]);

        press(column);

        expect([says(column), says('date')]).withContext('after the third, the rows in date order again').toEqual(['none', 'descending']);
        expect(asked).withContext('the date order asked of the page').toEqual(['desc']);
      });
    }

    it('starts a column again from ascending after its sort was cleared', () => {
      for (let presses = 0; presses < 3; presses++) press('description');

      press('description');

      expect([says('description'), says('date')]).toEqual(['ascending', 'none']);
    });

    describe('after the table was taken down and built again, as an emptied list that fills again does', () => {
      function rebuild(): void {
        const rows = fixture.componentInstance.transactions();
        fixture.componentRef.setInput('transactions', []);
        fixture.detectChanges();
        expect((fixture.nativeElement as HTMLElement).querySelector('table')).withContext('the table while the list is empty').toBeNull();
        fixture.componentRef.setInput('transactions', rows);
        fixture.detectChanges();
      }

      it('still reads ascending on the Date header over rows the page orders oldest first, and its next press asks for newest first', () => {
        press('date');
        fixture.componentRef.setInput('dateSortDirection', 'asc');
        fixture.detectChanges();

        rebuild();

        expect(says('date')).withContext('the rebuilt Date header').toBe('ascending');
        press('date');
        expect(says('date')).withContext('after the next press').toBe('descending');
        expect(asked).withContext('the date order asked of the page').toEqual(['asc', 'desc']);
      });

      it('still reads the Amount sort on its header, none on Date, and the next Date press asks for newest first', () => {
        press('amount');
        press('amount');

        rebuild();

        expect([says('amount'), says('date')]).withContext('the rebuilt headers').toEqual(['descending', 'none']);
        press('amount');
        expect([says('amount'), says('date')]).withContext('after the press that clears Amount').toEqual(['none', 'descending']);
        expect(asked).withContext('the date order asked of the page').toEqual(['desc']);
      });
    });
  });
});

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
        { provide: MatDialog, useValue: jasmine.createSpyObj('MatDialog', ['open'], { openDialogs: [] }) },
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

  describe('the maps link after a description, at 1440px', () => {
    const linked = createTransaction({
      id: 'linked', description: 'Weekly shop', location: { name: 'Aoyama Market', lat: 35.66, lng: 139.71 },
    });
    const unlinked = createTransaction({
      id: 'unlinked', description: 'Weekly shop', location: { name: 'Aoyama Market' },
    });

    /** A row's height and where its place stands in it, px from the row's top to the place's middle. */
    function placed(id: string): { row: number; place: number; words: number } {
      const row = host.querySelector<HTMLElement>(`tr[data-tx-id="${id}"]`)!;
      const box = row.getBoundingClientRect();
      const place = row.querySelector<HTMLElement>('.location-chip')!.getBoundingClientRect();
      const words = row.querySelector<HTMLElement>('.description-text')!.getBoundingClientRect();
      return { row: box.height, place: (place.top + place.bottom) / 2 - box.top, words: words.top - box.top };
    }

    beforeEach(() => {
      host.style.width = '1440px';
      fixture.componentRef.setInput('transactions', [linked, unlinked]);
      fixture.detectChanges();
    });

    it('stands 24px tall or more', () => {
      const link = host.querySelector<HTMLElement>('tr[data-tx-id="linked"] a.location-link')!;

      expect(link.getBoundingClientRect().height).withContext("the link's height, px").toBeGreaterThanOrEqual(24);
    });

    it('leaves its row as tall, and the description and the place where they stood, as a row whose place links nowhere', () => {
      expect(host.querySelector('tr[data-tx-id="unlinked"] a.location-link')).withContext('a link on a place with no coordinates').toBeNull();
      const plain = placed('unlinked');
      const withLink = placed('linked');

      expect(withLink.row).withContext("the row's height, px").toBeCloseTo(plain.row, 0);
      expect(withLink.words).withContext("the description's top, px from the row's").toBeCloseTo(plain.words, 0);
      expect(withLink.place).withContext("the place's middle, px from the row's top").toBeCloseTo(plain.place, 0);
    });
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
        { provide: MatDialog, useValue: jasmine.createSpyObj('MatDialog', ['open'], { openDialogs: [] }) },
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

  async function render(desktop: boolean, households: readonly unknown[] = []): Promise<void> {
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
        { provide: MatDialog, useValue: jasmine.createSpyObj('MatDialog', ['open'], { openDialogs: [] }) },
        { provide: QuickAddService, useValue: jasmine.createSpyObj('QuickAddService', ['openAddTransaction']) },
        { provide: FirestoreService, useValue: { subscribeToCollection: () => of(households) } },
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
      needsMotion();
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

  const OWN_HOUSEHOLD = {
    id: 'h1',
    name: 'Home',
    role: 'owner',
    since: Timestamp.fromMillis(1_000),
    joinedAt: Timestamp.fromMillis(1_000),
  };
  const CHECK_MARK = '✓︎';
  const RING_AND_GLYPH_FLOOR = 3;

  const rowOf = (id: string): HTMLElement => host.querySelector<HTMLElement>(`[data-tx-id="${id}"]`)!;

  /** The element that carries the mark: the phone row's own host, or the table row's first cell. */
  const carrier = (row: HTMLElement, desktop: boolean): HTMLElement =>
    desktop ? row.querySelector<HTMLElement>('td:first-child')! : row;

  const markOf = (row: HTMLElement, desktop: boolean): CSSStyleDeclaration =>
    getComputedStyle(carrier(row, desktop), '::after');

  /** Every box in the row, the row's own first: the marked row's are held to the unmarked row's. */
  const boxesIn = (row: HTMLElement): string[] =>
    [row, ...Array.from(row.querySelectorAll('*'))].map(el => {
      const box = el.getBoundingClientRect();
      return [box.x, box.y, box.width, box.height].map(value => value.toFixed(2)).join(',');
    });

  const px = (value: string): number => parseFloat(value);

  for (const [view, desktop] of [['phone', false], ['desktop', true]] as const) {
    describe(`the ${view} row's ringed tick`, () => {
      it('holds a check mark in text presentation, silent to a screen reader, on a solid ring, while the row is marked', async () => {
        await render(desktop);
        const row = landOn('a')!;
        const mark = markOf(row, desktop);

        expect(mark.content).withContext('the mark, a check mark in text presentation').toContain(CHECK_MARK);
        expect(mark.content).withContext('the mark, an empty alternative text').toMatch(/\/ ""$/);
        for (const side of ['Top', 'Right', 'Bottom', 'Left'] as const) {
          expect(mark.getPropertyValue(`border-${side.toLowerCase()}-style`)).withContext(`${side} of the ring`).toBe('solid');
          expect(px(mark.getPropertyValue(`border-${side.toLowerCase()}-width`)))
            .withContext(`${side} of the ring, px`)
            .toBeGreaterThanOrEqual(1);
        }
        expect(mark.pointerEvents).withContext('the mark takes no touch').toBe('none');
        expect(mark.borderTopLeftRadius).withContext('the mark, a disc').toBe('50%');
      });

      for (const palette of PALETTES) {
        it(`draws the ring and the glyph at 3:1 or more against the disc, in the ${palette.name} palette`, async () => {
          await render(desktop);
          const row = landOn('a')!;
          inPalette(palette.classes, () => {
            const mark = markOf(row, desktop);
            const disc = channels(mark.backgroundColor);
            expect(disc.alpha).withContext('the disc is opaque').toBe(1);
            expect(ratio(channels(mark.borderTopColor).rgb, disc.rgb))
              .withContext('the ring against the disc')
              .toBeGreaterThanOrEqual(RING_AND_GLYPH_FLOOR);
            expect(ratio(channels(mark.color).rgb, disc.rgb))
              .withContext('the glyph against the disc')
              .toBeGreaterThanOrEqual(RING_AND_GLYPH_FLOOR);
          });
        });
      }

      it('is 0.875rem across at the default size and at the Extra large scale, and lies inside the box it marks', async () => {
        await render(desktop);
        const row = landOn('a')!;
        const inside = (): void => {
          const mark = markOf(row, desktop);
          const owner = carrier(row, desktop).getBoundingClientRect();
          const rem = px(getComputedStyle(document.documentElement).fontSize);
          expect(px(mark.width)).withContext('the mark, wide, in rem').toBeCloseTo(0.875 * rem, 1);
          expect(px(mark.height)).withContext('the mark, tall, in rem').toBeCloseTo(0.875 * rem, 1);
          expect(px(mark.left)).withContext('the mark, from the start edge').toBeGreaterThanOrEqual(0);
          expect(px(mark.top)).withContext('the mark, from the top edge').toBeGreaterThanOrEqual(0);
          expect(px(mark.left) + px(mark.width)).withContext('the mark inside, across').toBeLessThanOrEqual(owner.width);
          expect(px(mark.top) + px(mark.height)).withContext('the mark inside, down').toBeLessThanOrEqual(owner.height);
        };
        inside();
        atExtraLarge(fixture);
        inside();
      });

      it('is there with motion on, and under the in-app reduced motion', async () => {
        await render(desktop);
        expect(markOf(landOn('a')!, desktop).content).withContext('motion on').toContain(CHECK_MARK);
        document.documentElement.classList.add('reduced-motion');
        expect(markOf(landOn('a')!, desktop).content).withContext('in-app reduced motion').toContain(CHECK_MARK);
      });

      it('is gone with the highlight, and a row never marked holds none', async () => {
        await render(desktop);
        const row = landOn('a')!;
        expect(markOf(row, desktop).content).withContext('marked').toContain(CHECK_MARK);
        expect(markOf(rowOf('b'), desktop).content).withContext('the row never marked').toBe('none');
        landOn(null);
        expect(markOf(row, desktop).content).withContext('the highlight let go').toBe('none');
      });

      it('moves no box of the row when it comes and goes', async () => {
        await render(desktop);
        const before = boxesIn(rowOf('a'));
        const marked = boxesIn(landOn('a')!);
        expect(marked).withContext('the marked row, box by box').toEqual(before);
        expect(boxesIn(landOn(null)!)).withContext('the row after the mark').toEqual(before);
      });

      it('keeps select mode\'s bar on a marked, chosen row and gains the mark beside it', async () => {
        await render(desktop, [OWN_HOUSEHOLD]);
        host.querySelector<HTMLButtonElement>('button.select-toggle')!.click();
        fixture.detectChanges();
        rowOf('a').click();
        fixture.detectChanges();
        const row = landOn('a')!;
        expect(row.classList.contains('row-selected')).withContext('the row is chosen').toBeTrue();

        const owner = desktop ? row.querySelector<HTMLElement>('td.col-select')! : row;
        const bar = getComputedStyle(owner, '::before');
        expect(bar.width).withContext('the bar').toBe('3px');
        expect(bar.backgroundColor).withContext('the bar, in the primary colour').toBe(tokenValue('--color-primary', 'background-color'));
        expect(markOf(row, desktop).content).withContext('the mark beside the bar').toContain(CHECK_MARK);
        if (!desktop) {
          expect(px(markOf(row, desktop).left)).withContext('the mark clear of the bar').toBeGreaterThanOrEqual(3);
        }
      });

      it('lies under the sticky select bar when its row is scrolled beneath it: one stacking context, the bar above', async () => {
        await render(desktop, [OWN_HOUSEHOLD]);
        const pane = document.createElement('div');
        pane.style.cssText = 'block-size: 240px; overflow-y: auto;';
        document.body.appendChild(pane);
        pane.appendChild(host);
        fixture.componentRef.setInput('transactions', [
          ...txns,
          ...Array.from({ length: 12 }, (_, at) => createTransaction({ id: `more-${at}`, amount: 1, description: `Row ${at}` })),
        ]);
        fixture.detectChanges();
        try {
          host.querySelector<HTMLButtonElement>('button.select-toggle')!.click();
          fixture.detectChanges();
          const row = landOn('a')!;
          const bar = host.querySelector<HTMLElement>('.select-bar.selecting')!;
          const owner = carrier(row, desktop);
          const mark = markOf(row, desktop);

          expect(getComputedStyle(bar).position).withContext('the bar sticks').toBe('sticky');
          expect(Number(getComputedStyle(bar).zIndex))
            .withContext('the bar, above the mark')
            .toBeGreaterThan(Number(mark.zIndex));

          expect(bar.parentElement).withContext('the bar is a child of the list').toBe(host);
          expect(host.contains(owner)).withContext('the mark lies in the same list').toBeTrue();
          for (let each: HTMLElement | null = owner; each && each !== host; each = each.parentElement) {
            const style = getComputedStyle(each);
            const name = each.tagName.toLowerCase() + (each.className ? `.${String(each.className).split(' ')[0]}` : '');
            const makesAContext =
              style.zIndex !== 'auto' ||
              style.position === 'fixed' ||
              style.position === 'sticky' ||
              style.opacity !== '1' ||
              style.transform !== 'none' ||
              style.filter !== 'none' ||
              style.perspective !== 'none' ||
              style.clipPath !== 'none' ||
              style.isolation !== 'auto' ||
              style.mixBlendMode !== 'normal' ||
              style.willChange !== 'auto' ||
              style.containerType !== 'normal' ||
              /layout|paint|strict|content/.test(style.contain) ||
              style.getPropertyValue('backdrop-filter') !== 'none' ||
              !/^none/.test(style.getPropertyValue('mask-image'));
            expect(makesAContext).withContext(`${name} between the mark and the list stacks nothing of its own`).toBeFalse();
          }

          const markTop = (): number => owner.getBoundingClientRect().top + px(mark.top);
          pane.scrollTop += markTop() - bar.getBoundingClientRect().top - 8;
          const over = bar.getBoundingClientRect();
          const at = owner.getBoundingClientRect();
          const left = at.left + px(mark.left);
          expect(pane.scrollTop).withContext('the pane scrolled').toBeGreaterThan(0);
          expect(over.top).withContext('the bar stayed at the top of the pane').toBeCloseTo(pane.getBoundingClientRect().top, 0);
          expect(markTop()).withContext('the mark, below the top of the bar').toBeGreaterThanOrEqual(over.top);
          expect(markTop() + px(mark.height)).withContext('the mark, above the foot of the bar').toBeLessThanOrEqual(over.bottom);
          expect(left).withContext('the mark, after the start of the bar').toBeGreaterThanOrEqual(over.left);
          expect(left + px(mark.width)).withContext('the mark, before the end of the bar').toBeLessThanOrEqual(over.right);
        } finally {
          document.body.appendChild(host);
          pane.remove();
        }
      });

      it('is what the page finds under the sticky select bar, never over it, once the mark is let take a hit; and the same question finds the mark when it is lifted over the bar', async () => {
        await render(desktop, [OWN_HOUSEHOLD]);
        const pane = document.createElement('div');
        pane.style.cssText = 'block-size: 240px; overflow-y: auto;';
        document.body.appendChild(pane);
        pane.appendChild(host);
        fixture.componentRef.setInput('transactions', [
          ...txns,
          ...Array.from({ length: 12 }, (_, at) => createTransaction({ id: `more-${at}`, amount: 1, description: `Row ${at}` })),
        ]);
        fixture.detectChanges();
        const marks = 'app-transaction-row.row-highlight::after, tr.row-highlight > td:first-child::after';
        const hit = document.createElement('style');
        hit.textContent = `${marks} { pointer-events: auto !important; }`;
        const lifted = document.createElement('style');
        lifted.textContent = `${marks} { z-index: 4 !important; }`;
        document.head.appendChild(hit);
        try {
          host.querySelector<HTMLButtonElement>('button.select-toggle')!.click();
          fixture.detectChanges();
          const row = landOn('a')!;
          const bar = host.querySelector<HTMLElement>('.select-bar.selecting')!;
          const owner = carrier(row, desktop);
          const mark = markOf(row, desktop);
          const markTop = (): number => owner.getBoundingClientRect().top + px(mark.top);
          pane.scrollTop += markTop() - bar.getBoundingClientRect().top - 8;
          const x = owner.getBoundingClientRect().left + px(mark.left) + px(mark.width) / 2;
          const y = markTop() + px(mark.height) / 2;
          const over = bar.getBoundingClientRect();
          expect(y).withContext('the middle of the mark, under the bar').toBeGreaterThan(over.top);
          expect(y).withContext('the middle of the mark, under the bar').toBeLessThan(over.bottom);
          expect(mark.pointerEvents).withContext('the mark takes a hit for this case, as its owner').toBe('auto');

          const found = document.elementFromPoint(x, y);
          expect(found !== null && bar.contains(found))
            .withContext(`what the page finds at the middle of the mark: the bar or a part of it, and it found ${found?.tagName.toLowerCase()}.${found?.className}`)
            .toBeTrue();

          document.head.appendChild(lifted);
          const then = document.elementFromPoint(x, y);
          expect(then !== null && (then === owner || owner.contains(then)) && !bar.contains(then))
            .withContext('with the mark lifted over the bar, the same question finds the mark\'s owner: the question tells the two apart')
            .toBeTrue();
        } finally {
          hit.remove();
          lifted.remove();
          document.body.appendChild(host);
          pane.remove();
        }
      });

      it('reads right to left from the other edge: the mark 4px in from the right, inside its box, and the chosen row\'s bar on the right edge', async () => {
        await render(desktop, [OWN_HOUSEHOLD]);
        host.dir = 'rtl';
        try {
          host.querySelector<HTMLButtonElement>('button.select-toggle')!.click();
          fixture.detectChanges();
          rowOf('a').click();
          fixture.detectChanges();
          const row = landOn('a')!;
          const owner = desktop ? row.querySelector<HTMLElement>('td.col-select')! : row;
          const mark = markOf(row, desktop);
          const bar = getComputedStyle(owner, '::before');
          const box = owner.getBoundingClientRect();

          expect(getComputedStyle(owner).direction).withContext('the owner reads right to left').toBe('rtl');
          expect(px(mark.right)).withContext('the mark, from the right edge, which is the start').toBeCloseTo(4, 1);
          expect(px(mark.left)).withContext('the mark, inside from the left').toBeGreaterThanOrEqual(0);
          expect(px(mark.left) + px(mark.width) + px(mark.right)).withContext('the mark and its two offsets fill the owner').toBeCloseTo(box.width, 0);
          expect(px(bar.right)).withContext('the bar, on the right edge').toBeCloseTo(0, 1);
          expect(bar.width).withContext('the bar').toBe('3px');
          expect(px(mark.right)).withContext('the mark clear of the bar').toBeGreaterThanOrEqual(3);
        } finally {
          host.removeAttribute('dir');
        }
      });
    });
  }

  it('paints the mark over the table\'s select cell bar and clear of it: the cell holds both, the bar 3px at the start and the mark from 4px, one layer up', async () => {
    await render(true, [OWN_HOUSEHOLD]);
    host.querySelector<HTMLButtonElement>('button.select-toggle')!.click();
    fixture.detectChanges();
    rowOf('a').click();
    fixture.detectChanges();
    const row = landOn('a')!;
    const cell = row.querySelector<HTMLElement>('td.col-select')!;

    expect(cell).withContext('the select cell is the row\'s first, so it carries the mark too').toBe(carrier(row, true));
    const bar = getComputedStyle(cell, '::before');
    const mark = getComputedStyle(cell, '::after');
    expect(bar.content).withContext('the cell\'s bar is drawn').not.toBe('none');
    expect(mark.content).withContext('the cell\'s mark is drawn').toContain(CHECK_MARK);
    expect(px(bar.left) + px(bar.width)).withContext('the bar ends at 3px').toBeCloseTo(3, 1);
    expect(px(mark.left)).withContext('the mark starts past the bar').toBeGreaterThanOrEqual(px(bar.left) + px(bar.width));
    expect(Number(mark.zIndex)).withContext('the mark, a layer over the bar in the cell they share').toBeGreaterThan(Number(bar.zIndex));
    expect(getComputedStyle(cell).position).withContext('the cell places both').toBe('relative');
  });

  describe("the stylesheet's two marks", () => {
    const ownRules = (): CSSStyleRule[] => {
      const scope = Array.from(rowOf('a').attributes).find(attr => attr.name.startsWith('_ngcontent-'))!.name;
      return styleRules()
        .filter(
          ({ rule }) =>
            rule.selectorText.includes(scope) &&
            rule.selectorText.includes('::after') &&
            /^(app-transaction-row|tr|td|\.table-row|\.col-|\.mat-mdc-(row|cell))/.test(rule.selectorText)
        )
        .map(({ rule }) => rule);
    };

    it('gives each list one rule for it outside the @supports block, outside any motion query, and the row never marked none', async () => {
      await render(false);
      const sheet = styleRules();
      const named = (pattern: RegExp) =>
        sheet.filter(({ rule }) => pattern.test(rule.selectorText) && !(rule.parentRule instanceof CSSSupportsRule));
      const phone = named(/^app-transaction-row\.row-highlight\[_ngcontent-[^\]]+\]::after$/);
      const table = named(/^tr\.row-highlight\[_ngcontent-[^\]]+\] > td\[_ngcontent-[^\]]+\]:first-child::after$/);
      expect(phone.length).withContext('the phone list rule').toBe(1);
      expect(table.length).withContext('the table rule').toBe(1);
      expect(phone[0].media).withContext('the phone rule, in no media query').toBeNull();
      expect(table[0].media).withContext('the table rule, in no media query').toBeNull();

      const rules = ownRules();
      expect(rules.length).withContext("the list's own ::after rules").toBeGreaterThan(0);
      for (const rule of rules) {
        expect(rule.selectorText).withContext('only a marked row or its first cell holds an ::after').toContain('.row-highlight');
      }
    });

    it("gives every engine the plain glyph in a rule outside any @supports block, and the silent form only in a rule under one that asks for generated content's alternative text", async () => {
      await render(false);
      const sheet = styleRules();
      const supportsAround = (rule: CSSRule): CSSSupportsRule | null => {
        for (let parent = rule.parentRule; parent; parent = parent.parentRule) {
          if (parent instanceof CSSSupportsRule) return parent;
        }
        return null;
      };
      const lists = [
        ['the phone list', /^app-transaction-row\.row-highlight\[_ngcontent-[^\]]+\]::after$/],
        ['the table', /^tr\.row-highlight\[_ngcontent-[^\]]+\] > td\[_ngcontent-[^\]]+\]:first-child::after$/],
      ] as const;
      for (const [list, pattern] of lists) {
        const rules = sheet.map(({ rule }) => rule).filter(rule => pattern.test(rule.selectorText));
        const plain = rules.filter(rule => supportsAround(rule) === null);
        const silent = rules.filter(rule => supportsAround(rule) !== null);

        expect(plain.length).withContext(`${list}: one rule outside any @supports block`).toBe(1);
        expect(plain[0]?.style.getPropertyValue('content')).withContext(`${list}: the glyph alone, which every engine keeps`).toBe(`"${CHECK_MARK}"`);

        expect(silent.length).withContext(`${list}: one rule under an @supports block, its selector scoped`).toBe(1);
        expect(supportsAround(silent[0])?.conditionText).withContext(`${list}: the block asks for the alternative text`).toMatch(/content:.*\/\s*""/);
        expect(silent[0]?.style.getPropertyValue('content')).withContext(`${list}: the glyph with an empty alternative text`).toBe(`"${CHECK_MARK}" / ""`);
        expect(silent[0]?.style.length).withContext(`${list}: the block declares content and nothing else`).toBe(1);
      }
    });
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
        { provide: MatDialog, useValue: jasmine.createSpyObj('MatDialog', ['open'], { openDialogs: [] }) },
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
    dialog = jasmine.createSpyObj('MatDialog', ['open'], { openDialogs: [] });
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
    dialog = jasmine.createSpyObj('MatDialog', ['open'], { openDialogs: [] });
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
      const row = t('transactions.rowLabel', { description: nameless, amount: '-\u2060USD 5', date: 'rel' });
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
      expect(announcer.announce.calls.allArgs()).toEqual([[
        `transactions.select.count:{"count":${MAX_BULK_SHARE}}` +
          ` transactions.select.capped:{"max":${MAX_BULK_SHARE},"count":3}`,
        'polite',
        'replace',
      ]]);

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
      expect(windowSource.refresh).toHaveBeenCalled();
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

    it("puts focus that dropped on the checkbox of a row its Undo brings back while choosing", async () => {
      await render();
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
        .toBe(t('transactions.rowLabel', { description: nameless, amount: '-\u2060USD 5', date: 'rel' }));
    });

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
      host.style.display = 'block';
      host.style.width = '311px';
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
        { provide: MatDialog, useValue: jasmine.createSpyObj('MatDialog', ['open'], { openDialogs: [] }) },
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

describe('TransactionListComponent an empty list, in the words a reader sees (real template)', () => {
  let fixture: ComponentFixture<TransactionListComponent>;
  let host: HTMLElement;
  let windowSource: ReturnType<typeof createMockWindowSource>;
  let quickAdd: jasmine.SpyObj<QuickAddService>;

  async function render(locale: 'en' | 'ja' | 'tc', accountHasRows: boolean): Promise<void> {
    await TestBed.configureTestingModule({
      imports: [TransactionListComponent],
      providers: [
        { provide: TransactionWindowService, useValue: windowSource },
        { provide: BreakpointObserver, useValue: { observe: () => of({ matches: false, breakpoints: {} }) } },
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
        { provide: TranslationService, useValue: catalogTranslationStub(locale) },
        { provide: MatDialog, useValue: jasmine.createSpyObj('MatDialog', ['open'], { openDialogs: [] }) },
        { provide: QuickAddService, useValue: quickAdd },
        { provide: FirestoreService, useValue: NO_HOUSEHOLDS },
        provideNoMotion(),
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(TransactionListComponent);
    host = fixture.nativeElement as HTMLElement;
    fixture.componentRef.setInput('transactions', []);
    fixture.componentRef.setInput('accountHasRows', accountHasRows);
    fixture.detectChanges();
  }

  const shown = (selector: string): string =>
    host.querySelector(selector)?.textContent?.replace(/\s+/g, ' ').trim() ?? '';

  beforeEach(() => {
    windowSource = createMockWindowSource();
    quickAdd = jasmine.createSpyObj('QuickAddService', ['openAddTransaction']);
  });

  for (const locale of ['en', 'ja', 'tc'] as const) {
    const say = catalogTranslator(locale, { strict: true });

    it(`tells an account with no rows that it has none yet and offers Add Transaction, with no word of filters, in ${locale}`, async () => {
      await render(locale, false);

      expect(shown('app-empty-state h2')).withContext('the title').toBe(say('transactions.noneYet'));
      expect(shown('app-empty-state')).withContext('the sentence under it').toContain(say('transactions.noneYetHint'));
      expect(shown('app-empty-state')).withContext('the adjust-filters sentence').not.toContain(say('transactions.adjustFilters'));
      expect(shown('app-empty-state')).withContext('the not-found title').not.toContain(say('transactions.noTransactions'));

      const add = host.querySelector<HTMLButtonElement>('app-empty-state button');
      expect(add?.textContent).withContext('the action').toContain(say('transactions.addTransaction'));
      add?.click();
      expect(quickAdd.openAddTransaction).withContext('Add Transaction, through the quick-add seam').toHaveBeenCalledTimes(1);
    });

    it(`tells an account whose filters match nothing to adjust them, as before, in ${locale}`, async () => {
      await render(locale, true);

      expect(shown('app-empty-state h2')).withContext('the title').toBe(say('transactions.noTransactions'));
      expect(shown('app-empty-state')).withContext('the sentence under it').toContain(say('transactions.adjustFilters'));
      expect(shown('app-empty-state')).withContext('the none-yet title').not.toContain(say('transactions.noneYet'));
      expect(shown('app-empty-state')).withContext('the none-yet sentence').not.toContain(say('transactions.noneYetHint'));

      const add = host.querySelector<HTMLButtonElement>('app-empty-state button');
      expect(add?.textContent).withContext('the action').toContain(say('transactions.addTransaction'));
      add?.click();
      expect(quickAdd.openAddTransaction).toHaveBeenCalledTimes(1);
    });
  }

  for (const accountHasRows of [false, true]) {
    it(`shows the failed first load, and neither empty state, with accountHasRows ${accountHasRows}`, async () => {
      windowSource.loadError.set('initial');
      await render('en', accountHasRows);

      expect(host.querySelector('.initial-error')).withContext('the failed-load line and its Retry').not.toBeNull();
      expect(host.querySelector('app-empty-state')).withContext('an empty state over a list that never loaded').toBeNull();
    });
  }

  it('reads the adjust-filters words until it is told the account has no rows', async () => {
    await render('en', true);
    const say = catalogTranslator('en', { strict: true });

    fixture.componentRef.setInput('accountHasRows', false);
    fixture.detectChanges();
    expect(shown('app-empty-state h2')).toBe(say('transactions.noneYet'));

    fixture.componentRef.setInput('accountHasRows', true);
    fixture.detectChanges();
    expect(shown('app-empty-state h2')).toBe(say('transactions.noTransactions'));
  });
});

/**
 * The list as the page draws it: the rows its own window shows, in a box that scrolls and is taller
 * than a handful of rows.
 */
@Component({
  standalone: true,
  imports: [TransactionListComponent],
  template: `
    <div class="searched-box" style="height: 600px; overflow-y: auto;">
      <app-transaction-list [transactions]="source.visibleWindow()" />
    </div>
  `,
})
class SearchedListHost {
  readonly source = inject(TransactionWindowService);
}

describe('TransactionListComponent a search over an account longer than the window (real window)', () => {
  const PATH = 'users/test-user-123/transactions';
  const NAMED = [0, 10, 20, 130, 135, 140];
  let fixture: ComponentFixture<SearchedListHost>;
  let source: TransactionWindowService;
  let firestore: MockFirestoreService;
  let seeded: Transaction[];
  let say: (key: string, params?: Record<string, string | number>) => string;

  beforeEach(async () => {
    say = key => key;
    const currency = jasmine.createSpyObj('CurrencyService', ['formatCurrency', 'amountInBase']);
    currency.amountInBase.and.callFake((t: { amount: number }) => t.amount);
    currency.formatCurrency.and.callFake((a: number, c: string) => `${c} ${a}`);
    const dateFormat = jasmine.createSpyObj('DateFormatService', ['formatDate', 'formatRelativeDate', 'formatRange']);
    dateFormat.formatDate.and.callFake((date: Timestamp) => dayKey(date.toDate()));
    dateFormat.formatRange.and.callFake((start: Timestamp, end: Timestamp) => [start, end].map(date => dayKey(date.toDate())).sort().join(' – '));
    dateFormat.formatRelativeDate.and.returnValue('rel');
    const categoryHelper = jasmine.createSpyObj('CategoryHelperService', [
      'getCategoryName', 'getCategoryIcon', 'getCategoryColor',
    ]);
    categoryHelper.getCategoryName.and.returnValue('Cat');
    categoryHelper.getCategoryIcon.and.returnValue('icon');
    categoryHelper.getCategoryColor.and.returnValue('#000');

    await TestBed.configureTestingModule({
      imports: [SearchedListHost],
      providers: [
        TransactionWindowService,
        { provide: FirestoreService, useClass: MockFirestoreService },
        { provide: AuthService, useClass: MockAuthService },
        { provide: CategoryService, useValue: { categories: signal([]) } },
        { provide: CurrencyService, useValue: currency },
        { provide: DateFormatService, useValue: dateFormat },
        { provide: CategoryHelperService, useValue: categoryHelper },
        { provide: TranslationService, useValue: { t: (key: string, params?: Record<string, string | number>) => say(key, params) } },
        { provide: MatDialog, useValue: jasmine.createSpyObj('MatDialog', ['open'], { openDialogs: [] }) },
        { provide: QuickAddService, useValue: jasmine.createSpyObj('QuickAddService', ['openAddTransaction']) },
        provideNoMotion(),
      ],
    }).compileComponents();

    firestore = TestBed.inject(FirestoreService) as unknown as MockFirestoreService;
    (TestBed.inject(AuthService) as unknown as MockAuthService).setAuthenticated(true);
    const newest = new Date(2026, 5, 30, 12).getTime();
    seeded = Array.from({ length: 147 }, (_, i) =>
      createTransaction({
        id: `txn-${String(i).padStart(4, '0')}`,
        date: Timestamp.fromMillis(newest - i * 60 * 60 * 1000),
        amount: 10 + i,
        description: NAMED.includes(i) ? 'Grocery run' : `row ${i}`,
      })
    );
    firestore.setMockCollection(PATH, seeded);
    source = TestBed.inject(TransactionWindowService);
    source.retryBaseDelayMs = 0;

    fixture = TestBed.createComponent(SearchedListHost);
    document.body.appendChild(fixture.nativeElement);
  });

  afterEach(() => {
    fixture.destroy();
    fixture.nativeElement.remove();
  });

  /** Renders, and lets the list page, until twenty turns in a row have asked the server for nothing. */
  async function untilNoPageIsAsked(): Promise<void> {
    let asked = -1;
    let quiet = 0;
    for (let turn = 0; turn < 400 && quiet < 20; turn++) {
      fixture.detectChanges();
      TestBed.tick();
      await new Promise<void>(resolve => setTimeout(resolve));
      const now = firestore.getPageSpy.calls.length;
      quiet = now === asked ? quiet + 1 : 0;
      asked = now;
    }
    expect(quiet).withContext('turns in a row with no page asked').toBe(20);
  }

  const page = (): HTMLElement => fixture.nativeElement;
  const shownIds = (): (string | undefined)[] =>
    Array.from(page().querySelectorAll<HTMLElement>('[data-tx-id]'), row => row.dataset['txId']);

  it('lists every match of a search with no dates, the three newest with the three oldest, and owes no page at either edge', async () => {
    await source.reset({ searchQuery: 'Grocery run' });
    await untilNoPageIsAsked();

    const box = page().querySelector<HTMLElement>('.searched-box')!;
    expect(box.scrollHeight).withContext('the list, px, inside its 600px box: nothing to scroll').toBeLessThanOrEqual(box.clientHeight);
    expect(shownIds()).withContext('the rows drawn').toEqual(NAMED.map(i => seeded[i].id));
    expect(source.reachedStart()).withContext('the window holds the newest row').toBeTrue();
    expect(source.reachedEnd()).withContext('the window holds the oldest row').toBeTrue();
  });

  it('asks the server for each page of the account once: no page is dropped and read again', async () => {
    await source.reset({ searchQuery: 'Grocery run' });
    await untilNoPageIsAsked();

    expect(firestore.getPageSpy.calls.length).withContext('pages read: the first 50 rows and four of 25').toBe(5);
  });

  describe('on an account longer than ten pages reach', () => {
    /** Rows held once a search has read its first page and the ten after it. */
    const FIRST_STOP = 300;

    /** An account of `count` rows, newest first, the ones at `named` called Grocery run. */
    function seedAccount(count: number, named: readonly number[] = []): void {
      const newest = new Date(2026, 5, 30, 12).getTime();
      seeded = Array.from({ length: count }, (_, i) =>
        createTransaction({
          id: `txn-${String(i).padStart(4, '0')}`,
          date: Timestamp.fromMillis(newest - i * 60 * 60 * 1000),
          amount: 10 + i,
          description: named.includes(i) ? 'Grocery run' : `row ${i}`,
        })
      );
      firestore.setMockCollection(PATH, seeded);
    }

    it('stops a search that lists no row after ten pages, and does not say nothing matched', async () => {
      seedAccount(400);
      await source.reset({ searchQuery: 'Grocery run' });
      await untilNoPageIsAsked();

      expect(firestore.getPageSpy.calls.length).withContext('pages read: the first and ten more').toBe(11);
      expect(source.window().length).withContext('rows held').toBe(FIRST_STOP);
      expect(shownIds()).withContext('the rows drawn').toEqual([]);
      expect(page().querySelector('app-empty-state')).withContext('the empty state').toBeNull();
    });

    it('stops a search that lists a few rows after the same ten', async () => {
      seedAccount(400, [3, 120, 390]);
      await source.reset({ searchQuery: 'Grocery run' });
      await untilNoPageIsAsked();

      expect(firestore.getPageSpy.calls.length).toBe(11);
      expect(shownIds()).toEqual([seeded[3].id, seeded[120].id]);
    });

    it('reads its ten again for a changed search, and none more for a refresh of the same one', async () => {
      seedAccount(400);
      await source.reset({ searchQuery: 'Grocery run' });
      await untilNoPageIsAsked();

      await source.refresh();
      await untilNoPageIsAsked();
      expect(firestore.getPageSpy.calls.length).withContext('the refresh alone').toBe(12);

      await source.reset({ searchQuery: 'No such words' });
      await untilNoPageIsAsked();
      expect(firestore.getPageSpy.calls.length).withContext('the changed search').toBe(23);
    });

    describe('the line at the foot', () => {
      const line = (): HTMLElement | null => page().querySelector<HTMLElement>('.search-reach');
      const words = (): string => line()?.querySelector('p')?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
      const button = (): HTMLButtonElement | null => line()?.querySelector('button') ?? null;
      const label = (): string => button()?.querySelector('.mdc-button__label')?.textContent?.trim() ?? '';
      let said: string[];

      beforeEach(() => {
        say = catalogTranslator('en', { strict: true });
        said = [];
        spyOn(TestBed.inject(AnnouncerService), 'announce').and.callFake(message => void said.push(message));
      });

      /** Searches for Grocery run and lets the list read until it stops. */
      async function search(filters: TransactionFilters = { searchQuery: 'Grocery run' }): Promise<void> {
        await source.reset(filters);
        await untilNoPageIsAsked();
      }

      /** Presses the line's button as a reader who has focus on it, and lets the list read until it stops. */
      async function press(): Promise<void> {
        button()!.focus();
        button()!.click();
        await untilNoPageIsAsked();
      }

      const back = (i: number): string => `Searched back to ${dayKey(seeded[i].date.toDate())}.`;

      it('says how far a search that lists nothing has read, offers older matches, and says both aloud', async () => {
        seedAccount(400);
        await search();

        expect(words()).toBe(back(FIRST_STOP - 1));
        expect(label()).toBe('Search older');
        expect(button()!.getAttribute('aria-describedby')).withContext('the button, described by the line').toBe(line()!.querySelector('p')!.id);
        expect(page().querySelector('app-empty-state')).withContext('the empty state').toBeNull();
        expect(said).toEqual([`0 transactions shown. ${back(FIRST_STOP - 1)}`]);
      });

      it('gives the line of each list on the page an id of its own, which its own button is described by', async () => {
        seedAccount(400);
        await search();
        const second = TestBed.createComponent(SearchedListHost);
        second.detectChanges();

        const [one, other] = [page(), second.nativeElement as HTMLElement].map(root => {
          const id = root.querySelector('.search-more')?.getAttribute('aria-describedby');
          expect(id).withContext('the id its button is described by').toBeTruthy();
          expect(root.querySelector(`[id="${id}"]`)).withContext('the line that id names, in its own list').toBe(root.querySelector('.search-reach-text'));
          return id;
        });
        expect(one).not.toBe(other);
      });

      it('says it under the rows of a search that lists a few', async () => {
        seedAccount(400, [3, 120]);
        await search();

        expect(shownIds().length).toBe(2);
        expect(words()).toBe(back(FIRST_STOP - 1));
        const last = Array.from(page().querySelectorAll('[data-tx-id]')).at(-1)!;
        expect(last.getBoundingClientRect().bottom).toBeLessThanOrEqual(line()!.getBoundingClientRect().top);
        expect(said).toEqual([`2 transactions shown. ${back(FIRST_STOP - 1)}`]);
      });

      it('draws no line while the ten are being read, nor over a search read to its end', async () => {
        for (const [rows, stops] of [[400, true], [147, false]] as const) {
          seedAccount(rows, [3]);
          said.length = 0;
          const before = firestore.getPageSpy.calls.length;
          await source.reset({ searchQuery: 'Grocery run' });
          const read = new Set<number>();
          while (!source.reachedEnd() && source.mayRead('next')) {
            fixture.detectChanges();
            TestBed.tick();
            expect(line()).withContext(`${rows} rows, with ${source.window().length} read`).toBeNull();
            read.add(source.window().length);
            await new Promise<void>(resolve => setTimeout(resolve));
          }
          expect(read.size).withContext(`${rows} rows: the pages the line was looked for after`).toBeGreaterThan(2);
          await untilNoPageIsAsked();
          expect(firestore.getPageSpy.calls.length - before).withContext('pages read').toBe(stops ? 11 : 5);
          expect(line() !== null).withContext(`${rows} rows, once it stopped`).toBe(stops);
          expect(said.length).withContext('the page announces a search that ends').toBe(stops ? 1 : 0);
        }
      });

      it('reads ten more pages for a press, lists what they hold, and keeps focus on the button', async () => {
        seedAccount(700, [3, 390]);
        await search();
        said.length = 0;
        await press();

        expect(firestore.getPageSpy.calls.length).withContext('pages read').toBe(21);
        expect(shownIds()).toEqual([seeded[3].id, seeded[390].id]);
        expect(words()).toBe(back(549));
        expect(document.activeElement).toBe(button());
        expect(said).toEqual([`2 transactions shown. ${back(549)}`]);
      });

      it('holds the button while its pages are read, where a second press asks for nothing more', async () => {
        seedAccount(700);
        await search();
        button()!.focus();
        button()!.click();
        fixture.detectChanges();
        expect(button()!.getAttribute('aria-disabled')).withContext('while reading').toBe('true');
        expect(document.activeElement).withContext('focus while reading').toBe(button());
        button()!.click();
        await untilNoPageIsAsked();

        expect(firestore.getPageSpy.calls.length).toBe(21);
        expect(button()!.getAttribute('aria-disabled')).withContext('once read').not.toBe('true');
      });

      it('gives way to the empty state once the oldest row is read with no match, and hands it focus', async () => {
        seedAccount(400);
        await search();
        said.length = 0;
        await press();

        expect(source.reachedEnd()).toBeTrue();
        expect(line()).toBeNull();
        expect(page().querySelector('app-empty-state')).not.toBeNull();
        expect(document.activeElement).toBe(page().querySelector('app-empty-state button'));
        expect(said).withContext('the empty state is a status of its own').toEqual([]);
      });

      it('leaves once the oldest row is read with matches, and hands focus to the first the press found', async () => {
        seedAccount(400, [3, 390, 395]);
        await search();
        said.length = 0;
        await press();

        expect(line()).toBeNull();
        expect(shownIds()).toEqual([3, 390, 395].map(i => seeded[i].id));
        expect(document.activeElement?.closest('[data-tx-id]')?.getAttribute('data-tx-id')).toBe(seeded[390].id);
        expect(said).toEqual(['3 transactions shown']);
      });

      it('says to set dates at 1,050 rows held, with no button, and stands focus on that sentence', async () => {
        seedAccount(1200, [3]);
        await search();
        await press();
        await press();
        said.length = 0;
        await press();

        const limit = `${back(1049)} One search reads no further. Set dates to narrow it.`;
        expect(source.window().length).toBe(1050);
        expect(words()).toBe(limit);
        expect(button()).toBeNull();
        expect(document.activeElement).toBe(line()!.querySelector('p'));
        expect(said).toEqual([`1 transaction shown. ${limit}`]);
      });

      it('names both ends, and offers more rather than older, for a search read oldest first', async () => {
        seedAccount(400);
        firestore.setMockCollection(PATH, [...seeded].reverse());
        await source.reset({ searchQuery: 'Grocery run' }, 'asc');
        await untilNoPageIsAsked();

        const reach = source.searchReach()!;
        expect(words()).toBe(`Searched ${dayKey(reach.first.toDate())} – ${dayKey(reach.last.toDate())}.`);
        expect(label()).toBe('Search more');
      });

      it('names both ends for a search read round a jump, whose newer rows are unread too', async () => {
        seedAccount(900);
        await source.reset({ searchQuery: 'Grocery run' });
        await source.jumpTo(seeded[400].date);
        await untilNoPageIsAsked();

        expect(words()).toMatch(/^Searched \S+ – \S+\.$/);
        expect(label()).toBe('Search more');
      });

      const between = (newer: number, older: number): string =>
        `Searched ${dayKey(seeded[older].date.toDate())} – ${dayKey(seeded[newer].date.toDate())}.`;

      it('is said aloud too where a jump landed by the oldest row and the ten pages were read upward', async () => {
        seedAccount(900);
        await search();
        said.length = 0;
        await source.jumpTo(seeded[880].date);
        await untilNoPageIsAsked();

        expect(source.reachedEnd()).withContext('the oldest row is read').toBeTrue();
        const first = 880 - 25 * 11;
        expect(words()).toBe(between(first, 899));
        expect(said).toEqual([`0 transactions shown. ${between(first, 899)}`]);
      });

      it('reads the newer rows first for a press after a jump, then the older ones with what is left of the ten', async () => {
        seedAccount(900, [130, 720]);
        await search();
        await source.jumpTo(seeded[400].date);
        await untilNoPageIsAsked();
        expect(shownIds()).withContext('round the jump').toEqual([]);

        said.length = 0;
        await press();
        expect(shownIds()).withContext('after one press').toEqual([seeded[130].id]);
        expect(said).toEqual([`1 transaction shown. ${between(125, 699)}`]);

        said.length = 0;
        await press();
        expect(shownIds()).withContext('after two').toEqual([seeded[130].id, seeded[720].id]);
        expect(said).withContext('one message for the press').toEqual([`2 transactions shown. ${back(799)}`]);
      });

      it('is not said again for a refresh that leaves it reading as it did, with one row deleted and one older read', async () => {
        seedAccount(400, [3, 120]);
        await search();
        said.length = 0;
        const read = words();
        firestore.setMockCollection(PATH, seeded.filter((_, i) => i !== 120));
        await source.refresh();
        await untilNoPageIsAsked();

        expect(source.window().at(-1)!.id).withContext('the last row read').toBe(seeded[FIRST_STOP].id);
        expect(words()).toBe(read);
        expect(said).toEqual([]);
      });

      it('says how many are listed when a press reads the oldest row with the newest ones trimmed', async () => {
        seedAccount(320);
        await search({ minAmount: 1 });
        const box = page().querySelector<HTMLElement>('.searched-box')!;
        for (let turn = 0; turn < 40 && !button(); turn++) {
          box.scrollTop = box.scrollHeight;
          await untilNoPageIsAsked();
        }
        box.scrollTop = box.scrollHeight;
        said.length = 0;
        await press();

        expect(source.reachedEnd()).toBeTrue();
        expect(source.reachedStart()).withContext('the newest rows are trimmed').toBeFalse();
        expect(line()).toBeNull();
        expect(said).toEqual([`${source.visibleWindow().length} transactions shown`]);
      });

      it('gives its place to a page that failed, whose Retry takes the focus, and returns once it is read', async () => {
        seedAccount(700);
        await search();
        const getPage = firestore.getPage.bind(firestore);
        const failing = spyOn(firestore, 'getPage').and.rejectWith(new Error('offline'));
        await press();
        for (let turn = 0; turn < 20; turn++) {
          await new Promise<void>(resolve => setTimeout(resolve));
          fixture.detectChanges();
          TestBed.tick();
        }

        expect(line()).toBeNull();
        const retry = page().querySelector<HTMLButtonElement>('.edge-row .load-failed-landing');
        expect(document.activeElement).toBe(retry);

        failing.and.callFake(getPage);
        retry!.click();
        await untilNoPageIsAsked();
        expect(words()).toBe(back(549));
      });

      it('offers the reload, with focus on it, for a press on a client that has shut down, its page asked for once and left out of the ten', async () => {
        seedAccount(700);
        await search();
        said.length = 0;
        TestBed.inject(ClientGoneService).mark();
        const refused = Object.assign(new Error('terminated'), { code: 'failed-precondition' });
        const pages = spyOn(firestore, 'getPage').and.rejectWith(refused);
        expect(source.mayRead('next')).withContext('the premise: the search has stopped after its ten').toBeFalse();

        await press();

        expect(pages).withContext('pages asked for by the press').toHaveBeenCalledTimes(1);
        expect(source.loadError()).toBe('next');
        expect(line()).withContext("the reach line, its place the failed page's").toBeNull();
        const landing = page().querySelector<HTMLButtonElement>('.edge-row .load-failed-landing');
        expect(landing?.textContent?.replace(/\s+/g, ' ')).withContext('the one button').toContain(say('common.reloadPage'));
        expect(page().querySelectorAll('.edge-row button').length).withContext('and no Retry beside it').toBe(1);
        expect(document.activeElement).withContext('focus').toBe(landing);
        expect(said).withContext('said of a reach that moved nowhere').toEqual([]);
        expect(source.window().length).withContext('rows held').toBe(FIRST_STOP);
        expect(source.mayRead('next')).withContext('the ten pages of the press, none spent').toBeTrue();
      });

      it("holds the button while the page a failed edge's Retry opened is out, where a press asks for nothing and says nothing", async () => {
        seedAccount(700);
        await search();
        const getPage = firestore.getPage.bind(firestore);
        const pages = spyOn(firestore, 'getPage').and.rejectWith(new Error('offline'));
        await press();
        let answer = (): void => undefined;
        const out = new Promise<void>(resolve => (answer = resolve));
        pages.and.callFake(async (path, options) => {
          await out;
          return getPage(path, options);
        });
        page().querySelector<HTMLButtonElement>('.edge-row .load-failed-landing')!.click();
        await untilNoPageIsAsked();
        expect(source.isFetching()).withContext('the retried page, still out').toBeTrue();
        expect(button()?.getAttribute('aria-disabled')).withContext('the button, meanwhile').toBe('true');
        said.length = 0;
        const asked = pages.calls.count();

        await press();

        expect(said).withContext('said by a press while the page is out').toEqual([]);
        expect(pages.calls.count()).withContext('pages asked for by that press').toBe(asked);
        expect(document.activeElement).withContext('focus').toBe(button());

        answer();
        await untilNoPageIsAsked();
        expect(words()).toBe(back(549));
        expect(button()!.getAttribute('aria-disabled')).withContext('once read').not.toBe('true');
      });

      for (const [read, start, after] of [
        ['a refresh', () => source.refresh(), () => back(549)],
        ['a jump', () => source.jumpTo(seeded[400].date), () => between(125, 699)],
      ] as const) {
        it(`holds the button while ${read} is out, where a press asks for nothing and says nothing, and reads on for a press after it`, async () => {
          seedAccount(900);
          await search();
          said.length = 0;
          const getPage = firestore.getPage.bind(firestore);
          let answer = (): void => undefined;
          const out = new Promise<void>(resolve => (answer = resolve));
          const pages = spyOn(firestore, 'getPage').and.callFake(async (path, options) => {
            await out;
            return getPage(path, options);
          });
          const reading = start();
          await untilNoPageIsAsked();
          expect(button()?.getAttribute('aria-disabled')).withContext('the button, meanwhile').toBe('true');
          const asked = pages.calls.count();

          await press();

          expect(said).withContext('said by a press while it is out').toEqual([]);
          expect(pages.calls.count()).withContext('pages asked for by that press').toBe(asked);
          expect(document.activeElement).withContext('focus').toBe(button());

          answer();
          await reading;
          await untilNoPageIsAsked();
          expect(button()!.getAttribute('aria-disabled')).withContext('once read').not.toBe('true');
          await press();
          expect(words()).withContext('the line after a press once it is in').toBe(after());
        });
      }

      it("takes the focus of the list's own Retry once the search it loaded has stopped with no row", async () => {
        seedAccount(400);
        const getPage = firestore.getPage.bind(firestore);
        const failing = spyOn(firestore, 'getPage').and.rejectWith(new Error('offline'));
        const errors = spyOn(console, 'error');
        await search();
        expect(errors).toHaveBeenCalled();
        failing.and.callFake(getPage);

        const retry = page().querySelector<HTMLButtonElement>('.initial-error button')!;
        retry.focus();
        retry.click();
        await untilNoPageIsAsked();

        expect(button()).not.toBeNull();
        expect(document.activeElement).toBe(button());
      });

      it('takes the focus of a deleted row that was the only one the search listed', async () => {
        seedAccount(400, [3]);
        await search();
        (TestBed.inject(MatDialog) as jasmine.SpyObj<MatDialog>).open.and.returnValue({ afterClosed: () => of(true) } as MatDialogRef<unknown>);
        const list = fixture.debugElement.query(By.directive(TransactionListComponent)).componentInstance as TransactionListComponent;
        page().querySelector<HTMLElement>('[data-tx-id] .action-btn, [data-tx-id] .row-menu-btn')!.focus();
        list.confirmDelete(seeded[3]);
        firestore.setMockCollection(PATH, seeded.filter((_, i) => i !== 3));
        await source.refresh();
        await untilNoPageIsAsked();

        expect(shownIds()).toEqual([]);
        expect(document.activeElement).toBe(button());
      });

      it('says nothing of a press whose search was changed while its pages were read', async () => {
        seedAccount(700);
        await search();
        said.length = 0;
        button()!.click();
        await source.reset({ searchQuery: 'row 1' });
        await untilNoPageIsAsked();

        expect(said.filter(message => !message.includes('Searched'))).toEqual([]);
      });

      it('says nothing of a press whose search was changed for one that reads whole at once', async () => {
        seedAccount(700);
        await search();
        said.length = 0;
        button()!.click();
        firestore.setMockCollection(PATH, seeded.slice(0, 20));
        await source.reset({ searchQuery: 'row' });
        await untilNoPageIsAsked();

        expect(source.reachedEnd()).toBeTrue();
        expect(shownIds().length).toBeGreaterThan(0);
        expect(said).withContext('the page announces the changed search').toEqual([]);
      });

      for (const locale of ['en', 'ja', 'tc'] as const) {
        it(`has no accessibility violation, its button 24px or more, inside a 320px list at the largest text, in ${locale}`, async () => {
          say = catalogTranslator(locale, { strict: true });
          page().style.cssText = 'display: block; inline-size: 320px; font-family: Verdana;';
          seedAccount(400);
          await search();
          atExtraLarge(fixture);
          const box = page().getBoundingClientRect();
          for (const part of [line()!.querySelector('p')!, button()!]) {
            const drawn = part.getBoundingClientRect();
            expect(drawn.left).toBeGreaterThanOrEqual(box.left);
            expect(drawn.right).toBeLessThanOrEqual(box.right);
          }
          expect(button()!.getBoundingClientRect().height).toBeGreaterThanOrEqual(24);
          expect(summarizeViolations(await runAxe(line()!))).toEqual([]);
        });
      }

      it('paints its words in --text-muted, at AA, in both themes', async () => {
        seedAccount(400);
        await search();
        for (const theme of ['light', 'dark'] as const) {
          withTheme(theme, () => expectPainted(line()!.querySelector('p')!, '--text-muted', `${theme} reach line`));
        }
      });
    });

    it('reads a list with no search on past ten pages as it is scrolled, and holds a hundred rows of it', async () => {
      seedAccount(500);
      await source.reset({});
      const box = page().querySelector<HTMLElement>('.searched-box')!;
      for (let turn = 0; turn < 40 && !source.reachedEnd(); turn++) {
        await untilNoPageIsAsked();
        box.scrollTop = box.scrollHeight;
        box.dispatchEvent(new Event('scroll'));
        await new Promise<void>(resolve => requestAnimationFrame(() => setTimeout(resolve)));
      }

      expect(source.reachedEnd()).withContext('the oldest row is read').toBeTrue();
      expect(source.window().length).withContext('rows held').toBeLessThanOrEqual(125);
      expect(source.searchReach()).toBeNull();
    });
  });
});
