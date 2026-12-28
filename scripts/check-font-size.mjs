#!/usr/bin/env node
/**
 * Fails a font size set in px: a `font-size`, the size in a `font`
 * shorthand, or Tailwind's `text-[18px]`, wherever a stylesheet, a template
 * or a component's inline `styles` and `template` writes one.
 *
 * Settings' text size scales the root (`html` takes `font-size: calc(100% *
 * var(--app-font-scale, 1))`, up to 1.3), and the type scale is set in `rem`
 * and icons in `em` so that both follow it (docs/accessibility.md, *Font
 * size is a variable, not a class*). A size in px does not: at 1.3 the words
 * grow and the glyph beside them stays put. Twenty-two glyphs were sized
 * that way (#570), and nothing else here can see one: a px size compiles,
 * lints, passes every spec at the default text size and looks right in a
 * screenshot taken there. It is readable from one file, so it is a gate
 * (ADR 0145).
 *
 * Decisions worth stating, because each has a cheaper alternative that is
 * worse:
 *
 *   - The gate is about the font size a rule sets, and no other length.
 *     `font-size` is read, and the `font` shorthand up to its `/`: in
 *     `font: 1rem/20px Roboto` the size is the rem. `line-height` and
 *     `letter-spacing` in px pass, here and after the shorthand's slash. A
 *     line box that does not grow with its text is a defect too, but a
 *     different one with its own repair, and this gate does not hold it;
 *     `width`, `height` and every other px length pass for the same reason.
 *   - Every absolute unit fails, not px alone: pt, pc, in, cm, mm and Q are
 *     each a fixed multiple of a px, so `12pt` stays put exactly as `16px`
 *     does. `rem`, `em`, `%`, a keyword and `0` (`0px` too) pass. So does
 *     `vw`, which follows the window and not the reader: fluid type is a
 *     design question this gate does not judge.
 *   - A px anywhere in the size fails: a term of a `calc()`, a bound of a
 *     `clamp()`, `min()` or `max()`, a `var()`'s fallback. Each is a part of
 *     the size that the text size does not move. A px inside any other call
 *     is not read: `rem(18px)` and `math.div(18px, 16px) * 1rem` hold a px
 *     and give a rem.
 *   - A custom property is read where it is declared, and only when its name
 *     says it is a font size: it holds the words `font-size`
 *     (`--card-font-size`), it ends in `text-size`, the way Material names
 *     every label's and title's size (`--mat-chip-label-text-size`), or it
 *     is a step of the type scale, `--text-xs` to `--text-9xl`. Declared in
 *     px, it carries the px to every rule that reads it, so the declaration
 *     is the one place to fail. The same token named in an override mixin's
 *     map is read the same way: `@include mat.button-overrides((
 *     filled-label-text-size: 12px))`. Any other name passes:
 *     `--mat-icon-button-state-layer-size: 40px` is a box.
 *   - A Sass variable is not read, by name or by use. `$base-font-size:
 *     16px` is as often the divisor of a px-to-rem function as a size, and
 *     the tree declares no variable for a size.
 *   - Each declaration is read with every selector above it, the way
 *     check-opacity.mjs reads a stylesheet, and a recorded size is keyed by
 *     its file and its resolved selector: `&` standing for the level above,
 *     a selector list whole, `@media` and `@include` left out, the `@mixin`
 *     or `@keyframes` that holds it kept. A row therefore outlives a moved
 *     line and a changed breakpoint, and one row names one rule.
 *   - In a template the same size is Tailwind's arbitrary `text-[18px]`
 *     (with its variants, `!` and a `length:` hint), the arbitrary
 *     properties `[font-size:…]` and `[font:…]`, a declaration in a static
 *     `style` attribute, a style binding with a px suffix
 *     (`[style.font-size.px]`) or to one quoted literal, and a `<style>`
 *     element, which Angular lifts into the component's styles. Each but
 *     the last is keyed by its own text. A named utility (`text-lg`) is a
 *     rem from Tailwind's scale and passes; `text-lg/[20px]` is a px line
 *     height and passes with it. A stylesheet's `@apply` is read the same
 *     way.
 *   - Every `template:` and `styles:` string, quoted or in backticks, in a
 *     file that declares a `@Component` is read as the template or
 *     stylesheet it is, a file's second component included.
 *   - A size in px that the tree holds is recorded by name in one of two
 *     tables, each row with its reason, the way check-opacity.mjs freezes a
 *     fade: KEPT for the sizes that are in px on purpose, and DUE_TO_MOVE
 *     for those a repair has yet to reach, which holds no row once that
 *     repair is done. A count may only go down, and staleness fails in both
 *     directions, so a repair edits this file in the same commit.
 *
 * What it deliberately cannot see:
 *   - A size that arrives from elsewhere: `font-size: var(--x)` under a name
 *     that does not say font size, a Sass variable, a mixin's argument, a
 *     function's result, a unit joined on by interpolation (`#{$n}px`), and
 *     Sass's nested `font: { size: 18px }`.
 *   - Material's `icon-size` tokens. Some size a glyph's font with its box
 *     (`--mat-icon-button-icon-size`) and the rest a box alone, so the name
 *     does not say which. Nor its system tokens, whose names end in a bare
 *     `size` (`--mat-sys-body-large-size`).
 *   - A glyph Material sizes in px in its own stylesheets: a chip's remove
 *     at 18px, a stepper's step glyph at 16px, an expansion panel's
 *     indicator and a sort header's arrow. A glyph no rule sizes takes the
 *     icon font's base (`%material-icon-base`), which is in rem and which
 *     this gate holds there.
 *   - A size set from TypeScript: `element.style.fontSize`, which
 *     FitTextDirective writes in px from the size it measures; a host
 *     binding; `[ngStyle]`, or a `[style.font-size]` bound to anything but
 *     one quoted literal; a class named in code and not in a template.
 *   - Text that is not CSS text: a chart's labels, which Chart.js draws on a
 *     canvas at a size in px, and an SVG `font-size` attribute, in the
 *     drawing's own units.
 *   - Tailwind's own scale: `tailwind.config.js` is outside `src`, and a
 *     `fontSize` in px there would ship under a named utility.
 *   - A `template:` that is not a string literal: a constant, or the strings
 *     of a concatenation after its first.
 *   - A spec's host template: `.spec.ts` files are not read.
 *
 * Reference documentation lives in docs/accessibility.md.
 */

import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, sep } from 'node:path';

const SOURCE_ROOT = 'src';
const DOC = 'docs/accessibility.md';
const SKIP_DIRS = new Set(['node_modules', 'dist', '.angular', 'coverage']);

/**
 * The px sizes that stay, by file and by rule, each with its reason: the
 * six large glyphs #570 lists, each a standalone illustration above its
 * words and not a glyph beside them, whose fixed size costs a reader little. A rule is keyed as ruleOf() gives it. Counts may
 * only go down: a px size under any other rule fails, and a row whose rule
 * holds fewer, or none, fails until this table is edited to match.
 */
const KEPT = {
  'src/app/features/auth/app-lock/app-lock.component.scss': {
    '.lock-icon': { hits: 1, reason: "the lock screen's 48px padlock, an illustration above its title" },
  },
  'src/app/features/ai/import/import-wizard/import-wizard.component.scss': {
    '.ai-icon': { hits: 1, reason: "the wizard's 48px glyph while a file is read, an illustration above its title" },
    '.success-icon': {
      hits: 1,
      reason: "the wizard's 72px tick when a read has finished, an illustration above its title",
    },
    '.error-icon': {
      hits: 1,
      reason: "the wizard's 72px mark when a read failed or found nothing, an illustration above its message",
    },
  },
  'src/app/features/ai/import/file-dropzone/file-dropzone.component.scss': {
    '.upload-icon': { hits: 1, reason: "the import upload area's 40px glyph, an illustration above its title" },
  },
  'src/app/features/data/data-management/data-management.component.scss': {
    '.import-dropzone mat-icon': {
      hits: 1,
      reason: "the data import upload area's 40px glyph, an illustration above its prompt",
    },
  },
};

/**
 * Sizes in px that are due to move to the type scale and have not moved
 * yet, recorded so that a gate can stand before its repair is finished. It
 * holds no row: the sixteen glyphs beside words that #570 found were
 * recorded here when the gate landed, each took a step of the scale or a
 * rem, and the commit that converted a rule deleted its row, as the ratchet
 * asks (a rule with no px size left makes its row stale). A later repair
 * too large for one commit is staged the same way: one row a rule, each
 * deleted by the commit that converts it, and no row for a size that is new.
 */
const DUE_TO_MOVE = {};

/** A row of either table: a positive integer hit count and a non-empty reason. */
export function allowedRowValid(row) {
  return (
    Number.isInteger(row.hits) &&
    row.hits > 0 &&
    typeof row.reason === 'string' &&
    row.reason.length > 0
  );
}

/** Every row of a table, whatever its file and rule. */
export function rowsOf(table) {
  return Object.values(table).flatMap((rules) => Object.values(rules));
}

/** Each `file rule` that two tables both record. */
export function sharedRules(one, other) {
  return Object.keys(one).flatMap((file) =>
    Object.keys(one[file])
      .filter((rule) => other[file]?.[rule] !== undefined)
      .map((rule) => `${file} ${rule}`)
  );
}

/** Tables joined into one, file by file, so two may each record a rule of the same file. */
export function joined(...tables) {
  const out = {};
  for (const table of tables) {
    for (const [file, rules] of Object.entries(table)) out[file] = { ...out[file], ...rules };
  }
  return out;
}

/** Every recorded row, KEPT and DUE_TO_MOVE joined: the table the ratchet reads. */
const ALLOWED = joined(KEPT, DUE_TO_MOVE);

/**
 * How many sizes the two tables record, as the scanner's first line says it.
 * A table with no row reads `none`, which is how DUE_TO_MOVE stands between
 * one staged repair and the next.
 */
export function recordedSummary(kept, due) {
  const count = (table) => rowsOf(table).reduce((sum, row) => sum + row.hits, 0);
  const staying = count(kept);
  const moving = count(due);
  return (
    `${staying + moving} recorded: ${staying} that stay, ` +
    `${moving === 0 ? 'none' : moving} due to move to the type scale`
  );
}

/**
 * An unquoted `url(…)` that closes on its own line, read from where a `url`
 * starts. Its `//` (`url(http://…)`, `url(//cdn…)`) would open a line comment
 * that blanks the `)` with it; statements() would then wait for that paren to
 * close and read the rest of the file as one statement.
 */
const UNQUOTED_URL = /\burl\([^)'"\n]*\)/iy;

/**
 * Blanks comments while preserving every byte offset, so a line number taken
 * from the masked text still points at the real line, and a brace inside a
 * comment cannot open or close a block. In code, and only there, it also
 * steps past an unquoted `url(…)` to its `)`, so the address's `//` opens no
 * comment, and blanks the address, so an escaped paren in it
 * (`url(a\(b.png)`) leaves statements() waiting on no paren. A `url(` inside
 * a comment is comment: the comment still ends where it closes, and a `)`
 * past that end is never reached for, so a declaration between the two is
 * read. One pass decides both, so neither can blank the other's end.
 * `blankAddress: false` steps past the address the same way and keeps its
 * bytes: scanStylesheet() cuts what it reports from that mask, at the offsets
 * it read in this one, so a finding shows the address the source holds.
 * (Copied from check-opacity.mjs, as every helper down to resolvedSelectors() is:
 * each gate script stays runnable on its own.)
 */
export function maskComments(source, { blankAddress = true } = {}) {
  const out = source.split('');
  let i = 0;
  let state = 'code';
  while (i < source.length) {
    const c = source[i];
    const next = source[i + 1];
    if (state === 'code') {
      if (c === '/' && next === '*') { state = 'block'; out[i] = out[i + 1] = ' '; i += 2; continue; }
      if (c === '/' && next === '/') { state = 'line'; out[i] = out[i + 1] = ' '; i += 2; continue; }
      if (c === 'u' || c === 'U') {
        UNQUOTED_URL.lastIndex = i;
        const url = UNQUOTED_URL.exec(source);
        if (url !== null) {
          const close = i + url[0].length - 1;
          if (blankAddress) for (let k = i + 4; k < close; k += 1) out[k] = ' ';
          i = close + 1;
          continue;
        }
      }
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

/** `<!-- -->` blanked the same way. (Copied from check-opacity.mjs.) */
export function maskHtmlComments(source) {
  const out = source.split('');
  let i = 0;
  let inComment = false;
  while (i < source.length) {
    if (!inComment && source.startsWith('<!--', i)) {
      inComment = true;
      for (let k = i; k < i + 4; k += 1) out[k] = ' ';
      i += 4;
      continue;
    }
    if (inComment && source.startsWith('-->', i)) {
      inComment = false;
      for (let k = i; k < i + 3; k += 1) out[k] = ' ';
      i += 3;
      continue;
    }
    if (inComment && source[i] !== '\n') out[i] = ' ';
    i += 1;
  }
  return out.join('');
}

const REGEX_KEYWORDS = new Set([
  'return', 'typeof', 'instanceof', 'in', 'of', 'new', 'delete', 'void', 'throw', 'case', 'do',
  'else', 'yield', 'await',
]);

/**
 * TypeScript, lexed far enough to know what is a string: comments blanked
 * with offsets kept, and the [start, end) of every top-level string literal's
 * contents. Unlike maskComments it knows a regex literal — `/['"]/` would
 * otherwise open a string, and the comment after it would read as code — and
 * a template literal's `${…}`, whose own strings belong to the template.
 * A slash whose pattern would run past the end of its line is read as a
 * division, since a regex literal never spans a line.
 * (Copied from check-opacity.mjs.)
 */
export function lexTs(source) {
  const out = source.split('');
  const strings = [];
  let i = 0;

  const blank = (from, to) => {
    for (let k = from; k < to; k += 1) if (out[k] !== '\n') out[k] = ' ';
  };

  const regexAllowed = () => {
    let k = i - 1;
    while (k >= 0 && /\s/.test(out[k])) k -= 1;
    if (k < 0) return true;
    if (/[\w$]/.test(out[k])) {
      let s = k;
      while (s > 0 && /[\w$]/.test(out[s - 1])) s -= 1;
      return REGEX_KEYWORDS.has(out.slice(s, k + 1).join(''));
    }
    return !/[)\]'"`]/.test(out[k]);
  };

  const readQuoted = (quote, record) => {
    const start = i + 1;
    i += 1;
    while (i < source.length && source[i] !== quote && source[i] !== '\n') i += source[i] === '\\' ? 2 : 1;
    if (record) strings.push([start, Math.min(i, source.length)]);
    if (source[i] === quote) i += 1;
  };

  const readRegex = () => {
    const start = i;
    let inClass = false;
    i += 1;
    while (i < source.length) {
      const c = source[i];
      if (c === '\n') { i = start + 1; return; }
      if (c === '\\') { i += 2; continue; }
      if (c === '[') inClass = true;
      else if (c === ']') inClass = false;
      else if (c === '/' && !inClass) {
        i += 1;
        while (/[a-z]/i.test(source[i] ?? '')) i += 1;
        return;
      }
      i += 1;
    }
  };

  function readTemplate(record) {
    const start = i + 1;
    i += 1;
    while (i < source.length && source[i] !== '`') {
      if (source[i] === '\\') { i += 2; continue; }
      if (source[i] === '$' && source[i + 1] === '{') { i += 2; readCode(true, false); continue; }
      i += 1;
    }
    if (record) strings.push([start, Math.min(i, source.length)]);
    i += 1;
  }

  function readCode(untilBrace, record) {
    let depth = 0;
    while (i < source.length) {
      const c = source[i];
      const next = source[i + 1];
      if (c === '/' && next === '/') {
        const s = i;
        while (i < source.length && source[i] !== '\n') i += 1;
        blank(s, i);
        continue;
      }
      if (c === '/' && next === '*') {
        const s = i;
        const e = source.indexOf('*/', i + 2);
        i = e === -1 ? source.length : e + 2;
        blank(s, i);
        continue;
      }
      if (c === "'" || c === '"') { readQuoted(c, record); continue; }
      if (c === '`') { readTemplate(record); continue; }
      if (c === '/' && regexAllowed()) { readRegex(); continue; }
      if (untilBrace) {
        if (c === '{') depth += 1;
        else if (c === '}') {
          if (depth === 0) { i += 1; return; }
          depth -= 1;
        }
      }
      i += 1;
    }
  }

  readCode(false, true);
  return { masked: out.join(''), strings };
}

/** The 1-based line of each offset, from a table of line starts. (Copied from check-opacity.mjs.) */
function lineIndex(text) {
  const starts = [0];
  for (let i = 0; i < text.length; i += 1) if (text[i] === '\n') starts.push(i + 1);
  return (offset) => {
    let lo = 0;
    let hi = starts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (starts[mid] <= offset) lo = mid;
      else hi = mid - 1;
    }
    return lo + 1;
  };
}

/** The index just past the `)` that closes the `(` at `open`, quotes respected. (Copied from check-opacity.mjs.) */
function closeParen(text, open) {
  let depth = 0;
  for (let i = open; i < text.length; i += 1) {
    const c = text[i];
    if (c === '"' || c === "'") {
      const end = text.indexOf(c, i + 1);
      if (end === -1) return text.length;
      i = end;
    } else if (c === '(') depth += 1;
    else if (c === ')') {
      depth -= 1;
      if (depth === 0) return i + 1;
    }
  }
  return text.length;
}

/**
 * A stylesheet cut into statements: each prelude (ending in `{`) and each
 * declaration or at-statement (ending in `;` or `}`), with the block it sits
 * in. `#{…}` interpolation and parentheses do not cut. (Copied from
 * check-opacity.mjs.)
 */
function statements(masked) {
  const out = [];
  const stack = [0];
  let nextBlock = 1;
  let start = 0;
  let paren = 0;
  const push = (end, terminator) => {
    const raw = masked.slice(start, end);
    const text = raw.trim();
    if (text) {
      out.push({ start: start + (raw.length - raw.trimStart().length), text, block: stack.at(-1), terminator, opens: terminator === '{' ? nextBlock : null });
    }
  };
  for (let i = 0; i < masked.length; i += 1) {
    const c = masked[i];
    if (c === '"' || c === "'") {
      const end = masked.indexOf(c, i + 1);
      i = end === -1 ? masked.length : end;
    } else if (c === '#' && masked[i + 1] === '{') {
      const end = masked.indexOf('}', i);
      i = end === -1 ? masked.length : end;
    } else if (c === '(') paren += 1;
    else if (c === ')') paren = Math.max(0, paren - 1);
    else if (paren === 0 && c === '{') {
      push(i, '{');
      stack.push(nextBlock);
      nextBlock += 1;
      start = i + 1;
    } else if (paren === 0 && (c === ';' || c === '}')) {
      push(i, c);
      if (c === '}' && stack.length > 1) stack.pop();
      start = i + 1;
    }
  }
  push(masked.length, '');
  return out;
}

/**
 * The start of every string that is a component's `styles:` value, on its
 * own or in an array: `styles: \`…\`` or `styles: [\`…\`, '…']`. (Copied from
 * check-opacity.mjs.)
 */
function styleStrings(masked, strings) {
  const starts = new Set();
  for (const match of masked.matchAll(/(?<![\w$.])styles\s*:\s*(\[\s*)?/g)) {
    let quoteAt = match.index + match[0].length;
    for (const [start, end] of strings) {
      if (start <= quoteAt) continue;
      if (start !== quoteAt + 1) break;
      starts.add(start);
      const next = match[1] === undefined ? null : /^\s*,\s*/.exec(masked.slice(end + 1));
      if (next === null) break;
      quoteAt = end + 1 + next[0].length;
    }
  }
  return starts;
}

/**
 * Every `template:` string in a component file's `.ts` source, in backticks
 * or quotes, wherever the key stands: each `@Component` the file declares,
 * or any other object in it. Each comes with the number of lines before it,
 * so a line found in the template plus `offset` is the line in the file. It
 * reads the strings the way inlineStylesOf does, through lexTs, so a
 * `template:` in a comment is not read. A `${…}` substitution is kept: the
 * template reader reads class names, and a class a substitution picks is
 * still one. (Copied from check-opacity.mjs.)
 */
export function inlineTemplatesOf(source) {
  if (!/\btemplate\s*:/.test(source)) return [];
  const { masked, strings } = lexTs(source);
  const opens = new Set();
  for (const match of masked.matchAll(/(?<![\w$.])template\s*:\s*/g)) opens.add(match.index + match[0].length + 1);
  const lineAt = lineIndex(source);
  return strings
    .filter(([start]) => opens.has(start))
    .map(([start, end]) => ({ source: source.slice(start, end), offset: lineAt(start) - 1 }));
}

/**
 * A component's inline `styles:` strings, each with the number of lines
 * before it, so a line found in the CSS plus `offset` is the line in the
 * file. A `${…}` substitution is code, not CSS, and is blanked. (Copied from
 * check-opacity.mjs.)
 */
export function inlineStylesOf(source) {
  if (!/\bstyles\s*:/.test(source)) return [];
  const { masked, strings } = lexTs(source);
  const starts = styleStrings(masked, strings);
  const lineAt = lineIndex(source);
  return strings
    .filter(([start]) => starts.has(start))
    .map(([start, end]) => ({
      source: source.slice(start, end).replace(/\$\{[^}]*\}/g, (code) => ' '.repeat(code.length)),
      offset: lineAt(start) - 1,
    }));
}

/** `prelude` split at its top-level commas: `:is(.a, .b)` stays one selector. (Copied from check-opacity.mjs.) */
function selectorList(prelude) {
  const parts = [];
  let depth = 0;
  let from = 0;
  for (let i = 0; i < prelude.length; i += 1) {
    const c = prelude[i];
    if (c === '(' || c === '[') depth += 1;
    else if (c === ')' || c === ']') depth = Math.max(0, depth - 1);
    else if (c === ',' && depth === 0) {
      parts.push(prelude.slice(from, i));
      from = i + 1;
    }
  }
  parts.push(prelude.slice(from));
  return parts;
}

/**
 * The full selectors a chain of preludes, outermost first, stands for, the
 * way Sass and CSS nesting resolve them: each `&` is the parent selector, and
 * a selector with no `&` sits under its parent, as a descendant or after its
 * own leading `>`, `+` or `~`. At-rules (`@media`, `@supports`, `@include`)
 * add no selector. (Copied from check-opacity.mjs.)
 */
export function resolvedSelectors(preludes) {
  let resolved = [''];
  for (const prelude of preludes) {
    if (prelude.startsWith('@')) continue;
    resolved = resolved.flatMap((parent) =>
      selectorList(prelude).map((selector) => {
        const own = selector.trim();
        if (parent === '') return own;
        return own.includes('&') ? own.replaceAll('&', parent) : `${parent} ${own}`;
      })
    );
  }
  return resolved;
}

/** The functions whose arguments are lengths the browser adds up, and `var()`, whose fallback is one. */
const CSS_MATH = new Set(['calc', 'min', 'max', 'clamp', 'var']);

/**
 * A length above zero would be in an absolute unit: px, and pt, pc, in, cm,
 * mm and Q, each a fixed multiple of it. A unit that ends a name
 * (`--size-18px`) is not one; a sign before the number is (`+ -2px`).
 */
const ABSOLUTE_LENGTH = /(?<![\w.#$%])(?<![\w)\]-]-)(\d+(?:\.\d*)?|\.\d+)(?:px|pt|pc|in|cm|mm|q)(?![\w%-])/gi;

/**
 * A value cut down to what can be read: strings and `#{…}` interpolation
 * blanked, and every call that is not CSS math blanked with its arguments,
 * since `rem(18px)` and `math.div(18px, 16px) * 1rem` hold a px and give a
 * rem. Bare parentheses and the arguments of `calc()`, `min()`, `max()`,
 * `clamp()` and `var()` stay.
 */
function readable(value) {
  const text = value.replace(/(["'])(?:\\.|(?!\1)[^\\])*\1/g, ' ').replace(/#\{[^}]*\}/g, ' ');
  const call = /([\w.$-]*)\(/g;
  let out = '';
  let from = 0;
  let match;
  while ((match = call.exec(text)) !== null) {
    if (match[1] === '' || CSS_MATH.has(match[1].toLowerCase())) continue;
    const close = closeParen(text, match.index + match[0].length - 1);
    out += `${text.slice(from, match.index)} `;
    from = close;
    call.lastIndex = close;
  }
  return out + text.slice(from);
}

/** `text` up to its first `/` outside parentheses: a `font` shorthand's size, without its line height. */
function beforeSlash(text) {
  let depth = 0;
  for (let i = 0; i < text.length; i += 1) {
    const c = text[i];
    if (c === '(') depth += 1;
    else if (c === ')') depth = Math.max(0, depth - 1);
    else if (c === '/' && depth === 0) return text.slice(0, i);
  }
  return text;
}

/** The first absolute length above zero in a value already cut down by readable(), or null. */
function absoluteIn(read) {
  ABSOLUTE_LENGTH.lastIndex = 0;
  let match;
  while ((match = ABSOLUTE_LENGTH.exec(read)) !== null) {
    if (Number(match[1]) > 0) return match[0];
  }
  return null;
}

/**
 * The first absolute length above zero a value holds, as written (`18px`,
 * `12pt`), or null: a term of a `calc()`, a bound of a `clamp()` and a
 * `var()`'s fallback count, `0px` does not.
 */
export function absoluteSize(value) {
  return absoluteIn(readable(value));
}

/**
 * A custom property whose name says it is a font size: it holds the words
 * `font-size` (`--card-font-size`, `--font-size-sm`), ends in `text-size`,
 * the way Material names every label's and title's (`--mat-chip-label-text-size`),
 * or is a step of this app's type scale, `--text-xs` to `--text-9xl`.
 */
const SIZE_TOKEN = /^--(?:.*[-_])?font-size(?:[-_].*)?$|^--(?:.*-)?text-size$|^--text-(?:xs|sm|base|lg|xl|[2-9]xl)$/i;

/**
 * The absolute length a declaration sets a font size to, or null when it
 * sets none: `font-size`, the `font` shorthand up to its `/`, and a custom
 * property whose name says it is a font size. No other property is read,
 * `line-height` and `letter-spacing` among them.
 */
export function fixedSizeOf(property, value) {
  const name = property.toLowerCase();
  if (name === 'font-size' || SIZE_TOKEN.test(name)) return absoluteSize(value);
  if (name === 'font') return absoluteIn(beforeSlash(readable(value)));
  return null;
}

/** An at-rule that names what its block is, where a selector would: a mixin or an animation's frames. */
const NAMING = /^@(?:-[a-z]+-)?(?:keyframes|mixin)\b/i;

/**
 * The key a declaration under these preludes, outermost first, is recorded
 * by: its resolved selectors, after the `@mixin` or `@keyframes` that holds
 * them. `@media`, `@include` and the other at-rules add nothing, so a row
 * outlives a moved line and a changed breakpoint.
 */
export function ruleOf(preludes) {
  const named = preludes.filter((prelude) => NAMING.test(prelude));
  const selectors = resolvedSelectors(preludes).filter((selector) => selector !== '');
  return [...named, selectors.join(', ')].filter((part) => part !== '').join(' ') || '(top level)';
}

/** Tailwind's arbitrary font size with its variants: `text-[18px]`, `md:!text-[length:18px]`. */
const SIZE_UTILITY = /(?<![\w-])(?:[\w-]+:)*!?text-\[([^\]\s]+)\]/g;

/** Tailwind's arbitrary property with its variants: `[font-size:18px]`, `[font:14px_Roboto]`. */
const ARBITRARY_PROPERTY = /(?<![\w-])(?:[\w-]+:)*!?\[([\w-]+):([^\]\s]+)\]/g;

/**
 * Every Tailwind utility in `text` that sets a font size in an absolute
 * unit, in the order written. A type hint (`length:`) is dropped before the
 * value is read, and a colour holds no length to find.
 */
function utilitySizes(text) {
  const found = [];
  for (const match of text.matchAll(SIZE_UTILITY)) {
    const value = match[1].replace(/^[a-z-]+:/, '').replaceAll('_', ' ');
    if (absoluteSize(value) !== null) found.push({ index: match.index, text: match[0] });
  }
  for (const match of text.matchAll(ARBITRARY_PROPERTY)) {
    if (fixedSizeOf(match[1], match[2].replaceAll('_', ' ')) === null) continue;
    found.push({ index: match.index, text: match[0] });
  }
  return found.sort((a, b) => a.index - b.index);
}

/**
 * Every entry of an `@include`'s argument maps whose key says it is a font
 * size and whose value is in an absolute unit. Material's override mixins
 * take the tokens a custom property would set, without their prefix:
 * `@include mat.button-overrides((filled-label-text-size: 12px))`. A value
 * runs to the next comma or to the end of its map. A `$name:` is a mixin's
 * own argument, not a token, and is not read.
 */
function mapSizes(text) {
  const sizes = [];
  const key = /(?<![\w$.-])([\w-]+)\s*:/g;
  let match;
  while ((match = key.exec(text)) !== null) {
    if (!SIZE_TOKEN.test(`--${match[1]}`)) continue;
    let depth = 0;
    let end = key.lastIndex;
    for (; end < text.length; end += 1) {
      const c = text[end];
      if (c === '(') depth += 1;
      else if (c === ')' && depth === 0) break;
      else if (c === ')') depth -= 1;
      else if (c === ',' && depth === 0) break;
    }
    const value = text.slice(key.lastIndex, end).trim().replace(/\s+/g, ' ');
    if (absoluteSize(value) !== null) sizes.push(`${match[1]}: ${value}`);
  }
  return sizes;
}

/**
 * Every font size a stylesheet sets in an absolute unit: a declaration
 * fixedSizeOf() reads one in, an `@apply` of such a utility, or such a
 * token in an `@include`'s map. Each hit carries the rule it is recorded by.
 * What is read comes from the mask that blanks an unquoted `url(…)`'s
 * address; what is reported, the statement and the preludes its rule is
 * keyed from, is cut at the same offsets from the mask that keeps it.
 */
export function scanStylesheet(source) {
  const masked = maskComments(source);
  const shown = maskComments(source, { blankAddress: false });
  const written = (statement) => shown.slice(statement.start, statement.start + statement.text.length).replace(/\s+/g, ' ');
  const lineAt = lineIndex(masked);
  const parent = new Map();
  const prelude = new Map();
  const hits = [];

  for (const statement of statements(masked)) {
    if (statement.terminator === '{') {
      parent.set(statement.opens, statement.block);
      prelude.set(statement.opens, written(statement));
      continue;
    }
    const sizes = [];
    if (statement.text.startsWith('@apply')) {
      sizes.push(...utilitySizes(statement.text).map((hit) => hit.text));
    } else if (statement.text.startsWith('@include')) {
      sizes.push(...mapSizes(statement.text));
    } else {
      const declaration = /^([\w-]+)\s*:([\s\S]*)$/.exec(statement.text);
      if (declaration !== null && fixedSizeOf(declaration[1], declaration[2]) !== null) {
        sizes.push(written(statement));
      }
    }
    if (sizes.length === 0) continue;

    const chain = [];
    for (let block = statement.block; block !== 0; block = parent.get(block)) chain.unshift(prelude.get(block));
    for (const text of sizes) hits.push({ line: lineAt(statement.start), text, rule: ruleOf(chain) });
  }
  return hits;
}

/** A static `style` attribute, in double or single quotes. `[style]` and `ngStyle` are bindings, not this. */
const STYLE_ATTRIBUTE = /(?<![\w.[-])style\s*=\s*(?:"([^"]*)"|'([^']*)')/gi;

/** A `<style>` element's contents, which Angular lifts out of a template into the component's styles. */
const STYLE_ELEMENT = /<style\b[^>]*>([\s\S]*?)<\/style\s*>/gi;

/** A style binding whose unit suffix is absolute: `[style.font-size.px]`, `[style.fontSize.pt]`. */
const STYLE_UNIT_BINDING = /\[style\.(?:font-size|fontSize)\.(?:px|pt|pc|in|cm|mm|q)\]/gi;

/** A style binding to one quoted literal: `[style.font-size]="'18px'"`. */
const STYLE_LITERAL_BINDING = /\[style\.(?:font-size|fontSize)\]\s*=\s*(?:"\s*'([^'"]*)'\s*"|'\s*"([^'"]*)"\s*')/gi;

/**
 * Every font size a template sets in an absolute unit, at its line plus
 * `offset` (the lines before an inline template in its `.ts` file): a
 * Tailwind utility, a static `style` attribute's declaration, a style
 * binding in px or to a px literal, and a `<style>` element, read as the
 * stylesheet it is and by no other reader. A hit that is no stylesheet's is
 * recorded by its own text.
 */
export function scanTemplate(source, offset = 0) {
  const masked = maskHtmlComments(source);
  const lineAt = lineIndex(masked);
  const found = [];
  const own = (index, text) => found.push({ index, line: lineAt(index) + offset, text, rule: text });

  const markup = masked.replace(STYLE_ELEMENT, (element) => element.replace(/[^\n]/g, ' '));
  for (const hit of utilitySizes(markup)) own(hit.index, hit.text);
  for (const match of markup.matchAll(STYLE_ATTRIBUTE)) {
    for (const part of (match[1] ?? match[2]).split(';')) {
      const declaration = /^\s*([\w-]+)\s*:([\s\S]*)$/.exec(part);
      if (declaration !== null && fixedSizeOf(declaration[1], declaration[2]) !== null) {
        own(match.index, part.trim().replace(/\s+/g, ' '));
      }
    }
  }
  for (const match of markup.matchAll(STYLE_UNIT_BINDING)) own(match.index, match[0]);
  for (const match of markup.matchAll(STYLE_LITERAL_BINDING)) {
    if (absoluteSize(match[1] ?? match[2]) !== null) own(match.index, match[0].replace(/\s+/g, ' '));
  }
  for (const match of masked.matchAll(STYLE_ELEMENT)) {
    const start = match.index + match[0].indexOf('>') + 1;
    const before = lineAt(start) - 1 + offset;
    for (const hit of scanStylesheet(match[1])) found.push({ index: start, ...hit, line: hit.line + before });
  }
  return found
    .sort((a, b) => a.line - b.line || a.index - b.index)
    .map(({ line, text, rule }) => ({ line, text, rule }));
}

/**
 * The ratchet over a table of recorded rows, by file and by rule: a hit
 * under a rule with no row, or under one that holds more than its row says,
 * fails; a row whose rule holds fewer, or none, or whose file is clean or
 * gone, is stale and fails too.
 */
export function ratchet(byFile, allowed, exists = existsSync) {
  const findings = [];
  for (const [file, hits] of [...byFile.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    const rows = allowed[file] ?? {};
    const counts = new Map();
    for (const hit of hits) counts.set(hit.rule, (counts.get(hit.rule) ?? 0) + 1);
    for (const hit of hits) {
      const row = rows[hit.rule];
      if (row === undefined || counts.get(hit.rule) > row.hits) findings.push({ kind: 'px', file, ...hit });
    }
    for (const [rule, count] of counts) {
      const row = rows[rule];
      if (row === undefined || count >= row.hits) continue;
      findings.push({
        kind: 'stale',
        file,
        line: 1,
        text: `${count} px font size(s) left in ${rule} but ALLOWED still says ${row.hits}`,
      });
    }
  }
  for (const file of Object.keys(allowed).sort()) {
    const held = new Set((byFile.get(file) ?? []).map((hit) => hit.rule));
    for (const [rule, row] of Object.entries(allowed[file])) {
      if (held.has(rule)) continue;
      const state = !exists(file) ? 'the file is gone' : byFile.has(file) ? 'the rule holds none' : 'the file is clean';
      findings.push({ kind: 'stale', file, line: 1, text: `ALLOWED says ${row.hits} for ${rule} but ${state}` });
    }
  }
  return findings;
}

/** Whether a file is read: a stylesheet, a template, or a `.ts` that may hold inline ones. Specs are not. */
function readsFile(path) {
  return /\.(?:s?css|html)$/.test(path) || (path.endsWith('.ts') && !path.endsWith('.spec.ts'));
}

/**
 * One file's px font sizes, at their lines in the file and in line order,
 * with the stylesheets and templates it held. A component's inline
 * `template:` and `styles:` are read here, offset to the file's own lines.
 */
export function scanFile(path, source) {
  const scanned = { stylesheets: 0, templates: 0, hits: [] };
  if (!readsFile(path)) return scanned;
  if (/\.s?css$/.test(path)) {
    scanned.stylesheets += 1;
    scanned.hits.push(...scanStylesheet(source));
  } else if (path.endsWith('.html')) {
    scanned.templates += 1;
    scanned.hits.push(...scanTemplate(source));
  } else if (source.includes('@Component')) {
    for (const inline of inlineTemplatesOf(source)) {
      scanned.templates += 1;
      scanned.hits.push(...scanTemplate(inline.source, inline.offset));
    }
    for (const styles of inlineStylesOf(source)) {
      scanned.stylesheets += 1;
      scanned.hits.push(...scanStylesheet(styles.source).map((hit) => ({ ...hit, line: hit.line + styles.offset })));
    }
  }
  scanned.hits.sort((a, b) => a.line - b.line);
  return scanned;
}

function walk(dir, found = []) {
  for (const entry of readdirSync(dir)) {
    if (SKIP_DIRS.has(entry)) continue;
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) walk(path, found);
    else if (readsFile(entry)) found.push(path);
  }
  return found;
}

function posix(path) {
  return path.split(sep).join('/');
}

const ADVICE = {
  px:
    'set it in rem or em, or take a step of the type scale (var(--text-lg)), and give a glyph a 1em box: the ' +
    "root grows with the reader's text size and a px size does not",
  stale: 'the ratchet is stale — lower or remove the row in scripts/check-font-size.mjs',
};

function run() {
  const byFile = new Map();
  let stylesheets = 0;
  let templates = 0;

  for (const path of walk(SOURCE_ROOT)) {
    const scanned = scanFile(path, readFileSync(path, 'utf8'));
    stylesheets += scanned.stylesheets;
    templates += scanned.templates;
    if (scanned.hits.length > 0) byFile.set(posix(path), scanned.hits);
  }

  const findings = ratchet(byFile, ALLOWED);
  console.log(
    `Checked ${stylesheets} stylesheets and ${templates} templates, inline ones included, for font sizes ` +
      `set in px (${recordedSummary(KEPT, DUE_TO_MOVE)}).`
  );

  if (findings.length > 0) {
    console.error(`\n${findings.length} font size problem(s):\n`);
    for (const finding of findings) {
      const where = finding.rule && finding.rule !== finding.text ? `  in ${finding.rule}` : '';
      console.error(`  ${finding.file}:${finding.line}  ${finding.text}${where}`);
      console.error(`      ${ADVICE[finding.kind]}`);
    }
    console.error(
      `\nA size in px stays put when the reader's text size grows: Settings scales the root,\n` +
        `and only rem, em and the type-scale tokens follow it. Set the size in one of those;\n` +
        `a size that is in px on purpose takes a row in the script's KEPT table, with its\n` +
        `reason. Reference: ${DOC}.\n`
    );
    process.exit(1);
  }

  console.log('No font size set in px that is not recorded.');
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

  const css = (source) => scanStylesheet(source).map((hit) => hit.text);
  const keyed = (source) => scanStylesheet(source).map((hit) => `${hit.rule} | ${hit.text}`);
  const html = (source) => scanTemplate(source).map((hit) => hit.text);
  const findings = (byFile, allowed, exists = () => true) =>
    ratchet(new Map(Object.entries(byFile)), allowed, exists).map(
      (f) => `${f.kind} ${f.file}:${f.line} ${f.text}${f.rule && f.rule !== f.text ? ` in ${f.rule}` : ''}`
    );
  const size = (line, rule = '.a') => ({ line, text: 'font-size: 18px', rule });
  const utility = (line) => ({ line, text: 'text-[18px]', rule: 'text-[18px]' });
  const ROW = { hits: 1, reason: 'a standalone illustration' };

  check('a px font size in a rule', css('.a { font-size: 18px; }'), ['font-size: 18px']);
  check('a fractional px size', css('.a { font-size: 13.5px; }'), ['font-size: 13.5px']);
  check('a px size with a leading dot', css('.a { font-size: .9px; }'), ['font-size: .9px']);
  check('an important px size', css('.a { font-size: 18px !important; }'), ['font-size: 18px !important']);
  check("a px size as the block's last declaration, with no semicolon", css('.a { font-size: 18px }'), [
    'font-size: 18px',
  ]);
  check('a px size wrapped across lines', css('.a {\n  font-size:\n    18px;\n}'), ['font-size: 18px']);
  check('a px size in capitals', css('.a { FONT-SIZE: 18PX; }'), ['FONT-SIZE: 18PX']);
  check(
    'a px size in a nested rule, keyed by its resolved selector',
    keyed('.card {\n  .title {\n    mat-icon { font-size: 18px; }\n  }\n}'),
    ['.card .title mat-icon | font-size: 18px']
  );
  check('a px size under a nested &', keyed('.chip {\n  &.kind mat-icon { font-size: 16px; }\n}'), [
    '.chip.kind mat-icon | font-size: 16px',
  ]);
  check('a px size under a suffixed &', keyed('.card {\n  &-icon { font-size: 16px; }\n}'), [
    '.card-icon | font-size: 16px',
  ]);
  check(
    'a px size inside @media, keyed without it',
    keyed('@media (max-width: 600px) {\n  .a { font-size: 14px; }\n}'),
    ['.a | font-size: 14px']
  );
  check(
    'a px size in a rule and in the @media nested in it, under one key',
    keyed('.a {\n  font-size: 18px;\n  @media (min-width: 600px) { font-size: 20px; }\n}'),
    ['.a | font-size: 18px', '.a | font-size: 20px']
  );
  check(
    'a px size under a selector list',
    keyed('.remove mat-icon,\n.country mat-icon { font-size: 16px; }'),
    ['.remove mat-icon, .country mat-icon | font-size: 16px']
  );
  check('a px size in a placeholder selector', keyed('%icon-base { font-size: 24px; }'), [
    '%icon-base | font-size: 24px',
  ]);
  check('a px size in a mixin with no selector', keyed('@mixin glyph {\n  font-size: 18px;\n}'), [
    '@mixin glyph | font-size: 18px',
  ]);
  check('a px size in a keyframe', keyed('@keyframes grow { to { font-size: 20px; } }'), [
    '@keyframes grow to | font-size: 20px',
  ]);
  check('the font shorthand', css('.a { font: 14px Roboto, sans-serif; }'), ['font: 14px Roboto, sans-serif']);
  check(
    'the font shorthand past a style, a weight and a line height',
    css('.a { font: italic 700 14px/1.5 "Roboto", sans-serif; }'),
    ['font: italic 700 14px/1.5 "Roboto", sans-serif']
  );
  check('a px term in calc()', css('.a { font-size: calc(1rem + 2px); }'), ['font-size: calc(1rem + 2px)']);
  check('a negative px term in calc()', css('.a { font-size: calc(1rem + -2px); }'), [
    'font-size: calc(1rem + -2px)',
  ]);
  check('a px floor in clamp()', css('.a { font-size: clamp(14px, 2vw, 1.5rem); }'), [
    'font-size: clamp(14px, 2vw, 1.5rem)',
  ]);
  check('a px bound in max()', css('.a { font-size: max(16px, 1em); }'), ['font-size: max(16px, 1em)']);
  check('a px fallback in var()', css('.a { font-size: var(--size, 18px); }'), ['font-size: var(--size, 18px)']);
  check(
    'every other absolute unit',
    css(
      '.a { font-size: 12pt; }\n.b { font-size: 1pc; }\n.c { font-size: .2in; }\n.d { font-size: 1cm; }\n' +
        '.e { font-size: 4mm; }\n.f { font-size: 16Q; }'
    ),
    ['font-size: 12pt', 'font-size: 1pc', 'font-size: .2in', 'font-size: 1cm', 'font-size: 4mm', 'font-size: 16Q']
  );
  check('a custom property whose name ends in font-size', css('.a { --card-font-size: 18px; }'), [
    '--card-font-size: 18px',
  ]);
  check('a custom property whose name starts with font-size', css(':root { --font-size-sm: 14px; }'), [
    '--font-size-sm: 14px',
  ]);
  check(
    "one of Material's text-size tokens",
    css('.a { --mat-button-outlined-label-text-size: 12px; }'),
    ['--mat-button-outlined-label-text-size: 12px']
  );
  check('a step of the type scale', css(':root { --text-lg: 18px; --text-2xl: 24px; }'), [
    '--text-lg: 18px',
    '--text-2xl: 24px',
  ]);
  check('an arbitrary px size in an @apply', css('.a { @apply font-medium text-[18px]; }'), ['text-[18px]']);
  check('an arbitrary property in an @apply', css('.a { @apply [font-size:18px]; }'), ['[font-size:18px]']);
  check(
    "a text-size token in an override mixin's map",
    keyed(
      '.a {\n  @include mat.button-overrides((\n    filled-label-text-size: 12px,\n    filled-label-text-color: red,\n  ));\n}'
    ),
    ['.a | filled-label-text-size: 12px']
  );
  check(
    "a text-size token in an override map, past another entry's call",
    css(
      '.a { @include mat.button-overrides((filled-ripple-color: color-mix(in srgb, red 12%, transparent), ' +
        'filled-label-text-size: calc(var(--text-sm) + 2px))); }'
    ),
    ['filled-label-text-size: calc(var(--text-sm) + 2px)']
  );

  check('a rem size', css('.a { font-size: 1.125rem; }'), []);
  check('an em size', css('.a { font-size: 1.25em; }'), []);
  check('a percentage', css('.a { font-size: 120%; }'), []);
  check('a step of the type scale, taken', css('.a { font-size: var(--text-lg); }'), []);
  check('calc() over rem', css('.a { font-size: calc(1rem * 1.375); }'), []);
  check('calc() over a token and em', css('.a { font-size: calc(var(--text-lg) + 0.25em); }'), []);
  check('clamp() over rem and vw', css('.a { font-size: clamp(1rem, 2vw, 1.5rem); }'), []);
  check('inherit', css('.a { font-size: inherit; }'), []);
  check(
    'a keyword size',
    css('.a { font-size: larger; }\n.b { font-size: medium; }\n.c { font-size: unset; }'),
    []
  );
  check('a zero size', css('.a { font-size: 0; }'), []);
  check('a zero size in px', css('.a { font-size: 0px; }'), []);
  check('font: inherit', css('.a { font: inherit; }'), []);
  check('a font shorthand in rem', css('.a { font: 700 1rem/1.2 var(--font-sans); }'), []);
  check('a px line height in the font shorthand', css('.a { font: 1rem/20px Roboto; }'), []);
  check('a px line height', css('.a { line-height: 20px; }'), []);
  check('a px letter spacing', css('.a { letter-spacing: 0.5px; }'), []);
  check(
    'a px box beside a rem size',
    css('.a { font-size: 1.125rem; width: 18px; height: 18px; border: 1px solid; }'),
    []
  );
  check(
    'font-size-adjust and the other font longhands',
    css('.a { font-size-adjust: 0.5; font-weight: 500; font-family: "Px 12px", sans-serif; }'),
    []
  );
  check('a px length in a string', css('.a::after { content: "font-size: 18px"; }'), []);
  check('a font-size transition', css('.a { transition: font-size 0.2s; will-change: font-size; }'), []);
  check('a commented-out px size', css('// .a { font-size: 18px; }'), []);
  check('a block-commented px size', css('/* .a { font-size: 18px; } */'), []);
  check(
    'a custom property that is a box',
    css('.a { --mat-icon-button-state-layer-size: 40px; --mat-icon-button-touch-target-size: 40px; --gap: 8px; }'),
    []
  );
  check(
    "Material's icon-size tokens are not read",
    css('.a { --mat-icon-button-icon-size: 20px; --mat-menu-item-icon-size: 20px; }'),
    []
  );
  check(
    'a custom property named like a scale step that is none',
    css('.a { --text-indent: 4px; --text-muted: #666; }'),
    []
  );
  check(
    'a font-size token set in rem or from the scale',
    css('.a { --card-font-size: 1.125rem; --mat-chip-label-text-size: var(--text-sm); --text-lg: 1.125rem; }'),
    []
  );
  check('font-size: var() is not read', css('.a { --glyph: 18px; font-size: var(--glyph); }'), []);
  check(
    'a Sass variable is not read, by name or by use',
    css('$glyph-font-size: 18px;\n.a { font-size: $glyph-font-size; }'),
    []
  );
  check(
    'a Sass function over px is not read',
    css('.a { font-size: rem(18px); }\n.b { font-size: math.div(18px, 16px) * 1rem; }'),
    []
  );
  check('an interpolated unit is not read', css('.a { font-size: #{$n}px; }'), []);
  check('a nested font property is not read', css('.a { font: { size: 18px; family: Roboto; } }'), []);
  check('a rem size in an @apply', css('.a { @apply text-lg text-[1.125rem]; }'), []);
  check(
    'an override map with no px size',
    css('.a { @include mat.button-overrides((filled-label-text-size: var(--text-sm), state-layer-size: 40px)); }'),
    []
  );
  check(
    "a mixin's own argument is not read",
    css('.a { @include glyph($font-size: 18px); }\n.b { @include glyph(18px); }'),
    []
  );

  check('an arbitrary px size', html('<mat-icon class="text-[18px]">home</mat-icon>'), ['text-[18px]']);
  check(
    'an arbitrary px size behind a breakpoint, made important',
    html('<p class="md:!text-[18px]">x</p>'),
    ['md:!text-[18px]']
  );
  check('an arbitrary px size with its type hint', html('<p class="text-[length:18px]">x</p>'), [
    'text-[length:18px]',
  ]);
  check('an arbitrary px size before a line-height modifier', html('<p class="text-[18px]/6">x</p>'), [
    'text-[18px]',
  ]);
  check('an arbitrary size in another absolute unit', html('<p class="text-[12pt]">x</p>'), ['text-[12pt]']);
  check('a class binding', html('<p [class.text-[18px]]="big">x</p>'), ['text-[18px]']);
  check('an ngClass key', html('<p [ngClass]="{ \'text-[18px]\': big }">x</p>'), ['text-[18px]']);
  check('an arbitrary font-size property', html('<p class="[font-size:18px]">x</p>'), ['[font-size:18px]']);
  check('an arbitrary font shorthand', html('<p class="[font:14px_Roboto]">x</p>'), ['[font:14px_Roboto]']);
  check('a static style attribute', html('<span style="color: red; font-size: 18px">x</span>'), [
    'font-size: 18px',
  ]);
  check('a static style attribute in single quotes', html("<span style='font: 14px Roboto'>x</span>"), [
    'font: 14px Roboto',
  ]);
  check('a style binding in px', html('<span [style.font-size.px]="size()">x</span>'), ['[style.font-size.px]']);
  check('a camel-cased style binding in px', html('<span [style.fontSize.px]="size()">x</span>'), [
    '[style.fontSize.px]',
  ]);
  check('a style binding to a px literal', html('<span [style.font-size]="\'18px\'">x</span>'), [
    '[style.font-size]="\'18px\'"',
  ]);
  check(
    'a style element, read as a stylesheet at its line',
    scanTemplate('<div>\n<style>\n  .a { font-size: 18px; }\n</style>\n</div>').map(
      (hit) => `${hit.line} ${hit.rule} | ${hit.text}`
    ),
    ['3 .a | font-size: 18px']
  );

  check(
    'an @apply in a style element, read once and as its stylesheet reads it',
    scanTemplate('<style>.a { @apply text-[18px]; }</style>').map((hit) => `${hit.rule} | ${hit.text}`),
    ['.a | text-[18px]']
  );

  check('a named size utility', html('<p class="text-sm md:text-lg">x</p>'), []);
  check('an arbitrary rem size', html('<p class="text-[1.125rem]">x</p>'), []);
  check('an arbitrary size from the scale', html('<p class="text-[length:var(--text-lg)]">x</p>'), []);
  check('an arbitrary colour', html('<p class="text-[#333] text-[color:var(--text-muted)]">x</p>'), []);
  check('a px line-height modifier on a named size', html('<p class="text-lg/[20px]">x</p>'), []);
  check(
    'px utilities that are not the size',
    html('<p class="leading-[20px] tracking-[0.5px] w-[18px] h-[18px] p-[2px]">x</p>'),
    []
  );
  check(
    'an arbitrary property that is not the size',
    html('<p class="[line-height:20px] [width:18px]">x</p>'),
    []
  );
  check('a commented-out class', html('<!-- <p class="text-[18px]">x</p> -->'), []);
  check(
    'a static style attribute with no size',
    html('<div style="padding: 20px; line-height: 20px; font-family: sans-serif;">x</div>'),
    []
  );
  check(
    'a style binding in rem or em',
    html('<span [style.font-size.rem]="1.25" [style.font-size.em]="1">x</span>'),
    []
  );
  check(
    'a px style binding that is not the size',
    html('<span [style.width.px]="18" [style.line-height.px]="20">x</span>'),
    []
  );
  check('a style binding to an expression is not read', html('<span [style.font-size]="size()">x</span>'), []);
  check('an ngStyle object is not read', html('<span [ngStyle]="{ \'font-size\': \'18px\' }">x</span>'), []);
  check('an SVG font-size attribute is not read', html('<text font-size="12">x</text>'), []);

  const file = (path, source) => {
    const scanned = scanFile(path, source);
    return [scanned.stylesheets, scanned.templates, scanned.hits.map((hit) => `${hit.line} ${hit.rule} | ${hit.text}`)];
  };
  const styled =
    "@Component({\n  selector: 'app-y',\n  styles: [`\n    .a { font-size: 18px; }\n    .b { font-size: 1rem; }\n  `],\n})\nclass Y {}\n";
  check('an inline style px size, at its line in the file', file('y.component.ts', styled), [
    1,
    0,
    ['4 .a | font-size: 18px'],
  ]);
  const templated =
    "@Component({\n  selector: 'app-x',\n  template: `\n    <p class=\"text-[18px]\">x</p>\n  `,\n})\nclass X {}\n";
  check('an inline template px size, at its line in the file', file('x.component.ts', templated), [
    0,
    1,
    ['4 text-[18px] | text-[18px]'],
  ]);
  check(
    "a component's inline px sizes, in line order",
    file(
      'z.component.ts',
      '@Component({\n  styles: `.a { font-size: 18px; }`,\n  template: `<p class="text-[18px]">x</p>`,\n})\n'
    ),
    [1, 1, ['2 .a | font-size: 18px', '3 text-[18px] | text-[18px]']]
  );
  check(
    'a quoted inline template px size',
    file(
      'q.component.ts',
      "@Component({\n  selector: 'app-q',\n  template: '<span class=\"text-[18px]\">x</span>',\n})\nclass Q {}\n"
    ),
    [0, 1, ['3 text-[18px] | text-[18px]']]
  );
  check(
    "a second component's inline styles",
    file(
      'two.component.ts',
      '@Component({\n  styles: `.a { font-size: 1rem; }`,\n})\nclass A {}\n\n@Component({\n  styles: `.b { font-size: 18px; }`,\n})\nclass B {}\n'
    ),
    [2, 0, ['7 .b | font-size: 18px']]
  );
  check(
    'a styles: in a comment is not read',
    file('c.component.ts', "// styles: `.a { font-size: 18px; }`\n@Component({ templateUrl: './c.html' })\nclass C {}\n"),
    [0, 0, []]
  );
  check("a spec's inline styles are not read", file('y.component.spec.ts', styled), [0, 0, []]);
  check(
    'a .ts file with no @Component is not read',
    file('y.fixture.ts', 'export const fixture = {\n  styles: `.a { font-size: 18px; }`,\n};\n'),
    [0, 0, []]
  );
  check('a .scss file is a stylesheet', file('a.scss', '.a {\n  font-size: 18px;\n}'), [
    1,
    0,
    ['2 .a | font-size: 18px'],
  ]);
  check('a .css file is a stylesheet', file('a.css', '.a { font-size: 18px; }'), [1, 0, ['1 .a | font-size: 18px']]);
  check('an .html file is a template', file('a.html', '<p class="text-[18px]">x</p>'), [
    0,
    1,
    ['1 text-[18px] | text-[18px]'],
  ]);
  check('a file of another kind is not read', file('a.json', '{ "font-size": "18px" }'), [0, 0, []]);

  check(
    'line numbers survive masking',
    scanStylesheet('/* a\n */\n.a {\n  font-size: 18px;\n}').map((hit) => hit.line),
    [4]
  );
  check(
    "an unquoted url()'s // does not hide the rest of the file",
    scanStylesheet('.a { background: url(http://x.test/a.png); }\n.b { font-size: 18px; }').map(
      (hit) => `${hit.line} ${hit.text}`
    ),
    ['2 font-size: 18px']
  );
  check(
    'nor does an upper-case URL(',
    scanStylesheet('.a { background: URL(//cdn.x.test/a.png); font-size: 17px; }\n.b { font-size: 18px; }').map(
      (hit) => `${hit.line} ${hit.text}`
    ),
    ['1 font-size: 17px', '2 font-size: 18px']
  );
  check(
    "a quoted url's // was never a comment, and a ) in its address ends nothing",
    scanStylesheet(
      '.a { background: url("//x.test/a(1).png"); font-size: 17px; }\n.b { font-size: 1rem; } // was font-size: 18px\n.c { font-size: 19px; }'
    ).map((hit) => `${hit.line} ${hit.text}`),
    ['1 font-size: 17px', '3 font-size: 19px']
  );
  check(
    "the statement a hit reports and the rule it is recorded by keep an unquoted url()'s address, their comments still blanked",
    scanStylesheet(
      '@mixin glyph($src: url(//x.test/g.svg)) { /* was url(//y.test/g.svg) */\n  .a { font: 14px url(//x.test/f.woff) /* url(//z.test) */ ; }\n}'
    ).map((hit) => `${hit.line} ${hit.rule} | ${hit.text}`),
    ['2 @mixin glyph($src: url(//x.test/g.svg)) .a | font: 14px url(//x.test/f.woff)']
  );
  check(
    'an address kept for the report is still no declaration and no comment',
    scanStylesheet('.a { background: url(/img/font-size:18px;x.png); }\n.b { background: url(//x.test/a.png); font-size: 18px; }').map(
      (hit) => `${hit.line} ${hit.text}`
    ),
    ['2 font-size: 18px']
  );
  check(
    'the mask that keeps an address blanks what the other blanks, the address aside',
    [maskComments('a url(//x/y) /* c */ b // d'), maskComments('a url(//x/y) /* c */ b // d', { blankAddress: false })],
    ['a url(     )         b     ', 'a url(//x/y)         b     ']
  );
  check(
    'a template hit reports its line',
    scanTemplate('<div>\n\n  <p class="text-[18px]">x</p>\n</div>').map((hit) => hit.line),
    [3]
  );
  check(
    'template hits come in line order, whatever wrote them',
    scanTemplate(
      '<p [style.font-size.px]="n">a</p>\n<p class="text-[18px]">b</p>\n<p style="font-size: 18px">c</p>'
    ).map((hit) => `${hit.line} ${hit.text}`),
    ['1 [style.font-size.px]', '2 text-[18px]', '3 font-size: 18px']
  );

  check('a px length reads as itself', absoluteSize('18px'), '18px');
  check('!important does not hide it', absoluteSize('18px !important'), '18px');
  check('rem reads null', absoluteSize('1.125rem'), null);
  check('zero px reads null', absoluteSize('0px'), null);
  check('a px inside a name reads null', absoluteSize('var(--size-18px)'), null);
  check('a px in a function that is not CSS math reads null', absoluteSize('rem(18px)'), null);
  check('the font shorthand gives its size', fixedSizeOf('font', 'italic 14px/1.5 Roboto'), '14px');
  check('the font shorthand stops at its slash', fixedSizeOf('font', '1rem/20px Roboto'), null);
  check('line-height sets no font size', fixedSizeOf('line-height', '20px'), null);
  check(
    'a rule is keyed past @media and @include',
    ruleOf(['.card', '@include mobile', '&:hover .icon', '@media (min-width: 600px)']),
    '.card:hover .icon'
  );
  check('a declaration under no selector is keyed by its mixin', ruleOf(['@mixin glyph']), '@mixin glyph');
  check('a declaration outside every block', ruleOf([]), '(top level)');

  check('an unrecorded px size fails', findings({ 'a.scss': [size(3)] }, {}), ['px a.scss:3 font-size: 18px in .a']);
  check('a recorded px size at its count passes', findings({ 'a.scss': [size(3)] }, { 'a.scss': { '.a': ROW } }), []);
  check(
    'a px size over its recorded count names every hit',
    findings({ 'a.scss': [size(3), size(9)] }, { 'a.scss': { '.a': ROW } }),
    ['px a.scss:3 font-size: 18px in .a', 'px a.scss:9 font-size: 18px in .a']
  );
  check(
    'a row covers its own rule only',
    findings({ 'a.scss': [size(3), size(9, '.b')] }, { 'a.scss': { '.a': ROW } }),
    ['px a.scss:9 font-size: 18px in .b']
  );
  check(
    'a row covers its own file only',
    findings({ 'a.scss': [size(3)], 'b.scss': [size(5)] }, { 'a.scss': { '.a': ROW } }),
    ['px b.scss:5 font-size: 18px in .a']
  );
  check(
    'a row whose count dropped is stale',
    findings({ 'a.scss': [size(3)] }, { 'a.scss': { '.a': { hits: 2, reason: 'x' } } }),
    ['stale a.scss:1 1 px font size(s) left in .a but ALLOWED still says 2']
  );
  check(
    'a row whose rule holds none is stale, beside a rule that still does',
    findings({ 'a.scss': [size(3, '.b')] }, { 'a.scss': { '.a': ROW, '.b': ROW } }),
    ['stale a.scss:1 ALLOWED says 1 for .a but the rule holds none']
  );
  check('a row whose file is clean is stale', findings({}, { 'a.scss': { '.a': ROW } }), [
    'stale a.scss:1 ALLOWED says 1 for .a but the file is clean',
  ]);
  check('a row whose file is gone is stale', findings({}, { 'a.scss': { '.a': ROW } }, () => false), [
    'stale a.scss:1 ALLOWED says 1 for .a but the file is gone',
  ]);
  check('an unrecorded utility names itself once', findings({ 'a.html': [utility(2)] }, {}), [
    'px a.html:2 text-[18px]',
  ]);
  check(
    'a recorded utility, keyed by its own text, passes',
    findings({ 'a.html': [utility(2)] }, { 'a.html': { 'text-[18px]': ROW } }),
    []
  );

  check('a valid allowed row', allowedRowValid({ hits: 1, reason: 'a standalone illustration' }), true);
  check('an allowed row with zero hits', allowedRowValid({ hits: 0, reason: 'a standalone illustration' }), false);
  check('an allowed row with a fractional count', allowedRowValid({ hits: 1.5, reason: 'x' }), false);
  check('an allowed row missing a reason', allowedRowValid({ hits: 1 }), false);
  check('an allowed row with an empty reason', allowedRowValid({ hits: 1, reason: '' }), false);
  check('every row that stays carries a reason', rowsOf(KEPT).every(allowedRowValid), true);
  check(
    "the icon font's base in px fails against the recorded rows",
    findings(
      { 'src/theme/_fonts.scss': [{ line: 87, text: 'font-size: 24px', rule: '%material-icon-base' }] },
      ALLOWED
    ).filter((finding) => finding.startsWith('px ')),
    ['px src/theme/_fonts.scss:87 font-size: 24px in %material-icon-base']
  );
  check('every row due to move carries a reason', rowsOf(DUE_TO_MOVE).every(allowedRowValid), true);
  check('no rule stands in both groups', sharedRules(KEPT, DUE_TO_MOVE), []);
  check(
    'a rule in both groups is named',
    sharedRules({ 'a.scss': { '.a': ROW } }, { 'a.scss': { '.a': ROW, '.b': ROW } }),
    ['a.scss .a']
  );
  check(
    'two groups that share a file keep both rules',
    joined({ 'a.scss': { '.a': ROW } }, { 'a.scss': { '.b': ROW }, 'b.scss': { '.c': ROW } }),
    { 'a.scss': { '.a': ROW, '.b': ROW }, 'b.scss': { '.c': ROW } }
  );
  check(
    'the summary counts each group by its hits',
    recordedSummary({ 'a.scss': { '.a': { ...ROW, hits: 2 } } }, { 'a.scss': { '.b': ROW }, 'b.scss': { '.c': ROW } }),
    '4 recorded: 2 that stay, 2 due to move to the type scale'
  );
  check(
    'the summary of a group with no row says none',
    recordedSummary({ 'a.scss': { '.a': ROW } }, {}),
    '1 recorded: 1 that stay, none due to move to the type scale'
  );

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
  console.log(`check-font-size self-test: ${results.length} passed`);
}

if (process.argv.includes('--self-test')) {
  selfTest();
} else {
  run();
}
