import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Component, signal } from '@angular/core';
import { By } from '@angular/platform-browser';
import { Router } from '@angular/router';

import { WeeklyRecapComponent } from './weekly-recap.component';
import { AmountDisplayComponent } from '../../../shared/components/amount-display/amount-display.component';
import { RecapStatus, WeeklyRecapService } from '../../../core/services/weekly-recap.service';
import { AnnouncerService } from '../../../core/services/announcer.service';
import { CategoryHelperService } from '../../../core/services/category-helper.service';
import { CurrencyService } from '../../../core/services/currency.service';
import { LocaleFormatService } from '../../../core/services/locale-format.service';
import { PendingFiltersService } from '../../../core/services/pending-filters.service';
import { ReminderService } from '../../../core/services/reminder.service';
import { TranslationService } from '../../../core/services/translation.service';
import { RecapFigures } from '../../../core/utils/weekly-recap.utils';
import { DateWindow, addDays } from '../../../core/utils/transaction-date.utils';
import { BudgetAlert, Category, RecurringOccurrence } from '../../../models';
import {
  accessibleName,
  catalogTranslator,
  expectEdgeFirmInHighContrast,
  headingOutline,
  paintedBackground,
  paintedColor,
  provideNoMotion,
  ratio,
  tokenValue,
  withTheme,
} from '../../../core/services/testing';

/** The week the stubbed service always claims to be recapping. */
const WINDOW: DateWindow = {
  start: new Date(2026, 7, 24),
  end: new Date(2026, 7, 30, 23, 59, 59, 999),
};

function figures(overrides: Partial<RecapFigures> = {}): RecapFigures {
  return {
    spend: 320,
    income: 1000,
    count: 12,
    previousSpend: 400,
    spendDelta: -0.2,
    topCategories: [],
    ...overrides,
  };
}

function alert(overrides: Partial<BudgetAlert> = {}): BudgetAlert {
  return {
    budgetId: 'b1',
    budgetName: 'Groceries',
    percentUsed: 120,
    remaining: 0,
    severity: 'exceeded',
    ...overrides,
  };
}

function occurrence(overrides: Partial<RecurringOccurrence> = {}): RecurringOccurrence {
  return {
    recurringId: 'r1',
    name: 'Rent',
    type: 'expense',
    amount: 100,
    currency: 'USD',
    categoryId: 'housing',
    date: addDays(new Date(), 2),
    ...overrides,
  };
}

/**
 * The recap on a page of its own: a heading out of the Tab order, a control
 * before the recap, and after it, when `followed` holds, text and then a
 * control inside a section.
 */
@Component({
  standalone: true,
  imports: [WeeklyRecapComponent],
  template: `
    <div class="page">
      <h1 class="page-title" tabindex="-1">Page</h1>
      <button type="button" class="elsewhere">Elsewhere</button>
      <app-weekly-recap [alerts]="[]" [upcoming]="[]" baseCurrency="USD" [categories]="categories" />
      @if (followed()) {
        <section>
          <p>Text</p>
          <div tabindex="-1">Out of the order</div>
          <button type="button" class="next">Next</button>
        </section>
      }
    </div>
  `,
})
class RecapOnAPageComponent {
  readonly followed = signal(true);
  readonly categories = new Map<string, Category>();
}

describe('WeeklyRecapComponent', () => {
  let fixture: ComponentFixture<WeeklyRecapComponent>;
  let component: WeeklyRecapComponent;
  let recap: {
    window: ReturnType<typeof signal<DateWindow>>;
    weekKey: ReturnType<typeof signal<string>>;
    figures: ReturnType<typeof signal<RecapFigures | null>>;
    status: ReturnType<typeof signal<RecapStatus>>;
    narrative: ReturnType<typeof signal<string>>;
    narrativeStatus: ReturnType<typeof signal<RecapStatus>>;
    visible: ReturnType<typeof signal<boolean>>;
    load: jasmine.Spy;
    dismiss: jasmine.Spy;
  };
  let currency: jasmine.SpyObj<CurrencyService>;
  let localeFormat: jasmine.SpyObj<LocaleFormatService>;
  let announcer: jasmine.SpyObj<AnnouncerService>;
  let translation: jasmine.SpyObj<TranslationService>;
  let pendingFilters: jasmine.SpyObj<PendingFiltersService>;
  let reminders: jasmine.SpyObj<ReminderService>;
  let router: jasmine.SpyObj<Router>;

  /** The params a translated key was last asked for, or null if never. */
  function paramsFor(key: string): Record<string, string | number> | null {
    const calls = translation.t.calls.all().filter(call => call.args[0] === key);
    return calls.length === 0 ? null : (calls[calls.length - 1].args[1] ?? {});
  }

  function text(selector: string): string {
    return (fixture.nativeElement as HTMLElement).querySelector(selector)?.textContent?.trim() ?? '';
  }

  /** The bills line's amount, as the card bound it. */
  function billsAmount(): AmountDisplayComponent {
    return fixture.debugElement.query(By.css('.recap-bills app-amount-display'))
      .componentInstance as AmountDisplayComponent;
  }

  function render(
    options: { alerts?: BudgetAlert[]; upcoming?: RecurringOccurrence[]; baseCurrency?: string } = {}
  ): void {
    fixture.componentRef.setInput('alerts', options.alerts ?? []);
    fixture.componentRef.setInput('upcoming', options.upcoming ?? []);
    fixture.componentRef.setInput('baseCurrency', options.baseCurrency ?? 'USD');
    fixture.componentRef.setInput(
      'categories',
      new Map<string, Category>([['food', { id: 'food', name: 'categoryNames.food' } as Category]])
    );
    fixture.detectChanges();
  }

  beforeEach(async () => {
    recap = {
      window: signal<DateWindow>(WINDOW),
      weekKey: signal('2026-08-24'),
      figures: signal<RecapFigures | null>(figures()),
      status: signal<RecapStatus>('ready'),
      narrative: signal(''),
      narrativeStatus: signal<RecapStatus>('idle'),
      visible: signal(true),
      load: jasmine.createSpy('load').and.returnValue(Promise.resolve()),
      dismiss: jasmine.createSpy('dismiss'),
    };

    currency = jasmine.createSpyObj('CurrencyService', ['formatCurrency', 'convert']);
    currency.formatCurrency.and.callFake((amount: number, code: string) => `${code} ${amount}`);
    currency.convert.and.callFake((amount: number) => amount * 2);

    localeFormat = jasmine.createSpyObj('LocaleFormatService', ['formatRange']);
    localeFormat.formatRange.and.returnValue('24 – 30 Aug 2026');

    const categoryHelper = jasmine.createSpyObj('CategoryHelperService', ['getCategoryName']);
    categoryHelper.getCategoryName.and.callFake((id: string) => `name:${id}`);

    announcer = jasmine.createSpyObj('AnnouncerService', ['announce']);
    translation = jasmine.createSpyObj('TranslationService', ['t']);
    translation.t.and.callFake((key: string) => key);
    pendingFilters = jasmine.createSpyObj('PendingFiltersService', ['apply']);
    reminders = jasmine.createSpyObj<ReminderService>('ReminderService', ['sweep']);
    reminders.sweep.and.resolveTo();
    router = jasmine.createSpyObj('Router', ['navigate']);

    await TestBed.configureTestingModule({
      imports: [WeeklyRecapComponent],
      providers: [
        { provide: WeeklyRecapService, useValue: recap },
        { provide: CurrencyService, useValue: currency },
        { provide: CategoryHelperService, useValue: categoryHelper },
        { provide: AnnouncerService, useValue: announcer },
        { provide: TranslationService, useValue: translation },
        { provide: PendingFiltersService, useValue: pendingFilters },
        { provide: ReminderService, useValue: reminders },
        { provide: Router, useValue: router },
        { provide: LocaleFormatService, useValue: localeFormat },
        provideNoMotion(),
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(WeeklyRecapComponent);
    component = fixture.componentInstance;
  });

  it('asks the service to compose the week once, on init', () => {
    render();
    fixture.detectChanges();

    expect(recap.load).toHaveBeenCalledTimes(1);
  });

  it('renders nothing while the service says the card is not visible', () => {
    recap.visible.set(false);
    render();

    expect(text('.recap-card')).toBe('');
    expect(recap.load)
      .withContext("asked though hidden: the gate is the service's and needs the composition, so a card that never loads never shows")
      .toHaveBeenCalled();
  });

  it('titles the card one level under the page', () => {
    render();

    const outline = headingOutline(fixture.nativeElement);
    expect(outline).toEqual(['h2 recap.title']);
  });

  it('heads the card with the recapped week and the spend', () => {
    render();

    expect(text('.recap-range')).toBe('24 – 30 Aug 2026');
    expect(localeFormat.formatRange).toHaveBeenCalledWith(WINDOW.start, WINDOW.end, 'medium');
    expect(text('.recap-spend')).toContain('USD 320');
  });

  it('names the direction and the size of the change against the week before', () => {
    recap.figures.set(figures({ spendDelta: 0.125 }));
    render();

    expect(text('.recap-delta')).toBe('recap.upVsLastWeek');
    expect(paramsFor('recap.upVsLastWeek')).toEqual({ percent: 13 });
  });

  it('reads a fall as a fall, with an unsigned percentage', () => {
    recap.figures.set(figures({ spendDelta: -0.2 }));
    render();

    expect(text('.recap-delta')).toBe('recap.downVsLastWeek');
    expect(paramsFor('recap.downVsLastWeek')).toEqual({ percent: 20 });
  });

  it('calls a change that rounds away flat rather than a rise of nothing', () => {
    recap.figures.set(figures({ spendDelta: 0.002 }));
    render();

    expect(text('.recap-delta')).toBe('recap.flat');
  });

  it('says there is nothing to compare against when the week before was empty', () => {
    recap.figures.set(figures({ spendDelta: null }));
    render();

    expect(text('.recap-delta')).toBe('recap.noComparison');
  });

  it('names the leading categories and what each cost', () => {
    recap.figures.set(
      figures({
        topCategories: [
          { categoryId: 'food', total: 120, count: 4, share: 0.38 },
          { categoryId: 'transport', total: 60, count: 2, share: 0.19 },
        ],
      })
    );
    render();

    const chips = (fixture.nativeElement as HTMLElement).querySelectorAll('.recap-category');
    expect(chips.length).toBe(2);
    expect(chips[0].textContent).toContain('name:food');
    expect(chips[0].textContent).toContain('USD 120');
    expect(chips[1].textContent).toContain('name:transport');
  });

  it('counts the budgets over their thresholds without naming any of them', () => {
    render({ alerts: [alert({ budgetId: 'b1' }), alert({ budgetId: 'b2', severity: 'warning' })] });

    expect(text('.recap-budgets')).toBe('recap.budgetsOver');
    expect(paramsFor('recap.budgetsOver')).toEqual({ count: 2 });
    expect((fixture.nativeElement as HTMLElement).textContent).not.toContain('Groceries');
  });

  it('says the budgets are on track when none has crossed a threshold', () => {
    render({ alerts: [] });

    expect(text('.recap-budgets')).toBe('recap.budgetsOnTrack');
  });

  it('leaves the budgets line out while the budgets are not read, and brings it back once they are', () => {
    render({ alerts: [] });
    expect(text('.recap-budgets')).withContext('before the read failed').toBe('recap.budgetsOnTrack');

    fixture.componentRef.setInput('budgetsNotRead', true);
    fixture.detectChanges();

    expect((fixture.nativeElement as HTMLElement).querySelector('.recap-budgets')).withContext('the budgets line').toBeNull();
    expect((fixture.nativeElement as HTMLElement).textContent).withContext('the card').not.toContain('recap.budgetsOnTrack');
    expect((fixture.nativeElement as HTMLElement).querySelector('.recap-bills')).withContext('the bills line').not.toBeNull();

    fixture.componentRef.setInput('budgetsNotRead', false);
    fixture.detectChanges();

    expect(text('.recap-budgets')).withContext('once the read answered').toBe('recap.budgetsOnTrack');
  });

  it('leaves the bills line out while the bills are not read, and brings it back once they are', () => {
    render({ upcoming: [] });
    expect(text('.recap-bills .fact-text')).withContext('before the read failed').toBe('recap.billsDue');

    fixture.componentRef.setInput('billsNotRead', true);
    fixture.detectChanges();

    expect((fixture.nativeElement as HTMLElement).querySelector('.recap-bills')).withContext('the bills line').toBeNull();
    expect((fixture.nativeElement as HTMLElement).textContent).withContext('the card').not.toContain('recap.billsDue');
    expect((fixture.nativeElement as HTMLElement).querySelector('.recap-budgets')).withContext('the budgets line').not.toBeNull();

    fixture.componentRef.setInput('billsNotRead', false);
    fixture.detectChanges();

    expect(text('.recap-bills .fact-text')).withContext('once the read answered').toBe('recap.billsDue');
  });

  it('counts the week ahead of bills and converts their net', () => {
    render({
      upcoming: [
        occurrence({ recurringId: 'r1', amount: 100 }),
        occurrence({ recurringId: 'r2', amount: 40, type: 'income', date: addDays(new Date(), 6) }),
      ],
    });

    expect(paramsFor('recap.billsDue')).toEqual({ count: 2 });
    expect(component.billsDueNet()).toBe(-120);
    expect(text('.recap-bills')).toContain('USD 120');
    expect(text('.recap-bills'))
      .withContext("the sign [showSign] writes, which the magnitude alone would pass without")
      .toContain('-');
  });

  it('marks a bills week that nets to income with a plus sign', () => {
    render({ upcoming: [occurrence({ recurringId: 'r1', amount: 20, type: 'income' })] });

    expect(component.billsDueNet()).toBe(40);
    expect(text('.recap-bills')).toContain('+');
  });

  it('leaves an empty week of bills in the neutral tone, unsigned', () => {
    render({ upcoming: [] });

    expect(billsAmount().type()).toBe('neutral');
    expect(text('.recap-bills')).not.toContain('+');
  });

  it('snaps a sub-yen net to an unsigned neutral zero', () => {
    render({
      upcoming: [occurrence({ recurringId: 'r1', amount: 0.2, currency: 'JPY', type: 'income' })],
      baseCurrency: 'JPY',
    });

    expect(component.billsDueNet()).toBe(0.4);
    expect(billsAmount().type()).toBe('neutral');
    expect(billsAmount().amount()).toBe(0);
    expect(text('.recap-bills')).not.toContain('+');
  });

  it('marks the bills-due net as converted at today\'s rate', () => {
    render({ upcoming: [occurrence({ recurringId: 'r1', amount: 100 })] });

    expect(text('.recap-bills')).toContain('common.atTodaysRate');
  });

  it('leaves occurrences outside the coming week to the upcoming-bills card', () => {
    render({
      upcoming: [
        occurrence({ recurringId: 'overdue', date: addDays(new Date(), -1) }),
        occurrence({ recurringId: 'due', date: addDays(new Date(), 3) }),
        occurrence({ recurringId: 'later', date: addDays(new Date(), 7) }),
      ],
    });

    expect(component.billsDue().map(bill => bill.recurringId)).toEqual(['due']);
  });

  it('stands a placeholder in for the narrative while one is being written', () => {
    recap.narrativeStatus.set('loading');
    render();

    expect(text('.recap-narrative')).toBe('recap.narrativeLoading');
  });

  it('shows the narrative once it lands', () => {
    recap.narrative.set('You spent less than the week before.');
    recap.narrativeStatus.set('ready');
    render();

    expect(text('.recap-narrative')).toBe('You spent less than the week before.');
  });

  it('says so quietly when the narrative could not be written', () => {
    recap.narrativeStatus.set('failed');
    render();

    expect(text('.recap-narrative')).toBe('recap.narrativeUnavailable');
  });

  it('leaves the narrative out entirely when there is none to show', () => {
    recap.narrativeStatus.set('idle');
    render();

    expect(text('.recap-narrative')).toBe('');
  });

  it('labels the card as a region naming the recap title, not a live region', () => {
    render();

    const root = fixture.nativeElement as HTMLElement;
    const card = root.querySelector('.recap-card');
    const title = root.querySelector('.card-title');

    expect(card?.getAttribute('role')).toBe('region');
    expect(title?.id).toBeTruthy();
    expect(card?.getAttribute('aria-labelledby')).toBe(title?.id);
    expect(card?.querySelector('[role="status"]')).toBeNull();
    expect(card?.querySelector('[aria-live]')).toBeNull();
  });

  it('lets the region take focus from script, and not from Tab', () => {
    render();
    const root = fixture.nativeElement as HTMLElement;
    document.body.appendChild(root);
    try {
      const card = root.querySelector('[role="region"]') as HTMLElement;

      expect(card.getAttribute('tabindex')).toBe('-1');
      card.focus();
      expect(document.activeElement).toBe(card);
    } finally {
      root.remove();
    }
  });

  it('announces the card once per appearance, not once per repaint', () => {
    render();
    fixture.detectChanges();

    fixture.componentRef.setInput('baseCurrency', 'JPY');
    recap.figures.set(figures());
    fixture.detectChanges();

    expect(announcer.announce)
      .withContext('the preference landing after the first paint and the composition re-published each re-run the effect, and neither is a second sighting')
      .toHaveBeenCalledTimes(1);
    expect(announcer.announce).toHaveBeenCalledWith('recap.announcement');
  });

  it('hands the recapped week to the transactions page as live filters', () => {
    render();
    (fixture.nativeElement as HTMLElement)
      .querySelector<HTMLButtonElement>('.recap-see-transactions')
      ?.click();

    expect(pendingFilters.apply).toHaveBeenCalledWith({
      startDate: WINDOW.start,
      endDate: WINDOW.end,
    });
    expect(router.navigate).toHaveBeenCalledWith(['/transactions']);
  });

  it('puts this week away on this device when dismissed', () => {
    render();
    (fixture.nativeElement as HTMLElement)
      .querySelector<HTMLButtonElement>('.recap-dismiss')
      ?.click();

    expect(recap.dismiss).toHaveBeenCalledTimes(1);
  });

  it('sweeps after the dismissal, so a nudge already booked for the week is retired', () => {
    render();
    (fixture.nativeElement as HTMLElement)
      .querySelector<HTMLButtonElement>('.recap-dismiss')
      ?.click();

    expect(reminders.sweep).toHaveBeenCalledTimes(1);
    expect(recap.dismiss)
      .withContext('the sweep reads the dismissed week back out of storage, so one run before the write would re-book what it retires')
      .toHaveBeenCalledBefore(reminders.sweep);
  });

  describe('where focus goes once the dismissal has taken the card away', () => {
    let host: ComponentFixture<RecapOnAPageComponent>;

    const page = () => host.nativeElement as HTMLElement;
    const dismissal = () => page().querySelector<HTMLButtonElement>('.recap-dismiss');

    function mount(followed: boolean): void {
      recap.dismiss.and.callFake(() => recap.visible.set(false));
      host = TestBed.createComponent(RecapOnAPageComponent);
      host.componentInstance.followed.set(followed);
      host.detectChanges();
      document.body.appendChild(page());
    }

    function pressDismissal(): void {
      dismissal()?.click();
      host.detectChanges();
      TestBed.tick();
    }

    afterEach(() => page().remove());

    it('goes to the first Tab stop after the recap, past text and a heading taken out of the order', () => {
      mount(true);
      dismissal()?.focus();
      expect(document.activeElement).withContext('precondition: focus on the dismissal').toBe(dismissal());

      pressDismissal();

      expect(dismissal()).withContext('the card has gone').toBeNull();
      expect(document.activeElement).toBe(page().querySelector('.next'));
    });

    it("goes to the page's heading when nothing after the recap takes a Tab", () => {
      mount(false);
      dismissal()?.focus();

      pressDismissal();

      expect(document.activeElement).toBe(page().querySelector('h1.page-title'));
    });

    it('leaves focus the reader holds elsewhere where it is', () => {
      mount(true);
      const elsewhere = page().querySelector<HTMLButtonElement>('.elsewhere');
      elsewhere?.focus();

      pressDismissal();

      expect(document.activeElement).toBe(elsewhere);
    });
  });

  describe('the dismissal, in the words a reader sees', () => {
    for (const locale of ['en', 'ja', 'tc'] as const) {
      it(`names the dismissal by the week it puts away, apart from the budget alert's, in ${locale}`, () => {
        const say = catalogTranslator(locale);
        const words = (key: string): string => {
          const text = say(key);
          expect(text).withContext(`${locale} holds ${key}`).not.toBe(key);
          return text;
        };
        translation.t.and.callFake(say);
        render();

        const dismissal = (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('.recap-dismiss');
        expect(dismissal).withContext("the recap's dismissal").toBeTruthy();
        if (!dismissal) return;
        const name = accessibleName(dismissal);
        expect(name).withContext("the catalog's words for recap.dismiss").toBe(words('recap.dismiss'));
        expect(name)
          .withContext("the budget alert's dismissal, which the dashboard shows beside it, reads budget.dismissAlert")
          .not.toBe(words('budget.dismissAlert'));
      });
    }
  });

  describe('colours', () => {
    function expectLines(lines: readonly (readonly [string, string, string])[]): void {
      for (const theme of ['light', 'dark'] as const) {
        withTheme(theme, () => {
          for (const [label, selector, token] of lines) {
            const el = (fixture.nativeElement as HTMLElement).querySelector(selector) as HTMLElement;
            expect(el).withContext(label).toBeTruthy();
            expect(ratio(paintedColor(el), paintedBackground(el)))
              .withContext(`${theme} ${label} on what it sits on`)
              .toBeGreaterThanOrEqual(4.5);
            expect(getComputedStyle(el).color)
              .withContext(`${theme} ${label}`)
              .toBe(tokenValue(token));
          }
        });
      }
    }

    it('paints every line in its text token, at AA or better, in both themes', () => {
      recap.figures.set(
        figures({
          spendDelta: null,
          topCategories: [{ categoryId: 'food', total: 120, count: 4, share: 0.38 }],
        })
      );
      recap.narrative.set('You spent less than the week before.');
      recap.narrativeStatus.set('ready');
      render({ upcoming: [occurrence({ recurringId: 'r1', amount: 100 })] });

      expectLines([
        ['title', '.card-title', '--text-primary'],
        ['range', '.recap-range', '--text-muted'],
        ['dismiss icon', '.recap-dismiss mat-icon', '--text-muted'],
        ['spend label', '.spend-label', '--text-secondary'],
        ['neutral delta on its chip', '.recap-delta', '--text-secondary'],
        ['section label', '.section-label', '--text-muted'],
        ['category name on its chip', '.chip-name', '--text-secondary'],
        ['budgets fact', '.recap-budgets', '--text-secondary'],
        ['bills fact', '.recap-bills .fact-text', '--text-secondary'],
        ['rate caption', '.rate-caption', '--text-muted'],
        ['narrative', '.recap-narrative', '--text-secondary'],
      ]);
    });

    it('paints a pending narrative in the muted text, at AA or better, in both themes', () => {
      recap.narrativeStatus.set('loading');
      render();

      expectLines([['quiet narrative', '.recap-narrative', '--text-muted']]);
    });

    it('paints See transactions in the accent, at AA or better on the card, in both themes', () => {
      render();

      expectLines([['see transactions', '.recap-see-transactions .mdc-button__label', '--color-accent']]);
    });
  });

  describe('the footer divider', () => {
    it('is the border token: 3:1 on the card in both high-contrast palettes, as it was in light and dark', () => {
      render();

      const footer = (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>('.card-footer');
      expect(footer).withContext('the footer').not.toBeNull();
      expectEdgeFirmInHighContrast(footer!, 'border-block-start-color', 'the footer divider');
    });
  });
});
