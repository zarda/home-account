/**
 * A card's edge in forced colours (#621), read in a browser that renders
 * them. `npm run test:forced-colors` starts ChromeHeadless with
 * `--force-high-contrast` (karma.forced-colors.conf.cjs), and `test:ci`
 * leaves this file out, so it runs locally, like `test:ios`.
 *
 * The system paints no shadow and no author fill, so an elevated or a filled
 * card is the page's own colour on the page. What marks it off is the
 * transparent 1px border Material lays over the card on `::after`, which
 * forced colours paint, and it is drawn round the corner Material's shape
 * token gives, not round the card's own `border-radius`. The two are one
 * figure where the card takes `--radius-card` by the token (ADR 0264). An
 * outlined card has no such layer: its own border is its edge. Six cards
 * draw a border of their own and give up Material's line by
 * `--high-contrast-card-edge: transparent`; each is laid as Material's card
 * under its component's compiled stylesheet and read for one edge.
 */
import { ChangeDetectionStrategy, Component, Type } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatCardModule } from '@angular/material/card';
import { channels, computedAs, inPalette, mountUnderSheet, paintedBackground, provideNoMotion, tokenValue, withAppCascade } from './core/services/testing';
import { AboutComponent } from './features/about/about.component';
import { ImportHistoryComponent } from './features/ai/import/import-history/import-history.component';
import { LoginComponent } from './features/auth/login/login.component';
import { BudgetProgressCardComponent } from './features/budgets/budget-progress-card/budget-progress-card.component';
import { AiSummaryComponent } from './features/dashboard/ai-summary/ai-summary.component';
import { InsightNarrativeComponent } from './features/reports/insights/insight-narrative/insight-narrative.component';
import { StatCardComponent } from './shared/components/stat-card/stat-card.component';

const SIDES = ['top', 'right', 'bottom', 'left'] as const;
const CORNERS = ['top-left', 'top-right', 'bottom-right', 'bottom-left'] as const;

/** A colour as `rgb(r, g, b)`, for the text of an expectation. */
const css = (rgb: readonly number[]): string => `rgb(${rgb.join(', ')})`;

/** Every card that sets `--high-contrast-card-edge: transparent`, by its class, with the corner it draws. */
const OWN_BORDER: readonly (readonly [Type<unknown>, string, string, string])[] = [
  [LoginComponent, 'login-card', '24px', 'the sign-in card'],
  [AboutComponent, 'donate-card', '16px', "/about's donate card"],
  [ImportHistoryComponent, 'history-item', '16px', "import history's card"],
  [BudgetProgressCardComponent, 'budget-card', '16px', 'a budget progress card'],
  [AiSummaryComponent, 'ai-summary-card', '16px', 'the AI summary'],
  [InsightNarrativeComponent, 'narrative-card', '16px', 'the insight narrative'],
];

const LOOKS = [
  ['', []],
  [' with high contrast on', ['high-contrast']],
] as const;

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatCardModule, StatCardComponent],
  template: `
    <mat-card class="elevated"><mat-card-content>Elevated</mat-card-content></mat-card>
    <mat-card class="filled" appearance="filled"><mat-card-content>Filled</mat-card-content></mat-card>
    <mat-card class="outlined" appearance="outlined"><mat-card-content>Outlined</mat-card-content></mat-card>
    <app-stat-card class="alone" label="Spent" value="120" />
    <mat-card class="outer">
      <mat-card-content><app-stat-card class="inner" label="Spent" value="120" appearance="outlined" /></mat-card-content>
    </mat-card>
  `,
})
class ForcedCardsHost {}

describe('a card in forced colours', () => {
  let fixture: ComponentFixture<ForcedCardsHost>;
  let root: HTMLElement;

  const card = (selector: string): HTMLElement => {
    const found = root.querySelector<HTMLElement>(selector);
    if (!found) throw new Error(`card-shape: no ${selector} in the host`);
    return found;
  };

  /**
   * Expects `drawn`, the box that carries a card's edge, to draw a solid line
   * of a pixel or more on every side in one opaque colour off the surface
   * under the card, round `corner` at every corner.
   */
  function expectEdge(drawn: CSSStyleDeclaration, surface: string, corner: string, what: string): void {
    const colours = SIDES.map(side => {
      expect(drawn.getPropertyValue(`border-${side}-style`)).withContext(`${what}: its ${side} edge`).toBe('solid');
      expect(parseFloat(drawn.getPropertyValue(`border-${side}-width`))).withContext(`${what}: its ${side} edge, px`).toBeGreaterThanOrEqual(1);
      const read = channels(drawn.getPropertyValue(`border-${side}-color`));
      expect(read.alpha).withContext(`${what}: its ${side} edge is opaque`).toBe(1);
      return css(read.rgb.map(Math.round));
    });
    expect(new Set(colours).size).withContext(`${what}: colours among its four edges`).toBe(1);
    expect(colours[0]).withContext(`${what}: its edge against the surface it stands on`).not.toBe(surface);
    for (const at of CORNERS) {
      expect(drawn.getPropertyValue(`border-${at}-radius`)).withContext(`${what}: its ${at} corner`).toBe(corner);
    }
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [ForcedCardsHost], providers: [provideNoMotion()] });
    fixture = TestBed.createComponent(ForcedCardsHost);
    fixture.detectChanges();
    root = fixture.nativeElement as HTMLElement;
  });

  it('runs in forced colours', () => {
    expect(matchMedia('(forced-colors: active)').matches)
      .withContext('ChromeHeadless was started with --force-high-contrast (npm run test:forced-colors)')
      .toBeTrue();
  });

  for (const [selector, what] of [
    ['.elevated', 'an elevated card'],
    ['.filled', 'a filled card'],
    ['.alone .stat-card', 'a stat card on a page'],
  ] as const) {
    it(`draws ${what} an edge over its whole box, on its ::after, round the card's own 16px corner`, () => {
      withAppCascade(() => {
        const node = card(selector);
        const own = getComputedStyle(node);
        const layer = getComputedStyle(node, '::after');
        const surface = css(paintedBackground(node.parentElement!));
        expect(css(paintedBackground(node))).withContext(`${what}: its fill, the page's own`).toBe(surface);
        expect(own.boxShadow).withContext(`${what}: its shadow`).toBe('none');
        expect(own.borderTopLeftRadius).withContext(`${what}: its own corner`).toBe(tokenValue('--radius-card', 'border-top-left-radius'));
        expect(own.borderTopLeftRadius).withContext(`${what}: its own corner, px`).toBe('16px');
        expect([layer.width, layer.height])
          .withContext(`${what}: the layer that carries the edge, as large as the card`)
          .toEqual([own.width, own.height]);
        expectEdge(layer, surface, own.borderTopLeftRadius, what);
      });
    });
  }

  for (const [selector, corner, what] of [
    ['.outlined', '16px', 'an outlined card'],
    ['.inner .stat-card', '12px', "an insight card's figure, a card inside a card"],
  ] as const) {
    it(`draws ${what} one edge, its own border round its ${corner} corner, and none on its ::after`, () => {
      withAppCascade(() => {
        const node = card(selector);
        expect(getComputedStyle(node, '::after').borderTopStyle).withContext(`${what}: its ::after`).toBe('none');
        expectEdge(getComputedStyle(node), css(paintedBackground(node.parentElement!)), corner, what);
      });
    });
  }

  for (const [component, name, corner, what] of OWN_BORDER) {
    it(`draws ${what} one edge, its own border round its ${corner} corner, and Material's line on its ::after transparent, with the app's high contrast on or off`, () => {
      const mount = mountUnderSheet(component, `<div class="mat-mdc-card mdc-card ${name}">Words</div>`);
      try {
        withAppCascade(() => {
          for (const [look, classes] of LOOKS) {
            inPalette([...classes], () => {
              const node = mount.host.querySelector<HTMLElement>(`.${name}`)!;
              const layer = getComputedStyle(node, '::after');
              expect(layer.content).withContext(`${what}${look}: Material's card sheet is on the page`).toBe('""');
              for (const side of SIDES) {
                expect(channels(layer.getPropertyValue(`border-${side}-color`)).alpha)
                  .withContext(`${what}${look}: a second line on its ${side}, alpha`)
                  .toBe(0);
              }
              expectEdge(getComputedStyle(node), css(paintedBackground(document.body)), corner, `${what}${look}`);
            });
          }
        });
      } finally {
        mount.remove();
      }
    });
  }

  it("draws an elevated card's edge in the system's text colour, with the app's high contrast on or off", () => {
    withAppCascade(() => {
      for (const [look, classes] of LOOKS) {
        inPalette([...classes], () => {
          expect(getComputedStyle(card('.elevated'), '::after').borderTopColor)
            .withContext(`an elevated card${look}`)
            .toBe(computedAs('CanvasText', 'border-top-color'));
        });
      }
    });
  });
});
