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
 * pieces meet the next tile's and the stripes run on unbroken. `tint`, when
 * given, is painted under the lines; without it the gaps are clear, and a bar
 * filled with the pattern shows what lies behind it.
 *
 * The tile is drawn on an offscreen canvas and repeated. Where no 2D context
 * can be had, the tint (or the line colour, with no tint) is returned as a
 * plain colour, so a chart still draws a fill rather than throwing.
 */
export function diagonalHatch(colour: string, { density, tint }: HatchOptions): CanvasPattern | string {
  const fallback = tint ?? colour;
  const size = HATCH_TILE[density];
  const tile = document.createElement('canvas');
  tile.width = size;
  tile.height = size;
  const context = tile.getContext('2d');
  if (!context) {
    return fallback;
  }

  if (tint) {
    context.fillStyle = tint;
    context.fillRect(0, 0, size, size);
  }
  context.strokeStyle = colour;
  context.lineWidth = HATCH_LINE_WIDTH;
  context.beginPath();
  for (const offset of [-size, 0, size]) {
    context.moveTo(offset, size);
    context.lineTo(offset + size, 0);
  }
  context.stroke();

  return context.createPattern(tile, 'repeat') ?? fallback;
}
