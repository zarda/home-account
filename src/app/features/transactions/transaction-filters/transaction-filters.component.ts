import { AfterViewInit, ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, ElementRef, EventEmitter, Injector, Input, OnChanges, OnDestroy, OnInit, Output, SimpleChanges, ViewChild, afterNextRender, computed, inject, input, signal, viewChild } from '@angular/core';

import { COMMA, ENTER } from '@angular/cdk/keycodes';
import { FormsModule } from '@angular/forms';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { ErrorStateMatcher } from '@angular/material/core';
import { MatInputModule } from '@angular/material/input';
import { MatDatepicker, MatDatepickerInput, MatDatepickerToggle } from '@angular/material/datepicker';
import { RelabelOpenCalendarDirective } from '../../../shared/directives/relabel-open-calendar.directive';
import { MatButtonModule } from '@angular/material/button';
import { MatChipInputEvent, MatChipsModule } from '@angular/material/chips';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule, MatMenuTrigger } from '@angular/material/menu';
import { Subject, Subscription, debounceTime } from 'rxjs';
import { Category, CurrencyInfo, Goal, SavedSearch, TransactionFilters } from '../../../models';
import { TransactionService } from '../../../core/services/transaction.service';
import { CurrencyService } from '../../../core/services/currency.service';
import { countryOptions } from '../../../core/utils/country-options.utils';
import { LocaleFormatService } from '../../../core/services/locale-format.service';
import { GoalService } from '../../../core/services/goal.service';
import { SearchHistoryService } from '../../../core/services/search-history.service';
import { AnalyticsService } from '../../../core/services/analytics.service';
import { isImeComposition } from '../../../core/utils/keyboard.utils';
import { normalizeTag } from '../../../core/utils/tag.utils';
import {
  DateWindow,
  endOfDay,
  monthWindow,
  pickerBounds,
  startOfDay,
  weekWindow,
  yearWindow,
} from '../../../core/utils/transaction-date.utils';
import { TranslatePipe } from '../../../shared/pipes/translate.pipe';
import { FocusContext, focusWhenRendered } from '../../../shared/utils/focus-when-rendered';

/** Numbers each filter panel's date descriptions, so two panels on one page never share an id. */
let nextDateErrorId = 0;

/** Numbers each filter panel's save-search box, so its label's `for` names that panel's box alone. */
let nextSaveNameId = 0;

/**
 * The transactions page's filters: quick ranges, a search with its recent and
 * saved searches, and a panel of narrowing fields.
 *
 * While the search suggestions are open the component's frame stops clipping
 * its corners, since the suggestions hang below the search box and would
 * otherwise be cut off at the frame's lower edge.
 *
 * Each suggestion row cancels its own mousedown, so a click on it does not take
 * focus from the search box before the row's handler runs; the suggestions'
 * panel does not, so its scrollbar can still be dragged.
 *
 * Each track of the panel's fields is at least 56px plus 10ch, or the panel's
 * whole width where that is less: a date field's 12px start padding and 44px
 * calendar button, and the ten characters, eight digits and two separators, of
 * the longest date any language and format prints. The fields take the form field's own face and size, so a ch is a
 * digit of the input's font at every font scale.
 *
 * The calendar's income and expense dots are styled through ::ng-deep, since
 * the datepicker renders in an overlay, and each lies over the foot of its
 * date's circle: stacked under the date, it needed row height the popup does
 * not have, and fell out of view.
 *
 * The Tags input stands after its chip grid, not in it, so the grid holds
 * rows alone, as its role requires. Material sets a chip input beside the
 * chips only while it is their flex sibling, so the stylesheet makes the Tags
 * field's infix a wrapping row: the input shares the last chip's line where
 * the field has room for it and takes the next line where it has not, never
 * wider than the field.
 */
@Component({
  selector: 'app-transaction-filters',
  standalone: true,
  imports: [
    FormsModule,
    MatFormFieldModule,
    MatSelectModule,
    MatInputModule,
    MatDatepicker,
    RelabelOpenCalendarDirective,
    MatDatepickerInput,
    MatDatepickerToggle,
    MatButtonModule,
    MatChipsModule,
    MatIconModule,
    MatMenuModule,
    TranslatePipe
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './transaction-filters.component.html',
  styleUrl: './transaction-filters.component.scss',
})
export class TransactionFiltersComponent implements OnInit, OnChanges, OnDestroy, AfterViewInit {
  /** The ids of the off-screen text that says why From or To is refused; each input is described by its own. */
  readonly startDateErrorId = `filters-from-error-${nextDateErrorId}`;
  readonly endDateErrorId = `filters-to-error-${nextDateErrorId++}`;
  /** The save-search box's id, which its label's `for` names. */
  readonly saveNameId = `filters-save-name-${nextSaveNameId++}`;

  /**
   * Whether the reader is typing in From or in To: set by the input's own
   * `input` event and cleared when the field is left. Coming back to a field
   * sets nothing, so one that still holds refused text keeps its reason until
   * a key changes it.
   */
  readonly startEditing = signal(false);
  readonly endEditing = signal(false);

  /**
   * When From and To show as refused, outline and reason together: once the
   * field has been left holding text that is no date, and not while that
   * text is being typed again. Material's own rule follows `touched` alone,
   * which stays set after the first blur, so it refused every later entry at
   * its first keystroke.
   */
  readonly startRefused: ErrorStateMatcher = {
    isErrorState: control => !!control?.invalid && !!control.touched && !this.startEditing(),
  };
  readonly endRefused: ErrorStateMatcher = {
    isErrorState: control => !!control?.invalid && !!control.touched && !this.endEditing(),
  };

  private transactionService = inject(TransactionService);
  private cdr = inject(ChangeDetectorRef);
  private currencyService = inject(CurrencyService);
  private localeFormat = inject(LocaleFormatService);
  private goalService = inject(GoalService);
  private elementRef = inject<ElementRef<HTMLElement>>(ElementRef);
  searchHistory = inject(SearchHistoryService);
  private analytics = inject(AnalyticsService);

  /**
   * Where focus goes once Clear all, a suggestion or the save-search box
   * takes the control holding it off the page (focusWhenRendered).
   */
  private readonly focus: FocusContext = {
    host: this.elementRef.nativeElement,
    injector: inject(Injector),
    destroyRef: inject(DestroyRef),
  };

  @ViewChild('dayPicker') dayPicker!: MatDatepicker<Date>;
  @ViewChild('startPicker') startPicker!: MatDatepicker<Date>;
  @ViewChild('endPicker') endPicker!: MatDatepicker<Date>;
  @ViewChild('monthPicker') monthPicker!: MatDatepicker<Date>;
  @ViewChild('yearPicker') yearPicker!: MatDatepicker<Date>;

  /** Custom, whose menu offers the day, month and year pickers. */
  private readonly menuTrigger = viewChild(MatMenuTrigger);

  @Input() categories: Category[] = [];
  @Input() incomeCategories: Category[] = [];
  @Input() initialDate?: Date;
  /**
   * Filters applied from outside the panel (insight chips, smart search).
   * Each new object reference replaces the whole filter set and is emitted,
   * so the panel UI always reflects what was applied externally.
   */
  @Input() presetFilters?: TransactionFilters;
  @Input() showAll = false;
  /**
   * The oldest month the month and year pickers offer. Null leaves them
   * capped at next year with no floor, which is what a failed read gets.
   */
  floor = input<Date | null>(null);
  @Output() filtersChanged = new EventEmitter<TransactionFilters>();

  bounds = computed(() => pickerBounds(this.floor(), new Date()));

  expanded = signal(false);
  activeQuickFilter = signal<string | null>(null);
  readonly tagSeparatorKeys = [ENTER, COMMA] as const;

  filters: TransactionFilters = {};

  currencies: CurrencyInfo[] = this.currencyService.getSupportedCurrencies();

  /**
   * Goals the filter offers: the active ones, plus the goal a filter already
   * names even if it has since been deactivated — an arriving filter (from a
   * goal card or a stored search answer) must render its value and stay
   * clearable. Same rule as the transaction form's picker.
   *
   * A getter rather than a computed: `filters` is a plain object, so the
   * selected id is not a signal. Every path that changes it runs through an
   * event handler, which checks the view anyway.
   */
  get goalOptions(): Goal[] {
    const active = this.goalService.activeGoals();
    const selected = this.filters.goalId;
    if (!selected || active.some(goal => goal.id === selected)) return active;
    const filtered = this.goalService.goals().find(goal => goal.id === selected);
    return filtered ? [...active, filtered] : active;
  }

  /**
   * The countries offered for filtering — the shared list, which the review
   * card's own country picker offers too.
   *
   * A getter rather than a computed, again like goalOptions: `filters` is a
   * plain object, so the selected code is not a signal.
   */
  get countryOptions(): { code: string; name: string }[] {
    return countryOptions(this.localeFormat.locale, this.filters.country);
  }

  /** Store transaction dates for calendar highlighting - keyed by "year-month" */
  private transactionDatesCache = new Map<string, Map<string, 'income' | 'expense' | 'both'>>();
  private loadingMonths = new Set<string>();
  private datesSubs: Subscription[] = [];

  private initialFilterApplied = false;

  /**
   * The two typed controls — search and the amount bounds — are debounced so a
   * filter pass (and window refetch) runs once typing pauses, not per
   * keystroke. Every control the user operates as a single decision (selects,
   * date pickers, quick filters) still emits immediately.
   */
  private static readonly TYPING_DEBOUNCE_MS = 250;
  private searchInput$ = new Subject<void>();
  private searchSub?: Subscription;
  private searchHistorySub?: Subscription;
  /**
   * Keeps the goals goalOptions reads filled: the goal signals are only warm
   * where a page subscribes (ADR 0009), and the transactions page has no goal
   * surface of its own.
   */
  private goalsSub?: Subscription;
  /**
   * Last searchQuery included in any emission; a pending debounce tick whose
   * value already went out (via Enter, blur, or another filter change) no-ops.
   */
  private lastEmittedSearch = '';

  /**
   * Typing 1500 into Min Amount used to run four window resets — four count
   * aggregations and four page fetches — and scroll the list to the top under
   * the cursor four times, filtering on 1, 15 and 150 along the way: three
   * bounds nobody asked for.
   */
  private amountInput$ = new Subject<void>();
  private amountSub?: Subscription;
  /** Same contract as lastEmittedSearch, over the min/max pair. */
  private lastEmittedAmounts = '';
  /**
   * Last query written to search history, so a repeated flush of the same
   * text records it once.
   */
  private lastRecordedQuery = '';

  searchFocused = signal(false);
  saveMode = signal(false);
  saveLabel = '';

  ngOnInit(): void {
    this.searchSub = this.searchInput$
      .pipe(debounceTime(TransactionFiltersComponent.TYPING_DEBOUNCE_MS))
      .subscribe(() => this.commitSearch());

    this.amountSub = this.amountInput$
      .pipe(debounceTime(TransactionFiltersComponent.TYPING_DEBOUNCE_MS))
      .subscribe(() => this.commitAmounts());

    this.searchHistorySub = this.searchHistory.loadSearches().subscribe();
    this.goalsSub = this.goalService.getGoals().subscribe();

    setTimeout(() => {
      if (!this.initialFilterApplied) {
        if (this.showAll) {
          this.clearFilters();
        } else {
          this.setQuickFilter('thisMonth');
        }
        this.initialFilterApplied = true;
      }
    });
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['initialDate'] && changes['initialDate'].currentValue) {
      this.setDateFilter(changes['initialDate'].currentValue);
      this.initialFilterApplied = true;
    }

    if (changes['presetFilters'] && changes['presetFilters'].currentValue) {
      this.filters = { ...(changes['presetFilters'].currentValue as TransactionFilters) };
      this.activeQuickFilter.set(null);
      this.initialFilterApplied = true;
      this.emitFilters();
    }
  }

  ngAfterViewInit(): void {
    this.setupDatepickerListeners(this.dayPicker);
    this.setupDatepickerListeners(this.startPicker);
    this.setupDatepickerListeners(this.endPicker);
  }

  ngOnDestroy(): void {
    this.datesSubs.forEach(sub => sub.unsubscribe());
    this.searchSub?.unsubscribe();
    this.amountSub?.unsubscribe();
    this.searchHistorySub?.unsubscribe();
    this.goalsSub?.unsubscribe();
    this.searchInput$.complete();
    this.amountInput$.complete();
  }

  onSearchInput(): void {
    this.searchFocused.set(true);
    this.searchInput$.next();
  }

  /**
   * Enter or leaving the search area commits the search immediately instead
   * of waiting out the debounce, and remembers the settled query.
   */
  flushSearch(): void {
    this.commitSearch();
    this.recordSearch();
  }

  onSearchEnter(event: Event): void {
    if (isImeComposition(event)) return;
    this.flushSearch();
  }

  /**
   * Saving hands focus to Save search, and a button presses itself on the
   * keypress that follows Enter's keydown to whatever holds focus by then,
   * so the Enter that saves is cancelled. One that ends a composition is the
   * IME's and stays as it is. A held Enter's repeats never reach the box:
   * focusWhenRendered drops them wherever the press that opened it handed
   * focus.
   */
  onSaveLabelEnter(event: Event): void {
    if (isImeComposition(event)) return;
    event.preventDefault();
    this.confirmSaveSearch();
  }

  /**
   * Escape closes the box onto Save search; one that ends a composition is
   * the IME's.
   */
  onSaveLabelEscape(event: Event): void {
    if (isImeComposition(event)) return;
    this.closeSaveMode();
  }

  /**
   * A keystroke in either amount box. Leaving the box commits straight away
   * rather than waiting out the debounce, as the search area does on blur.
   */
  onAmountInput(): void {
    this.amountInput$.next();
  }

  flushAmounts(): void {
    this.commitAmounts();
  }

  private commitSearch(): void {
    if ((this.filters.searchQuery ?? '') === this.lastEmittedSearch) return;
    this.onFilterChange();
  }

  private commitAmounts(): void {
    if (this.amountKey() === this.lastEmittedAmounts) return;
    this.onFilterChange();
  }

  /**
   * A cleared number input writes literal null through ngModel, so the key has
   * to tell null from undefined from 0 — otherwise clearing a bound looks like
   * no change and the window keeps the old one.
   */
  private amountKey(): string {
    return `${this.filters.minAmount ?? ''}|${this.filters.maxAmount ?? ''}`;
  }

  private recordSearch(): void {
    const query = (this.filters.searchQuery ?? '').trim();
    if (!query || query === this.lastRecordedQuery) return;
    this.lastRecordedQuery = query;
    void this.searchHistory.recordRecent(query);
    this.analytics.trackTransactionSearch({ has_filters: this.hasNarrowingFilters() });
  }

  /**
   * Whether the search was run against anything narrower than the default view.
   *
   * Deliberately not activeFilterCount(): that counts the date range, and every
   * quick filter — including the "this month" one ngOnInit applies before the
   * user touches anything — sets one. Reading it here would report has_filters
   * for a plain visit and miss the distinction the event exists to draw.
   *
   * Reported only from recordSearch(), which runs on a committed, non-empty,
   * changed query — so this is one event per search the user meant, not one
   * per keystroke and not one per page load.
   */
  private hasNarrowingFilters(): boolean {
    return (
      !!this.filters.type ||
      !!this.filters.categoryId ||
      !!this.filters.currency ||
      typeof this.filters.minAmount === 'number' ||
      typeof this.filters.maxAmount === 'number' ||
      !!this.filters.tags?.length ||
      !!this.filters.goalId ||
      !!this.filters.country ||
      this.activeQuickFilter() !== 'thisMonth'
    );
  }

  /** The recents/saved dropdown renders under a focused, still-empty search box. */
  showSearchPanel(): boolean {
    return (
      this.searchFocused() &&
      !this.filters.searchQuery &&
      (this.searchHistory.savedSearches().length > 0 ||
        this.searchHistory.recentSearches().length > 0)
    );
  }

  onSearchFocus(): void {
    this.searchFocused.set(true);
  }

  /**
   * Opens the panel and focuses the search field, for a link to the saved
   * searches. The field's own focus handler then opens the suggestions
   * under it when the account has any.
   */
  openSearch(): void {
    this.expanded.set(true);
    focusWhenRendered(this.focus, '.search-input');
  }

  /**
   * Fired on the whole search wrapper: focus moving between the input and the
   * suggestion buttons keeps the panel alive (Tab is how keyboard users reach
   * it); leaving the area closes it and commits the query.
   */
  onSearchAreaFocusout(event: FocusEvent): void {
    const wrapper = event.currentTarget as HTMLElement;
    if (event.relatedTarget instanceof Node && wrapper.contains(event.relatedTarget)) {
      return;
    }
    this.searchFocused.set(false);
    this.flushSearch();
  }

  /**
   * A press on the search pill's padding or on its glyph focuses the search
   * box: the pill is what a reader sees as the box, and only the box takes
   * focus of itself. The press's own focus move, to the page, is held back,
   * so a box that has focus keeps it and its suggestions stay open. A press
   * on the box itself, a button or the suggestions is theirs.
   */
  onSearchPillPress(event: MouseEvent): void {
    const pill = event.currentTarget as HTMLElement;
    const target = event.target as Element | null;
    if (event.button !== 0 || (target !== pill && !target?.closest('.search-icon'))) return;
    event.preventDefault();
    pill.querySelector<HTMLInputElement>('.search-input')?.focus();
  }

  onSearchEscape(): void {
    this.searchFocused.set(false);
  }

  onSearchArrowDown(event: Event): void {
    const first = this.elementRef.nativeElement.querySelector<HTMLElement>('.suggestion-apply');
    if (!first) return;
    event.preventDefault();
    first.focus();
  }

  /**
   * One tap on a remembered search: apply it immediately (no debounce wait)
   * and refresh its recency instead of re-recording it.
   */
  applySearch(item: SavedSearch): void {
    this.filters.searchQuery = item.query;
    this.lastRecordedQuery = item.query;
    this.searchFocused.set(false);
    this.onFilterChange();
    void this.searchHistory.touch(item.id);
    focusWhenRendered(this.focus, '.search-input');
  }

  removeSearch(item: SavedSearch, event: Event): void {
    event.stopPropagation();
    void this.searchHistory.deleteSearch(item.id);
  }

  /**
   * Save search opens a box whose one job is the name, so focus goes into it,
   * with the query it offers as the name selected. A second press closes it
   * as Cancel does: a tap focuses nothing in WebKit, so focus is still in the
   * box that press takes away.
   */
  toggleSaveMode(): void {
    if (this.saveMode()) {
      this.closeSaveMode();
      return;
    }
    this.saveMode.set(true);
    this.saveLabel = this.filters.searchQuery ?? '';
    focusWhenRendered(this.focus, '.save-label-input');
    this.selectSaveLabel();
  }

  /**
   * Selects the name the box opens with, so a typed name replaces it and
   * Enter alone keeps it. NgModel hands the box that name a microtask after
   * the render that made the box, and its write puts the caret at the end, so
   * a selection made in the render hook itself would be undone. The selection
   * waits for a microtask queued after NgModel's, by which time the box holds
   * the focus focusWhenRendered gave it.
   */
  private selectSaveLabel(): void {
    if (this.focus.destroyRef.destroyed) return;
    afterNextRender(
      () => {
        void Promise.resolve().then(() => {
          this.focus.host.querySelector<HTMLInputElement>('.save-label-input')?.select();
        });
      },
      { injector: this.focus.injector }
    );
  }

  confirmSaveSearch(): void {
    const query = (this.filters.searchQuery ?? '').trim();
    if (!query) return;
    const label = this.saveLabel.trim() || query;
    void this.searchHistory.saveSearch(query, label);
    this.closeSaveMode();
  }

  /**
   * Saving or cancelling takes the box off the page, and with it the control
   * in it that held focus. Focus goes back to Save search, which opened the
   * box, or to the search box once an emptied query has taken Save search
   * away too; that box's focus opens its suggestions, as it always does
   * under an empty query.
   */
  closeSaveMode(): void {
    this.saveMode.set(false);
    focusWhenRendered(this.focus, ['.save-search-button', '.search-input']);
  }

  private setupDatepickerListeners(picker: MatDatepicker<Date>): void {
    if (!picker) return;

    const openSub = picker.openedStream.subscribe(() => {
      const now = new Date();
      this.preloadMonthsAround(now.getFullYear(), now.getMonth());
    });
    this.datesSubs.push(openSub);
  }

  private preloadMonthsAround(year: number, month: number): void {
    const prevMonth = month === 0 ? 11 : month - 1;
    const prevYear = month === 0 ? year - 1 : year;
    this.loadTransactionDatesForMonth(prevYear, prevMonth);

    this.loadTransactionDatesForMonth(year, month);

    const nextMonth = month === 11 ? 0 : month + 1;
    const nextYear = month === 11 ? year + 1 : year;
    this.loadTransactionDatesForMonth(nextYear, nextMonth);
  }

  /** Called when user navigates to a different month in the calendar */
  onCalendarMonthChange(date: Date): void {
    this.preloadMonthsAround(date.getFullYear(), date.getMonth());
  }

  /** Called when user selects a different year */
  onCalendarYearChange(date: Date): void {
    this.preloadMonthsAround(date.getFullYear(), date.getMonth());
  }

  /** Load transaction dates for a specific month (with caching) */
  private loadTransactionDatesForMonth(year: number, month: number): void {
    const monthKey = `${year}-${month}`;

    if (this.transactionDatesCache.has(monthKey) || this.loadingMonths.has(monthKey)) {
      return;
    }

    this.loadingMonths.add(monthKey);
    const sub = this.transactionService.getTransactionDatesForMonth(year, month).subscribe(dates => {
      this.transactionDatesCache.set(monthKey, dates);
      this.loadingMonths.delete(monthKey);
      this.cdr.markForCheck();
    });
    this.datesSubs.push(sub);
  }

  /** Date class function for highlighting dates with transactions */
  dateClass = (date: Date): string => {
    const year = date.getFullYear();
    const month = date.getMonth();
    const monthKey = `${year}-${month}`;

    if (!this.transactionDatesCache.has(monthKey)) {
      this.loadTransactionDatesForMonth(year, month);
      return '';
    }

    const monthData = this.transactionDatesCache.get(monthKey);
    const dateKey = `${year}-${month}-${date.getDate()}`;
    const type = monthData?.get(dateKey);

    if (type === 'income') return 'has-income';
    if (type === 'expense') return 'has-expense';
    if (type === 'both') return 'has-both';
    return '';
  };

  /**
   * How many filters are set, as the toggle's name and badge say it. A date
   * range is one filter, its start and its end together, as the panel shows
   * it and as every quick filter sets it.
   */
  activeFilterCount(): number {
    let count = 0;
    if (this.filters.type) count++;
    if (this.filters.categoryId) count++;
    if (this.filters.startDate || this.filters.endDate) count++;
    if (this.filters.searchQuery) count++;
    if (typeof this.filters.minAmount === 'number') count++;
    if (typeof this.filters.maxAmount === 'number') count++;
    if (this.filters.currency) count++;
    if (this.filters.tags?.length) count++;
    if (this.filters.goalId) count++;
    if (this.filters.country) count++;
    return count;
  }

  addTagFilter(event: MatChipInputEvent): void {
    const tag = normalizeTag(event.value);
    if (tag && !(this.filters.tags ?? []).includes(tag)) {
      this.filters.tags = [...(this.filters.tags ?? []), tag];
      this.onFilterChange();
    }
    event.chipInput.clear();
  }

  removeTagFilter(tag: string): void {
    this.filters.tags = (this.filters.tags ?? []).filter(existing => existing !== tag);
    if (this.filters.tags.length === 0) delete this.filters.tags;
    this.onFilterChange();
  }

  onFilterChange(): void {
    this.activeQuickFilter.set(null);
    this.emitFilters();
  }

  setQuickFilter(filter: string): void {
    this.activeQuickFilter.set(filter);
    const now = new Date();

    switch (filter) {
      case 'today':
        this.applyWindow({ start: startOfDay(now), end: endOfDay(now) });
        break;

      case 'thisWeek':
        this.applyWindow(weekWindow(now));
        break;

      case 'thisMonth':
        this.applyWindow(monthWindow(now));
        break;
    }

    this.emitFilters();
  }

  setDateFilter(date: Date | null): void {
    if (!date) return;
    this.activeQuickFilter.set(null);
    this.applyWindow({ start: startOfDay(date), end: endOfDay(date) });
    this.emitFilters();
  }

  private applyWindow(window: DateWindow): void {
    this.filters.startDate = window.start;
    this.filters.endDate = window.end;
  }

  openMonthPicker(): void {
    this.openPastTheMenu(this.monthPicker);
  }

  openYearPicker(): void {
    this.openPastTheMenu(this.yearPicker);
  }

  /**
   * Opens `picker` from its entry in Custom's menu with focus put back on
   * Custom first. A picker hands focus back, once it closes by Escape or by a
   * pick, to what held focus when it opened; left on the entry, that is an
   * element the menu takes off the page as it closes, and focus would fall to
   * the page. Custom stays, so focus returns to it.
   */
  openPastTheMenu(picker: MatDatepicker<Date>): void {
    this.menuTrigger()?.focus();
    picker.open();
  }

  onMonthSelected(date: Date, picker: MatDatepicker<Date>): void {
    picker.close();
    this.activeQuickFilter.set(null);
    this.applyWindow(monthWindow(date));
    this.emitFilters();
  }

  onYearSelected(date: Date, picker: MatDatepicker<Date>): void {
    picker.close();
    this.activeQuickFilter.set(null);
    this.applyWindow(yearWindow(date.getFullYear()));
    this.emitFilters();
  }

  isQuickFilterActive(filter: string): boolean {
    return this.activeQuickFilter() === filter;
  }

  /**
   * Clear all goes once nothing is left to clear, and focus went with it to
   * the page. It goes to the filter toggle instead: the toggle stays, heads
   * the panel it opened, and then reads Filters with no count. Not to the
   * search box, whose focus opens the recent searches under it.
   * clearFilters() also runs on load under showAll, where no focus moves.
   */
  clearAll(): void {
    this.clearFilters();
    focusWhenRendered(this.focus, '.filter-toggle');
  }

  clearFilters(): void {
    this.filters = {};
    this.activeQuickFilter.set(null);
    this.emitFilters();
  }

  private emitFilters(): void {
    this.lastEmittedSearch = this.filters.searchQuery ?? '';
    this.lastEmittedAmounts = this.amountKey();

    const cleanFilters: TransactionFilters = {};

    if (this.filters.type) cleanFilters.type = this.filters.type;
    if (this.filters.categoryId) cleanFilters.categoryId = this.filters.categoryId;
    if (this.filters.startDate) cleanFilters.startDate = this.filters.startDate;
    if (this.filters.endDate) cleanFilters.endDate = this.filters.endDate;
    if (this.filters.searchQuery) cleanFilters.searchQuery = this.filters.searchQuery;
    if (typeof this.filters.minAmount === 'number') cleanFilters.minAmount = this.filters.minAmount;
    if (typeof this.filters.maxAmount === 'number') cleanFilters.maxAmount = this.filters.maxAmount;
    if (this.filters.currency) cleanFilters.currency = this.filters.currency;
    if (this.filters.tags?.length) cleanFilters.tags = this.filters.tags;
    if (this.filters.goalId) cleanFilters.goalId = this.filters.goalId;
    if (this.filters.country) cleanFilters.country = this.filters.country;

    this.filtersChanged.emit(cleanFilters);
  }
}
