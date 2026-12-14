import { withAppCascade } from './index';

const globalLink = (): HTMLLinkElement | undefined =>
  Array.from(document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]')).find(node =>
    new URL(node.href).pathname.endsWith('/styles.css')
  );

describe('withAppCascade', () => {
  it('copies the global sheet rule for rule into a style at the head of <head> while it runs', () => {
    const sheet = globalLink()!.sheet!;
    let copied = 0;
    let first: Element | null = null;
    withAppCascade(() => {
      first = document.head.firstElementChild;
      copied = (first as HTMLStyleElement).sheet?.cssRules.length ?? -1;
      expect(sheet.disabled).toBeTrue();
    });
    expect(first!.tagName).toBe('STYLE');
    expect(copied).toBe(sheet.cssRules.length);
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
