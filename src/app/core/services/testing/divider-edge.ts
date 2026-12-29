/// <reference types="jasmine" />
import { channels, inPalette, PALETTES, paintedBackground, ratio, tokenValue } from './painted-contrast';

/**
 * How thick the line `property` colours is drawn on `el`, in px: a border's
 * own width, nothing where its style draws none, or for a line drawn as a
 * box's fill (`background-color`) the box's thinner side, nothing where the
 * box has collapsed or is not drawn. A line of the right colour and no
 * thickness is no line.
 */
export function edgeWidth(el: HTMLElement, property: string): number {
  if (property === 'background-color') {
    const { width, height } = el.getBoundingClientRect();
    return Math.min(width, height);
  }
  const style = getComputedStyle(el);
  if (style.getPropertyValue(property.replace(/-color$/, '-style')) === 'none') return 0;
  return parseFloat(style.getPropertyValue(property.replace(/-color$/, '-width'))) || 0;
}

/**
 * A border or divider is the colour it was in light and dark, and reads at
 * 3:1 or better against the surface painted under it in both high-contrast
 * palettes, which `--surface-muted` does not move and `--border-secondary` does.
 *
 * `property` is the longhand colour as CSS spells it: a border's
 * (`border-block-start-color`, `border-top-color`), read against what is
 * painted behind the border, or `background-color` for a line drawn as a
 * 1px box's fill, read against what is painted behind the box (its parent's
 * chain, since the box's own fill is the line). `was` is the token the edge was drawn in before it took
 * the border's, which reads the same as `--border-secondary` outside high contrast.
 *
 * The line is also at least 1px thick in every palette (edgeWidth): its
 * colour alone would pass for a border of no width or a box that collapsed.
 */
export function expectEdgeFirmInHighContrast(
  el: HTMLElement,
  property: string,
  label: string,
  was = '--surface-muted'
): void {
  const under = property === 'background-color' ? (el.parentElement ?? el) : el;
  for (const { name, classes } of PALETTES) {
    inPalette(classes, () => {
      const painted = getComputedStyle(el).getPropertyValue(property);
      expect(edgeWidth(el, property)).withContext(`${name}: ${label}, how thick it is drawn, px`).toBeGreaterThanOrEqual(1);
      if (classes.includes('high-contrast')) {
        expect(ratio(channels(painted).rgb, paintedBackground(under)))
          .withContext(`${name}: ${label} against the surface under it`)
          .toBeGreaterThanOrEqual(3);
      } else {
        expect(painted).withContext(`${name}: ${label}, the colour it was`).toBe(tokenValue(was, property));
      }
    });
  }
}
