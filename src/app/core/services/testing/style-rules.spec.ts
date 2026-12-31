import { expectOneRule, outranks, rulesUnder, specificityOf, underRule, withInlineStyle } from './style-rules';

describe('style-rules', () => {
  const made: HTMLElement[] = [];

  /** A style element in the head, removed after the case. */
  function sheet(css: string): void {
    const el = document.createElement('style');
    el.textContent = css;
    document.head.appendChild(el);
    made.push(el);
  }

  /** A div under the body with `style` inline, removed after the case. */
  function box(style = ''): HTMLElement {
    const el = document.createElement('div');
    el.style.cssText = style;
    document.body.appendChild(el);
    made.push(el);
    return el;
  }

  afterEach(() => made.splice(0).forEach(el => el.remove()));

  const PROBE = `
    .sr-probe { color: rgb(1, 1, 1); }
    @media (max-width: 480px) {
      .sr-probe { color: rgb(2, 2, 2); }
      .sr-probe-wide { color: rgb(3, 3, 3); }
    }
    @media (max-width: 600px) {
      .sr-probe { color: rgb(4, 4, 4); }
    }
  `;
  const PHONE = 'max-width: 480px';
  const PROBE_SELECTOR = /\.sr-probe(?![\w-])/;
  const colours = (rules: readonly CSSStyleRule[]) => rules.map(rule => rule.style.color);

  describe('rulesUnder', () => {
    it('finds the rules under the named query whose selector the pattern matches, and only those', () => {
      sheet(PROBE);

      expect(colours(rulesUnder(PHONE, PROBE_SELECTOR))).toEqual(['rgb(2, 2, 2)']);
    });

    it('takes a test of its own for a selector read by its parts', () => {
      sheet(PROBE);

      expect(colours(rulesUnder(PHONE, text => text.includes('.sr-probe-wide')))).toEqual(['rgb(3, 3, 3)']);
    });

    it('reads a global pattern the same on every rule', () => {
      sheet(`@media (${PHONE}) { .sr-probe { color: rgb(2, 2, 2); } .sr-probe { color: rgb(6, 6, 6); } }`);

      expect(colours(rulesUnder(PHONE, /\.sr-probe(?![\w-])/g))).toEqual(['rgb(2, 2, 2)', 'rgb(6, 6, 6)']);
    });
  });

  describe('expectOneRule', () => {
    it('passes a rule the CSSOM holds twice, each copy declaring the same', () => {
      sheet(PROBE);
      sheet(PROBE);
      const rules = rulesUnder(PHONE, PROBE_SELECTOR);

      expect(rules.length).withContext('a copy per sheet').toBe(2);
      expectOneRule(rules);
    });
  });

  describe('withInlineStyle', () => {
    it("lays the declarations on every node while fn runs, then puts back each node's own style", async () => {
      const styled = box('color: rgb(5, 5, 5)');
      const bare = box();
      let during: string[] = [];

      await withInlineStyle([styled, bare], 'display: none', () => (during = [styled.style.cssText, bare.style.cssText]));

      expect(during).withContext('while fn runs').toEqual(['display: none;', 'display: none;']);
      expect([styled.style.cssText, bare.style.cssText]).withContext('after').toEqual(['color: rgb(5, 5, 5);', '']);
    });

    it('waits for an async fn before putting the styles back', async () => {
      const node = box();
      let during = '';

      await withInlineStyle([node], 'display: none', async () => {
        await Promise.resolve();
        during = node.style.cssText;
      });

      expect(during).withContext('after fn awaited').toBe('display: none;');
      expect(node.style.cssText).withContext('after').toBe('');
    });

    it('puts the styles back when fn throws, and passes the error on', async () => {
      const node = box('color: rgb(5, 5, 5)');

      await expectAsync(
        withInlineStyle([node], 'display: none', () => {
          throw new Error('mid-case');
        })
      ).toBeRejectedWithError('mid-case');

      expect(node.style.cssText).toBe('color: rgb(5, 5, 5);');
    });
  });

  describe('underRule', () => {
    it("lays the rule's declarations on the nodes while fn runs, then puts them back", async () => {
      sheet(PROBE);
      const [rule] = rulesUnder(PHONE, PROBE_SELECTOR);
      const node = box();
      let during = '';

      await underRule(rule, [node], 'the probe rule', () => (during = getComputedStyle(node).color));

      expect(during).withContext('while fn runs').toBe('rgb(2, 2, 2)');
      expect(node.style.cssText).withContext('after').toBe('');
    });
  });

  describe('specificityOf', () => {
    it('counts ids, then classes, attribute selectors and pseudo-classes, then element names and pseudo-elements', () => {
      expect(specificityOf('.a')).toEqual([0, 1, 0]);
      expect(specificityOf('#a .b[dir=rtl]:hover')).toEqual([1, 3, 0]);
      expect(specificityOf('mat-dialog-actions.mat-mdc-dialog-actions')).toEqual([0, 1, 1]);
      expect(specificityOf(':root .a > button + a ~ p')).toEqual([0, 2, 3]);
      expect(specificityOf('.a::after')).toEqual([0, 1, 1]);
      expect(specificityOf('.chip[_ngcontent-abc-1]:focus-visible')).toEqual([0, 3, 0]);
    });

    it('weighs :not(), :is() and :has() by the heaviest selector of their list, and nothing for themselves', () => {
      expect(specificityOf('.a:not(.b)')).toEqual([0, 2, 0]);
      expect(specificityOf('.row:has(> button)')).toEqual([0, 1, 1]);
      expect(specificityOf('.a:is(p, .b.c, .d span)')).toEqual([0, 3, 0]);
      expect(specificityOf('.a:not(.b, #c)')).toEqual([1, 1, 0]);
      expect(specificityOf('.a:hover:not(.b)::after')).toEqual([0, 3, 1]);
    });

    it('weighs :where() as nothing, whatever it holds', () => {
      expect(specificityOf('.a:where(#b .c, p)')).toEqual([0, 1, 0]);
      expect(specificityOf(':where(.a:not(#b)) span')).toEqual([0, 0, 1]);
    });

    it('reads one inside another', () => {
      expect(specificityOf('.a:not(:is(.b, #c) p)')).toEqual([1, 1, 1]);
      expect(specificityOf('.a:is(:where(#b), .c:has(p, .d))')).toEqual([0, 3, 0]);
    });

    it('takes a bracket or a comma inside a quoted attribute value for a part of the value', () => {
      expect(specificityOf('.a[title="x (y), z]"]:not([aria-label="b, #c"])')).toEqual([0, 3, 0]);
    });

    it('weighs a pseudo-class whose argument is no selector as one class', () => {
      expect(specificityOf('tr:nth-child(2n + 1)')).toEqual([0, 1, 1]);
      expect(specificityOf('.a:dir(rtl)')).toEqual([0, 2, 0]);
    });

    it('refuses a functional pseudo-class it holds no rule for, and one that never closes', () => {
      expect(() => specificityOf(':host(.a) p')).toThrowError(/:host\(\)/);
      expect(() => specificityOf('tr:nth-child(2 of .a)')).toThrowError(/:nth-child\(\)/);
      expect(() => specificityOf('::slotted(p)')).toThrowError(/::slotted\(\)/);
      expect(() => specificityOf('.a:not(.b')).toThrowError(/never closes/);
    });

    it('refuses a list of selectors, each of which has a weight of its own', () => {
      expect(() => specificityOf('.a, .b')).toThrowError(/a list/);
    });
  });

  describe('outranks', () => {
    it('is decided by the first place that differs, ids before classes before types', () => {
      expect(outranks([1, 0, 0], [0, 9, 9])).toBeTrue();
      expect(outranks([0, 2, 0], [0, 1, 5])).toBeTrue();
      expect(outranks([0, 1, 1], [0, 1, 0])).toBeTrue();
      expect(outranks([0, 1, 0], [0, 2, 0])).toBeFalse();
    });

    it('is false for two equal weights, which the order of the sheets decides', () => {
      expect(outranks([0, 2, 1], [0, 2, 1])).toBeFalse();
    });
  });
});
