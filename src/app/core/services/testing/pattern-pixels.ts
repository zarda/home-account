/** Red, green, blue and alpha, each 0 to 255, as `getImageData` reads them. */
export type Rgba = readonly [number, number, number, number];

/**
 * The pixels a canvas `size` CSS pixels square shows once it is filled with
 * `fill`, a colour string, a gradient or a pattern, over nothing. A chart
 * dataset's fill is read this way because a `CanvasPattern` keeps its tile to
 * itself: what it paints is the only thing a spec can hold.
 */
export function paintedPixels(fill: unknown, size = 24): ImageData {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) {
    throw new Error('no 2D context to paint the fill on');
  }
  context.fillStyle = fill as string | CanvasGradient | CanvasPattern;
  context.fillRect(0, 0, size, size);
  return context.getImageData(0, 0, size, size);
}

/** A CSS colour as the four channels a canvas paints it in. */
export function colourChannels(colour: string): Rgba {
  const [r, g, b, a] = paintedPixels(colour, 1).data;
  return [r, g, b, a];
}

/** Every pixel of `image`, in reading order. */
export function pixelsOf(image: ImageData): Rgba[] {
  const pixels: Rgba[] = [];
  for (let i = 0; i < image.data.length; i += 4) {
    pixels.push([image.data[i], image.data[i + 1], image.data[i + 2], image.data[i + 3]]);
  }
  return pixels;
}

/**
 * Whether `pixel` is `target` to within `tolerance` on every channel. The
 * tolerance absorbs a canvas's premultiplied rounding of a part-clear colour,
 * not anti-aliasing: a pixel an edge blends is meant to miss.
 */
export function isNear(pixel: Rgba, target: Rgba, tolerance = 8): boolean {
  return pixel.every((channel, i) => Math.abs(channel - target[i]) <= tolerance);
}

/** How many pixels of `image` are `target` to within `tolerance`. */
export function countNear(image: ImageData, target: Rgba, tolerance = 8): number {
  return pixelsOf(image).filter(pixel => isNear(pixel, target, tolerance)).length;
}
