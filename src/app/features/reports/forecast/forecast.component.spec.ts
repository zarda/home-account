import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Component, NO_ERRORS_SCHEMA, signal } from '@angular/core';
import { MatCard } from '@angular/material/card';
import { By } from '@angular/platform-browser';
import { Router } from '@angular/router';
import { EMPTY, Subject } from 'rxjs';
import { Chart, Interaction } from 'chart.js';
import { provideAppCharts } from '../../../core/config/chart.config';

import { ForecastComponent } from './forecast.component';
import { ChartDataTableComponent } from '../../../shared/components/chart-data-table/chart-data-table.component';
import { RecurringService } from '../../../core/services/recurring.service';
import { CurrencyService } from '../../../core/services/currency.service';
import { TranslationService } from '../../../core/services/translation.service';
import { RecurringOccurrence, RecurringTransaction } from '../../../models';
import { MAX_FORECAST_POINTS } from '../../../core/utils/forecast-series.utils';
import {
  AUDIT_SCHEMES,
  accessibleName,
  catalogTranslationStub,
  expectGroupHeldToRow,
  createTranslationStub,
  expectPainted,
  headingOutline,
  inPalette,
  PALETTES,
  provideNoMotion,
  tokenValue,
  withAppCascade,
  withScheme,
} from '../../../core/services/testing';
import { ChartThemeService, hexToRgba } from '../../../core/services/chart-theme.service';
import { ThemeService } from '../../../core/services/theme.service';

function tomorrowFor(): Date {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 12);
}

function occurrenceFor(overrides: Partial<RecurringOccurrence> = {}): RecurringOccurrence {
  return {
    recurringId: 'r1',
    name: 'Rent',
    type: 'expense',
    amount: 100,
    currency: 'USD',
    categoryId: 'housing_rent',
    date: tomorrowFor(),
    ...overrides
  };
}

describe('ForecastComponent', () => {
  let fixture: ComponentFixture<ForecastComponent>;
  let component: ForecastComponent;
  let mockRecurring: jasmine.SpyObj<RecurringService>;
  let mockCurrency: jasmine.SpyObj<CurrencyService>;
  let activeRules: ReturnType<typeof signal<RecurringTransaction[]>>;
  let occurrenceStreams: Subject<RecurringOccurrence[]>[];

  function tomorrow(): Date {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 12);
  }

  function occurrence(overrides: Partial<RecurringOccurrence> = {}): RecurringOccurrence {
    return {
      recurringId: 'r1',
      name: 'Rent',
      type: 'expense',
      amount: 100,
      currency: 'USD',
      categoryId: 'housing_rent',
      date: tomorrow(),
      ...overrides
    };
  }

  beforeEach(async () => {
    occurrenceStreams = [];
    activeRules = signal<RecurringTransaction[]>([{ id: 'r1' } as RecurringTransaction]);

    mockRecurring = jasmine.createSpyObj('RecurringService', ['getNextOccurrences'], {
      activeRecurring: activeRules
    });
    mockRecurring.getNextOccurrences.and.callFake(() => {
      const stream = new Subject<RecurringOccurrence[]>();
      occurrenceStreams.push(stream);
      return stream.asObservable();
    });

    mockCurrency = jasmine.createSpyObj('CurrencyService', [
      'convert',
      'amountInBase',
      'getCurrencyInfo',
      'formatCurrency'
    ]);
    mockCurrency.convert.and.callFake((amount: number) => amount * 2);
    mockCurrency.amountInBase.and.callFake(
      (t: { amount: number }) => t.amount
    );
    mockCurrency.getCurrencyInfo.and.returnValue(undefined);
    mockCurrency.formatCurrency.and.callFake((amount: number, code: string) => `${code} ${amount}`);

    const mockTranslation = jasmine.createSpyObj('TranslationService', ['t', 'getIntlLocale']);
    mockTranslation.t.and.callFake((key: string) => key);
    mockTranslation.getIntlLocale.and.returnValue('en-US');

    await TestBed.configureTestingModule({
      imports: [ForecastComponent],
      providers: [
        provideAppCharts(),
        { provide: RecurringService, useValue: mockRecurring },
        { provide: CurrencyService, useValue: mockCurrency },
        { provide: TranslationService, useValue: mockTranslation },
        provideNoMotion()
      ],
      schemas: [NO_ERRORS_SCHEMA]
    })
      .overrideComponent(ForecastComponent, { set: { template: '<div></div>' } })
      .compileComponents();

    fixture = TestBed.createComponent(ForecastComponent);
    component = fixture.componentInstance;
    component.currency = 'USD';
    fixture.detectChanges();
  });

  it('zeroes the projection at today', () => {
    occurrenceStreams[0].next([occurrence()]);
    fixture.detectChanges();

    const series = component.series();
    expect(series.projectedCumulative[series.todayIndex]).toBe(0);
  });

  describe("its tooltip, against the table's cell for the same point", () => {
    type Label = (context: unknown) => string;

    for (const [currency, amount, figure] of [
      ['USD', 4584.01, '-$4,584.01'],
      ['JPY', 4584.4, '-¥4,584'],
      ['KWD', 4584.0105, '-KWD\u00a04,584.011'],
    ] as const) {
      it(`prints the figure its table prints, behind the series' name, in ${currency}`, () => {
        mockCurrency.formatCurrency.and.callFake((value: number, code: string) =>
          new Intl.NumberFormat('en-US', { style: 'currency', currency: code }).format(value)
        );
        mockCurrency.convert.and.callFake((value: number) => value);
        component.currency = currency;
        occurrenceStreams[0].next([occurrence({ currency, amount })]);
        fixture.detectChanges();
        const label = component.chartOptions()!.plugins!.tooltip!.callbacks!.label as Label;
        const projected = component.chartData().datasets[1];
        const last = projected.data.length - 1;
        const cell = component.tableRows()[last].cells[1];

        expect(label({ dataset: projected, parsed: { y: projected.data[last] } })).toBe(`${projected.label}: ${cell}`);
        expect(cell).withContext("the table's own cell").toBe(figure);
      });
    }

    it('prints the actual series the same way', () => {
      const label = component.chartOptions()!.plugins!.tooltip!.callbacks!.label as Label;
      const actual = component.chartData().datasets[0];

      expect(label({ dataset: actual, parsed: { y: 12.5 } })).toBe('reports.forecastActualSeries: USD 12.5');
    });

    for (const [what, y] of [
      ['no value', null],
      ['no value at all', undefined],
      ['not a number', NaN],
      ['an unbounded value', Infinity],
    ] as const) {
      it(`prints no line, as the table leaves the cell empty, for a point that holds ${what}`, () => {
        const label = component.chartOptions()!.plugins!.tooltip!.callbacks!.label as Label;
        const projected = component.chartData().datasets[1];
        mockCurrency.formatCurrency.calls.reset();

        expect(label({ dataset: projected, parsed: { y } })).toBe('');
        expect(mockCurrency.formatCurrency).withContext('no figure asked for, a zero least of all').not.toHaveBeenCalled();
      });
    }
  });

  it('converts foreign-currency occurrences into the display currency', () => {
    occurrenceStreams[0].next([occurrence({ currency: 'EUR', amount: 50 })]);

    const series = component.series();

    expect(mockCurrency.convert).toHaveBeenCalledWith(50, 'EUR', 'USD');
    const last = series.projectedCumulative[series.projectedCumulative.length - 1];
    expect(last).toBe(-100);
  });

  it('resubscribes when the horizon changes and unsubscribes the old stream', () => {
    expect(mockRecurring.getNextOccurrences).toHaveBeenCalledWith(30);
    expect(occurrenceStreams[0].observed).toBeTrue();

    component.setHorizon(60);

    expect(mockRecurring.getNextOccurrences).toHaveBeenCalledWith(60);
    expect(occurrenceStreams[0].observed).toBeFalse();
    expect(occurrenceStreams[1].observed).toBeTrue();
  });

  it('does not resubscribe when the same horizon is picked again', () => {
    component.setHorizon(30);

    expect(mockRecurring.getNextOccurrences).toHaveBeenCalledTimes(1);
  });

  it('unsubscribes on destroy', () => {
    fixture.destroy();

    expect(occurrenceStreams[0].observed).toBeFalse();
  });

  it('reports the empty state without active rules', () => {
    activeRules.set([]);
    fixture.detectChanges();

    expect(component.hasRules()).toBeFalse();
  });

  it('bounds the chart and carries the year once the period opened years ago', () => {
    component.dateRange = { start: new Date(2015, 0, 1), end: new Date(2015, 11, 31) };
    fixture.detectChanges();

    const labels = component.chartData().labels as string[];

    expect(component.bucketDays()).toBe(30);
    expect(labels.length).toBeLessThanOrEqual(MAX_FORECAST_POINTS);
    expect(labels[0]).toContain('2015');
  });

  it('leaves a period inside the ceiling at one point per day', () => {
    const now = new Date();
    component.dateRange = {
      start: new Date(now.getFullYear(), now.getMonth(), 1),
      end: now
    };
    fixture.detectChanges();

    expect(component.bucketDays()).toBe(1);
  });

  it('draws the actual balance in the accent and the projection in the income colours of the theme on screen', () => {
    const chartTheme = TestBed.inject(ChartThemeService);
    const drawn = new Set<unknown>();
    for (const scheme of AUDIT_SCHEMES) {
      withScheme(TestBed.inject(ThemeService), scheme, () => {
        const palette = chartTheme.palette();
        const [actual, projected] = component.chartData().datasets;

        expect(actual.borderColor).withContext(`${scheme} actual edge`).toBe(palette.accentEdge);
        expect(actual.backgroundColor)
          .withContext(`${scheme} actual fill`)
          .toBe(hexToRgba(palette.accent, 0.1));
        expect(projected.borderColor).withContext(`${scheme} projected edge`).toBe(palette.incomeEdge);
        expect(projected.backgroundColor)
          .withContext(`${scheme} projected fill`)
          .toBe(hexToRgba(palette.income, 0.1));
        drawn.add(actual.borderColor);
      });
    }
    expect(drawn.size)
      .withContext('actual edges drawn across the schemes, one per scheme, or the loop proved nothing about a flip')
      .toBe(AUDIT_SCHEMES.length);
  });

  it('sums the projected net at the horizon', () => {
    occurrenceStreams[0].next([
      occurrence({ amount: 100 }),
      occurrence({ type: 'income', amount: 300 })
    ]);
    fixture.detectChanges();

    expect(component.projectedNet()).toBe(400);
  });
});

describe('ForecastComponent, through its own template', () => {
  let fixture: ComponentFixture<ForecastComponent>;
  let component: ForecastComponent;
  let rules: ReturnType<typeof signal<RecurringTransaction[]>>;
  let streams: Subject<RecurringOccurrence[]>[];

  const el = () => fixture.nativeElement as HTMLElement;
  const text = (selector: string) => el().querySelector(selector)?.textContent?.trim() ?? null;
  const horizonButtons = () =>
    Array.from(el().querySelectorAll('.horizon-toggle mat-button-toggle button')) as HTMLButtonElement[];

  function render(): void {
    fixture.detectChanges();
    streams.forEach(stream => stream.next([occurrenceFor()]));
    fixture.detectChanges();
  }

  /** Pushes history + projection past the point cap, so the axis has to fold. */
  function foldTheAxis(): void {
    const end = new Date();
    const start = new Date(end.getFullYear(), end.getMonth(), end.getDate() - MAX_FORECAST_POINTS);
    component.dateRange = { start, end };
    component.setHorizon(90);
    fixture.detectChanges();
    streams.forEach(stream => stream.next([occurrenceFor()]));
    fixture.detectChanges();
  }

  beforeEach(async () => {
    streams = [];
    rules = signal<RecurringTransaction[]>([{ id: 'r1' } as RecurringTransaction]);

    const recurring = jasmine.createSpyObj('RecurringService', ['getNextOccurrences'], {
      activeRecurring: rules,
    });
    recurring.getNextOccurrences.and.callFake(() => {
      const stream = new Subject<RecurringOccurrence[]>();
      streams.push(stream);
      return stream.asObservable();
    });

    const currency = jasmine.createSpyObj('CurrencyService', [
      'convert', 'amountInBase', 'getCurrencyInfo', 'formatCurrency',
    ]);
    currency.convert.and.callFake((amount: number) => amount);
    currency.amountInBase.and.callFake((t: { amount: number }) => t.amount);
    currency.getCurrencyInfo.and.returnValue(undefined);
    currency.formatCurrency.and.callFake((amount: number, code: string) => `${code} ${amount}`);

    await TestBed.configureTestingModule({
      imports: [ForecastComponent],
      providers: [
        provideAppCharts(),
        { provide: RecurringService, useValue: recurring },
        { provide: CurrencyService, useValue: currency },
        {
          provide: TranslationService,
          useValue: { ...createTranslationStub(), getIntlLocale: () => 'en-US' },
        },
        provideNoMotion(),
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(ForecastComponent);
    component = fixture.componentInstance;
    component.currency = 'USD';
  });

  describe('its states, in the order a read moves through them', () => {
    const spinner = () => el().querySelector('app-loading-spinner');
    const spinnerName = () => el().querySelector('app-loading-spinner mat-spinner')?.getAttribute('aria-label') ?? null;
    const recurring = () => TestBed.inject(RecurringService) as unknown as { lastStopFailed: boolean };

    function stop(stream: Subject<RecurringOccurrence[]>, failed: boolean): void {
      recurring().lastStopFailed = failed;
      stream.complete();
      fixture.detectChanges();
    }

    for (const locale of ['en', 'ja', 'tc'] as const) {
      it(`names what is loading, with no empty state and no canvas, while the rules read is held, in ${locale}`, () => {
        Object.assign(TestBed.inject(TranslationService), catalogTranslationStub(locale));
        const words = catalogTranslationStub(locale).t('reports.loadingForecast');
        rules.set([]);

        fixture.detectChanges();

        expect(words).withContext('the catalog has the line').not.toBe('reports.loadingForecast');
        expect(words.endsWith('…')).withContext('the one-character ellipsis').toBeTrue();
        expect(words).withContext('three full stops').not.toContain('...');
        expect(spinner()).withContext('the spinner').not.toBeNull();
        expect(spinnerName()).withContext("the spinner's name").toBe(words);
        expect(spinner()?.textContent?.trim()).withContext('the line under it').toBe(words);
        expect(el().querySelector('app-empty-state')).withContext('the empty state, with no rule held yet').toBeNull();

        rules.set([{ id: 'r1' } as RecurringTransaction]);
        fixture.detectChanges();

        expect(spinner()).withContext('the spinner, with rules another page left').not.toBeNull();
        expect(el().querySelector('canvas')).withContext('a chart drawn before the answer').toBeNull();
        expect(el().querySelector('.horizon-toggle')).withContext('the horizons').toBeNull();
      });
    }

    it('draws the chart once the read answers with a rule to project', () => {
      fixture.detectChanges();
      expect(spinner()).withContext('the spinner, before the answer').not.toBeNull();

      streams[0].next([occurrenceFor()]);
      fixture.detectChanges();

      expect(spinner()).withContext('the spinner, after the answer').toBeNull();
      expect(el().querySelector('canvas')).withContext('the chart').not.toBeNull();
      expect(el().querySelector('app-empty-state')).withContext('the empty state').toBeNull();
    });

    it('offers the empty state once the read answers with no rule', () => {
      rules.set([]);
      fixture.detectChanges();
      expect(el().querySelector('app-empty-state')).withContext('the empty state, before the answer').toBeNull();

      streams[0].next([]);
      fixture.detectChanges();

      expect(spinner()).withContext('the spinner, after the answer').toBeNull();
      expect(el().querySelector('app-empty-state')).withContext('the empty state').not.toBeNull();
      expect(el().querySelector('canvas')).withContext('a chart').toBeNull();
    });

    it('shows the failed state, and no spinner, when the read fails before it answers', () => {
      fixture.detectChanges();

      stop(streams[0], true);

      expect(spinner()).withContext('the spinner').toBeNull();
      expect(el().querySelector('app-load-failed')?.textContent).toContain('reports.forecastLoadFailed');
      expect(el().querySelector('app-empty-state')).withContext('the empty state').toBeNull();
      expect(el().querySelector('canvas')).withContext('a chart').toBeNull();
    });

    it('shows the spinner again while the read a Retry opened is held, then the chart', () => {
      fixture.detectChanges();
      stop(streams[0], true);

      el().querySelector<HTMLElement>('.load-failed-landing')?.click();
      fixture.detectChanges();

      expect(streams.length).withContext('reads opened').toBe(2);
      expect(spinner()).withContext('the spinner, while the retried read is out').not.toBeNull();
      expect(el().querySelector('app-load-failed')).withContext('the failed state').toBeNull();
      expect(el().querySelector('app-empty-state')).withContext('the empty state').toBeNull();
      expect(el().querySelector('canvas')).withContext('a chart').toBeNull();

      streams[1].next([occurrenceFor()]);
      fixture.detectChanges();

      expect(spinner()).withContext('the spinner, after the answer').toBeNull();
      expect(el().querySelector('canvas')).withContext('the chart').not.toBeNull();
    });

    it('shows the failed state again, and no spinner, when the retried read fails too', () => {
      fixture.detectChanges();
      stop(streams[0], true);
      el().querySelector<HTMLElement>('.load-failed-landing')?.click();
      fixture.detectChanges();

      stop(streams[1], true);

      expect(spinner()).withContext('the spinner').toBeNull();
      expect(el().querySelector('app-load-failed')).withContext('the failed state').not.toBeNull();
    });

    it('leaves no spinner behind when the read is refused before it answers', () => {
      fixture.detectChanges();
      expect(spinner()).withContext('the spinner, before the stop').not.toBeNull();

      stop(streams[0], false);

      expect(spinner()).withContext('the spinner, after the stop').toBeNull();
      expect(el().querySelector('app-load-failed')).withContext('the failed state').toBeNull();
    });

    it("keeps focus on the horizon pressed and the old horizon's figures, with no spinner, until the new horizon's read answers", () => {
      const host = el();
      document.body.appendChild(host);
      try {
        const far = new Date();
        far.setDate(far.getDate() + 45);
        far.setHours(12, 0, 0, 0);
        fixture.detectChanges();
        streams[0].next([occurrenceFor({ amount: 100 })]);
        fixture.detectChanges();
        const labels = [...(component.chartData().labels as string[])];
        const summary = text('.forecast-summary-text');

        const sixty = horizonButtons()[1];
        sixty.focus();
        sixty.click();
        fixture.detectChanges();

        expect(component.horizon()).withContext('the horizon chosen').toBe(60);
        expect(streams.length).withContext('reads opened').toBe(2);
        expect(spinner()).withContext('a spinner over the toggle just pressed').toBeNull();
        expect(horizonButtons()[1]).withContext('the same toggle, not a redrawn one').toBe(sixty);
        expect(document.activeElement).withContext('focus').toBe(sixty);
        expect(sixty.getAttribute('aria-checked')).withContext('the pressed horizon, checked').toBe('true');
        expect(component.chartData().labels as string[])
          .withContext("the axis, still the old horizon's while its occurrences are all it has")
          .toEqual(labels);
        expect(text('.forecast-summary-text')).withContext('the projected net, unchanged').toBe(summary);

        streams[1].next([occurrenceFor({ amount: 100 }), occurrenceFor({ amount: 40, date: far })]);
        fixture.detectChanges();

        expect((component.chartData().labels as string[]).length)
          .withContext('the axis, once the 60 days answered')
          .toBeGreaterThan(labels.length);
        expect(component.projectedNet()).withContext('the projected net over 60 days').toBe(-140);
        expect(document.activeElement).withContext('focus, after the answer').toBe(sixty);
      } finally {
        host.remove();
      }
    });

    it("puts the toggle back on the horizon drawn, with no failed state and no spinner, when the new horizon's read is refused", () => {
      fixture.detectChanges();
      streams[0].next([occurrenceFor({ amount: 100 })]);
      fixture.detectChanges();
      const labels = [...(component.chartData().labels as string[])];

      horizonButtons()[1].click();
      fixture.detectChanges();
      expect(component.horizon()).withContext('the horizon chosen, while its read is out').toBe(60);

      stop(streams[1], false);

      expect(component.horizon()).withContext('the horizon, once refused').toBe(30);
      expect(horizonButtons()[0].getAttribute('aria-checked')).withContext('30 days, checked').toBe('true');
      expect(horizonButtons()[1].getAttribute('aria-checked')).withContext('60 days, checked').toBe('false');
      expect(component.chartData().labels as string[]).withContext("the axis, still the 30 days'").toEqual(labels);
      expect(spinner()).withContext('the spinner').toBeNull();
      expect(el().querySelector('app-load-failed')).withContext('the failed state').toBeNull();

      horizonButtons()[1].click();
      fixture.detectChanges();

      expect(streams.length).withContext('reads opened: two, the one that reopens the 30 days, and the 60 days asked for again').toBe(4);
    });

    describe("after a new horizon's read is refused (#675)", () => {
      const asked = (): number[] =>
        (TestBed.inject(RecurringService).getNextOccurrences as jasmine.Spy).calls.allArgs().map(([days]) => days as number);

      /** The 30 days drawn, then 60 pressed and its read refused. */
      function refuseTheChange(): void {
        fixture.detectChanges();
        streams[0].next([occurrenceFor({ amount: 100 })]);
        fixture.detectChanges();
        horizonButtons()[1].click();
        fixture.detectChanges();
        stop(streams[1], false);
      }

      it('opens the read of the horizon drawn again, once, so the figures kept follow a later change to the rules', () => {
        refuseTheChange();

        expect(asked()).withContext('the horizons read').toEqual([30, 60, 30]);
        expect(streams[2].observed).withContext('the reopened read, listened to').toBeTrue();
        expect(spinner()).withContext('the spinner').toBeNull();

        streams[2].next([occurrenceFor({ amount: 100 }), occurrenceFor({ amount: 25 })]);
        fixture.detectChanges();

        expect(component.projectedNet()).withContext('the projected net, with the rule added since').toBe(-125);
        expect(component.horizon()).toBe(30);
      });

      it('opens nothing more when the reopened read is refused too, and keeps the figures', () => {
        refuseTheChange();
        const labels = [...(component.chartData().labels as string[])];

        stop(streams[2], false);

        expect(asked()).withContext('the horizons read, no fourth').toEqual([30, 60, 30]);
        expect(component.chartData().labels as string[]).toEqual(labels);
        expect(el().querySelector('app-load-failed')).withContext('the failed state').toBeNull();
        expect(spinner()).withContext('the spinner').toBeNull();
        expect(component.horizon()).toBe(30);
      });

      it('says so, with a Retry, when the reopened read fails before it answers', () => {
        refuseTheChange();

        stop(streams[2], true);

        expect(asked()).toEqual([30, 60, 30]);
        expect(el().querySelector('app-load-failed')).withContext('the failed state').not.toBeNull();
        expect(component.horizon()).withContext('the horizon its Retry will read').toBe(30);
      });

      it('brings the table back open, with its rows, when the chart left for the failed state and a Retry drew it again', () => {
        fixture.detectChanges();
        streams[0].next([occurrenceFor({ amount: 100 })]);
        fixture.detectChanges();
        const tableToggle = () => el().querySelector<HTMLButtonElement>('app-chart-data-table button');
        const bodyRows = () => el().querySelectorAll('app-chart-data-table table tbody tr').length;
        tableToggle()!.click();
        fixture.detectChanges();
        const rows = bodyRows();
        expect(rows).withContext('rows, opened by the reader').toBeGreaterThan(0);

        horizonButtons()[1].click();
        fixture.detectChanges();
        stop(streams[1], false);
        stop(streams[2], true);

        expect(el().querySelector('app-load-failed')).withContext('the failed state').not.toBeNull();
        expect(tableToggle()).withContext('the table, gone with its chart').toBeNull();

        el().querySelector<HTMLElement>('.load-failed-landing')?.click();
        fixture.detectChanges();
        streams[3].next([occurrenceFor({ amount: 100 })]);
        fixture.detectChanges();

        expect(component.horizon()).toBe(30);
        expect(tableToggle()!.textContent?.trim()).withContext('the words of the toggle that came back').toBe('common.hideTable');
        expect(bodyRows()).withContext('rows, with no second press').toBe(rows);
      });

      it('lets go of the reopened read when another horizon is pressed while it is out', () => {
        refuseTheChange();

        horizonButtons()[2].click();
        fixture.detectChanges();

        expect(asked()).toEqual([30, 60, 30, 90]);
        expect(streams[2].observed).withContext('the reopened read, still listened to').toBeFalse();
      });

      it('unsubscribes from the reopened read when the tab goes', () => {
        refuseTheChange();

        fixture.destroy();

        expect(streams[2].observed).toBeFalse();
      });

      it("opens the read of the horizon drawn again, once, when the Retry of a failed horizon change is refused", () => {
        fixture.detectChanges();
        streams[0].next([occurrenceFor({ amount: 100 })]);
        fixture.detectChanges();
        horizonButtons()[1].click();
        fixture.detectChanges();
        stop(streams[1], true);
        expect(el().querySelector('app-load-failed')).withContext('the failed state, after the change').not.toBeNull();

        el().querySelector<HTMLElement>('.load-failed-landing')?.click();
        fixture.detectChanges();
        stop(streams[2], false);

        expect(component.horizon()).withContext('the horizon, once the Retry is refused').toBe(30);
        expect(el().querySelector('app-load-failed')).withContext('the failed state').toBeNull();
        expect(asked()).withContext('the horizons read').toEqual([30, 60, 60, 30]);
        expect(streams[3].observed).withContext('the reopened read, listened to').toBeTrue();

        streams[3].next([occurrenceFor({ amount: 100 }), occurrenceFor({ amount: 25 })]);
        fixture.detectChanges();
        expect(component.projectedNet()).withContext('the projected net, with the rule added since').toBe(-125);
      });

      it('opens nothing more when that reopened read is refused too', () => {
        fixture.detectChanges();
        streams[0].next([occurrenceFor({ amount: 100 })]);
        fixture.detectChanges();
        horizonButtons()[1].click();
        fixture.detectChanges();
        stop(streams[1], true);
        el().querySelector<HTMLElement>('.load-failed-landing')?.click();
        fixture.detectChanges();
        stop(streams[2], false);

        stop(streams[3], false);

        expect(asked()).withContext('the horizons read, no fifth').toEqual([30, 60, 60, 30]);
      });

      it('opens nothing again when the first read, or its Retry, is refused: there are no figures to keep live', () => {
        fixture.detectChanges();
        stop(streams[0], true);
        el().querySelector<HTMLElement>('.load-failed-landing')?.click();
        fixture.detectChanges();

        stop(streams[1], false);

        expect(asked()).withContext('the horizons read').toEqual([30, 30]);
      });

      it('reopens once when the refusal arrives as the read is subscribed to', () => {
        fixture.detectChanges();
        streams[0].next([occurrenceFor({ amount: 100 })]);
        fixture.detectChanges();
        const recurringSpy = TestBed.inject(RecurringService) as unknown as { getNextOccurrences: jasmine.Spy; lastStopFailed: boolean };
        const live = new Subject<RecurringOccurrence[]>();
        recurringSpy.lastStopFailed = false;
        recurringSpy.getNextOccurrences.and.returnValues(EMPTY, live.asObservable());

        horizonButtons()[1].click();
        fixture.detectChanges();

        expect(asked()).toEqual([30, 60, 30]);
        expect(live.observed).withContext('the reopened read, listened to').toBeTrue();
        fixture.destroy();
        expect(live.observed).withContext('and let go with the tab').toBeFalse();
      });
    });

    it('opens nothing again when the first read is refused, there being no figures to keep live', () => {
      fixture.detectChanges();

      stop(streams[0], false);

      expect(streams.length).toBe(1);
    });

    it("keeps the toggle on the horizon chosen, over its failed state, when the new horizon's read fails", () => {
      fixture.detectChanges();
      streams[0].next([occurrenceFor({ amount: 100 })]);
      fixture.detectChanges();

      horizonButtons()[1].click();
      fixture.detectChanges();
      stop(streams[1], true);

      expect(component.horizon()).withContext('the horizon').toBe(60);
      expect(el().querySelector('app-load-failed')).withContext('the failed state').not.toBeNull();
    });

    it("hands focus, dropped as the horizon pressed left with the chart, to Retry when the new horizon's read fails", () => {
      const host = el();
      document.body.appendChild(host);
      try {
        fixture.detectChanges();
        streams[0].next([occurrenceFor({ amount: 100 })]);
        fixture.detectChanges();
        const sixty = horizonButtons()[1];
        sixty.focus();
        sixty.click();
        fixture.detectChanges();

        stop(streams[1], true);
        TestBed.tick();

        const retry = el().querySelector<HTMLElement>('.load-failed-landing');
        expect(retry).withContext('the Retry').not.toBeNull();
        expect(sixty.isConnected).withContext('the horizon pressed, still on the page').toBeFalse();
        expect(document.activeElement).withContext('focus').toBe(retry);
      } finally {
        host.remove();
      }
    });

    it("leaves focus where the reader put it when the new horizon's read fails", () => {
      const host = el();
      const elsewhere = document.createElement('button');
      document.body.append(host, elsewhere);
      try {
        fixture.detectChanges();
        streams[0].next([occurrenceFor({ amount: 100 })]);
        fixture.detectChanges();
        horizonButtons()[1].click();
        fixture.detectChanges();
        elsewhere.focus();

        stop(streams[1], true);
        TestBed.tick();

        expect(document.activeElement).withContext('focus').toBe(elsewhere);
      } finally {
        host.remove();
        elsewhere.remove();
      }
    });

    it('takes no focus for Retry when the first read fails, a failure no press of the reader led to', () => {
      const host = el();
      document.body.appendChild(host);
      try {
        fixture.detectChanges();
        (document.activeElement as HTMLElement | null)?.blur();

        stop(streams[0], true);
        TestBed.tick();

        expect(el().querySelector('.load-failed-landing')).withContext('the Retry').not.toBeNull();
        expect(document.activeElement).withContext('focus').toBe(document.body);
      } finally {
        host.remove();
      }
    });
  });

  it('offers the empty state, and no chart, when no rule feeds a forecast', () => {
    rules.set([]);
    fixture.detectChanges();
    streams[0].next([]);
    fixture.detectChanges();

    const empty = el().querySelector('app-empty-state') as HTMLElement;
    expect(empty).not.toBeNull();
    expect(empty.textContent).toContain('reports.forecastNoRulesTitle');
    expect(empty.textContent).toContain('reports.forecastNoRulesBody');
    expect(el().querySelector('canvas')).toBeNull();
    expect(el().querySelector('.horizon-toggle')).toBeNull();
  });

  it('offers Add recurring from the empty state, which opens the Recurring tab of Budgets', () => {
    const navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
    rules.set([]);
    fixture.detectChanges();
    streams[0].next([]);
    fixture.detectChanges();

    const action = el().querySelector<HTMLButtonElement>('app-empty-state button');
    expect(action?.textContent?.replace('add', '').trim()).withContext('its words').toBe('settings.addRecurringShort');

    action?.click();

    expect(navigate).toHaveBeenCalledOnceWith(['/budgets'], { queryParams: { tab: 'recurring' } });
  });

  it("heads the empty state one level under the page's own heading", () => {
    rules.set([]);
    fixture.detectChanges();
    streams[0].next([]);
    fixture.detectChanges();

    const outline = headingOutline(el());
    expect(outline).toEqual(['h2 reports.forecastNoRulesTitle']);
  });

  it('names its horizon group', () => {
    render();

    const group = el().querySelector('.horizon-toggle') as HTMLElement;
    expect(group.getAttribute('role')).toBe('radiogroup');
    expect(accessibleName(group))
      .withContext('a radio group is entered by its name, heard before 30, 60 or 90 days')
      .toBe('reports.forecastPeriod');
  });

  it('draws the projection on a real canvas, with its note and summary', () => {
    render();

    expect(el().querySelector('app-empty-state')).toBeNull();
    expect(el().querySelector('canvas')).not.toBeNull();
    expect(text('.forecast-note')).toBe('reports.forecastZeroNote');
    expect(text('.forecast-summary-text'))
      .toBe(`reports.forecastProjectedNet:${JSON.stringify({ amount: component.projectedNetLabel() })}`);
  });

  it("names its canvas an image by the Forecast's own words, the card having no heading", () => {
    render();

    const canvas = el().querySelector('canvas') as HTMLCanvasElement;
    expect(canvas.getAttribute('role')).toBe('img');
    expect(accessibleName(canvas)).toBe('reports.forecast');
  });

  describe('a point with no value, under a pointer', () => {
    it("is left out of the tooltip by Chart.js itself: a past day's tooltip holds the actuals alone and a future day's the projection alone, so the empty label is a line nobody is shown", () => {
      const end = new Date();
      component.dateRange = { start: new Date(end.getFullYear(), end.getMonth(), end.getDate() - 5), end };
      el().style.cssText = 'display: block; inline-size: 800px;';
      document.body.appendChild(el());
      try {
        render();
        const chart = Chart.getChart(el().querySelector('.chart-container canvas') as HTMLCanvasElement) as Chart<'line'>;
        chart.resize();
        chart.update('none');
        const [actual, projected] = chart.data.datasets.map(dataset => dataset.data as (number | null)[]);
        const past = actual.findIndex((value, at) => value !== null && projected[at] === null);
        const future = projected.findIndex((value, at) => value !== null && actual[at] === null);
        const label = component.chartOptions()!.plugins!.tooltip!.callbacks!.label as (context: unknown) => string;
        const under = (index: number): number[] => {
          const x = chart.scales['x'].getPixelForValue(index);
          const y = (chart.chartArea.top + chart.chartArea.bottom) / 2;
          return Interaction.modes.index(chart, { x, y, native: null, type: 'mousemove' }, { intersect: false, axis: 'x' }, true)
            .filter(item => item.index === index)
            .map(item => item.datasetIndex);
        };

        expect(past).withContext('a day with actuals and no projection').toBeGreaterThanOrEqual(0);
        expect(future).withContext('a day with a projection and no actuals').toBeGreaterThanOrEqual(0);
        expect(under(past)).withContext('series a pointer over the past day reads').toEqual([0]);
        expect(under(future)).withContext('series a pointer over the future day reads').toEqual([1]);
        expect(label({ dataset: chart.data.datasets[1], parsed: { y: null } }))
          .withContext('the label a point with no value would be given, were it ever asked for')
          .toBe('');
      } finally {
        el().remove();
      }
    });
  });

  describe('its points as a table', () => {
    const toggle = () => el().querySelector('app-chart-data-table button') as HTMLButtonElement;
    const table = () => el().querySelector('app-chart-data-table table') as HTMLTableElement | null;
    const rowHeads = () => Array.from(table()!.querySelectorAll('tbody th[scope="row"]')).map(th => th.textContent?.trim());
    const cellsOf = () =>
      Array.from(table()!.querySelectorAll('tbody tr')).map(tr =>
        Array.from(tr.querySelectorAll('td')).map(td => td.textContent?.trim())
      );
    const amount = (value: number | null) => (value === null ? '' : `USD ${value}`);

    function open(): void {
      toggle().click();
      fixture.detectChanges();
    }

    it('sits under the chart, closed, before the bucket note and the summary', () => {
      render();

      const host = el().querySelector('app-chart-data-table') as HTMLElement;
      expect(host).withContext('the disclosure is there').not.toBeNull();
      expect(host.previousElementSibling?.classList).withContext('directly under the chart').toContain('chart-container');
      expect(table()).toBeNull();
      expect(toggle().hasAttribute('aria-expanded')).withContext('the words alone say it is closed').toBeFalse();
      expect(toggle().textContent?.trim()).withContext('the words, closed').toBe('common.showAsTable');
    });

    it('says it is open in its words alone, with no aria-expanded beside them', () => {
      render();
      open();

      expect(toggle().textContent?.trim()).withContext('the words, open').toBe('common.hideTable');
      expect(toggle().hasAttribute('aria-expanded')).withContext('no second statement of the state').toBeFalse();
      expect(toggle().getAttribute('aria-controls')).withContext('the region it opened').toBeTruthy();
    });

    it('builds its rows only while the table is open: no point is formatted before it opens, or after it closes', () => {
      const end = new Date();
      component.dateRange = { start: new Date(end.getFullYear(), end.getMonth(), end.getDate() - 5), end };
      render();
      const formatter = TestBed.inject(CurrencyService) as jasmine.SpyObj<CurrencyService>;
      const child = fixture.debugElement.query(By.directive(ChartDataTableComponent)).componentInstance as ChartDataTableComponent;
      const points = (component.chartData().labels as string[]).length;

      expect(points).toBeGreaterThan(10);
      expect(child.rows()).withContext('closed, at first').toEqual([]);
      expect(formatter.formatCurrency.calls.count()).withContext("closed: the summary's figure, and no point's").toBeLessThan(points);

      open();
      expect(child.rows().length).withContext('open').toBe(points);
      expect(cellsOf().length).toBe(points);

      toggle().click();
      fixture.detectChanges();
      formatter.formatCurrency.calls.reset();
      component.currency = 'EUR';
      fixture.detectChanges();

      expect(child.rows()).withContext('closed again').toEqual([]);
      expect(formatter.formatCurrency.calls.count()).withContext('closed again, after a change that redraws every figure').toBeLessThan(points);

      open();
      expect(cellsOf().flat().filter(cell => cell).every(cell => cell!.startsWith('EUR '))).withContext('opened again, in the new currency').toBeTrue();
    });

    it("grounds the table's sticky column heads in the card's own colour, whatever the scheme", () => {
      document.body.appendChild(el());
      try {
        render();
        open();
        const card = el().querySelector('mat-card') as HTMLElement;
        const heads = Array.from(table()!.querySelectorAll<HTMLElement>('thead th'));

        expect(heads.length).toBe(3);
        expect(getComputedStyle(card).backgroundColor).withContext('the card paints a ground').not.toBe('rgba(0, 0, 0, 0)');
        for (const head of heads) {
          expect(getComputedStyle(head).position).toBe('sticky');
          expect(getComputedStyle(head).backgroundColor).toBe(getComputedStyle(card).backgroundColor);
        }
      } finally {
        el().remove();
      }
    });

    it("captions the table with the Forecast's words and heads its columns with the date and the two series", () => {
      render();
      open();

      expect(table()!.caption?.textContent?.trim()).toBe('reports.forecast');
      expect(Array.from(table()!.querySelectorAll('thead th[scope="col"]')).map(th => th.textContent?.trim()))
        .toEqual(['common.date', 'reports.forecastActualSeries', 'reports.forecastProjectedSeries']);
    });

    it("reads one row per point, headed by the axis's own date, with each series in the reader's currency and an empty cell where a series has no point", () => {
      const end = new Date();
      component.dateRange = { start: new Date(end.getFullYear(), end.getMonth(), end.getDate() - 5), end };
      render();
      open();

      const series = component.series();
      expect(rowHeads()).toEqual(component.chartData().labels as string[]);
      expect(rowHeads().length).toBe(series.bucketEnds.length);
      expect(cellsOf()).toEqual(
        series.bucketEnds.map((_, i) => [amount(series.actualCumulative[i]), amount(series.projectedCumulative[i])])
      );

      const cells = cellsOf();
      expect(cells[0][1]).withContext('a past point has no projection: its cell is empty').toBe('');
      expect(cells[cells.length - 1][0]).withContext('a future point has no actual: its cell is empty').toBe('');
      expect(cells[cells.length - 1][1]).withContext('the last projection, in the currency').toBe('USD -100');
    });

    it('rebuilds its rows when the horizon changes from 30 to 90 days', () => {
      render();
      open();
      const thirty = rowHeads().length;
      expect(thirty).toBe(component.series().bucketEnds.length);

      horizonButtons()[2].click();
      fixture.detectChanges();
      streams.forEach(stream => stream.next([occurrenceFor()]));
      fixture.detectChanges();

      expect(component.horizon()).toBe(90);
      expect(rowHeads().length).withContext('the 90-day buckets').toBe(component.series().bucketEnds.length);
      expect(rowHeads().length).toBeGreaterThan(thirty);
      expect(rowHeads()).toEqual(component.chartData().labels as string[]);
    });
  });

  it('marks the projected net as converted at today\'s rate', () => {
    render();

    expect(text('.forecast-summary')).toContain('common.atTodaysRate');
  });

  it('offers one labelled toggle per horizon, with 30 days chosen', () => {
    render();

    expect(horizonButtons().map(b => b.textContent?.trim()))
      .toEqual(['reports.forecastDays30', 'reports.forecastDays60', 'reports.forecastDays90']);
    expect(component.horizon()).toBe(30);
    expect(horizonButtons()[0].getAttribute('aria-checked')).toBe('true');
  });

  it('changes the horizon from the toggle a user clicks', () => {
    render();

    horizonButtons()[2].click();
    fixture.detectChanges();

    expect(component.horizon()).toBe(90);
    expect(horizonButtons()[2].getAttribute('aria-checked')).toBe('true');
    expect(horizonButtons()[0].getAttribute('aria-checked')).toBe('false');
  });

  it('explains a folded axis only when the days are actually bucketed', () => {
    render();
    expect(component.bucketDays()).toBe(1);
    expect(el().querySelector('.forecast-bucket-note')).toBeNull();

    foldTheAxis();

    expect(component.bucketDays()).toBeGreaterThan(1);
    expect(text('.forecast-bucket-note'))
      .toBe(`reports.forecastBucketNote:${JSON.stringify({ count: component.bucketDays() })}`);
  });

  it('rests its note, its bucket note and its rate caption in the muted token, at AA on the card, in all four palettes', () => {
    render();
    foldTheAxis();
    expect(component.bucketDays()).withContext('the axis is folded').toBeGreaterThan(1);

    for (const palette of PALETTES) {
      inPalette(palette.classes, () => {
        for (const selector of ['.forecast-note', '.forecast-bucket-note', '.rate-caption']) {
          const node = el().querySelector(selector);
          const label = `${palette.name} ${selector}`;
          expect(node ? getComputedStyle(node).opacity : null).withContext(`${label} opacity`).toBe('1');
          expectPainted(node, '--text-muted', label);
        }
      });
    }
  });

  it('sets its note, its bucket note and its rate caption in the type scale, so each grows with the text size as the summary does', () => {
    render();
    foldTheAxis();
    expect(component.bucketDays()).withContext('the axis is folded').toBeGreaterThan(1);

    const root = document.documentElement;
    const before = root.style.getPropertyValue('--app-font-scale');
    const px = (selector: string) => parseFloat(getComputedStyle(el().querySelector(selector) as HTMLElement).fontSize);
    try {
      const summaryAt: Record<string, number> = {};
      for (const scale of ['1', '1.3']) {
        root.style.setProperty('--app-font-scale', scale);
        summaryAt[scale] = px('.forecast-summary-text');
        const xs = parseFloat(tokenValue('--text-xs', 'font-size'));
        for (const selector of ['.forecast-note', '.forecast-bucket-note', '.rate-caption']) {
          expect(px(selector)).withContext(`${selector} at ${scale}, px`).toBe(xs);
        }
      }
      expect(summaryAt['1.3'] / summaryAt['1']).withContext('the summary beside them grows by the scale').toBeCloseTo(1.3, 2);
    } finally {
      if (before) root.style.setProperty('--app-font-scale', before);
      else root.style.removeProperty('--app-font-scale');
    }
  });

  it("draws its card with no border and the shadow a bare mat-card draws, in Karma's sheet order and in the app's", () => {
    @Component({ selector: 'app-bare-card-host', imports: [MatCard], template: '<mat-card></mat-card>' })
    class BareCardHost {}

    render();
    const bare = TestBed.createComponent(BareCardHost);
    bare.detectChanges();
    const host = el();
    document.body.append(host, bare.nativeElement);
    const card = el().querySelector('mat-card') as HTMLElement;
    const reference = bare.nativeElement.querySelector('mat-card') as HTMLElement;
    const read = (when: string) => {
      expect(getComputedStyle(card).borderTopWidth).withContext(`${when}, the card's top border`).toBe('0px');
      expect(getComputedStyle(card).boxShadow).withContext(`${when}, the card's shadow`).toBe(getComputedStyle(reference).boxShadow);
    };
    try {
      read("in Karma's order");
      withAppCascade(() => read("in the app's order"));
    } finally {
      bare.destroy();
      host.remove();
    }
  });

  describe('its horizon group in a 216px row, the 248px tab content at a 320px window less 16px padding a side', () => {
    const ROW_WIDTH = 216;

    for (const locale of ['en', 'ja', 'tc'] as const) {
      for (const scale of [1, 1.3] as const) {
        it(`holds the group to its row with every word whole and the checked one at weight 600, in ${locale} at text size ${scale}`, () => {
          Object.assign(TestBed.inject(TranslationService), catalogTranslationStub(locale));
          const host = el();
          document.body.appendChild(host);
          try {
            render();
            expectGroupHeldToRow({
              fixture,
              row: host.querySelector('.forecast-header') as HTMLElement,
              width: ROW_WIDTH,
              scale,
              group: host.querySelector('.horizon-toggle') as HTMLElement,
            });
          } finally {
            host.remove();
          }
        });
      }
    }
  });
});
