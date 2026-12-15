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

  it('paints in the colour it is given, so two colours give two patterns that paint differently', () => {
    const first = paintedPixels(diagonalHatch(line, { density: 'dense' }));
    const second = paintedPixels(diagonalHatch(otherLine, { density: 'dense' }));

    expect(countNear(first, colourChannels(line))).toBeGreaterThan(0);
    expect(countNear(first, colourChannels(otherLine))).toBe(0);
    expect(countNear(second, colourChannels(otherLine))).toBeGreaterThan(0);
    expect(countNear(second, colourChannels(line))).toBe(0);
  });
});
