/** The first place two rule lists read apart: its index and each side's rule text, null where a list has ended. */
export interface RuleApart {
  readonly index: number;
  readonly own: string | null;
  readonly copy: string | null;
}

/**
 * The first rule whose text differs between a sheet's rules and a copy's,
 * or null when they read alike rule for rule. Two lists of one length can
 * still differ: a rule the parser reads back otherwise, or drops beside one
 * it splits, leaves the count as it was.
 */
export function firstRuleApart(own: CSSRuleList, copy: CSSRuleList): RuleApart | null {
  const length = Math.max(own.length, copy.length);
  for (let index = 0; index < length; index++) {
    const ownText = own[index]?.cssText ?? null;
    const copyText = copy[index]?.cssText ?? null;
    if (ownText !== copyText) return { index, own: ownText, copy: copyText };
  }
  return null;
}

/**
 * Runs `fn` with the global stylesheet where the app has it: first in
 * <head>, ahead of every component stylesheet Angular appends there.
 * Karma links it at the end of <body> instead, after them, so on its own
 * a styles.scss rule wins every tie with a Material component's rule that
 * it loses in the app. The sheet's parsed rules are copied into a <style>
 * at the head of <head>, which applies at once, and the link is disabled
 * until `fn` returns. The copy is held to the sheet rule for rule, by each
 * rule's text (firstRuleApart), and the first that reads apart is named.
 */
export function withAppCascade(fn: () => void): void {
  const link = Array.from(document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]'))
    .find(node => new URL(node.href).pathname.endsWith('/styles.css'));
  if (!link?.sheet) throw new Error('the global stylesheet is not linked');
  const sheet = link.sheet;
  const copy = document.createElement('style');
  copy.textContent = Array.from(sheet.cssRules, rule => rule.cssText).join('\n');
  document.head.prepend(copy);
  const apart = copy.sheet ? firstRuleApart(sheet.cssRules, copy.sheet.cssRules) : { index: 0, own: null, copy: null };
  if (apart) {
    copy.remove();
    throw new Error(
      `the global stylesheet did not copy rule for rule: rule ${apart.index} reads ${apart.copy ?? 'nothing'} where the sheet has ${apart.own ?? 'nothing'}`
    );
  }
  sheet.disabled = true;
  try {
    fn();
  } finally {
    sheet.disabled = false;
    copy.remove();
  }
}
