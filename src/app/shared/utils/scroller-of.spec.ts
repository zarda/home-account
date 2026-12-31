import { scrollerOf } from './scroller-of';

describe('scrollerOf', () => {
  let page: HTMLElement;

  beforeEach(() => {
    page = document.createElement('div');
    document.body.append(page);
  });

  afterEach(() => {
    page.remove();
    document.body.style.removeProperty('overflow');
  });

  /** Boxes one inside the next, outermost first, with a 40px control in the last; hands back the boxes and the control. */
  function nest(...styles: string[]): { boxes: HTMLElement[]; control: HTMLElement } {
    let into = page;
    const boxes = styles.map(style => {
      const box = document.createElement('div');
      box.style.cssText = style;
      into.append(box);
      into = box;
      return box;
    });
    const control = document.createElement('button');
    control.style.cssText = 'display: block; height: 40px; margin: 0; padding: 0;';
    into.append(control);
    return { boxes, control };
  }

  for (const overflow of ['auto', 'scroll']) {
    it(`finds the nearest ancestor whose overflow-y is ${overflow}, past boxes that do not scroll`, () => {
      const { boxes, control } = nest('overflow-y: auto; height: 20px;', `overflow-y: ${overflow}; height: 30px;`, 'overflow: hidden;', '');

      expect(scrollerOf(control)).toBe(boxes[1]);
      expect(scrollerOf(control, { withMoreToShow: true })).toBe(boxes[1]);
    });
  }

  it('takes a scroller whose content does not fill it yet, unless one with more to show is asked for', () => {
    const { boxes, control } = nest('overflow-y: auto; height: 20px;', 'overflow-y: auto; height: 100px;');

    expect(scrollerOf(control)).toBe(boxes[1]);
    expect(scrollerOf(control, { withMoreToShow: true })).toBe(boxes[0]);
  });

  it('passes over a box that scrolls only sideways, whose overflow-y computes to auto too, when one with more to show is asked for', () => {
    const { boxes, control } = nest('overflow-y: auto; height: 20px;', 'overflow-x: auto;');
    expect(getComputedStyle(boxes[1]).overflowY).withContext('the premise').toBe('auto');

    expect(scrollerOf(control, { withMoreToShow: true })).toBe(boxes[0]);
  });

  it('never answers with the element itself, and is null when only the document scrolls', () => {
    const { control } = nest('');
    control.style.overflowY = 'auto';
    document.body.style.overflow = 'visible';

    expect(scrollerOf(control)).toBeNull();
    expect(scrollerOf(control, { withMoreToShow: true })).toBeNull();
  });
});
