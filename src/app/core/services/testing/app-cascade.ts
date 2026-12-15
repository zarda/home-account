/**
 * Runs `fn` with the global stylesheet where the app has it: first in
 * <head>, ahead of every component stylesheet Angular appends there.
 * Karma links it at the end of <body> instead, after them, so on its own
 * a styles.scss rule wins every tie with a Material component's rule that
 * it loses in the app. The sheet's parsed rules are copied into a <style>
 * at the head of <head>, which applies at once, and the link is disabled
 * until `fn` returns.
 */
export function withAppCascade(fn: () => void): void {
  const link = Array.from(document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]'))
    .find(node => new URL(node.href).pathname.endsWith('/styles.css'));
  if (!link?.sheet) throw new Error('the global stylesheet is not linked');
  const sheet = link.sheet;
  const copy = document.createElement('style');
  copy.textContent = Array.from(sheet.cssRules, rule => rule.cssText).join('\n');
  document.head.prepend(copy);
  if (copy.sheet?.cssRules.length !== sheet.cssRules.length) {
    copy.remove();
    throw new Error('the global stylesheet did not copy rule for rule');
  }
  sheet.disabled = true;
  try {
    fn();
  } finally {
    sheet.disabled = false;
    copy.remove();
  }
}
