import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NO_ERRORS_SCHEMA, signal } from '@angular/core';
import { Timestamp } from '@angular/fire/firestore';
import { SnapshotCompareComponent } from './snapshot-compare.component';
import { CategoryService } from '../../../../core/services/category.service';
import { CurrencyService } from '../../../../core/services/currency.service';
import { TranslationService } from '../../../../core/services/translation.service';
import { InsightSnapshot } from '../../../../models';
import { createCategory } from '../../../../core/services/testing/test-data';
import {
  type TranslationStub,
  catalogTranslationStub,
  createTranslationStub,
  createLocaleFormatStub,
  provideNoMotion,
} from '../../../../core/services/testing';
import { LocaleFormatService } from '../../../../core/services/locale-format.service';

function snapshotFor(
  monthKey: string,
  expense: number,
  byCategory: { categoryId: string; total: number; count: number }[] = [],
  baseCurrency = 'USD',
): InsightSnapshot {
  return {
    id: monthKey, userId: 'u1', monthKey,
    detectorVersion: 1, schemaVersion: 1, status: 'complete',
    fingerprint: { tx: 'x:1', count: 1, timeZone: 'UTC', baseCurrency },
    totals: { income: 4000, expense, balance: 4000 - expense, count: 10 },
    byCategory,
    facts: {
      recurring: { totalMonthlyEquivalent: 50, groupCount: 2 },
    } as unknown as InsightSnapshot['facts'],
    cards: [],
    generatedAt: Timestamp.fromDate(new Date(2026, 6, 1)),
    createdAt: Timestamp.fromDate(new Date(2026, 6, 1)),
    revision: 1,
  };
}

describe('SnapshotCompareComponent', () => {
  let component: SnapshotCompareComponent;
  let fixture: ComponentFixture<SnapshotCompareComponent>;

  const snapshot = snapshotFor;

  function build(snapshots: InsightSnapshot[]): void {
    fixture = TestBed.createComponent(SnapshotCompareComponent);
    fixture.componentRef.setInput('snapshots', snapshots);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [SnapshotCompareComponent],
      providers: [
        {
          provide: CategoryService,
          useValue: {
            categories: signal([
              createCategory({ id: 'food', name: 'categoryNames.groceries' }),
            ]),
          },
        },
        {
          provide: TranslationService,
          useValue: { t: (key: string) => key, getIntlLocale: () => 'en-US' },
        },
      ],
      schemas: [NO_ERRORS_SCHEMA],
    })
      .overrideComponent(SnapshotCompareComponent, { set: { template: '<div></div>' } })
      .compileComponents();
  });

  describe('availability', () => {
    it('needs two months', () => {
      build([snapshot('2026-06', 100)]);
      expect(component.canCompare()).toBeFalse();
    });

    it('is available with two', () => {
      build([snapshot('2026-06', 118), snapshot('2026-05', 100)]);
      expect(component.canCompare()).toBeTrue();
    });
  });

  describe('defaults', () => {
    it('starts on the two most recent months, older on the left', () => {
      build([snapshot('2026-06', 118), snapshot('2026-05', 100), snapshot('2026-04', 90)]);
      expect(component.selectedFrom()).toBe('2026-05');
      expect(component.selectedTo()).toBe('2026-06');
    });

    it('honours an explicit pick', () => {
      build([snapshot('2026-06', 118), snapshot('2026-05', 100), snapshot('2026-04', 90)]);
      component.onFromChange('2026-04');
      expect(component.selectedFrom()).toBe('2026-04');
      expect(component.selectedTo()).toBe('2026-06');
    });
  });

  describe('comparison', () => {
    it('reports the spending change', () => {
      build([snapshot('2026-06', 118), snapshot('2026-05', 100)]);
      expect(component.comparison()?.expenseChange).toBe(18);
      expect(component.comparison()?.expenseChangeRatio).toBe(0.18);
      expect(component.refusal()).toBeNull();
    });

    it('splits categories into changed and unchanged', () => {
      build([
        snapshot('2026-06', 200, [
          { categoryId: 'food', total: 118, count: 6 },
          { categoryId: 'transport', total: 101, count: 3 },
        ]),
        snapshot('2026-05', 200, [
          { categoryId: 'food', total: 100, count: 5 },
          { categoryId: 'transport', total: 100, count: 3 },
        ]),
      ]);
      expect(component.changed().map(entry => entry.categoryId)).toEqual(['food']);
      expect(component.unchanged().map(entry => entry.categoryId)).toEqual(['transport']);
    });

    it('refuses across base currencies rather than subtracting them', () => {
      build([
        snapshot('2026-06', 118, [], 'JPY'),
        snapshot('2026-05', 100, [], 'USD'),
      ]);
      expect(component.comparison()).toBeNull();
      expect(component.refusal()).toBe('insights.compareCurrencyMismatch');
    });

    it('refuses to compare a month with itself', () => {
      build([snapshot('2026-06', 118), snapshot('2026-05', 100)]);
      component.onFromChange('2026-06');
      expect(component.refusal()).toBe('insights.compareSameMonth');
    });
  });

  it('resolves a category id to its localised name', () => {
    build([snapshot('2026-06', 118), snapshot('2026-05', 100)]);
    expect(component.categoryName('food')).toBe('categoryNames.groceries');
    expect(component.categoryName('unknown')).toBe('common.unknownCategory');
  });

  it('formats a month key for display', () => {
    build([snapshot('2026-06', 118), snapshot('2026-05', 100)]);
    expect(component.monthLabel('2026-06')).toContain('2026');
    expect(component.monthLabel('bad')).toBe('bad');
  });
});

describe('SnapshotCompareComponent, through its own template', () => {
  let fixture: ComponentFixture<SnapshotCompareComponent>;
  let component: SnapshotCompareComponent;
  let translation: TranslationStub & { getIntlLocale: () => string };

  function render(snapshots: InsightSnapshot[]): void {
    fixture.componentRef.setInput('snapshots', snapshots);
    fixture.detectChanges();
  }

  const el = () => fixture.nativeElement as HTMLElement;
  const text = (selector: string) => el().querySelector(selector)?.textContent?.trim() ?? null;
  const headline = (index: number) =>
    (Array.from(el().querySelectorAll('.headline')) as HTMLElement[])[index];

  /**
   * MatSelect renders its panel into the CDK overlay, outside the fixture, so
   * a case that opened one closes it again — otherwise the next case finds a
   * stray listbox in the document.
   */
  function openSelect(index: number): HTMLElement {
    const trigger = (Array.from(el().querySelectorAll('mat-select')) as HTMLElement[])[index];
    (trigger.querySelector('.mat-mdc-select-trigger') as HTMLElement).click();
    fixture.detectChanges();
    return document.querySelector('.mat-mdc-select-panel') as HTMLElement;
  }

  afterEach(() => {
    document.querySelectorAll('.cdk-overlay-container').forEach(node => node.remove());
  });

  beforeEach(async () => {
    translation = { ...createTranslationStub(), getIntlLocale: () => 'en-US' };
    await TestBed.configureTestingModule({
      imports: [SnapshotCompareComponent],
      providers: [
        {
          provide: CategoryService,
          useValue: {
            categories: signal([
              createCategory({ id: 'food', name: 'categoryNames.groceries' }),
              createCategory({ id: 'transport', name: 'categoryNames.transport' }),
            ]),
          },
        },
        {
          provide: CurrencyService,
          useValue: { formatCurrency: (a: number, c: string) => `${c} ${a.toFixed(2)}` },
        },
        {
          provide: TranslationService,
          useValue: translation,
        },
        { provide: LocaleFormatService, useValue: createLocaleFormatStub() },
        provideNoMotion(),
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(SnapshotCompareComponent);
    component = fixture.componentInstance;
  });

  it('renders nothing at all with fewer than two stored months', () => {
    render([snapshotFor('2026-06', 1000)]);

    expect(el().querySelector('.compare')).toBeNull();
    expect(el().textContent?.trim()).toBe('');
  });

  it('labels both pickers and offers every stored month in each', () => {
    render([snapshotFor('2026-06', 1200), snapshotFor('2026-05', 1000)]);

    expect(
      Array.from(el().querySelectorAll('mat-label')).map(n => n.textContent?.trim())
    ).toEqual(['insights.compareFrom', 'insights.compareTo']);

    const panel = openSelect(0);
    expect(Array.from(panel.querySelectorAll('mat-option')).map(o => o.textContent?.trim()))
      .toEqual(['June 2026', 'May 2026']);
  });

  it('re-compares when the "from" side is picked through its own select', () => {
    render([
      snapshotFor('2026-06', 1200),
      snapshotFor('2026-05', 1000),
      snapshotFor('2026-04', 400),
    ]);
    const before = component.selectedFrom();

    const panel = openSelect(0);
    (Array.from(panel.querySelectorAll('mat-option')) as HTMLElement[])[2].click();
    fixture.detectChanges();

    expect(component.selectedFrom()).toBe('2026-04');
    expect(component.selectedFrom()).not.toBe(before);
  });

  it('shows the two headline figures, signed up or down', () => {
    render([snapshotFor('2026-06', 1200), snapshotFor('2026-05', 1000)]);

    expect(headline(0).querySelector('.headline-label')?.textContent?.trim())
      .toBe('insights.compareSpending');
    const spending = headline(0).querySelector('.headline-value') as HTMLElement;
    expect(spending.textContent).toContain('USD 200.00');
    expect(spending.classList).toContain('up');
    expect(spending.classList).not.toContain('down');

    expect(headline(1).querySelector('.headline-label')?.textContent?.trim())
      .toBe('insights.compareRecurring');
  });

  it('marks a fall as down rather than up', () => {
    render([snapshotFor('2026-06', 800), snapshotFor('2026-05', 1000)]);

    const spending = headline(0).querySelector('.headline-value') as HTMLElement;
    expect(spending.textContent).toContain('USD -200.00');
    expect(spending.classList).toContain('down');
    expect(spending.classList).not.toContain('up');
  });

  it('lists the categories that moved, by name, with their own direction', () => {
    render([
      snapshotFor('2026-06', 1200, [{ categoryId: 'food', total: 500, count: 5 }]),
      snapshotFor('2026-05', 1000, [{ categoryId: 'food', total: 300, count: 3 }]),
    ]);

    const rows = Array.from(el().querySelectorAll('.change-row')) as HTMLElement[];
    expect(rows.length).toBe(1);
    expect(rows[0].querySelector('.change-name')?.textContent?.trim()).toBe('categoryNames.groceries');
    expect(rows[0].querySelector('.change-amount')?.classList).toContain('up');
    expect(rows[0].querySelector('.change-amount')?.textContent).toContain('USD 200.00');
  });

  it('names a moved category the catalog lacks in the reader\'s language, not by its id', () => {
    render([
      snapshotFor('2026-06', 1200, [{ categoryId: 'gone', total: 500, count: 5 }]),
      snapshotFor('2026-05', 1000, [{ categoryId: 'gone', total: 300, count: 3 }]),
    ]);

    const rows = Array.from(el().querySelectorAll('.change-row')) as HTMLElement[];
    expect(rows.length).toBe(1);
    expect(rows[0].querySelector('.change-name')?.textContent?.trim()).toBe('common.unknownCategory');
  });

  it('says which categories held steady rather than leaving it an absence', () => {
    render([
      snapshotFor('2026-06', 1000, [{ categoryId: 'food', total: 300, count: 3 }]),
      snapshotFor('2026-05', 1000, [{ categoryId: 'food', total: 300, count: 3 }]),
    ]);

    expect(text('.unchanged-line')).toContain('insights.compareUnchanged');
    expect(text('.unchanged-line')).toContain('categoryNames.groceries');
    expect(el().querySelector('.change-list')).toBeNull();
  });

  const unchangedLine = {
    en: 'Groceries, Transportation',
    ja: '食料品、交通',
    tc: '雜貨、交通',
  } as const;
  for (const locale of ['en', 'ja', 'tc'] as const) {
    it(`separates the categories that held steady as ${locale} writes a list, with no ASCII comma in ja or tc`, () => {
      Object.assign(translation, catalogTranslationStub(locale));
      render([
        snapshotFor('2026-06', 1000, [
          { categoryId: 'food', total: 300, count: 3 },
          { categoryId: 'transport', total: 100, count: 1 },
        ]),
        snapshotFor('2026-05', 1000, [
          { categoryId: 'food', total: 300, count: 3 },
          { categoryId: 'transport', total: 100, count: 1 },
        ]),
      ]);

      const names = Array.from(el().querySelectorAll('.unchanged-line span')).map(span => span.textContent ?? '');
      expect(names.join('')).toBe(unchangedLine[locale]);
      if (locale !== 'en') expect(text('.unchanged-line')).not.toContain(',');
    });
  }

  it('shows the refusal instead of a comparison when the two sides are not comparable', () => {
    render([
      snapshotFor('2026-06', 1200, [], 'USD'),
      snapshotFor('2026-05', 1000, [], 'JPY'),
    ]);

    expect(component.refusal()).not.toBeNull();
    expect(text('.compare-refusal')).toBe(component.refusal());
    expect(el().querySelector('.headline-row')).toBeNull();
  });

  describe('its two pickers at a row width', () => {
    const FACE = "Verdana, 'DejaVu Sans', sans-serif";

    /**
     * Renders two months at a row `width` and reads where each part stands.
     * The pickers' row is 237px wide at a 375px window and 182 at 320, inside
     * the tab's, the card's and the panel's paddings; 600 stands for a tablet.
     * The face is pinned as docs/testing.md *Karma serves no fonts* says.
     */
    function layOut(width: number): { row: DOMRect; from: DOMRect; arrow: DOMRect; to: DOMRect; turn: string } {
      const host = el();
      host.style.display = 'block';
      host.style.width = `${width}px`;
      host.style.fontFamily = FACE;
      for (const token of ['--mat-sys-body-large-font', '--mat-sys-body-small-font', '--mat-sys-label-large-font']) {
        host.style.setProperty(token, FACE);
      }
      render([snapshotFor('2026-10', 1200), snapshotFor('2026-09', 1000)]);
      const pickers = Array.from(host.querySelectorAll('.picker')) as HTMLElement[];
      const arrow = host.querySelector('.compare-arrow') as HTMLElement;
      return {
        row: (host.querySelector('.compare-pickers') as HTMLElement).getBoundingClientRect(),
        from: pickers[0].getBoundingClientRect(),
        arrow: arrow.getBoundingClientRect(),
        to: pickers[1].getBoundingClientRect(),
        turn: getComputedStyle(arrow).transform,
      };
    }

    for (const width of [237, 182]) {
      it(`stacks From over To at ${width}px, each the row's width, with the arrow between them pointing down`, () => {
        const { row, from, arrow, to, turn } = layOut(width);

        expect(Math.round(from.width)).withContext('From fills the row').toBe(Math.round(row.width));
        expect(Math.round(to.width)).withContext('To fills the row').toBe(Math.round(row.width));
        expect(to.top).withContext('To stands below From').toBeGreaterThanOrEqual(from.bottom);
        expect(arrow.top).withContext('the arrow starts below From').toBeGreaterThanOrEqual(from.bottom);
        expect(arrow.bottom).withContext('and ends above To').toBeLessThanOrEqual(to.top);
        expect(Math.round(arrow.left + arrow.width / 2))
          .withContext("the arrow stands on the row's centre line")
          .toBe(Math.round(row.left + row.width / 2));
        expect(turn).withContext('the arrow turned a quarter, so it points at To').toBe('matrix(0, 1, -1, 0, 0, 0)');
      });
    }

    it('keeps From, the arrow and To on one line at 600px, the arrow pointing from one to the other', () => {
      const { from, arrow, to, turn } = layOut(600);

      expect(Math.round(to.top)).withContext('To beside From').toBe(Math.round(from.top));
      expect(arrow.left).withContext('the arrow after From').toBeGreaterThanOrEqual(from.right);
      expect(arrow.right).withContext('and before To').toBeLessThanOrEqual(to.left);
      expect(turn).withContext('the arrow unturned').toBe('none');
    });
  });
});
