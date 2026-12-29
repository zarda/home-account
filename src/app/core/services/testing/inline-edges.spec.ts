import { endPast, gapAfter, insideEndPast, scrollToInlineEnd } from './inline-edges';

describe('boxes read along the line by their direction', () => {
  let row: HTMLElement;
  let first: HTMLElement;
  let last: HTMLElement;

  const layOut = (dir: 'ltr' | 'rtl', overflow = false) => {
    row = document.createElement('div');
    row.dir = dir;
    Object.assign(row.style, {
      display: 'flex',
      columnGap: '8px',
      width: overflow ? '100px' : '300px',
      paddingInlineEnd: '12px',
      overflowX: overflow ? 'auto' : 'visible',
    });
    [first, last] = [80, 60].map(width => {
      const box = row.appendChild(document.createElement('span'));
      Object.assign(box.style, { flex: `0 0 ${width}px`, height: '10px' });
      return box;
    });
    document.body.append(row);
  };

  afterEach(() => row.remove());

  for (const dir of ['ltr', 'rtl'] as const) {
    describe(`in a ${dir} row`, () => {
      it("reads the row's gap between one box and the next, and the same gap the other way about as its negative with both widths", () => {
        layOut(dir);

        expect(gapAfter(row, first, last)).toBe(8);
        expect(gapAfter(row, last, first)).toBe(-(80 + 8 + 60));
      });

      it("reads the room after the last box from the row's end edge, the padding with what the line leaves", () => {
        layOut(dir);

        expect(endPast(row, last)).toBe(300 - 80 - 8 - 60);
        expect(endPast(row, first)).toBe(300 - 80);
        expect(endPast(first, row)).withContext('the row runs out of its first box').toBeLessThan(0);
      });

      it("ends a scroller's inside at the last box's end and its end padding once scrolled to its end", () => {
        layOut(dir, true);
        expect(row.scrollWidth).toBeGreaterThan(row.clientWidth);
        expect(insideEndPast(row, last)).withContext('before scrolling, the last box runs out of the inside').toBeLessThan(0);

        const moved = scrollToInlineEnd(row);

        expect(moved).withContext('how far it scrolled, px').toBe(row.scrollWidth - row.clientWidth);
        expect(insideEndPast(row, last)).withContext('the inside past the last box, the end padding').toBeCloseTo(12, 0);
      });
    });
  }

  it('reads a right-to-left row the other way about from its physical edges', () => {
    layOut('rtl');

    expect(row.getBoundingClientRect().right - last.getBoundingClientRect().right)
      .withContext('the physical right edges, which the left-to-right reading compared')
      .toBe(80 + 8);
    expect(endPast(row, last)).toBe(300 - 80 - 8 - 60);
  });
});
