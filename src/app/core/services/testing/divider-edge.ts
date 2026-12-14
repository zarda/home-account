/// <reference types="jasmine" />
import { channels, inPalette, PALETTES, paintedBackground, ratio, tokenValue } from './painted-contrast';

/**
 * A border or divider is the colour it was in light and dark, and reads at
 * 3:1 or better against the surface painted under it in both high-contrast
 * palettes, which `--surface-muted` does not move and `--border-secondary` does.
 *
 * `property` is the longhand colour as CSS spells it (`border-block-start-color`,
 * `border-top-color`); `was` is the token the edge was drawn in before it took
 * the border's, which reads the same as `--border-secondary` outside high contrast.
 */
export function expectEdgeFirmInHighContrast(
  el: HTMLElement,
  property: string,
  label: string,
  was = '--surface-muted'
): void {
  for (const { name, classes } of PALETTES) {
    inPalette(classes, () => {
      const painted = getComputedStyle(el).getPropertyValue(property);
      if (classes.includes('high-contrast')) {
        expect(ratio(channels(painted).rgb, paintedBackground(el)))
          .withContext(`${name}: ${label} against the surface under it`)
          .toBeGreaterThanOrEqual(3);
      } else {
        expect(painted).withContext(`${name}: ${label}, the colour it was`).toBe(tokenValue(was, property));
      }
    });
  }
}
