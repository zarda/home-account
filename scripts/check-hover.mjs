#!/usr/bin/env node
/**
 * Catches a `:hover` rule written outside `@media (hover: hover)`.
 *
 * A touch screen has no pointer at rest, and a browser on one still matches
 * `:hover` on the last element tapped until something else is tapped. A
 * hover look written bare therefore stays on a tapped row, link or button as
 * if it were chosen, which is what ADR 0261 found on the upload area's rows
 * and fixed there with a pattern: the look stands under
 * `@media (hover: hover)`, the query a device answers when its primary
 * pointer can rest over a thing. ADR 0314 carried the pattern to every
 * stylesheet; this gate keeps the next one from undoing it.
 *
 * Five shapes fail:
 *   - `bare`: a rule whose selector list holds a `:hover` and which no
 *     enclosing `@media (hover: hover)` wraps. Nesting counts as Sass reads
 *     it: `.row { &:hover { … } }` is bare, `.row { @media (hover: hover) {
 *     &:hover { … } } }` is not.
 *   - `shared`: a bare rule whose list also holds a selector with no
 *     `:hover` (`&:hover, &:focus-visible`), or whose selector holds an
 *     `:is(…)` or `:where(…)` list that does (`:is(:hover,
 *     :focus-visible)`). Wrapping it whole would take the other state's
 *     look off a phone, so the advice is to split it.
 *   - `shared-under-media`: the same list already under the query, where
 *     the selector with no `:hover` is lost on a touch device today.
 *   - `apply`: an `@apply` of a Tailwind `hover:` utility outside the
 *     query, ended by a semicolon or by its block's brace. Tailwind writes it as a bare `:hover` rule: this build does not
 *     set `hoverOnlyWhenSupported`, and the stylesheet's own text holds no
 *     `:hover` for the first three shapes to find.
 *   - `utility`: a Tailwind `hover:`, `group-hover:` or `peer-hover:` class
 *     in a template, for the same reason: as a class, as the name of a
 *     `[class.…]` binding, behind a named group or peer
 *     (`group-hover/row:`), behind a bracketed variant
 *     (`data-[state=open]:hover:`, `[&_p]:hover:`), or as an arbitrary
 *     variant that holds a `:hover` outside every `:not(…)`
 *     (`[&:hover]:`, and not `[&:not(:hover)]:`). No query can wrap a class, so the
 *     look moves to the component's stylesheet.
 *
 * What counts as the query: a `@media` whose condition holds
 * `(hover: hover)` and neither a `not` nor a comma, since `not (hover:
 * hover)` and a list with another branch both let a touch device in.
 * `(any-hover: hover)` does not count: a phone with a mouse paired answers
 * it while its screen is still tapped.
 *
 * A `:hover` rule under `@media (hover: none)`, read by the same rule, is
 * passed over: it is written for the touch screen on purpose, and is how a
 * library's hover look that has no token is taken off there (the tab's
 * layer, src/styles.scss). A list there that shares a selector with no
 * `:hover` is passed over too.
 *
 * What is not a hover look: `:hover` inside `:not(…)`. `:not(:hover)` is the
 * state at rest, and a rule for it is not one a tap leaves behind.
 *
 * Why a source scan and not a spec: ChromeHeadless answers `(hover: hover)`
 * on a Mac and `(hover: none)` on the Linux runner, so a Karma case cannot
 * stand on either, and the defect is a rule
 * in a place, which the source shows for every stylesheet at once.
 *
 * It reads every `.scss` under `src`; in every `.ts` that is not a spec
 * each string or template literal that holds both a `:hover` and a `{`,
 * which is where an inline `styles` lives; and every `.html`, with every
 * string of those `.ts` files, for a hover utility.
 *
 * What it deliberately cannot see:
 *   - A hover look laid by script (`mouseenter`, a class added on
 *     `pointerover`), or by a hover utility whose name is put together at
 *     run time.
 *   - A hover utility in three more shapes of Tailwind 4: an arbitrary
 *     variant with a bracket inside its brackets
 *     (`[&[data-open]:hover]:…`), one behind the child or descendant
 *     variant (`*:hover:…`, `**:hover:…`), and one behind a container
 *     query variant (`@md:hover:…`). The tree writes none.
 *   - Material's own hover layer, which is Material's rule and not the
 *     app's. Where it lingers after a tap it is taken off under
 *     `@media (hover: none)`, by its token where it has one.
 *   - A selector built by interpolation (`#{$state}`, or `${state}` in a
 *     template literal) or handed to a mixin as an argument: the text holds
 *     no `:hover` to read.
 *   - A `:hover` in a `.ts` literal that is a selector for `matches()` or
 *     `querySelector` and not a rule: only a literal that also holds a `{`
 *     is read, and such a literal would be read as a stylesheet.
 *   - A stylesheet outside `src`.
 */

import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, sep } from 'node:path';

const SOURCE_DIR = 'src';
const SKIP_DIRS = new Set(['node_modules', 'dist', '.angular', 'coverage']);

/**
 * Files allowed a hover rule outside the query, each with its reason. Empty:
 * the sweep of ADR 0314 left none. A row added here is a decision, and its
 * reason is printed with every run.
 */
export const ALLOWED = [];

const HOVER_QUERY = /\(\s*hover\s*:\s*hover\s*\)/i;
const TOUCH_QUERY = /\(\s*hover\s*:\s*none\s*\)/i;
const NEGATION = /:not\((?:[^()]|\([^()]*\))*\)/gi;
const HOVER = /:hover\b/i;
const VARIANT = '(?:[a-z0-9-]*\\[[^\\]\\s"\'`]*\\]|[a-z0-9-]+)(?:\\/[a-z0-9_-]+)?:';
const VARIANT_CHAIN = new RegExp(`(?:^|[\\s"'\`])((?:${VARIANT})+[a-z[!-][^\\s"'\`]*)`, 'g');
const LEADING_VARIANT = new RegExp(`^${VARIANT}`);
const HOVER_VARIANT = /^(?:group-|peer-)?hover(?:\/[a-z0-9_-]+)?:$/;
const CLASS_BINDING = /\[class\.([^\]\s"'`=]+)\]/g;
const SELECTOR_LIST = /:(?:is|where)\(/gi;

/**
 * Blanks comments while preserving every byte offset, so a line number taken
 * from the masked text still points at the real line. Strings are kept, and
 * a comment mark inside one opens nothing. (Each gate script stays runnable
 * on its own, so this is its own copy.)
 */
function maskComments(source) {
  const out = source.split('');
  let i = 0;
  let state = 'code';
  while (i < source.length) {
    const c = source[i];
    const next = source[i + 1];
    if (state === 'code') {
      if (c === '/' && next === '*') { state = 'block'; out[i] = out[i + 1] = ' '; i += 2; continue; }
      if (c === '/' && next === '/' && source[i - 1] !== ':') { state = 'line'; out[i] = out[i + 1] = ' '; i += 2; continue; }
      if (c === "'") state = 'single';
      else if (c === '"') state = 'double';
      else if (c === '`') state = 'template';
    } else if (state === 'block') {
      if (c === '*' && next === '/') { state = 'code'; out[i] = out[i + 1] = ' '; i += 2; continue; }
      if (c !== '\n') out[i] = ' ';
    } else if (state === 'line') {
      if (c === '\n') state = 'code';
      else out[i] = ' ';
    } else if (state === 'single' && c === "'" && source[i - 1] !== '\\') state = 'code';
    else if (state === 'double' && c === '"' && source[i - 1] !== '\\') state = 'code';
    else if (state === 'template' && c === '`' && source[i - 1] !== '\\') state = 'code';
    i += 1;
  }
  return out.join('');
}

/** A selector list split at the commas that stand outside any parentheses. */
export function selectorItems(header) {
  const items = [];
  let depth = 0;
  let item = '';
  for (const char of header) {
    if (char === '(') depth += 1;
    if (char === ')') depth -= 1;
    if (char === ',' && depth === 0) {
      items.push(item.trim());
      item = '';
    } else {
      item += char;
    }
  }
  items.push(item.trim());
  return items.filter(text => text !== '');
}

/** The Tailwind hover utilities a piece of text names, each whole (`md:hover:bg-brand`). */
export function hoverUtilities(text) {
  return Array.from(text.replace(CLASS_BINDING, ' $1 ').matchAll(VARIANT_CHAIN), match => match[1]).filter(hasHoverVariant);
}

/**
 * Whether one of a utility's variants is a hover: `hover:`, `group-hover:`
 * or `peer-hover:` wherever it stands in the chain, a bracketed variant
 * before it or not, or a bracketed variant whose own text holds a `:hover`
 * outside every `:not(…)`.
 */
function hasHoverVariant(utility) {
  let rest = utility;
  for (let variant = LEADING_VARIANT.exec(rest); variant; variant = LEADING_VARIANT.exec(rest)) {
    if (HOVER_VARIANT.test(variant[0])) return true;
    if (variant[0].includes('[') && HOVER.test(variant[0].replace(NEGATION, ''))) return true;
    rest = rest.slice(variant[0].length);
  }
  return false;
}

/** The hover utilities of a template or of a source's strings, one hit a line. */
export function scanUtilities(source, { strings = false } = {}) {
  const text = strings ? maskComments(source) : source.replace(/<!--[\s\S]*?-->/g, comment => comment.replace(/[^\n]/g, ' '));
  const hits = [];
  text.split('\n').forEach((line, index) => {
    const found = hoverUtilities(line);
    if (found.length > 0) hits.push({ line: index + 1, text: found.join(' '), rule: 'utility' });
  });
  return hits;
}

/** Whether a selector styles a hovered thing: a `:hover` that stands outside every `:not(…)`. */
export function isHoverSelector(selector) {
  return HOVER.test(selector.replace(NEGATION, ''));
}

/**
 * Whether an `:is(…)` or `:where(…)` list of a selector, at any depth, holds
 * both an item that hovers and one that does not: the second is another
 * state sharing the hover's rule, just as a second selector in the rule's
 * own list would be.
 */
export function mixesHover(selector) {
  for (const match of selector.matchAll(SELECTOR_LIST)) {
    const start = match.index + match[0].length;
    let depth = 1;
    let end = start;
    while (end < selector.length && depth > 0) {
      if (selector[end] === '(') depth += 1;
      if (selector[end] === ')') depth -= 1;
      end += 1;
    }
    const items = selectorItems(selector.slice(start, end - 1));
    const hovering = items.filter(isHoverSelector).length;
    if (hovering > 0 && hovering < items.length) return true;
  }
  return false;
}

function isQuery(header, feature) {
  if (!/^@media\b/i.test(header)) return false;
  const condition = header.replace(/^@media\b/i, '');
  return feature.test(condition) && !/\bnot\b/i.test(condition) && !condition.includes(',');
}

/** Whether an at-rule header is the query a hover look stands under. */
export function isHoverQuery(header) {
  return isQuery(header, HOVER_QUERY);
}

/** Whether an at-rule header is the query of a screen no pointer rests over. */
export function isTouchQuery(header) {
  return isQuery(header, TOUCH_QUERY);
}

/**
 * Every hover rule of a stylesheet's text that stands where a touch device
 * reads it, with the line its selector starts on, the selector as written
 * on one line, and which of the three shapes it is.
 */
export function scanStyles(source) {
  const masked = maskComments(source);
  const hits = [];
  const stack = [];
  let headerStart = 0;
  let i = 0;
  const readApply = end => {
    const raw = masked.slice(headerStart, end);
    const declaration = raw.replace(/\s+/g, ' ').trim();
    if (!/^@apply\b/.test(declaration) || hoverUtilities(declaration).length === 0) return;
    if (stack.some(block => block.query || block.touch)) return;
    const lead = raw.length - raw.trimStart().length;
    hits.push({ line: masked.slice(0, headerStart + lead).split('\n').length, text: declaration, rule: 'apply' });
  };
  while (i < masked.length) {
    const c = masked[i];
    if ((c === '#' || c === '$') && masked[i + 1] === '{') {
      let depth = 1;
      i += 2;
      while (i < masked.length && depth > 0) {
        if (masked[i] === '{') depth += 1;
        if (masked[i] === '}') depth -= 1;
        i += 1;
      }
      continue;
    }
    if (c === ';') {
      readApply(i);
      headerStart = i + 1;
    } else if (c === '}') {
      readApply(i);
      stack.pop();
      headerStart = i + 1;
    } else if (c === '{') {
      const raw = masked.slice(headerStart, i);
      const header = raw.replace(/\s+/g, ' ').trim();
      const underQuery = stack.some(block => block.query);
      const underTouch = stack.some(block => block.touch);
      const query = isHoverQuery(header);
      const touch = isTouchQuery(header);
      if (!header.startsWith('@') && !underTouch) {
        const items = selectorItems(header);
        const hovering = items.filter(isHoverSelector);
        if (hovering.length > 0) {
          const shared = hovering.length < items.length || hovering.some(mixesHover);
          const rule = underQuery ? (shared ? 'shared-under-media' : null) : shared ? 'shared' : 'bare';
          if (rule !== null) {
            const lead = raw.length - raw.trimStart().length;
            const line = masked.slice(0, headerStart + lead).split('\n').length;
            hits.push({ line, text: header, rule });
          }
        }
      }
      stack.push({ query, touch });
      headerStart = i + 1;
    }
    i += 1;
  }
  return hits;
}

/**
 * The string and template literals of a TypeScript source that could hold a
 * stylesheet, each with the line it opens on: those with both a `:hover`
 * and a `{` inside. Comments are stepped over, so a `:hover` in a JSDoc
 * block is no literal.
 */
export function styleLiterals(source) {
  const masked = maskComments(source);
  const found = [];
  let i = 0;
  while (i < masked.length) {
    const quote = masked[i];
    if (quote !== "'" && quote !== '"' && quote !== '`') {
      i += 1;
      continue;
    }
    let end = i + 1;
    while (end < masked.length && !(masked[end] === quote && masked[end - 1] !== '\\')) {
      if (quote !== '`' && masked[end] === '\n') break;
      end += 1;
    }
    const text = masked.slice(i + 1, end);
    if (HOVER.test(text) && text.replace(/\$\{/g, '').includes('{')) {
      found.push({ line: masked.slice(0, i).split('\n').length, text });
    }
    i = end + 1;
  }
  return found;
}

/** The hover rules of a TypeScript source's inline styles, lines counted in the file. */
export function scanTypeScript(source) {
  return styleLiterals(source).flatMap(literal =>
    scanStyles(literal.text).map(hit => ({ ...hit, line: literal.line + hit.line - 1 }))
  );
}

function walk(dir, found = []) {
  for (const entry of readdirSync(dir)) {
    if (SKIP_DIRS.has(entry)) continue;
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) walk(path, found);
    else if (entry.endsWith('.scss') || entry.endsWith('.html') || (entry.endsWith('.ts') && !entry.endsWith('.spec.ts'))) found.push(path);
  }
  return found;
}

function posix(path) {
  return path.split(sep).join('/');
}

const ADVICE = {
  bare: 'a hover look a tap leaves behind on a touch screen: wrap the rule in @media (hover: hover)',
  shared:
    'a hover look that shares its rule with another state: give the other selector the rule on its own, ' +
    'and the :hover one a copy under @media (hover: hover)',
  'shared-under-media':
    'a selector with no :hover inside @media (hover: hover) is lost on a touch device: move it out of the query',
  apply:
    'Tailwind writes a hover utility as a bare :hover rule: apply the plain utility inside &:hover, under @media (hover: hover)',
  utility:
    'Tailwind writes a hover utility as a bare :hover rule, and no query wraps a class: move the look to the stylesheet, under @media (hover: hover)',
};

/** The offences among `files`, each read through `read`, and the allowed rows that matched nothing. */
export function findingsFor(files, read, allowed = ALLOWED) {
  const offences = [];
  const used = new Set();
  for (const file of files) {
    const path = posix(file);
    const source = read(file);
    const hits = path.endsWith('.scss')
      ? scanStyles(source)
      : path.endsWith('.html')
        ? scanUtilities(source)
        : [...scanTypeScript(source), ...scanUtilities(source, { strings: true })];
    if (hits.length === 0) continue;
    const row = allowed.find(entry => entry.file === path);
    if (row) {
      used.add(row.file);
      continue;
    }
    for (const hit of hits) offences.push({ file: path, ...hit });
  }
  const stale = allowed.filter(entry => !used.has(entry.file)).map(entry => entry.file);
  return { offences, stale };
}

function run() {
  const files = walk(SOURCE_DIR);
  const sheets = files.filter(file => file.endsWith('.scss')).length;
  const templates = files.filter(file => file.endsWith('.html')).length;
  const { offences, stale } = findingsFor(files, file => readFileSync(file, 'utf8'));

  console.log(
    `Checked ${sheets} stylesheets, ${templates} templates and ${files.length - sheets - templates} TypeScript sources ` +
      'for a :hover rule or a hover utility outside @media (hover: hover).'
  );
  for (const { file, why } of ALLOWED) console.log(`  allowed: ${file} (${why})`);

  if (stale.length > 0) {
    console.error(`\n${stale.length} allowed file(s) hold no hover rule outside the query any more:\n`);
    for (const file of stale) console.error(`  ${file}`);
    console.error('\nTake the row out of ALLOWED in scripts/check-hover.mjs.\n');
    process.exit(1);
  }

  if (offences.length > 0) {
    offences.sort((a, b) => (a.file === b.file ? a.line - b.line : a.file.localeCompare(b.file)));
    console.error(`\n${offences.length} hover rule(s) a touch screen would keep after a tap:\n`);
    for (const { file, line, text, rule } of offences) {
      console.error(`  ${file}:${line}  ${text}`);
      console.error(`      ${ADVICE[rule]}`);
    }
    console.error(
      '\nA hover look stands under `@media (hover: hover) { … }`, as the upload area\'s rows do\n' +
        '(file-dropzone.component.scss). Reference: docs/accessibility.md, "A hover look is a mouse\'s".\n'
    );
    process.exit(1);
  }

  console.log('No :hover rule stands where a tap would leave it behind.');
}

function selfTest() {
  const results = [];
  const check = (name, actual, expected) => {
    results.push({
      name,
      ok: JSON.stringify(actual) === JSON.stringify(expected),
      actual,
      expected,
    });
  };

  const rules = source => scanStyles(source).map(hit => hit.rule);
  const lines = source => scanStyles(source).map(hit => `${hit.line} ${hit.rule} ${hit.text}`);

  check('a bare rule', lines('.a:hover { color: red; }'), ['1 bare .a:hover']);
  check('a bare rule nested by &', lines('.a {\n  color: blue;\n\n  &:hover {\n    color: red;\n  }\n}'), ['4 bare &:hover']);
  check('a bare rule on a descendant', rules('.a:hover .b { color: red; }'), ['bare']);
  check('a bare rule with a state after it', rules('.a { &:hover:not(:disabled) { color: red; } }'), ['bare']);
  check('a bare rule under ::ng-deep', rules('::ng-deep .t .row:hover { color: red; }'), ['bare']);
  check('a bare rule under :host-context', rules(':host-context(.dark-theme) .a:hover { color: red; }'), ['bare']);
  check('a bare rule on a pseudo-element', rules('::-webkit-scrollbar-thumb:hover { color: red; }'), ['bare']);
  check('a bare rule in a mixin', rules('@mixin link {\n  .a:hover { color: red; }\n}'), ['bare']);
  check('a bare rule under another media query', rules('@media (min-width: 600px) { .a:hover { color: red; } }'), ['bare']);
  check('a bare rule whose block nests the declarations', rules('.f:hover {\n  .x, .y { color: red; }\n}'), ['bare']);
  check('two bare rules in one list', lines('.a:hover,\n.b:hover { color: red; }'), ['1 bare .a:hover, .b:hover']);

  check('a rule that shares its list with another state', rules('.a { &:hover,\n  &:focus-visible { color: red; } }'), ['shared']);
  check(
    'a rule that shares its list with a class',
    rules('.o:hover .d,\n.f.checked .d { color: red; }'),
    ['shared']
  );

  check('a rule under the query', rules('@media (hover: hover) {\n  .a:hover { color: red; }\n}'), []);
  check('a rule that nests the query', rules('.a {\n  @media (hover: hover) {\n    &:hover { color: red; }\n  }\n}'), []);
  check('a rule nested deeper under the query', rules('@media (hover: hover) { .a { .b { &:hover { color: red; } } } }'), []);
  check('the query written tight', rules('@media (hover:hover) { .a:hover { color: red; } }'), []);
  check('the query beside another condition', rules('@media (hover: hover) and (pointer: fine) { .a:hover { color: red; } }'), []);
  check('the query inside another media query', rules('@media (min-width: 600px) { @media (hover: hover) { .a:hover { color: red; } } }'), []);
  check(
    'a rule after the query has closed',
    lines('@media (hover: hover) {\n  .a:hover { color: red; }\n}\n.b:hover { color: red; }'),
    ['4 bare .b:hover']
  );
  check(
    'a list that shares the query with a selector that does not hover',
    rules('@media (hover: hover) { .a:hover, .a:focus-visible { color: red; } }'),
    ['shared-under-media']
  );

  check('a negated query', rules('@media not (hover: hover) { .a:hover { color: red; } }'), ['bare']);
  check('a query with a second branch', rules('@media (hover: hover), (min-width: 600px) { .a:hover { color: red; } }'), ['bare']);
  check('a rule written for the touch screen is passed over', rules('@media (hover: none) { .a:hover .layer::before { opacity: 0; } }'), []);
  check(
    'and the rule after its query has closed is not',
    lines('@media (hover: none) {\n  .a:hover { opacity: 0; }\n}\n.b:hover { color: red; }'),
    ['4 bare .b:hover']
  );
  check('a negated touch query is no touch query', rules('@media not (hover: none) { .a:hover, .b { color: red; } }'), ['shared']);
  check('any-hover', rules('@media (any-hover: hover) { .a:hover { color: red; } }'), ['bare']);

  check('the state at rest is not a hover look', rules('.a:not(:hover) { color: red; }'), []);
  check('nor inside a longer negation', rules('.a:not(.b:hover, .c) { color: red; }'), []);
  check('a hover beside a negation is one', rules('.a:not(.active):hover { color: red; }'), ['bare']);
  check('a rule with no hover', rules('.a:focus-visible { color: red; }\n.hover { color: red; }\n.b-hover { color: red; }'), []);
  check('a token named for hover is not a selector', rules('.a { --mat-icon-button-hover-state-layer-opacity: 0; background: var(--surface-hover); }'), []);
  check('a hover in a line comment', rules('// .a:hover { color: red; }\n.a { color: red; }'), []);
  check('a hover in a block comment', rules('/* .a:hover { color: red; } */\n.a { color: red; }'), []);
  check('an interpolation opens no block', lines('.a-#{$name} { color: red; }\n.b:hover { color: red; }'), ['2 bare .b:hover']);
  check(
    "a template literal's own interpolation is no rule's block",
    scanTypeScript('const message = `no :hover rule matching "${selector}" declares ${property}`;'),
    []
  );
  check(
    'nor does it hide a rule written after it',
    scanTypeScript('const styles = `.a-${name} { color: blue; }\n.b:hover { color: red; }`;').map(hit => `${hit.line} ${hit.rule}`),
    ['2 bare']
  );
  check(
    'a url with a scheme opens no comment',
    lines('.a { background: url(https://x.test/a.png); }\n.b:hover { color: red; }'),
    ['2 bare .b:hover']
  );
  check('a declaration before the rule is not part of its selector', lines('.a { color: blue; &:hover { color: red; } }'), ['1 bare &:hover']);

  check('selector items split outside parentheses', selectorItems('.a:is(.b, .c):hover, .d'), ['.a:is(.b, .c):hover', '.d']);
  check('a media header is the query', isHoverQuery('@media (hover: hover)'), true);
  check('the touch query is not the hover query', [isHoverQuery('@media (hover: none)'), isTouchQuery('@media (hover: none)')], [false, true]);
  check('an at-rule that is not media is not the query', isHoverQuery('@supports (hover: hover)'), false);

  const component =
    "import { Component } from '@angular/core';\n" +
    '/** Its row tints on :hover { as a mouse rests on it }. */\n' +
    '@Component({\n' +
    "  selector: 'app-x',\n" +
    '  styles: `\n' +
    '    .row { color: blue; }\n' +
    '    .row:hover { color: red; }\n' +
    '  `,\n' +
    "  template: '<div class=\"row\"></div>',\n" +
    '})\n' +
    'export class X {\n' +
    "  held = (el: Element) => el.matches(':hover');\n" +
    '}\n';
  check(
    'an inline style in a component is read, at its line in the file',
    scanTypeScript(component).map(hit => `${hit.line} ${hit.rule} ${hit.text}`),
    ['7 bare .row:hover']
  );
  check(
    'an inline style under the query passes',
    scanTypeScript('const styles = `\n@media (hover: hover) {\n  .row:hover { color: red; }\n}\n`;'),
    []
  );
  check('a selector handed to matches() is no stylesheet', scanTypeScript("el.matches(':hover'); const o = { a: 1 };"), []);
  check('a hover in a JSDoc block is no literal', styleLiterals('/** `.a:hover { }` */\nconst a = 1;'), []);
  check(
    'a one-line string holding a rule is read',
    scanTypeScript("const styles = ['.a:hover { color: red; }'];").map(hit => hit.rule),
    ['bare']
  );

  const tree = {
    'src/a.component.scss': '.a:hover { color: red; }',
    'src/b.component.scss': '@media (hover: hover) { .b:hover { color: red; } }',
    'src/c.component.ts': 'const styles = `.c:hover { color: red; }`;',
  };
  const read = file => tree[file];
  check(
    'findings name each file and line',
    findingsFor(Object.keys(tree), read, []).offences.map(hit => `${hit.file}:${hit.line} ${hit.rule}`),
    ['src/a.component.scss:1 bare', 'src/c.component.ts:1 bare']
  );
  check(
    'an allowed file is passed over, whole',
    findingsFor(Object.keys(tree), read, [{ file: 'src/a.component.scss', why: 'a fixture row for the list' }]).offences.map(hit => hit.file),
    ['src/c.component.ts']
  );
  check(
    'an allowed file with nothing left to allow is stale',
    findingsFor(Object.keys(tree), read, [{ file: 'src/b.component.scss', why: 'a fixture row for the list' }]).stale,
    ['src/b.component.scss']
  );
  check('every allowed row carries a reason', ALLOWED.filter(row => !row.why || row.why.length < 15), []);
  check('each shape names what to do about it', Object.keys(ADVICE).sort(), ['apply', 'bare', 'shared', 'shared-under-media', 'utility']);

  check('an applied hover utility', lines('.a {\n  color: blue;\n  @apply hover:border-brand;\n}'), ['3 apply @apply hover:border-brand']);
  check('an applied hover utility behind a breakpoint', rules('.a { @apply px-2 md:hover:bg-brand; }'), ['apply']);
  check('an applied group-hover utility', rules('.a { @apply group-hover:underline; }'), ['apply']);
  check('a plain utility applied inside a hover rule under the query', rules('.a { @media (hover: hover) { &:hover { @apply border-brand; } } }'), []);
  check('a hover utility applied under the query', rules('@media (hover: hover) { .a { @apply hover:border-brand; } }'), []);
  check('an applied utility with no hover', rules('.a { @apply border-brand focus:ring-2; }'), []);
  check(
    'a hover utility in a template',
    scanUtilities('<a class="link">a</a>\n<a class="text-brand hover:underline md:group-hover:bg-brand">b</a>'),
    [{ line: 2, text: 'hover:underline md:group-hover:bg-brand', rule: 'utility' }]
  );
  check('a hover utility in a template comment', scanUtilities('<!-- class="hover:underline" -->\n<a class="link">a</a>'), []);
  check('a template with none', scanUtilities('<a class="link" (mouseenter)="hover($event)">a</a><p>on hover: nothing</p>'), []);
  check(
    'a hover utility in a class binding of a component',
    scanUtilities("const row = { 'hover:bg-brand': active };\nconst q = matchMedia('(hover: hover)');\nel.matches(':hover');", { strings: true }).map(hit => `${hit.line} ${hit.text}`),
    ['1 hover:bg-brand']
  );
  check('a hover utility in a source comment', scanUtilities("/** `hover:bg-brand` was here. */\nconst a = 1;", { strings: true }), []);
  check(
    'findings read a template and a source for utilities',
    findingsFor(['src/t.component.html', 'src/t.component.ts'], file => (file.endsWith('.html') ? '<a class="hover:underline">a</a>' : "host: { class: 'peer-hover:block' }"), []).offences.map(hit => `${hit.file}:${hit.line} ${hit.rule}`),
    ['src/t.component.html:1 utility', 'src/t.component.ts:1 utility']
  );

  check(
    'an applied hover utility with no semicolon before the brace',
    lines('.a {\n  color: blue;\n  @apply hover:border-brand\n}\n.b { @apply px-2 }'),
    ['3 apply @apply hover:border-brand']
  );
  check('and under the query it passes', rules('@media (hover: hover) { .a { @apply hover:border-brand } }'), []);
  check(
    'a hover utility bound by [class.…]',
    scanUtilities('<a [class.hover:underline]="on" [class.md:group-hover:bg-brand]="on" [class.hovered]="on">a</a>'),
    [{ line: 1, text: 'hover:underline md:group-hover:bg-brand', rule: 'utility' }]
  );
  check(
    'a named group or peer',
    hoverUtilities('group-hover/row:block peer-hover/field:text-brand md:group-hover/row:underline group/row'),
    ['group-hover/row:block', 'peer-hover/field:text-brand', 'md:group-hover/row:underline']
  );
  check(
    'an arbitrary variant that holds a :hover',
    hoverUtilities('[&:hover]:underline md:[&>a:hover]:text-brand [&:focus]:underline [&_p]:mt-2'),
    ['[&:hover]:underline', 'md:[&>a:hover]:text-brand']
  );
  check('an applied arbitrary hover variant', rules('.a { @apply [&:hover]:underline; }'), ['apply']);
  check(
    'a bracketed variant before the hover',
    hoverUtilities('data-[state=open]:hover:underline [&_p]:hover:underline has-[:checked]:hover:underline md:aria-[busy=true]:group-hover/row:block data-[state=open]:underline'),
    ['data-[state=open]:hover:underline', '[&_p]:hover:underline', 'has-[:checked]:hover:underline', 'md:aria-[busy=true]:group-hover/row:block']
  );
  check('a :hover inside :not() of an arbitrary variant is the state at rest', hoverUtilities('[&:not(:hover)]:underline group-[:not(:hover)]:block'), []);
  check('and beside one outside it', hoverUtilities('[&:not(.on):hover]:underline'), ['[&:not(.on):hover]:underline']);
  check('an applied utility behind a bracketed variant', rules('.a { @apply data-[state=open]:hover:underline; }'), ['apply']);
  check('an applied arbitrary variant at rest', rules('.a { @apply [&:not(:hover)]:underline; }'), []);
  check(
    'an :is() list that mixes a hover with another state is shared, under the query',
    rules('@media (hover: hover) { .a:is(:hover, :focus-visible) { color: red; } }'),
    ['shared-under-media']
  );
  check('and outside it', rules('.a:is(:hover, :focus-visible) { color: red; }'), ['shared']);
  check('a :where() list does the same', rules('@media (hover: hover) { .b :where(.a:hover, .a.on) .c { color: red; } }'), ['shared-under-media']);
  check('a list nested in another is read', rules('@media (hover: hover) { .a:is(.b:where(:hover, :active), .c:hover) { color: red; } }'), ['shared-under-media']);
  check(
    'an :is() list of hovers alone, or of none, is not shared',
    rules('@media (hover: hover) { .a:is(.b:hover, .c:hover) { color: red; } .a:is(.b, .c):hover { color: red; } }'),
    []
  );
  check('a negation in an :is() list beside a hover is another state', rules('@media (hover: hover) { .a:is(:hover, :not(:hover).on) { color: red; } }'), ['shared-under-media']);

  let failed = 0;
  for (const result of results) {
    if (result.ok) {
      console.log(`  ok  ${result.name}`);
    } else {
      failed += 1;
      console.error(`  FAIL ${result.name}`);
      console.error(`       expected ${JSON.stringify(result.expected)}`);
      console.error(`       actual   ${JSON.stringify(result.actual)}`);
    }
  }

  if (failed > 0) {
    console.error(`\n${failed} self-test failure(s) — the checker itself is broken.`);
    process.exit(1);
  }
  console.log(`check-hover self-test: ${results.length} passed`);
}

if (process.argv.includes('--self-test')) {
  selfTest();
} else {
  run();
}
