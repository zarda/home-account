/// <reference types="jasmine" />
import { catalogTranslator } from './catalog-translator';
import { runAxe, summarizeViolations } from './axe';
import { withTheme } from './painted-contrast';

/** What a card's spec hands `describeSpinnerWhileOut`. */
export interface SpinnerWhileOutCase {
  /** What the spinner waits for, as the case titles name it: "the budgets". */
  waitsFor: string;
  /** The words the spinner is named and captioned in, in each catalog. */
  words: Readonly<Record<'en' | 'ja' | 'tc', string>>;
  /** The card's host element, read before each case. */
  host: () => HTMLElement;
  /** Draws the card with its read out, its words said by `say`. */
  draw: (say: ReturnType<typeof catalogTranslator>) => void;
}

const CARD_WIDTH = 280;
const AXE_TIMEOUT_MS = 15000;

/**
 * The cases a dashboard card's spinner holds while its read is out: named for
 * what it waits for, in the words drawn under it, in every catalog; those
 * words whole in a 280px card at the largest text size; and nothing for axe
 * to report in either theme. Call it inside the card's own `describe`, whose
 * `beforeEach` has made the fixture `host` reads.
 */
export function describeSpinnerWhileOut(given: SpinnerWhileOutCase): void {
  describe('its spinner, while the read is out', () => {
    let host: HTMLElement;

    const drawnWords = (): HTMLElement => host.querySelector<HTMLElement>('app-loading-spinner .spinner-message')!;
    const draw = (locale: 'en' | 'ja' | 'tc'): void => given.draw(catalogTranslator(locale, { strict: true }));

    beforeEach(() => {
      host = given.host();
      host.style.display = 'block';
      host.style.width = `${CARD_WIDTH}px`;
      const face = "Verdana, 'DejaVu Sans', sans-serif";
      host.style.fontFamily = face;
      for (const token of ['--mat-sys-body-large-font', '--mat-sys-body-small-font', '--mat-sys-label-large-font']) {
        host.style.setProperty(token, face);
      }
      document.body.appendChild(host);
    });

    afterEach(() => {
      document.documentElement.style.removeProperty('--app-font-scale');
      host.remove();
    });

    for (const locale of ['en', 'ja', 'tc'] as const) {
      it(`is named for ${given.waitsFor} it waits for, in the words drawn under it, in ${locale}`, () => {
        draw(locale);

        expect(host.querySelector('mat-spinner')?.getAttribute('aria-label'))
          .withContext('its name')
          .toBe(given.words[locale]);
        expect(drawnWords().textContent?.trim()).withContext('the words under it').toBe(given.words[locale]);
      });

      it(`draws its words whole inside a 280px card at the largest text size, in ${locale}`, () => {
        draw(locale);
        const normalSize = parseFloat(getComputedStyle(drawnWords()).fontSize);

        document.documentElement.style.setProperty('--app-font-scale', '1.3');

        const words = drawnWords();
        expect(parseFloat(getComputedStyle(words).fontSize)).withContext('the text size').toBeCloseTo(normalSize * 1.3, 1);
        const card = host.querySelector('mat-card')!.getBoundingClientRect();
        expect(card.width).withContext("the card's width").toBeCloseTo(CARD_WIDTH, 0);
        const range = document.createRange();
        range.selectNodeContents(words);
        const text = range.getBoundingClientRect();
        expect(text.width).withContext('the words drawn').toBeGreaterThan(0);
        expect(text.left).withContext("the words' start inside the card").toBeGreaterThanOrEqual(card.left);
        expect(text.right).withContext("the words' end inside the card").toBeLessThanOrEqual(card.right);
        expect(text.bottom).withContext("the words' last line inside the card").toBeLessThanOrEqual(card.bottom);
        expect(words.scrollWidth).withContext('nothing cut').toBeLessThanOrEqual(words.clientWidth);
      });
    }

    for (const theme of ['light', 'dark'] as const) {
      it(`gives axe nothing to report over the loading card, in the ${theme} theme`, async () => {
        draw('en');

        await withTheme(theme, async () => {
          expect(summarizeViolations(await runAxe(host))).toEqual([]);
        });
      }, AXE_TIMEOUT_MS);
    }
  });
}
