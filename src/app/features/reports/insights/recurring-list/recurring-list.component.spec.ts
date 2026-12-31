import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { NO_ERRORS_SCHEMA, signal } from '@angular/core';
import { of } from 'rxjs';
import { FocusMonitor } from '@angular/cdk/a11y';
import { MatDialog } from '@angular/material/dialog';

import { RecurringListComponent } from './recurring-list.component';
import { CategoryService } from '../../../../core/services/category.service';
import { CurrencyService } from '../../../../core/services/currency.service';
import { INTL_LOCALES, SupportedLocale, TranslationService } from '../../../../core/services/translation.service';
import { RecurringService } from '../../../../core/services/recurring.service';
import { NotificationService } from '../../../../core/services/notification.service';
import { ClientShutDownError } from '../../../../core/utils/firebase-error.utils';
import {
  CreateRecurringDTO,
  RecurringFrequency,
  StorableRecurringGroup,
  StorableRecurringSummary
} from '../../../../models';
import {
  PALETTES,
  headingOutline,
  type TranslationStub,
  accessibleName,
  catalogTranslator,
  channels,
  createCategory,
  createTranslationStub,
  expectOneRule,
  iconBox,
  inPalette,
  paintedBackground,
  pressKey,
  provideNoMotion,
  ratio,
  runAxe,
  settleAnimations,
  styleRules,
  summarizeViolations,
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

    it('says to reload when a shut-down client refuses the rule (#675)', fakeAsync(() => {
      mockDialog.open.and.returnValue({ afterClosed: () => of({ name: 'Netflix' } as CreateRecurringDTO) } as never);
      mockRecurringService.createRecurring.and.rejectWith(new ClientShutDownError());

      component.convert(group());
      tick();

      expect(notifications.error.calls.allArgs()).toEqual([['insights.clientGoneTitle']]);
      expect(notifications.success).not.toHaveBeenCalled();
    }));

    it('does not create anything when the dialog is dismissed', fakeAsync(() => {
      mockDialog.open.and.returnValue({ afterClosed: () => of(undefined) } as never);

      component.convert(group());
      tick();

      expect(mockRecurringService.createRecurring).not.toHaveBeenCalled();
    }));
  });
});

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
  const opener = (row: HTMLElement) => row.querySelector('button.row-text') as HTMLButtonElement | null;
  const buttons = (row: HTMLElement) =>
    Array.from(row.querySelectorAll('button')).map(button =>
      button.classList.contains('row-convert') ? 'Convert' : button.classList.contains('row-text') ? 'the opener' : button.className,
    );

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

  it('opens a row in place and closes it again by a click, by Enter and by Space on its text, the same button each time', () => {
    render([groupFor({ key: 'k1' })], {
      drillDownIds: { 'recurring:k1': ['t1', 't2'] },
    });

    const first = opener(rows()[0]);
    expect(first).withContext("the row's text, a button").not.toBeNull();
    if (!first) return;
    const state = () => ({
      expanded: opener(rows()[0])?.getAttribute('aria-expanded'),
      glyph: cell(rows()[0], '.row-chevron'),
      payments: rows()[0].querySelector(':scope > app-insight-transaction-list') !== null,
    });
    const closed = { expanded: 'false', glyph: 'expand_more', payments: false };
    const open = { expanded: 'true', glyph: 'expand_less', payments: true };
    expect(state()).withContext('as rendered').toEqual(closed);

    const presses: [string, (button: HTMLButtonElement) => unknown][] = [
      ['a click', button => button.click()],
      ['Enter', button => pressKey(button, 'Enter')],
      ['Space', button => pressKey(button, ' ')],
    ];
    for (const [how, press] of presses) {
      press(first);
      fixture.detectChanges();
      expect(state()).withContext(`opened by ${how}`).toEqual(open);
      expect(opener(rows()[0])).withContext(`opened by ${how}: the button it was`).toBe(first);

      press(first);
      fixture.detectChanges();
      expect(state()).withContext(`closed by ${how}`).toEqual(closed);
      expect(opener(rows()[0])).withContext(`closed by ${how}: the button it was`).toBe(first);
    }
  });

  it('sets a group with no payments to show in a plain block, with no button to open it and no chevron', () => {
    render([
      groupFor({ key: 'k1', source: 'declared', label: 'Rent' }),
      groupFor({ key: 'k2', source: 'detected', label: 'Gym' }),
    ]);

    for (const row of rows()) {
      const name = cell(row, '.row-label');
      const text = row.querySelector('.row-text') as HTMLElement;
      expect(text.localName).withContext(`${name}: its text block`).toBe('div');
      expect(text.hasAttribute('aria-expanded')).withContext(`${name}: no state to announce`).toBeFalse();
      expect(row.querySelector('.row-chevron')).withContext(`${name}: no chevron`).toBeNull();
      expect(cell(row, '.row-meta')).withContext(`${name}: its details`).toContain('insights.cadenceMonthly');
    }
    expect(rows().map(buttons)).withContext('the buttons of a declared and of a detected row').toEqual([[], ['Convert']]);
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

  for (const locale of ['en', 'ja', 'tc'] as const) {
    it(`names each row's convert by the group's label and its opener by its own words in ${locale}`, () => {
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
      const words = (name: string) =>
        `${name} ${t('insights.cadenceMonthly')} · ${t('insights.occurrences', { count: 4 })}`;
      expect(named('button.row-text'))
        .withContext('the name, the cadence and the count each opener shows')
        .toEqual([words('Rent'), words('NETFLIX.COM'), words('Gym')]);
      expect(rows().map(row => row.querySelector('.row-text')?.hasAttribute('aria-label')))
        .withContext('no label over the words')
        .toEqual([false, false, false]);
    });
  }

  it('offers no convert on a declared row — the user already made that rule', () => {
    render([groupFor({ source: 'declared' })]);

    expect(rows()[0].querySelector('.row-convert')).toBeNull();
  });

  it('leaves a frozen snapshot row no button at all: its text is a plain block and nothing converts', () => {
    render([groupFor({ key: 'k1', source: 'detected' })], {
      drillDownIds: { 'recurring:k1': ['t1'] },
      archived: true,
    });

    expect(buttons(rows()[0])).withContext('its buttons').toEqual([]);
    expect(rows()[0].querySelector('.row-text')?.localName).withContext('its text block').toBe('div');
    expect(rows()[0].querySelector('.row-chevron')).withContext('its chevron').toBeNull();
    expect(cell(rows()[0], '.row-label')).withContext('its name, still read').toBe('NETFLIX.COM');
  });

  describe('a row with payments to show', () => {
    const withPayments = { drillDownIds: { 'recurring:k1': ['t1'], 'recurring:k2': ['t2'] } };

    it('holds one button besides Track as recurring: its name and details, with the chip and the amount outside it', () => {
      render(
        [
          groupFor({ key: 'k1', source: 'declared', label: 'Rent' }),
          groupFor({ key: 'k2', source: 'detected', label: 'Gym' }),
        ],
        withPayments,
      );

      expect(rows().map(buttons)).withContext('the buttons of a declared and of a detected row').toEqual([
        ['the opener'],
        ['the opener', 'Convert'],
      ]);
      for (const row of rows()) {
        const name = cell(row, '.row-label');
        const button = opener(row);
        expect(button?.type).withContext(`${name}: a button that submits nothing`).toBe('button');
        expect(button?.parentElement).withContext(`${name}: on the row's line`).toBe(row.querySelector('.row-main'));
        const parts = ['row-chevron', 'row-label', 'row-meta'];
        expect(Array.from(button?.children ?? []).map(part => parts.find(own => part.classList.contains(own)) ?? part.localName))
          .withContext(`${name}: what the button holds, in order`)
          .toEqual(parts);
        expect(button?.querySelector('app-category-chip, .row-amount, button') ?? null)
          .withContext(`${name}: the chip, the amount and Track as recurring outside it`)
          .toBeNull();
      }
    });

    it('keeps the chevron out of the name: a decorative glyph set before the label, whose text is the name alone', () => {
      render([groupFor({ key: 'k1', label: 'NETFLIX.COM' })], withPayments);

      const button = opener(rows()[0]);
      const label = rows()[0].querySelector('.row-label') as HTMLElement;
      const glyph = rows()[0].querySelector('.row-chevron') as HTMLElement | null;
      expect(glyph).withContext('the chevron').not.toBeNull();
      if (!glyph || !button) return;
      expect(label.textContent).withContext("the label's whole text").toBe('NETFLIX.COM');
      expect(glyph.localName).withContext('the chevron, an icon').toBe('mat-icon');
      expect(glyph.getAttribute('aria-hidden')).withContext('hidden from a screen reader').toBe('true');
      expect(glyph.parentElement).withContext("the chevron, the opener's own child").toBe(button);
      expect(glyph.nextElementSibling).withContext('the label, next after the chevron').toBe(label);
      expect(accessibleName(button)).withContext("the opener's name, without the glyph's ligature").not.toMatch(/expand_/);
      expect({
        opener: getComputedStyle(button).display,
        chevron: getComputedStyle(glyph).display,
        floated: getComputedStyle(glyph).float,
        label: getComputedStyle(label).display,
        details: getComputedStyle(rows()[0].querySelector('.row-meta') as HTMLElement).display,
      })
        .withContext('a block that sets the chevron and the name in one line of text, the details under them')
        .toEqual({ opener: 'block', chevron: 'inline-block', floated: 'none', label: 'inline', details: 'flex' });
    });

    it('holds the opener to 40px of height where its two lines need less', () => {
      render([groupFor({ key: 'k1', label: 'Gym' })], withPayments);

      const button = opener(rows()[0]);
      expect(button).withContext('the opener').not.toBeNull();
      if (!button) return;
      const lineOf = (selector: string) =>
        parseFloat(getComputedStyle(rows()[0].querySelector(selector) as HTMLElement).lineHeight);
      expect(textLines(button)).withContext('the name on one line and the details on the next').toBe(2);
      expect(lineOf('.row-label') + lineOf('.row-meta')).withContext('the two lines, shorter than the floor').toBeLessThan(40);
      expect(button.getBoundingClientRect().height).withContext("the opener's height").toBeGreaterThanOrEqual(40);
    });

    it("reads an opener's words as a plain row's: the same face, sizes and colours, from the same edge, with no fill, border or padding of a button's own", () => {
      render(
        [groupFor({ key: 'k1', label: 'Gym' }), groupFor({ key: 'k3', label: 'Gym' })],
        withPayments,
      );

      const [opening, plain] = rows();
      const button = opener(opening);
      expect(button).withContext('the first row opens').not.toBeNull();
      expect(opener(plain)).withContext('the second has nothing to open').toBeNull();
      if (!button) return;
      const typeOf = (row: HTMLElement, selector: string) => {
        const style = getComputedStyle(row.querySelector(selector) as HTMLElement);
        return {
          family: style.fontFamily,
          size: style.fontSize,
          weight: style.fontWeight,
          style: style.fontStyle,
          line: style.lineHeight,
          tracking: style.letterSpacing,
          wordSpacing: style.wordSpacing,
          transform: style.textTransform,
          indent: style.textIndent,
          align: style.textAlign,
          colour: style.color,
        };
      };
      for (const part of ['.row-label', '.row-meta']) {
        expect(typeOf(opening, part)).withContext(`${part}'s type in the opener and in a plain block`).toEqual(typeOf(plain, part));
      }
      const own = getComputedStyle(button);
      expect({
        fill: own.backgroundColor,
        image: own.backgroundImage,
        border: own.borderTopWidth + own.borderInlineEndWidth + own.borderBottomWidth + own.borderInlineStartWidth,
        padding: own.padding,
        margin: own.margin,
        shadow: own.boxShadow,
        align: own.textAlign,
        cursor: own.cursor,
      })
        .withContext("the opener's own box")
        .toEqual({
          fill: 'rgba(0, 0, 0, 0)',
          image: 'none',
          border: '0px0px0px0px',
          padding: '0px',
          margin: '0px',
          shadow: 'none',
          align: 'start',
          cursor: 'pointer',
        });
      const edges = (row: HTMLElement) => {
        const main = (row.querySelector('.row-main') as HTMLElement).getBoundingClientRect();
        const text = (row.querySelector('.row-text') as HTMLElement).getBoundingClientRect();
        const details = (row.querySelector('.row-meta') as HTMLElement).getBoundingClientRect();
        return [text.left - main.left, text.width, details.left - main.left].map(Math.round);
      };
      expect(edges(opening)).withContext("the text block's start and width, and the details' start, as a plain row's").toEqual(edges(plain));
    });

    it("draws the app's own focus outline round a focused opener in every palette, and keeps focus on it as it opens and closes", () => {
      render([groupFor({ key: 'k1', label: 'Gym' })], withPayments);

      const button = opener(rows()[0]);
      expect(button).withContext('the opener').not.toBeNull();
      if (!button) return;
      TestBed.inject(FocusMonitor).focusVia(button, 'keyboard');
      fixture.detectChanges();
      try {
        expect(button.matches(':focus-visible')).withContext('the opener, focused as a key press does').toBeTrue();
        for (const palette of PALETTES) {
          inPalette(palette.classes, () => {
            settleAnimations(document);
            const focused = getComputedStyle(button);
            expect({
              style: focused.outlineStyle,
              width: focused.outlineWidth,
              offset: focused.outlineOffset,
              colour: focused.outlineColor,
            })
              .withContext(`${palette.name}: the outline, in --color-primary 2px outside the opener, 3px wide under high contrast`)
              .toEqual({
                style: 'solid',
                width: palette.classes.includes('high-contrast') ? '3px' : '2px',
                offset: '2px',
                colour: tokenValue('--color-primary'),
              });
            expect(ratio(channels(focused.outlineColor).rgb, paintedBackground(button)))
              .withContext(`${palette.name}: the outline on the row it is drawn over`)
              .toBeGreaterThanOrEqual(3);
          });
        }
        const reach = parseFloat(getComputedStyle(button).outlineWidth) + parseFloat(getComputedStyle(button).outlineOffset);
        const box = button.getBoundingClientRect();
        const row = rows()[0].getBoundingClientRect();
        expect([box.left - reach >= row.left, box.top - reach >= row.top, box.right + reach <= row.right, box.bottom + reach <= row.bottom])
          .withContext("the outline's four edges inside the tinted row")
          .toEqual([true, true, true, true]);

        for (const state of ['true', 'false']) {
          pressKey(button, 'Enter');
          fixture.detectChanges();
          expect(opener(rows()[0])?.getAttribute('aria-expanded')).withContext('pressed with Enter').toBe(state);
          expect(document.activeElement).withContext(`focus, with aria-expanded ${state}`).toBe(opener(rows()[0]));
        }
      } finally {
        button.blur();
      }
    });

    it('passes the shared axe pass with a row closed and with it open, in the words a reader sees', async () => {
      const translation = TestBed.inject(TranslationService) as unknown as TranslationStub;
      translation.t = catalogTranslator('en');
      render(
        [
          groupFor({ key: 'k1', source: 'declared', label: 'Rent' }),
          groupFor({ key: 'k2', source: 'detected', label: 'Gym', priceIncreased: true }),
        ],
        withPayments,
      );

      expect(summarizeViolations(await runAxe(el()))).withContext('closed').toEqual([]);

      opener(rows()[1])?.click();
      fixture.detectChanges();
      expect(rows().map(row => opener(row)?.getAttribute('aria-expanded'))).withContext('the second row, opened').toEqual(['false', 'true']);
      expect(summarizeViolations(await runAxe(el()))).withContext('open').toEqual([]);
    });

    it('tints the opener under the pointer in a surface the row is not, read from its stylesheet', () => {
      render([groupFor({ key: 'k1', label: 'Gym' })], withPayments);

      const hover = styleRules()
        .map(({ rule }) => rule)
        .filter(rule => /button\.row-text\[[^\]]+\]:hover$/.test(rule.selectorText));
      expectOneRule(hover);
      expect(hover[0]?.style.getPropertyValue('background')).withContext("the hover rule's fill").toBe('var(--surface-muted)');
      for (const palette of PALETTES) {
        inPalette(palette.classes, () => {
          settleAnimations(document);
          expect(tokenValue('--surface-muted', 'background-color'))
            .withContext(`${palette.name}: the tint, against the row's own fill`)
            .not.toBe(getComputedStyle(rows()[0]).backgroundColor);
        });
      }
    });
  });

  it('counts what the display cap left out', () => {
    render([], { summary: { ...summaryFor([groupFor()]), groupCount: 9 } });

    const note = Array.from(el().querySelectorAll('mat-card-content > .section-note'));
    expect(note.length).toBe(1);
    expect(note[0].textContent?.trim()).toBe('insights.recurringMore:{"count":8}');
  });

  describe("a row's label, amount and controls at a row's width, in the words and figures a reader sees", () => {
    const FACE = "Verdana, 'DejaVu Sans', sans-serif";

    /** The list's width less a row's content: the card's content padding and the row's padding, on both sides; the card draws no border. */
    const ROW_INSET_PX = 56;

    /** A declared rent and two detected payments, the three rows a case lays out unless it names its own. */
    const PAYMENTS = [
      groupFor({ key: 'rent', source: 'declared', label: 'Monthly rent', monthlyEquivalent: 2200 }),
      groupFor({ key: 'gym', label: 'Gym membership', monthlyEquivalent: 49.99 }),
      groupFor({ key: 'netflix', label: 'Netflix subscription', monthlyEquivalent: 15.99 }),
    ];

    /**
     * Renders `groups` (a declared rent and two detected payments unless a
     * case names its own), each with its drill-down unless `plain` holds
     * its key, so the declared row carries one control and the detected
     * rows two, in `locale`'s words and figures at text size `scale`, each
     * row `rowWidth` wide: 176 at a 320px window and 231 at 375, as the
     * second reading measured them; 600 stands for a tablet. The face is
     * pinned as docs/testing.md *Karma serves no fonts* says.
     */
    function layOut(
      rowWidth: number,
      locale: SupportedLocale,
      scale: string,
      groups: StorableRecurringGroup[] = PAYMENTS,
      plain: string[] = [],
    ): HTMLElement[] {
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
      render(groups, {
        drillDownIds: Object.fromEntries(
          groups.filter(({ key }) => !plain.includes(key)).map(({ key }, i) => [`recurring:${key}`, [`t${i + 1}`]]),
        ),
      });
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
        : part.matches('button.row-text') ? 'the opener'
          : part.classList.contains('row-amount') ? 'the amount'
            : part.localName === 'app-category-chip' ? 'the chip'
              : part.classList[0] ?? part.localName;

    /** `parts` in their own order, by the lines they stand on: a part joins the line whose foot it starts above. */
    function linesOf(parts: Element[]): string[][] {
      const lines: { foot: number; names: string[] }[] = [];
      for (const part of parts) {
        const rect = part.getBoundingClientRect();
        const line = lines[lines.length - 1];
        if (line && rect.top < line.foot) {
          line.names.push(partName(part));
          line.foot = Math.max(line.foot, rect.bottom);
        } else {
          lines.push({ foot: rect.bottom, names: [partName(part)] });
        }
      }
      return lines.map(line => line.names);
    }

    /** The box of the first line `label`'s text is laid on. */
    const firstLine = (label: Element) => label.getClientRects()[0];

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

    for (const locale of ['en', 'ja', 'tc'] as const) {
      it(`sets the amount and Track as recurring on one line under the name, and nothing on a third, in a 176px row (a 320px window), in ${locale} at text size 1.3`, () => {
        for (const row of layOut(176, locale, '1.3')) {
          const name = row.querySelector('.row-label')?.textContent?.trim();
          const main = row.querySelector('.row-main') as HTMLElement;
          expect(linesOf(Array.from(main.children)))
            .withContext(`${name}: the row's parts, line by line`)
            .toEqual([
              ['the chip', 'the opener'],
              row.querySelector('.row-convert') ? ['the amount', 'Convert'] : ['the amount'],
            ]);
        }
      });
    }

    for (const [rowWidth, locale, scale] of [
      [176, 'en', '1'],
      [176, 'ja', '1.3'],
      [176, 'tc', '1.3'],
      [600, 'en', '1'],
    ] as const) {
      it(`stands the chevron at the start of the name's first line, a square 1.25 times the name's size, in a ${rowWidth}px row, in ${locale} at text size ${scale}`, () => {
        for (const row of layOut(rowWidth, locale, scale)) {
          const label = row.querySelector('.row-label') as HTMLElement;
          const name = label.textContent?.trim();
          const button = row.querySelector('button.row-text');
          const glyph = row.querySelector('.row-chevron');
          expect(glyph).withContext(`${name}: the chevron`).not.toBeNull();
          if (!glyph || !button) continue;
          const box = glyph.getBoundingClientRect();
          const line = firstLine(label);
          expect(box.left).withContext(`${name}: the chevron at the opener's start`).toBeCloseTo(button.getBoundingClientRect().left, 0);
          expect(box.right).withContext(`${name}: the chevron before the name's first character`).toBeLessThanOrEqual(line.left + 0.5);
          expect([line.top < box.top + box.height / 2, box.top + box.height / 2 < line.bottom])
            .withContext(`${name}: the chevron's middle inside the first line's height`)
            .toEqual([true, true]);
          const size = Math.round(parseFloat(getComputedStyle(label).fontSize) * 125) / 100;
          const shown = iconBox(glyph);
          expect([shown.fontSize, shown.lineHeight])
            .withContext(`${name}: the chevron's font size and its line box`)
            .toEqual([size, size]);
          expect([shown.width, shown.height].map(side => Math.abs(side - size) < 0.05))
            .withContext(`${name}: the chevron's box, ${shown.width} by ${shown.height} for a ${size}px glyph, to a layout unit`)
            .toEqual([true, true]);
        }
      });
    }

    for (const scale of ['1', '1.3']) {
      it(`sets the chevron on the name's line without making that line taller: the details start as far under the block's top with it as without, to a pixel, at text size ${scale}`, () => {
        const [opening, plain] = layOut(
          176,
          'en',
          scale,
          [groupFor({ key: 'opens', label: 'Gym' }), groupFor({ key: 'plain', label: 'Gym' })],
          ['plain'],
        );

        expect(opening.querySelector('.row-chevron')).withContext('the first row, with a chevron').not.toBeNull();
        expect(plain.querySelector('.row-chevron')).withContext('the second, without').toBeNull();
        const read = (row: HTMLElement) => {
          const text = (row.querySelector('.row-text') as HTMLElement).getBoundingClientRect();
          const details = (row.querySelector('.row-meta') as HTMLElement).getBoundingClientRect();
          return { nameLines: textLines(row.querySelector('.row-label') as HTMLElement), detailsFrom: details.top - text.top, height: text.height };
        };
        const [withChevron, without] = [read(opening), read(plain)];
        expect([withChevron.nameLines, without.nameLines]).withContext('the name on one line in both').toEqual([1, 1]);
        expect(Math.abs(withChevron.detailsFrom - without.detailsFrom))
          .withContext(`the details' start under the block's top, ${withChevron.detailsFrom} with the chevron and ${without.detailsFrom} without`)
          .toBeLessThanOrEqual(1);
        expect(Math.abs(withChevron.height - without.height))
          .withContext(`the block's height, ${withChevron.height} with the chevron and ${without.height} without`)
          .toBeLessThanOrEqual(1);
      });
    }

    for (const [locale, scale] of [['en', '1'], ['ja', '1.3']] as const) {
      it(`sets a name of one long word whole on the line under the chevron where it fits the column and not the space beside the chevron, in ${locale} at text size ${scale}`, () => {
        const WORD = 'Krankenversicherung';
        const long = [groupFor({ key: 'long', label: WORD })];
        const wide = layOut(600, locale, scale, long)[0];
        const wordWidth = firstLine(wide.querySelector('.row-label') as HTMLElement).width;
        const beside = wide.querySelector('.row-chevron');
        expect(beside).withContext('the chevron').not.toBeNull();
        if (!beside) return;
        const cost =
          firstLine(wide.querySelector('.row-label') as HTMLElement).left -
          (wide.querySelector('.row-text') as HTMLElement).getBoundingClientRect().left;
        expect(cost).withContext("what the chevron takes of the name's first line").toBeGreaterThan(4);

        const CHIP_AND_GAP_PX = 44;
        const row = layOut(Math.ceil(wordWidth) + 2 + CHIP_AND_GAP_PX, locale, scale, long)[0];
        const button = row.querySelector('.row-text') as HTMLElement;
        const label = row.querySelector('.row-label') as HTMLElement;
        const glyph = (row.querySelector('.row-chevron') as HTMLElement).getBoundingClientRect();
        const column = button.getBoundingClientRect();
        const word = firstLine(label);
        expect([wordWidth <= column.width, column.width < wordWidth + cost])
          .withContext(`a ${column.width}px column for a ${wordWidth}px word and a chevron that takes ${cost}px: wide enough for the word, not for both`)
          .toEqual([true, true]);
        expect(linesPerWord(label)).withContext('the word on one line, no character split from it').toEqual([{ word: WORD, lines: 1 }]);
        expect(glyph.left).withContext("the chevron at the column's start").toBeCloseTo(column.left, 0);
        expect(word.left).withContext("the word at the column's start").toBeCloseTo(column.left, 0);
        expect(word.top).withContext("the word under the chevron's own line").toBeGreaterThanOrEqual(glyph.bottom - 0.5);
        expect(word.right).withContext('the word inside the column').toBeLessThanOrEqual(column.right + 0.5);
        expect([getComputedStyle(label).overflow, getComputedStyle(button).overflow])
          .withContext('neither the label nor the opener cuts or scrolls its text')
          .toEqual(['visible', 'visible']);
        expect([button.scrollWidth <= button.clientWidth, row.scrollWidth <= row.clientWidth])
          .withContext('nothing runs past the opener or the row')
          .toEqual([true, true]);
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
