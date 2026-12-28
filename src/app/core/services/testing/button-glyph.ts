/// <reference types="jasmine" />
import { pinToggleFace } from './toggle-row';

/** The first text of `label` that is words and no icon's ligature, or null. */
function wordsOf(label: HTMLElement): Text | null {
  const walker = document.createTreeWalker(label, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (node.textContent?.trim() && !node.parentElement?.closest('mat-icon')) return node as Text;
  }
  return null;
}

/**
 * How far `button`'s words start after its glyph ends, in px along the
 * button's own reading direction: from the glyph's right edge to the words'
 * left one left to right, and from the words' right edge to the glyph's
 * left one right to left. Negative when the glyph stands after the words or
 * over them; null where the button has no glyph, no label or no words.
 */
export function glyphToWordsGap(button: HTMLElement): number | null {
  const glyph = button.querySelector<HTMLElement>('mat-icon');
  const label = button.querySelector<HTMLElement>('.mdc-button__label');
  const words = label ? wordsOf(label) : null;
  if (!glyph || !words) return null;
  const range = document.createRange();
  range.selectNodeContents(words);
  const text = range.getBoundingClientRect();
  const box = glyph.getBoundingClientRect();
  return getComputedStyle(button).direction === 'rtl' ? box.left - text.right : text.left - box.right;
}

/**
 * Pins the face Verdana on `host`, where Karma serves no web font, and holds
 * the glyph of the primary `button` to Material's icon slot: its parent is
 * the button, it stands before the label and not in it, its inline margins
 * are the two Material sets on a filled button (8px after, -8px before),
 * read as left and right by the button's direction and not as the glyph's
 * own logical sides, since the icon font's rule keeps a glyph left to right
 * inside a button that reads right to left,
 * it stands before the words by that margin in the button's own direction,
 * to their left when read left to right and to their right when read right
 * to left (`glyphToWordsGap`), and
 * its vertical middle is within 1px of the middle of the words' own text.
 * The words' rect and the glyph's box must each have a width and a height,
 * so a collapsed or hidden button cannot pass on two empty rects. A missing
 * label is a failure that says the checks reading it did not run; the
 * checks that need only the glyph still run. A `mat-icon` keeps its box
 * without the icon font, so the case does not wait for one. `name` says which button and text size in a failure.
 */
export function expectGlyphInIconSlot(host: HTMLElement, button: HTMLElement, name: string): void {
  pinToggleFace(host);
  const glyph = button.querySelector('mat-icon') as HTMLElement | null;
  const label = button.querySelector('.mdc-button__label') as HTMLElement | null;
  expect(glyph).withContext(`${name}: the glyph`).toBeTruthy();
  if (!glyph) return;
  expect(glyph.parentElement).withContext(`${name}: the glyph's parent`).toBe(button);
  expect(label)
    .withContext(`${name}: the label is missing, so the checks that read it (place, order, words, middles) did not run`)
    .toBeTruthy();
  if (label) {
    expect(label.contains(glyph)).withContext(`${name}: the glyph inside the label`).toBeFalse();
    expect(glyph.compareDocumentPosition(label) & Node.DOCUMENT_POSITION_FOLLOWING)
      .withContext(`${name}: the glyph before the label`)
      .toBeTruthy();
  }

  const own = getComputedStyle(glyph);
  const rtl = getComputedStyle(button).direction === 'rtl';
  expect(rtl ? own.marginLeft : own.marginRight).withContext(`${name}: margin after the glyph`).toBe('8px');
  expect(rtl ? own.marginRight : own.marginLeft).withContext(`${name}: margin before the glyph`).toBe('-8px');

  if (!label) return;
  const words = wordsOf(label);
  expect(words).withContext(`${name}: the words`).toBeTruthy();
  if (!words) return;
  const range = document.createRange();
  range.selectNodeContents(words);
  const text = range.getBoundingClientRect();
  const box = glyph.getBoundingClientRect();
  expect(text.width).withContext(`${name}: the words' width`).toBeGreaterThan(0);
  expect(text.height).withContext(`${name}: the words' height`).toBeGreaterThan(0);
  expect(box.width).withContext(`${name}: the glyph's width`).toBeGreaterThan(0);
  expect(box.height).withContext(`${name}: the glyph's height`).toBeGreaterThan(0);
  expect(glyphToWordsGap(button))
    .withContext(`${name}: from the glyph's end to the words' start, px, along the button's direction`)
    .toBeGreaterThanOrEqual(7.5);
  expect(Math.abs(box.top + box.height / 2 - (text.top + text.height / 2)))
    .withContext(`${name}: the glyph's middle against the words' middle`)
    .toBeLessThanOrEqual(1);
}
