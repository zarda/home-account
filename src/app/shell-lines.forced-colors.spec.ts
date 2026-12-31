/**
 * The shell's two lines in forced colours (#675): the stale line and the
 * offline line, read through the real components in a browser that renders
 * them. `npm run test:forced-colors` starts ChromeHeadless with
 * `--force-high-contrast` (karma.forced-colors.conf.cjs), and `test:ci`
 * leaves this file out, so it runs locally, like `test:ios`.
 *
 * The system paints no author fill, so each box's warning tint is gone and
 * the box stands on the page's own colour. What still marks it off is the
 * edge both boxes draw, which each case reads on all four sides against the
 * surface under the box, with the words and, on the stale line, the
 * button's outline.
 */
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { PAGE_RELOAD } from './core/services/page-reload';
import { PwaService } from './core/services/pwa.service';
import { StaleReadsService } from './core/services/stale-reads.service';
import { TranslationService } from './core/services/translation.service';
import { catalogTranslationStub, channels, paintedBackground, provideNoMotion } from './core/services/testing';
import { OfflineLineComponent } from './shared/layout/offline-line/offline-line.component';
import { StaleLineComponent } from './shared/layout/stale-line/stale-line.component';

const SIDES = ['top', 'right', 'bottom', 'left'] as const;

/** A colour as `rgb(r, g, b)`, for the text of an expectation. */
const css = (rgb: readonly number[]): string => `rgb(${rgb.join(', ')})`;

/** A computed colour that is opaque, as `rgb(r, g, b)`. */
function opaque(computed: string, what: string): string {
  const read = channels(computed);
  expect(read.alpha).withContext(`${what} is opaque`).toBe(1);
  return css(read.rgb.map(Math.round));
}

/**
 * Expects `box` to stand on the very colour painted under `host`, its fill
 * unpainted, and to draw a solid edge of a pixel or more on every side in
 * one opaque colour that is not that surface; answers the surface.
 */
function expectAnEdgeAndNoFill(box: HTMLElement, host: HTMLElement, what: string): string {
  const surface = css(paintedBackground(host.parentElement!));
  expect(css(paintedBackground(box))).withContext(`${what}: the colour painted under its words, the page's own`).toBe(surface);
  const style = getComputedStyle(box);
  const edges = SIDES.map(side => {
    expect(style.getPropertyValue(`border-${side}-style`)).withContext(`${what}: its ${side} edge`).toBe('solid');
    expect(parseFloat(style.getPropertyValue(`border-${side}-width`))).withContext(`${what}: its ${side} edge, px`).toBeGreaterThanOrEqual(1);
    return opaque(style.getPropertyValue(`border-${side}-color`), `${what}: its ${side} edge`);
  });
  expect(new Set(edges).size).withContext(`${what}: colours among its four edges`).toBe(1);
  expect(edges[0]).withContext(`${what}: its edge against the surface it stands on`).not.toBe(surface);
  expect(opaque(style.color, `${what}: its words`)).withContext(`${what}: its words against the surface`).not.toBe(surface);
  return surface;
}

describe("the shell's lines in forced colours", () => {
  let host: HTMLElement | undefined;

  afterEach(() => host?.remove());

  it('runs in forced colours', () => {
    expect(matchMedia('(forced-colors: active)').matches)
      .withContext('ChromeHeadless was started with --force-high-contrast (npm run test:forced-colors)')
      .toBeTrue();
  });

  it('draws the stale line as a box with an edge on every side and no fill of its own, its words and its Refresh outlined off the page', () => {
    const stale = signal(false);
    TestBed.configureTestingModule({
      imports: [StaleLineComponent],
      providers: [
        provideNoMotion(),
        { provide: PwaService, useValue: { isOnline: signal(true) } },
        {
          provide: StaleReadsService,
          useValue: { stale, refreshing: signal(false), refreshFailed: signal(false), reopenStopped: jasmine.createSpy('reopenStopped') },
        },
        { provide: TranslationService, useValue: catalogTranslationStub('en') },
        { provide: PAGE_RELOAD, useValue: jasmine.createSpy('reload') },
      ],
    });
    const fixture = TestBed.createComponent(StaleLineComponent);
    host = fixture.nativeElement as HTMLElement;
    document.body.appendChild(host);
    fixture.detectChanges();
    const box = host.querySelector<HTMLElement>('.stale-line-box')!;
    expect(getComputedStyle(box).borderTopWidth).withContext('an edge while nothing is marked').toBe('0px');

    stale.set(true);
    fixture.detectChanges();

    expect(host.querySelector('p.stale-line')?.textContent).withContext("the line's words").toContain("Some of what's shown may be out of date.");
    const surface = expectAnEdgeAndNoFill(box, host, 'the stale line');
    const button = host.querySelector<HTMLElement>('button.stale-line-action')!;
    const outline = getComputedStyle(button.querySelector('.mdc-button__outline') ?? button);
    const drawn = SIDES.filter(side => outline.getPropertyValue(`border-${side}-style`) === 'solid'
      && parseFloat(outline.getPropertyValue(`border-${side}-width`)) >= 1);
    expect(drawn).withContext("the sides of the Refresh's outline that are drawn").toEqual([...SIDES]);
    expect(opaque(outline.borderTopColor, "the Refresh's outline")).withContext("the Refresh's outline against the surface").not.toBe(surface);
    expect(opaque(getComputedStyle(button).color, "the Refresh's words")).withContext("the Refresh's words against the surface").not.toBe(surface);
  });

  it('draws the offline line as a box with an edge on every side and no fill of its own', () => {
    const isOnline = signal(true);
    TestBed.configureTestingModule({
      imports: [OfflineLineComponent],
      providers: [
        provideNoMotion(),
        provideRouter([]),
        { provide: PwaService, useValue: { isOnline } },
        { provide: TranslationService, useValue: catalogTranslationStub('en') },
      ],
    });
    const fixture = TestBed.createComponent(OfflineLineComponent);
    host = fixture.nativeElement as HTMLElement;
    document.body.appendChild(host);
    fixture.detectChanges();
    const box = host.querySelector<HTMLElement>('p.offline-line')!;
    expect(getComputedStyle(box).borderTopWidth).withContext('an edge while online').toBe('0px');

    isOnline.set(false);
    fixture.detectChanges();

    expect(box.textContent?.trim()).withContext("the line's words").not.toBe('');
    expectAnEdgeAndNoFill(box, host, 'the offline line');
  });
});
