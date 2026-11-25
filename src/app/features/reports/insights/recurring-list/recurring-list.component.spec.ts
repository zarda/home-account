import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { NO_ERRORS_SCHEMA, signal } from '@angular/core';
import { of } from 'rxjs';
import { MatDialog } from '@angular/material/dialog';

import { RecurringListComponent } from './recurring-list.component';
import { CategoryService } from '../../../../core/services/category.service';
import { CurrencyService } from '../../../../core/services/currency.service';
import { INTL_LOCALES, SupportedLocale, TranslationService } from '../../../../core/services/translation.service';
import { RecurringService } from '../../../../core/services/recurring.service';
import { NotificationService } from '../../../../core/services/notification.service';
import {
  CreateRecurringDTO,
  RecurringFrequency,
  StorableRecurringGroup,
  StorableRecurringSummary
} from '../../../../models';
import {
  headingOutline,
  type TranslationStub,
  accessibleName,
  catalogTranslator,
  createCategory,
  createTranslationStub,
  provideNoMotion,
  textLines,
  tokenValue,
} from '../../../../core/services/testing';

function groupFor(overrides: Partial<StorableRecurringGroup> = {}): StorableRecurringGroup {
  return {
    key: 'rec:detected:entertainment:netflix',
    source: 'detected',
    categoryId: 'entertainment',
    label: 'NETFLIX.COM',
    cadence: 'monthly',
    medianIntervalDays: 30,
    occurrenceCount: 4,
    medianAmount: 15.99,
    monthlyEquivalent: 15.99,
    firstSeen: '2026-03-15',
    lastSeen: '2026-07-15',
    priceIncreased: false,
    userFlaggedCount: 0,
    ...overrides
  };
}

function summaryFor(groups: StorableRecurringGroup[]): StorableRecurringSummary {
  return {
    groups,
    groupCount: groups.length,
    declaredGroupCount: groups.filter(g => g.source === 'declared').length,
    detectedGroupCount: groups.filter(g => g.source === 'detected').length,
    totalMonthlyEquivalent: 0,
    declaredMonthlyEquivalent: 0,
    detectedMonthlyEquivalent: 0,
    newGroupCount: 0,
    increasedGroupCount: 0
  };
}

describe('RecurringListComponent', () => {
  let component: RecurringListComponent;
  let fixture: ComponentFixture<RecurringListComponent>;
  let mockDialog: jasmine.SpyObj<MatDialog>;
  let mockRecurringService: jasmine.SpyObj<RecurringService>;
  let notifications: jasmine.SpyObj<NotificationService>;

  const group = groupFor;
  const summaryOf = summaryFor;

  beforeEach(async () => {
    mockDialog = jasmine.createSpyObj('MatDialog', ['open']);
    mockRecurringService = jasmine.createSpyObj('RecurringService', ['createRecurring']);
    mockRecurringService.createRecurring.and.resolveTo('new-rule-id');
    notifications = jasmine.createSpyObj('NotificationService', ['success', 'error']);

    const mockCategoryService = jasmine.createSpyObj('CategoryService', [], {
      categories: signal([])
    });
    const mockTranslation = jasmine.createSpyObj('TranslationService', ['t']);
    mockTranslation.t.and.callFake((key: string) => key);

    await TestBed.configureTestingModule({
      imports: [RecurringListComponent],
      providers: [
        { provide: CategoryService, useValue: mockCategoryService },
        { provide: TranslationService, useValue: mockTranslation },
        { provide: RecurringService, useValue: mockRecurringService },
        { provide: NotificationService, useValue: notifications },
        { provide: MatDialog, useValue: mockDialog },
        provideNoMotion()
      ],
      schemas: [NO_ERRORS_SCHEMA]
    })
      .overrideComponent(RecurringListComponent, { set: { template: '<div></div>' } })
      .compileComponents();

    fixture = TestBed.createComponent(RecurringListComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('summary', summaryOf([group()]));
    fixture.componentRef.setInput('currency', 'USD');
    fixture.detectChanges();
  });

  // Suppression moved into the detector (ADR 0042), so what is asserted here is
  // that the list filters nothing: the rows have to be exactly the groups the
  // summary carries, or they stop agreeing with the figures taken from it.
  describe('rendering the summary it was given', () => {
    it('renders every detected group the summary carries, live or archived', () => {
      const groups = [
        group(),
        group({ key: 'rec:detected:entertainment:spotify', label: 'SPOTIFY' }),
        group({ key: 'rec:declared:utilities:rent', source: 'declared', label: 'Rent' })
      ];
      fixture.componentRef.setInput('summary', summaryOf(groups));
      fixture.detectChanges();

      const detectedKeys = [
        'rec:detected:entertainment:netflix',
        'rec:detected:entertainment:spotify'
      ];
      expect(component.detected().map(item => item.key)).toEqual(detectedKeys);
      expect(component.declared().map(item => item.key)).toEqual(['rec:declared:utilities:rent']);

      fixture.componentRef.setInput('archived', true);
      fixture.detectChanges();

      expect(component.detected().map(item => item.key)).toEqual(detectedKeys);
    });

    it('counts only what the cap dropped as hidden', () => {
      const summary = summaryOf([group()]);
      fixture.componentRef.setInput('summary', { ...summary, groupCount: 3 });
      fixture.detectChanges();

      expect(component.hasHiddenGroups()).toBeTrue();
      expect(component.hiddenCount()).toBe(2);
    });
  });

  describe('conversion', () => {
    it('is unavailable on archived snapshots', () => {
      fixture.componentRef.setInput('archived', true);
      fixture.detectChanges();

      expect(component.canConvert()).toBeFalse();
    });

    it('opens the recurring dialog prefilled from the group', () => {
      mockDialog.open.and.returnValue({ afterClosed: () => of(undefined) } as never);

      component.convert(group());

      expect(mockDialog.open).toHaveBeenCalled();
      const config = mockDialog.open.calls.mostRecent().args[1] as {
        data: { prefill: { name: string; frequency: RecurringFrequency } };
      };
      expect(config.data.prefill.name).toBe('NETFLIX.COM');
      expect(config.data.prefill.frequency).toEqual({
        type: 'monthly',
        interval: 1,
        dayOfMonth: 15
      });
    });

    it('creates the rule from the dialog result', fakeAsync(() => {
      const dto = { name: 'Netflix' } as CreateRecurringDTO;
      mockDialog.open.and.returnValue({ afterClosed: () => of(dto) } as never);

      component.convert(group());
      tick();

      expect(mockRecurringService.createRecurring).toHaveBeenCalledWith(dto);
      expect(notifications.success).toHaveBeenCalled();
    }));

    it('does not create anything when the dialog is dismissed', fakeAsync(() => {
      mockDialog.open.and.returnValue({ afterClosed: () => of(undefined) } as never);

      component.convert(group());
      tick();

      expect(mockRecurringService.createRecurring).not.toHaveBeenCalled();
    }));
  });
});

/**
 * The cases above override the template to `<div></div>`, so the whole point
 * of this component — two sections that only exist when their side has rows,
 * and a per-row control set gated three different ways — is unproven by them.
 * The rows themselves render through an `ngTemplateOutlet` with a context
 * object, which is the one construct in this template that can silently
 * render nothing if its context key is renamed.
 */
describe('RecurringListComponent, through its own template', () => {
  let fixture: ComponentFixture<RecurringListComponent>;
  let dialog: jasmine.SpyObj<MatDialog>;

  function render(
    groups: StorableRecurringGroup[],
    options: {
      drillDownIds?: Record<string, string[]>;
      archived?: boolean;
      summary?: StorableRecurringSummary;
    } = {},
  ): void {
    fixture.componentRef.setInput('summary', options.summary ?? summaryFor(groups));
    fixture.componentRef.setInput('currency', 'USD');
    fixture.componentRef.setInput('drillDownIds', options.drillDownIds ?? {});
    fixture.componentRef.setInput('archived', options.archived ?? false);
    fixture.detectChanges();
  }

  const el = () => fixture.nativeElement as HTMLElement;
  const sections = () => Array.from(el().querySelectorAll('.recurring-section')) as HTMLElement[];
  const rows = () => Array.from(el().querySelectorAll('.recurring-row')) as HTMLElement[];
  const cell = (row: HTMLElement, selector: string) =>
    row.querySelector(selector)?.textContent?.trim() ?? null;

  beforeEach(async () => {
    dialog = jasmine.createSpyObj('MatDialog', ['open']);
    const recurring = jasmine.createSpyObj('RecurringService', ['createRecurring']);
    recurring.createRecurring.and.resolveTo('new-rule-id');

    await TestBed.configureTestingModule({
      imports: [RecurringListComponent],
      providers: [
        {
          provide: CategoryService,
          useValue: {
            categories: signal([
              createCategory({
                id: 'entertainment',
                name: 'categoryNames.entertainment',
                icon: 'movie',
                color: '#FF0000',
              }),
            ]),
          },
        },
        {
          provide: CurrencyService,
          useValue: { formatCurrency: (a: number, c: string) => `${c} ${a.toFixed(2)}` },
        },
        { provide: TranslationService, useValue: createTranslationStub() },
        { provide: RecurringService, useValue: recurring },
        { provide: NotificationService, useValue: jasmine.createSpyObj('NotificationService', ['success', 'error']) },
        { provide: MatDialog, useValue: dialog },
        provideNoMotion(),
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(RecurringListComponent);
  });

  it('keeps a section out entirely when its side has no group', () => {
    render([groupFor({ source: 'detected' })]);

    expect(sections().length).toBe(1);
    expect(sections()[0].querySelector('.section-label')?.textContent?.trim())
      .toBe('insights.recurringDetected');
    expect(el().textContent).not.toContain('insights.recurringDeclared');
  });

  it('separates declared from detected, declared first, and only notes the detected side', () => {
    render([
      groupFor({ key: 'a', source: 'detected', label: 'NETFLIX.COM' }),
      groupFor({ key: 'b', source: 'declared', label: 'Rent' }),
    ]);

    const labels = sections().map(s => s.querySelector('.section-label')?.textContent?.trim());
    expect(labels).toEqual(['insights.recurringDeclared', 'insights.recurringDetected']);
    expect(sections()[0].querySelector('.section-note')).toBeNull();
    expect(sections()[1].querySelector('.section-note')?.textContent?.trim())
      .toBe('insights.recurringDetectedNote');
    expect(rows().length).toBe(2);
  });

  // The Insights tab sits directly under the Reports page's h1, so the card's
  // title is an h2 and each side's label an h3 under it.
  it("titles the card one level under the page's own heading, and each side one under the title", () => {
    render([
      groupFor({ key: 'a', source: 'detected', label: 'NETFLIX.COM' }),
      groupFor({ key: 'b', source: 'declared', label: 'Rent' }),
    ]);

    const outline = headingOutline(el());
    expect(outline).toEqual([
      'h2 insights.recurringListTitle',
      'h3 insights.recurringDeclared',
      'h3 insights.recurringDetected',
    ]);
  });

  // The title matches the insight cards and the narrative beside it, not
  // Material's larger, lighter card title, whichever tag carries it: an
  // element rule stopped matching once the title became an h2.
  it("sets the card's title in the list's own size and weight", () => {
    render([groupFor()]);

    const title = el().querySelector('h2[mat-card-title]') as HTMLElement;
    const style = getComputedStyle(title);
    expect(style.fontSize).withContext('size').toBe(tokenValue('--text-lg', 'font-size'));
    expect(style.fontWeight).withContext('weight').toBe('600');
  });

  it('reads a row as its label, cadence, occurrences and monthly cost', () => {
    render([groupFor({ occurrenceCount: 4, monthlyEquivalent: 15.99 })]);

    const row = rows()[0];
    expect(cell(row, '.row-label')).toBe('NETFLIX.COM');
    expect(cell(row, '.row-meta')).toContain('insights.cadenceMonthly');
    expect(cell(row, '.row-meta')).toContain('insights.occurrences:{"count":4}');
    expect(cell(row, '.row-monthly')).toBe('USD 15.99');
    expect(cell(row, '.row-monthly-label')).toBe('insights.perMonth');
  });

  it('carries the category\'s own icon and colour into the chip', () => {
    render([groupFor()]);

    const chip = rows()[0].querySelector('app-category-chip') as HTMLElement;
    expect(chip).not.toBeNull();
    expect(chip.textContent).toContain('movie');
  });

  it('flags a price rise only on the group that had one', () => {
    render([
      groupFor({ key: 'a', priceIncreased: true }),
      groupFor({ key: 'b', priceIncreased: false }),
    ]);

    expect(rows()[0].querySelector('.row-flag')?.textContent).toContain('insights.priceIncreased');
    expect(rows()[1].querySelector('.row-flag')).toBeNull();
  });

  it('expands a row in place and collapses it again', () => {
    render([groupFor({ key: 'k1' })], {
      drillDownIds: { 'recurring:k1': ['t1', 't2'] },
    });

    const toggle = rows()[0].querySelector('.row-toggle') as HTMLButtonElement;
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(toggle.textContent?.trim()).toBe('expand_more');
    expect(rows()[0].querySelector('app-insight-transaction-list')).toBeNull();

    toggle.click();
    fixture.detectChanges();

    const open = rows()[0].querySelector('.row-toggle') as HTMLButtonElement;
    expect(open.getAttribute('aria-expanded')).toBe('true');
    expect(open.textContent?.trim()).toBe('expand_less');
    expect(rows()[0].querySelector('app-insight-transaction-list')).not.toBeNull();

    open.click();
    fixture.detectChanges();
    expect(rows()[0].querySelector('app-insight-transaction-list')).toBeNull();
  });

  it('offers no toggle for a group with no drill-down ids', () => {
    render([groupFor({ key: 'k1' })]);

    expect(rows()[0].querySelector('.row-toggle')).toBeNull();
  });

  it('offers convert on a detected row and opens the prefilled dialog', () => {
    dialog.open.and.returnValue({ afterClosed: () => of(undefined) } as never);
    render([groupFor({ source: 'detected' })]);

    const convert = rows()[0].querySelector('.row-convert') as HTMLButtonElement;
    expect(convert.getAttribute('aria-label')).toBe('insights.convertToRuleFor:{"name":"NETFLIX.COM"}');
    expect(convert.getAttribute('title')).toBe('insights.convertToRule');

    convert.click();

    expect(dialog.open).toHaveBeenCalled();
  });

  /**
   * One convert and one toggle per group, so each names the group it acts
   * on by the label its row shows.
   */
  for (const locale of ['en', 'ja', 'tc'] as const) {
    it(`names each row's convert and toggle by the group's label in ${locale}`, () => {
      const t = catalogTranslator(locale, { strict: true });
      const translation = TestBed.inject(TranslationService) as unknown as TranslationStub;
      translation.t = catalogTranslator(locale);
      translation.currentLocale.set(locale);
      render(
        [
          groupFor({ key: 'k1', source: 'declared', label: 'Rent' }),
          groupFor({ key: 'k2', source: 'detected', label: 'NETFLIX.COM' }),
          groupFor({ key: 'k3', source: 'detected', label: 'Gym' }),
        ],
        { drillDownIds: { 'recurring:k1': ['t1'], 'recurring:k2': ['t2'], 'recurring:k3': ['t3'] } },
      );

      const named = (selector: string) =>
        rows().map(row => row.querySelector(selector)).map(button => (button ? accessibleName(button) : null));
      expect(named('.row-convert')).toEqual([
        null,
        t('insights.convertToRuleFor', { name: 'NETFLIX.COM' }),
        t('insights.convertToRuleFor', { name: 'Gym' }),
      ]);
      expect(named('.row-toggle')).toEqual([
        t('insights.showTransactionsFor', { name: 'Rent' }),
        t('insights.showTransactionsFor', { name: 'NETFLIX.COM' }),
        t('insights.showTransactionsFor', { name: 'Gym' }),
      ]);
    });
  }

  it('offers no convert on a declared row — the user already made that rule', () => {
    render([groupFor({ source: 'declared' })]);

    expect(rows()[0].querySelector('.row-convert')).toBeNull();
  });

  it('strips both row controls from a frozen snapshot', () => {
    render([groupFor({ key: 'k1', source: 'detected' })], {
      drillDownIds: { 'recurring:k1': ['t1'] },
      archived: true,
    });

    expect(rows()[0].querySelector('.row-convert')).toBeNull();
    expect(rows()[0].querySelector('.row-toggle')).toBeNull();
  });

  it('counts what the display cap left out', () => {
    render([], { summary: { ...summaryFor([groupFor()]), groupCount: 9 } });

    const note = Array.from(el().querySelectorAll('mat-card-content > .section-note'));
    expect(note.length).toBe(1);
    expect(note[0].textContent?.trim()).toBe('insights.recurringMore:{"count":8}');
  });

  describe("a row's label, amount and controls at a row's width, in the words and figures a reader sees", () => {
    const FACE = "Verdana, 'DejaVu Sans', sans-serif";

    /** The list's width less a row's content: the card's border, its content padding and the row's padding, on both sides. */
    const ROW_INSET_PX = 58;

    /**
     * Renders a declared rent and two detected payments, each with its
     * drill-down, so the declared row carries one control and the detected
     * rows two, in `locale`'s words and figures at text size `scale`, each
     * row `rowWidth` wide: 176 at a 320px window and 231 at 375, as the
     * second reading measured them; 600 stands for a tablet. The face is
     * pinned as docs/testing.md *Karma serves no fonts* says.
     */
    function layOut(rowWidth: number, locale: SupportedLocale, scale: string): HTMLElement[] {
      const host = el();
      host.style.display = 'block';
      host.style.width = `${rowWidth + ROW_INSET_PX}px`;
      host.style.fontFamily = FACE;
      for (const token of ['--mat-sys-body-large-font', '--mat-sys-body-small-font', '--mat-sys-label-large-font']) {
        host.style.setProperty(token, FACE);
      }
      document.documentElement.style.setProperty('--app-font-scale', scale);
      const translation = TestBed.inject(TranslationService) as unknown as TranslationStub;
      translation.t = catalogTranslator(locale);
      translation.currentLocale.set(locale);
      const currency = TestBed.inject(CurrencyService) as unknown as { formatCurrency: (a: number, c: string) => string };
      currency.formatCurrency = (a, c) => new Intl.NumberFormat(INTL_LOCALES[locale], { style: 'currency', currency: c }).format(a);
      render(
        [
          groupFor({ key: 'rent', source: 'declared', label: 'Monthly rent', monthlyEquivalent: 2200 }),
          groupFor({ key: 'gym', label: 'Gym membership', monthlyEquivalent: 49.99 }),
          groupFor({ key: 'netflix', label: 'Netflix subscription', monthlyEquivalent: 15.99 }),
        ],
        {
          drillDownIds: {
            'recurring:rent': ['t1'],
            'recurring:gym': ['t2'],
            'recurring:netflix': ['t3'],
          },
        },
      );
      return rows();
    }

    afterEach(() => document.documentElement.style.removeProperty('--app-font-scale'));

    /** Each word of `element`'s text with the number of lines it is laid on; a word broken by a line counts two or more. */
    function linesPerWord(element: Element): { word: string; lines: number }[] {
      const text = Array.from(element.childNodes).find(node => node.nodeType === Node.TEXT_NODE) as Text;
      return Array.from(text.data.matchAll(/\S+/g)).map(match => {
        const range = document.createRange();
        range.setStart(text, match.index);
        range.setEnd(text, match.index + match[0].length);
        const tops = new Set(
          Array.from(range.getClientRects()).filter(rect => rect.width > 0).map(rect => Math.round(rect.top)),
        );
        return { word: match[0], lines: tops.size };
      });
    }

    const partName = (part: Element) =>
      part.classList.contains('row-convert') ? 'Convert'
        : part.classList.contains('row-toggle') ? 'the drill-down toggle'
          : part.classList[0] ?? part.localName;

    for (const [rowWidth, viewport, locale, scale] of [
      [176, 320, 'en', '1'],
      [176, 320, 'ja', '1.3'],
      [176, 320, 'tc', '1.3'],
      [231, 375, 'en', '1'],
    ] as const) {
      it(`keeps each label in whole words on two lines at most, its amount on one line and each control 40px, all inside a ${rowWidth}px row (a ${viewport}px window), in ${locale} at text size ${scale}`, () => {
        for (const row of layOut(rowWidth, locale, scale)) {
          const main = row.querySelector('.row-main') as HTMLElement;
          const label = row.querySelector('.row-label') as HTMLElement;
          const name = label.textContent?.trim();
          const box = main.getBoundingClientRect();
          const chip = (row.querySelector('app-category-chip') as HTMLElement).getBoundingClientRect();

          expect(Math.round(box.width)).withContext(`${name}: the row as wide as the reading`).toBe(rowWidth);
          expect(chip.left).withContext(`${name}: the chip at the row's start`).toBeCloseTo(box.left, 0);
          expect(label.getBoundingClientRect().top)
            .withContext(`${name}: the label on the chip's line`)
            .toBeLessThan(chip.bottom);
          for (const { word, lines } of linesPerWord(label)) {
            expect(lines).withContext(`${name}: "${word}" whole on one line`).toBe(1);
          }
          expect(textLines(label)).withContext(`${name}: the label on two lines at most`).toBeLessThanOrEqual(2);
          expect(textLines(row.querySelector('.row-monthly') as HTMLElement))
            .withContext(`${name}: the amount on one line`)
            .toBe(1);
          for (const part of Array.from(main.children)) {
            const rect = part.getBoundingClientRect();
            expect(rect.left).withContext(`${name}: ${partName(part)} starts inside the row`).toBeGreaterThanOrEqual(box.left - 0.5);
            expect(rect.right).withContext(`${name}: ${partName(part)} ends inside the row`).toBeLessThanOrEqual(box.right + 0.5);
          }
          expect(row.scrollWidth)
            .withContext(`${name}: nothing runs past the tinted row's edge, a control's 48px touch target held in its padding`)
            .toBeLessThanOrEqual(row.clientWidth);
          for (const button of Array.from(main.querySelectorAll('button'))) {
            const rect = button.getBoundingClientRect();
            expect(rect.width).withContext(`${name}: ${partName(button)}'s width`).toBeGreaterThanOrEqual(40);
            expect(rect.height).withContext(`${name}: ${partName(button)}'s height`).toBeGreaterThanOrEqual(40);
          }
        }
      });
    }

    for (const [locale, scale] of [['en', '1'], ['ja', '1.3']] as const) {
      it(`keeps the label, the amount and the controls on one line in a 600px row, in ${locale} at text size ${scale}`, () => {
        for (const row of layOut(600, locale, scale)) {
          const main = row.querySelector('.row-main') as HTMLElement;
          const name = row.querySelector('.row-label')?.textContent?.trim();
          const middle = (rect: DOMRect) => rect.top + rect.height / 2;
          const line = middle(main.getBoundingClientRect());
          for (const part of Array.from(main.children)) {
            expect(Math.abs(middle(part.getBoundingClientRect()) - line))
              .withContext(`${name}: ${partName(part)} on the row's one line`)
              .toBeLessThanOrEqual(1);
          }
        }
      });
    }
  });
});
