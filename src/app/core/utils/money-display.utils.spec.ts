import { pinLeadingMinus, signedFigure, snapDisplayZero } from './money-display.utils';

describe('snapDisplayZero', () => {
  it('snaps a sub-unit negative to unsigned zero for zero-decimal currencies', () => {
    expect(Object.is(snapDisplayZero(-0.4, 'JPY'), 0)).toBeTrue();
  });

  it('keeps a half-unit-or-more negative', () => {
    expect(snapDisplayZero(-0.6, 'JPY')).toBe(-0.6);
  });

  it('snaps sub-cent dust for two-decimal currencies', () => {
    expect(Object.is(snapDisplayZero(-0.004, 'USD'), 0)).toBeTrue();
  });

  it('keeps a real cent', () => {
    expect(snapDisplayZero(-0.01, 'USD')).toBe(-0.01);
  });

  it('passes positive values through untouched', () => {
    expect(snapDisplayZero(12.34, 'USD')).toBe(12.34);
  });

  it('leaves an exact zero unsigned', () => {
    expect(Object.is(snapDisplayZero(-0, 'USD'), 0)).toBeTrue();
  });
});

describe('pinLeadingMinus', () => {
  it('joins an ASCII minus to the first digit', () => {
    expect(pinLeadingMinus('-$400.00')).toBe('-\u2060$400.00');
  });

  it('joins U+2212 the same way', () => {
    expect(pinLeadingMinus('−¥400')).toBe('−\u2060¥400');
  });

  it('leaves unsigned values alone', () => {
    expect(pinLeadingMinus('$400.00')).toBe('$400.00');
  });

  it('leaves the empty string alone', () => {
    expect(pinLeadingMinus('')).toBe('');
  });
});

describe('signedFigure', () => {
  it('joins a minus to the figure with a word joiner', () => {
    expect(signedFigure('-', 52.5, 'US$52.50')).toBe('-\u2060US$52.50');
  });

  it('joins a plus the same way', () => {
    expect(signedFigure('+', 500, '￥500')).toBe('+\u2060￥500');
  });

  it('signs nothing at zero, either side', () => {
    expect(signedFigure('+', 0, '$0.00')).toBe('$0.00');
    expect(signedFigure('-', 0, '$0.00')).toBe('$0.00');
  });

  it('signs nothing at a negative zero', () => {
    expect(signedFigure('-', -0, '$0.00')).toBe('$0.00');
  });

  it('leaves the figure itself as it was formatted, after the sign and the joiner', () => {
    const figure = 'NT$1,234';
    const signed = signedFigure('-', 1234, figure);

    expect(signed.slice(0, 2)).toBe('-\u2060');
    expect(signed.slice(2)).toBe(figure);
  });

  it("puts no second sign before a figure that starts with its own minus, and pins that minus instead", () => {
    expect(signedFigure('+', -5, '-$5.00')).toBe('-\u2060$5.00');
    expect(signedFigure('-', -5, '\u2212$5.00')).toBe('\u2212\u2060$5.00');
  });
});
