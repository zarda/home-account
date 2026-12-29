import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';

import { BottomNavComponent } from './bottom-nav.component';
import { QuickAddService } from '../../../core/services/quick-add.service';
import { TranslationService } from '../../../core/services/translation.service';
import { FitTextRegistry } from '../../directives/fit-text.registry';
import { expectGlyphSquare, expectIconCentred, expectIconHeld, provideNoMotion } from '../../../core/services/testing';
import { catalogTranslationStub } from '../../../core/services/testing/catalog-translator';
import { pinToggleFace, atExtraLarge } from '../../../core/services/testing/toggle-row';
import { textLines } from '../../../core/services/testing/text-lines';
import type { SupportedLocale } from '../../../core/services/translation.service';

/** Real en.json nav.* strings — the four destinations the bar actually renders. */
const LABELS: Record<string, string> = {
  'nav.dashboard': 'Dashboard',
  'nav.dashboardShort': 'Dashboard',
  'nav.transactions': 'Transactions',
  'nav.add': 'Add',
  'nav.budgets': 'Budgets',
  'nav.reports': 'Reports',
};

/** The phone width #452 was measured on. */
const HOST_WIDTH_PX = 375;

/** Somewhere for the test router to land; the nav is what is under test. */
@Component({ standalone: true, template: '' })
class StubPage {}

@Component({
  standalone: true,
  imports: [BottomNavComponent],
  template: `<div [style.width.px]="width"><app-bottom-nav /></div>`,
})
class BottomNavOverflowProbeComponent {
  width = HOST_WIDTH_PX;
}

describe('overflow guard: the bottom nav', () => {
  let fixture: ComponentFixture<BottomNavOverflowProbeComponent>;
  let host: HTMLElement;
  let registry: FitTextRegistry;

  async function setUp(locale?: SupportedLocale): Promise<void> {
    const mockQuickAdd = jasmine.createSpyObj('QuickAddService', [
      'openAddTransaction',
      'openScanReceipt',
      'openImportPhotos',
    ]);
    const mockTranslationService = jasmine.createSpyObj('TranslationService', ['t']);
    mockTranslationService.t.and.callFake((key: string) => LABELS[key] ?? key);

    await TestBed.configureTestingModule({
      imports: [BottomNavOverflowProbeComponent],
      providers: [
        provideRouter([
          { path: 'dashboard', component: StubPage },
          { path: 'transactions', component: StubPage },
          { path: 'budgets', component: StubPage },
          { path: 'reports', component: StubPage },
        ]),
        { provide: QuickAddService, useValue: mockQuickAdd },
        {
          provide: TranslationService,
          useValue: locale ? catalogTranslationStub(locale) : mockTranslationService,
        },
        provideNoMotion(),
      ],
    }).compileComponents();

    if (locale === 'ja') document.documentElement.lang = 'ja';
    fixture = TestBed.createComponent(BottomNavOverflowProbeComponent);
    host = fixture.nativeElement as HTMLElement;
    document.body.appendChild(host);
    registry = TestBed.inject(FitTextRegistry);
  }

  afterEach(() => {
    document.documentElement.style.removeProperty('--app-font-scale');
    host?.remove();
  });

  function labels(): HTMLElement[] {
    return Array.from(host.querySelectorAll('.nav-label'));
  }

  function items(): HTMLElement[] {
    return Array.from(host.querySelectorAll('.nav-item'));
  }

  /**
   * The real reason #452's first part cites: two fitted labels sit flush
   * against each other, with nothing readable as a boundary between them.
   */
  function expectGutterBetweenLabels(): void {
    const labelEls = labels();
    expect(labelEls.length).withContext('nav-label count').toBe(4);

    const rects = labelEls.map((label) => label.getBoundingClientRect());
    for (let i = 0; i < rects.length - 1; i++) {
      expect(rects[i + 1].left - rects[i].right)
        .withContext(`gap between "${labelEls[i].textContent}" and "${labelEls[i + 1].textContent}"`)
        .toBeGreaterThanOrEqual(4);
    }

    const itemRects = items().map((item) => item.getBoundingClientRect());
    labelEls.forEach((label, i) => {
      const rect = label.getBoundingClientRect();
      expect(rect.left)
        .withContext(`"${label.textContent}" left vs its nav-item`)
        .toBeGreaterThanOrEqual(itemRects[i].left - 1);
      expect(rect.right)
        .withContext(`"${label.textContent}" right vs its nav-item`)
        .toBeLessThanOrEqual(itemRects[i].right + 1);
    });
  }

  it('keeps a gutter between labels at the Extra large font scale', async () => {
    document.documentElement.style.setProperty('--app-font-scale', '1.3');
    await setUp();
    fixture.detectChanges();
    registry.flush();

    expectGutterBetweenLabels();
  });

  it('keeps the same gutter at the default scale, at no cost to the fit budget', async () => {
    await setUp();
    fixture.detectChanges();
    registry.flush();

    expectGutterBetweenLabels();

    for (const label of labels()) {
      if (!label.style.fontSize) continue;
      expect(parseFloat(label.style.fontSize))
        .withContext(`"${label.textContent}" inline font-size`)
        .toBeGreaterThanOrEqual(12);
    }
  });

  describe('at the narrowest bar the decision promises to hold', () => {
    const LOCALES: SupportedLocale[] = ['en', 'ja', 'tc'];

    /** The floor `FitTextDirective` stops at, with the 0.98 it fits under, so a label measured at this size still fits at 12px or more. */
    const LABEL_FLOOR_PX = 12 / 0.98;
    const ADD_PX = 48;
    const BAR_PADDING_PX = 16;
    const LINK_PADDING_PX = 4;
    const PILL_PX = 48;
    const WINDOW_FLOOR_PX = 320;

    function bar(): HTMLElement {
      return host.querySelector('nav') as HTMLElement;
    }

    function addButton(): HTMLElement {
      return host.querySelector('.action-button') as HTMLElement;
    }

    function setBarWidth(px: number): void {
      (host.firstElementChild as HTMLElement).style.width = `${px}px`;
    }

    async function setUpPinned(locale: SupportedLocale, scale: 1 | 1.3): Promise<void> {
      await setUp(locale);
      pinToggleFace(host);
      if (scale === 1.3) atExtraLarge(fixture);
      fixture.detectChanges();
    }

    /**
     * The narrowest bar that keeps the decision: Add 48 by 48, each link as
     * wide as its words at the smallest size they are fitted to or its
     * 48px pill, whichever is wider, plus the bar's 8px and the links' 2px a
     * side. Each label's words are measured on one line in that label's own
     * face, weight and letter spacing, so the current page's label, which is
     * drawn bold, is measured bold and the width follows the face the runner
     * lays them in. Nothing floors it: where the words need less than a
     * 320px window, the bar is laid out narrower than any window, at the
     * edge the fit was written for (#645).
     */
    function derivedBarWidth(): number {
      const probe = document.createElement('span');
      probe.style.cssText = `position:absolute;visibility:hidden;white-space:nowrap;font-size:${LABEL_FLOOR_PX}px`;
      host.appendChild(probe);
      let links = 0;
      for (const label of labels()) {
        const drawn = getComputedStyle(label);
        Object.assign(probe.style, { fontFamily: drawn.fontFamily, fontWeight: drawn.fontWeight, letterSpacing: drawn.letterSpacing });
        probe.textContent = label.textContent;
        links += Math.max(PILL_PX, probe.getBoundingClientRect().width) + LINK_PADDING_PX;
      }
      probe.remove();
      return Math.ceil(BAR_PADDING_PX + ADD_PX + links);
    }

    function sizes(): number[] {
      return [...labels(), ...items()].flatMap((el) => {
        const rect = el.getBoundingClientRect();
        return [rect.width, rect.height, parseFloat(getComputedStyle(el).fontSize)];
      });
    }

    function expectAddRound(withContext: string): void {
      const rect = addButton().getBoundingClientRect();
      expect(rect.width).withContext(`${withContext}: Add width`).toBeCloseTo(48, 1);
      expect(rect.height).withContext(`${withContext}: Add height`).toBeCloseTo(48, 1);
      expect(getComputedStyle(addButton()).borderRadius).withContext(`${withContext}: Add radius`).toBe('50%');
    }

    for (const locale of LOCALES) {
      it(`holds ${locale} at text size 1.3 in the narrowest bar, with each of the four pages current and its label bold: Add round, every label whole on one line at 12px or more, and a second fit changing nothing`, async () => {
        await setUpPinned(locale, 1.3);

        for (const route of ['/dashboard', '/transactions', '/budgets', '/reports']) {
          setBarWidth(390);
          await TestBed.inject(Router).navigateByUrl(route);
          fixture.detectChanges();
          registry.flush();
          const weights = labels().map(label => getComputedStyle(label).fontWeight);
          expect(weights.filter(weight => weight === '700').length)
            .withContext(`${route}: the labels drawn bold, of ${weights.join(' ')}`)
            .toBe(1);

          const width = derivedBarWidth();
          expect(width).withContext(`${route}: the derived width is a phone window under 380px`).toBeLessThan(380);
          setBarWidth(width);
          fixture.detectChanges();
          registry.flush();

          expectAddRound(`${locale} on ${route} at ${width}px`);
          expect(bar().scrollWidth).withContext(`${route}: the bar scrolls sideways`).toBeLessThanOrEqual(bar().clientWidth);
          const itemRects = items().map((item) => item.getBoundingClientRect());
          labels().forEach((label, i) => {
            const name = `${locale} "${label.textContent}" on ${route} at ${width}px`;
            expect(textLines(label)).withContext(`${name}: lines`).toBe(1);
            expect(parseFloat(getComputedStyle(label).fontSize)).withContext(`${name}: size`).toBeGreaterThanOrEqual(12);
            const rect = label.getBoundingClientRect();
            expect(rect.left).withContext(`${name}: left in its link`).toBeGreaterThanOrEqual(itemRects[i].left - 0.5);
            expect(rect.right).withContext(`${name}: right in its link`).toBeLessThanOrEqual(itemRects[i].right + 0.5);
          });

          const settled = sizes();
          for (const label of labels()) label.replaceChildren(document.createTextNode(label.textContent ?? ''));
          await Promise.resolve();
          registry.flush();
          expect(sizes()).withContext(`${route}: sizes after a second fit`).toEqual(settled);
        }
      });
    }

    for (const [locale, width] of [
      ['en', 280],
      ['en', 300],
      ['en', 320],
      ['ja', 320],
      ['tc', 320],
    ] as const) {
      it(`keeps Add at 48 by 48 and round at ${width}px at text size 1.3 in ${locale}`, async () => {
        await setUpPinned(locale, 1.3);
        setBarWidth(width);
        fixture.detectChanges();
        registry.flush();
        expectAddRound(`${locale} at ${width}px`);
      });
    }

    /** The height the layout gives the bar above the safe area: its container's own. */
    const BAR_HEIGHT_PX = 64;
    const LINK_HEIGHT_PX = 52;

    function setBarHeight(px: number): void {
      (host.firstElementChild as HTMLElement).style.height = `${px}px`;
    }

    for (const locale of LOCALES) {
      for (const [scale, pillHeight, glyphSize] of [
        [1, 26, 22],
        [1.3, 33.8, 28.6],
      ] as const) {
        it(`holds ${locale} at 320px at text size ${scale}: the bar 64px tall, each pill 48px wide and ${pillHeight}px tall with its ${glyphSize}px glyph whole in its middle, each link's pill and label inside its 52px box, and four pills and Add inside the bar`, async () => {
          await setUpPinned(locale, scale);
          setBarWidth(WINDOW_FLOOR_PX);
          setBarHeight(BAR_HEIGHT_PX);
          fixture.detectChanges();
          registry.flush();

          const at = `${locale} at text size ${scale}`;
          const barBox = bar().getBoundingClientRect();
          expect(barBox.height).withContext(`${at}: the bar's height, px`).toBeCloseTo(BAR_HEIGHT_PX, 1);
          expect(bar().scrollHeight).withContext(`${at}: the bar's content against its box, down`).toBeLessThanOrEqual(bar().clientHeight);

          const links = items();
          expect(links.length).withContext('the four links').toBe(4);
          let taken = BAR_PADDING_PX + addButton().getBoundingClientRect().width;
          for (const link of links) {
            const pill = link.querySelector('.icon-pill') as HTMLElement;
            const glyph = pill.querySelector('mat-icon') as HTMLElement;
            const label = link.querySelector('.nav-label') as HTMLElement;
            const name = `${at}, "${label.textContent?.trim()}"`;
            const box = link.getBoundingClientRect();
            const pillBox = pill.getBoundingClientRect();
            const labelBox = label.getBoundingClientRect();
            taken += pillBox.width + LINK_PADDING_PX;

            expect(box.height).withContext(`${name}: the link's height, px`).toBeCloseTo(LINK_HEIGHT_PX, 1);
            expect(pillBox.width).withContext(`${name}: the pill's width, px`).toBeCloseTo(PILL_PX, 1);
            expect(pillBox.height).withContext(`${name}: the pill's height, px`).toBeCloseTo(pillHeight, 1);
            expectGlyphSquare(glyph, glyphSize, name);
            expectIconHeld(pill, glyph, name);
            expectIconCentred(pill, glyph, name);
            expect(pillBox.top).withContext(`${name}: the pill's top against its link's`).toBeGreaterThanOrEqual(box.top - 0.5);
            expect(labelBox.top).withContext(`${name}: the label's top against its pill's foot`).toBeGreaterThanOrEqual(pillBox.bottom - 0.5);
            expect(labelBox.bottom).withContext(`${name}: the label's foot against its link's`).toBeLessThanOrEqual(box.bottom + 0.5);
            expect(box.top).withContext(`${name}: the link's top against the bar's`).toBeGreaterThanOrEqual(barBox.top - 0.5);
            expect(box.bottom).withContext(`${name}: the link's foot against the bar's`).toBeLessThanOrEqual(barBox.bottom + 0.5);
          }
          expect(taken)
            .withContext(`${at}: four pills, their links' padding, Add and the bar's padding against the bar, px`)
            .toBeLessThanOrEqual(barBox.width);
        });
      }
    }

    for (const locale of ['ja', 'tc'] as const) {
      it(`shares ${locale} equally among the four links at 390px`, async () => {
        await setUpPinned(locale, 1);
        setBarWidth(390);
        fixture.detectChanges();
        registry.flush();
        const widths = items().map((item) => item.getBoundingClientRect().width);
        expect(widths.length).toBe(4);
        for (const width of widths) expect(width).withContext(`link widths ${widths.join(', ')}`).toBeCloseTo(widths[0], 1);
      });
    }
  });
});
