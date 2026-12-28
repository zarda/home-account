/// <reference types="jasmine" />
import { accessibleName } from './axe';
import { inPalette, PALETTES } from './painted-contrast';

/** What a spec hands `describeSavedAnswerPin` before each of its cases. */
export interface SavedAnswerPinStage {
  /** The element the saved answers' rows are drawn under. */
  root: () => HTMLElement;
  /** Draws the page again after a press. */
  render: () => void;
  /** The service's `togglePin` stand-in, which must also turn the stored answer's `pinned`. */
  togglePin: jasmine.Spy;
}

const FILLED = 'Material Icons';
const OUTLINED = 'Material Icons Outlined';

/** The first face in an element's computed font family, unquoted. */
export function firstFace(element: Element): string {
  return getComputedStyle(element).fontFamily.split(',')[0].replace(/["']/g, '').trim();
}

/**
 * The cases every list of saved answers owes its pin (ADR 0248): a pinned
 * answer's glyph is drawn from the filled icon font and an unpinned one's
 * from the outlined, in every palette, so the two differ by shape and not
 * by colour alone; a press swaps the face and `aria-pressed` together; and
 * the button keeps its name, its ligature, its hidden glyph and both boxes
 * whichever way it stands.
 *
 * The saved answers page and Smart Search's own list draw the same rows, and
 * each wrote this block out (#673). Call it inside the spec's `describe`,
 * where a third list of the rows would call it too. `stage` runs before each
 * case: it stores a pinned answer whose row reads *question a-1* and an
 * unpinned one that reads *question a-2*, draws them, and answers the
 * handles above.
 */
export function describeSavedAnswerPin(stage: () => SavedAnswerPinStage): void {
  describe("a saved answer's pin, filled when pinned and outlined when not", () => {
    let staged: SavedAnswerPinStage;

    const pinOf = (id: string): HTMLButtonElement => {
      const rows = Array.from(staged.root().querySelectorAll<HTMLElement>('.history-row'));
      const row = rows.find(each => each.textContent?.includes(`question ${id}`));
      if (!row) throw new Error(`describeSavedAnswerPin: no row reads "question ${id}"`);
      return row.querySelector('.history-pin') as HTMLButtonElement;
    };
    const glyphOf = (pin: HTMLElement): HTMLElement => pin.querySelector('mat-icon') as HTMLElement;
    const boxOf = (element: HTMLElement) => {
      const { width, height } = element.getBoundingClientRect();
      return { width, height };
    };

    beforeEach(() => {
      staged = stage();
    });

    for (const palette of PALETTES) {
      it(`draws a pinned answer's glyph from the filled icon font and an unpinned one's from the outlined, in ${palette.name}`, () => {
        inPalette(palette.classes, () => {
          const pinned = glyphOf(pinOf('a-1'));
          const loose = glyphOf(pinOf('a-2'));

          expect(firstFace(pinned)).withContext('the pinned glyph').toBe(FILLED);
          expect(firstFace(loose)).withContext('the unpinned glyph').toBe(OUTLINED);
          expect(firstFace(pinned)).withContext('the two differ by more than colour').not.toBe(firstFace(loose));
        });
      });
    }

    it('swaps the face and aria-pressed together on a press, and back on the next', () => {
      const state = () => ({
        family: firstFace(glyphOf(pinOf('a-2'))),
        pressed: pinOf('a-2').getAttribute('aria-pressed'),
      });
      expect(state()).toEqual({ family: OUTLINED, pressed: 'false' });

      pinOf('a-2').click();
      staged.render();
      expect(staged.togglePin).toHaveBeenCalledWith('a-2', true);
      expect(state()).withContext('after the first press').toEqual({ family: FILLED, pressed: 'true' });

      pinOf('a-2').click();
      staged.render();
      expect(staged.togglePin).toHaveBeenCalledWith('a-2', false);
      expect(state()).withContext('after the second press').toEqual({ family: OUTLINED, pressed: 'false' });
    });

    it('keeps its name, its ligature, its hidden glyph and both boxes the same pinned and unpinned', () => {
      const read = () => ({
        name: accessibleName(pinOf('a-2')),
        ligature: glyphOf(pinOf('a-2')).textContent?.trim(),
        hidden: glyphOf(pinOf('a-2')).getAttribute('aria-hidden'),
        button: boxOf(pinOf('a-2')),
        glyph: boxOf(glyphOf(pinOf('a-2'))),
      });
      const loose = read();
      expect(loose.ligature).toBe('push_pin');
      expect(loose.hidden).toBe('true');

      pinOf('a-2').click();
      staged.render();
      expect(pinOf('a-2').getAttribute('aria-pressed')).toBe('true');
      expect(read()).toEqual(loose);
    });
  });
}
