import { swallowed } from './swallowed.utils';

describe('swallowed', () => {
  it('returns nothing, throws nothing and prints nothing for a caught failure and its reason', () => {
    const prints = [
      spyOn(console, 'log'),
      spyOn(console, 'info'),
      spyOn(console, 'debug'),
      spyOn(console, 'warn'),
      spyOn(console, 'error'),
    ];

    const result: void = swallowed(new Error('quota'), 'a refused write costs one repeat next visit');

    expect(result).toBeUndefined();
    for (const print of prints) expect(print).not.toHaveBeenCalled();
  });

  it('leaves the failure it was handed as it was', () => {
    const failure = Object.freeze(new Error('refused'));

    expect(() => swallowed(failure, 'a frozen failure is handed over untouched')).not.toThrow();
    expect(failure.message).toBe('refused');
  });

  it('takes whatever was thrown, an error or not', () => {
    expect(() => swallowed(undefined, 'a throw of nothing is still a throw')).not.toThrow();
    expect(() => swallowed('a string', 'a thrown string is still a throw')).not.toThrow();
  });
});
