import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideNativeDateAdapter } from '@angular/material/core';

import { PeriodSelectorComponent } from './period-selector.component';
import { TranslationService } from '../../../core/services/translation.service';
import {
  atExtraLarge,
  catalogTranslationStub,
  pinToggleFace,
  provideNoMotion,
  rulesUnder,
  textLines,
  underRule,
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
 * scrollbar overlays the page, and the calendar button's column takes 64px
 * of it, so the scroller is 280 - 64 = 216px or 288 - 64 = 224px.
 */
const SCROLLERS_AND_HOSTS = [[216, 280], [224, 288]] as const;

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

  for (const [scrollerWidth, hostWidth] of SCROLLERS_AND_HOSTS) {
    for (const arrival of [false, true] as const) {
      const when = arrival ? 'on arrival, created with it chosen' : 'after the user chooses it';
      it(`ends the last period's segment inside a ${scrollerWidth}px scroller (a ${hostWidth}px host) ${when}, and leaves the page where it was`, async () => {
        await TestBed.configureTestingModule({
          imports: [PeriodSelectorOverflowProbeComponent],
          providers: [
            provideNoMotion(),
            provideNativeDateAdapter(),
            { provide: TranslationService, useValue: catalogTranslationStub('en') },
          ],
        }).compileComponents();
        const fixture = TestBed.createComponent(PeriodSelectorOverflowProbeComponent);
        const host = fixture.nativeElement as HTMLElement;
        document.body.appendChild(host);
        const page = document.scrollingElement as HTMLElement;
        const pageAt = { left: page.scrollLeft, top: page.scrollTop };
        try {
          fixture.componentInstance.width = hostWidth;
          pinToggleFace(host);
          const selector = fixture.debugElement.query(By.directive(PeriodSelectorComponent))
            .componentInstance as PeriodSelectorComponent;
          if (arrival) selector.selectedPeriod.set('thisYear');
          atExtraLarge(fixture);

          host.querySelectorAll<HTMLElement>('.desktop-label').forEach(label => (label.style.display = 'none'));
          host.querySelectorAll<HTMLElement>('.mobile-label').forEach(label => (label.style.display = 'inline'));
          const group = host.querySelector('.period-toggle') as HTMLElement;
          const scroller = host.querySelector('.period-toggle-scroller') as HTMLElement;
          const segments = Array.from(group.querySelectorAll<HTMLElement>('mat-button-toggle'));
          const labels = Array.from(group.querySelectorAll<HTMLElement>('.mat-button-toggle-label-content'));
          const last = segments[segments.length - 1];

          await underRule(
            rulesUnder(PHONE, text => text.includes('.period-toggle') && text.includes('mat-button-toggle-label-content'))[0],
            labels, 'the phone rule for the strip labels', () =>
              underRule(rulesUnder(PHONE, text => /\.period-toggle\b.*mat-button-toggle(?!-)/.test(text))[0], segments,
                'the phone rule for the strip segments', () => {
                  if (arrival) {
                    fixture.detectChanges();
                    TestBed.tick();
                  } else {
                    TestBed.tick();
                    expect(scroller.scrollLeft).withContext('the strip starts at its start').toBe(0);
                    fixture.autoDetectChanges();
                    last.querySelector<HTMLElement>('.mat-button-toggle-button')!.click();
                    TestBed.tick();
                  }

                  expect(last.classList).withContext('the last period is chosen').toContain('mat-button-toggle-checked');
                  const visible = scroller.getBoundingClientRect();
                  const box = last.getBoundingClientRect();
                  expect(box.left).withContext("the chosen segment's start against the scroller's").toBeGreaterThanOrEqual(visible.left - 0.5);
                  expect(box.right).withContext("the chosen segment's end against the scroller's").toBeLessThanOrEqual(visible.left + scroller.clientWidth + 0.5);

                  const tick = last.querySelector('.mat-button-toggle-checkbox-wrapper')?.getBoundingClientRect();
                  const words = last.querySelector('.mobile-label')!.getBoundingClientRect();
                  expect(tick?.width).withContext("the tick's width").toBe(18);
                  expect(tick && tick.right < words.left).withContext('the tick ends before the words start').toBeTrue();
                  expect(words.right).withContext('the words end inside the segment').toBeLessThanOrEqual(box.right);

                  expect(page.scrollLeft).withContext("the page's own scroller, sideways").toBe(pageAt.left);
                  expect(page.scrollTop).withContext("the page's own scroller, down").toBe(pageAt.top);
                })
          );
        } finally {
          host.remove();
        }
      });
    }
  }
});
