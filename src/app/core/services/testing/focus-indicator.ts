/// <reference types="jasmine" />
/**
 * The focus indicator a keyboard-focused Material control shows (styles.scss),
 * read off the control where it stands, for specs that hold it to 3:1 on the
 * surface the control sits on: focus-indicator.spec.ts on its own hosts, and
 * a component's spec on its real template.
 *
 * It is Material's own indicator, the `::before` of the `.mat-focus-indicator`
 * element each control holds: a span inside a button, the menu item or the
 * tab itself, the round span of a checkbox, radio or switch. Its border,
 * margin and display are read off that `::before`, which the cascade resolves
 * whether the control has focus or not, as only its `content` waits for the
 * control's own show rule. What it is drawn over is read with Material's
 * keyboard-focus class on the control, so a focus tint Material keys on that
 * class is counted; a tint keyed on real focus (`:focus`, `.cdk-focused`) or on
 * a key manager's active option is counted once the case has put the control
 * in that state.
 */
import type { Rgb } from '../../utils/color-contrast.utils';
import { settleAnimations } from './axe';
import { type Channels, PALETTES, channels, inPalette, paintedBackground, ratio, tokenValue } from './painted-contrast';

/** `ink` at `alpha` over the opaque `under`, rounded the way the page is painted. */
function laidOver(ink: Rgb, alpha: number, under: Rgb): Rgb {
  const mix = (i: 0 | 1 | 2) => Math.round(ink[i] * alpha + under[i] * (1 - alpha));
  return [mix(0), mix(1), mix(2)];
}

/**
 * Where a control draws its focus indicator and its focus tint: the element
 * whose `::before` is the indicator, and the element (or its `::before` or
 * `::after`) Material paints the control's focus state layer on, null for a
 * control that paints none.
 */
export interface IndicatorParts {
  readonly indicator: Element;
  readonly layer: Element | null;
  /** Which box of `layer` holds the tint: its `::before`, its `::after`, or the element's own fill (''). */
  readonly layerPart: '::before' | '::after' | '';
  /**
   * Boxes off the indicator's own ancestors that it is drawn across, each by
   * the part that holds its fill: a switch's track, under the round
   * indicator on its handle; a chip remove's own box, where the circle of
   * its tint reaches past the box. The indicator is read on each as well.
   */
  readonly crosses?: readonly { readonly element: Element; readonly part: '::before' | '::after' | '' }[];
}

/** A Material button's parts: the indicator span, and the persistent ripple's `::before` as its tint. */
export function buttonIndicatorParts(button: HTMLElement): IndicatorParts {
  const indicator = button.querySelector(':scope > .mat-focus-indicator');
  const layer = button.querySelector(':scope > .mat-mdc-button-persistent-ripple');
  if (!indicator || !layer) throw new Error('focus-indicator: the button holds no focus indicator or state layer');
  return { indicator, layer, layerPart: '::before' };
}

/** A chip's parts: the indicator span in its label, and the focus overlay over the whole chip as its tint. */
export function chipIndicatorParts(chip: HTMLElement): IndicatorParts {
  const indicator = chip.querySelector('.mat-mdc-chip-primary-focus-indicator');
  const layer = chip.querySelector(':scope > .mat-mdc-chip-focus-overlay');
  if (!indicator || !layer) throw new Error('focus-indicator: the chip holds no focus indicator or focus overlay');
  return { indicator, layer, layerPart: '' };
}

/**
 * A chip remove's parts. The remove is its own indicator, and its tint is the
 * circle its `::after` lays over the line and the chip alike. The circle
 * reaches past the remove's box, round the line, where a tint read off that
 * box would stop short; so the remove's box is also read as one the line
 * crosses, with the tint over the line and over what it is drawn on, as
 * Material paints it.
 */
export function chipRemoveIndicatorParts(remove: HTMLElement): IndicatorParts {
  return { indicator: remove, layer: remove, layerPart: '::after', crosses: [{ element: remove, part: '' }] };
}

/** What a control's focus indicator shows, and what it is drawn over. */
export interface IndicatorReading {
  readonly display: string;
  /** The `::before`'s content: '""' once the control's show rule holds, 'none' before. */
  readonly content: string;
  readonly style: string;
  readonly width: string;
  readonly colour: string;
  /** The computed colour of the indicator's own element, which its `currentColor` resolves to. */
  readonly textColour: string;
  readonly margin: string;
  readonly corner: string;
  /** The tint's alpha, its fill's alpha times its opacity: 0 where none is laid, or the fill under it holds it. */
  readonly layerOpacity: number;
  /** Whether the tint is painted over the indicator rather than under it. */
  readonly layerAbove: boolean;
  /** The indicator as painted on each surface it is drawn over, the tint included. */
  readonly painted: Rgb[];
  /** Each surface it is drawn over, the tint included: its element's own box, past its edge, or both. */
  readonly surfaces: Rgb[];
  /**
   * The indicator on what it is drawn over, the worse side where it straddles
   * its element's edge or crosses a box. Where a band is laid inside the line,
   * each surface is scored by the better of the two, as a two-colour
   * indicator is read (WCAG technique C40): one of its colours stands out on
   * each surface it is drawn over.
   */
  readonly ratio: number;
  /** The band an inset shadow lays inside the line, as computed: its colour and its width, '' where none is laid. */
  readonly band: string;
  readonly bandWidth: string;
  /** Each surface's score, in `surfaces`' order: the line's, and the band's where one is laid. */
  readonly scores: readonly { readonly line: number; readonly band: number | null }[];
  /** The ancestors whose overflow, clip-path or paint containment cuts the indicator off, by class. */
  readonly clippedBy: string[];
}

/** Whether `outer` holds `inner`, to half a pixel. */
function holds(outer: DOMRectReadOnly, inner: DOMRectReadOnly): boolean {
  return (
    inner.left >= outer.left - 0.5 &&
    inner.top >= outer.top - 0.5 &&
    inner.right <= outer.right + 0.5 &&
    inner.bottom <= outer.bottom + 0.5
  );
}

/**
 * The box `indicator`'s `::before` fills: its element's padding box, which an
 * absolutely placed box is set out from, grown by a negative margin.
 */
function lineBoxOf(indicator: Element, margin: number): DOMRect {
  const rect = indicator.getBoundingClientRect();
  return new DOMRect(
    rect.left + indicator.clientLeft + margin,
    rect.top + indicator.clientTop + margin,
    indicator.clientWidth - 2 * margin,
    indicator.clientHeight - 2 * margin
  );
}

/** The nearest element from `from` up whose border box holds `box`, the body at the furthest. */
function holderOf(from: Element, box: DOMRectReadOnly): Element {
  for (let node: Element | null = from; node && node !== document.body; node = node.parentElement) {
    if (holds(node.getBoundingClientRect(), box)) return node;
  }
  return document.body;
}

/**
 * Whether the tint on `layer`'s `part` is painted over `indicator`'s
 * `::before`, by tree order: an ancestor's own fill and its `::before` lie
 * under its children and its `::after` over them, a `::before` lies under its
 * own element's children, and of two boxes apart the later lies over the
 * earlier. That is the painting order of positioned boxes in one stacking
 * context with no z-index of their own, which is how Material lays out the
 * focus indicators and state layers it draws.
 */
function paintedAbove(layer: Element, part: IndicatorParts['layerPart'], indicator: Element): boolean {
  if (layer.contains(indicator)) return part === '::after';
  if (indicator.contains(layer)) return true;
  return !!(layer.compareDocumentPosition(indicator) & Node.DOCUMENT_POSITION_PRECEDING);
}

/**
 * The band a `::before`'s inset shadow, with no offset and no blur, lays just
 * inside its border: the second colour of a two-colour indicator. Null where
 * the shadow is none or of any other shape.
 */
function bandOf(before: CSSStyleDeclaration): { readonly colour: string; readonly ink: Channels; readonly width: string } | null {
  const shadow = /^(rgba?\([^)]*\)) 0px 0px 0px ([\d.]+px) inset$/.exec(before.boxShadow.trim());
  return shadow ? { colour: shadow[1], ink: channels(shadow[1]), width: shadow[2] } : null;
}

/**
 * Reads `control`'s indicator, a button's by default. Where the indicator's
 * `::before` lies on its element's own box, it is drawn over that element's
 * painted background; where a negative margin takes it past that box, over
 * the background of the nearest ancestor holding it; and over each box it
 * crosses. The control's focus tint is laid under it there, or over it and
 * the surface alike where Material paints the tint above it. A tint that is
 * an ancestor's own fill is already in the painted background, and past its
 * element's box a tint is laid only where its box reaches. A band laid
 * inside the line is drawn over the same surfaces, under the same tint.
 */
export function readIndicator(control: HTMLElement, parts: IndicatorParts = buttonIndicatorParts(control)): IndicatorReading {
  const { indicator, layer, layerPart } = parts;
  const hadFocusClass = control.classList.contains('cdk-keyboard-focused');
  control.classList.add('cdk-keyboard-focused');
  try {
    settleAnimations(document);
    const before = getComputedStyle(indicator, '::before');
    const width = parseFloat(before.borderTopWidth);
    const margin = parseFloat(before.marginTop);
    const ink = channels(before.borderTopColor);
    const band = bandOf(before);
    const fillHoldsIt = !!layer && layerPart === '' && layer.contains(indicator);
    const tint = layer && !fillHoldsIt ? getComputedStyle(layer, layerPart || null) : null;
    const tintInk = tint ? channels(tint.backgroundColor) : null;
    const layerOpacity = tint && tintInk ? tintInk.alpha * Number(tint.opacity) : 0;
    const above = !!tint && !!layer && paintedAbove(layer, layerPart, indicator);
    const reach = lineBoxOf(indicator, margin);
    const grounds = [
      ...(margin + width > 0 ? [{ under: paintedBackground(indicator), tinted: true }] : []),
      ...(margin < 0
        ? [
            {
              under: paintedBackground(holderOf(indicator.parentElement as Element, reach)),
              tinted: !!layer && holds(layer.getBoundingClientRect(), reach),
            },
          ]
        : []),
      ...(parts.crosses ?? []).map(({ element, part }) => {
        const fill = getComputedStyle(element, part || null);
        const { rgb, alpha } = channels(fill.backgroundColor);
        return { under: laidOver(rgb, alpha * Number(fill.opacity), paintedBackground(element)), tinted: true };
      }),
    ];
    const pairs = grounds.map(({ under, tinted }) => {
      const withTint = (colour: Rgb) => (tinted && tintInk ? laidOver(tintInk.rgb, layerOpacity, colour) : colour);
      const surface = withTint(under);
      const drawn = (paint: Channels) =>
        above ? withTint(laidOver(paint.rgb, paint.alpha, under)) : laidOver(paint.rgb, paint.alpha, surface);
      return { surface, line: drawn(ink), inner: band ? drawn(band.ink) : null };
    });
    const scores = pairs.map(({ surface, line, inner }) => ({
      line: ratio(line, surface),
      band: inner ? ratio(inner, surface) : null,
    }));
    return {
      display: before.display,
      content: before.content,
      style: before.borderTopStyle,
      width: before.borderTopWidth,
      colour: before.borderTopColor,
      textColour: getComputedStyle(indicator).color,
      margin: before.margin,
      corner: before.borderTopLeftRadius,
      layerOpacity,
      layerAbove: above,
      painted: pairs.map(({ line }) => line),
      surfaces: pairs.map(({ surface }) => surface),
      ratio: scores.length ? Math.min(...scores.map(({ line, band: inner }) => Math.max(line, inner ?? 0))) : 1,
      band: band?.colour ?? '',
      bandWidth: band?.width ?? '',
      scores,
      clippedBy: clippersOf(indicator, margin),
    };
  } finally {
    if (!hadFocusClass) control.classList.remove('cdk-keyboard-focused');
  }
}

/**
 * The box `el` is placed against, which its overflow clip comes through: the
 * parent of a box in flow; for an absolutely placed one the nearest ancestor
 * that is positioned, transformed, filtered or contains its layout or paint;
 * for a fixed one the nearest that is transformed, filtered or contains its
 * layout or paint, and null where none is, the viewport.
 */
function containingBlockOf(el: Element): Element | null {
  const position = getComputedStyle(el).position;
  if (position !== 'absolute' && position !== 'fixed') return el.parentElement;
  for (let node = el.parentElement; node; node = node.parentElement) {
    const style = getComputedStyle(node);
    const establishes =
      style.transform !== 'none' ||
      style.perspective !== 'none' ||
      style.filter !== 'none' ||
      /\b(layout|paint|strict|content)\b/.test(style.contain) ||
      (position === 'absolute' && style.position !== 'static');
    if (establishes) return node;
  }
  return null;
}

/**
 * The ancestors, from the indicator's own element (which its `::before` is
 * placed against) to the body, that cut the indicator's box off
 * (`lineBoxOf`). Overflow cuts only what is placed through it: an ancestor
 * on the indicator's containing-block chain cuts it when its overflow is not
 * visible or it contains its paint, and its padding box does not hold that
 * box, while one between an absolutely placed box and the box it is placed
 * against cuts nothing of it. Paint containment makes its element a box
 * others are placed against, so it is always on that chain. A clip-path cuts
 * every descendant wherever it is placed, as it clips all its element paints:
 * any ancestor with one cuts it when its border box does not hold that box.
 * A clip-path's own shape is not read: one that keeps less than the border
 * box is held to the border box.
 */
function clippersOf(indicator: Element, margin: number): string[] {
  return cutBy(indicator, lineBoxOf(indicator, margin));
}

/**
 * The ancestors that cut off the focus outline `el` draws round itself, by
 * class. The outline is drawn outside the border box, `outline-offset` away
 * and `outline-width` thick, so the element's own overflow cuts none of it
 * and the first box that can is its parent. Read it with the element focused
 * as a key press focuses it: the width and the offset are computed from the
 * rule that applies then. An outline takes no room in the layout, so no
 * scroller scrolls to show a part of it an ancestor cuts.
 */
export function outlineClippedBy(el: Element): string[] {
  const style = getComputedStyle(el);
  const reach = parseFloat(style.outlineOffset) + parseFloat(style.outlineWidth);
  const rect = el.getBoundingClientRect();
  const box = new DOMRect(rect.left - reach, rect.top - reach, rect.width + 2 * reach, rect.height + 2 * reach);
  return el.parentElement ? cutBy(el.parentElement, box) : [];
}

/** The ancestors from `from` to the body that cut off `box`, a box placed against `from`, each by its tag and classes. */
function cutBy(from: Element, box: DOMRectReadOnly): string[] {
  const placedThrough = new Set<Element>();
  for (let node: Element | null = from; node && node !== document.body; node = containingBlockOf(node)) {
    placedThrough.add(node);
  }
  const cut: string[] = [];
  for (let node: Element | null = from; node && node !== document.body; node = node.parentElement) {
    const style = getComputedStyle(node);
    const byPaddingBox =
      placedThrough.has(node) &&
      (!(style.overflowX === 'visible' && style.overflowY === 'visible') ||
        /\b(paint|strict|content)\b/.test(style.contain));
    const byBorderBox = style.clipPath !== 'none';
    if (!byPaddingBox && !byBorderBox) continue;
    const rect = node.getBoundingClientRect();
    const edge = byPaddingBox
      ? {
          left: rect.left + node.clientLeft,
          top: rect.top + node.clientTop,
          right: rect.left + node.clientLeft + node.clientWidth,
          bottom: rect.top + node.clientTop + node.clientHeight,
        }
      : rect;
    const held =
      box.left >= edge.left - 0.5 &&
      box.top >= edge.top - 0.5 &&
      box.right <= edge.right + 0.5 &&
      box.bottom <= edge.bottom + 0.5;
    if (!held) cut.push(`${node.tagName.toLowerCase()}.${Array.from(node.classList).join('.')}`);
  }
  return cut;
}

/** A box with one radius a corner, as a rounded clip or a rounded line is read. */
export interface RoundedBox {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  /** Top left, top right, bottom right, bottom left, px. */
  readonly radii: readonly [number, number, number, number];
}

/** Whether `point` lies inside `box`, its rounded corners counted, with half a pixel's grace. */
function insideRounded(box: RoundedBox, x: number, y: number): boolean {
  const grace = 0.5;
  if (x < box.left - grace || x > box.right + grace || y < box.top - grace || y > box.bottom + grace) return false;
  const centres: readonly [number, number, boolean, boolean][] = [
    [box.left + box.radii[0], box.top + box.radii[0], x < box.left + box.radii[0], y < box.top + box.radii[0]],
    [box.right - box.radii[1], box.top + box.radii[1], x > box.right - box.radii[1], y < box.top + box.radii[1]],
    [box.right - box.radii[2], box.bottom - box.radii[2], x > box.right - box.radii[2], y > box.bottom - box.radii[2]],
    [box.left + box.radii[3], box.bottom - box.radii[3], x < box.left + box.radii[3], y > box.bottom - box.radii[3]],
  ];
  return centres.every(([cx, cy, pastX, pastY], corner) => {
    if (!pastX || !pastY) return true;
    return Math.hypot(x - cx, y - cy) <= box.radii[corner] + grace;
  });
}

/**
 * Which corners of `inner`'s rounded outline `outer`'s rounded edge cuts:
 * 'top left', 'top right', 'bottom right', 'bottom left'. Each corner of the
 * inner box is walked along its arc, a square corner being the one point,
 * and is cut when any point of it falls outside the outer box. Two boxes
 * that hold each other as rectangles can still part here: a square line in a
 * round clip loses its corners.
 */
export function cornersCut(outer: RoundedBox, inner: RoundedBox): string[] {
  const names = ['top left', 'top right', 'bottom right', 'bottom left'];
  const centres: readonly [number, number, number][] = [
    [inner.left + inner.radii[0], inner.top + inner.radii[0], Math.PI],
    [inner.right - inner.radii[1], inner.top + inner.radii[1], 1.5 * Math.PI],
    [inner.right - inner.radii[2], inner.bottom - inner.radii[2], 0],
    [inner.left + inner.radii[3], inner.bottom - inner.radii[3], 0.5 * Math.PI],
  ];
  return names.filter((_, corner) => {
    const [cx, cy, from] = centres[corner];
    const radius = inner.radii[corner];
    for (let step = 0; step <= 8; step += 1) {
      const angle = from + (step / 8) * 0.5 * Math.PI;
      if (!insideRounded(outer, cx + radius * Math.cos(angle), cy + radius * Math.sin(angle))) return true;
    }
    return false;
  });
}

/**
 * A box's four radii as the browser draws them: the computed values, less
 * `inset` for an edge inside a border, then scaled down together where two
 * that share a side are longer than the side, as CSS scales them. A radius
 * wider than half a short box is computed whole and drawn smaller.
 */
function radiiOf(style: CSSStyleDeclaration, width: number, height: number, inset = 0): [number, number, number, number] {
  const read = (value: string) => Math.max(0, parseFloat(value) - inset);
  const radii: [number, number, number, number] = [
    read(style.borderTopLeftRadius),
    read(style.borderTopRightRadius),
    read(style.borderBottomRightRadius),
    read(style.borderBottomLeftRadius),
  ];
  const fit = (side: number, first: number, second: number) => (first + second > side && first + second > 0 ? side / (first + second) : 1);
  const scale = Math.min(
    fit(width, radii[0], radii[1]),
    fit(width, radii[3], radii[2]),
    fit(height, radii[0], radii[3]),
    fit(height, radii[1], radii[2])
  );
  return [radii[0] * scale, radii[1] * scale, radii[2] * scale, radii[3] * scale];
}

/**
 * The corners of `indicator`'s line that a rounded ancestor cuts, each as
 * the ancestor's tag and classes and the corner's name. `clippersOf` reads
 * boxes, and a box held by a clipping ancestor's box can still lose a corner
 * to that ancestor's rounding (a button toggle group, an expansion panel).
 * The same ancestors are read as there, each at its padding edge with its
 * corner radius less its border, against the line's outer edge with the
 * line's own corner. Read it with the control focused as a key press
 * focuses it. Radii given in percent are read as pixels, which no control
 * read here uses.
 */
export function indicatorCornersCutBy(indicator: Element): string[] {
  const before = getComputedStyle(indicator, '::before');
  const line = lineBoxOf(indicator, parseFloat(before.marginTop));
  const inner: RoundedBox = { left: line.left, top: line.top, right: line.right, bottom: line.bottom, radii: radiiOf(before, line.width, line.height) };
  const placedThrough = new Set<Element>();
  for (let node: Element | null = indicator; node && node !== document.body; node = containingBlockOf(node)) {
    placedThrough.add(node);
  }
  const cut: string[] = [];
  for (let node: Element | null = indicator; node && node !== document.body; node = node.parentElement) {
    const style = getComputedStyle(node);
    const clips =
      placedThrough.has(node) &&
      (!(style.overflowX === 'visible' && style.overflowY === 'visible') || /\b(paint|strict|content)\b/.test(style.contain));
    if (!clips) continue;
    const rect = node.getBoundingClientRect();
    const outer: RoundedBox = {
      left: rect.left + node.clientLeft,
      top: rect.top + node.clientTop,
      right: rect.left + node.clientLeft + node.clientWidth,
      bottom: rect.top + node.clientTop + node.clientHeight,
      radii: radiiOf(style, node.clientWidth, node.clientHeight, node.clientLeft),
    };
    for (const corner of cornersCut(outer, inner)) {
      cut.push(`${node.tagName.toLowerCase()}.${Array.from(node.classList).join('.')}: ${corner}`);
    }
  }
  return cut;
}

/** What `expectIndicatorInEveryPalette` holds an indicator to, past the design every control shares. */
export interface IndicatorExpectation {
  /** The token the indicator is drawn in where it is not drawn in its element's own colour (a held button's). */
  readonly colourToken?: string;
  /**
   * Where the control draws it; a Material button's parts, drawn inside the
   * button, when left out. Given, the case has put the control in the state
   * its own show rule keys on (focused it, or made it the active option), so
   * the indicator is held to showing there, by its `content`, as well as by
   * its `display`, which the token sets whether or not that rule holds.
   */
  readonly parts?: IndicatorParts;
}

/**
 * Holds `control`'s indicator, read in every palette, to the design: shown, a
 * solid line 2px wide (3px under high contrast) in its element's own colour,
 * which is the control's text colour, or in `colourToken` where it is not
 * drawn in that (a held button's), 3:1 or better on what it is drawn over
 * (by its line, or by a band laid inside it where the line cannot), and cut
 * off by nothing. A button's is drawn inside it, and an icon button
 * lays no focus state layer under it; another control's is drawn where
 * Material places it. Where focus is on the control or inside it, the focused
 * element draws no outline of its own beside the indicator: the app's
 * `:focus-visible` outline gives way, and an element painted at opacity 0 (a
 * checkbox's or a radio's input) draws none. `label` names the control in a
 * failure.
 */
export function expectIndicatorInEveryPalette(
  control: HTMLElement | null,
  label: string,
  { colourToken, parts }: IndicatorExpectation = {}
): void {
  expect(control).withContext(label).toBeTruthy();
  if (!control) return;
  const iconButton = control.classList.contains('mat-mdc-icon-button');
  const focused = document.activeElement;
  const focusedHere = focused && control.contains(focused) ? focused : null;
  for (const palette of PALETTES) {
    inPalette(palette.classes, () => {
      const at = `${label}, ${palette.name}`;
      if (focusedHere) {
        const own = getComputedStyle(focusedHere);
        expect(own.opacity === '0' ? 'none' : own.outlineStyle)
          .withContext(`${at}: the focused ${focusedHere.tagName.toLowerCase()}'s own outline, beside the indicator`)
          .toBe('none');
      }
      const reading = readIndicator(control, parts);
      expect(reading.display).withContext(`${at}: shown`).toBe('block');
      if (parts) {
        expect(reading.content).withContext(`${at}: shown on focus, its show rule holding`).toBe('""');
      }
      expect(reading.style).withContext(`${at}: a solid line`).toBe('solid');
      expect(reading.width)
        .withContext(`${at}: its width`)
        .toBe(palette.classes.includes('high-contrast') ? '3px' : '2px');
      if (colourToken) {
        expect(reading.colour).withContext(`${at}: in ${colourToken}`).toBe(tokenValue(colourToken));
      } else {
        expect(reading.colour).withContext(`${at}: in its own text colour`).toBe(reading.textColour);
      }
      if (!parts) {
        expect(reading.margin).withContext(`${at}: drawn inside the button`).toBe('0px');
      }
      expect(reading.ratio).withContext(`${at}: on what it is drawn over`).toBeGreaterThanOrEqual(3);
      expect(reading.clippedBy).withContext(`${at}: what cuts it off`).toEqual([]);
      if (iconButton) {
        expect(reading.layerOpacity).withContext(`${at}: no focus state layer under it`).toBe(0);
      }
    });
  }
}
