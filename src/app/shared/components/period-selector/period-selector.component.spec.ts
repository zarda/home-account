import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { FocusMonitor } from '@angular/cdk/a11y';
import { MatButtonToggle } from '@angular/material/button-toggle';
import { MatDatepicker, MatDatepickerInput } from '@angular/material/datepicker';
import { provideNativeDateAdapter } from '@angular/material/core';
import {
  PeriodSelectorComponent,
  PeriodSelection,
  defaultPeriodSelection,
} from './period-selector.component';
import { INTL_LOCALES, TranslationService } from '../../../core/services/translation.service';
import {
  PALETTES,
  accessibleDescription,
  accessibleName,
  atExtraLarge,
  catalogTranslator,
  channels,
  expectIndicatorInEveryPalette,
  expectTapsWithin,
  holdsShownWords,
  inPalette,
  keepThePageWhereFound,
  paintedBackground,
  pressKey,
  provideNoMotion,
  ratio,
  rulesUnder,
  settleAnimations,
  underRule,
  withAppCascade,
  endPast,
  gapAfter,
  summarizeViolations,
  runAxe,
} from '../../../core/services/testing';

/** Two selectors on one page, as nothing stops a page from holding. */
@Component({
  standalone: true,
  imports: [PeriodSelectorComponent],
  template: '<app-period-selector /><app-period-selector />',
})
class TwoPeriodSelectorsComponent {}

describe('PeriodSelectorComponent', () => {
  let fixture: ComponentFixture<PeriodSelectorComponent>;
  let component: PeriodSelectorComponent;
  let emitted: PeriodSelection[];

  const fakePicker = { close: jasmine.createSpy('close') } as unknown as MatDatepicker<Date>;

  beforeEach(async () => {
    const translation = jasmine.createSpyObj('TranslationService', ['t', 'getIntlLocale']);
    translation.t.and.callFake((key: string) => key);
    translation.getIntlLocale.and.returnValue('en-US');

    await TestBed.configureTestingModule({
      imports: [PeriodSelectorComponent],
      providers: [
        provideNoMotion(),
        provideNativeDateAdapter(),
        { provide: TranslationService, useValue: translation },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(PeriodSelectorComponent);
    component = fixture.componentInstance;
    emitted = [];
    component.selectionChange.subscribe((s: PeriodSelection) => emitted.push(s));
    fixture.detectChanges();
  });

  it('defaultPeriodSelection covers the current calendar month', () => {
    const sel = defaultPeriodSelection();
    const now = new Date();
    expect(sel.option).toBe('thisMonth');
    expect(sel.start.getDate()).toBe(1);
    expect(sel.start.getMonth()).toBe(now.getMonth());
    expect(sel.end.getMonth()).toBe(now.getMonth());
    expect(sel.end.getTime()).toBe(
      new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999).getTime());
  });

  it('does not emit on init — parents seed from defaultPeriodSelection()', () => {
    expect(emitted).toEqual([]);
  });

  it('names its quick-range group (real template)', () => {
    const group = (fixture.nativeElement as HTMLElement).querySelector('.period-toggle') as HTMLElement;

    expect(group.getAttribute('role')).toBe('radiogroup');
    expect(accessibleName(group)).toBe('dashboard.period');
  });

  it('emits calendar bounds when a quick range is chosen', () => {
    component.onToggleChange('lastMonth');

    expect(emitted.length).toBe(1);
    const sel = emitted[0];
    const now = new Date();
    const expectedStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    expect(sel.option).toBe('lastMonth');
    expect(sel.start.getTime()).toBe(expectedStart.getTime());
    expect(sel.end.getMonth()).toBe(expectedStart.getMonth());
    expect(sel.end.getMilliseconds()).toBe(999);
    expect(sel.label).toBe('');
  });

  it('emits a custom month with a localized label', () => {
    component.onMonthSelected(new Date(2026, 2, 15), fakePicker);

    expect(fakePicker.close).toHaveBeenCalled();
    const sel = emitted[0];
    expect(sel.option).toBe('custom');
    expect(sel.start.getTime()).toBe(new Date(2026, 2, 1).getTime());
    expect(sel.end.getDate()).toBe(31);
    expect(sel.label).toContain('2026');
    expect(sel.label).toContain('Mar');
    expect(component.isCustomPeriod()).toBeTrue();
  });

  it('emits a custom year spanning the full year', () => {
    component.onYearSelected(new Date(2025, 6, 1), fakePicker);

    const sel = emitted[0];
    expect(sel.start.getTime()).toBe(new Date(2025, 0, 1).getTime());
    expect(sel.end.getFullYear()).toBe(2025);
    expect(sel.end.getMonth()).toBe(11);
    expect(sel.label).toBe('2025');
  });

  it('clearing the custom period returns to This Month and emits', () => {
    component.onMonthSelected(new Date(2026, 2, 15), fakePicker);
    component.clearCustomPeriod();

    expect(emitted.length).toBe(2);
    expect(emitted[1].option).toBe('thisMonth');
    expect(component.isCustomPeriod()).toBeFalse();
    expect(component.customPeriodLabel()).toBe('');
  });

  describe("the chip's clear button (real template)", () => {
    const pinned = {
      en: { month: 'Clear Oct 2026', year: 'Clear 2025' },
      ja: { month: '2026年10月をクリア', year: '2025年をクリア' },
      tc: { month: '清除 2026年10月', year: '清除 2025年' },
    } as const;

    for (const locale of ['en', 'ja', 'tc'] as const) {
      it(`names the clear for the period it clears, in ${locale}`, () => {
        const translation = TestBed.inject(TranslationService) as jasmine.SpyObj<TranslationService>;
        translation.t.and.callFake(catalogTranslator(locale));
        translation.getIntlLocale.and.returnValue(INTL_LOCALES[locale]);
        const t = catalogTranslator(locale);

        const read = (chosen: 'month' | 'year') => {
          fixture.detectChanges();
          const chip = (fixture.nativeElement as HTMLElement).querySelector('.period-chip');
          const clear = chip?.querySelector<HTMLButtonElement>('.clear-btn') ?? null;
          expect(clear).withContext(`the clear on the ${chosen}'s chip`).not.toBeNull();
          const shown = chip!.querySelector('span')!.textContent!.trim();
          expect(shown).withContext(`the ${chosen}'s chip shows its period`).toBe(component.customPeriodLabel());
          const name = accessibleName(clear!);
          expect(holdsShownWords(name, shown, locale))
            .withContext(`"${name}" holds the chip's words, "${shown}", whole`)
            .toBeTrue();
          expect(name).withContext(`"${name}" closes nothing`).not.toBe(t('common.close'));
          expect(name).withContext(`the ${chosen}, pinned`).toBe(pinned[locale][chosen]);
          expect(name).toBe(catalogTranslator(locale, { strict: true })('dashboard.clearPeriod', { period: shown }));
        };

        component.onMonthSelected(new Date(2026, 9, 15), fakePicker);
        read('month');
        component.onYearSelected(new Date(2025, 6, 1), fakePicker);
        read('year');
      });
    }

    describe('where focus goes once the chip has gone', () => {
      const host = () => fixture.nativeElement as HTMLElement;
      const thisMonth = () => host().querySelector<HTMLButtonElement>('mat-button-toggle[value="thisMonth"] button');

      beforeEach(() => {
        component.onMonthSelected(new Date(2026, 9, 15), fakePicker);
        fixture.detectChanges();
        expect(host().isConnected).withContext('the selector, on the page').toBeTrue();
      });

      it('goes to the This Month toggle, checked, from the clear the user pressed', () => {
        const clear = host().querySelector<HTMLButtonElement>('.period-chip .clear-btn')!;
        clear.focus();
        expect(document.activeElement).withContext('the clear, focused').toBe(clear);

        clear.click();
        fixture.detectChanges();
        TestBed.tick();

        expect(host().querySelector('.period-chip')).withContext('the chip, gone').toBeNull();
        expect(thisMonth()?.getAttribute('aria-checked')).withContext('This Month, checked').toBe('true');
        expect(document.activeElement).withContext('focus, on This Month').toBe(thisMonth());
      });

      it("keeps a held Enter's repeats, as Chrome sends them, from This Month's toggle once the clear has handed it focus", () => {
        const clear = host().querySelector<HTMLButtonElement>('.period-chip .clear-btn')!;
        clear.focus();

        clear.click();
        fixture.detectChanges();
        TestBed.tick();

        expect(document.activeElement).withContext('focus, on This Month').toBe(thisMonth());
        const toggle = fixture.debugElement
          .query(By.css('mat-button-toggle[value="thisMonth"]'))
          .componentInstance as MatButtonToggle;
        const heard = jasmine.createSpy('This Month pressed');
        const listening = toggle.change.subscribe(heard);
        try {
          const repeat = pressKey(document.activeElement!, 'Enter', { repeat: true, legacyKeyCode: true });
          expect(repeat.defaultPrevented).withContext("a held Enter's repeat, cancelled").toBeTrue();
          expect(heard)
            .withContext("the toggle group's own Enter handling, never reached by that repeat")
            .not.toHaveBeenCalled();
        } finally {
          listening.unsubscribe();
        }
      });

      it('stays where it is when the clear did not hold it (pin)', () => {
        const calendar = host().querySelector<HTMLButtonElement>('.picker-btn')!;
        calendar.focus();

        component.clearCustomPeriod();
        fixture.detectChanges();
        TestBed.tick();

        expect(host().querySelector('.period-chip')).withContext('the chip, gone').toBeNull();
        expect(document.activeElement).withContext('focus, on the calendar button still').toBe(calendar);
      });
    });

    it("grows the clear's box with the text: 1.5rem, 31.2px a side at Extra large, round a glyph the scale already sizes", () => {
      component.onMonthSelected(new Date(2026, 9, 15), fakePicker);
      fixture.detectChanges();
      atExtraLarge(fixture);

      const clear = (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>('.period-chip .clear-btn')!;
      withAppCascade(() => {
        const box = clear.getBoundingClientRect();
        expect(box.width).withContext("the clear's box's width").toBeCloseTo(31.2, 1);
        expect(box.height).withContext("the clear's box's height").toBeCloseTo(31.2, 1);
        const glyph = clear.querySelector('mat-icon')!.getBoundingClientRect();
        expect(glyph.width).withContext("the glyph's width, 1rem").toBeCloseTo(20.8, 1);
        expect(glyph.width).withContext('the glyph inside its box').toBeLessThanOrEqual(box.width);
      });
    });

    describe('where a tap on it lands', () => {
      keepThePageWhereFound();

      it("the chip's clear, a 24px box, takes a tap 20px from its centre each way, in a phone page's 16px gutter", () => {
        const host = fixture.nativeElement as HTMLElement;
        host.style.padding = '16px';
        component.onMonthSelected(new Date(2026, 9, 15), fakePicker);
        fixture.detectChanges();

        const clear = host.querySelector<HTMLElement>('.period-chip .clear-btn');
        expect(clear).withContext("the chip's clear").not.toBeNull();
        if (!clear) return;
        const box = clear.getBoundingClientRect();
        expect(box.width).withContext("the clear's box's width").toBeCloseTo(24, 0);
        expect(box.height).withContext("the clear's box's height").toBeCloseTo(24, 0);
        expectTapsWithin(clear, 40);
      });
    });
  });

  describe('the calendar button says what it opens, and the period chosen as its description (real template)', () => {
    /**
     * Each case builds its selector after it has set the language: the
     * translate pipe keeps the words it first gave a key, and the selector
     * built before each case was given the keys themselves.
     */
    const pinned = {
      en: { name: 'Choose a month or year', month: 'Oct 2026', year: '2025' },
      ja: { name: '月または年を選択', month: '2026年10月', year: '2025年' },
      tc: { name: '選擇月份或年份', month: '2026年10月', year: '2025年' },
    } as const;
    const calendarOf = (each: ComponentFixture<PeriodSelectorComponent>) =>
      (each.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('.picker-btn')!;
    const chipLabelOf = (each: ComponentFixture<PeriodSelectorComponent>) =>
      (each.nativeElement as HTMLElement).querySelector<HTMLElement>('.period-chip > span');

    for (const locale of ['en', 'ja', 'tc'] as const) {
      it(`is named for its menu with no period, described by the chip after a month and after a year, and by nothing once the chip is cleared, in ${locale}`, () => {
        const translation = TestBed.inject(TranslationService) as jasmine.SpyObj<TranslationService>;
        translation.t.and.callFake(catalogTranslator(locale));
        translation.getIntlLocale.and.returnValue(INTL_LOCALES[locale]);
        const t = catalogTranslator(locale, { strict: true });
        fixture = TestBed.createComponent(PeriodSelectorComponent);
        component = fixture.componentInstance;
        fixture.detectChanges();
        const calendar = calendarOf(fixture);

        const named = (when: string) => {
          expect(accessibleName(calendar)).withContext(`the name ${when}`).toBe(t('dashboard.choosePeriod'));
          expect(accessibleName(calendar)).withContext(`the name ${when}, pinned`).toBe(pinned[locale].name);
          expect(accessibleName(calendar)).withContext(`the name ${when} is not its menu's first entry`)
            .not.toBe(t('dashboard.selectMonth'));
        };
        const undescribed = (when: string) => {
          expect(calendar.hasAttribute('aria-describedby')).withContext(`an aria-describedby ${when}`).toBeFalse();
          expect(accessibleDescription(calendar)).withContext(`a description ${when}`).toBe('');
        };
        const described = (chosen: 'month' | 'year') => {
          fixture.detectChanges();
          const label = chipLabelOf(fixture);
          expect(label).withContext(`the ${chosen}'s chip label`).not.toBeNull();
          expect(label!.id).withContext(`the ${chosen}'s chip label has an id`).not.toBe('');
          expect(calendar.getAttribute('aria-describedby')).withContext(`with a ${chosen}, points at the chip's label`)
            .toBe(label!.id);
          expect(accessibleDescription(calendar)).withContext(`with a ${chosen}, the chip's words`)
            .toBe(label!.textContent!.trim());
          expect(accessibleDescription(calendar)).withContext(`with a ${chosen}, pinned`).toBe(pinned[locale][chosen]);
          named(`with a ${chosen}`);
        };

        named('with no period');
        undescribed('with no period');

        component.onMonthSelected(new Date(2026, 9, 15), fakePicker);
        described('month');
        component.onYearSelected(new Date(2025, 6, 1), fakePicker);
        described('year');

        (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('.period-chip .clear-btn')!.click();
        fixture.detectChanges();
        expect(chipLabelOf(fixture)).withContext('the chip, cleared').toBeNull();
        named('once cleared');
        undescribed('once cleared');

        component.onMonthSelected(new Date(2026, 9, 15), fakePicker);
        fixture.detectChanges();
        component.onToggleChange('lastMonth');
        fixture.detectChanges();
        undescribed('once a quick range took the period over');
      });

      it(`describes each of two selectors on one page by its own chip, in ${locale}`, () => {
        const translation = TestBed.inject(TranslationService) as jasmine.SpyObj<TranslationService>;
        translation.t.and.callFake(catalogTranslator(locale));
        translation.getIntlLocale.and.returnValue(INTL_LOCALES[locale]);
        const page = TestBed.createComponent(TwoPeriodSelectorsComponent);
        page.detectChanges();
        const [first, second] = page.debugElement.queryAll(By.directive(PeriodSelectorComponent));
        (first.componentInstance as PeriodSelectorComponent).onMonthSelected(new Date(2026, 9, 15), fakePicker);
        (second.componentInstance as PeriodSelectorComponent).onYearSelected(new Date(2025, 6, 1), fakePicker);
        page.detectChanges();

        const calendar = (each: typeof first) => (each.nativeElement as HTMLElement).querySelector('.picker-btn')!;
        const ids = [first, second]
          .map(each => (each.nativeElement as HTMLElement).querySelector('.period-chip > span')?.id);
        expect(ids.every(id => !!id)).withContext(`both chip labels have ids: ${ids}`).toBeTrue();
        expect(ids[0]).withContext('the two ids differ').not.toBe(ids[1]);
        expect(ids.map(id => document.querySelectorAll(`[id="${id}"]`).length))
          .withContext('each id is on the page once').toEqual([1, 1]);
        expect([first, second].map(each => calendar(each).getAttribute('aria-describedby')))
          .withContext('each button points at its own chip').toEqual(ids as string[]);
        expect(accessibleDescription(calendar(first))).withContext('the first, its month').toBe(pinned[locale].month);
        expect(accessibleDescription(calendar(second))).withContext('the second, its year').toBe(pinned[locale].year);
      });
    }
  });

  describe('the focus indicator of the quick ranges (real template)', () => {
    it('This Month, checked, and Last Month, not: shown, in its own text colour, 3:1 on the pill and cut off by nothing, in every palette', () => {
      const host = fixture.nativeElement as HTMLElement;
      try {
        for (const [value, state] of [['thisMonth', 'checked'], ['lastMonth', 'not checked']] as const) {
          const toggle = host.querySelector<HTMLElement>(`mat-button-toggle[value="${value}"]`);
          const button = toggle?.querySelector<HTMLElement>('button.mat-button-toggle-button') ?? null;
          const layer = toggle?.querySelector('.mat-button-toggle-focus-overlay') ?? null;
          expect(button).withContext(`${value}: its button`).not.toBeNull();
          expect(layer).withContext(`${value}: its focus state layer`).not.toBeNull();
          if (!toggle || !button || !layer) continue;
          expect(button.getAttribute('aria-checked')).withContext(`${value}: ${state}`).toBe(String(state === 'checked'));
          TestBed.inject(FocusMonitor).focusVia(button, 'keyboard');
          fixture.detectChanges();
          expect(toggle.classList).withContext(`${value}: focused by the keyboard`).toContain('cdk-keyboard-focused');
          expectIndicatorInEveryPalette(toggle, `${value}, ${state}`, {
            parts: { indicator: button, layer, layerPart: '' },
          });
        }
      } finally {
        (document.activeElement as HTMLElement | null)?.blur();
      }
    });
  });

  describe("the chosen period's tick (real template)", () => {
    const PHONE = 'max-width: 599.98px';

    const host = () => fixture.nativeElement as HTMLElement;
    const segments = () => Array.from(host().querySelectorAll<HTMLElement>('mat-button-toggle'));
    const wrapperOf = (segment: HTMLElement) =>
      segment.querySelector<HTMLElement>('.mat-button-toggle-checkbox-wrapper');

    /** The tick's mark: the pseudo-checkbox's `::after`, drawn by its two borders. */
    const markOf = (segment: HTMLElement) => {
      const pseudo = segment.querySelector<HTMLElement>('.mat-button-toggle-checkbox-wrapper mat-pseudo-checkbox');
      return pseudo ? getComputedStyle(pseudo, '::after') : null;
    };

    /** The segments that show a tick: a wrapper with room and a mark drawn in it. */
    const ticked = () =>
      segments().filter(segment => {
        const wrapper = wrapperOf(segment);
        const mark = markOf(segment);
        return !!wrapper && wrapper.getBoundingClientRect().width > 0 && !!mark
          && mark.opacity === '1' && parseFloat(mark.borderBottomWidth) > 0 && parseFloat(mark.borderLeftWidth) > 0;
      }).map(segment => segment.getAttribute('value'));

    /** Runs `fn` at a phone width: a 224px host, the short labels, and the phone rules laid on. */
    async function atPhoneWidth(fn: () => void): Promise<void> {
      host().style.display = 'block';
      host().style.width = '224px';
      host().querySelectorAll<HTMLElement>('.desktop-label').forEach(label => (label.style.display = 'none'));
      host().querySelectorAll<HTMLElement>('.mobile-label').forEach(label => (label.style.display = 'inline'));
      const labels = Array.from(host().querySelectorAll<HTMLElement>('.mat-button-toggle-label-content'));
      try {
        await underRule(
          rulesUnder(PHONE, text => text.includes('.period-toggle') && text.includes('mat-button-toggle-label-content'))[0],
          labels, 'the phone rule for the strip labels', () =>
            underRule(rulesUnder(PHONE, text => /\.period-toggle\b.*mat-button-toggle(?!-)/.test(text))[0], segments(),
              'the phone rule for the strip segments', fn)
        );
      } finally {
        host().removeAttribute('style');
        host().querySelectorAll<HTMLElement>('.desktop-label, .mobile-label').forEach(label => label.removeAttribute('style'));
      }
    }

    function expectTheTick(where: string): void {
      expect(ticked()).withContext(`${where}: the segments with a tick`).toEqual(['thisMonth']);
      const chosen = segments()[0];
      const mark = markOf(chosen);
      expect(mark).withContext(`${where}: the chosen segment's mark`).not.toBeNull();
      if (!mark) return;
      const tick = channels(mark.color);
      expect(tick.alpha).withContext(`${where}: the tick's alpha`).toBe(1);
      expect(ratio(tick.rgb, paintedBackground(chosen)))
        .withContext(`${where}: the tick against the chosen segment's fill`)
        .toBeGreaterThanOrEqual(3);
      const box = chosen.querySelector<HTMLElement>('.mat-button-toggle-checkbox-wrapper mat-pseudo-checkbox');
      expect(box).withContext(`${where}: the box the tick is drawn in`).not.toBeNull();
      if (!box) return;
      const under = paintedBackground(box);
      expect(ratio(tick.rgb, under))
        .withContext(`${where}: the tick against what is painted under it, the box's own fill over its wrapper's, the button's and the segment's (${under.join(', ')})`)
        .toBeGreaterThanOrEqual(3);
      for (let each: HTMLElement | null = box; each && each !== chosen; each = each.parentElement) {
        expect(getComputedStyle(each).opacity)
          .withContext(`${where}: ${each.tagName.toLowerCase()}.${String(each.className).split(' ')[0]}, between the tick and the segment, at full strength`)
          .toBe('1');
      }
    }

    for (const palette of PALETTES) {
      it(`holds Material's tick in the chosen segment and in no other, 3:1 on its fill and on the surface under its box, at a desktop width, in ${palette.name}`, () => {
        withAppCascade(() => inPalette(palette.classes, () => {
          settleAnimations(document);
          expectTheTick(`desktop, ${palette.name}`);
        }));
      });

      it(`holds Material's tick in the chosen segment and in no other, 3:1 on its fill and on the surface under its box, at a phone width, in ${palette.name}`, async () => {
        await atPhoneWidth(() => withAppCascade(() => inPalette(palette.classes, () => {
          settleAnimations(document);
          expectTheTick(`phone, ${palette.name}`);
        })));
      });
    }

    it('holds no tick on any period while a custom month is chosen', () => {
      component.onMonthSelected(new Date(2026, 2, 1), fakePicker);
      fixture.detectChanges();

      expect(segments().filter(segment => segment.classList.contains('mat-button-toggle-checked')).length).toBe(0);
      expect(ticked()).toEqual([]);
    });

    it('moves the tick to the segment the user clicks', () => {
      expect(ticked()).toEqual(['thisMonth']);

      segments()[3].querySelector<HTMLElement>('.mat-button-toggle-button')!.click();
      fixture.detectChanges();

      expect(component.selectedPeriod()).toBe('thisYear');
      expect(ticked()).toEqual(['thisYear']);
    });
  });

  describe('hands focus back to the calendar button once a picker its menu opened closes (real template)', () => {
    /** The window from the start of `from`'s day to the last millisecond of `last`'s, as times. */
    const through = (from: Date, last: Date) => [
      new Date(from.getFullYear(), from.getMonth(), from.getDate()).getTime(),
      new Date(last.getFullYear(), last.getMonth(), last.getDate(), 23, 59, 59, 999).getTime(),
    ];

    const pickers = [
      {
        picker: 'month',
        entry: 'dashboard.selectMonth',
        held: (now: Date) =>
          through(new Date(now.getFullYear(), now.getMonth(), 1), new Date(now.getFullYear(), now.getMonth() + 1, 0)),
      },
      {
        picker: 'year',
        entry: 'dashboard.selectYear',
        held: (now: Date) => through(new Date(now.getFullYear(), 0, 1), new Date(now.getFullYear(), 11, 31)),
      },
    ] as const;

    /** A key on the calendar's focused cell, with the legacy keyCode Material's calendar and its overlay read. */
    const keyOnCell = (cell: Element, type: 'keydown' | 'keyup', key: 'Escape' | 'Enter') =>
      cell.dispatchEvent(
        new KeyboardEvent(type, { key, keyCode: key === 'Escape' ? 27 : 13, bubbles: true, cancelable: true })
      );

    /** An element as a failure names it: its tag and its classes. */
    const nameOf = (el: Element | null) =>
      el ? `${el.tagName.toLowerCase()}${[...el.classList].map(each => `.${each}`).join('')}` : 'nothing';

    /** Lets the menu leave the page and the calendar focus its active cell, each a task after a render. */
    const settle = async () => {
      fixture.detectChanges();
      TestBed.tick();
      await new Promise(resolve => setTimeout(resolve));
      fixture.detectChanges();
    };

    /**
     * Opens the calendar button's menu by the keyboard and chooses `entry` by
     * Enter, as a keyboard user does, and gives back the button and the
     * calendar cell holding focus once the menu, the entry with it, has left
     * the page.
     */
    const openFromTheMenu = async (entry: string) => {
      const button = (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('.picker-btn');
      expect(button).withContext('the calendar button').not.toBeNull();
      button!.focus();
      pressKey(button!, 'Enter', { legacyKeyCode: true });
      fixture.detectChanges();
      TestBed.tick();
      expect(button!.getAttribute('aria-expanded')).withContext("the calendar button's menu, open").toBe('true');
      const item = [...document.querySelectorAll<HTMLElement>('.mat-mdc-menu-panel .mat-mdc-menu-item')]
        .find(each => each.querySelector(':scope > span')?.textContent?.trim() === entry);
      expect(item).withContext(`the menu's ${entry}`).toBeDefined();
      item!.focus();
      pressKey(item!, 'Enter', { legacyKeyCode: true });
      await settle();
      expect(item!.isConnected).withContext('the entry, gone with its menu').toBeFalse();
      const cell = document.activeElement as HTMLElement;
      expect(cell.matches('.mat-datepicker-content .mat-calendar-body-active'))
        .withContext(`focus, on the calendar's active cell, found on ${nameOf(cell)}`)
        .toBeTrue();
      return { button: button!, cell };
    };

    afterEach(() => {
      (document.activeElement as HTMLElement | null)?.blur();
    });

    for (const { picker, entry, held } of pickers) {
      it(`the ${picker} picker, closed by Escape`, async () => {
        const { button, cell } = await openFromTheMenu(entry);

        keyOnCell(cell, 'keydown', 'Escape');
        await settle();

        expect(document.querySelector('.mat-datepicker-content')).withContext('the picker, closed').toBeNull();
        expect(emitted).withContext('no period chosen').toEqual([]);
        expect(document.activeElement)
          .withContext(`focus, on the calendar button, found on ${nameOf(document.activeElement)}`)
          .toBe(button);
      });

      it(`the ${picker} picker, closed by a pick`, async () => {
        const { button, cell } = await openFromTheMenu(entry);

        pressKey(cell, 'Enter', { legacyKeyCode: true });
        keyOnCell(cell, 'keyup', 'Enter');
        await settle();

        expect(document.querySelector('.mat-datepicker-content')).withContext('the picker, closed').toBeNull();
        expect(emitted.length).withContext(`the ${picker} picked, emitted once`).toBe(1);
        expect(emitted[0]?.option).withContext(`the ${picker} picked, a custom period`).toBe('custom');
        expect([emitted[0]?.start.getTime(), emitted[0]?.end.getTime()])
          .withContext(`the ${picker} the calendar held active, chosen`)
          .toEqual(held(new Date()));
        expect(document.activeElement)
          .withContext(`focus, on the calendar button, found on ${nameOf(document.activeElement)}`)
          .toBe(button);
      });
    }
  });

  describe("the quick ranges' phone labels, which name ranges and no month (real template)", () => {
    const pinned = {
      en: ['Month', 'Last', '3M', 'Year'],
      ja: ['今月', '先月', '3ヶ月', '年'],
      tc: ['本月', '上月', '3個月', '年'],
    } as const;

    /** Every month's name in `locale`, as Intl writes it short and long. */
    const monthNames = (locale: (typeof INTL_LOCALES)[keyof typeof INTL_LOCALES]) =>
      Array.from({ length: 12 }, (_, month) =>
        (['short', 'long'] as const).map(width =>
          new Intl.DateTimeFormat(locale, { month: width }).format(new Date(2026, month, 1))
        )
      ).flat();

    for (const locale of ['en', 'ja', 'tc'] as const) {
      it(`reads each range's phone label as the range, none of them a month's name, in ${locale}`, () => {
        const translation = TestBed.inject(TranslationService) as jasmine.SpyObj<TranslationService>;
        translation.t.and.callFake(catalogTranslator(locale, { strict: true }));
        translation.getIntlLocale.and.returnValue(INTL_LOCALES[locale]);
        fixture.destroy();
        fixture = TestBed.createComponent(PeriodSelectorComponent);
        fixture.detectChanges();

        const labels = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('.period-toggle .mobile-label'), label =>
          label.textContent?.trim() ?? ''
        );
        const months = monthNames(INTL_LOCALES[locale]);
        expect(labels.filter(label => months.includes(label)))
          .withContext(`the phone labels that read as a month's name in ${locale}, beside ${months.slice(0, 4).join(', ')}…`)
          .toEqual([]);
        expect(labels).withContext(`the phone labels in ${locale}, pinned`).toEqual([...pinned[locale]]);
      });
    }
  });

  describe('where each picker opens, against the calendar button its menu hangs from (real template)', () => {
    afterEach(() => {
      (document.activeElement as HTMLElement | null)?.blur();
      document.querySelectorAll('.cdk-overlay-container').forEach(node => node.remove());
    });

    for (const [picker, entry] of [['month', 'dashboard.selectMonth'], ['year', 'dashboard.selectYear']] as const) {
      it(`opens the ${picker} picker under the button, from its left edge, not over the window's top corner`, async () => {
        const host = fixture.nativeElement as HTMLElement;
        Object.assign(host.style, { position: 'fixed', top: '0px', left: '16px', width: '320px' });
        const button = host.querySelector<HTMLButtonElement>('.picker-btn');
        expect(button).withContext('the calendar button').not.toBeNull();
        if (!button) return;

        button.click();
        fixture.detectChanges();
        TestBed.tick();
        const item = [...document.querySelectorAll<HTMLElement>('.mat-mdc-menu-panel .mat-mdc-menu-item')]
          .find(each => each.querySelector(':scope > span')?.textContent?.trim() === entry);
        expect(item).withContext(`the menu's ${entry}`).toBeDefined();
        item?.click();
        fixture.detectChanges();
        TestBed.tick();
        await new Promise(resolve => setTimeout(resolve));

        const pane = document.querySelector('.mat-datepicker-content')?.closest('.cdk-overlay-pane');
        expect(pane).withContext(`the ${picker} picker's pane`).not.toBeNull();
        if (!pane) return;
        const at = pane.getBoundingClientRect();
        const by = button.getBoundingClientRect();
        const reading = `pane ${at.left},${at.top} ${at.width}x${at.height}; button ${by.left},${by.top} ${by.width}x${by.height}; window ${innerWidth}x${innerHeight}`;
        expect(innerHeight - 8 - by.bottom)
          .withContext(`the room under the button inside the overlay's 8px margin, which this case needs for the pane (${reading})`)
          .toBeGreaterThanOrEqual(at.height);
        expect(at.top).withContext(`the pane's top, on the button's foot (${reading})`).toBeCloseTo(by.bottom, 0);
        expect(at.left).withContext(`the pane's left edge, on the button's (${reading})`).toBeCloseTo(by.left, 0);
      });
    }
  });

  describe("the two pickers' inputs, which a reader never meets (real template)", () => {
    it("holds the month and the year picker's inputs to the calendar button's box, out of sight and of the accessibility tree, taking no focus and no press, the selector clean under axe", async () => {
      const host = fixture.nativeElement as HTMLElement;
      const button = host.querySelector<HTMLButtonElement>('.picker-btn');
      const anchor = button?.parentElement;
      expect(button).withContext('the calendar button').not.toBeNull();
      if (!button || !anchor) return;

      const box = (el: Element) => {
        const { left, top, width, height } = el.getBoundingClientRect();
        return [left, top, width, height];
      };
      const inputs = [...host.querySelectorAll<HTMLInputElement>('input.picker-origin')];
      expect(inputs.map(input => input.parentElement === anchor))
        .withContext("the month and the year inputs, each in the button's anchor")
        .toEqual([true, true]);
      expect(host.querySelectorAll('input').length).withContext("the selector's inputs, these two and no other").toBe(2);
      for (const [index, input] of inputs.entries()) {
        const which = `the ${['month', 'year'][index]} picker's input`;
        box(input).forEach((value, side) =>
          expect(value)
            .withContext(`${which}: ${['left', 'top', 'width', 'height'][side]}, against the button's (${box(input)} against ${box(button)})`)
            .toBeCloseTo(box(button)[side], 0)
        );
        expect(getComputedStyle(input).visibility).withContext(`${which}: out of sight and of the accessibility tree`).toBe('hidden');
        input.focus();
        expect(document.activeElement === input).withContext(`${which}: focus, which it does not take`).toBeFalse();
      }

      const [left, top, width, height] = box(button);
      const pressed = document.elementFromPoint(left + width / 2, top + height / 2);
      expect(pressed === button || button.contains(pressed))
        .withContext(`a press at the button's centre, on the button, found on ${pressed?.tagName.toLowerCase()}`)
        .toBeTrue();
      expect(summarizeViolations(await runAxe(host))).withContext('axe, over the selector').toEqual([]);
    });
  });

  describe("the calendar button's row, which ends at what it draws last (real template)", () => {
    const partsOf = () => {
      const host = fixture.nativeElement as HTMLElement;
      const row = host.querySelector<HTMLElement>('.custom-period-picker')!;
      return { row, button: host.querySelector<HTMLElement>('.picker-btn')!, chip: host.querySelector<HTMLElement>('.period-chip') };
    };

    for (const dir of ['ltr', 'rtl'] as const) {
      describe(`read ${dir}`, () => {
        beforeEach(() => {
          (fixture.nativeElement as HTMLElement).dir = dir;
        });

        it('ends at the calendar button with no custom period chosen', () => {
          const { row, button, chip } = partsOf();
          expect(chip).withContext('the chip, not drawn').toBeNull();
          expect(getComputedStyle(row).direction).withContext("the row's direction").toBe(dir);
          expect(endPast(row, button)).withContext("the row's end past the calendar button's, px").toBeCloseTo(0, 0);
        });

        it("stands a chosen month's chip one gap after the calendar button", () => {
          component.onMonthSelected(new Date(2026, 2, 1), fakePicker);
          fixture.detectChanges();
          const { row, button, chip } = partsOf();
          expect(chip).withContext('the chip').not.toBeNull();
          if (!chip) return;
          expect(gapAfter(row, button, chip))
            .withContext("the chip's start past the calendar button's end, against the row's gap, px")
            .toBeCloseTo(parseFloat(getComputedStyle(row).columnGap), 0);
          expect(endPast(row, chip)).withContext("the row's end past the chip's, px").toBeCloseTo(0, 0);
        });
      });
    }
  });

  describe('picker bounds', () => {
    const year = new Date().getFullYear();
    const endOfNextYear = new Date(year + 1, 11, 31, 23, 59, 59, 999);

    const pickerInputs = () =>
      fixture.debugElement
        .queryAll(By.directive(MatDatepickerInput))
        .map(node => node.injector.get(MatDatepickerInput) as MatDatepickerInput<Date>);

    const yearCell = (value: number) =>
      Array.from(document.querySelectorAll<HTMLElement>('.mat-calendar-body-cell'))
        .find(cell => cell.textContent?.trim() === String(value));

    afterEach(() => {
      document.querySelectorAll('.cdk-overlay-container').forEach(node => node.remove());
    });

    it('gives both pickers the floor\'s month and 31 December next year', () => {
      fixture.componentRef.setInput('floor', new Date(year - 2, 5, 15, 9));
      fixture.detectChanges();

      const inputs = pickerInputs();
      expect(inputs.length).toBe(2);
      for (const input of inputs) {
        expect(input.min).toEqual(new Date(year - 2, 5, 1));
        expect(input.max).toEqual(endOfNextYear);
      }
    });

    it('caps both pickers and leaves the floor open with no floor input', () => {
      const inputs = pickerInputs();
      expect(inputs.length).toBe(2);
      for (const input of inputs) {
        expect(input.min).toBeNull();
        expect(input.max).toEqual(endOfNextYear);
      }
    });

    it('disables the years before the floor and offers none past next year', () => {
      fixture.componentRef.setInput('floor', new Date(year - 2, 5, 15));
      fixture.detectChanges();

      component.openYearPicker();
      fixture.detectChanges();

      expect(yearCell(year - 3)?.getAttribute('aria-disabled')).toBe('true');
      expect(yearCell(year - 2)?.getAttribute('aria-disabled')).toBeNull();
      expect(yearCell(year)?.getAttribute('aria-disabled')).toBeNull();
      expect(yearCell(year + 1)?.getAttribute('aria-disabled')).toBeNull();
      expect(yearCell(year + 2)).toBeUndefined();
      expect(document.querySelector('.mat-calendar-next-button')?.getAttribute('aria-disabled'))
        .toBe('true');
    });
  });
});
