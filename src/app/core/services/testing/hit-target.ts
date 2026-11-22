/// <reference types="jasmine" />
/**
 * Where a tap round a small button lands, for specs that hold a button whose
 * box is under the 40px floor to taking a tap across that floor all the same:
 * through Material's touch span, the 48px square Material centres on an icon
 * button at the theme's density 0, or through an `::after` the app's own
 * stylesheet lays round the box.
 *
 * It asks the browser, not the stylesheet: `elementFromPoint` answers with
 * what is painted on top at a point, so a neighbour laid over the span, an
 * ancestor that clips it, or a span taken away each read as a tap that
 * misses.
 */

/** A probe's landing, for a failure: its tag and classes, or nothing. */
function nameOf(hit: Element | null): string {
  if (!hit) return 'nothing';
  return `${hit.tagName.toLowerCase()}${Array.from(hit.classList, name => `.${name}`).join('')}`;
}

/**
 * Holds `button` to taking a tap across the `px` square centred on it:
 * `elementFromPoint` at its centre, `px / 2` before and after the centre on
 * each axis, and at the square's four corners lands on the button or on
 * something inside it. The button is scrolled to the middle of the window
 * first; the calling describe calls `keepThePageWhereFound` to put the page's
 * scroll back.
 *
 * Each point must lie on the page: inside the window and off its scrollbars,
 * which answer a point with nothing. A button standing at the page's edge,
 * as a fixture with no gutter stands it, fails there rather than reading a
 * scrollbar as a miss; give it the gutter its page gives it.
 */
export function expectTapsWithin(button: HTMLElement | null, px: number): void {
  expect(button).withContext('the button a tap is aimed at').toBeTruthy();
  if (!button) return;
  const name = button.getAttribute('aria-label') ?? nameOf(button);
  const page = document.documentElement;
  button.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
  const box = button.getBoundingClientRect();
  const x = box.left + box.width / 2;
  const y = box.top + box.height / 2;
  const half = px / 2;
  const probes: readonly (readonly [string, number, number])[] = [
    ['at its centre', x, y],
    [`${half}px left of its centre`, x - half, y],
    [`${half}px right of its centre`, x + half, y],
    [`${half}px above its centre`, x, y - half],
    [`${half}px below its centre`, x, y + half],
    [`at the ${px}px square's top left corner`, x - half, y - half],
    [`at the ${px}px square's top right corner`, x + half, y - half],
    [`at the ${px}px square's bottom left corner`, x - half, y + half],
    [`at the ${px}px square's bottom right corner`, x + half, y + half],
  ];
  for (const [where, atX, atY] of probes) {
    expect(atX >= 0 && atY >= 0 && atX < page.clientWidth && atY < page.clientHeight)
      .withContext(`${name}: the point ${where}, on the page, off the window's scrollbars`)
      .toBeTrue();
    const hit = document.elementFromPoint(atX, atY);
    expect(!!hit && button.contains(hit))
      .withContext(`${name}: a tap ${where} lands on ${nameOf(hit)}`)
      .toBeTrue();
  }
}
