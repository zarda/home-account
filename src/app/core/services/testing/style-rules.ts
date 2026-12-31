/// <reference types="jasmine" />

/** A style rule of the document's stylesheets, with the media query it sits under. */
export interface SheetStyleRule {
  /** The condition of the innermost `@media` around the rule, as the CSSOM writes it; null under none. */
  media: string | null;
  rule: CSSStyleRule;
}

/**
 * Every top-level or grouped style rule in a document's stylesheets (the
 * test page's, unless a caller names its element's), in sheet order, with
 * the condition of the innermost media query around it.
 *
 * Karma's window is 756px (docs/ui-overflow.md), so a rule keyed to another
 * viewport width never applies there as layout. Its declarations can still
 * be read here: a spec pins them, or lays them on the rendered nodes the
 * rule styles and measures what they do (`rulesUnder`, `expectOneRule`,
 * `underRule` and `withInlineStyle` below). A component's styles are in the
 * CSSOM once its fixture has rendered, and emulated encapsulation writes
 * its attributes into each selector (`.chip[_ngcontent-…]`), so a spec
 * matches a selector by its parts.
 *
 * `@supports`, `@container` and `@layer` blocks are walked into, but only a
 * media query is recorded; a spec that needs the others reads
 * `rule.parentRule`. A cross-origin sheet refuses to be read and is skipped,
 * and nothing this app injects is one.
 *
 * Two kinds are not walked: a rule nested inside a style rule (CSS nesting,
 * whose selector is relative to its parent's) and a sheet pulled in by
 * `@import`. Compiled SCSS emits neither.
 */
export function styleRules(doc: Document = document): SheetStyleRule[] {
  const found: SheetStyleRule[] = [];
  const walk = (rules: CSSRuleList, media: string | null): void => {
    for (const rule of Array.from(rules)) {
      if (rule instanceof CSSStyleRule) {
        found.push({ media, rule });
      } else if (rule instanceof CSSGroupingRule) {
        walk(rule.cssRules, rule instanceof CSSMediaRule ? rule.conditionText : media);
      }
    }
  };
  for (const sheet of Array.from(doc.styleSheets)) {
    let rules: CSSRuleList;
    try {
      rules = sheet.cssRules;
    } catch {
      continue;
    }
    walk(rules, null);
  }
  return found;
}

/**
 * The style rules under a media query whose condition holds `media` (as the
 * CSSOM writes it, `max-width: 480px`), with a selector that `selector`
 * matches: a pattern searched for in `selectorText`, or a test of its own
 * for a selector read by its parts. In sheet order, so a stylesheet the
 * CSSOM holds twice gives its rule twice.
 */
export function rulesUnder(
  media: string,
  selector: RegExp | ((selectorText: string) => boolean),
  doc: Document = document
): CSSStyleRule[] {
  const matches = typeof selector === 'function' ? selector : (text: string) => text.search(selector) !== -1;
  return styleRules(doc)
    .filter(({ media: condition, rule }) => condition !== null && condition.includes(media) && matches(rule.selectorText))
    .map(({ rule }) => rule);
}

/**
 * Fails the case unless `rules` holds a rule and every copy of it declares
 * the same. Copies are fine; two rules that differ under one query are not,
 * since a case lays only the first (`underRule`).
 */
export function expectOneRule(rules: readonly CSSStyleRule[]): void {
  expect(rules.length).withContext('at least one').toBeGreaterThan(0);
  expect(new Set(rules.map(rule => rule.cssText)).size).withContext('one rule, however many copies').toBe(1);
}

/**
 * Runs `fn` with `cssText` as the inline style of every node in `nodes`,
 * then puts back the inline style each node had, whether `fn` passed,
 * failed or threw.
 */
export async function withInlineStyle(nodes: readonly HTMLElement[], cssText: string, fn: () => unknown): Promise<void> {
  const before = nodes.map(node => node.style.cssText);
  nodes.forEach(node => (node.style.cssText = cssText));
  try {
    await fn();
  } finally {
    nodes.forEach((node, i) => (node.style.cssText = before[i]));
  }
}

/**
 * Runs `fn` with `rule`'s declarations laid inline on `nodes`, through
 * `withInlineStyle`: a viewport rule Karma's window never reaches, read as
 * the rule declares it. Inline declarations skip the cascade, so a case
 * proves what the rule declares, and a window of the rule's width is what
 * proves the cascade. With no rule, or no node to lay it on, the case fails
 * under `context` and `fn` does not run.
 */
export async function underRule(
  rule: CSSStyleRule | undefined,
  nodes: readonly HTMLElement[],
  context: string,
  fn: () => unknown
): Promise<void> {
  expect(rule).withContext(context).toBeDefined();
  expect(nodes.length).withContext(`${context}: the nodes it styles`).toBeGreaterThan(0);
  if (!rule || nodes.length === 0) return;
  await withInlineStyle(nodes, rule.style.cssText, fn);
}

/** A selector's weight in the cascade, as ids, then classes, then types. */
export type SelectorWeight = readonly [ids: number, classes: number, types: number];

/** The functional pseudo-classes that weigh what the heaviest selector of their list weighs. */
const WEIGHED_BY_THEIR_LIST = [':not', ':is', ':has'];

/** The functional pseudo-classes whose argument is no selector: a class, whatever it holds. */
const WEIGHED_AS_A_CLASS = [':dir', ':lang', ':nth-child', ':nth-last-child', ':nth-of-type', ':nth-last-of-type'];

/** `selector` with each escape and each attribute selector written as plain names, so no bracket or comma left is part of either. */
function flattened(selector: string): string {
  return selector
    .replace(/\\(?:[0-9a-f]{1,6}\s?|.)/gi, '_')
    .replace(/\[(?:"[^"]*"|'[^']*'|[^\]"'])*\]/g, '[x]');
}

/** The selectors of a flattened list, parted at the commas no bracket holds. */
function partsOf(list: string): string[] {
  const parts = [''];
  let depth = 0;
  for (const char of list) {
    if (char === ',' && depth === 0) {
      parts.push('');
      continue;
    }
    if (char === '(') depth++;
    if (char === ')') depth--;
    parts[parts.length - 1] += char;
  }
  return parts;
}

/** Where the bracket opened at `open` closes. */
function closeOf(text: string, open: number, selector: string): number {
  let depth = 0;
  for (let at = open; at < text.length; at++) {
    if (text[at] === '(') depth++;
    if (text[at] === ')' && --depth === 0) return at;
  }
  throw new Error(`specificityOf: ${selector} opens a bracket that never closes`);
}

/** The weight of one flattened selector; `selector` is the whole as it was given, named in a refusal. */
function weightOf(flat: string, selector: string): SelectorWeight {
  const weight = [0, 0, 0];
  const add = (more: readonly number[]): void => more.forEach((count, place) => (weight[place] += count));
  let plain = flat;
  for (let call = /(::?[\w-]+)\(/.exec(plain); call; call = /(::?[\w-]+)\(/.exec(plain)) {
    const open = call.index + call[0].length - 1;
    const close = closeOf(plain, open, selector);
    const name = call[1].toLowerCase();
    const argument = plain.slice(open + 1, close);
    if (WEIGHED_BY_THEIR_LIST.includes(name)) {
      add(partsOf(argument).map(part => weightOf(part, selector)).reduce((most, next) => (outranks(next, most) ? next : most)));
    } else if (WEIGHED_AS_A_CLASS.includes(name) && !/\sof\s/i.test(argument)) {
      add([0, 1, 0]);
    } else if (name !== ':where') {
      throw new Error(`specificityOf: ${selector} holds ${name}(), which this count does not weigh`);
    }
    plain = plain.slice(0, call.index) + plain.slice(close + 1);
  }
  const pseudoElements = plain.match(/::[\w-]+/g) ?? [];
  const rest = plain.replace(/::[\w-]+/g, '');
  const ids = rest.match(/#[\w-]+/g) ?? [];
  const classes = rest.match(/\.[\w-]+|\[x\]|:[\w-]+/g) ?? [];
  const types = rest.replace(/#[\w-]+|\.[\w-]+|\[x\]|:[\w-]+/g, ' ').match(/[a-z][\w-]*/gi) ?? [];
  add([ids.length, classes.length, types.length + pseudoElements.length]);
  return [weight[0], weight[1], weight[2]];
}

/**
 * The weight of one selector: each id; each class, attribute selector and
 * pseudo-class; each element name and pseudo-element. Combinators weigh
 * nothing. `:not()`, `:is()` and `:has()` weigh what the heaviest selector
 * of their list does, and `:where()` nothing. A functional pseudo-class
 * whose argument is no selector (`:nth-child(2n)`, `:dir(rtl)`) is one
 * class. Any other, `:host()`, `::slotted()` and `:nth-child(… of …)` among
 * them, is refused rather than weighed wrongly, and so is a list of
 * selectors, since each of them has a weight of its own.
 *
 * Use it with `outranks` where a case has to show that one of the app's
 * rules beats a rule of Material's by its selector and not by the order two
 * sheets happen to load in, which Karma and the built app do not share (#673).
 */
export function specificityOf(selector: string): SelectorWeight {
  const flat = flattened(selector);
  if (partsOf(flat).length > 1) throw new Error(`specificityOf: ${selector} is a list; weigh its selectors one at a time`);
  return weightOf(flat, selector);
}

/** Whether weight `a` beats `b` outright: ids first, then classes, then types. Equal weights do not, since order decides those. */
export function outranks(a: readonly number[], b: readonly number[]): boolean {
  for (let i = 0; i < 3; i++) {
    if (a[i] !== b[i]) return a[i] > b[i];
  }
  return false;
}
