import { ComponentFixture, TestBed } from '@angular/core/testing';
import { WritableSignal, signal } from '@angular/core';
import { Router } from '@angular/router';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
import { Timestamp } from '@angular/fire/firestore';
import { BehaviorSubject, Subject, of, EMPTY, firstValueFrom, tap } from 'rxjs';
import { SearchAnswerHistoryComponent } from './search-answer-history.component';
import { provideAppDialogs } from '../../../core/config/dialog.config';
import { CategoryService } from '../../../core/services/category.service';
import { CurrencyService } from '../../../core/services/currency.service';
import { DateFormatService } from '../../../core/services/date-format.service';
import { AnalyticsService } from '../../../core/services/analytics.service';
import { NlSearchService } from '../../../core/services/nl-search.service';
import { NotificationService } from '../../../core/services/notification.service';
import { PendingFiltersService } from '../../../core/services/pending-filters.service';
import { SearchAnswerHistoryService } from '../../../core/services/search-answer-history.service';
import { SmartSearchOpenerService } from '../../../core/services/smart-search-opener.service';
import { TranslationService } from '../../../core/services/translation.service';
import { Category, SEARCH_ANSWER_SCHEMA_VERSION, SearchAnswerRecord } from '../../../models';
import { dayKey } from '../../../core/utils/transaction-date.utils';
import { createCategory } from '../../../core/services/testing/test-data';
import {
  accessibleName,
  afterTwoFrames,
  catalogTranslator,
  closeEveryDialog,
  createTranslationStub,
  echoTranslation,
  expectIndicatorInEveryPalette,
  expectTapsWithin,
  headingOutline,
  holdsShownWords,
  paintedBackground,
  paintedColor,
  PALETTES,
  inPalette,
  keepThePageWhereFound,
  pressKey,
  provideNoMotion,
  ratio,
  tokenValue,
  withTheme,
  expectStandsAtShellEdge,
} from '../../../core/services/testing';

describe('SearchAnswerHistoryComponent', () => {
  let fixture: ComponentFixture<SearchAnswerHistoryComponent>;
  let storedAnswers: WritableSignal<SearchAnswerRecord[]>;
  let answerHistory: {
    answers: WritableSignal<SearchAnswerRecord[]>;
    loadAnswers: jasmine.Spy;
    touch: jasmine.Spy;
    refreshAnswer: jasmine.Spy;
    deleteAnswer: jasmine.Spy;
    togglePin: jasmine.Spy;
  };
  let analytics: jasmine.SpyObj<AnalyticsService>;
  let nlSearch: jasmine.SpyObj<NlSearchService>;
  let pendingFilters: jasmine.SpyObj<PendingFiltersService>;
  let router: jasmine.SpyObj<Router>;
  let matDialog: jasmine.SpyObj<MatDialog>;
  let notifications: jasmine.SpyObj<NotificationService>;
  let categories: WritableSignal<Category[]>;
  let catalogFeed: BehaviorSubject<Category[]>;

  const rec = (
    id: string,
    millis: number,
    overrides: Partial<Omit<SearchAnswerRecord, 'kind'>> = {},
  ): SearchAnswerRecord => ({
    id,
    userId: 'user123',
    schemaVersion: SEARCH_ANSWER_SCHEMA_VERSION,
    kind: 'aggregate',
    query: `question ${id}`,
    operation: 'sum',
    limit: 3,
    scope: { startDate: '2026-08-01', endDate: '2026-08-31' },
    baseCurrency: 'USD',
    value: 421.5,
    currency: 'USD',
    transactionCount: 17,
    computedAt: Timestamp.fromMillis(millis),
    lastUsedAt: Timestamp.fromMillis(millis),
    ...overrides,
  });

  beforeEach(async () => {
    storedAnswers = signal<SearchAnswerRecord[]>([]);
    answerHistory = {
      answers: storedAnswers,
      loadAnswers: jasmine.createSpy('loadAnswers').and.returnValue(of([])),
      touch: jasmine.createSpy('touch').and.resolveTo(),
      refreshAnswer: jasmine.createSpy('refreshAnswer').and.resolveTo(),
      deleteAnswer: jasmine.createSpy('deleteAnswer').and.resolveTo(),
      togglePin: jasmine.createSpy('togglePin').and.callFake(async (id: string, pinned: boolean) => {
        storedAnswers.update(list => list.map(each => (each.id === id ? { ...each, pinned } : each)));
      }),
    };
    analytics = jasmine.createSpyObj('AnalyticsService', ['trackSearchHistoryUsed']);
    nlSearch = jasmine.createSpyObj('NlSearchService', ['replayAggregate']);
    pendingFilters = jasmine.createSpyObj('PendingFiltersService', ['apply']);
    router = jasmine.createSpyObj('Router', ['navigate'], { events: EMPTY });
    router.navigate.and.resolveTo(true);
    matDialog = jasmine.createSpyObj('MatDialog', ['open']);
    notifications = jasmine.createSpyObj('NotificationService', ['success', 'info', 'error']);
    matDialog.open.and.returnValue({
      afterClosed: () => of(true),
    } as MatDialogRef<unknown>);

    categories = signal<Category[]>([]);
    catalogFeed = new BehaviorSubject<Category[]>([
      createCategory({ id: 'food', name: 'Food & Drinks', type: 'expense' }),
    ]);
    const categoryService = {
      categories,
      loadCategories: jasmine.createSpy('loadCategories').and.callFake(() =>
        catalogFeed.pipe(tap(list => categories.set(list)))),
    };
    const currencyService = jasmine.createSpyObj('CurrencyService', ['formatCurrency']);
    currencyService.formatCurrency.and.callFake(
      (amount: number, code: string) => `${code} ${amount.toFixed(2)}`);
    const translationService = jasmine.createSpyObj('TranslationService', ['t']);
    translationService.t.and.callFake((key: string) => key);
    const dateFormatService = jasmine.createSpyObj('DateFormatService', ['formatDate', 'formatRange']);
    dateFormatService.formatDate.and.callFake((d: Date) => dayKey(d));
    dateFormatService.formatRange.and.callFake((start: Date, end: Date) => `${dayKey(start)} – ${dayKey(end)}`);

    await TestBed.configureTestingModule({
      imports: [SearchAnswerHistoryComponent],
      providers: [
        { provide: AnalyticsService, useValue: analytics },
        { provide: SearchAnswerHistoryService, useValue: answerHistory },
        { provide: NlSearchService, useValue: nlSearch },
        { provide: PendingFiltersService, useValue: pendingFilters },
        { provide: Router, useValue: router },
        { provide: MatDialog, useValue: matDialog },
        { provide: CategoryService, useValue: categoryService },
        { provide: CurrencyService, useValue: currencyService },
        { provide: TranslationService, useValue: translationService },
        { provide: DateFormatService, useValue: dateFormatService },
        { provide: NotificationService, useValue: notifications },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(SearchAnswerHistoryComponent);
    fixture.detectChanges();
  });

  it('stands at the shell\'s left edge, pads nothing inline and caps its width at 800px', () => {
    expectStandsAtShellEdge(fixture, '.page-container', '800px');
  });

  it('lists every stored answer with its question and figure', () => {
    storedAnswers.set([rec('a-1', 2_000), rec('a-2', 1_000)]);
    fixture.detectChanges();

    const rows = fixture.nativeElement.querySelectorAll('.history-row');
    expect(rows.length).toBe(2);
    const text = fixture.nativeElement.textContent;
    expect(text).toContain('question a-1');
    expect(text).toContain('question a-2');
    expect(text).toContain('USD 421.50');
  });

  it('shows the empty state when nothing is stored', () => {
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('aiSearch.historyEmpty');
    expect(fixture.nativeElement.querySelectorAll('.history-row').length).toBe(0);
  });

  it("heads the empty state one level under the page's own heading", () => {
    const outline = headingOutline(fixture.nativeElement);
    expect(outline).toEqual(['h1 aiSearch.historyPageTitle', 'h2 aiSearch.historyEmpty']);
  });

  it('offers Open Smart Search from the empty state, through the opener the header uses', () => {
    const open = spyOn(TestBed.inject(SmartSearchOpenerService), 'open');
    fixture.detectChanges();

    const action = fixture.nativeElement.querySelector('app-empty-state button') as HTMLButtonElement | null;
    expect(action?.textContent?.replace('travel_explore', '').trim())
      .withContext('its words')
      .toBe('aiSearch.openSmartSearch');

    action?.click();

    expect(open).toHaveBeenCalledTimes(1);
    expect(matDialog.open).withContext('a dialog opened by the page itself').not.toHaveBeenCalled();
  });

  describe('before the first read of the saved answers lands', () => {
    let read: Subject<SearchAnswerRecord[]>;

    const page = () => fixture.nativeElement as HTMLElement;
    const shown = () => ({
      spinner: !!page().querySelector('app-loading-spinner [role="progressbar"]'),
      empty: !!page().querySelector('app-empty-state'),
      rows: page().querySelectorAll('.history-row').length,
    });

    function openWithTheReadPending(): void {
      read = new Subject<SearchAnswerRecord[]>();
      answerHistory.loadAnswers.and.returnValue(read);
      fixture.destroy();
      fixture = TestBed.createComponent(SearchAnswerHistoryComponent);
      fixture.detectChanges();
    }

    it('shows a spinner named as loading, not the empty state, then the empty state once the read finds nothing', () => {
      openWithTheReadPending();

      expect(shown()).withContext('the read still out').toEqual({ spinner: true, empty: false, rows: 0 });
      expect(accessibleName(page().querySelector('app-loading-spinner [role="progressbar"]')!))
        .withContext('the spinner says what it waits for')
        .toBe('common.loading');

      read.next([]);
      fixture.detectChanges();

      expect(shown()).withContext('the read landed, empty').toEqual({ spinner: false, empty: true, rows: 0 });
    });

    it('shows a spinner, not the empty state, then the rows the read brings', () => {
      openWithTheReadPending();
      expect(shown()).withContext('the read still out').toEqual({ spinner: true, empty: false, rows: 0 });

      storedAnswers.set([rec('a-1', 2_000), rec('a-2', 1_000)]);
      read.next(storedAnswers());
      fixture.detectChanges();

      expect(shown()).withContext('the read landed with two answers').toEqual({ spinner: false, empty: false, rows: 2 });
    });

    it('stops the spinner when the read ends with nothing, as a listener the service stops does', () => {
      openWithTheReadPending();

      read.complete();
      fixture.detectChanges();

      expect(shown()).withContext('the read ended without a list').toEqual({ spinner: false, empty: true, rows: 0 });
    });

    it('shows the answers the service already holds at once, with no spinner, on a visit after the first', () => {
      storedAnswers.set([rec('a-1', 2_000)]);
      openWithTheReadPending();

      expect(shown()).withContext('the read out again, the rows kept').toEqual({ spinner: false, empty: false, rows: 1 });
    });
  });

  it('expanding a row shows the stored snapshot with its computed-at label and touches recency', () => {
    storedAnswers.set([rec('a-1', 2_000)]);
    fixture.detectChanges();

    (fixture.nativeElement.querySelector('.history-open') as HTMLButtonElement).click();
    fixture.detectChanges();

    expect(answerHistory.touch).toHaveBeenCalledWith('a-1');
    const text = fixture.nativeElement.textContent;
    expect(text).toContain('aiSearch.historyComputedAt');
    expect(fixture.nativeElement.querySelector('app-nl-answer-card')).toBeTruthy();
  });

  it("says whether an answer's row is open and names what it opens, shut, open and shut again; a filter record's row, which leaves the page, says neither", () => {
    storedAnswers.set([
      rec('a-1', 2_000),
      { ...rec('f-1', 1_000), kind: 'filter', query: 'coffee last month' } as never,
    ]);
    fixture.detectChanges();
    const rows = () => Array.from(fixture.nativeElement.querySelectorAll('.history-row')) as HTMLElement[];
    const opener = (r: number) => rows()[r].querySelector('.history-open') as HTMLButtonElement;
    const state = (r: number) => [opener(r).getAttribute('aria-expanded'), opener(r).getAttribute('aria-controls')];

    expect(state(0)).withContext('the answer, shut: not expanded, and nothing to point at').toEqual(['false', null]);
    expect(state(1)).withContext('the filter record, which navigates').toEqual([null, null]);

    opener(0).click();
    fixture.detectChanges();
    const detail = rows()[0].querySelector('.history-detail') as HTMLElement;
    expect(detail).withContext('the open row holds its answer').not.toBeNull();
    expect(opener(0).getAttribute('aria-expanded')).withContext('the answer, open').toBe('true');
    const controls = opener(0).getAttribute('aria-controls');
    expect(controls).withContext('the open row names the region it opened').toBeTruthy();
    expect(document.getElementById(controls ?? ''))
      .withContext('by the id of its answer, card, View and Refresh')
      .toBe(detail);
    expect(state(1)).withContext('the filter record, while the answer is open').toEqual([null, null]);

    opener(0).click();
    fixture.detectChanges();
    expect(state(0)).withContext('the answer, shut again').toEqual(['false', null]);
  });

  it('refresh replays the stored intent locally and persists the fresh figures', async () => {
    storedAnswers.set([rec('a-1', 2_000)]);
    fixture.detectChanges();
    (fixture.nativeElement.querySelector('.history-open') as HTMLButtonElement).click();
    fixture.detectChanges();

    const fresh = {
      operation: 'sum' as const,
      value: 500,
      currency: 'USD',
      transactionCount: 21,
      scope: {},
    };
    nlSearch.replayAggregate.and.resolveTo(fresh);

    (fixture.nativeElement.querySelector('.history-refresh') as HTMLButtonElement).click();
    await fixture.whenStable();

    expect(nlSearch.replayAggregate).toHaveBeenCalledWith(
      'sum',
      jasmine.objectContaining({ startDate: jasmine.any(Date), endDate: jasmine.any(Date) }),
      3,
    );
    expect(answerHistory.refreshAnswer).toHaveBeenCalledWith('a-1', fresh);
  });

  it('confirms a completed refresh', async () => {
    storedAnswers.set([rec('a-1', 2_000)]);
    fixture.detectChanges();
    (fixture.nativeElement.querySelector('.history-open') as HTMLButtonElement).click();
    fixture.detectChanges();
    nlSearch.replayAggregate.and.resolveTo({
      operation: 'sum' as const, value: 500, currency: 'USD', transactionCount: 21, scope: {},
    });

    (fixture.nativeElement.querySelector('.history-refresh') as HTMLButtonElement).click();
    await fixture.whenStable();

    expect(notifications.success).toHaveBeenCalledWith('aiSearch.historyRefreshed');
    expect(notifications.error).not.toHaveBeenCalled();
  });

  it('reports a failed replay and releases the button', async () => {
    storedAnswers.set([rec('a-1', 2_000)]);
    fixture.detectChanges();
    (fixture.nativeElement.querySelector('.history-open') as HTMLButtonElement).click();
    fixture.detectChanges();
    nlSearch.replayAggregate.and.rejectWith(new Error('firestore down'));

    (fixture.nativeElement.querySelector('.history-refresh') as HTMLButtonElement).click();
    await fixture.whenStable();

    expect(notifications.error).toHaveBeenCalledWith('aiSearch.historyRefreshFailed');
    expect(notifications.success).not.toHaveBeenCalled();
    expect(fixture.componentInstance.isRefreshing()).toBeFalse();
  });

  it('reports a rejected write, and does not claim the answer was updated', async () => {
    storedAnswers.set([rec('a-1', 2_000)]);
    fixture.detectChanges();
    (fixture.nativeElement.querySelector('.history-open') as HTMLButtonElement).click();
    fixture.detectChanges();
    nlSearch.replayAggregate.and.resolveTo({
      operation: 'sum' as const, value: 500, currency: 'USD', transactionCount: 21, scope: {},
    });
    answerHistory.refreshAnswer.and.rejectWith(new Error('permission-denied'));

    (fixture.nativeElement.querySelector('.history-refresh') as HTMLButtonElement).click();
    await fixture.whenStable();

    expect(notifications.error).toHaveBeenCalledWith('aiSearch.historyRefreshFailed');
    expect(notifications.success).not.toHaveBeenCalled();
  });

  it('keeps focus on Refresh pressed by Enter while the answer refreshes and once it is updated, the button held and saying so', async () => {
    storedAnswers.set([rec('a-1', 2_000)]);
    fixture.detectChanges();
    (fixture.nativeElement.querySelector('.history-open') as HTMLButtonElement).click();
    fixture.detectChanges();
    const fresh = { operation: 'sum' as const, value: 500, currency: 'USD', transactionCount: 21, scope: {} };
    let finish!: (answer: typeof fresh) => void;
    nlSearch.replayAggregate.and.returnValue(new Promise(resolve => { finish = resolve; }));
    const refresh = () => fixture.nativeElement.querySelector('.history-refresh') as HTMLButtonElement;
    const pressed = refresh();
    pressed.focus();
    expect(document.activeElement).withContext('Refresh has focus before the press').toBe(pressed);

    pressKey(pressed, 'Enter');
    fixture.detectChanges();
    await afterTwoFrames();

    expect(fixture.componentInstance.isRefreshing()).withContext('the answer is refreshing').toBeTrue();
    expect(document.activeElement).withContext('focus while the answer refreshes').toBe(pressed);
    expect(pressed.getAttribute('aria-disabled')).withContext('Refresh says it is held').toBe('true');

    pressKey(pressed, 'Enter');
    expect(nlSearch.replayAggregate).withContext('a second Enter while held starts nothing').toHaveBeenCalledTimes(1);

    finish(fresh);
    await fixture.whenStable();
    storedAnswers.set([rec('a-1', 3_000, { value: 500, transactionCount: 21 })]);
    fixture.detectChanges();
    await afterTwoFrames();

    expect(notifications.success).withContext('Answer updated').toHaveBeenCalledWith('aiSearch.historyRefreshed');
    expect(refresh()).withContext('the same Refresh stands under the updated answer').toBe(pressed);
    expect(document.activeElement).withContext('focus once the answer is updated').toBe(pressed);
    expect(pressed.getAttribute('aria-disabled')).withContext('Refresh is free again').toBeNull();
  });

  it('deleting a record asks for confirmation first', async () => {
    storedAnswers.set([rec('a-1', 2_000)]);
    fixture.detectChanges();

    (fixture.nativeElement.querySelector('.history-delete') as HTMLButtonElement).click();
    await fixture.whenStable();

    expect(matDialog.open).toHaveBeenCalled();
    expect(answerHistory.deleteAnswer).toHaveBeenCalledWith('a-1');
  });

  describe('saying what was deleted', () => {
    const WORDS = {
      en: { deleted: 'Deleted coffee in August', failed: "Couldn't delete coffee in August" },
      ja: { deleted: '「coffee in August」を削除しました。', failed: '「coffee in August」を削除できませんでした。' },
      tc: { deleted: '已刪除「coffee in August」。', failed: '無法刪除「coffee in August」。' },
    } as const;

    /** Lists one saved answer and presses its delete, the confirm answered as the describe's dialog answers. */
    async function deleteTheAnswer(): Promise<void> {
      storedAnswers.set([rec('a-1', 2_000, { query: 'coffee in August' })]);
      fixture.detectChanges();
      (fixture.nativeElement.querySelector('.history-delete') as HTMLButtonElement).click();
      await fixture.whenStable();
    }

    it('a confirmed delete raises one success with the question, and only once it has landed', async () => {
      const translation = TestBed.inject(TranslationService) as jasmine.SpyObj<TranslationService>;
      translation.t.and.callFake(echoTranslation);
      let land!: () => void;
      answerHistory.deleteAnswer.and.returnValue(new Promise<void>(resolve => (land = resolve)));
      await deleteTheAnswer();
      expect(notifications.success).withContext('while the delete is out').not.toHaveBeenCalled();

      land();
      await fixture.whenStable();

      expect(notifications.success)
        .toHaveBeenCalledOnceWith(echoTranslation('aiSearch.historyDeleted', { query: 'coffee in August' }));
      expect(notifications.error).not.toHaveBeenCalled();
    });

    it('a delete that fails raises the error with the question, and no success', async () => {
      const translation = TestBed.inject(TranslationService) as jasmine.SpyObj<TranslationService>;
      translation.t.and.callFake(echoTranslation);
      answerHistory.deleteAnswer.and.rejectWith(new Error('permission-denied'));

      await deleteTheAnswer();

      expect(notifications.error)
        .toHaveBeenCalledOnceWith(echoTranslation('aiSearch.historyDeleteFailed', { query: 'coffee in August' }));
      expect(notifications.success).not.toHaveBeenCalled();
    });

    it('a declined confirm raises nothing', async () => {
      matDialog.open.and.returnValue({ afterClosed: () => of(false) } as MatDialogRef<unknown>);

      await deleteTheAnswer();

      expect(answerHistory.deleteAnswer).not.toHaveBeenCalled();
      expect(notifications.success).not.toHaveBeenCalled();
      expect(notifications.error).not.toHaveBeenCalled();
    });

    for (const locale of ['en', 'ja', 'tc'] as const) {
      it(`reads both notices from the catalog, in ${locale}`, async () => {
        const translation = TestBed.inject(TranslationService) as jasmine.SpyObj<TranslationService>;
        translation.t.and.callFake(catalogTranslator(locale));
        await deleteTheAnswer();
        answerHistory.deleteAnswer.and.rejectWith(new Error('permission-denied'));
        (fixture.nativeElement.querySelector('.history-delete') as HTMLButtonElement).click();
        await fixture.whenStable();

        expect(notifications.success.calls.allArgs()).toEqual([[WORDS[locale].deleted]]);
        expect(notifications.error.calls.allArgs()).toEqual([[WORDS[locale].failed]]);
      });
    }
  });

  for (const locale of ['en', 'ja', 'tc'] as const) {
    it(`names each row's pin and delete by its question and day in ${locale}`, () => {
      const t = catalogTranslator(locale, { strict: true });
      const translation = TestBed.inject(TranslationService) as jasmine.SpyObj<TranslationService>;
      translation.t.and.callFake(catalogTranslator(locale));
      const pinned = rec('a-1', Date.UTC(2026, 7, 14, 12), { query: 'coffee in August', pinned: true });
      const loose = rec('a-2', Date.UTC(2026, 6, 2, 12), { query: 'rent this year' });
      storedAnswers.set([pinned, loose]);
      fixture.detectChanges();

      const rows = Array.from(fixture.nativeElement.querySelectorAll('.history-row')) as HTMLElement[];
      const named = (selector: string) => rows.map(row => accessibleName(row.querySelector(selector)!));
      const params = (record: SearchAnswerRecord) =>
        ({ query: record.query, date: dayKey(record.computedAt.toDate()) });

      expect(named('.history-pin')).toEqual([
        t('aiSearch.historyPinLabel', params(pinned)),
        t('aiSearch.historyPinLabel', params(loose)),
      ]);
      expect(rows.map(row => row.querySelector('.history-pin')!.getAttribute('aria-pressed')))
        .withContext('the pin says whether it is pressed')
        .toEqual(['true', 'false']);
      expect(named('.history-delete')).toEqual([
        t('aiSearch.historyDeleteLabel', params(pinned)),
        t('aiSearch.historyDeleteLabel', params(loose)),
      ]);
    });
  }

  describe("a saved answer's pin, filled when pinned and outlined when not", () => {
    const FILLED = 'Material Icons';
    const OUTLINED = 'Material Icons Outlined';

    const pinOf = (id: string): HTMLButtonElement => {
      const rows = Array.from(fixture.nativeElement.querySelectorAll('.history-row')) as HTMLElement[];
      const row = rows.find(each => each.textContent?.includes(`question ${id}`))!;
      return row.querySelector('.history-pin') as HTMLButtonElement;
    };
    const glyphOf = (pin: HTMLElement): HTMLElement => pin.querySelector('mat-icon') as HTMLElement;
    const familyOf = (glyph: HTMLElement): string =>
      getComputedStyle(glyph).fontFamily.split(',')[0].replace(/["']/g, '').trim();
    const boxOf = (element: HTMLElement) => {
      const { width, height } = element.getBoundingClientRect();
      return { width, height };
    };

    beforeEach(() => {
      storedAnswers.set([rec('a-1', 2_000, { pinned: true }), rec('a-2', 1_000)]);
      fixture.detectChanges();
    });

    for (const palette of PALETTES) {
      it(`draws a pinned answer's glyph from the filled icon font and an unpinned one's from the outlined, in ${palette.name}`, () => {
        inPalette(palette.classes, () => {
          const pinned = glyphOf(pinOf('a-1'));
          const loose = glyphOf(pinOf('a-2'));

          expect(familyOf(pinned)).withContext('the pinned glyph').toBe(FILLED);
          expect(familyOf(loose)).withContext('the unpinned glyph').toBe(OUTLINED);
          expect(familyOf(pinned)).withContext('the two differ by more than colour').not.toBe(familyOf(loose));
        });
      });
    }

    it('swaps the face and aria-pressed together on a press, and back on the next', () => {
      const state = () => ({
        family: familyOf(glyphOf(pinOf('a-2'))),
        pressed: pinOf('a-2').getAttribute('aria-pressed'),
      });
      expect(state()).toEqual({ family: OUTLINED, pressed: 'false' });

      pinOf('a-2').click();
      fixture.detectChanges();
      expect(answerHistory.togglePin).toHaveBeenCalledWith('a-2', true);
      expect(state()).withContext('after the first press').toEqual({ family: FILLED, pressed: 'true' });

      pinOf('a-2').click();
      fixture.detectChanges();
      expect(answerHistory.togglePin).toHaveBeenCalledWith('a-2', false);
      expect(state()).withContext('after the second press').toEqual({ family: OUTLINED, pressed: 'false' });
    });

    it('keeps its name, its ligature, its hidden glyph and both boxes the same pinned and unpinned', () => {
      const read = () => ({
        name: accessibleName(pinOf('a-2')),
        ligature: glyphOf(pinOf('a-2')).textContent?.trim(),
        hidden: glyphOf(pinOf('a-2')).getAttribute('aria-hidden'),
        button: boxOf(pinOf('a-2')),
        glyph: boxOf(glyphOf(pinOf('a-2'))),
      });
      const loose = read();
      expect(loose.ligature).toBe('push_pin');
      expect(loose.hidden).toBe('true');

      pinOf('a-2').click();
      fixture.detectChanges();
      expect(pinOf('a-2').getAttribute('aria-pressed')).toBe('true');
      expect(read()).toEqual(loose);
    });
  });

  /**
   * Refresh sits under the answer a row expands, one per saved answer, so it
   * names the question and the day as that row's pin and delete do, around
   * the word it shows (WCAG 2.5.3), read without regard to case in the
   * reader's own locale. Two rows are expanded in turn and read apart.
   */
  const refreshNames = {
    en: ['Refresh coffee in August (2026-08-14)', 'Refresh rent this year (2026-07-02)'],
    ja: ['「coffee in August」（2026-08-14）を更新', '「rent this year」（2026-07-02）を更新'],
    tc: ['重新整理「coffee in August」（2026-08-14）', '重新整理「rent this year」（2026-07-02）'],
  } as const;
  for (const locale of ['en', 'ja', 'tc'] as const) {
    it(`names each expanded answer's Refresh by its question and day in ${locale}`, () => {
      const t = catalogTranslator(locale, { strict: true });
      const translation = TestBed.inject(TranslationService) as jasmine.SpyObj<TranslationService>;
      translation.t.and.callFake(catalogTranslator(locale));
      const records = [
        rec('a-1', Date.UTC(2026, 7, 14, 12), { query: 'coffee in August' }),
        rec('a-2', Date.UTC(2026, 6, 2, 12), { query: 'rent this year' }),
      ];
      storedAnswers.set(records);
      fixture.detectChanges();
      const shown = t('common.refresh');

      const names = records.map((record, r) => {
        const row = fixture.nativeElement.querySelectorAll('.history-row')[r] as HTMLElement;
        (row.querySelector('.history-open') as HTMLButtonElement).click();
        fixture.detectChanges();
        const refreshes = fixture.nativeElement.querySelectorAll('.history-refresh') as NodeListOf<HTMLButtonElement>;
        expect(refreshes.length).withContext('one Refresh, under the expanded answer').toBe(1);
        expect(row.contains(refreshes[0])).withContext(`row ${r} holds it`).toBeTrue();
        const name = accessibleName(refreshes[0]);
        expect(refreshes[0].textContent).withContext('Refresh shows its word').toContain(shown);
        expect(name).withContext(`"${name}" names the question`).toContain(record.query);
        expect(holdsShownWords(name, shown, locale)).withContext(`"${name}" holds "${shown}" whole`).toBeTrue();
        return name;
      });

      expect(names).withContext('pinned').toEqual([...refreshNames[locale]]);
      expect(names).toEqual(records.map(record =>
        t('aiSearch.historyRefreshLabel', { query: record.query, date: dayKey(record.computedAt.toDate()) })));
    });
  }

  it('view-transactions hands the stored scope to the pending channel and navigates', () => {
    storedAnswers.set([rec('a-1', 2_000)]);
    fixture.detectChanges();
    (fixture.nativeElement.querySelector('.history-open') as HTMLButtonElement).click();
    fixture.detectChanges();

    const cardButton = fixture.nativeElement.querySelector(
      'app-nl-answer-card button') as HTMLButtonElement;
    cardButton.click();

    expect(pendingFilters.apply).toHaveBeenCalledWith(jasmine.objectContaining({
      startDate: jasmine.any(Date),
      endDate: jasmine.any(Date),
    }));
    expect(router.navigate).toHaveBeenCalledWith(['/transactions']);
  });

  describe('filter records', () => {
    const filterRec = (id: string, millis: number) =>
      ({ ...rec(id, millis), kind: 'filter', query: 'coffee last month' }) as never;

    it('opening one applies its scope and leaves for the transactions list', () => {
      storedAnswers.set([filterRec('f-1', 1_000)]);
      fixture.detectChanges();

      (fixture.nativeElement.querySelector('.history-open') as HTMLButtonElement).click();

      expect(pendingFilters.apply).toHaveBeenCalled();
      expect(router.navigate).toHaveBeenCalledWith(['/transactions']);
    });

    it('reports the replay so the tokens it saved are measurable', () => {
      storedAnswers.set([filterRec('f-1', 1_000)]);
      fixture.detectChanges();

      (fixture.nativeElement.querySelector('.history-open') as HTMLButtonElement).click();

      expect(analytics.trackSearchHistoryUsed).toHaveBeenCalledWith({ action: 'apply' });
    });

    it('shows a filter label where an answer would show its figure', () => {
      storedAnswers.set([filterRec('f-1', 1_000)]);
      fixture.detectChanges();

      const text = fixture.nativeElement.textContent;
      expect(text).toContain('aiSearch.historyFilterRecord');
      expect(text).not.toContain('USD 421.50');
    });

    it('offers no refresh, because nothing was snapshotted', () => {
      storedAnswers.set([filterRec('f-1', 1_000)]);
      fixture.detectChanges();

      (fixture.nativeElement.querySelector('.history-open') as HTMLButtonElement).click();
      fixture.detectChanges();

      expect(fixture.nativeElement.querySelector('.history-refresh')).toBeNull();
    });
  });

  describe('search_history_used', () => {
    it('reports a reopen when a stored answer is expanded', () => {
      storedAnswers.set([rec('a-1', 2_000)]);
      fixture.detectChanges();

      (fixture.nativeElement.querySelector('.history-open') as HTMLButtonElement).click();

      expect(analytics.trackSearchHistoryUsed).toHaveBeenCalledWith({ action: 'reopen' });
    });

    it('reports nothing when the row is collapsed again', () => {
      storedAnswers.set([rec('a-1', 2_000)]);
      fixture.detectChanges();
      const open = fixture.nativeElement.querySelector('.history-open') as HTMLButtonElement;

      open.click();
      fixture.detectChanges();
      analytics.trackSearchHistoryUsed.calls.reset();
      open.click();

      expect(analytics.trackSearchHistoryUsed).not.toHaveBeenCalled();
    });

    it('reports a refresh only once the figures have actually been rewritten', async () => {
      storedAnswers.set([rec('a-1', 2_000)]);
      fixture.detectChanges();
      (fixture.nativeElement.querySelector('.history-open') as HTMLButtonElement).click();
      fixture.detectChanges();
      analytics.trackSearchHistoryUsed.calls.reset();

      await fixture.componentInstance.refreshExpanded();

      expect(answerHistory.refreshAnswer).toHaveBeenCalled();
      expect(analytics.trackSearchHistoryUsed).toHaveBeenCalledWith({ action: 'refresh' });
    });
  });

  describe('the category catalog', () => {
    it('is subscribed when the page starts', () => {
      expect(catalogFeed.observed).toBeTrue();
    });

    it('is released when the page is destroyed', () => {
      expect(catalogFeed.observed).withContext('held while the page is up').toBeTrue();

      fixture.destroy();

      expect(catalogFeed.observed).withContext('released with the page').toBeFalse();
    });

    it('names the groups of an expanded answer instead of "Other"', () => {
      storedAnswers.set([rec('a-1', 2_000, {
        operation: 'topCategories',
        groups: [{ categoryId: 'food', total: 421.5 }],
      })]);
      fixture.detectChanges();

      (fixture.nativeElement.querySelector('.history-open') as HTMLButtonElement).click();
      fixture.detectChanges();

      const names = Array.from(
        fixture.nativeElement.querySelectorAll('app-nl-answer-card .answer-groups li > span:first-child'),
        el => (el as HTMLElement).textContent?.trim());
      expect(names).toEqual(['Food & Drinks']);
    });
  });

  it('reads the meta line in --text-muted at AA on the page and on an open row, in both themes', () => {
    storedAnswers.set([rec('a-1', 2_000), rec('a-2', 1_000)]);
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    host.style.backgroundColor = 'var(--surface-background)';
    (host.querySelector('.history-open') as HTMLButtonElement).click();
    fixture.detectChanges();

    const [open, closed] = Array.from(host.querySelectorAll('.history-row')) as HTMLElement[];
    expect(open.classList).withContext('the first row is open').toContain('expanded');

    for (const theme of ['light', 'dark'] as const) {
      withTheme(theme, () => {
        const muted = tokenValue('--text-muted');

        for (const [row, where] of [[open, 'open'], [closed, 'closed']] as const) {
          const meta = row.querySelector('.history-meta') as HTMLElement;
          expect(getComputedStyle(meta).color).withContext(`${theme} ${where} row's meta`).toBe(muted);
          expect(ratio(paintedColor(meta), paintedBackground(meta)))
            .withContext(`${theme} ${where} row's meta on what it sits on`)
            .toBeGreaterThanOrEqual(4.5);
        }
      });
    }
  });

  describe("each saved answer's pin and delete, 4px apart, each wrapped by Material in a 48px touch span (real template)", () => {
    keepThePageWhereFound();

    for (const width of [320, 1024]) {
      it(`holds each one's touch span to its 40px box, clear of the other's and of the next row's, each taking a press across its box, in a ${width}px host`, () => {
        const host = fixture.nativeElement as HTMLElement;
        host.style.display = 'block';
        host.style.width = `${width}px`;
        host.style.margin = '24px';
        storedAnswers.set([rec('a-1', 2_000, { pinned: true }), rec('a-2', 1_000)]);
        fixture.detectChanges();

        const box = (node: Element) => node.getBoundingClientRect();
        const span = (button: HTMLElement) => box(button.querySelector('.mat-mdc-button-touch-target')!);
        const rows = Array.from(host.querySelectorAll<HTMLElement>('.history-row'));
        expect(rows.length).withContext('two saved answers').toBe(2);
        const pairs = rows.map((row, i) => ({
          at: `row ${i + 1}`,
          row,
          pin: row.querySelector<HTMLElement>('.history-pin')!,
          remove: row.querySelector<HTMLElement>('.history-delete')!,
        }));

        for (const { at, row, pin, remove } of pairs) {
          for (const [name, button] of [['pin', pin], ['delete', remove]] as const) {
            expect([box(button).width, box(button).height]).withContext(`${at}'s ${name}, px`).toEqual([40, 40]);
            expect([span(button).width, span(button).height]).withContext(`${at}'s ${name}, its touch span, px`).toEqual([40, 40]);
            expect(box(button).right).withContext(`${at}'s ${name}, inside its row`).toBeLessThanOrEqual(box(row).right + 0.5);
          }
          expect(span(pin).right)
            .withContext(`${at}: the pin's touch span ends where the delete's begins, or before`)
            .toBeLessThanOrEqual(span(remove).left + 0.5);
        }
        for (const name of ['pin', 'remove'] as const) {
          expect(span(pairs[0][name]).bottom)
            .withContext(`row 1's ${name}: its touch span ends where row 2's begins, or before`)
            .toBeLessThanOrEqual(span(pairs[1][name]).top + 0.5);
        }
        for (const { pin, remove } of pairs) {
          expectTapsWithin(pin, 38);
          expectTapsWithin(remove, 38);
        }
      });
    }
  });

  it("shows the focus indicator of an open row's pinned pin inside it, 3:1 or better on the row, in the four palettes", () => {
    storedAnswers.set([rec('a-1', 2_000, { pinned: true })]);
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    (host.querySelector('.history-open') as HTMLButtonElement).click();
    fixture.detectChanges();

    const row = host.querySelector('.history-row');
    expect(row?.classList).withContext('the row is open').toContain('expanded');
    const pin = row?.querySelector<HTMLElement>('.history-pin') ?? null;
    expect(pin?.classList).withContext('the pin is pinned').toContain('is-pinned');
    expectIndicatorInEveryPalette(pin, 'the pinned pin of an open history row');
  });
});

describe("SearchAnswerHistoryComponent, focus after a saved answer's delete, confirmed in the app's own confirm, takes its row and the delete focus went back to off the list (real template)", () => {
  let fixture: ComponentFixture<SearchAnswerHistoryComponent>;
  let stored: WritableSignal<SearchAnswerRecord[]>;
  let feed: Subject<SearchAnswerRecord[]>;
  let deleteAnswer: jasmine.Spy;

  /** A saved sum whose question is `query`. */
  function saved(id: string, query: string): SearchAnswerRecord {
    return {
      id,
      userId: 'user123',
      schemaVersion: SEARCH_ANSWER_SCHEMA_VERSION,
      kind: 'aggregate',
      query,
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
  }

  const taxi = saved('a-1', 'taxi rides this month');
  const coffee = saved('a-2', 'coffee in August');
  const rent = saved('a-3', 'rent this year');

  const el = () => fixture.nativeElement as HTMLElement;

  /** The page with these answers saved. */
  function render(list: SearchAnswerRecord[]): void {
    fixture = TestBed.createComponent(SearchAnswerHistoryComponent);
    fixture.detectChanges();
    answer(list);
  }

  /** The saved answers' listener answers with `list`, as Firestore's does at once for a delete made here. */
  function answer(list: SearchAnswerRecord[]): void {
    feed.next(list);
    fixture.detectChanges();
    TestBed.tick();
  }

  /** The delete of the row whose question is `query`. */
  function deleteOf(query: string): HTMLElement {
    const row = Array.from(el().querySelectorAll<HTMLElement>('.history-row'))
      .find(each => each.querySelector('.history-query')?.textContent?.trim() === query);
    expect(row).withContext(`the row of "${query}"`).toBeDefined();
    return row!.querySelector<HTMLElement>('.history-delete')!;
  }

  /**
   * Presses the delete of the row whose question is `query` and then the
   * confirm's Delete. A synthetic click moves no focus, so the delete is
   * focused first, as a press focuses it; the confirm gives focus back to
   * it while its row is still listed.
   */
  async function confirmDeleteOf(query: string, id: string): Promise<void> {
    const dialog = TestBed.inject(MatDialog);
    const button = deleteOf(query);
    button.focus();
    button.click();
    fixture.detectChanges();
    TestBed.tick();
    const ref = dialog.openDialogs[dialog.openDialogs.length - 1];
    expect(ref).withContext('the confirm').toBeDefined();
    await firstValueFrom(ref.afterOpened());
    expect(document.getElementById(ref.id)?.contains(document.activeElement))
      .withContext('focus, in the confirm')
      .toBeTrue();
    const closed = firstValueFrom(ref.afterClosed());
    document.getElementById(ref.id)!.querySelectorAll<HTMLElement>('mat-dialog-actions button')[1].click();
    TestBed.tick();
    expect(await closed).withContext('the delete, confirmed').toBeTrue();
    fixture.detectChanges();
    TestBed.tick();

    expect(deleteAnswer).toHaveBeenCalledOnceWith(id);
    expect(document.activeElement)
      .withContext("focus, back on the row's delete while its row is listed")
      .toBe(button);
  }

  beforeEach(async () => {
    stored = signal<SearchAnswerRecord[]>([]);
    feed = new Subject<SearchAnswerRecord[]>();
    deleteAnswer = jasmine.createSpy('deleteAnswer').and.resolveTo();
    const currency = jasmine.createSpyObj('CurrencyService', ['formatCurrency']);
    currency.formatCurrency.and.callFake((amount: number, code: string) => `${code} ${amount}`);
    const dateFormat = jasmine.createSpyObj('DateFormatService', ['formatDate', 'formatRange']);
    dateFormat.formatDate.and.callFake((d: Date) => dayKey(d));
    dateFormat.formatRange.and.callFake((start: Date, end: Date) => `${dayKey(start)} – ${dayKey(end)}`);

    await TestBed.configureTestingModule({
      imports: [SearchAnswerHistoryComponent],
      providers: [
        { provide: AnalyticsService, useValue: jasmine.createSpyObj('AnalyticsService', ['trackSearchHistoryUsed']) },
        {
          provide: SearchAnswerHistoryService,
          useValue: { answers: stored, loadAnswers: () => feed.pipe(tap(list => stored.set(list))), deleteAnswer },
        },
        { provide: NlSearchService, useValue: jasmine.createSpyObj('NlSearchService', ['replayAggregate']) },
        { provide: PendingFiltersService, useValue: jasmine.createSpyObj('PendingFiltersService', ['apply']) },
        { provide: Router, useValue: jasmine.createSpyObj('Router', ['navigate'], { events: EMPTY }) },
        { provide: CategoryService, useValue: { categories: signal([]), loadCategories: () => of([]) } },
        { provide: CurrencyService, useValue: currency },
        { provide: TranslationService, useValue: createTranslationStub() },
        { provide: DateFormatService, useValue: dateFormat },
        { provide: NotificationService, useValue: jasmine.createSpyObj('NotificationService', ['success', 'info', 'error']) },
        provideAppDialogs(),
        provideNoMotion(),
      ],
    }).compileComponents();
  });

  afterEach(closeEveryDialog);

  it('hands focus to the delete of the row now in its place', async () => {
    render([taxi, coffee, rent]);

    await confirmDeleteOf('coffee in August', 'a-2');
    answer([taxi, rent]);

    expect(document.activeElement).withContext('the delete of the rent row').toBe(deleteOf('rent this year'));
  });

  it('hands focus to the delete of the row before it when the last row goes', async () => {
    render([taxi, coffee, rent]);

    await confirmDeleteOf('rent this year', 'a-3');
    answer([taxi, coffee]);

    expect(document.activeElement).withContext('the delete of the coffee row').toBe(deleteOf('coffee in August'));
  });

  it('hands focus to the empty state, which names the list empty, when the only row goes', async () => {
    render([taxi]);

    await confirmDeleteOf('taxi rides this month', 'a-1');
    answer([]);

    const empty = el().querySelector<HTMLElement>('app-empty-state');
    expect(empty?.textContent).withContext('the empty state').toContain('aiSearch.historyEmpty');
    expect(document.activeElement).withContext('the empty state').toBe(empty);
    expect(empty?.getAttribute('role')).withContext('a region, as the landing a screen reader meets').toBe('region');
    expect(accessibleName(empty!)).withContext('named by the title it shows').toBe('aiSearch.historyEmpty');
    expect(empty?.getAttribute('tabindex')).withContext('focusable, and out of the Tab order').toBe('-1');
    expect(getComputedStyle(empty!).display)
      .withContext('a box round all it says, for the focus indicator to be drawn round')
      .toBe('block');
  });

  it("hands focus to the empty state's Open Smart Search when a retried read finds nothing saved", () => {
    const history = TestBed.inject(SearchAnswerHistoryService) as unknown as { lastStopFailed: boolean };
    fixture = TestBed.createComponent(SearchAnswerHistoryComponent);
    fixture.detectChanges();
    history.lastStopFailed = true;
    feed.complete();
    fixture.detectChanges();
    const retry = el().querySelector<HTMLElement>('.load-failed-retry');
    expect(retry).withContext('the Retry').not.toBeNull();

    history.lastStopFailed = false;
    feed = new Subject<SearchAnswerRecord[]>();
    retry!.focus();
    retry!.click();
    fixture.detectChanges();
    TestBed.tick();
    answer([]);

    const action = el().querySelector<HTMLElement>('app-empty-state button');
    expect(action?.textContent).withContext("the empty state's button").toContain('aiSearch.openSmartSearch');
    expect(document.activeElement).withContext("the empty state's Open Smart Search").toBe(action);
  });

  it('leaves focus the reader has moved on before the row goes where they put it', async () => {
    render([taxi, coffee, rent]);

    await confirmDeleteOf('coffee in August', 'a-2');
    const open = el().querySelector<HTMLElement>('.history-open')!;
    open.focus();
    answer([taxi, rent]);

    expect(document.activeElement).withContext("the first row's question, where the reader put focus").toBe(open);
  });
});
