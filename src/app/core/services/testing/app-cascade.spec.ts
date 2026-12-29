import { firstRuleApart, withAppCascade } from './index';

const globalLink = (): HTMLLinkElement | undefined =>
  Array.from(document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]')).find(node =>
    new URL(node.href).pathname.endsWith('/styles.css')
  );

describe('withAppCascade', () => {
  it('copies the global sheet rule for rule into a style at the head of <head> while it runs: each rule reads as its own, in its own place', () => {
    const sheet = globalLink()!.sheet!;
    const own = Array.from(sheet.cssRules, rule => rule.cssText);
    let copied: string[] = [];
    let first: Element | null = null;
    withAppCascade(() => {
      first = document.head.firstElementChild;
      copied = Array.from((first as HTMLStyleElement).sheet?.cssRules ?? [], rule => rule.cssText);
      expect(sheet.disabled).toBeTrue();
    });
    expect(first!.tagName).toBe('STYLE');
    expect(own.length).withContext('the rules of the global sheet').toBeGreaterThan(100);
    expect(copied.length).toBe(own.length);
    expect(copied.findIndex((text, index) => text !== own[index])).withContext('the first rule that reads apart').toBe(-1);
  });

  describe('firstRuleApart', () => {
    const sheets: HTMLStyleElement[] = [];

    function rulesOf(css: string): CSSRuleList {
      const style = document.createElement('style');
      style.textContent = css;
      document.head.append(style);
      sheets.push(style);
      return style.sheet!.cssRules;
    }

    afterEach(() => sheets.splice(0).forEach(style => style.remove()));

    it('finds nothing between two sheets of the same rules', () => {
      const css = '.a { color: red; } @media (min-width: 10px) { .b { color: blue; } }';
      expect(firstRuleApart(rulesOf(css), rulesOf(css))).toBeNull();
    });

    it('names the first rule that differs between two sheets of the same count, which a count alone passes', () => {
      const own = rulesOf('.a { color: red; } .b { color: blue; } .c { color: green; }');
      const copy = rulesOf('.a { color: red; } .b { color: navy; } .c { color: green; }');
      expect(copy.length).toBe(own.length);
      expect(firstRuleApart(own, copy)).toEqual({ index: 1, own: '.b { color: blue; }', copy: '.b { color: navy; }' });
    });

    it('names the rule a shorter copy lacks, and the rule a longer one adds', () => {
      const two = '.a { color: red; } .b { color: blue; }';
      expect(firstRuleApart(rulesOf(two), rulesOf('.a { color: red; }')))
        .toEqual({ index: 1, own: '.b { color: blue; }', copy: null });
      expect(firstRuleApart(rulesOf('.a { color: red; }'), rulesOf(two)))
        .toEqual({ index: 1, own: null, copy: '.b { color: blue; }' });
    });
  });

  it('puts the link back on and removes the copy when it returns', () => {
    const before = document.head.querySelectorAll('style').length;
    withAppCascade(() => undefined);
    expect(globalLink()!.sheet!.disabled).toBeFalse();
    expect(document.head.querySelectorAll('style').length).toBe(before);
  });

  it('puts the link back on and removes the copy after a throw, and lets the error through', () => {
    const before = document.head.querySelectorAll('style').length;
    expect(() =>
      withAppCascade(() => {
        throw new Error('boom');
      })
    ).toThrowError('boom');
    expect(globalLink()!.sheet!.disabled).toBeFalse();
    expect(document.head.querySelectorAll('style').length).toBe(before);
  });
});
