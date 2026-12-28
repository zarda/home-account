import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideNativeDateAdapter } from '@angular/material/core';
import { MatDatepicker } from '@angular/material/datepicker';

import { PeriodSelectorComponent } from './period-selector.component';
import { TranslationService } from '../../../core/services/translation.service';
import {
  afterTwoFrames,
  atExtraLarge,
  catalogTranslationStub,
  expectOneRule,
  pinToggleFace,
  provideNoMotion,
  rulesUnder,
  textLines,
  underRule,
  needsMotion,
} from '../../../core/services/testing';

/** Real en.json dashboard.* strings — the short labels below the tablet breakpoint. */
const LABELS: Record<string, string> = {
  'dashboard.thisMonthShort': 'Month',
  'dashboard.thisMonth': 'This Month',
  'dashboard.lastMonthShort': 'Last',
  'dashboard.lastMonth': 'Last Month',
  'dashboard.last3MonthsShort': '3M',
  'dashboard.last3Months': '3 Months',
  'dashboard.thisYearShort': 'Year',
  'dashboard.thisYear': 'This Year',
  'dashboard.choosePeriod': 'Choose a month or year',
};

/** The narrow-phone group width #452 was measured on. */
const HOST_WIDTH_PX = 343;

/** A desktop-width row — wide enough that the toggle must stop at its own content width. */
const DESKTOP_HOST_WIDTH_PX = 900;

@Component({
  standalone: true,
  imports: [PeriodSelectorComponent],
  template: `<div [style.width.px]="width"><app-period-selector /></div>`,
})
class PeriodSelectorOverflowProbeComponent {
  width = HOST_WIDTH_PX;
}

describe('overflow guard: the period selector', () => {
  let fixture: ComponentFixture<PeriodSelectorOverflowProbeComponent>;
  let host: HTMLElement;

  async function setUp(): Promise<void> {
    const mockTranslationService = jasmine.createSpyObj('TranslationService', ['t']);
    mockTranslationService.t.and.callFake((key: string) => LABELS[key] ?? key);

    await TestBed.configureTestingModule({
      imports: [PeriodSelectorOverflowProbeComponent],
      providers: [
        provideNoMotion(),
        provideNativeDateAdapter(),
        { provide: TranslationService, useValue: mockTranslationService },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(PeriodSelectorOverflowProbeComponent);
    host = fixture.nativeElement as HTMLElement;
    document.body.appendChild(host);
  }

  afterEach(() => {
    document.documentElement.style.removeProperty('--app-font-scale');
    host?.remove();
  });

  function toggleGroup(): HTMLElement {
    return host.querySelector('.period-toggle') as HTMLElement;
  }

  function scroller(): HTMLElement {
    return host.querySelector('.period-toggle-scroller') as HTMLElement;
  }

  function pickerButton(): HTMLElement {
    return host.querySelector('.picker-btn') as HTMLElement;
  }

  it('keeps the calendar button beside the toggle group at the Extra large font scale', async () => {
    document.documentElement.style.setProperty('--app-font-scale', '1.3');
    await setUp();
    fixture.detectChanges();

    const group = toggleGroup().getBoundingClientRect();
    const button = pickerButton().getBoundingClientRect();

    expect(Math.abs(button.top - group.top))
      .withContext("calendar button top vs toggle group top: a whole row lower once the picker no longer shares the group's row (#452)")
      .toBeLessThanOrEqual(1);

    const segments = Array.from(toggleGroup().querySelectorAll('mat-button-toggle')) as HTMLElement[];
    for (const segment of segments) {
      expect(Math.abs(segment.getBoundingClientRect().top - group.top))
        .withContext(`segment "${segment.textContent?.trim()}" top vs group top`)
        .toBeLessThanOrEqual(1);
    }

    expect(toggleGroup().getBoundingClientRect().width)
      .withContext('pill width vs scroller.scrollWidth — the pill never spills past its scroller')
      .toBeLessThanOrEqual(scroller().scrollWidth + 1);
  });

  it("makes the chosen segment wider than its neighbours by its tick, and keeps its words whole", async () => {
    await setUp();
    fixture.detectChanges();
    const selector = fixture.debugElement.query(By.directive(PeriodSelectorComponent))
      .componentInstance as PeriodSelectorComponent;
    const segments = () => Array.from(toggleGroup().querySelectorAll<HTMLElement>('mat-button-toggle'));
    const widths = () => segments().map(segment => segment.getBoundingClientRect().width);

    selector.onToggleChange('lastMonth');
    fixture.detectChanges();
    const unchosen = widths();
    selector.onToggleChange('thisMonth');
    fixture.detectChanges();
    unchosen[1] = widths()[1];

    for (const option of ['thisMonth', 'last3Months'] as const) {
      selector.onToggleChange(option);
      fixture.detectChanges();

      const checked = segments().filter(segment => segment.classList.contains('mat-button-toggle-checked'));
      expect(checked.length).withContext(`one segment selected for ${option}`).toBe(1);
      const chosen = checked[0];
      if (!chosen) continue;
      expect(chosen.getAttribute('value')).withContext(`checked segment for ${option}`).toBe(option);
      const index = segments().indexOf(chosen);

      const button = chosen.querySelector('.mat-button-toggle-button') as HTMLElement;
      const wrapper = chosen.querySelector('.mat-button-toggle-checkbox-wrapper') as HTMLElement | null;
      expect(wrapper).withContext(`${option}: the tick's box`).not.toBeNull();
      if (!wrapper) continue;
      const tick = wrapper.getBoundingClientRect();
      const buttonBox = button.getBoundingClientRect();
      expect(tick.width).withContext(`${option}: the tick's width`).toBe(18);

      expect(widths()[index] - unchosen[index])
        .withContext(`${option}: the chosen segment's width less its width unchosen, against the tick's box and inset`)
        .toBeCloseTo(tick.right - buttonBox.left, 0);
      widths().forEach((width, i) => {
        if (i === index) return;
        expect(width).withContext(`${option}: neighbour ${i} keeps its width`).toBeCloseTo(unchosen[i], 1);
      });

      const label = chosen.querySelector('.mat-button-toggle-label-content') as HTMLElement;
      expect(label.scrollWidth).withContext(`${option}: the label's scrollWidth vs clientWidth`).toBeLessThanOrEqual(label.clientWidth);
      const words = (chosen.querySelector('.desktop-label') as HTMLElement).getBoundingClientRect();
      expect(words.width).withContext(`${option}: the words are shown`).toBeGreaterThan(0);
      expect(tick.right).withContext(`${option}: the tick ends before the words start`).toBeLessThan(words.left);
      expect(words.right).withContext(`${option}: the words end inside the segment`).toBeLessThanOrEqual(chosen.getBoundingClientRect().right);
    }
  });

  it('stops the toggle group at its content width on a desktop row, at the default scale', async () => {
    await setUp();
    fixture.componentInstance.width = DESKTOP_HOST_WIDTH_PX;
    fixture.detectChanges();

    const toggle = toggleGroup();
    const scrollerEl = scroller();
    const scrollerRect = scrollerEl.getBoundingClientRect();
    const buttonRect = pickerButton().getBoundingClientRect();

    expect(scrollerEl.scrollWidth)
      .withContext('scroller scrollWidth vs clientWidth — no internal overflow left uncapped')
      .toBe(scrollerEl.clientWidth);
    expect(scrollerRect.width)
      .withContext('scroller width ballooning to fill the desktop row (#452 P2 regression)')
      .toBeLessThan(450);

    expect(buttonRect.left - scrollerRect.right)
      .withContext('gap between the scroller and calendar button on the desktop row')
      .toBeGreaterThanOrEqual(7);
    expect(buttonRect.left - scrollerRect.right)
      .withContext('gap between the scroller and calendar button on the desktop row')
      .toBeLessThanOrEqual(9);

    expect(getComputedStyle(scrollerEl).paddingBlockEnd)
      .withContext('.period-toggle-scroller: padding-block-end — the gutter the kept scrollbar is drawn in')
      .toBe('12px');

    expect(getComputedStyle(toggle).paddingBlockEnd)
      .withContext('.period-toggle: padding-block-end — the pill carries no gutter of its own')
      .toBe('0px');

    const segment = toggle.querySelector('.mat-button-toggle') as HTMLElement;
    const toggleStyle = getComputedStyle(toggle);
    const toggleBorderBlock = parseFloat(toggleStyle.borderTopWidth) + parseFloat(toggleStyle.borderBottomWidth);
    const toggleContentHeight = toggle.getBoundingClientRect().height - toggleBorderBlock;
    expect(Math.abs(toggleContentHeight - segment.getBoundingClientRect().height))
      .withContext('pill content height vs a segment\'s own height — no blank band left under the fill')
      .toBeLessThanOrEqual(1);
  });
});

/**
 * The scroller widths, and the hosts that give them, the strip is held to
 * with its short labels shown: the shell's content in a 320px window is
 * 320 - 8 (the page's scrollbar) - 32 = 280px, or 288px where a phone's
 * scrollbar overlays the page, and the calendar button and the gap before it
 * take 48px of it, so the scroller is 280 - 48 = 232px or 288 - 48 = 240px.
 */
const SCROLLERS_AND_HOSTS = [[232, 280], [240, 288]] as const;

describe('overflow guard: the period selector under the phone rule', () => {
  const PHONE = 'max-width: 599.98px';
  const MIN_SEGMENT_PX = 40;

  for (const [scrollerWidth, hostWidth] of SCROLLERS_AND_HOSTS) {
    for (const locale of ['en', 'ja', 'tc'] as const) {
      for (const scale of [1, 1.3] as const) {
        it(`keeps the group inside its scroller (en at 1.3 scrolls sideways) on one line with every segment at least 40px wide, in a ${scrollerWidth}px scroller (a ${hostWidth}px host), in ${locale} at text size ${scale}`, async () => {
          await TestBed.configureTestingModule({
            imports: [PeriodSelectorOverflowProbeComponent],
            providers: [
              provideNoMotion(),
              provideNativeDateAdapter(),
              { provide: TranslationService, useValue: catalogTranslationStub(locale) },
            ],
          }).compileComponents();
          if (locale === 'ja') document.documentElement.lang = 'ja';
          const fixture = TestBed.createComponent(PeriodSelectorOverflowProbeComponent);
          const host = fixture.nativeElement as HTMLElement;
          document.body.appendChild(host);
          try {
            fixture.componentInstance.width = hostWidth;
            pinToggleFace(host);
            if (scale === 1.3) atExtraLarge(fixture);
            fixture.detectChanges();

            host.querySelectorAll<HTMLElement>('.desktop-label').forEach(label => (label.style.display = 'none'));
            host.querySelectorAll<HTMLElement>('.mobile-label').forEach(label => (label.style.display = 'inline'));
            const group = host.querySelector('.period-toggle') as HTMLElement;
            const scroller = host.querySelector('.period-toggle-scroller') as HTMLElement;
            const segments = Array.from(group.querySelectorAll<HTMLElement>('mat-button-toggle'));
            const labels = Array.from(group.querySelectorAll<HTMLElement>('.mat-button-toggle-label-content'));
            const ruleFor = (part: string) =>
              rulesUnder(PHONE, text => text.includes('.period-toggle') && text.includes(part))[0];

            await underRule(ruleFor('mat-button-toggle-label-content'), labels, 'the phone rule for the strip labels', () =>
              underRule(rulesUnder(PHONE, text => /\.period-toggle\b.*mat-button-toggle(?!-)/.test(text))[0], segments, 'the phone rule for the strip segments', () => {
                const groupWidth = group.getBoundingClientRect().width;
                if (groupWidth > scroller.clientWidth + 0.5) {
                  expect(scroller.clientWidth).withContext('the scroller takes all the room it has').toBeCloseTo(scrollerWidth, 0);
                  scroller.scrollLeft = scroller.scrollWidth;
                  try {
                    expect(segments[segments.length - 1].getBoundingClientRect().right)
                      .withContext('the last segment ends inside the scroller once scrolled to its end')
                      .toBeLessThanOrEqual(scroller.getBoundingClientRect().right + 0.5);
                  } finally {
                    scroller.scrollLeft = 0;
                  }
                } else {
                  expect(groupWidth).withContext('the group against its scroller').toBeLessThanOrEqual(scroller.clientWidth + 0.5);
                  expect(scroller.scrollWidth).withContext('the scroller scrolls nothing').toBeLessThanOrEqual(scroller.clientWidth + 1);
                }
                for (const label of labels) {
                  expect(textLines(label)).withContext(`"${label.textContent?.trim()}" lines`).toBe(1);
                }
                for (const segment of segments) {
                  expect(segment.getBoundingClientRect().width)
                    .withContext(`"${segment.textContent?.trim()}" width`)
                    .toBeGreaterThanOrEqual(MIN_SEGMENT_PX);
                }
              })
            );
          } finally {
            host.remove();
          }
        });
      }
    }
  }
});

describe('overflow guard: the period selector keeps the chosen segment inside its scroller, under the phone rule', () => {
  const PHONE = 'max-width: 599.98px';

  /**
   * How far a scroller that the group fits in the face in use is narrowed
   * below the group's width: more than half of the shortest last segment, so
   * the segment is out of view until something scrolls the strip.
   */
  const NARROWING_PX = 40;

  /** How long a case waits for Material's padding transition before it fails. */
  const TRANSITION_WAIT_MS = 2000;

  interface Strip {
    fixture: ComponentFixture<PeriodSelectorOverflowProbeComponent>;
    host: HTMLElement;
    selector: PeriodSelectorComponent;
    group: HTMLElement;
    scroller: HTMLElement;
    segments: HTMLElement[];
    last: HTMLElement;
  }

  const page = () => document.scrollingElement as HTMLElement;

  /**
   * Builds the selector in a `hostWidth` host in English at Extra large with
   * the short labels shown, `before` run on it ahead of its first render.
   * `atExtraLarge` changes detection, but no render hook has run by the time
   * this returns: a zone-mode `detectChanges` runs none, and the first is the
   * case's own `TestBed.tick()`.
   */
  async function mount(hostWidth: number, motion: boolean, before?: (selector: PeriodSelectorComponent) => void): Promise<Strip> {
    await TestBed.configureTestingModule({
      imports: [PeriodSelectorOverflowProbeComponent],
      providers: [
        ...(motion ? [] : [provideNoMotion()]),
        provideNativeDateAdapter(),
        { provide: TranslationService, useValue: Object.assign(catalogTranslationStub('en'), { getIntlLocale: () => 'en-US' }) },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(PeriodSelectorOverflowProbeComponent);
    const host = fixture.nativeElement as HTMLElement;
    document.body.appendChild(host);
    fixture.componentInstance.width = hostWidth;
    pinToggleFace(host);
    const selector = fixture.debugElement.query(By.directive(PeriodSelectorComponent))
      .componentInstance as PeriodSelectorComponent;
    before?.(selector);
    atExtraLarge(fixture);
    host.querySelectorAll<HTMLElement>('.desktop-label').forEach(label => (label.style.display = 'none'));
    host.querySelectorAll<HTMLElement>('.mobile-label').forEach(label => (label.style.display = 'inline'));
    const group = host.querySelector('.period-toggle') as HTMLElement;
    const segments = Array.from(group.querySelectorAll<HTMLElement>('mat-button-toggle'));
    return {
      fixture,
      host,
      selector,
      group,
      scroller: host.querySelector('.period-toggle-scroller') as HTMLElement,
      segments,
      last: segments[segments.length - 1],
    };
  }

  /** Runs `fn` with the selector's phone rules for its labels and its segments laid on. */
  async function underThePhoneRule(strip: Strip, fn: () => unknown): Promise<void> {
    const labels = Array.from(strip.group.querySelectorAll<HTMLElement>('.mat-button-toggle-label-content'));
    const labelRules = rulesUnder(PHONE, text => text.includes('.period-toggle') && text.includes('mat-button-toggle-label-content'));
    const segmentRules = rulesUnder(PHONE, text => /\.period-toggle\b.*mat-button-toggle(?!-)/.test(text));
    expectOneRule(labelRules);
    expectOneRule(segmentRules);
    await underRule(labelRules[0], labels, 'the phone rule for the strip labels', () =>
      underRule(segmentRules[0], strip.segments, 'the phone rule for the strip segments', fn)
    );
  }

  /**
   * Narrows the scroller below the group's width when the group fits it in
   * the face in use, so every case has a strip to scroll whatever face the
   * machine lays the labels in, and fails the case unless the strip overflows.
   */
  function makeItOverflow(strip: Strip): void {
    if (strip.scroller.scrollWidth <= strip.scroller.clientWidth) {
      strip.scroller.style.maxWidth = `${strip.group.getBoundingClientRect().width - NARROWING_PX}px`;
    }
    expect(strip.scroller.scrollWidth).withContext('the strip overflows its scroller').toBeGreaterThan(strip.scroller.clientWidth);
  }

  /** The viewport x of the scroller's visible inline start and end. */
  function visible(scroller: HTMLElement): { start: number; end: number } {
    const start = scroller.getBoundingClientRect().left + scroller.clientLeft;
    return { start, end: start + scroller.clientWidth };
  }

  function isWholeInside(strip: Strip): boolean {
    const box = strip.last.getBoundingClientRect();
    const { start, end } = visible(strip.scroller);
    return box.left >= start - 0.5 && box.right <= end + 0.5;
  }

  function expectWholeInside(strip: Strip, where: string): void {
    expect(strip.last.classList).withContext(`${where}: the last period is chosen`).toContain('mat-button-toggle-checked');
    const box = strip.last.getBoundingClientRect();
    const { start, end } = visible(strip.scroller);
    expect(box.left).withContext(`${where}: the chosen segment's start against the scroller's`).toBeGreaterThanOrEqual(start - 0.5);
    expect(box.right).withContext(`${where}: the chosen segment's end against the scroller's`).toBeLessThanOrEqual(end + 0.5);
  }

  function expectTheTickBeforeTheWords(strip: Strip): void {
    const tick = strip.last.querySelector('.mat-button-toggle-checkbox-wrapper')?.getBoundingClientRect();
    const words = strip.last.querySelector('.mobile-label')!.getBoundingClientRect();
    expect(tick?.width).withContext("the tick's width").toBe(18);
    expect(!!tick && tick.right < words.left).withContext('the tick ends before the words start').toBeTrue();
    expect(words.right).withContext('the words end inside the segment').toBeLessThanOrEqual(strip.last.getBoundingClientRect().right);
  }

  /** The class a strip built into the phone layout from its first render carries. */
  const ARRIVAL_CLASS = 'phone-layout-from-the-start';

  /**
   * A sheet that gives a strip carrying `ARRIVAL_CLASS` the layout `twin` is
   * measured in, from its first render: the short labels, the phone rules'
   * declarations and the scroller's width, each `!important` so the order
   * of the sheets decides nothing. Read while the phone rules are laid on
   * `twin`, which gives the rules' declarations and any narrowing
   * `makeItOverflow` set. The text size needs no sheet: the
   * AccessibilityService `twin` set it on is the TestBed's.
   */
  function phoneLayoutSheet(twin: Strip): string {
    const important = (node: HTMLElement) =>
      Array.from(node.style).map(name => `${name}: ${node.style.getPropertyValue(name)} !important;`).join(' ');
    const label = twin.group.querySelector<HTMLElement>('.mat-button-toggle-label-content')!;
    const scope = `.${ARRIVAL_CLASS}`;
    return [
      `${scope} .desktop-label { display: none !important; }`,
      `${scope} .mobile-label { display: inline !important; }`,
      `${scope} .mat-button-toggle-label-content { ${important(label)} }`,
      `${scope} .period-toggle mat-button-toggle { ${important(twin.segments[0])} }`,
      `${scope} .period-toggle-scroller { ${important(twin.scroller)} }`,
    ].join('\n');
  }

  /** Resolves on the first `propertyName` transition to end on `node`, or fails the case after `TRANSITION_WAIT_MS`. */
  function transitionEnd(node: HTMLElement, propertyName: string): Promise<void> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        node.removeEventListener('transitionend', done);
        reject(new Error(`no ${propertyName} transition ended within ${TRANSITION_WAIT_MS}ms`));
      }, TRANSITION_WAIT_MS);
      const done = (event: TransitionEvent) => {
        if (event.propertyName !== propertyName) return;
        clearTimeout(timer);
        node.removeEventListener('transitionend', done);
        resolve();
      };
      node.addEventListener('transitionend', done);
    });
  }

  /** Runs `fn` on a mounted strip and fails the case if the page's own scroller moved. */
  async function onTheStrip(strip: Strip, fn: () => unknown): Promise<void> {
    const at = { left: page().scrollLeft, top: page().scrollTop };
    try {
      await underThePhoneRule(strip, fn);
      expect(page().scrollLeft).withContext("the page's own scroller, sideways").toBe(at.left);
      expect(page().scrollTop).withContext("the page's own scroller, down").toBe(at.top);
    } finally {
      strip.host.remove();
    }
  }

  for (const [scrollerWidth, hostWidth] of SCROLLERS_AND_HOSTS) {
    it(`ends the last period's segment inside a ${scrollerWidth}px scroller (a ${hostWidth}px host) after the user chooses it, out of view before, and leaves the page where it was`, async () => {
      const strip = await mount(hostWidth, false);
      await onTheStrip(strip, () => {
        makeItOverflow(strip);
        TestBed.tick();
        expect(strip.scroller.scrollLeft).withContext('the strip starts at its start').toBe(0);
        expect(isWholeInside(strip)).withContext('the last segment, before the choice, is out of view').toBeFalse();

        strip.fixture.autoDetectChanges();
        strip.last.querySelector<HTMLElement>('.mat-button-toggle-button')!.click();
        TestBed.tick();

        expectWholeInside(strip, 'after the choice');
        expectTheTickBeforeTheWords(strip);
      });
    });

    it(`ends the last period's segment inside a ${scrollerWidth}px scroller (a ${hostWidth}px host) on arrival, created with it chosen, and leaves the page where it was`, async () => {
      const twin = await mount(hostWidth, false, selector => selector.selectedPeriod.set('thisYear'));
      let layout = '';
      await underThePhoneRule(twin, () => {
        makeItOverflow(twin);
        layout = phoneLayoutSheet(twin);
      });
      twin.host.remove();

      const sheet = document.createElement('style');
      sheet.textContent = layout;
      document.head.appendChild(sheet);
      const fixture = TestBed.createComponent(PeriodSelectorOverflowProbeComponent);
      const host = fixture.nativeElement as HTMLElement;
      host.classList.add(ARRIVAL_CLASS);
      document.body.appendChild(host);
      const at = { left: page().scrollLeft, top: page().scrollTop };
      try {
        fixture.componentInstance.width = hostWidth;
        pinToggleFace(host);
        const selector = fixture.debugElement.query(By.directive(PeriodSelectorComponent))
          .componentInstance as PeriodSelectorComponent;
        selector.selectedPeriod.set('thisYear');
        fixture.detectChanges();
        TestBed.tick();

        const group = host.querySelector('.period-toggle') as HTMLElement;
        const segments = Array.from(group.querySelectorAll<HTMLElement>('mat-button-toggle'));
        const strip: Strip = {
          fixture, host, selector, group, segments,
          scroller: host.querySelector('.period-toggle-scroller') as HTMLElement,
          last: segments[segments.length - 1],
        };
        expect(getComputedStyle(strip.last.querySelector('.mobile-label')!).display).withContext('the short label, shown from the first render').toBe('inline');
        expect(strip.scroller.scrollWidth).withContext('the strip overflows its scroller from the first render').toBeGreaterThan(strip.scroller.clientWidth);
        expect(strip.scroller.scrollLeft).withContext('the strip, scrolled by the arrival').toBeGreaterThan(0);
        expectWholeInside(strip, 'on arrival');
        expectTheTickBeforeTheWords(strip);
        expect(page().scrollLeft).withContext("the page's own scroller, sideways").toBe(at.left);
        expect(page().scrollTop).withContext("the page's own scroller, down").toBe(at.top);
      } finally {
        host.remove();
        sheet.remove();
      }
    });
  }

  it('brings the chosen segment back inside once its scroller narrows after arrival, and leaves the page where it was', async () => {
    const strip = await mount(288, false, selector => selector.selectedPeriod.set('thisYear'));
    await onTheStrip(strip, async () => {
      makeItOverflow(strip);
      TestBed.tick();
      await afterTwoFrames();
      expectWholeInside(strip, 'on arrival');

      strip.scroller.style.maxWidth = `${strip.scroller.clientWidth - NARROWING_PX}px`;
      expect(isWholeInside(strip)).withContext('the chosen segment, once the scroller narrows, is out of view').toBeFalse();

      await afterTwoFrames();

      expectWholeInside(strip, 'once the scroller has narrowed');
    });
  });

  it('brings the chosen segment into view when the period chosen before a custom month is chosen again', async () => {
    const strip = await mount(288, false, selector => selector.selectedPeriod.set('thisYear'));
    await onTheStrip(strip, async () => {
      makeItOverflow(strip);
      TestBed.tick();
      await afterTwoFrames();
      expectWholeInside(strip, 'on arrival');

      strip.selector.onMonthSelected(new Date(2026, 2, 1), { close: () => undefined } as unknown as MatDatepicker<Date>);
      strip.fixture.detectChanges();
      TestBed.tick();
      expect(strip.group.querySelector('.mat-button-toggle-checked')).withContext('no period is checked with a custom month').toBeNull();
      strip.scroller.scrollLeft = 0;
      makeItOverflow(strip);
      expect(isWholeInside(strip)).withContext('the last segment, with the strip at its start, is out of view').toBeFalse();

      strip.selector.onToggleChange('thisYear');
      strip.fixture.detectChanges();
      TestBed.tick();

      expectWholeInside(strip, 'chosen again');
    });
  });

  it("with motion on, ends the last period's segment whole inside the scroller once Material's tick has finished widening it", async () => {
    needsMotion();
    const strip = await mount(288, true, selector => selector.selectedPeriod.set('custom'));
    await onTheStrip(strip, async () => {
      makeItOverflow(strip);
      TestBed.tick();
      const button = strip.last.querySelector<HTMLElement>('.mat-button-toggle-button')!;
      expect(strip.last.classList).withContext("Material's motion, on").toContain('mat-button-toggle-animations-enabled');
      const settled = transitionEnd(button, 'padding-left');

      strip.fixture.autoDetectChanges();
      button.click();
      TestBed.tick();
      expect(parseFloat(getComputedStyle(button).paddingInlineStart))
        .withContext("the tick's room, still easing in straight after the choice").toBeLessThan(30);

      await settled;
      await afterTwoFrames();

      expect(getComputedStyle(button).paddingInlineStart).withContext("the tick's room, settled").toBe('30px');
      expectWholeInside(strip, 'once the tick has settled');
      expectTheTickBeforeTheWords(strip);
    });
  });
});

describe("overflow guard: the period selector's own buttons take a press 40px across, under the phone rule", () => {
  const PHONE = 'max-width: 599.98px';

  /** The house floor for a target, px, each way. */
  const MIN_TARGET_PX = 40;

  /** The selector's row in a 375px window: the shell's 16px gutters taken off. */
  const PHONE_HOST_PX = 343;

  /**
   * Runs `fn` with every phone rule the selector's stylesheet holds for its
   * strip laid on the nodes that rule's own selector finds in `host`, one
   * rule inside the next (`underRule`).
   */
  async function underThePhoneRules(host: HTMLElement, fn: () => void): Promise<void> {
    const rules = rulesUnder(PHONE, text => text.includes('.period-toggle'));
    expect(rules.length).withContext('the phone rules for the strip').toBeGreaterThan(0);
    const lay = (index: number): unknown =>
      index === rules.length
        ? fn()
        : underRule(
            rules[index],
            Array.from(host.querySelectorAll<HTMLElement>(rules[index].selectorText)),
            `the phone rule ${rules[index].selectorText}`,
            () => lay(index + 1)
          );
    await lay(0);
  }

  /** Builds the selector in a phone's row with its short labels shown, in `translation`'s words. */
  async function mount(translation: unknown, scale: 1 | 1.3): Promise<HTMLElement> {
    await TestBed.configureTestingModule({
      imports: [PeriodSelectorOverflowProbeComponent],
      providers: [provideNoMotion(), provideNativeDateAdapter(), { provide: TranslationService, useValue: translation }],
    }).compileComponents();
    const fixture = TestBed.createComponent(PeriodSelectorOverflowProbeComponent);
    const host = fixture.nativeElement as HTMLElement;
    document.body.appendChild(host);
    fixture.componentInstance.width = PHONE_HOST_PX;
    pinToggleFace(host);
    if (scale === 1.3) atExtraLarge(fixture);
    fixture.detectChanges();
    host.querySelectorAll<HTMLElement>('.desktop-label').forEach(label => (label.style.display = 'none'));
    host.querySelectorAll<HTMLElement>('.mobile-label').forEach(label => (label.style.display = 'inline'));
    return host;
  }

  function expectEveryButtonAcrossTheFloor(host: HTMLElement): void {
    const buttons = Array.from(host.querySelectorAll<HTMLElement>('mat-button-toggle button.mat-button-toggle-button'));
    expect(buttons.length).withContext('the quick ranges').toBe(4);
    for (const button of buttons) {
      const box = button.getBoundingClientRect();
      const name = `"${button.textContent?.trim()}"`;
      expect(box.width).withContext(`${name}: its button's width, px`).toBeGreaterThanOrEqual(MIN_TARGET_PX);
      expect(box.height).withContext(`${name}: its button's height, px`).toBeGreaterThanOrEqual(MIN_TARGET_PX);
    }
  }

  for (const locale of ['en', 'ja', 'tc'] as const) {
    for (const scale of [1, 1.3] as const) {
      it(`stands every quick range's button ${MIN_TARGET_PX}px or more each way in a ${PHONE_HOST_PX}px row, in ${locale} at text size ${scale}`, async () => {
        const host = await mount(catalogTranslationStub(locale), scale);
        try {
          await underThePhoneRules(host, () => expectEveryButtonAcrossTheFloor(host));
        } finally {
          host.remove();
        }
      });
    }
  }

  it(`stands a button whose word is one letter ${MIN_TARGET_PX}px wide, the border its segment draws beside it not taken out of it`, async () => {
    const oneLetter = jasmine.createSpyObj('TranslationService', ['t']);
    oneLetter.t.and.returnValue('I');
    const host = await mount(oneLetter, 1);
    try {
      await underThePhoneRules(host, () => {
        const bordered = Array.from(host.querySelectorAll<HTMLElement>('mat-button-toggle'))
          .filter(segment => parseFloat(getComputedStyle(segment).borderInlineStartWidth) > 0);
        expect(bordered.length).withContext('the segments that draw a border beside their button').toBeGreaterThan(0);
        expectEveryButtonAcrossTheFloor(host);
      });
    } finally {
      host.remove();
    }
  });
});
