/** How closely a hatch's lines stand: a dense tile is half the side of a sparse one. */
export type HatchDensity = 'dense' | 'sparse';

export interface HatchOptions {
  density: HatchDensity;
  /** A colour painted under the lines; with none, the gaps between them stay clear. */
  tint?: string;
}

/** The side of one square tile, in CSS pixels, per density. */
const HATCH_TILE: Readonly<Record<HatchDensity, number>> = { dense: 6, sparse: 12 };

/** The width of a hatch line, in CSS pixels. */
const HATCH_LINE_WIDTH = 2;

/**
 * A fill of diagonal lines in `colour`, rising left to right at 45 degrees,
 * for a chart series that must read apart from its neighbours without its
 * colour: a reader who cannot tell red from green, or a page printed in grey,
 * still sees which bars are hatched and how closely. A `dense` tile is 6px
 * square and a `sparse` one 12px, each crossed by a 2px line; the line is
 * drawn three times, through the tile and through its two corners, so the
 * pieces meet the next tile's and the stripes run on unbroken. Each line ends
 * in a square cap: a butt cap stops a corner's line square to its own
 * direction at the corner, which paints half of the corner's pixel and
 * leaves a notch in the stripe there. `tint`, when given, is painted under
 * the lines; without it the gaps are clear, and a bar filled with the pattern
 * shows what lies behind it.
 *
 * The tile is drawn on an offscreen canvas and repeated. It is drawn in the
 * device's pixels, the window's ratio at the moment it is made: Chart.js
 * scales its canvas by that ratio, and a tile of CSS pixels stretched over a
 * denser screen reads soft. The tile's side is a whole number of pixels, and
 * the pattern is scaled back so that it repeats every 6 or 12 CSS pixels
 * whatever the ratio. A page zoomed out below a ratio of 1 keeps the CSS
 * size. A ratio that changes later, a window moved to another screen, is met
 * when the chart's data is next computed.
 *
 * Where no 2D context can be had, the tint (or the line colour, with no tint)
 * is returned as a plain colour, so a chart still draws a fill rather than
 * throwing.
 */
export function diagonalHatch(colour: string, { density, tint }: HatchOptions): CanvasPattern | string {
  const fallback = tint ?? colour;
  const size = HATCH_TILE[density];
  const pixels = Math.ceil(size * Math.max(1, window.devicePixelRatio || 1));
  const scale = pixels / size;
  const tile = document.createElement('canvas');
  tile.width = pixels;
  tile.height = pixels;
  const context = tile.getContext('2d');
  if (!context) {
    return fallback;
  }

  context.scale(scale, scale);
  if (tint) {
    context.fillStyle = tint;
    context.fillRect(0, 0, size, size);
  }
  context.strokeStyle = colour;
  context.lineWidth = HATCH_LINE_WIDTH;
  context.lineCap = 'square';
  context.beginPath();
  for (const offset of [-size, 0, size]) {
    context.moveTo(offset, size);
    context.lineTo(offset + size, 0);
  }
  context.stroke();

  const pattern = context.createPattern(tile, 'repeat');
  if (pattern && scale !== 1) {
    pattern.setTransform(new DOMMatrix().scale(1 / scale));
  }
  return pattern ?? fallback;
}
