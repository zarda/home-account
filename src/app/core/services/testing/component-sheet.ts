import { Type } from '@angular/core';

const SCOPE = 'sheet';

/**
 * A component's compiled stylesheets as one text, read off its definition
 * without rendering it. The compiler leaves two placeholders in the text for
 * the renderer to fill in: the component's id in each scoping attribute,
 * which takes `scope` here, and a namespace before each custom property's
 * name, which is empty here as it is in the app. Throws for a component
 * that carries no stylesheet.
 */
export function componentCss(component: Type<unknown>, scope = SCOPE): string {
  const styles = (component as unknown as { ɵcmp?: { styles?: string[] } }).ɵcmp?.styles ?? [];
  if (styles.length === 0) throw new Error(`component-sheet: ${component.name} carries no stylesheet`);
  return styles.map(css => css.replace(/%COMP%/g, scope).replace(/%NS%/g, '')).join('\n');
}

/** The style rules of a component's compiled stylesheets, in order, media blocks walked into. */
export function componentRules(component: Type<unknown>): CSSStyleRule[] {
  const found: CSSStyleRule[] = [];
  const walk = (rules: CSSRuleList): void => {
    for (const rule of Array.from(rules)) {
      if (rule instanceof CSSStyleRule) found.push(rule);
      else if (rule instanceof CSSGroupingRule) walk(rule.cssRules);
    }
  };
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(componentCss(component));
  walk(sheet.cssRules);
  return found;
}

/** Markup laid under a component's stylesheet, and the way to take both off the page again. */
export interface SheetMount {
  /** The element standing in for the component's host; the markup is its content. */
  readonly host: HTMLElement;
  remove(): void;
}

/**
 * Lays `html` on the page under `component`'s own compiled stylesheet, scoped
 * as the renderer scopes it: a stand-in host carries the host attribute and
 * every node of the markup the content attribute, so each rule of the sheet
 * styles what it styles in the app. The page's global stylesheet and the
 * palette on <html> apply as they do to any fixture. For reading what one
 * rule paints on a box, where rendering the component would need its whole
 * set-up; nothing of the component runs, so a state it adds in code is
 * written into the markup as a class.
 */
export function mountUnderSheet(component: Type<unknown>, html: string): SheetMount {
  const style = document.createElement('style');
  style.textContent = componentCss(component);
  document.head.appendChild(style);
  const host = document.createElement('div');
  host.setAttribute(`_nghost-${SCOPE}`, '');
  host.innerHTML = html;
  for (const node of Array.from(host.querySelectorAll('*'))) node.setAttribute(`_ngcontent-${SCOPE}`, '');
  document.body.appendChild(host);
  return {
    host,
    remove: () => {
      host.remove();
      style.remove();
    },
  };
}
