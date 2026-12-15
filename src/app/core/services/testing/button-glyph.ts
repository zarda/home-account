/// <reference types="jasmine" />
import { pinToggleFace } from './toggle-row';

/**
 * Pins the face Verdana on `host`, where Karma serves no web font, and holds
 * the glyph of the primary `button` to Material's icon slot: its parent is
 * the button, it stands before the label and not in it, its inline margins
 * are the two Material sets on a filled button (8px after, -8px before), and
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
  expect(own.marginInlineEnd).withContext(`${name}: margin after the glyph`).toBe('8px');
  expect(own.marginInlineStart).withContext(`${name}: margin before the glyph`).toBe('-8px');

  if (!label) return;
  const walker = document.createTreeWalker(label, NodeFilter.SHOW_TEXT);
  let words: Text | null = null;
  for (let node = walker.nextNode(); node && !words; node = walker.nextNode()) {
    if (node.textContent?.trim() && !node.parentElement?.closest('mat-icon')) words = node as Text;
  }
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
  expect(Math.abs(box.top + box.height / 2 - (text.top + text.height / 2)))
    .withContext(`${name}: the glyph's middle against the words' middle`)
    .toBeLessThanOrEqual(1);
}
