import { edgeWidth } from './index';

describe('edgeWidth', () => {
  let box: HTMLElement;

  beforeEach(() => {
    box = document.createElement('div');
    box.style.cssText = 'inline-size: 120px; block-size: 40px;';
    document.body.append(box);
  });

  afterEach(() => box.remove());

  it("reads a border's width off the longhand beside its colour", () => {
    box.style.borderTop = '2px solid red';
    expect(edgeWidth(box, 'border-top-color')).toBe(2);
    box.style.borderBlockStart = '3px solid red';
    expect(edgeWidth(box, 'border-block-start-color')).toBe(3);
  });

  it('reads nothing for a border of the right colour and no style, which draws no line', () => {
    box.style.borderTopColor = 'red';
    box.style.borderTopWidth = '2px';
    box.style.borderTopStyle = 'none';
    expect(edgeWidth(box, 'border-top-color')).toBe(0);
  });

  it("reads a line drawn as a box's fill by the box's thinner side, across or down", () => {
    box.style.cssText = 'inline-size: 120px; block-size: 1px; background-color: red;';
    expect(edgeWidth(box, 'background-color')).toBe(1);
    box.style.cssText = 'inline-size: 2px; block-size: 40px; background-color: red;';
    expect(edgeWidth(box, 'background-color')).toBe(2);
  });

  it('reads nothing for a line whose box has collapsed or is not drawn', () => {
    box.style.cssText = 'inline-size: 120px; block-size: 0; background-color: red;';
    expect(edgeWidth(box, 'background-color')).toBe(0);
    box.style.cssText = 'display: none; inline-size: 120px; block-size: 1px; background-color: red;';
    expect(edgeWidth(box, 'background-color')).toBe(0);
  });
});
