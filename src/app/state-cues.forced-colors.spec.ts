/**
 * What forced colours keep of the four states issue 569 moved off colour
 * alone, read through the real components in a browser that renders them:
 * `npm run test:forced-colors` starts ChromeHeadless with
 * `--force-high-contrast` (karma.forced-colors.conf.cjs), and `test:ci` leaves
 * this file out, so it runs locally, like `test:ios`.
 *
 * The system replaces every author colour, so a state that differs from its
 * twin by colour alone reads the same there. Each case reads the other cue
 * the state carries: a filled against an outlined icon face for a pinned
 * answer, a tick before the chosen month, Material's selection tick on the
 * chosen period, and a ringed check mark on the row a save landed on.
 */
import { computed, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { BreakpointObserver } from '@angular/cdk/layout';
import { MatDialog } from '@angular/material/dialog';
import { provideNativeDateAdapter } from '@angular/material/core';
import { Router } from '@angular/router';
import { Timestamp } from '@angular/fire/firestore';
import { EMPTY, of } from 'rxjs';
import { SearchAnswerHistoryComponent } from './features/ai/search-history/search-answer-history.component';
import { SnapshotTimelineComponent } from './features/reports/insights/snapshot-timeline/snapshot-timeline.component';
import { PeriodSelectorComponent } from './shared/components/period-selector/period-selector.component';
import { TransactionListComponent } from './features/transactions/transaction-list/transaction-list.component';
import { AnalyticsService } from './core/services/analytics.service';
import { AuthService } from './core/services/auth.service';
import { CategoryHelperService } from './core/services/category-helper.service';
import { CategoryService } from './core/services/category.service';
import { CurrencyService } from './core/services/currency.service';
import { DateFormatService } from './core/services/date-format.service';
import { FirestoreService } from './core/services/firestore.service';
import { NlSearchService } from './core/services/nl-search.service';
import { NotificationService } from './core/services/notification.service';
import { PendingFiltersService } from './core/services/pending-filters.service';
import { QuickAddService } from './core/services/quick-add.service';
import { SearchAnswerHistoryService } from './core/services/search-answer-history.service';
import { TransactionWindowService } from './core/services/transaction-window.service';
import { TranslationService } from './core/services/translation.service';
import { InsightSnapshot, SEARCH_ANSWER_SCHEMA_VERSION, SearchAnswerRecord, Transaction } from './models';
import {
  channels,
  createCategory,
  createTransaction,
  createTranslationStub,
  createUser,
  paintedBackground,
  provideNoMotion,
  settleAnimations,
} from './core/services/testing';

const CHECK_MARK = '\u2713\uFE0E';

/** A colour as `rgb(r, g, b)`, for the text of an expectation. */
const css = (rgb: readonly number[]): string => `rgb(${rgb.join(', ')})`;

/**
 * The opaque colour painted under `el`'s content, composited down the chain
 * to the canvas; it throws when nothing opaque is painted, so a transparent
 * reading can never stand in for a surface.
 */
function surfaceUnder(el: Element): string {
  return css(paintedBackground(el));
}

/** A computed colour that is opaque, as `rgb(r, g, b)`. */
function opaque(computed: string, what: string): string {
  const read = channels(computed);
  expect(read.alpha).withContext(`${what} is opaque`).toBe(1);
  return css(read.rgb.map(Math.round));
}

describe('forced colours', () => {
  it('runs in forced colours', () => {
    expect(matchMedia('(forced-colors: active)').matches)
      .withContext('started by npm run test:forced-colors, whose launcher passes --force-high-contrast')
      .toBeTrue();
  });
});

describe("a pinned answer's pin in forced colours", () => {
  function answer(id: string, pinned: boolean): SearchAnswerRecord {
    return {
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
      computedAt: Timestamp.fromMillis(1_000),
      lastUsedAt: Timestamp.fromMillis(1_000),
      pinned,
    };
  }

  it('draws a pinned glyph from another face and font-set class than an unpinned one, the two in one system colour, each off the surface under its button', async () => {
    const stored = signal<SearchAnswerRecord[]>([answer('a-1', true), answer('a-2', false)]);
    const categories = signal([createCategory({ id: 'food', name: 'Food & Drinks', type: 'expense' })]);
    await TestBed.configureTestingModule({
      imports: [SearchAnswerHistoryComponent],
      providers: [
        provideNoMotion(),
        {
          provide: SearchAnswerHistoryService,
          useValue: {
            answers: stored,
            loadAnswers: () => of([]),
            touch: () => Promise.resolve(),
            refreshAnswer: () => Promise.resolve(),
            deleteAnswer: () => Promise.resolve(),
            togglePin: () => Promise.resolve(),
          },
        },
        { provide: AnalyticsService, useValue: jasmine.createSpyObj('AnalyticsService', ['trackSearchHistoryUsed']) },
        { provide: NlSearchService, useValue: jasmine.createSpyObj('NlSearchService', ['replayAggregate']) },
        { provide: PendingFiltersService, useValue: jasmine.createSpyObj('PendingFiltersService', ['apply']) },
        { provide: Router, useValue: { navigate: () => Promise.resolve(true), events: EMPTY } },
        { provide: MatDialog, useValue: jasmine.createSpyObj('MatDialog', ['open']) },
        { provide: CategoryService, useValue: { categories, loadCategories: () => of(categories()) } },
        { provide: CurrencyService, useValue: { formatCurrency: (amount: number, code: string) => `${code} ${amount}` } },
        { provide: TranslationService, useValue: createTranslationStub() },
        { provide: DateFormatService, useValue: { formatDate: () => 'date', formatRange: () => 'range' } },
        { provide: NotificationService, useValue: jasmine.createSpyObj('NotificationService', ['success', 'info', 'error']) },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(SearchAnswerHistoryComponent);
    const host = fixture.nativeElement as HTMLElement;
    document.body.appendChild(host);
    try {
      fixture.detectChanges();
      const rows = Array.from(host.querySelectorAll<HTMLElement>('.history-row'));
      expect(rows.length).withContext('the saved answers').toBe(2);
      const pinOf = (id: string) =>
        rows.find(row => row.textContent?.includes(`question ${id}`))!.querySelector<HTMLElement>('.history-pin')!;
      const pin = pinOf('a-1');
      const loose = pinOf('a-2');
      const pinnedGlyph = pin.querySelector<HTMLElement>('mat-icon')!;
      const looseGlyph = loose.querySelector<HTMLElement>('mat-icon')!;
      const pinnedStyle = getComputedStyle(pinnedGlyph);
      const looseStyle = getComputedStyle(looseGlyph);

      expect(pinnedStyle.fontFamily).withContext('the two glyphs, by face').not.toBe(looseStyle.fontFamily);
      expect(pinnedGlyph.className).withContext('the two glyphs, by font-set class').not.toBe(looseGlyph.className);
      const pinnedColour = opaque(pinnedStyle.color, 'the pinned glyph');
      const looseColour = opaque(looseStyle.color, 'the unpinned glyph');
      expect(pinnedColour).withContext('the system gives both glyphs one colour, so colour cannot tell them apart').toBe(looseColour);
      for (const [button, colour, which] of [[pin, pinnedColour, 'pinned'], [loose, looseColour, 'unpinned']] as const) {
        const surface = surfaceUnder(button);
        expect(colour).withContext(`the ${which} glyph ${colour} against the surface painted under its button ${surface}`).not.toBe(surface);
      }
    } finally {
      fixture.destroy();
      host.remove();
    }
  });
});

describe("a chosen month's chip in forced colours", () => {
  function snapshot(monthKey: string): InsightSnapshot {
    return {
      id: monthKey, userId: 'u1', monthKey,
      detectorVersion: 1, schemaVersion: 1, status: 'complete',
      fingerprint: { tx: 'x:1', count: 1, timeZone: 'UTC', baseCurrency: 'USD' },
      totals: { income: 0, expense: 0, balance: 0, count: 0 },
      byCategory: [],
      facts: {} as InsightSnapshot['facts'],
      cards: [],
      generatedAt: Timestamp.fromDate(new Date(2026, 6, 1)),
      createdAt: Timestamp.fromDate(new Date(2026, 6, 1)),
      revision: 1,
    };
  }

  it("holds a tick with a box in a colour other than the chip's painted fill, and no other chip holds one", async () => {
    await TestBed.configureTestingModule({
      imports: [SnapshotTimelineComponent],
      providers: [
        provideNoMotion(),
        { provide: TranslationService, useValue: { ...createTranslationStub(), getIntlLocale: () => 'en-US' } },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(SnapshotTimelineComponent);
    const host = fixture.nativeElement as HTMLElement;
    document.body.appendChild(host);
    try {
      fixture.componentRef.setInput('snapshots', ['2026-06', '2026-05', '2026-04'].map(snapshot));
      fixture.componentRef.setInput('selectedMonth', '2026-05');
      fixture.componentRef.setInput('staleness', null);
      fixture.componentRef.setInput('isRegenerating', false);
      fixture.detectChanges();
      const chips = Array.from(host.querySelectorAll<HTMLElement>('.month-chip'));
      expect(chips.map(chip => chip.querySelectorAll('mat-icon').length)).withContext('the ticks, chip by chip').toEqual([0, 1, 0]);
      const chosen = chips[1];
      const tick = chosen.querySelector<HTMLElement>('mat-icon')!;
      const box = tick.getBoundingClientRect();
      expect(box.width).withContext('the tick, wide').toBeGreaterThan(0);
      expect(box.height).withContext('the tick, tall').toBeGreaterThan(0);
      const surface = surfaceUnder(chosen);
      const colour = opaque(getComputedStyle(tick).color, 'the tick');
      expect(colour).withContext(`the tick ${colour} against the chip's painted fill ${surface}`).not.toBe(surface);
    } finally {
      fixture.destroy();
      host.remove();
    }
  });
});

describe("a chosen period's segment in forced colours", () => {
  it("draws Material's tick on the chosen segment alone, in a colour other than the segment's painted fill", async () => {
    const translation = jasmine.createSpyObj('TranslationService', ['t', 'getIntlLocale']);
    translation.t.and.callFake((key: string) => key);
    translation.getIntlLocale.and.returnValue('en-US');
    await TestBed.configureTestingModule({
      imports: [PeriodSelectorComponent],
      providers: [provideNoMotion(), provideNativeDateAdapter(), { provide: TranslationService, useValue: translation }],
    }).compileComponents();
    const fixture = TestBed.createComponent(PeriodSelectorComponent);
    const host = fixture.nativeElement as HTMLElement;
    document.body.appendChild(host);
    try {
      fixture.detectChanges();
      settleAnimations(document);
      const segments = Array.from(host.querySelectorAll<HTMLElement>('mat-button-toggle'));
      const wrapperOf = (segment: HTMLElement) => segment.querySelector<HTMLElement>('.mat-button-toggle-checkbox-wrapper');
      const markOf = (segment: HTMLElement) => {
        const pseudo = segment.querySelector<HTMLElement>('.mat-button-toggle-checkbox-wrapper mat-pseudo-checkbox');
        return pseudo ? getComputedStyle(pseudo, '::after') : null;
      };
      const drawn = (segment: HTMLElement): boolean => {
        const wrapper = wrapperOf(segment);
        const mark = markOf(segment);
        return !!wrapper && wrapper.getBoundingClientRect().width > 0 && !!mark
          && mark.opacity === '1' && parseFloat(mark.borderBottomWidth) > 0 && parseFloat(mark.borderLeftWidth) > 0;
      };
      expect(segments.filter(drawn).map(segment => segment.getAttribute('value')))
        .withContext('the segments with a tick drawn')
        .toEqual(['thisMonth']);
      const chosen = segments[0];
      const mark = markOf(chosen)!;
      const surface = surfaceUnder(chosen);
      const stroke = opaque(mark.borderBottomColor, "the tick's stroke");
      expect(stroke).withContext(`the tick's stroke ${stroke} against the segment's painted fill ${surface}`).not.toBe(surface);
    } finally {
      fixture.destroy();
      host.remove();
    }
  });
});

describe("a saved row's ringed tick in forced colours", () => {
  const txns: Transaction[] = [
    createTransaction({ id: 'a', amount: 30, description: 'Banana' }),
    createTransaction({ id: 'b', amount: 10, description: 'Apple' }),
  ];

  function windowSource() {
    const fetchingEdge = signal<'next' | 'prev' | null>(null);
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
      scrollTarget: signal<{ id: string; seq: number } | null>(null),
      resetSeq: signal(0),
      searchReach: signal(null),
      mayRead: jasmine.createSpy('mayRead').and.returnValue(true),
      readOn: jasmine.createSpy('readOn'),
      requestScrollTo: jasmine.createSpy('requestScrollTo'),
      fetchNext: jasmine.createSpy('fetchNext').and.resolveTo(0),
      fetchPrev: jasmine.createSpy('fetchPrev').and.resolveTo(0),
      retry: jasmine.createSpy('retry').and.resolveTo(undefined),
      refresh: jasmine.createSpy('refresh').and.resolveTo(undefined),
      clearScrollTarget: jasmine.createSpy('clearScrollTarget'),
    };
  }

  for (const [view, desktop] of [['phone', false], ['desktop', true]] as const) {
    it(`draws the ${view} row's check mark and ring each in a colour other than the disc's fill, the ring also off the surface under the row, and no mark on an unmarked row`, async () => {
      await TestBed.configureTestingModule({
        imports: [TransactionListComponent],
        providers: [
          { provide: TransactionWindowService, useValue: windowSource() },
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
          { provide: FirestoreService, useValue: { subscribeToCollection: () => of([]) } },
          provideNoMotion(),
        ],
      }).compileComponents();
      const fixture = TestBed.createComponent(TransactionListComponent);
      const host = fixture.nativeElement as HTMLElement;
      document.body.appendChild(host);
      try {
        fixture.componentRef.setInput('transactions', txns);
        fixture.detectChanges();
        fixture.componentInstance.highlightedId.set('a');
        fixture.detectChanges();
        settleAnimations(document);
        const carrier = (id: string): HTMLElement => {
          const row = host.querySelector<HTMLElement>(`[data-tx-id="${id}"]`)!;
          return desktop ? row.querySelector<HTMLElement>('td:first-child')! : row;
        };
        expect(host.querySelector('[data-tx-id="a"]')?.classList.contains('row-highlight')).withContext('the marked row').toBeTrue();
        const mark = getComputedStyle(carrier('a'), '::after');
        expect(mark.content).withContext('the mark, a check mark').toContain(CHECK_MARK);
        for (const side of ['top', 'right', 'bottom', 'left']) {
          expect(mark.getPropertyValue(`border-${side}-style`)).withContext(`${side} of the ring`).toBe('solid');
          expect(parseFloat(mark.getPropertyValue(`border-${side}-width`))).withContext(`${side} of the ring, px`).toBeGreaterThanOrEqual(1);
        }
        const disc = opaque(mark.backgroundColor, "the disc's fill");
        const ring = opaque(mark.borderTopColor, 'the ring');
        const glyph = opaque(mark.color, 'the glyph');
        const under = surfaceUnder(carrier('a'));
        expect(ring).withContext(`the ring ${ring} against the disc's fill ${disc}`).not.toBe(disc);
        expect(glyph).withContext(`the glyph ${glyph} against the disc's fill ${disc}`).not.toBe(disc);
        expect(ring).withContext(`the ring ${ring} against the surface painted under the row ${under}`).not.toBe(under);
        const bare = getComputedStyle(carrier('b'), '::after');
        expect(['none', 'normal']).withContext("an unmarked row's ::after content").toContain(bare.content);
      } finally {
        fixture.destroy();
        host.remove();
      }
    });
  }
});
