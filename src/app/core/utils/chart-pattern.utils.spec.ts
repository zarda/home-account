import { colourChannels, countNear, isNear, paintedPixels, pixelsOf } from '../services/testing/pattern-pixels';
import { diagonalHatch } from './chart-pattern.utils';

describe('diagonalHatch', () => {
  const line = '#1d4ed8';
  const otherLine = '#b91c1c';
  const tint = 'rgba(250, 204, 21, 0.35)';

  it('is a CanvasPattern, dense or sparse, over a tint or over nothing', () => {
    expect(diagonalHatch(line, { density: 'dense' })).toBeInstanceOf(CanvasPattern);
    expect(diagonalHatch(line, { density: 'sparse' })).toBeInstanceOf(CanvasPattern);
    expect(diagonalHatch(line, { density: 'dense', tint })).toBeInstanceOf(CanvasPattern);
  });

  it('paints some of the pixels it fills in the line colour, and not all of them', () => {
    for (const density of ['dense', 'sparse'] as const) {
      const image = paintedPixels(diagonalHatch(line, { density }));
      const total = image.width * image.height;
      const lines = countNear(image, colourChannels(line));

      expect(lines).withContext(`${density} line pixels`).toBeGreaterThan(total * 0.05);
      expect(lines).withContext(`${density} line pixels`).toBeLessThan(total * 0.75);
    }
  });

  it('lays the tint under every gap: no pixel is clear, and every one the lines miss is the tint', () => {
    const image = paintedPixels(diagonalHatch(line, { density: 'dense', tint }));
    const lineColour = colourChannels(line);
    const tintColour = colourChannels(tint);
    const pixels = pixelsOf(image);

    expect(pixels.filter(pixel => pixel[3] === 0).length).withContext('clear pixels').toBe(0);
    expect(pixels.filter(pixel => pixel[3] < tintColour[3] - 2).length)
      .withContext('pixels fainter than the tint')
      .toBe(0);
    expect(countNear(image, tintColour)).withContext('tint pixels').toBeGreaterThan(pixels.length * 0.1);
    expect(countNear(image, lineColour)).withContext('line pixels').toBeGreaterThan(pixels.length * 0.1);
  });

  it('leaves the gaps clear over nothing: every pixel the lines miss is fully transparent', () => {
    const image = paintedPixels(diagonalHatch(line, { density: 'sparse' }));
    const lineColour = colourChannels(line);
    const pixels = pixelsOf(image);
    const clear = pixels.filter(pixel => pixel[3] === 0).length;
    const lines = pixels.filter(pixel => isNear(pixel, lineColour)).length;
    const lineEdges = pixels.filter(pixel => pixel[3] >= 64 && !isNear(pixel, lineColour));

    expect(clear).withContext('clear pixels').toBeGreaterThan(pixels.length * 0.25);
    expect(lines).withContext('line pixels').toBeGreaterThan(0);
    expect(lineEdges.every(([r, g, b]) => isNear([r, g, b, 255], [lineColour[0], lineColour[1], lineColour[2], 255])))
      .withContext('a part-painted pixel is the line colour at part strength, not some other colour')
      .toBeTrue();
  });

  it('paints a clearly larger share in a dense tile than in a sparse one', () => {
    const painted = (density: 'dense' | 'sparse') =>
      pixelsOf(paintedPixels(diagonalHatch(line, { density }), 48)).filter(pixel => pixel[3] > 0).length;

    expect(painted('dense')).toBeGreaterThan(painted('sparse') * 1.5);
  });

  it('joins its lines across the tile edges: every row of a wide fill paints the same share', () => {
    const image = paintedPixels(diagonalHatch(line, { density: 'sparse' }), 48);
    const lineColour = colourChannels(line);
    const shares = Array.from({ length: image.height }, (_, row) => {
      const rowPixels = pixelsOf(image).slice(row * image.width, (row + 1) * image.width);
      return rowPixels.filter(pixel => isNear(pixel, lineColour)).length;
    });

    expect(Math.max(...shares) - Math.min(...shares)).toBeLessThanOrEqual(4);
    expect(Math.min(...shares)).toBeGreaterThan(0);
  });

  describe('against the device pixel ratio', () => {
    let reported: jasmine.Spy<() => number>;
    let made: jasmine.Spy;

    beforeEach(() => {
      reported = spyOnProperty(window, 'devicePixelRatio', 'get').and.returnValue(1);
      made = spyOn(document, 'createElement').and.callThrough();
    });

    /** The pixels of a canvas `size` CSS pixels square whose context is scaled by `ratio`, as Chart.js scales its own, once filled with `fill`. */
    function paintedAt(fill: CanvasPattern | string, ratio: number, size = 24): ImageData {
      const canvas = document.createElement('canvas');
      canvas.width = size * ratio;
      canvas.height = size * ratio;
      const context = canvas.getContext('2d', { willReadFrequently: true })!;
      context.scale(ratio, ratio);
      context.fillStyle = fill;
      context.fillRect(0, 0, size, size);
      return context.getImageData(0, 0, canvas.width, canvas.height);
    }

    /** The hatch made while the window reports `ratio`, and the tile it was drawn on. */
    function hatchAt(ratio: number, density: 'dense' | 'sparse'): { fill: CanvasPattern | string; tile: HTMLCanvasElement } {
      reported.and.returnValue(ratio);
      made.calls.reset();
      const fill = diagonalHatch(line, { density });
      return { fill, tile: made.calls.first().returnValue as HTMLCanvasElement };
    }

    const alphaAt = (image: ImageData, x: number, y: number): number => image.data[(y * image.width + x) * 4 + 3];

    /** The largest difference in strength between a pixel and the one `period` pixels to its right, over the image. */
    function drift(image: ImageData, period: number): number {
      let worst = 0;
      for (let y = 0; y < image.height; y++) {
        for (let x = 0; x + period < image.width; x++) {
          worst = Math.max(worst, Math.abs(alphaAt(image, x, y) - alphaAt(image, x + period, y)));
        }
      }
      return worst;
    }

    it('draws its tile in CSS pixels at a ratio of 1, as it did', () => {
      expect(hatchAt(1, 'dense').tile.width).toBe(6);
    });

    it('draws its tile in device pixels at a ratio of 2, twice the side, and repeats every 6 and 12 CSS pixels all the same', () => {
      for (const [density, side] of [['dense', 6], ['sparse', 12]] as const) {
        const { fill, tile } = hatchAt(2, density);

        expect([tile.width, tile.height]).withContext(`${density} tile`).toEqual([side * 2, side * 2]);
        expect(drift(paintedAt(fill, 2, 48), side * 2)).withContext(`${density}, on a canvas scaled by 2`).toBeLessThanOrEqual(8);
        expect(drift(paintedAt(fill, 1, 48), side)).withContext(`${density}, on a canvas that is not scaled`).toBeLessThanOrEqual(40);
      }
    });

    it('paints fewer part-strength pixels on a canvas scaled by 2 than the one-ratio tile stretched over it', () => {
      const partStrength = (fill: CanvasPattern | string) =>
        pixelsOf(paintedAt(fill, 2, 48)).filter(pixel => pixel[3] > 48 && pixel[3] < 208).length;
      const stretched = partStrength(hatchAt(1, 'sparse').fill);
      const drawn = partStrength(hatchAt(2, 'sparse').fill);

      expect(stretched).withContext('the stretched tile is soft').toBeGreaterThan(0);
      expect(drawn).toBeLessThan(stretched * 0.75);
    });

    it('keeps a tile of whole pixels and the same 6px period at a ratio that is no whole number', () => {
      for (const [ratio, pixels] of [[1.5, 9], [2.625, 16]] as const) {
        const { fill, tile } = hatchAt(ratio, 'dense');

        expect(tile.width).withContext(`at ${ratio}`).toBe(pixels);
        expect(drift(paintedAt(fill, 1, 48), 6)).withContext(`at ${ratio}, on a canvas that is not scaled`).toBeLessThanOrEqual(40);
      }
    });

    it('never draws a tile smaller than its CSS size, on a page zoomed out below a ratio of 1', () => {
      expect(hatchAt(0.5, 'sparse').tile.width).toBe(12);
    });
  });

  it("closes the stripe at a tile's corners: the pixel in each corner a stripe crosses is painted as the stripe's middle is", () => {
    spyOnProperty(window, 'devicePixelRatio', 'get').and.returnValue(1);
    for (const [density, side] of [['dense', 6], ['sparse', 12]] as const) {
      const image = paintedPixels(diagonalHatch(line, { density }), side * 2);
      const alpha = (x: number, y: number) => image.data[(y * image.width + x) * 4 + 3];

      for (const [x, y] of [[0, 0], [side - 1, side - 1], [side, side], [side * 2 - 1, side * 2 - 1]]) {
        expect(alpha(x, y)).withContext(`${density}, the corner pixel at ${x},${y}`).toBeGreaterThan(180);
      }
    }
  });

  it('paints in the colour it is given, so two colours give two patterns that paint differently', () => {
    const first = paintedPixels(diagonalHatch(line, { density: 'dense' }));
    const second = paintedPixels(diagonalHatch(otherLine, { density: 'dense' }));

    expect(countNear(first, colourChannels(line))).toBeGreaterThan(0);
    expect(countNear(first, colourChannels(otherLine))).toBe(0);
    expect(countNear(second, colourChannels(otherLine))).toBeGreaterThan(0);
    expect(countNear(second, colourChannels(line))).toBe(0);
  });
});
