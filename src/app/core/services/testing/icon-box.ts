/// <reference types="jasmine" />
/**
 * A mat-icon's geometry in px: the size its ligature is drawn at, the line
 * box the ligature is set in, and the box the icon is laid out in.
 *
 * The glyph is one em square. It fills its box, and so sits wherever the box
 * sits in its row, only when all four agree. A type utility that sets a line
 * height above its font size drops the glyph below the middle of the box,
 * and Material's overflow on the icon then cuts its foot off.
 */
export interface IconBox {
  fontSize: number;
  lineHeight: number;
  width: number;
  height: number;
}

const px = (value: string): number => Math.round(parseFloat(value) * 100) / 100;

/** `icon`'s geometry as laid out now. */
export function iconBox(icon: Element): IconBox {
  const style = getComputedStyle(icon);
  const rect = icon.getBoundingClientRect();
  return {
    fontSize: px(style.fontSize),
    lineHeight: px(style.lineHeight),
    width: px(`${rect.width}`),
    height: px(`${rect.height}`),
  };
}

/** The geometry of an icon sized by the font-size token `token`: all four are that size. */
export function iconSquare(token: string): IconBox {
  const probe = document.createElement('span');
  probe.style.fontSize = `var(${token})`;
  document.body.appendChild(probe);
  try {
    const size = px(getComputedStyle(probe).fontSize);
    return { fontSize: size, lineHeight: size, width: size, height: size };
  } finally {
    probe.remove();
  }
}

/**
 * `icon`'s geometry with its own padding taken off: the box its ligature is
 * drawn in. Material pads a form field's suffix icon 12px a side, outside
 * the 1em its rule gives it; an icon with no padding reads as `iconBox` does.
 */
export function glyphBox(icon: Element): IconBox {
  const style = getComputedStyle(icon);
  const box = iconBox(icon);
  const pad = (...sides: string[]): number => sides.reduce((sum, side) => sum + parseFloat(side), 0);
  return {
    ...box,
    width: px(`${box.width - pad(style.paddingLeft, style.paddingRight)}`),
    height: px(`${box.height - pad(style.paddingTop, style.paddingBottom)}`),
  };
}

/**
 * Fails the case unless `icon`'s ligature is drawn in a square of `size` px:
 * its font size, its line box, and its width and height inside any padding,
 * all four alike to the tenth of a pixel. `name` says which glyph, at which
 * text size, in the failure message.
 */
export function expectGlyphSquare(icon: Element, size: number, name: string): void {
  for (const [reading, value] of Object.entries(glyphBox(icon))) {
    expect(value).withContext(`${name}: ${reading}, px`).toBeCloseTo(size, 1);
  }
}

/** How far a box's content runs past the box, across and down, in px: what it could be scrolled by. */
export interface Overflow {
  across: number;
  down: number;
}

/** `holder`'s overflow as laid out now. */
export function overflowOf(holder: HTMLElement): Overflow {
  return { across: holder.scrollWidth - holder.clientWidth, down: holder.scrollHeight - holder.clientHeight };
}

/**
 * Fails the case unless `holder` holds `icon` whole: the icon's box inside
 * the holder's on every side, to within half a pixel, and the holder's
 * content running no further past it than `allowed`, which is nothing unless
 * the case read one. Material's icon button and its chip carry a touch
 * target larger than themselves, and a field's wrapper holds such a button,
 * so each overflows by a few px with its glyph well inside: a case on one
 * reads `overflowOf` at the default text size and passes it for the reading
 * at a larger one.
 */
export function expectIconHeld(
  holder: HTMLElement,
  icon: Element,
  name: string,
  allowed: Overflow = { across: 0, down: 0 }
): void {
  const outer = holder.getBoundingClientRect();
  const inner = icon.getBoundingClientRect();
  expect(inner.left).withContext(`${name}: the glyph's left edge against its holder's`).toBeGreaterThanOrEqual(outer.left - 0.5);
  expect(inner.right).withContext(`${name}: the glyph's right edge against its holder's`).toBeLessThanOrEqual(outer.right + 0.5);
  expect(inner.top).withContext(`${name}: the glyph's top against its holder's`).toBeGreaterThanOrEqual(outer.top - 0.5);
  expect(inner.bottom).withContext(`${name}: the glyph's foot against its holder's`).toBeLessThanOrEqual(outer.bottom + 0.5);
  const overflow = overflowOf(holder);
  expect(overflow.across).withContext(`${name}: how far the holder's content runs past it across, px`).toBeLessThanOrEqual(allowed.across);
  expect(overflow.down).withContext(`${name}: how far the holder's content runs past it down, px`).toBeLessThanOrEqual(allowed.down);
}

/**
 * Fails the case unless `icon` stands in the middle of `holder`: the room
 * before it and after it alike, and above it and below it, to within half a
 * pixel.
 */
export function expectIconCentred(holder: HTMLElement, icon: Element, name: string): void {
  const outer = holder.getBoundingClientRect();
  const inner = icon.getBoundingClientRect();
  expect(inner.left - outer.left)
    .withContext(`${name}: the room before the glyph against the room after it, px`)
    .toBeCloseTo(outer.right - inner.right, 0);
  expect(inner.top - outer.top)
    .withContext(`${name}: the room above the glyph against the room below it, px`)
    .toBeCloseTo(outer.bottom - inner.bottom, 0);
}
