import { ChangeDetectionStrategy, Component, NgModuleRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Rgb, contrastRatio } from '../../utils/color-contrast.utils';
import { ThemeService } from '../theme.service';
import { AccessibilityService } from '../accessibility.service';
import { PageSnapshot, pageSnapshot, putPageBack } from './page-state';
import {
  PALETTES,
  channels,
  computedAs,
  expectPainted,
  expectToken,
  hoverValue,
  inPalette,
  keepTheThemeWhereFound,
  paintedBackground,
  paintedColor,
  paintedVerdict,
  ratio,
  selectorsOf,
  tokenValue,
  withTheme,
} from './painted-contrast';

/**
 * A component whose stylesheet goes through emulated encapsulation, so the
 * hover rule reaches the CSSOM rewritten (`.chip[_ngcontent-…]:hover`)
 * exactly as every component's does.
 */
@Component({
  selector: 'app-painted-hover-fixture',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: '<button type="button" class="chip">chip</button><span class="other">other</span>',
  styles: [
    `
      .chip {
        background-color: #ffffff;
      }
      .chip:hover {
        background-color: var(--pc-hover-fill);
        color: rgb(1, 2, 3);
      }
    `,
  ],
})
class HoverFixtureComponent {}

describe('painted-contrast', () => {
  const made: HTMLElement[] = [];

  /** A div with an inline style, under `parent` (the body by default). */
  function box(style: string, parent: HTMLElement = document.body): HTMLElement {
    const el = document.createElement('div');
    el.setAttribute('style', style);
    parent.appendChild(el);
    if (parent === document.body) made.push(el);
    return el;
  }

  afterEach(() => {
    made.splice(0).forEach(el => el.remove());
  });

  describe('channels', () => {
    it('reads rgb() and rgba()', () => {
      expect(channels('rgb(63, 81, 181)')).toEqual({ rgb: [63, 81, 181], alpha: 1 });
      expect(channels('rgba(0, 0, 0, 0.6)')).toEqual({ rgb: [0, 0, 0], alpha: 0.6 });
      expect(channels('rgba(0, 0, 0, 0)')).toEqual({ rgb: [0, 0, 0], alpha: 0 });
    });

    it('reads color(srgb …), with and without an alpha', () => {
      const translucent = channels('color(srgb 0.247059 0.317647 0.709804 / 0.06)');
      expect(translucent.alpha).toBe(0.06);
      translucent.rgb.forEach((value, i) => expect(value).toBeCloseTo([63, 81, 181][i], 3));

      expect(channels('color(srgb 1 0.5 0)')).toEqual({ rgb: [255, 127.5, 0], alpha: 1 });
    });

    it('throws on anything else, rather than guessing', () => {
      for (const value of [
        '',
        'red',
        'transparent',
        '#ffffff',
        'oklch(0.6 0.1 250)',
        'color(display-p3 1 0 0)',
        'rgb(none 0 0)',
      ]) {
        expect(() => channels(value))
          .withContext(value)
          .toThrowError(/cannot read the colour/);
      }
    });
  });

  describe('paintedBackground', () => {
    it('composites a color-mix() tint over the opaque parent', () => {
      const parent = box('background-color: #ffffff');
      const child = box('background-color: color-mix(in srgb, #3f51b5 6%, transparent)', parent);

      // Chrome keeps the mix in its own space: the computed value is not an
      // rgba() a naive parser would read.
      expect(getComputedStyle(child).backgroundColor.startsWith('color(srgb')).toBeTrue();
      expect(paintedBackground(child)).toEqual([243, 245, 251]);
    });

    it('reads through a transparent element to the nearest painted ancestor', () => {
      const parent = box('background-color: #3f51b5');
      const child = box('', parent);
      expect(paintedBackground(child)).toEqual([63, 81, 181]);
    });

    it("composites an ancestor's opacity over what is under it", () => {
      const outer = box('background-color: #fafafa');
      const faded = box('background-color: #3f51b5; opacity: 0.7', outer);
      const child = box('', faded);

      // 0.7 × #3f51b5 + 0.3 × #fafafa, whole channels.
      expect(paintedBackground(child)).toEqual([119, 132, 202]);
    });

    it('throws when nothing under the element is opaque', () => {
      const html = document.documentElement;
      const before = {
        html: html.style.backgroundColor,
        body: document.body.style.backgroundColor,
      };
      html.style.backgroundColor = 'transparent';
      document.body.style.backgroundColor = 'transparent';
      try {
        const child = box('background-color: rgba(0, 0, 0, 0.5)');
        expect(() => paintedBackground(child)).toThrowError(/no opaque background/);
      } finally {
        html.style.backgroundColor = before.html;
        document.body.style.backgroundColor = before.body;
      }
    });

    it('throws for an element that is not in the document', () => {
      const detached = document.createElement('div');
      expect(() => paintedBackground(detached)).toThrowError(/not in the document/);
    });

    it('reads the colour a running transition will rest on', () => {
      const el = box('background-color: #ffffff; transition: background-color 60s linear');
      expect(paintedBackground(el)).toEqual([255, 255, 255]);
      el.style.backgroundColor = '#000000';

      expect(el.getAnimations().length).withContext('the transition is running').toBe(1);
      expect(paintedBackground(el)).toEqual([0, 0, 0]);
    });
  });

  describe('paintedColor', () => {
    it('composites a translucent text colour over the painted background', () => {
      const parent = box('background-color: #ffffff');
      const child = box('color: rgba(0, 0, 0, 0.6)', parent);
      expect(paintedColor(child)).toEqual([102, 102, 102]);
    });

    it("fades the text with an ancestor's opacity, the same as its background", () => {
      const outer = box('background-color: #fafafa');
      const faded = box('background-color: #3f51b5; opacity: 0.7', outer);
      const child = box('color: #000000', faded);

      expect(paintedColor(child)).toEqual([75, 75, 75]);
      expect(paintedBackground(child)).toEqual([119, 132, 202]);
    });
  });

  describe('ratio', () => {
    it('gives black on white 21, in either order', () => {
      expect(ratio([0, 0, 0], [255, 255, 255])).toBeCloseTo(21, 10);
      expect(ratio([255, 255, 255], [0, 0, 0])).toBeCloseTo(21, 10);
      expect(ratio([119, 119, 119], [119, 119, 119])).toBe(1);
    });

    it('agrees with contrastRatio on every 8-bit channel ramp', () => {
      const disagreements: string[] = [];
      const check = (a: Rgb, b: Rgb) => {
        if (Math.abs(ratio(a, b) - contrastRatio(a, b)) > 1e-12) {
          disagreements.push(`${a} on ${b}`);
        }
      };
      for (let v = 0; v <= 255; v++) {
        for (const against of [
          [255, 255, 255],
          [0, 0, 0],
          [119, 119, 119],
        ] as Rgb[]) {
          check([v, v, v], against);
          check([v, 0, 0], against);
          check([0, v, 0], against);
          check([0, 0, v], against);
        }
      }
      expect(disagreements).toEqual([]);
    });
  });

  describe('withTheme', () => {
    const root = document.documentElement;
    let before: { light: boolean; dark: boolean };

    beforeEach(() => {
      before = {
        light: root.classList.contains('light-theme'),
        dark: root.classList.contains('dark-theme'),
      };
    });

    afterEach(() => {
      root.classList.toggle('light-theme', before.light);
      root.classList.toggle('dark-theme', before.dark);
    });

    it('flips the Material system tokens with the html classes', () => {
      const el = box('background-color: var(--mat-sys-secondary-container)');
      expect(withTheme('dark', () => paintedBackground(el))).toEqual([0x3e, 0x44, 0x6b]);
      expect(withTheme('light', () => paintedBackground(el))).toEqual([0xde, 0xe0, 0xff]);
    });

    it('stamps exactly one theme class while it runs', () => {
      root.classList.add('light-theme');
      root.classList.remove('dark-theme');
      const during = withTheme('dark', () => [...root.classList].filter(c => c.endsWith('-theme')));
      expect(during).toEqual(['dark-theme']);
    });

    it('restores both html classes when the callback throws', () => {
      root.classList.add('light-theme');
      root.classList.remove('dark-theme');
      expect(() =>
        withTheme('dark', () => {
          throw new Error('inside');
        })
      ).toThrowError('inside');
      expect(root.classList.contains('light-theme')).toBeTrue();
      expect(root.classList.contains('dark-theme')).toBeFalse();
    });

    it('holds the theme until an async callback settles', async () => {
      root.classList.remove('light-theme', 'dark-theme');
      let release!: () => void;
      const gate = new Promise<void>(resolve => (release = resolve));
      const run = withTheme('dark', () => gate);

      expect(root.classList.contains('dark-theme')).toBeTrue();
      release();
      await run;
      expect(root.classList.contains('dark-theme')).toBeFalse();
      expect(root.classList.contains('light-theme')).toBeFalse();
    });
  });

  describe('keepTheThemeWhereFound', () => {
    const root = document.documentElement;
    const THEME_CLASSES = ['light-theme', 'dark-theme'];
    const themeClasses = () => THEME_CLASSES.filter(name => root.classList.contains(name));
    /**
     * What `<html>` carries as each case starts: light, high contrast on, reduced motion off and a scale of
     * 1.15, so a case can move each of them either way.
     */
    const START: Pick<PageSnapshot, 'classes' | 'fontScale'> = { classes: ['light-theme', 'high-contrast'], fontScale: '1.15' };
    const appState = (): Pick<PageSnapshot, 'classes' | 'fontScale'> => {
      const { classes, fontScale } = pageSnapshot();
      return { classes, fontScale };
    };
    /** The page this describe found, put back by hand: the helper is what is under test. */
    let outside: PageSnapshot;
    /**
     * The module a case kept, which TestBed never takes down: destroyed once the page is read after the case, so
     * the effects of the services it built stop, and AccessibilityService takes its listener off, instead of
     * living on for the rest of the run.
     */
    let kept: NgModuleRef<unknown> | undefined;
    /**
     * A case that scrolled: the tall filler it added so the page could, and the scroll it left, which the helper
     * leaves where it is. The filler goes, and the scroll is put back, once the page is read after the case.
     */
    let scrolled: { filler: HTMLElement; top: number } | undefined;
    /**
     * Stands in for the machine's system preference while a kept module builds a service, so the case reads no
     * setting of the machine and the service listens on nothing the machine can fire.
     */
    const quietSystem = (media: string): void => {
      spyOn(window, 'matchMedia').and.returnValue(
        Object.assign(new EventTarget(), { matches: false, media }) as unknown as MediaQueryList
      );
    };

    beforeEach(() => {
      outside = pageSnapshot();
      putPageBack({ ...outside, classes: [...START.classes], fontScale: START.fontScale });
    });

    afterEach(() => {
      expect(appState())
        .withContext(
          "the app classes and the font scale the case found, read after the helper's own afterEach, which an inner describe's comes before"
        )
        .toEqual(START);
      if (scrolled) {
        expect((document.scrollingElement ?? root).scrollTop)
          .withContext("the scroll the case left, read after the helper's own afterEach")
          .toBe(scrolled.top);
      }
      try {
        kept?.destroy();
      } finally {
        kept = undefined;
        scrolled?.filler.remove();
        scrolled = undefined;
        putPageBack(outside);
      }
    });

    describe('called in a describe', () => {
      keepTheThemeWhereFound();

      it('puts back a theme a case swapped by hand', () => {
        root.classList.replace('light-theme', 'dark-theme');
        expect(themeClasses()).withContext('the case swapped the theme').toEqual(['dark-theme']);
      });

      it('puts back a theme class a case took off', () => {
        root.classList.remove('light-theme');
        expect(themeClasses()).withContext('the case took the theme off').toEqual([]);
      });

      it('puts back the theme a ThemeService stamped on a module the case kept, whose injector never goes', () => {
        quietSystem('(prefers-color-scheme: dark)');
        TestBed.configureTestingModule({ teardown: { destroyAfterEach: false } });
        kept = TestBed.inject(NgModuleRef);
        TestBed.inject(ThemeService).setTheme('dark');
        TestBed.tick();
        expect(themeClasses()).withContext("the kept module's ThemeService, forced dark").toEqual(['dark-theme']);
      });

      it('puts back high contrast, reduced motion and the font scale a case changed by hand', () => {
        root.classList.remove('high-contrast');
        root.classList.add('reduced-motion');
        root.style.setProperty('--app-font-scale', '1.3');
        expect(appState())
          .withContext('the case changed each of them by hand')
          .toEqual({ classes: ['light-theme', 'reduced-motion'], fontScale: '1.3' });
      });

      it('puts back what an AccessibilityService stamped on a module the case kept, whose injector never goes', () => {
        quietSystem('(prefers-reduced-motion: reduce)');
        TestBed.configureTestingModule({ teardown: { destroyAfterEach: false } });
        kept = TestBed.inject(NgModuleRef);
        const accessibility = TestBed.inject(AccessibilityService);
        accessibility.setHighContrast(false);
        accessibility.setReducedMotion(true);
        accessibility.setFontScale(1.3);
        TestBed.tick();
        expect(appState())
          .withContext("the kept module's AccessibilityService, high contrast off, reduced motion on, at 1.3")
          .toEqual({ classes: ['light-theme', 'reduced-motion'], fontScale: '1.3' });
      });

      it('leaves the scroll where the case left it', () => {
        const page = document.scrollingElement ?? root;
        const filler = document.body.appendChild(document.createElement('div'));
        filler.style.height = '4000px';
        scrolled = { filler, top: page.scrollTop + 120 };
        page.scrollTo({ top: scrolled.top, behavior: 'instant' });
        expect(page.scrollTop).withContext('the case scrolled the page 120px down').toBe(scrolled.top);
      });
    });
  });

  describe('the palettes', () => {
    const root = document.documentElement;
    const PALETTE_CLASSES = ['light-theme', 'dark-theme', 'high-contrast'];
    const stamped = () => PALETTE_CLASSES.filter(name => root.classList.contains(name));
    let before: string[];

    beforeEach(() => {
      before = stamped();
    });

    afterEach(() => {
      for (const name of PALETTE_CLASSES) root.classList.toggle(name, before.includes(name));
    });

    it('runs each of the four palettes with exactly its classes, and restores the classes it found', () => {
      root.classList.add('dark-theme', 'high-contrast');
      root.classList.remove('light-theme');

      expect(PALETTES.map(palette => palette.name)).toEqual(['plain', 'high contrast', 'dark', 'dark high contrast']);
      for (const palette of PALETTES) {
        expect(inPalette(palette.classes, stamped))
          .withContext(palette.name)
          .toEqual(jasmine.arrayWithExactContents([...palette.classes]));
        expect(stamped()).withContext(`after ${palette.name}`).toEqual(['dark-theme', 'high-contrast']);
      }
      expect(() =>
        inPalette(['light-theme'], () => {
          throw new Error('inside');
        })
      ).toThrowError('inside');
      expect(stamped()).withContext('after a callback that throws').toEqual(['dark-theme', 'high-contrast']);
    });

    it('holds the palette until an async callback settles, and restores the classes it found whether it resolves or rejects', async () => {
      root.classList.add('dark-theme', 'high-contrast');
      root.classList.remove('light-theme');

      const read = await inPalette(['light-theme'], async () => {
        await Promise.resolve();
        return stamped();
      });
      expect(read).withContext('what the callback read after an await, and returned').toEqual(['light-theme']);
      expect(stamped()).withContext('after a callback that resolves').toEqual(['dark-theme', 'high-contrast']);

      let release!: () => void;
      const gate = new Promise<void>(resolve => (release = resolve));
      const rejecting = inPalette(['light-theme', 'high-contrast'], async () => {
        await gate;
        throw new Error('inside');
      });
      expect(stamped()).withContext('while the callback is pending').toEqual(['light-theme', 'high-contrast']);
      release();
      await expectAsync(rejecting).toBeRejectedWithError('inside');
      expect(stamped()).withContext('after a callback that rejects').toEqual(['dark-theme', 'high-contrast']);
    });

    it('reads a token as its property computes it, and holds a node painted in it to the floor', () => {
      const card = box('background-color: #ffffff');
      const text = box('color: var(--text-primary)', card);
      text.textContent = 'Words';
      const fill = box('background-color: var(--surface-card)');

      inPalette(['light-theme'], () => {
        expect(tokenValue('--text-primary')).toBe(getComputedStyle(text).color);
        expect(tokenValue('--surface-card', 'background-color')).toBe(getComputedStyle(fill).backgroundColor);
        expectPainted(text, '--text-primary', 'light text on white');
      });
    });

    it("gives expectPainted's verdict: a pass for a node in its token above the floor, a fail for another token or a pair below it", () => {
      const card = box('background-color: #ffffff');
      const inToken = box('color: var(--text-primary)', card);
      const otherToken = box('color: var(--text-muted)', card);
      const slate = box('background-color: #1f2937');
      const belowFloor = box('color: var(--text-primary)', slate);
      for (const node of [inToken, otherToken, belowFloor]) node.textContent = 'Words';

      inPalette(['light-theme'], () => {
        const primary = tokenValue('--text-primary');
        const muted = tokenValue('--text-muted');
        expect(muted).withContext('the two tokens differ in this palette').not.toBe(primary);

        const pass = paintedVerdict(inToken, '--text-primary');
        expect(pass.colour).withContext('in its token').toBe(primary);
        expect(pass.tokenColour).withContext('in its token').toBe(primary);
        expect(pass.colourMatches).withContext('in its token').toBeTrue();
        expect(pass.ratio).withContext('in its token, on white').toBeGreaterThanOrEqual(4.5);

        const wrong = paintedVerdict(otherToken, '--text-primary');
        expect(wrong.colour).withContext('in another token').toBe(muted);
        expect(wrong.colourMatches).withContext('in another token').toBeFalse();
        expect(wrong.ratio).withContext('in another token, on white').toBeGreaterThanOrEqual(4.5);

        const dim = paintedVerdict(belowFloor, '--text-primary');
        expect(dim.colourMatches).withContext('below the floor').toBeTrue();
        expect(dim.ratio).withContext('below the floor, on gray-800').toBeLessThan(4.5);
      });
    });

    // A node the page does not draw still computes a colour and a background,
    // so its words would read as painted in the token, at AA.
    it('refuses a node the page does not draw, rather than giving it a verdict', () => {
      const card = box('background-color: #ffffff');
      const unrendered = box('color: var(--text-primary); display: none', card);
      const hidden = box('color: var(--text-primary); visibility: hidden', card);
      const empty = box('color: var(--text-primary); width: 0; height: 0; overflow: hidden', card);
      const drawn = box('color: var(--text-primary)', card);
      for (const node of [unrendered, hidden, empty, drawn]) node.textContent = 'Words';

      inPalette(['light-theme'], () => {
        expect(() => paintedVerdict(unrendered, '--text-primary')).withContext('display: none').toThrowError(/not drawn/);
        expect(() => paintedVerdict(hidden, '--text-primary')).withContext('visibility: hidden').toThrowError(/not drawn/);
        expect(() => paintedVerdict(empty, '--text-primary')).withContext('no size').toThrowError(/not drawn/);
        expect(paintedVerdict(drawn, '--text-primary').colourMatches).withContext('drawn').toBeTrue();
      });
    });

    it('reads the colour a running transition will rest on before it compares it with the token', () => {
      const card = box('background-color: #ffffff');
      const text = box('color: #ffffff; transition: color 60s linear', card);
      text.textContent = 'Words';

      inPalette(['light-theme'], () => {
        expect(getComputedStyle(text).color)
          .withContext('the colour the transition starts from')
          .toBe('rgb(255, 255, 255)');
        text.style.color = 'var(--text-primary)';

        expect(text.getAnimations().length).withContext('the transition is running').toBe(1);
        const verdict = paintedVerdict(text, '--text-primary');
        expect(verdict.colour).withContext('the colour it reads').toBe(tokenValue('--text-primary'));
        expect(verdict.colourMatches).withContext('the colour it reads').toBeTrue();
        expect(verdict.ratio).withContext('the token on white').toBeGreaterThanOrEqual(4.5);
      });
    });

    it('expectToken resolves the token as the property it compares, so a size is held to a size', () => {
      for (const theme of ['light', 'dark'] as const) {
        withTheme(theme, () => {
          const words = box('font-size: var(--text-lg)');
          words.textContent = 'Words';
          expect(tokenValue('--text-lg', 'font-size')).withContext(`${theme}: the token, read as a size`).toMatch(/^[\d.]+px$/);
          expectToken(words, '--text-lg', `${theme} size`, 'font-size');
        });
      }
    });

    it('expectToken refuses a node the page does not draw, and one not in the document, rather than comparing it', () => {
      for (const theme of ['light', 'dark'] as const) {
        withTheme(theme, () => {
          const card = box('background-color: #ffffff');
          const edges: [string, HTMLElement][] = [
            ['display: none', box('border-top: 2px solid var(--border-primary); display: none', card)],
            ['visibility: hidden', box('border-top: 2px solid var(--border-primary); visibility: hidden', card)],
            ['no size', box('border-top: 2px solid var(--border-primary); width: 0; height: 0; overflow: hidden', card)],
            ['drawn', box('border-top: 2px solid var(--border-primary)', card)],
          ];
          for (const [, edge] of edges) edge.textContent = 'Words';

          for (const [label, edge] of edges.slice(0, 3)) {
            expect(() => expectToken(edge, '--border-primary', `${theme} ${label}`, 'border-top-color'))
              .withContext(`${theme}: ${label}`)
              .toThrowError(/not drawn/);
          }
          expectToken(edges[3][1], '--border-primary', `${theme} drawn`, 'border-top-color');
          expect(() => expectToken(document.createElement('div'), '--border-primary', `${theme} detached`, 'border-top-color'))
            .withContext(`${theme}: detached`)
            .toThrowError(/not in the document/);
        });
      }
    });

    it('expectToken refuses a name that is not a hyphenated longhand, and a token the palette does not define, rather than comparing what they read', () => {
      for (const theme of ['light', 'dark'] as const) {
        withTheme(theme, () => {
          const card = box('background-color: #ffffff');
          const edge = box('border-top: 2px solid #ffffff', card);
          const words = box('', card);
          edge.textContent = 'Words';
          words.textContent = 'Words';

          for (const property of ['borderTopColor', 'border-top', 'border-top-colour']) {
            expect(() => expectToken(edge, '--border-primary', `${theme} edge`, property))
              .withContext(`${theme}: ${property}`)
              .toThrowError(/is not a longhand/);
          }
          expect(() => expectToken(words, '--no-such-token', `${theme} words`))
            .withContext(`${theme}: a token no palette defines`)
            .toThrowError(/--no-such-token is not defined/);
        });
      }
    });

    it('expectToken reads a border caught mid-transition at the colour it rests on', () => {
      for (const theme of ['light', 'dark'] as const) {
        withTheme(theme, () => {
          const rest = tokenValue('--border-primary', 'border-top-color');
          expect(rest).withContext(`${theme}: the token against the colour the edge starts from`).not.toBe('rgb(255, 255, 255)');
          const card = box('background-color: #ffffff');
          const edge = box('border-top: 2px solid #ffffff; transition: border-top-color 60s linear', card);
          edge.textContent = 'Words';
          expect(getComputedStyle(edge).borderTopColor)
            .withContext(`${theme}: the colour the transition starts from`)
            .toBe('rgb(255, 255, 255)');
          edge.style.borderTopColor = 'var(--border-primary)';

          expect(edge.getAnimations().length).withContext(`${theme}: the transition is running`).toBe(1);
          expect(getComputedStyle(edge).borderTopColor)
            .withContext(`${theme}: a plain read, caught mid-transition`)
            .not.toBe(rest);
          expectToken(edge, '--border-primary', `${theme} edge`, 'border-top-color');
          expect(edge.getAnimations().length).withContext(`${theme}: the transition, once the edge is read`).toBe(0);
        });
      }
    });

    it('computedAs reads a raw colour as the browser computes it, once motion settles', () => {
      const mix = 'color-mix(in srgb, var(--color-accent) 20%, transparent)';
      const body = document.body;
      for (const theme of ['light', 'dark'] as const) {
        withTheme(theme, () => {
          const edge = box(`border-top: 2px solid ${mix}`);
          const read = computedAs(mix, 'border-top-color');
          expect(read).withContext(`${theme}: a mix with transparent, kept in its own space`).toMatch(/^color\(srgb /);
          expect(read).withContext(`${theme}: the mix, as an edge drawn in it computes`).toBe(getComputedStyle(edge).borderTopColor);

          body.style.setProperty('transition', 'color 60s linear');
          try {
            expect(getComputedStyle(body).color).withContext(`${theme}: the page's colour before it moves`).not.toBe('rgb(255, 0, 0)');
            body.style.setProperty('color', '#ff0000');
            expect(body.getAnimations().length).withContext(`${theme}: the page's colour is in transition`).toBe(1);
            expect(getComputedStyle(body).color)
              .withContext(`${theme}: a plain read of the page's colour, caught mid-transition`)
              .not.toBe('rgb(255, 0, 0)');
            expect(computedAs('currentcolor'))
              .withContext(`${theme}: the colour a probe takes from the page, once the page's transition has settled`)
              .toBe('rgb(255, 0, 0)');
          } finally {
            body.style.removeProperty('transition');
            body.style.removeProperty('color');
          }
        });
      }
    });

    it('tokenValue reads a background and a size through computedAs', () => {
      const fill = box('background-color: var(--surface-card)');
      const words = box('font-size: var(--text-lg)');
      words.textContent = 'Words';
      for (const theme of ['light', 'dark'] as const) {
        withTheme(theme, () => {
          const background = tokenValue('--surface-card', 'background-color');
          expect(background)
            .withContext(`${theme}: a background, as computedAs reads var() of it`)
            .toBe(computedAs('var(--surface-card)', 'background-color'));
          expect(background).withContext(`${theme}: a background, as a box filled with it computes`).toBe(getComputedStyle(fill).backgroundColor);
          const size = tokenValue('--text-lg', 'font-size');
          expect(size).withContext(`${theme}: a size, as computedAs reads var() of it`).toBe(computedAs('var(--text-lg)', 'font-size'));
          expect(size).withContext(`${theme}: a size, as words set in it compute`).toBe(getComputedStyle(words).fontSize);
        });
      }
    });
  });

  describe('selectorsOf', () => {
    it('splits a selector list at its top-level commas only, keeping :is(), :not() and attribute lists whole', () => {
      expect(selectorsOf('.a, .x:is(.b, .c):active,.y:not(.d,.e) > .f, [data-g="h,i"]')).toEqual([
        '.a',
        '.x:is(.b, .c):active',
        '.y:not(.d,.e) > .f',
        '[data-g="h,i"]',
      ]);
      expect(selectorsOf('.only')).toEqual(['.only']);
    });
  });

  describe('hoverValue', () => {
    let button: HTMLElement;
    let other: HTMLElement;

    beforeEach(() => {
      const fixture = TestBed.createComponent(HoverFixtureComponent);
      fixture.detectChanges();
      button = fixture.nativeElement.querySelector('.chip');
      other = fixture.nativeElement.querySelector('.other');
    });

    it('returns the declared value of a :hover rule rewritten by encapsulation', () => {
      expect(hoverValue(button, '.chip', 'background-color')).toBe('var(--pc-hover-fill)');
      expect(hoverValue(button, '.chip', 'color')).toBe('rgb(1, 2, 3)');
    });

    it('returns a value that measures once applied to the element', () => {
      button.style.setProperty('--pc-hover-fill', '#3f51b5');
      button.style.setProperty('background-color', hoverValue(button, '.chip', 'background-color'));
      expect(paintedBackground(button)).toEqual([63, 81, 181]);
    });

    it('throws when no :hover rule declares the property for that element', () => {
      expect(() => hoverValue(button, '.nowhere', 'background-color')).toThrowError(
        /no :hover rule/
      );
      expect(() => hoverValue(button, '.chip', 'border-color')).toThrowError(/no :hover rule/);
      expect(() => hoverValue(other, '.chip', 'background-color')).toThrowError(/no :hover rule/);
    });
  });

  /**
   * Global and Material stylesheets are not rewritten by encapsulation, so a
   * `:hover` can stand alone as a compound, and a state layer is a rule on a
   * pseudo-element.
   */
  describe('hoverValue on unencapsulated selectors', () => {
    let sheet: HTMLStyleElement;

    /** A div carrying `className`, under `parent`. */
    function classed(className: string, parent?: HTMLElement): HTMLElement {
      const el = box('', parent);
      el.className = className;
      return el;
    }

    beforeEach(() => {
      sheet = document.createElement('style');
      sheet.textContent = `
        .pc-list :hover { color: rgb(4, 5, 6); }
        :hover > .pc-child { outline-color: rgb(7, 8, 9); }
        .pc-button:hover > .pc-ripple::before { opacity: 0.08; }
        .pc-button:hover > .pc-ripple:after { opacity: 0.12; }
      `;
      document.head.appendChild(sheet);
    });

    afterEach(() => sheet.remove());

    it('reads a :hover that is a compound of its own as any hovered element', () => {
      const list = classed('pc-list');
      const item = classed('', list);

      expect(hoverValue(item, '.pc-list', 'color')).toBe('rgb(4, 5, 6)');
      // The rule styles what is hovered inside the list, not the list itself.
      expect(() => hoverValue(list, '.pc-list', 'color')).toThrowError(/no :hover rule/);
    });

    it('reads a selector that opens with a bare :hover', () => {
      const child = classed('pc-child', classed(''));
      expect(hoverValue(child, '.pc-child', 'outline-color')).toBe('rgb(7, 8, 9)');
    });

    it('names the pseudo-element rules it found when asked about the element itself', () => {
      const ripple = classed('pc-ripple', classed('pc-button'));
      expect(() => hoverValue(ripple, '.pc-button', 'opacity')).toThrowError(
        /no :hover rule .*declares opacity for this element.*::before.*::after/
      );
    });

    it('reads a rule that paints a pseudo-element when asked for that pseudo-element', () => {
      const ripple = classed('pc-ripple', classed('pc-button'));
      expect(hoverValue(ripple, '.pc-button', 'opacity', '::before')).toBe('0.08');
      // Written `:after`, the legacy form, which the CSSOM serialises as `::after`.
      expect(hoverValue(ripple, '.pc-button', 'opacity', '::after'))
        .withContext('the rule written :after, the legacy form, which the CSSOM serialises as ::after')
        .toBe('0.12');

      const item = classed('', classed('pc-list'));
      expect(() => hoverValue(item, '.pc-list', 'color', '::before')).toThrowError(
        /for this element's ::before.*for the element itself/
      );
    });
  });
});
