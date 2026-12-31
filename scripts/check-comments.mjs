#!/usr/bin/env node
/**
 * Fails on a comment in the tree's code that is neither JSDoc nor a directive a tool reads.
 *
 * The rule, the reasons behind each call and where a reason is written instead are in
 * docs/code-comments.md. Code carries no line comment, no plain block comment, no template comment,
 * no `//` in a template's expression and no shell `#` comment. What stays:
 *
 *   - JSDoc: a `/**` block TypeScript attaches to a declaration (a function, class, method,
 *     constructor, property, accessor, variable, parameter, type, interface, enum or enum member,
 *     namespace, or a signature), at any depth, plus the first `/**` block standing before a file's
 *     first statement, its overview, whatever that statement is. TypeScript attaches a block to a
 *     `describe(` call or a loop too, so "attached" is checked against those declaration kinds: any
 *     other block above a statement is a comment, as is a second block before the first statement,
 *     and a second block above one declaration, since TypeScript reads only the last.
 *   - In Swift, a run of `///` lines standing directly above a declaration (attribute lines between
 *     them and it allowed).
 *   - The directives, a closed list: `eslint-disable…` with a `-- reason`, and `eslint-enable`, whose
 *     reason is the one its block's `eslint-disable` gave; `@ts-expect-error` with its reason; a
 *     `/// <reference … />` or `// @ts-check` before the first statement; a JavaScript `@type`
 *     block, on one line or several; the house markers `colors:allow(…)`, `colors:allow-start(…)`
 *     and `colors:allow-end`, and `direction:physical`, which colors:check and direction:check read
 *     wherever one stands in a comment, and so are found the way those gates find them, each but the
 *     end marker with its reason. A directive missing its reason is reported as `directive`. A
 *     shebang is not a comment.
 *
 * Which files: the paths `git ls-files --cached --others --exclude-standard` lists, never a directory
 * walk, so a gitignored file (the production environment the deploy hashes) is never read or
 * written. populationOf() keeps `src/**` (scripts, templates, stylesheets), `functions/src/**`,
 * `scripts/**`, the `.mjs` and `.js` tool scripts under `docs/` and nothing else there, the scripts
 * at the root (the configs), `public/share-target-sw.js`, the introduction's template, stylesheet
 * and script under `landing/`, the shell scripts, the security rules (`firestore.rules` and
 * `storage.rules`, whose reasons are in docs/rules-reasons.md) and the Swift sources but Capacitor's
 * generated package. Data and configuration formats and generated files stay out, each for the
 * reason the reference doc gives. The default mode also
 * reads the whole listing for a file of a kind a reader takes (a script, a template, a stylesheet,
 * a Swift, shell or rules file) that populationOf() does not reach and no LEFT_OUT entry leaves out with
 * its reason, and fails naming the top-level folder it stands in: a new folder of scripts is read
 * or refused, never passed over.
 *
 * How each is read, never by a pattern over raw text: TypeScript's own parse for `.ts`, `.js`, `.mjs`
 * and `.cjs`, where every comment is trivia before some token, so a `//` in a string, a template
 * literal or a pattern is never one; Angular's template parser, comment nodes collected, and each
 * binding, interpolation, handler and block expression it parsed read for the `//` comment Angular's
 * expression parser drops, by that parser's own rule, for `.html` and for the `template:` of a
 * `@Component` or of an `overrideComponent`, and the same rule for the value of each `[…]` and
 * `(…)` key in the `host:` of a `@Component` or `@Directive`; a lexer that knows strings, an unquoted `url()` and
 * `#{…}` for `.scss` and for those components' `styles:`; a lexer that knows Swift's strings, `"""`
 * blocks, raw strings, interpolation and nested block comments; a `#` reader for shell that knows
 * quotes, `$'…'` and its escapes, `${…}`, where a `#` is text, backquotes, where a comment ends at
 * the closing one, heredocs and the quoting of their delimiters, a `$'…'` one decoded as bash
 * decodes it, here-strings, and the shifts of arithmetic; a lexer that knows the two quotes of the
 * rules language and their escapes for the security rules, where a `/**` block is a comment as well.
 *
 * Modes:
 *   - With none, every refused comment as `path:line kind`, and exit 1 when there is one.
 *   - `--added <rev>`: only the branch's own comments: one touching a line added since
 *     `git merge-base <rev> HEAD`, the working tree included, whose text, each line trimmed, the
 *     file holds more often than its copy at the merge base did, read with `git show` (a renamed
 *     file's from the path the diff renames it from). So a comment the base already holds is old
 *     wherever the diff puts it, re-aligned beside new code, re-indented or beside code that
 *     changed, and a new or reworded text is the branch's. The text alone is compared, not the
 *     comment's kind or place, so one the branch deletes in one place and writes again elsewhere in
 *     the same file passes as moved, a line comment written again as a trailing one and one moved
 *     into the file's inline template or styles included; one moved into another file is that
 *     file's new comment. An untracked file in scope, or one the merge base does not hold, counts
 *     as wholly added. A line `rev` changed after the merge base is not the branch's, so it is
 *     never read as added.
 *   - `--report [paths]`: one JSON line per block of refused comments, with its file, line range,
 *     kind, text, the constraint words it holds, the declaration around it and the one below it.
 *   - `--to-jsdoc [paths]`: a `//` run standing directly above a module- or class-level declaration
 *     becomes that declaration's JSDoc, merged into one it has. A directive or house marker in the
 *     run stays a line comment directly above the declaration, under the JSDoc built; a run of
 *     directives alone is left as it is.
 *   - `--write [paths]`: deletes every refused comment but a directive missing its reason, by its
 *     range. A line holding nothing else goes whole, a trailing comment goes with the blanks before
 *     it, an inline one leaves a space only where two words would meet, and blank lines change only
 *     where something was deleted: two or more become one, and one left after an opener or before a
 *     closer goes.
 *   - `--prove <rev> [paths]`: the equalities below, each file against `git show <rev>:<path>`;
 *     with no paths, every file in scope that differs from `rev`.
 *   `--dry-run` makes `--write` and `--to-jsdoc` prove in memory and write nothing. `--root <dir>`
 *   reads and writes the same repository paths under another directory, a copy of the tree.
 *
 * The proof, which `--write` and `--to-jsdoc` run on every file before they write it, refusing the
 * write on any difference: a script prints the same through TypeScript's printer with comments
 * removed and parses with no syntax error, its inline templates and styles masked for that and
 * compared on their own, as a template and as a stylesheet; a template parses to the same tree, its
 * spans and each expression's source text left out, the parsed expression compared instead; a
 * stylesheet compiles to the same compressed CSS; a Swift, shell or rules file keeps the same code, line
 * for line, outside its comments and blank lines, and a shell file that `bash -n` parsed still
 * parses. A strip is also read again, and refused when the gate still finds a comment in it but a
 * directive kept for its reason; a second strip deletes only what that reading finds, so it has
 * nothing left to change.
 *
 * What it deliberately cannot see:
 *   - What a comment said. A reason that matters is moved out by reading it before a strip; the gate
 *     knows only where comments stand.
 *   - The files outside the scope: YAML, JSON, plists, `.strings`, generated sources.
 *   - A `<!--` in a string that is not a component's template or styles: it is text.
 *   - A `//` in a `host:` binding whose value is not a plain string in the decorator itself: one
 *     built with a substitution, kept in a constant, or under a decorator imported by another name.
 *     One that is found is reported, and --write refuses its file, since the string prints
 *     differently once cut: it is deleted by hand. Where the string holds an escape the finding
 *     stands at the value's first line, not the comment's own.
 *   - A file of a kind no reader takes: a folder of Python or Ruby scripts is not a folder the
 *     listing check knows to ask about.
 *   - A JSDoc block TypeScript leaves unattached, after a decorator or inside a one-line object
 *     literal: it is reported as a comment, which is what TypeScript makes of it as well.
 *   - A Swift, shell or rules literal its own lexer misreads. The line-for-line proof reads both versions
 *     with that same lexer, so text it took for a comment is blanked in one and gone from the
 *     other, and the two compare equal. The self-test's literal cases hold the lexers. The shell
 *     lexer still reads a `#` after a blank inside `$((…))` or `((…))` as a comment; `bash -n`,
 *     which shares no code with it, refuses the strip that cuts such a construct open. It does
 *     not look inside `"…"`, so a comment in a `$(…)` or backquotes standing in double quotes is
 *     not found, and it reads a `#` that a backslash and a newline join to the word before it as
 *     a comment. A `\u` or `\U` escape in a `$'…'` delimiter is decoded as bash 4.2 and later
 *     decode it; an older bash keeps the letters. The Swift compile catches only a strip that
 *     leaves code broken, not text cut from inside a string.
 *
 * `--self-test` runs every reader over embedded must-hit and must-not-hit fixtures, and the
 * evaluator and the check behind each mode: the strip and what refuses its write, every proof, the
 * JSDoc conversion and what refuses it, and --report's rows. Over a scratch repository in the OS
 * temp directory it runs --added; --write's own loop, with and without --dry-run, on a file it
 * refuses and one it takes; --prove's, with no paths and with paths, against `git show`; and,
 * from the listing git gives down to what is printed, written and returned, the loops of the
 * default mode (comments found, none found, a folder the scope does not name), of --report and
 * of --to-jsdoc with and without --dry-run. The command line's own parse and the exit code set
 * from a loop's answer are not run. comments:check chains it first.
 * As with the other gate scripts there is no .spec.ts: the self-test is the spec.
 */

import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, extname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ASTWithSource, Interpolation, parseTemplate } from '@angular/compiler';

const require = createRequire(import.meta.url);
const ts = require('typescript');

const DOC = 'docs/code-comments.md';

/** Extensions read as TypeScript or JavaScript. */
const SCRIPT_EXTENSIONS = new Set(['.ts', '.mts', '.cts', '.js', '.mjs', '.cjs']);

/** Extensions TypeScript parses as JavaScript, where a `@type` block is a type, not prose. */
const JS_EXTENSIONS = new Set(['.js', '.mjs', '.cjs']);

/** The Swift package Capacitor generates, whose files ask not to be edited. */
const GENERATED_SWIFT = 'ios/App/CapApp-SPM/';

/** The one script under public/ that the app serves as written. */
const SHARE_TARGET_WORKER = 'public/share-target-sw.js';

/**
 * The extensions of the tool scripts under docs/, the only files there the rule names: a closed
 * list, so a page there, such as the receipt fixtures a probe renders, is not read.
 */
const DOCS_TOOL_EXTENSIONS = new Set(['.mjs', '.js']);

/**
 * The reader a repository path is read with, 'ts', 'html', 'scss', 'swift', 'shell' or 'rules', or
 * null when the rule does not reach it. In: `src/**` (scripts, templates, stylesheets), `functions/src/**`,
 * `scripts/**`, the `.mjs` and `.js` tool scripts under `docs/` and nothing else there, the scripts
 * at the root, `public/share-target-sw.js`, the template, stylesheet and script under `landing/`,
 * every shell script, every security rules file and every Swift source but the generated package.
 */
export function populationOf(path) {
  const extension = extname(path);
  if (extension === '.swift') return path.startsWith(GENERATED_SWIFT) ? null : 'swift';
  if (extension === '.sh') return 'shell';
  if (extension === '.rules') return 'rules';
  const script = SCRIPT_EXTENSIONS.has(extension);
  if (path === SHARE_TARGET_WORKER) return 'ts';
  if (path.startsWith('src/')) {
    if (script) return 'ts';
    if (extension === '.html') return 'html';
    if (extension === '.scss') return 'scss';
    return null;
  }
  if (path.startsWith('landing/')) {
    if (script) return 'ts';
    if (extension === '.html') return 'html';
    if (extension === '.css') return 'scss';
    return null;
  }
  if (path.startsWith('functions/src/') || path.startsWith('scripts/')) return script ? 'ts' : null;
  if (path.startsWith('docs/')) return DOCS_TOOL_EXTENSIONS.has(extension) ? 'ts' : null;
  if (!path.includes('/')) return script ? 'ts' : null;
  return null;
}

/** Every extension one of the readers takes, wherever populationOf() takes it. */
const READ_EXTENSIONS = new Set([...SCRIPT_EXTENSIONS, '.html', '.scss', '.swift', '.sh', '.rules']);

/**
 * The files of a kind the readers take that the rule leaves unread on purpose: each entry a path
 * prefix, the extensions left out under it, and the reason. A file of such a kind that
 * populationOf() does not reach and no entry covers fails the default mode.
 */
export const LEFT_OUT = [
  {
    under: 'docs/',
    extensions: new Set(['.html']),
    reason: 'a page under docs/ is a document a probe or an audit renders, not code; only the tool scripts there are read',
  },
  {
    under: GENERATED_SWIFT,
    extensions: new Set(['.swift']),
    reason: 'Capacitor writes the package again on every sync, and its files ask not to be edited',
  },
];

/**
 * The listed paths of a kind the readers take that the rule neither reads nor leaves out by a
 * LEFT_OUT entry, grouped by the top-level folder each stands in (`the root` for a path with no
 * folder), folders and paths in order. A new folder of scripts lands here until populationOf()
 * names it, and so does a script in a part of a known folder the rule does not reach, such as one
 * under `functions/` outside `functions/src/`.
 */
export function unreadFolders(paths) {
  const folders = new Map();
  for (const path of paths) {
    const extension = extname(path);
    if (!READ_EXTENSIONS.has(extension) || populationOf(path)) continue;
    if (LEFT_OUT.some(entry => path.startsWith(entry.under) && entry.extensions.has(extension))) continue;
    const slash = path.indexOf('/');
    const folder = slash === -1 ? 'the root' : path.slice(0, slash + 1);
    folders.set(folder, [...(folders.get(folder) ?? []), path]);
  }
  return [...folders].sort(([a], [b]) => (a < b ? -1 : 1)).map(([folder, held]) => ({ folder, paths: [...new Set(held)].sort() }));
}

/** What the default mode prints for each folder unreadFolders() found. */
function unreadMessage(unread) {
  if (unread.length === 0) return [];
  return [
    ...unread.map(({ folder, paths }) => `comments:check: ${folder} holds ${counted(paths.length, 'file')} of a kind the rule reads that its scope does not name: ${paths.slice(0, 3).join(', ')}${paths.length > 3 ? ', …' : ''}.`),
    `Name the folder in populationOf() in scripts/check-comments.mjs, or leave the files out in LEFT_OUT there with the reason; see ${DOC}.`,
  ];
}

/** The offset each line of `text` starts at. */
function lineStarts(text) {
  const starts = [0];
  for (let at = text.indexOf('\n'); at !== -1; at = text.indexOf('\n', at + 1)) starts.push(at + 1);
  return starts;
}

/** The 1-based line an offset falls on. */
function lineOf(starts, offset) {
  let low = 0;
  let high = starts.length - 1;
  while (low < high) {
    const middle = (low + high + 1) >> 1;
    if (starts[middle] <= offset) low = middle;
    else high = middle - 1;
  }
  return low + 1;
}

/** Whether code stands before a range on its first line, and after it on its last. */
function placement(text, range) {
  const lineStart = text.lastIndexOf('\n', range.start - 1) + 1;
  const newline = text.indexOf('\n', range.end);
  const lineEnd = newline === -1 ? text.length : newline;
  return {
    before: text.slice(lineStart, range.start).trim() !== '',
    after: text.slice(range.end, lineEnd).trim() !== '',
  };
}

/** `inline` with code after it on its line, `trailing` with code only before it, else `alone`. */
function placedKind(text, range, alone) {
  const { before, after } = placement(text, range);
  if (after) return 'inline';
  if (before) return 'trailing';
  return alone;
}

/** A comment as every mode reads it: its range, its lines, its text, and whether the rule keeps it. */
function record(text, starts, range, fields) {
  return {
    start: range.start,
    end: range.end,
    from: lineOf(starts, range.start),
    to: lineOf(starts, Math.max(range.start, range.end - 1)),
    style: range.style,
    text: text.slice(range.start, range.end),
    ...fields,
  };
}

/** A comment's text inside its delimiters. */
function innerOf(comment) {
  if (comment.startsWith('<!--')) return comment.slice(4, comment.endsWith('-->') ? -3 : undefined);
  if (comment.startsWith('/**') && comment.length >= 5) return comment.slice(3, comment.endsWith('*/') ? -2 : undefined);
  if (comment.startsWith('/*')) return comment.slice(2, comment.endsWith('*/') ? -2 : undefined);
  if (comment.startsWith('//')) return comment.slice(2);
  if (comment.startsWith('#')) return comment.slice(1);
  return comment;
}

/**
 * An ESLint directive: `ok` when it gives its reason after ` -- `, or is an `eslint-enable`, which
 * owes none of its own: it closes a block whose `eslint-disable` gave the reason.
 */
function eslintDirective(inner) {
  const match = /^eslint-(disable-next-line|disable-line|disable|enable)(?![\w-])/.exec(inner);
  if (!match) return null;
  return { ok: match[1] === 'enable' || /\s-{2,}\s+\S/.test(inner) };
}

/** check-colors.mjs's own MARKER, which it matches from where `colors:allow` stands on a line. */
const COLORS_MARKER = /colors:allow(?:-(start|end))?(?:\(([^)]*)\))?(.*)$/;

/**
 * A colors:check marker, found as colors:check finds one: the first `colors:allow` on each line of
 * the comment, wherever it stands on that line. `ok` when each is the end marker, or names its kind
 * and gives a reason on its own line, which is the only place colors:check reads the reason.
 */
function colorsDirective(inner) {
  let found = false;
  let ok = true;
  for (const line of inner.split('\n')) {
    const at = line.indexOf('colors:allow');
    if (at === -1) continue;
    found = true;
    const [, edge, kind = '', rest = ''] = COLORS_MARKER.exec(line.slice(at).replace(/\r$/, '')) ?? [];
    if (edge === 'end') continue;
    if (kind.trim() === '' || rest.replace(/\*\/.*$/, '').replace(/-->.*$/, '').trim() === '') ok = false;
  }
  return found ? { ok } : null;
}

/**
 * A direction:check marker, found as direction:check finds one: `direction:physical` anywhere in
 * the comment. `ok` when a reason follows it.
 */
function directionDirective(inner) {
  const at = inner.indexOf('direction:physical');
  if (at === -1) return null;
  return { ok: /\w/.test(inner.slice(at + 'direction:physical'.length)) };
}

/**
 * The directive a script's comment is, or null. `top` is whether it ends before the first
 * statement, the one place TypeScript reads a reference or `@ts-check`. A JavaScript `@type` block
 * is read by its lines, stars taken off, so one written over several lines is the same directive.
 */
function scriptDirective(comment, { js, top }) {
  if (/^\/\/\/\s*<reference\s[^>]*\/>\s*$/.test(comment)) return top ? { ok: true } : null;
  if (/^\/\/\s*@ts-check\s*$/.test(comment)) return top ? { ok: true } : null;
  const typeBlock = js && /^\/\*\*(?!\/)[\s\S]*\*\/$/.test(comment) && comment.length >= 5;
  if (typeBlock && /^@type\s*\{[\s\S]*\}$/.test(jsDocLines(comment).join(' '))) return { ok: true };
  const inner = innerOf(comment).trim();
  if (/^@ts-expect-error(?![\w-])/.test(inner)) return { ok: /^@ts-expect-error(?::\s*|\s+)\S/.test(inner) };
  return eslintDirective(inner) ?? colorsDirective(inner);
}

/** The directive a template's comment is, or null. */
function templateDirective(comment) {
  const inner = innerOf(comment).trim();
  return eslintDirective(inner) ?? colorsDirective(inner) ?? directionDirective(inner);
}

/** The directive a stylesheet's comment is, or null. */
function stylesheetDirective(comment) {
  const inner = innerOf(comment).trim();
  return colorsDirective(inner) ?? directionDirective(inner);
}

/** How TypeScript is asked to read a path. */
function scriptKind(path) {
  return JS_EXTENSIONS.has(extname(path)) ? ts.ScriptKind.JS : ts.ScriptKind.TS;
}

/** A script parsed with parent links, as every reader here needs it. */
function parseScript(path, text) {
  return ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true, scriptKind(path));
}

/** Every offset where `//` or `/*` starts: a superset of the comments, used to skip whole subtrees. */
function slashOffsets(text) {
  const offsets = [];
  for (let at = text.indexOf('/'); at !== -1; at = text.indexOf('/', at + 1)) {
    if (text[at + 1] === '/' || text[at + 1] === '*') offsets.push(at);
  }
  return offsets;
}

/** The comments in a stretch of trivia, which holds nothing but whitespace, comments and a shebang. */
function triviaComments(text, from, to, into) {
  let at = from;
  if (at === 0 && text.charCodeAt(0) === 0xfeff) at = 1;
  if (at <= 1 && text.startsWith('#!', at)) {
    const newline = text.indexOf('\n', at);
    at = newline === -1 ? to : newline;
  }
  while (at < to) {
    if (text[at] === '/' && text[at + 1] === '/') {
      const newline = text.indexOf('\n', at);
      const stop = newline === -1 || newline > to ? to : newline;
      into.push({ start: at, end: text[stop - 1] === '\r' ? stop - 1 : stop, style: 'line' });
      at = stop;
    } else if (text[at] === '/' && text[at + 1] === '*') {
      const close = text.indexOf('*/', at + 2);
      const stop = close === -1 ? to : close + 2;
      into.push({ start: at, end: stop, style: 'block' });
      at = stop;
    } else {
      at += 1;
    }
  }
}

/**
 * Every comment in a parsed script: the trivia before each token, read token by token, so one
 * between punctuation is found and one inside a literal never is. JSDoc nodes are skipped: their
 * text is the trivia of the token after them.
 */
function scriptRanges(text, sourceFile) {
  const candidates = slashOffsets(text);
  const found = [];
  if (candidates.length === 0) return found;
  const holds = (from, to) => {
    let low = 0;
    let high = candidates.length;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (candidates[middle] < from) low = middle + 1;
      else high = middle;
    }
    return low < candidates.length && candidates[low] < to;
  };
  const visit = node => {
    if (node.kind >= ts.SyntaxKind.FirstJSDocNode && node.kind <= ts.SyntaxKind.LastJSDocNode) return;
    if (!holds(node.pos, node.end)) return;
    const children = node.getChildren(sourceFile);
    if (children.length > 0) {
      for (const child of children) visit(child);
      return;
    }
    if (node.end <= node.pos) return;
    triviaComments(text, node.pos, Math.min(node.getStart(sourceFile), node.end), found);
  };
  visit(sourceFile);
  return found;
}

/** The node kinds whose JSDoc is documentation: C1's declarations and the signatures they hold. */
const DOC_HOSTS = new Set([
  ts.SyntaxKind.FunctionDeclaration,
  ts.SyntaxKind.ClassDeclaration,
  ts.SyntaxKind.ClassExpression,
  ts.SyntaxKind.MethodDeclaration,
  ts.SyntaxKind.MethodSignature,
  ts.SyntaxKind.Constructor,
  ts.SyntaxKind.GetAccessor,
  ts.SyntaxKind.SetAccessor,
  ts.SyntaxKind.PropertyDeclaration,
  ts.SyntaxKind.PropertySignature,
  ts.SyntaxKind.PropertyAssignment,
  ts.SyntaxKind.ShorthandPropertyAssignment,
  ts.SyntaxKind.VariableStatement,
  ts.SyntaxKind.VariableDeclaration,
  ts.SyntaxKind.Parameter,
  ts.SyntaxKind.TypeParameter,
  ts.SyntaxKind.InterfaceDeclaration,
  ts.SyntaxKind.TypeAliasDeclaration,
  ts.SyntaxKind.EnumDeclaration,
  ts.SyntaxKind.EnumMember,
  ts.SyntaxKind.ModuleDeclaration,
  ts.SyntaxKind.CallSignature,
  ts.SyntaxKind.ConstructSignature,
  ts.SyntaxKind.IndexSignature,
]);

/** The start of every JSDoc block TypeScript's public API attaches to a declaration of DOC_HOSTS. */
function attachedDocs(sourceFile) {
  const starts = new Set();
  const visit = node => {
    if (DOC_HOSTS.has(node.kind)) {
      for (const doc of ts.getJSDocCommentsAndTags(node)) if (ts.isJSDoc(doc)) starts.add(doc.pos);
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  return starts;
}

/** A property's name as written, when it is an identifier or a string. */
function propertyName(node) {
  const { name } = node;
  return name && (ts.isIdentifier(name) || ts.isStringLiteral(name)) ? name.text : undefined;
}

/** Whether an object literal is the argument of a decorator written `@name({…})`. */
function decorates(object, name) {
  const call = object.parent;
  return (
    Boolean(call) &&
    ts.isCallExpression(call) &&
    call.arguments[0] === object &&
    ts.isIdentifier(call.expression) &&
    call.expression.text === name &&
    Boolean(call.parent) &&
    ts.isDecorator(call.parent)
  );
}

/**
 * Whether an object literal is Angular component metadata: the argument of a `@Component`
 * decorator, or the `set` or `add` of an `overrideComponent` call.
 */
function isComponentMetadata(object) {
  const call = object.parent;
  if (decorates(object, 'Component')) return true;
  if (!call || !ts.isPropertyAssignment(call) || !['set', 'add'].includes(propertyName(call))) return false;
  const options = call.parent;
  const override = options?.parent;
  return (
    ts.isObjectLiteralExpression(options) &&
    Boolean(override) &&
    ts.isCallExpression(override) &&
    override.arguments[1] === options &&
    ts.isPropertyAccessExpression(override.expression) &&
    override.expression.name.text === 'overrideComponent'
  );
}

/**
 * The inline `template:` and `styles:` literals of a script's component metadata, each with the
 * offsets of its content, that content as written (`raw`, what offsets point into) and as the
 * string's value (`cooked`, what Angular reads). A literal with a substitution is not read.
 */
function inlineLiterals(sourceFile) {
  const found = [];
  const take = (node, lang) => {
    if (!ts.isStringLiteral(node) && !ts.isNoSubstitutionTemplateLiteral(node)) return;
    const contentStart = node.getStart(sourceFile) + 1;
    const contentEnd = node.end - 1;
    found.push({ lang, contentStart, contentEnd, raw: sourceFile.text.slice(contentStart, contentEnd), cooked: node.text });
  };
  const visit = node => {
    if (ts.isObjectLiteralExpression(node) && isComponentMetadata(node)) {
      for (const property of node.properties) {
        if (!ts.isPropertyAssignment(property)) continue;
        const name = propertyName(property);
        if (name === 'template') take(property.initializer, 'html');
        if (name === 'styles') {
          const value = property.initializer;
          if (ts.isArrayLiteralExpression(value)) value.elements.forEach(element => take(element, 'scss'));
          else take(value, 'scss');
        }
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  return found.sort((a, b) => a.contentStart - b.contentStart);
}

/**
 * The `//` comments Angular's expression parser drops from the `host:` bindings and listeners of a
 * script's component and directive metadata, as ranges of the file's text. Only a key written
 * `[…]` or `(…)` binds an expression; any other is an attribute, whose value is text. The value is
 * read as the string it is, by the rule a template's expression is read by. Where the value holds
 * no escape its comment is the range from the `//` to the last character before the closing quote;
 * where it holds one, the offsets of the string and of its source differ, and the whole value is
 * the range. A value with a substitution is not read.
 */
function hostExpressionRanges(sourceFile) {
  const found = [];
  const take = node => {
    if (!ts.isStringLiteral(node) && !ts.isNoSubstitutionTemplateLiteral(node)) return;
    const [from, to] = expressionComments(node.text, false);
    if (from === undefined) return;
    const contentStart = node.getStart(sourceFile) + 1;
    const contentEnd = node.end - 1;
    const plain = sourceFile.text.slice(contentStart, contentEnd) === node.text;
    found.push(plain ? { start: contentStart + from, end: contentStart + to, style: 'expression' } : { start: contentStart, end: contentEnd, style: 'expression' });
  };
  const visit = node => {
    if (ts.isObjectLiteralExpression(node) && (isComponentMetadata(node) || decorates(node, 'Directive'))) {
      for (const property of node.properties) {
        if (!ts.isPropertyAssignment(property) || propertyName(property) !== 'host' || !ts.isObjectLiteralExpression(property.initializer)) continue;
        for (const binding of property.initializer.properties) {
          if (ts.isPropertyAssignment(binding) && /^[[(]/.test(propertyName(binding) ?? '')) take(binding.initializer);
        }
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  return found;
}

/** A script's own comments, classified: JSDoc and the overview kept, directives kept with reasons. */
function classifyScript(path, text, sourceFile, starts) {
  const js = JS_EXTENSIONS.has(extname(path));
  const attached = attachedDocs(sourceFile);
  const first = sourceFile.statements[0];
  const head = first ? first.getStart(sourceFile) : text.length;
  let overviewSeen = false;
  return scriptRanges(text, sourceFile).map(range => {
    const comment = text.slice(range.start, range.end);
    const docLike = range.style === 'block' && /^\/\*\*(?!\/)/.test(comment);
    const top = range.end <= head;
    if (docLike && top && !overviewSeen) {
      overviewSeen = true;
      return record(text, starts, range, { lang: 'ts', allowed: 'overview' });
    }
    if (docLike && attached.has(range.start)) return record(text, starts, range, { lang: 'ts', allowed: 'jsdoc' });
    const directive = scriptDirective(comment, { js, top });
    if (directive?.ok) return record(text, starts, range, { lang: 'ts', allowed: 'directive' });
    let kind = 'directive';
    if (!directive) kind = docLike ? 'jsdoc' : placedKind(text, range, range.style === 'line' ? 'line' : 'block');
    return record(text, starts, range, { lang: 'ts', allowed: false, kind });
  });
}

/** The characters Angular's expression parser reads as opening and closing a string. */
const EXPRESSION_QUOTES = new Set(["'", '"', '`']);

/**
 * Where Angular's expression parser starts a comment in an expression, or -1: the first `//`
 * outside quotes, by the rule of `Parser._commentStart` in @angular/compiler. The parser reads the
 * expression only up to it, so the rest is a comment however it reads.
 */
function expressionCommentStart(input) {
  let quote = null;
  for (let at = 0; at < input.length - 1; at += 1) {
    const c = input[at];
    if (c === '/' && input[at + 1] === '/' && quote === null) return at;
    if (quote === c) quote = null;
    else if (quote === null && EXPRESSION_QUOTES.has(c)) quote = c;
  }
  return -1;
}

/**
 * Where an interpolation whose expression starts at `start` closes, or -1, by the rule of
 * `Parser._getInterpolationEndIndex`: the first `}}` outside quotes, or once a comment has started,
 * the first `}}` at all.
 */
function interpolationEnd(input, start) {
  let quote = null;
  let escapes = 0;
  for (let at = start; at < input.length; at += 1) {
    const c = input[at];
    if (EXPRESSION_QUOTES.has(c) && (quote === null || quote === c) && escapes % 2 === 0) quote = quote === null ? c : null;
    else if (quote === null && input.startsWith('}}', at)) return at;
    else if (quote === null && input.startsWith('//', at)) return input.indexOf('}}', at);
    escapes = c === '\\' ? escapes + 1 : 0;
  }
  return -1;
}

/**
 * The comments Angular drops from an expression's source, as offsets into that source, each from its
 * `//` to the last character before the expression's end: the end of the source, or for an
 * interpolation the `}}` of each `{{ … }}` in it, as `Parser.splitInterpolation` cuts them.
 */
function expressionComments(source, interpolated) {
  const found = [];
  const take = (from, to) => {
    const at = expressionCommentStart(source.slice(from, to));
    if (at === -1) return;
    let end = to;
    while (end > from + at + 2 && /\s/.test(source[end - 1])) end -= 1;
    found.push(from + at, end);
  };
  if (!interpolated) take(0, source.length);
  for (let open = interpolated ? source.indexOf('{{') : -1; open !== -1; ) {
    const close = interpolationEnd(source, open + 2);
    if (close === -1) break;
    take(open + 2, close);
    open = source.indexOf('{{', close + 2);
  }
  return found;
}

/** A character Angular's lexer skips as leading trivia or its whitespace pass collapses. */
const TEMPLATE_BLANK = /[ \t\n\r\f\v]/;

/** A character reference as Angular's lexer decodes it: numeric, or named. */
const CHARACTER_REFERENCE = /^&(?:#(\d+)|#[xX]([0-9a-fA-F]+)|[A-Za-z][A-Za-z0-9]*);/;

/**
 * The offsets in a template's text that the given offsets into one of its expressions' source stand
 * at. Angular hands an expression its source with character references decoded and a text node's
 * blanks collapsed, from an offset that may stand past leading blanks, so the walk keeps the text and
 * the source in step over each run of blanks and each reference. A named reference is taken as one
 * character; where one decodes to two the walk can drift, and --write's proof then refuses the file.
 */
function rawOffsets(text, start, source, targets) {
  const out = [];
  let raw = start;
  let at = 0;
  for (const target of targets) {
    while (at < target) {
      if (TEMPLATE_BLANK.test(source[at]) || TEMPLATE_BLANK.test(text[raw] ?? '')) {
        while (at < source.length && TEMPLATE_BLANK.test(source[at])) at += 1;
        while (raw < text.length && TEMPLATE_BLANK.test(text[raw])) raw += 1;
        continue;
      }
      const reference = text[raw] === '&' ? CHARACTER_REFERENCE.exec(text.slice(raw, raw + 40)) : null;
      if (reference) {
        const code = reference[1] ? Number(reference[1]) : reference[2] ? parseInt(reference[2], 16) : null;
        raw += reference[0].length;
        at += code !== null && code <= 0x10ffff ? String.fromCodePoint(code).length : 1;
        continue;
      }
      raw += 1;
      at += 1;
    }
    out.push(raw);
  }
  return out;
}

/**
 * The `//` comments Angular's expression parser drops from a parsed template's bindings,
 * interpolations, event handlers, `@let` values and block expressions, as ranges of `text`. Each
 * expression Angular parsed is read in the source it was handed, by Angular's own rule.
 */
function expressionRanges(text, nodes) {
  const found = new Map();
  const seen = new Set();
  const visit = value => {
    if (value === null || typeof value !== 'object' || seen.has(value)) return;
    seen.add(value);
    if (value instanceof ASTWithSource) {
      const { source } = value;
      if (typeof source !== 'string' || !source.includes('//')) return;
      const comments = expressionComments(source, value.ast instanceof Interpolation && source.includes('{{'));
      if (comments.length === 0) return;
      const offsets = rawOffsets(text, value.sourceSpan.start, source, comments);
      for (let index = 0; index < offsets.length; index += 2) {
        found.set(offsets[index], { start: offsets[index], end: offsets[index + 1], style: 'expression' });
      }
      return;
    }
    for (const key of Object.keys(value)) if (!SPAN_KEYS.test(key)) visit(value[key]);
  };
  visit(nodes);
  return [...found.values()];
}

/** The comment nodes Angular's template parser collects and the comments it drops from expressions, as ranges of `text`. */
function templateRanges(text, url) {
  const parsed = parseTemplate(text, url, { collectCommentNodes: true });
  const ranges = (parsed.commentNodes ?? []).map(node => ({
    start: node.sourceSpan.start.offset,
    end: node.sourceSpan.end.offset,
    style: 'html',
  }));
  return [...ranges, ...expressionRanges(text, parsed.nodes)].sort((a, b) => a.start - b.start);
}

/**
 * Template comments, classified: the listed directives kept with their reasons, every other refused,
 * and a comment Angular drops from an expression refused as `expression`, since no tool reads one.
 */
function classifyTemplate(text, starts, ranges) {
  return ranges.map(range => {
    if (range.style === 'expression') return record(text, starts, range, { lang: 'html', allowed: false, kind: 'expression' });
    const directive = templateDirective(text.slice(range.start, range.end));
    if (directive?.ok) return record(text, starts, range, { lang: 'html', allowed: 'directive' });
    return record(text, starts, range, { lang: 'html', allowed: false, kind: directive ? 'directive' : 'html' });
  });
}

/**
 * A stylesheet's comments and its literal spans. Strings (escapes and `#{…}` inside them followed),
 * an unquoted `url(…)` and `#{…}` interpolation are not comment territory; `//` runs to the line's
 * end and a block to its `*` and `/`, as Sass reads them.
 */
function lexScss(source) {
  const comments = [];
  const literals = [];
  const stack = [];
  let at = 0;
  while (at < source.length) {
    const top = stack[stack.length - 1];
    const c = source[at];
    if (top?.kind === 'string' || top?.kind === 'url') {
      if (c === '\\') {
        at += 2;
        continue;
      }
      if (source.startsWith('#{', at)) {
        stack.push({ kind: 'interpolation', depth: 1 });
        at += 2;
        continue;
      }
      const closes = top.kind === 'string' ? c === top.quote || c === '\n' : c === ')';
      if (closes) {
        stack.pop();
        if (!stack.some(frame => frame.kind !== 'interpolation')) literals.push([top.start, at + 1]);
      }
      at += 1;
      continue;
    }
    if (source.startsWith('/*', at)) {
      const close = source.indexOf('*/', at + 2);
      const stop = close === -1 ? source.length : close + 2;
      comments.push({ start: at, end: stop, style: 'block' });
      at = stop;
      continue;
    }
    if (source.startsWith('//', at)) {
      const newline = source.indexOf('\n', at);
      const stop = newline === -1 ? source.length : newline;
      comments.push({ start: at, end: source[stop - 1] === '\r' ? stop - 1 : stop, style: 'line' });
      at = stop;
      continue;
    }
    if (c === '"' || c === "'") {
      stack.push({ kind: 'string', quote: c, start: at });
      at += 1;
      continue;
    }
    if (/^url\(/i.test(source.slice(at, at + 4)) && !/[\w-]/.test(source[at - 1] ?? '')) {
      let next = at + 4;
      while (next < source.length && /\s/.test(source[next])) next += 1;
      if (source[next] !== '"' && source[next] !== "'") {
        stack.push({ kind: 'url', start: at });
        at = next;
        continue;
      }
    }
    if (source.startsWith('#{', at)) {
      stack.push({ kind: 'interpolation', depth: 1 });
      at += 2;
      continue;
    }
    if (top?.kind === 'interpolation') {
      if (c === '{') top.depth += 1;
      else if (c === '}') {
        top.depth -= 1;
        if (top.depth === 0) stack.pop();
      }
    }
    at += 1;
  }
  return { comments, literals };
}

/** Stylesheet comments, classified: the house markers kept with their reasons. */
function classifyStylesheet(text, starts, ranges) {
  return ranges.map(range => {
    const directive = stylesheetDirective(text.slice(range.start, range.end));
    if (directive?.ok) return record(text, starts, range, { lang: 'scss', allowed: 'directive' });
    const kind = directive ? 'directive' : placedKind(text, range, range.style === 'line' ? 'line' : 'block');
    return record(text, starts, range, { lang: 'scss', allowed: false, kind });
  });
}

/** Moves ranges read in an inline literal's content to where that content sits in its file. */
function shifted(ranges, offset) {
  return ranges.map(range => ({ ...range, start: range.start + offset, end: range.end + offset }));
}

/**
 * Every comment of a script, in order: its own, those of its components' inline templates and
 * styles, and those Angular drops from its components' and directives' `host:` expressions.
 */
function scriptComments(path, text) {
  const sourceFile = parseScript(path, text);
  const starts = lineStarts(text);
  const records = classifyScript(path, text, sourceFile, starts);
  records.push(...classifyTemplate(text, starts, hostExpressionRanges(sourceFile)));
  for (const literal of inlineLiterals(sourceFile)) {
    if (literal.lang === 'html') {
      records.push(...classifyTemplate(text, starts, shifted(templateRanges(literal.raw, path), literal.contentStart)));
    } else {
      records.push(...classifyStylesheet(text, starts, shifted(lexScss(literal.raw).comments, literal.contentStart)));
    }
  }
  return records.sort((a, b) => a.start - b.start);
}

/**
 * Swift's comments and literal spans, after check-i18n.mjs's lexSwift: block comments nest, a `//`
 * inside a literal is text, and `#"…"#` raw strings, `"""` blocks and `\( … )` interpolation (code
 * again, nested literals included) are followed. `///` lines are `doc`, `////` and longer are not.
 */
function lexSwift(source) {
  const comments = [];
  const literals = [];
  const OPEN = /(#*)("""|")/y;
  const stack = [];
  let at = 0;
  while (at < source.length) {
    const top = stack[stack.length - 1];
    if (top?.kind === 'string') {
      const escape = `\\${'#'.repeat(top.hashes)}`;
      const close = `${top.delimiter}${'#'.repeat(top.hashes)}`;
      if (source.startsWith(escape, at)) {
        const next = at + escape.length;
        if (source[next] === '(') stack.push({ kind: 'code', depth: 1 });
        at = next + 1;
      } else if (source.startsWith(close, at)) {
        stack.pop();
        if (!stack.some(frame => frame.kind === 'string')) literals.push([top.start, at + close.length]);
        at += close.length;
      } else {
        at += 1;
      }
      continue;
    }
    if (source.startsWith('//', at)) {
      const newline = source.indexOf('\n', at);
      const stop = newline === -1 ? source.length : newline;
      const doc = source.startsWith('///', at) && source[at + 3] !== '/';
      comments.push({ start: at, end: source[stop - 1] === '\r' ? stop - 1 : stop, style: doc ? 'doc' : 'line' });
      at = stop;
      continue;
    }
    if (source.startsWith('/*', at)) {
      let depth = 1;
      let next = at + 2;
      while (next < source.length && depth > 0) {
        if (source.startsWith('/*', next)) {
          depth += 1;
          next += 2;
        } else if (source.startsWith('*/', next)) {
          depth -= 1;
          next += 2;
        } else {
          next += 1;
        }
      }
      comments.push({ start: at, end: next, style: 'block' });
      at = next;
      continue;
    }
    OPEN.lastIndex = at;
    const open = OPEN.exec(source);
    if (open) {
      stack.push({ kind: 'string', delimiter: open[2], hashes: open[1].length, start: at });
      at += open[0].length;
      continue;
    }
    if (top?.kind === 'code') {
      if (source[at] === '(') top.depth += 1;
      else if (source[at] === ')') {
        top.depth -= 1;
        if (top.depth === 0) stack.pop();
      }
    }
    at += 1;
  }
  return { comments, literals };
}

/**
 * One Swift attribute, its arguments included: quoted strings (escapes followed) and one level of
 * nested parentheses may stand in them, as in `@available(*, deprecated, message: "use (b)")`.
 */
const SWIFT_ATTRIBUTE = String.raw`@\w+(?:\((?:[^()"]|"(?:[^"\\]|\\.)*"|\([^()]*\))*\))?`;

/** A line of Swift that holds only attributes, which may stand between a doc run and its declaration. */
const SWIFT_ATTRIBUTES = new RegExp(String.raw`^\s*(?:${SWIFT_ATTRIBUTE}\s*)+$`);

/** A line of Swift that opens a declaration, after any attributes and modifiers. */
const SWIFT_DECLARATION = new RegExp(
  String.raw`^\s*(?:${SWIFT_ATTRIBUTE}\s+)*` +
    /(?:(?:public|private|fileprivate|internal|package|open|final|static|class|override|mutating|nonmutating|lazy|weak|unowned|convenience|required|dynamic|indirect|nonisolated|optional|prefix|postfix|infix|distributed)(?:\([^)]*\))?\s+)*(?:func|var|let|class|struct|enum|case|protocol|extension|init|deinit|subscript|typealias|actor|associatedtype|operator|precedencegroup|macro)(?![\w])/
      .source,
);

/** Swift's comments, classified: a `///` run directly above a declaration kept, `// MARK:` refused. */
function swiftComments(text) {
  const { comments } = lexSwift(text);
  const starts = lineStarts(text);
  const lines = text.split('\n');
  const docs = new Map();
  for (const range of comments) {
    if (range.style === 'doc' && !placement(text, range).before) docs.set(lineOf(starts, range.start) - 1, range);
  }
  const kept = new Set();
  for (const [index] of docs) {
    if (docs.has(index - 1)) continue;
    let last = index;
    while (docs.has(last + 1)) last += 1;
    let next = last + 1;
    while (next < lines.length && SWIFT_ATTRIBUTES.test(lines[next])) next += 1;
    if (next < lines.length && SWIFT_DECLARATION.test(lines[next])) {
      for (let line = index; line <= last; line += 1) kept.add(docs.get(line));
    }
  }
  return comments.map(range => {
    if (kept.has(range)) return record(text, starts, range, { lang: 'swift', allowed: 'doc' });
    const comment = text.slice(range.start, range.end);
    let kind;
    if (range.style === 'doc') kind = placement(text, range).before ? 'trailing' : 'doc';
    else if (range.style === 'line') kind = /^\/\/\s*MARK:/.test(comment) ? 'mark' : placedKind(text, range, 'line');
    else kind = placedKind(text, range, 'block');
    return record(text, starts, range, { lang: 'swift', allowed: false, kind });
  });
}

/** What a letter after a backslash stands for in `$'…'`. */
const ANSI_C_LETTERS = { a: '\x07', b: '\b', e: '\x1b', E: '\x1b', f: '\f', n: '\n', r: '\r', t: '\t', v: '\v', '\\': '\\', "'": "'", '"': '"', '?': '?' };

/**
 * What the escape whose backslash stands just before `at` decodes to inside `$'…'`, and how many
 * characters after the backslash it takes, by bash's rule: a letter of ANSI_C_LETTERS; one to three
 * octal digits; `x` and one or two hexadecimal digits; `u` and up to four, or `U` and up to eight,
 * a code point; `c` and a character, that control character. Any other keeps its backslash, as
 * bash keeps it.
 */
function ansiCEscape(source, at) {
  const rest = source.slice(at, at + 9);
  const octal = /^[0-7]{1,3}/.exec(rest);
  if (octal) return { text: String.fromCharCode(parseInt(octal[0], 8) & 0xff), length: octal[0].length };
  const coded = /^x([0-9a-fA-F]{1,2})/.exec(rest) ?? /^u([0-9a-fA-F]{1,4})/.exec(rest) ?? /^U([0-9a-fA-F]{1,8})/.exec(rest);
  if (coded && parseInt(coded[1], 16) <= 0x10ffff) return { text: String.fromCodePoint(parseInt(coded[1], 16)), length: coded[0].length };
  const control = /^c([^])/.exec(rest);
  if (control) return { text: String.fromCharCode(control[1].charCodeAt(0) & 0x1f), length: 2 };
  const letter = source[at];
  if (letter === undefined) return { text: '\\', length: 0 };
  return Object.hasOwn(ANSI_C_LETTERS, letter) ? { text: ANSI_C_LETTERS[letter], length: 1 } : { text: `\\${letter}`, length: 1 };
}

/**
 * Where the word after a heredoc's `<<` or `<<-` ends, and the delimiter bash makes of it: blanks
 * skipped, the word running to the first unquoted blank, newline or operator character, its quotes
 * removed. Outside quotes a backslash stands for the character after it, or for nothing when a
 * newline follows it; `'…'` holds every character to its closing quote; `"…"` drops a backslash
 * before `$`, a backquote, `"`, `\` or a newline; `$'…'` and `$"…"` lose their `$`. So `<<\EOF`,
 * `<<E"O"F` and `<<$'EOF'` end at a line `EOF`, `<<'END TEXT'` at `END TEXT`, and `<<""` at the
 * first empty line. In `$'…'` each backslash escape is decoded by ansiCEscape(), as bash decodes
 * it, so `<<$'\x41'` ends at a line `A`; a delimiter that decodes to more than one line, as
 * `<<$'E\nF'` does, matches no line, and its body runs to the end of the file, in bash as here.
 * Null when no word follows.
 */
function heredocDelimiter(source, from) {
  let at = from;
  while (source[at] === ' ' || source[at] === '\t') at += 1;
  const start = at;
  let word = '';
  while (at < source.length && !/[ \t\n|&;()<>]/.test(source[at])) {
    const c = source[at];
    if (c === '$' && (source[at + 1] === "'" || source[at + 1] === '"')) {
      at += 1;
      if (source[at] === '"') continue;
      at += 1;
      while (at < source.length && source[at] !== "'") {
        if (source[at] === '\\') {
          const escape = ansiCEscape(source, at + 1);
          word += escape.text;
          at += 1 + escape.length;
          continue;
        }
        word += source[at];
        at += 1;
      }
      at += 1;
      continue;
    }
    if (c === '\\') {
      if (source[at + 1] !== '\n') word += source[at + 1] ?? '';
      at += 2;
      continue;
    }
    if (c === "'") {
      const close = source.indexOf("'", at + 1);
      const stop = close === -1 ? source.length : close;
      word += source.slice(at + 1, stop);
      at = stop + 1;
      continue;
    }
    if (c === '"') {
      at += 1;
      while (at < source.length && source[at] !== '"') {
        if (source[at] === '\\' && /[$`"\\\n]/.test(source[at + 1] ?? '')) {
          if (source[at + 1] !== '\n') word += source[at + 1];
          at += 2;
          continue;
        }
        word += source[at];
        at += 1;
      }
      at += 1;
      continue;
    }
    word += c;
    at += 1;
  }
  return at === start ? null : { word, end: Math.min(at, source.length) };
}

/**
 * A shell script's comments and literal spans. A `#` starts a comment only at the start of a word,
 * outside quotes and heredoc bodies, so `$#`, `${#x}` and `a#b` are code and the first line's
 * shebang is not a comment. Inside `${…}`, which the first `}` outside a quote closes, a `#` is
 * text wherever it stands, but for one inside a `$(…)` or backquotes opened there, which hold
 * commands again. Inside backquotes a comment ends at the closing backquote when that comes before
 * the line's end, since bash cuts the backquoted text out before it reads it; such a comment is
 * marked `cut`. A `$'…'` string runs past each backslash escape, `\'` among them. A
 * heredoc's body ends at the line heredocDelimiter() reads from its word, as bash ends it; a `<<<`
 * here-string has no body, and a `<<` inside `$((…))`, `((…))` or `$[…]` is a shift, not a heredoc.
 */
function lexShell(source) {
  const comments = [];
  const literals = [];
  const heredocs = [];
  const nesting = [];
  let arithmetic = 0;
  let brackets = 0;
  let at = 0;
  if (source.startsWith('#!')) {
    const newline = source.indexOf('\n');
    at = newline === -1 ? source.length : newline;
  }
  while (at < source.length) {
    const c = source[at];
    if (c === '\\') {
      at += 2;
      continue;
    }
    if (c === '$' && source[at + 1] === '$') {
      at += 2;
      continue;
    }
    if (c === '$' && source[at + 1] === "'") {
      let next = at + 2;
      while (next < source.length && source[next] !== "'") next += source[next] === '\\' ? 2 : 1;
      const stop = Math.min(source.length, next + 1);
      literals.push([at, stop]);
      at = stop;
      continue;
    }
    if (source.startsWith('$((', at) || (source.startsWith('((', at) && arithmetic === 0)) {
      const opener = source[at] === '$' ? 3 : 2;
      arithmetic += 2;
      at += opener;
      continue;
    }
    if (arithmetic > 0 && (c === '(' || c === ')')) {
      arithmetic += c === '(' ? 1 : -1;
      at += 1;
      continue;
    }
    if (source.startsWith('$[', at)) {
      brackets += 1;
      at += 2;
      continue;
    }
    if (brackets > 0 && (c === '[' || c === ']')) {
      brackets += c === '[' ? 1 : -1;
      at += 1;
      continue;
    }
    if (c === "'") {
      const close = source.indexOf("'", at + 1);
      const stop = close === -1 ? source.length : close + 1;
      literals.push([at, stop]);
      at = stop;
      continue;
    }
    if (c === '"') {
      let next = at + 1;
      while (next < source.length && source[next] !== '"') next += source[next] === '\\' ? 2 : 1;
      const stop = Math.min(source.length, next + 1);
      literals.push([at, stop]);
      at = stop;
      continue;
    }
    const inside = nesting[nesting.length - 1];
    if (c === '$' && source[at + 1] === '{') {
      nesting.push('brace');
      at += 2;
      continue;
    }
    if (c === '}' && inside === 'brace') {
      nesting.pop();
      at += 1;
      continue;
    }
    if (c === '`') {
      const opened = nesting.lastIndexOf('backquote');
      if (opened === -1) nesting.push('backquote');
      else nesting.length = opened;
      at += 1;
      continue;
    }
    if (inside === 'brace' && c === '$' && source[at + 1] === '(') {
      nesting.push('paren');
      at += 2;
      continue;
    }
    if (inside === 'paren' && (c === '(' || c === ')')) {
      if (c === '(') nesting.push('paren');
      else nesting.pop();
      at += 1;
      continue;
    }
    if (c === '#' && inside !== 'brace' && (at === 0 || /[\s;&|()<>`]/.test(source[at - 1]))) {
      const newline = source.indexOf('\n', at);
      let stop = newline === -1 ? source.length : newline;
      let cut = false;
      if (nesting.includes('backquote')) {
        let next = at;
        while (next < stop && source[next] !== '`') next += source[next] === '\\' ? 2 : 1;
        cut = next < stop;
        stop = Math.min(stop, next);
      }
      comments.push({ start: at, end: source[stop - 1] === '\r' ? stop - 1 : stop, style: 'line', ...(cut && { cut }) });
      at = stop;
      continue;
    }
    if (c === '<' && source[at + 1] === '<' && arithmetic === 0 && brackets === 0) {
      if (source[at + 2] === '<') {
        at += 3;
        continue;
      }
      const tabs = source[at + 2] === '-';
      const delimiter = heredocDelimiter(source, at + (tabs ? 3 : 2));
      if (delimiter) {
        heredocs.push({ word: delimiter.word, tabs });
        at = delimiter.end;
        continue;
      }
    }
    if (c === '\n' && heredocs.length > 0) {
      let next = at + 1;
      for (const { word, tabs } of heredocs) {
        while (next < source.length) {
          const newline = source.indexOf('\n', next);
          const stop = newline === -1 ? source.length : newline;
          const line = source.slice(next, stop);
          next = stop + 1;
          if ((tabs ? line.replace(/^\t+/, '') : line) === word) break;
        }
      }
      literals.push([at + 1, Math.min(next, source.length)]);
      heredocs.length = 0;
      at = Math.min(next, source.length);
      continue;
    }
    at += 1;
  }
  return { comments, literals };
}

/** A shell script's comments, every one refused. */
function shellComments(text) {
  const starts = lineStarts(text);
  return lexShell(text).comments.map(range =>
    record(text, starts, range, { lang: 'shell', allowed: false, kind: placedKind(text, range, 'line') }),
  );
}

/**
 * A security rules file's comments and its literal spans. A string in either quote is text, its
 * escapes followed, and ends at its line's end where nothing closes it, since the language has no
 * string over two lines; `//` runs to the line's end and a block to its first `*` and `/`. A path
 * is code: one holds no `//` and no `/*`.
 */
function lexRules(source) {
  const comments = [];
  const literals = [];
  let at = 0;
  while (at < source.length) {
    const c = source[at];
    if (c === "'" || c === '"') {
      let end = at + 1;
      while (end < source.length && source[end] !== c && source[end] !== '\n') end += source[end] === '\\' && source[end + 1] !== '\n' ? 2 : 1;
      const stop = source[end] === c ? end + 1 : Math.min(end, source.length);
      literals.push([at, stop]);
      at = stop;
    } else if (source.startsWith('//', at)) {
      const newline = source.indexOf('\n', at);
      const stop = newline === -1 ? source.length : newline;
      comments.push({ start: at, end: source[stop - 1] === '\r' ? stop - 1 : stop, style: 'line' });
      at = stop;
    } else if (source.startsWith('/*', at)) {
      const close = source.indexOf('*/', at + 2);
      const stop = close === -1 ? source.length : close + 2;
      comments.push({ start: at, end: stop, style: 'block' });
      at = stop;
    } else {
      at += 1;
    }
  }
  return { comments, literals };
}

/** A security rules file's comments, every one refused: the language has no JSDoc and no tool reads a directive there. */
function rulesComments(text) {
  const starts = lineStarts(text);
  return lexRules(text).comments.map(range =>
    record(text, starts, range, { lang: 'rules', allowed: false, kind: placedKind(text, range, range.style) }),
  );
}

/**
 * Every comment of a file, each with `allowed` ('jsdoc', 'overview', 'directive', 'doc') or false,
 * and for a refused one its `kind`.
 */
export function readComments(population, path, text) {
  if (population === 'ts') return scriptComments(path, text);
  if (population === 'html') return classifyTemplate(text, lineStarts(text), templateRanges(text, path));
  if (population === 'scss') return classifyStylesheet(text, lineStarts(text), lexScss(text).comments);
  if (population === 'swift') return swiftComments(text);
  if (population === 'shell') return shellComments(text);
  if (population === 'rules') return rulesComments(text);
  return [];
}

/** The refused comments of a file. */
function hitsIn(population, path, text) {
  return readComments(population, path, text).filter(comment => !comment.allowed);
}

/** Whether a space must stand where an inline comment came out, so that two tokens do not meet. */
function needsSpace(left, right, lang) {
  if (!left || !right || /\s/.test(left) || /\s/.test(right)) return false;
  if (lang === 'html') return false;
  if (lang !== 'ts') return /[\w$-]/.test(left) && /[\w$-]/.test(right);
  return !(/[([{,;]/.test(left) || /[)\]},;.:]/.test(right));
}

/** Whether a line opens a block, so a blank line after it is left by a deletion. */
function opensBlock(line, lang) {
  const trimmed = line.trim();
  if (/[{([]$/.test(trimmed)) return true;
  return lang === 'html' && /^<[A-Za-z][^<>]*>$/.test(trimmed) && !trimmed.endsWith('/>');
}

/** Whether a line closes a block, so a blank line before it is left by a deletion. */
function closesBlock(line, lang) {
  const trimmed = line.trim();
  return /^[})\]]/.test(trimmed) || (lang === 'html' && trimmed.startsWith('</'));
}

/**
 * Blank lines at the places whole lines were deleted, and only there: two or more become one, and
 * one left at the file's start or end, after an opener or before a closer goes.
 */
function normaliseBlankLines(text, sites) {
  if (sites.length === 0) return text;
  const lines = text.split('\n');
  const count = text.endsWith('\n') ? lines.length - 1 : lines.length;
  const starts = lineStarts(text);
  const blank = index => index >= 0 && index < count && lines[index].trim() === '';
  const dropped = new Set();
  for (const { at, lang } of sites) {
    const index = lineOf(starts, at) - 1;
    let top = index;
    while (blank(top - 1)) top -= 1;
    let bottom = index;
    while (blank(bottom)) bottom += 1;
    if (bottom === top) continue;
    const above = top > 0 ? lines[top - 1] : null;
    const below = bottom < count ? lines[bottom] : null;
    const keep = above === null || below === null || opensBlock(above, lang) || closesBlock(below, lang) ? 0 : 1;
    for (let line = top + keep; line < bottom; line += 1) dropped.add(line);
  }
  if (dropped.size === 0) return text;
  return lines.filter((_, index) => !dropped.has(index)).join('\n');
}

/** `text` with each range deleted by the rules of --write, ranges on one line taken together. */
function deleteRanges(text, ranges) {
  const groups = [];
  for (const range of [...ranges].sort((a, b) => a.start - b.start)) {
    const last = groups[groups.length - 1];
    if (last && /^[ \t]*$/.test(text.slice(last.end, range.start))) last.end = range.end;
    else groups.push({ start: range.start, end: range.end, lang: range.lang });
  }
  let out = '';
  let cursor = 0;
  const sites = [];
  for (const { start, end, lang } of groups) {
    const lineStart = text.lastIndexOf('\n', start - 1) + 1;
    const newline = text.indexOf('\n', end);
    const lineEnd = newline === -1 ? text.length : newline;
    const before = text.slice(lineStart, start);
    const after = text.slice(end, lineEnd);
    const codeBefore = before.trim() !== '';
    const codeAfter = after.replace(/\r$/, '').trim() !== '';
    const spaceBefore = before.length - before.trimEnd().length;
    const spaceAfter = after.length - after.trimStart().length;
    if (!codeBefore && !codeAfter) {
      out += text.slice(cursor, lineStart);
      sites.push({ at: out.length, lang });
      cursor = newline === -1 ? text.length : newline + 1;
    } else if (!codeAfter) {
      out += text.slice(cursor, start - spaceBefore);
      cursor = end;
    } else if (!codeBefore) {
      out += text.slice(cursor, start);
      cursor = end + spaceAfter;
    } else if (text.slice(start, end).includes('\n')) {
      out += `${text.slice(cursor, start - spaceBefore)}\n`;
      cursor = end;
    } else {
      const [from, to] = spaceBefore > 0 ? [start - spaceBefore, end] : [start, end + spaceAfter];
      out += text.slice(cursor, from);
      if (needsSpace(out[out.length - 1], text[to], lang)) out += ' ';
      cursor = to;
    }
  }
  out += text.slice(cursor);
  return normaliseBlankLines(out, sites);
}

/**
 * The file with every refused comment deleted, but a directive missing its reason: deleting one
 * would change what a tool does, so it is kept and listed for a reason to be given.
 */
export function stripComments(population, path, text) {
  const refused = hitsIn(population, path, text);
  const removable = refused.filter(comment => comment.kind !== 'directive');
  const kept = refused.filter(comment => comment.kind === 'directive');
  if (removable.length === 0) return { text, removed: 0, kept };
  return { text: deleteRanges(text, removable), removed: removable.length, kept };
}

const printer = ts.createPrinter({ removeComments: true });

/**
 * How many syntax errors TypeScript's parser met. `parseDiagnostics` is the parser's own list; a
 * TypeScript without it is asked through transpileModule, which reports the same syntax errors.
 */
function syntaxErrors(sourceFile) {
  if (Array.isArray(sourceFile.parseDiagnostics)) return sourceFile.parseDiagnostics.length;
  const { diagnostics = [] } = ts.transpileModule(sourceFile.text, {
    fileName: sourceFile.fileName,
    reportDiagnostics: true,
    compilerOptions: { target: ts.ScriptTarget.Latest, module: ts.ModuleKind.ESNext, allowJs: true },
  });
  return diagnostics.length;
}

/** The first line two texts differ on, shown both ways. */
function firstDifference(before, after) {
  const a = before.split('\n');
  const b = after.split('\n');
  let index = 0;
  while (index < a.length && index < b.length && a[index] === b[index]) index += 1;
  const show = line => JSON.stringify((line ?? '(end)').trim().slice(0, 100));
  return `line ${index + 1}: ${show(a[index])} became ${show(b[index])}`;
}

/** A refused proof, with its reason. */
function differs(reason) {
  return { ok: false, reason };
}

/** What a script is compared by: its printed form with inline literals masked, its error count, its literals. */
function scriptShape(path, text) {
  const sourceFile = parseScript(path, text);
  const literals = inlineLiterals(sourceFile);
  let masked = text;
  for (const literal of [...literals].reverse()) {
    masked = masked.slice(0, literal.contentStart) + masked.slice(literal.contentEnd);
  }
  return { errors: syntaxErrors(sourceFile), printed: printer.printFile(parseScript(path, masked)), literals };
}

/**
 * Key names a template's parsed tree is compared without, each a position rather than content: the
 * spans, an expression's absolute offset and its `location` ("url@line:column"), an i18n message's
 * source lines.
 */
const SPAN_KEYS = /span$|^absoluteOffset$|^location$|^sources$/i;

/**
 * A template node tree as plain data, each object with its class name, spans left out. An
 * expression's `source`, the text it was parsed from with its comments in it, is left out too: its
 * parsed `ast` is what is compared, so a deleted expression comment proves equal and a changed
 * expression does not.
 */
function spanless(value, seen = new Set()) {
  if (value === null || typeof value !== 'object') return value;
  if (seen.has(value)) return '[cycle]';
  seen.add(value);
  let out;
  if (Array.isArray(value)) {
    out = value.map(item => spanless(item, seen));
  } else {
    out = { $: value.constructor?.name };
    const expression = value instanceof ASTWithSource;
    for (const key of Object.keys(value)) {
      if (!SPAN_KEYS.test(key) && !(expression && key === 'source')) out[key] = spanless(value[key], seen);
    }
  }
  seen.delete(value);
  return out;
}

/** A template as it is compared: its parse errors and its tree without spans. */
function templateShape(text) {
  const parsed = parseTemplate(text, 'template.html', {});
  return { errors: (parsed.errors ?? []).length, tree: JSON.stringify(spanless(parsed.nodes)) };
}

/** Whether two templates parse to the same tree. */
function proveTemplate(before, after) {
  if (before === after) return { ok: true };
  const a = templateShape(before);
  const b = templateShape(after);
  if (a.errors !== b.errors) return differs(`parses with ${b.errors} error(s), not ${a.errors}`);
  if (a.tree !== b.tree) return differs(`parses to another tree, from ${firstDifference(a.tree.replace(/,/g, ',\n'), b.tree.replace(/,/g, ',\n'))}`);
  return { ok: true };
}

let sassModule;

/** The Sass compiler, loaded the first time a stylesheet is compared. */
function sass() {
  sassModule ??= require('sass');
  return sassModule;
}

/** A stylesheet compiled to compressed CSS, or the first line of the error that stopped it. */
function compiledCss(text, loadPaths) {
  try {
    return { css: sass().compileString(text, { style: 'compressed', loadPaths, logger: sass().Logger.silent }).css };
  } catch (error) {
    return { error: String(error.message ?? error).split('\n')[0] };
  }
}

/** Whether two stylesheets compile to the same CSS; one that does not compile cannot be proved. */
function proveStylesheet(before, after, loadPaths = []) {
  if (before === after) return { ok: true };
  const a = compiledCss(before, loadPaths);
  if (a.error) return differs(`does not compile as it was, so nothing can be proved: ${a.error}`);
  const b = compiledCss(after, loadPaths);
  if (b.error) return differs(`does not compile: ${b.error}`);
  return a.css === b.css ? { ok: true } : differs(`compiles to other CSS, from ${firstDifference(a.css.replace(/}/g, '}\n'), b.css.replace(/}/g, '}\n'))}`);
}

/**
 * Whether two scripts print the same with comments removed, the second parses with no syntax error,
 * and their inline literals compare equal. A file that met a syntax error before the strip is
 * refused too: the parser skips a token it cannot place and the printer prints only what it kept,
 * so `class A { ) }` and `class A { ] }` print alike, and an equal print proves nothing there.
 */
function proveScript(path, before, after, loadPaths) {
  if (before === after) return { ok: true };
  const a = scriptShape(path, before);
  const b = scriptShape(path, after);
  if (b.errors > 0) return differs(`parses with ${b.errors} syntax error(s)${a.errors === b.errors ? '' : `, not ${a.errors}`}`);
  if (a.errors !== b.errors) return differs(`parses with no syntax error, not ${a.errors}`);
  if (a.printed !== b.printed) return differs(`prints differently with its comments removed, ${firstDifference(a.printed, b.printed)}`);
  if (a.literals.length !== b.literals.length) return differs(`has ${b.literals.length} inline templates and styles, not ${a.literals.length}`);
  for (let index = 0; index < a.literals.length; index += 1) {
    const [x, y] = [a.literals[index], b.literals[index]];
    const proof = x.lang === 'html' ? proveTemplate(x.cooked, y.cooked) : proveStylesheet(x.cooked, y.cooked, loadPaths);
    if (!proof.ok) return differs(`its inline ${x.lang === 'html' ? 'template' : 'styles'}: ${proof.reason}`);
  }
  return { ok: true };
}

/**
 * A Swift, shell or rules file's code, line for line: comments blanked, whitespace outside literals
 * collapsed, each line trimmed, blank lines dropped. A shell comment `cut` at a closing backquote
 * goes with the blanks before it instead, as a strip takes it, so that no blank is left standing
 * before the backquote in one version and not the other.
 */
function codeLines(text, lex) {
  const { comments, literals } = lex(text);
  const chars = text.split('');
  for (const { start, end, cut } of comments) {
    for (let at = start; at < end; at += 1) if (chars[at] !== '\n') chars[at] = cut ? '' : ' ';
    for (let at = start - 1; cut && at >= 0 && /[ \t]/.test(chars[at]); at -= 1) chars[at] = '';
  }
  const literal = new Uint8Array(text.length);
  for (const [from, to] of literals) literal.fill(1, from, to);
  let out = '';
  for (let at = 0; at < chars.length; at += 1) {
    if (!literal[at] && /[ \t\r]/.test(chars[at])) {
      if (out !== '' && out[out.length - 1] !== ' ' && out[out.length - 1] !== '\n') out += ' ';
    } else {
      out += chars[at];
    }
  }
  return out.split('\n').map(line => line.trim()).filter(line => line !== '');
}

/** Whether two Swift, shell or rules files hold the same code outside their comments. */
function proveLines(before, after, lex) {
  if (before === after) return { ok: true };
  const a = codeLines(before, lex);
  const b = codeLines(after, lex);
  return a.join('\n') === b.join('\n') ? { ok: true } : differs(`holds other code, ${firstDifference(a.join('\n'), b.join('\n'))}`);
}

/** What `bash -n` says of a script: whether it parses, and the first line of its complaint. */
function bashSyntax(text) {
  const result = spawnSync('bash', ['-n'], { input: text, encoding: 'utf8' });
  if (result.error) return { parses: false, complaint: `bash could not be run: ${result.error.code ?? result.error.message}` };
  return { parses: result.status === 0, complaint: (result.stderr ?? '').trim().split('\n')[0] };
}

/**
 * Whether a shell file holds the same code outside its comments and still parses as bash. The line
 * comparison reads both versions with the lexer that found the comments, so a literal it misread
 * compares equal; `bash -n` does not share the lexer, and refuses the strip that cut such a literal
 * open. A file bash did not parse before cannot be proved.
 */
function proveShell(before, after) {
  const lines = proveLines(before, after, lexShell);
  if (!lines.ok || before === after) return lines;
  const was = bashSyntax(before);
  if (!was.parses) return differs(`does not parse as bash as it was, so nothing can be proved: ${was.complaint}`);
  const is = bashSyntax(after);
  return is.parses ? { ok: true } : differs(`does not parse as bash: ${is.complaint}`);
}

/**
 * The proof that `after` is `before`'s code, for the file's population. `context.loadPaths` are where
 * a stylesheet's `@use` and `@import` are found.
 */
export function prove(population, path, before, after, context = {}) {
  const loadPaths = context.loadPaths ?? [];
  if (population === 'ts') return proveScript(path, before, after, loadPaths);
  if (population === 'html') return proveTemplate(before, after);
  if (population === 'scss') return proveStylesheet(before, after, loadPaths);
  if (population === 'swift') return proveLines(before, after, lexSwift);
  if (population === 'shell') return proveShell(before, after);
  if (population === 'rules') return proveLines(before, after, lexRules);
  return differs(`is not a file the rule reads`);
}

/**
 * A strip proved and read again: equal code, and nothing left for the gate but a directive the strip
 * keeps. A second strip is not run: it deletes only what this reading finds, so here it would delete
 * nothing.
 */
function verifyStrip(population, path, before, after, context) {
  const proof = prove(population, path, before, after, context);
  if (!proof.ok) return proof;
  const left = hitsIn(population, path, after).filter(comment => comment.kind !== 'directive');
  if (left.length > 0) return differs(`still holds ${left.length} comment(s) after the strip, first on line ${left[0].from}`);
  return { ok: true };
}

/** Module-level declarations a `//` run above becomes the JSDoc of. */
const MODULE_DECLARATIONS = new Set([
  ts.SyntaxKind.FunctionDeclaration,
  ts.SyntaxKind.ClassDeclaration,
  ts.SyntaxKind.InterfaceDeclaration,
  ts.SyntaxKind.TypeAliasDeclaration,
  ts.SyntaxKind.EnumDeclaration,
  ts.SyntaxKind.ModuleDeclaration,
  ts.SyntaxKind.VariableStatement,
]);

/** Class members a `//` run above becomes the JSDoc of. */
const CLASS_MEMBERS = new Set([
  ts.SyntaxKind.PropertyDeclaration,
  ts.SyntaxKind.MethodDeclaration,
  ts.SyntaxKind.GetAccessor,
  ts.SyntaxKind.SetAccessor,
  ts.SyntaxKind.Constructor,
]);

/** The module- and class-level declarations of a script, in source order. */
function topDeclarations(sourceFile) {
  const found = [];
  const visit = statements => {
    for (const statement of statements) {
      if (MODULE_DECLARATIONS.has(statement.kind)) found.push(statement);
      if (ts.isClassDeclaration(statement)) {
        for (const member of statement.members) if (CLASS_MEMBERS.has(member.kind)) found.push(member);
      }
      if (ts.isModuleDeclaration(statement) && statement.body && ts.isModuleBlock(statement.body)) {
        visit(statement.body.statements);
      }
    }
  };
  visit(sourceFile.statements);
  return found.sort((a, b) => a.getStart(sourceFile) - b.getStart(sourceFile));
}

/** The lines of a JSDoc block's text, its stars and delimiters taken off, outer blank lines dropped. */
function jsDocLines(block) {
  const lines = block
    .slice(3, -2)
    .split('\n')
    .map((line, index) => (index === 0 ? line.trim() : line.replace(/^\s*\*(?: |$)?/, '').trimEnd()));
  while (lines.length > 0 && lines[0].trim() === '') lines.shift();
  while (lines.length > 0 && lines[lines.length - 1].trim() === '') lines.pop();
  return lines;
}

/**
 * Whether TypeScript starts a tag at offset `at` of a line of JSDoc text: an `@` that opens the
 * line, or one after a blank with no blank after it, by the rule of its scanner's
 * `scanJSDocCommentTextToken`. Backquotes do not stop it outside a tag, so `a @b` in backquotes
 * starts one too, and a mid-line `@deprecated` marks the declaration deprecated.
 */
function startsTag(line, at) {
  if (line[at] !== '@') return false;
  if (line.slice(0, at).trim() === '') return true;
  return /\s/.test(line[at - 1]) && at + 1 < line.length && /\S/.test(line[at + 1]);
}

/**
 * The word an `@` that starts a tag begins: up to a blank or a backquote, without the punctuation
 * that ends a clause after it or a closing parenthesis it did not open.
 */
function tagWord(line, at) {
  let word = /^@[^\s`]*/.exec(line.slice(at))[0];
  for (;;) {
    const trimmed = word.replace(/[.,;:!?]+$/, '');
    const unopened = trimmed.endsWith(')') && trimmed.split('(').length < trimmed.split(')').length;
    const next = unopened ? trimmed.slice(0, -1) : trimmed;
    if (next === word) return word;
    word = next;
  }
}

/**
 * A prose line from a `//` comment as JSDoc can hold it: no closing delimiter, and no `@` that
 * TypeScript would read as the start of a tag. Such an `@` and its word go in backquotes; one that
 * backquotes already hold is escaped with a backslash, since closing them around it would split
 * the code span.
 */
function proseLine(comment) {
  const body = comment.slice(2).replace(/\s+$/, '');
  const text = body.startsWith(' ') ? body.slice(1) : body;
  const line = text.replace(/\*\//g, '*\\/');
  let out = '';
  let quoted = false;
  for (let at = 0; at < line.length; at += 1) {
    if (line[at] === '`') quoted = !quoted;
    if (!startsTag(line, at)) {
      out += line[at];
    } else if (quoted) {
      out += '\\@';
    } else {
      const word = tagWord(line, at);
      out += `\`${word}\``;
      at += word.length - 1;
    }
  }
  return out;
}

/**
 * A `//` line with the rule of dashes or equals signs that opens it and the one that closes it
 * taken off the title they set apart, as in `// ---- Summary ----`. Any other line is returned as
 * it is, one that a rule opens and none closes included, since `// === compares by identity` is
 * prose.
 */
function withoutRule(comment) {
  const match = /^\/\/\s*[-=]{3,}\s+(.*?\S)\s+[-=]{3,}\s*$/.exec(comment);
  return match ? `// ${match[1]}` : comment;
}

/** A JSDoc block of `lines` at `indent`, on one line when it is one line that fits in 100 columns. */
function buildJsDoc(lines, indent) {
  if (lines.length === 1 && indent.length + lines[0].length + 7 <= 100) return `${indent}/** ${lines[0]} */\n`;
  const body = lines.map(line => (line === '' ? `${indent} *` : `${indent} * ${line}`)).join('\n');
  return `${indent}/**\n${body}\n${indent} */\n`;
}

/**
 * A declaration's JSDoc text with a run's prose added as a paragraph before its first tag: after
 * the words it has, or before them when the run stood above it (`runFirst`), so the source order
 * holds and the summary stays first.
 */
function mergedLines(existing, prose, runFirst = false) {
  const tag = existing.findIndex(line => line.trimStart().startsWith('@'));
  const lead = tag === -1 ? existing.slice() : existing.slice(0, tag);
  while (lead.length > 0 && lead[lead.length - 1] === '') lead.pop();
  const tags = tag === -1 ? [] : existing.slice(tag);
  const paragraphs = (runFirst ? [prose, lead, tags] : [lead, prose, tags]).filter(lines => lines.length > 0);
  return paragraphs.flatMap((lines, index) => (index === 0 ? lines : ['', ...lines]));
}

/**
 * The script with each `//` run standing directly above a module- or class-level declaration made
 * that declaration's JSDoc: alone above it, under the JSDoc it has, or above that JSDoc. A run is
 * merged only into a JSDoc whose last line is the line above it; under one that stands farther up,
 * it becomes a JSDoc of its own and that one keeps its words. Directive
 * lines keep their text and stand under the JSDoc built; a rule of dashes or equals signs is
 * dropped, a line of one alone and one around a title, whose words stay as a paragraph of their
 * own; a run with no prose left is left alone. `converted` holds each changed declaration's index
 * in topDeclarations() order, so the result can be checked for an attached JSDoc.
 */
export function convertRuns(path, text) {
  const sourceFile = parseScript(path, text);
  const starts = lineStarts(text);
  const js = JS_EXTENSIONS.has(extname(path));
  const lineComments = classifyScript(path, text, sourceFile, starts).filter(
    comment => comment.style === 'line' && !placement(text, comment).before,
  );
  const runs = [];
  for (const comment of lineComments) {
    const last = runs[runs.length - 1];
    if (last && last.to + 1 === comment.from) {
      last.comments.push(comment);
      last.to = comment.from;
    } else {
      runs.push({ from: comment.from, to: comment.from, comments: [comment] });
    }
  }
  const runEndingAt = new Map(runs.map(run => [run.to, run]));
  const lineStart = line => starts[line - 1] ?? text.length;
  const edits = [];
  const converted = [];
  let merged = 0;
  topDeclarations(sourceFile).forEach((declaration, index) => {
    const declarationStart = declaration.getStart(sourceFile);
    const declarationLine = lineOf(starts, declarationStart);
    const indent = text.slice(lineStart(declarationLine), declarationStart);
    if (indent.trim() !== '') return;
    const docs = ts.getJSDocCommentsAndTags(declaration).filter(ts.isJSDoc);
    const doc = docs[docs.length - 1];
    let run = runEndingAt.get(declarationLine - 1);
    let layout;
    if (run && !doc) layout = 'alone';
    else if (run && doc && lineOf(starts, doc.end - 1) === run.from - 1) layout = 'under';
    else if (run && doc && lineOf(starts, doc.end - 1) < run.from - 1) layout = 'alone';
    else if (!run && doc && lineOf(starts, doc.end - 1) === declarationLine - 1) {
      run = runEndingAt.get(lineOf(starts, doc.pos) - 1);
      if (run) layout = 'above';
    }
    if (!layout) return;
    const into = layout === 'alone' ? undefined : doc;
    const prose = [];
    const directives = [];
    let titled = false;
    for (const comment of run.comments) {
      if (scriptDirective(comment.text, { js, top: comment.end <= sourceFile.statements[0]?.getStart(sourceFile) })) {
        directives.push(`${text.slice(lineStart(comment.from), comment.end)}\n`);
      } else if (!/^\/\/\s*[-=]{3,}\s*$/.test(comment.text)) {
        const kept = withoutRule(comment.text);
        const title = kept !== comment.text;
        const line = proseLine(kept);
        if ((title || titled) && line !== '' && prose.length > 0 && prose[prose.length - 1] !== '') prose.push('');
        prose.push(line);
        titled = title;
      }
    }
    while (prose.length > 0 && prose[0].trim() === '') prose.shift();
    while (prose.length > 0 && prose[prose.length - 1].trim() === '') prose.pop();
    if (prose.length === 0) return;
    if (into) {
      const docStart = lineStart(lineOf(starts, into.pos));
      const docEnd = lineStart(lineOf(starts, into.end - 1) + 1);
      if (text.slice(docStart, into.pos).trim() !== '' || text.slice(into.end, docEnd).trim() !== '') return;
    }
    const existing = into ? jsDocLines(text.slice(into.pos, into.end)) : [];
    const built = buildJsDoc(mergedLines(existing, prose, layout === 'above'), indent);
    const runStart = lineStart(run.from);
    const runEnd = lineStart(run.to + 1);
    if (layout === 'alone') edits.push({ from: runStart, to: runEnd, text: built + directives.join('') });
    if (layout === 'under') {
      edits.push({ from: lineStart(lineOf(starts, doc.pos)), to: lineStart(lineOf(starts, doc.end - 1) + 1), text: built });
      edits.push({ from: runStart, to: runEnd, text: directives.join('') });
    }
    if (layout === 'above') edits.push({ from: runStart, to: lineStart(lineOf(starts, doc.end - 1) + 1), text: built + directives.join('') });
    if (into) merged += 1;
    converted.push(index);
  });
  let out = text;
  for (const edit of edits.sort((a, b) => b.from - a.from)) out = out.slice(0, edit.from) + edit.text + out.slice(edit.to);
  return { text: out, runs: converted.length, merged, converted };
}

/** A conversion proved: equal code, and every converted declaration with a JSDoc TypeScript attaches. */
function verifyJsDoc(path, before, conversion, context) {
  const proof = prove('ts', path, before, conversion.text, context);
  if (!proof.ok) return proof;
  const declarations = topDeclarations(parseScript(path, conversion.text));
  if (declarations.length !== topDeclarations(parseScript(path, before)).length) return differs('has another number of declarations');
  const bare = conversion.converted.filter(index => !ts.getJSDocCommentsAndTags(declarations[index]).some(ts.isJSDoc));
  if (bare.length > 0) return differs(`leaves ${bare.length} converted declaration(s) without an attached JSDoc`);
  return { ok: true };
}

/** Words that mark a comment as holding a constraint, for --report's triage. */
const CONSTRAINT_WORDS = /\b(?:must|never|do not|don't|before|after)\b|\bADR \d{4}\b|#\d{2,4}\b|\bdocs\/[\w./-]*[\w/]/gi;

/** The distinct constraint words a text holds, as found. */
function constraintWords(text) {
  return [...new Set((text.match(CONSTRAINT_WORDS) ?? []).map(word => (/^[a-z' ]+$/i.test(word) ? word.toLowerCase() : word)))];
}

/** The calls of a spec whose first argument names the block a comment sits in. */
const SPEC_BLOCKS = new Set(['describe', 'fdescribe', 'xdescribe', 'it', 'fit', 'xit', 'beforeEach', 'afterEach', 'beforeAll', 'afterAll']);

/** How --report names a node on the way down to a comment, or null for one it does not name. */
function nodeLabel(node, sourceFile) {
  const name = node.name ? (ts.isIdentifier(node.name) ? node.name.text : node.name.getText(sourceFile)) : undefined;
  switch (node.kind) {
    case ts.SyntaxKind.ClassDeclaration:
    case ts.SyntaxKind.ClassExpression:
      return `class ${name ?? '(anonymous)'}`;
    case ts.SyntaxKind.FunctionDeclaration:
      return `function ${name ?? '(default)'}`;
    case ts.SyntaxKind.MethodDeclaration:
    case ts.SyntaxKind.MethodSignature:
      return `${name}()`;
    case ts.SyntaxKind.Constructor:
      return 'constructor()';
    case ts.SyntaxKind.GetAccessor:
      return `get ${name}`;
    case ts.SyntaxKind.SetAccessor:
      return `set ${name}`;
    case ts.SyntaxKind.InterfaceDeclaration:
      return `interface ${name}`;
    case ts.SyntaxKind.TypeAliasDeclaration:
      return `type ${name}`;
    case ts.SyntaxKind.EnumDeclaration:
      return `enum ${name}`;
    case ts.SyntaxKind.ModuleDeclaration:
      return `namespace ${name}`;
    case ts.SyntaxKind.PropertyDeclaration:
    case ts.SyntaxKind.PropertySignature:
    case ts.SyntaxKind.PropertyAssignment:
    case ts.SyntaxKind.VariableDeclaration:
      return name ?? null;
    case ts.SyntaxKind.CallExpression: {
      const callee = node.expression;
      if (!ts.isIdentifier(callee) || !SPEC_BLOCKS.has(callee.text)) return null;
      const title = node.arguments[0];
      return title && ts.isStringLiteralLike(title) ? `${callee.text} ${JSON.stringify(title.text)}` : callee.text;
    }
    default:
      return null;
  }
}

/** The named nodes a script offset sits in, outermost first, joined; null at the top level. */
function enclosingPath(sourceFile, offset) {
  const names = [];
  let node = sourceFile;
  for (;;) {
    const next = ts.forEachChild(node, child => (child.getStart(sourceFile) <= offset && offset < child.end ? child : undefined));
    if (!next) break;
    const label = nodeLabel(next, sourceFile);
    if (label) names.push(label);
    node = next;
  }
  return names.length > 0 ? names.join(' › ') : null;
}

/** Where a node stands: at module level, in a class, in an interface or type, or in a body. */
function levelOf(node) {
  const { parent } = node;
  if (ts.isSourceFile(parent) || ts.isModuleBlock(parent)) return 'module';
  if (ts.isClassLike(parent)) return 'class';
  if (ts.isInterfaceDeclaration(parent) || ts.isTypeLiteralNode(parent)) return 'interface';
  return 'body';
}

/**
 * Each syntax kind's own name. `ts.SyntaxKind[kind]` reads the enum backwards and answers with the
 * last name given to a value, so a variable statement comes back as `FirstStatement` and a debugger
 * statement as `LastStatement`; the first name given is the kind's own.
 */
const SYNTAX_KIND_NAMES = new Map();
for (const [name, value] of Object.entries(ts.SyntaxKind)) {
  if (typeof value === 'number' && !SYNTAX_KIND_NAMES.has(value)) SYNTAX_KIND_NAMES.set(value, name);
}

/** The statement or member that starts on the line after `line`, as --report shows it, or null. */
function declarationBelow(sourceFile, starts, line) {
  const text = sourceFile.text;
  const lineStart = starts[line];
  if (lineStart === undefined) return null;
  const offset = lineStart + (text.slice(lineStart).match(/^[ \t]*/)?.[0].length ?? 0);
  let node = sourceFile;
  for (;;) {
    const next = ts.forEachChild(node, child => (child.getStart(sourceFile) <= offset && offset < child.end ? child : undefined));
    if (!next) return null;
    if (next.getStart(sourceFile) === offset && (ts.isStatement(next) || ts.isClassElement(next) || ts.isTypeElement(next) || ts.isEnumMember(next))) {
      const label = nodeLabel(next, sourceFile) ?? (ts.isVariableStatement(next) ? next.declarationList.declarations.map(d => d.name.getText(sourceFile)).join(', ') : null);
      return { kind: SYNTAX_KIND_NAMES.get(next.kind), name: label, level: levelOf(next) };
    }
    node = next;
  }
}

/** The component class file a template or stylesheet belongs to, when one sits beside it. */
function ownerOf(path, inScope) {
  const owner = path.replace(/\.(html|scss)$/, '.ts');
  return owner !== path && inScope.has(owner) ? owner : null;
}

/**
 * The refused comments of a file grouped into blocks, one --report row each: a run of whole-line
 * comments of one style on consecutive lines is one block, every other comment its own.
 */
export function reportBlocks(population, path, text, inScope = new Set()) {
  const refused = hitsIn(population, path, text);
  const blocks = [];
  for (const comment of refused) {
    const last = blocks[blocks.length - 1];
    const whole = comment.kind === 'line' || comment.kind === 'mark';
    if (last && whole && last.whole && last.lang === comment.lang && last.to + 1 === comment.from) {
      last.comments.push(comment);
      last.to = comment.to;
    } else {
      blocks.push({ lang: comment.lang, whole, from: comment.from, to: comment.to, comments: [comment] });
    }
  }
  const sourceFile = population === 'ts' ? parseScript(path, text) : null;
  const starts = sourceFile ? lineStarts(text) : null;
  return blocks.map(block => {
    const blockText = block.comments.map(comment => comment.text).join('\n');
    return {
      file: path,
      range: { from: block.from, to: block.to },
      kind: block.comments[0].kind,
      lang: block.lang,
      text: blockText,
      words: constraintWords(blockText),
      declaration: sourceFile ? enclosingPath(sourceFile, block.comments[0].start) : null,
      above: sourceFile && block.lang === 'ts' ? declarationBelow(sourceFile, starts, block.to) : null,
      owner: population === 'html' || population === 'scss' ? ownerOf(path, inScope) : null,
    };
  });
}

/** Runs git, and hands back its standard output. */
function git(args, { cwd, env } = {}) {
  return execFileSync('git', args, { cwd, env, encoding: 'utf8', maxBuffer: 1 << 30, stdio: ['ignore', 'pipe', 'pipe'] });
}

/** The lines a unified diff adds, by the path it adds them to: readDiff()'s `added`. */
export function addedLines(diff) {
  return readDiff(diff).added;
}

/** The bytes a letter after a backslash stands for in a path git prints in C quotes. */
const QUOTED_ESCAPES = { a: 0x07, b: 0x08, t: 0x09, n: 0x0a, v: 0x0b, f: 0x0c, r: 0x0d, '"': 0x22, '\\': 0x5c };

/**
 * A path as a diff header prints it, with git's C quoting undone. `core.quotePath=false` keeps
 * bytes past ASCII as they are, but git still prints a path holding a tab, a newline, a `"`, a
 * backslash or another control byte in double quotes, the `a/` or `b/` prefix inside them, those
 * escaped by a letter and any other byte as three octal digits. The escapes are read byte by byte
 * and the bytes read as UTF-8, so a UTF-8 path written as octal comes back whole.
 */
function unquotedPath(printed) {
  if (printed.length < 2 || !printed.startsWith('"') || !printed.endsWith('"')) return printed;
  const raw = Buffer.from(printed.slice(1, -1), 'utf8');
  const bytes = [];
  for (let at = 0; at < raw.length; at += 1) {
    if (raw[at] !== 0x5c) {
      bytes.push(raw[at]);
      continue;
    }
    const octal = /^[0-7]{3}/.exec(raw.toString('latin1', at + 1, at + 4));
    if (octal) {
      bytes.push(Number.parseInt(octal[0], 8));
      at += 3;
      continue;
    }
    const letter = String.fromCharCode(raw[at + 1]);
    bytes.push(QUOTED_ESCAPES[letter] ?? raw[at + 1]);
    at += 1;
  }
  return Buffer.from(bytes).toString('utf8');
}

/**
 * What a unified diff says of each file: `added`, the lines it adds, by the path it adds them to,
 * and `sources`, the path each file the diff reads as renamed was renamed from, its `--- a/` header
 * naming another path than its `+++ b/` one. A header's path is read with git's C quoting undone
 * (see unquotedPath). Hunk bodies are counted out, so an added line that begins `++`, or a deleted
 * one that begins `--`, is never read as a file header.
 */
export function readDiff(diff) {
  const added = new Map();
  const sources = new Map();
  let file = null;
  let source = null;
  let oldLeft = 0;
  let newLeft = 0;
  let next = 0;
  for (const line of diff.split('\n')) {
    if (oldLeft > 0 || newLeft > 0) {
      if (line.startsWith('+')) {
        added.get(file)?.add(next);
        next += 1;
        newLeft -= 1;
      } else if (line.startsWith('-')) {
        oldLeft -= 1;
      } else if (line.startsWith('\\')) {
        continue;
      } else {
        oldLeft -= 1;
        newLeft -= 1;
        next += 1;
      }
      continue;
    }
    if (line.startsWith('--- ')) {
      const origin = unquotedPath(line.slice(4).replace(/\t$/, ''));
      source = origin === '/dev/null' ? null : origin.replace(/^a\//, '');
      continue;
    }
    if (line.startsWith('+++ ')) {
      const target = unquotedPath(line.slice(4).replace(/\t$/, ''));
      file = target === '/dev/null' ? null : target.replace(/^b\//, '');
      if (file !== null && !added.has(file)) added.set(file, new Set());
      if (file !== null && source !== null && source !== file) sources.set(file, source);
      source = null;
      continue;
    }
    const hunk = /^@@ -\d+(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(line);
    if (hunk) {
      oldLeft = hunk[1] === undefined ? 1 : Number(hunk[1]);
      next = Number(hunk[2]);
      newLeft = hunk[3] === undefined ? 1 : Number(hunk[3]);
    }
  }
  return { added, sources };
}

/**
 * A comment's text as --added compares it with the merge base's: its own source, each of its lines
 * trimmed of leading and trailing white space, so a re-indented comment is the same text.
 */
function comparedText(comment) {
  return comment.text.split('\n').map(line => line.trim()).join('\n');
}

/**
 * The refused comments of one file that are the branch's own, in file order. `comments` are the
 * file's comments as the branch holds it, `base` those of its copy at the merge base (a renamed
 * file's source path's), both as readComments() reads them, or null when the merge base does not
 * hold the file; `lines` is the set of lines the diff adds to it, or 'all'. Allowed comments are
 * left out of both.
 *
 * The rule: of the refused comments that touch an added line, one is the branch's only when the
 * branch's file holds more refused comments of that text than the base's file did. So a comment
 * the base already holds is old wherever the diff puts it, re-aligned beside new code, re-indented
 * or on a line whose code changed, and a new or reworded text is the branch's. The text alone is
 * compared, not the comment's kind or place: one the branch deletes in one place and writes again
 * elsewhere in the same file passes as moved, a line comment written again as a trailing one and
 * one moved into the file's inline template or styles included, while one moved into another file
 * is that file's new comment. Per text (see comparedText), with `b` copies at the merge base, `u`
 * copies in the branch's file that touch no added line and `a` that touch one, min(a, max(0, b - u))
 * of the `a` are old and pass, and the rest are the branch's, taken from the end of the file. So
 * how many copies of a text hit does not depend on which of them the diff reads as added, but the
 * lines listed can: when the diff reads a new copy as unchanged and an old one as added, the hit is
 * listed on the old copy's line, which holds the same text. With no base, every refused comment
 * that touches an added line is the branch's.
 */
export function ownComments(comments, base, lines) {
  const refused = comments.filter(comment => !comment.allowed).sort((x, y) => x.start - y.start);
  const touches = comment => {
    if (lines === 'all') return true;
    for (let line = comment.from; line <= comment.to; line += 1) if (lines.has(line)) return true;
    return false;
  };
  const touching = refused.filter(touches);
  if (base === null || touching.length === 0) return touching;
  const tally = (counts, comment) => counts.set(comparedText(comment), (counts.get(comparedText(comment)) ?? 0) + 1);
  const held = new Map();
  for (const comment of base) if (!comment.allowed) tally(held, comment);
  const untouched = new Map();
  for (const comment of refused) if (!touches(comment)) tally(untouched, comment);
  const copies = new Map();
  for (const comment of touching) {
    const text = comparedText(comment);
    if (!copies.has(text)) copies.set(text, []);
    copies.get(text).push(comment);
  }
  const own = new Set();
  for (const [text, same] of copies) {
    const old = Math.min(same.length, Math.max(0, (held.get(text) ?? 0) - (untouched.get(text) ?? 0)));
    for (const comment of same.slice(old)) own.add(comment);
  }
  return touching.filter(comment => own.has(comment));
}

/**
 * The lines the branch added since its merge base with `rev`, the working tree included, by path,
 * and the path each file the diff reads as renamed comes from; an untracked file maps to 'all'. The
 * diff is read from the merge base, not from `rev`, so a line `rev` changed afterwards is not taken
 * for the branch's. Which old lines git's diff reads as added depends on how it aligns the two
 * texts, so addedHits() counts a comment against the merge base's copy of its file as well.
 */
function addedSince({ root, rev, env }) {
  const base = git(['merge-base', rev, 'HEAD'], { cwd: root, env }).trim();
  const diff = git(
    ['-c', 'core.quotePath=false', 'diff', '--no-color', '--no-ext-diff', '--no-relative', '--src-prefix=a/', '--dst-prefix=b/', '--find-renames', '-U0', base, '--'],
    { cwd: root, env },
  );
  const { added, sources } = readDiff(diff);
  for (const path of git(['ls-files', '-z', '--others', '--exclude-standard'], { cwd: root, env }).split('\0')) {
    if (path) added.set(path, 'all');
  }
  return { base, added, sources };
}

/**
 * The branch's own refused comments on the lines it added since its merge base with `rev`, as
 * ownComments() tells them from old ones, and `held`, how many refused comments on added lines it
 * passed as old. For a file with a refused comment on an added line, the merge base's copy (a
 * renamed file's source path's) is read once with `git show`, with the same git environment, and
 * its comments by the same reader; a file with none costs no git call, and an untracked file, or
 * one the merge base does not hold, is wholly the branch's.
 */
export function addedHits({ root, rev, env }) {
  const { base, added, sources } = addedSince({ root, rev, env });
  const hits = [];
  let read = 0;
  let held = 0;
  for (const [path, lines] of [...added].sort(([a], [b]) => a.localeCompare(b))) {
    const population = populationOf(path);
    const file = join(root, path);
    if (!population || !existsSync(file)) continue;
    read += 1;
    const comments = hitsIn(population, path, readFileSync(file, 'utf8'));
    const touching = ownComments(comments, null, lines);
    if (touching.length === 0) continue;
    let before = null;
    if (lines !== 'all') {
      const source = sources.get(path) ?? path;
      try {
        before = readComments(population, source, git(['show', `${base}:${source}`], { cwd: root, env }));
      } catch {
        before = null;
      }
    }
    const own = ownComments(comments, before, lines);
    held += touching.length - own.length;
    for (const hit of own) hits.push({ path, ...hit });
  }
  return { base, hits, read, held };
}

/** The repository's root, from wherever the script is run inside it. */
function repositoryRoot() {
  return git(['rev-parse', '--show-toplevel'], { cwd: process.cwd() }).trim();
}

/** Every path git tracks or would track (untracked, not ignored), read with `env` when one is given. */
function listedPaths(root, env) {
  const listed = git(['ls-files', '-z', '--cached', '--others', '--exclude-standard'], { cwd: root, env }).split('\0');
  return [...new Set(listed.filter(Boolean))].sort();
}

/** A path with forward slashes, as git lists it. */
function posix(path) {
  return path.split(sep).join('/');
}

/**
 * The files a mode reads: every path in scope, or those the arguments name (a file, or a folder
 * taken as every path in scope under it). Under `--root`, the same repository paths are read from
 * that directory instead. A path outside the scope is refused, never read: that is what keeps a
 * gitignored file out.
 */
function selectFiles(options, root, inScope) {
  const base = options.root ? resolve(options.root) : root;
  const exists = path => existsSync(join(base, path));
  if (options.paths.length === 0) return inScope.filter(exists).map(path => ({ path, file: join(base, path) }));
  const chosen = new Set();
  for (const argument of options.paths) {
    const relativePath = posix(relative(base, resolve(base, argument)));
    if (relativePath.startsWith('..') || isAbsolute(relativePath)) {
      throw new Error(`${argument} is outside ${options.root ? 'the --root directory' : 'the repository'}; copy it under a --root that mirrors the repository's paths`);
    }
    const prefix = relativePath === '' ? '' : `${relativePath}/`;
    const matches = inScope.filter(path => path === relativePath || path.startsWith(prefix));
    if (matches.length === 0) throw new Error(`${argument}: no file in scope; a gitignored path, or one the rule does not reach, is never read`);
    for (const path of matches) if (exists(path)) chosen.add(path);
  }
  return [...chosen].sort().map(path => ({ path, file: join(base, path) }));
}

/** Where a stylesheet's `@use` and `@import` are looked for: beside it, in the theme, in node_modules. */
function loadPathsFor(file, path, root) {
  return [dirname(file), dirname(join(root, path)), join(root, 'src/theme'), join(root, 'node_modules')];
}

/** The arguments, read: one mode flag, its value, `--dry-run`, `--root <dir>` and paths. */
function parseArguments(argv) {
  const options = { paths: [] };
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    const value = () => {
      const next = argv[index + 1];
      if (next === undefined || next.startsWith('--')) throw new Error(`${argument} takes a value`);
      index += 1;
      return next;
    };
    if (argument === '--self-test') options.selfTest = true;
    else if (argument === '--added') options.added = value();
    else if (argument === '--prove') options.prove = value();
    else if (argument === '--root') options.root = value();
    else if (argument === '--report') options.report = true;
    else if (argument === '--to-jsdoc') options.toJsDoc = true;
    else if (argument === '--write') options.write = true;
    else if (argument === '--dry-run') options.dryRun = true;
    else if (argument.startsWith('--')) throw new Error(`unknown option ${argument}`);
    else options.paths.push(argument);
  }
  const modes = ['selfTest', 'added', 'prove', 'report', 'toJsDoc', 'write'].filter(mode => options[mode] !== undefined);
  if (modes.length > 1) throw new Error('give one mode at a time');
  if (options.dryRun && !options.write && !options.toJsDoc) throw new Error('--dry-run goes with --write or --to-jsdoc');
  return options;
}

/** `count` and its noun, the noun plural but for one. */
function counted(count, noun) {
  return `${count} ${noun}${count === 1 ? '' : 's'}`;
}

/** Counts by kind, as the summaries print them. */
function countsByKind(comments) {
  const counts = new Map();
  for (const comment of comments) counts.set(comment.kind, (counts.get(comment.kind) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1]).map(([kind, count]) => `${kind} ${count}`).join(', ');
}

/**
 * The default mode: every refused comment in the files read, and every folder holding a file of a
 * kind the rule reads that its scope does not name, whatever paths were asked for.
 */
function runAll(options, root, inScope, unread = []) {
  const files = selectFiles(options, root, inScope);
  const unnamed = unreadMessage(unread);
  const hits = [];
  const filesWithHits = new Set();
  for (const { path, file } of files) {
    for (const hit of hitsIn(populationOf(path), path, readFileSync(file, 'utf8'))) {
      hits.push({ path, ...hit });
      filesWithHits.add(path);
    }
  }
  if (hits.length === 0) {
    console.log(`comments:check: no comment but JSDoc and the listed directives, across ${counted(files.length, 'file')} in scope.`);
    for (const line of unnamed) console.error(line);
    return unnamed.length > 0 ? 1 : 0;
  }
  console.log(hits.map(hit => `${hit.path}:${hit.from} ${hit.kind}`).join('\n'));
  console.error(`\ncomments:check: ${counted(hits.length, 'comment')} in ${filesWithHits.size} of ${counted(files.length, 'file')} (${countsByKind(hits)}).`);
  console.error(`Move what a comment knows into JSDoc, a spec title, a withContext or a doc, then delete it; see ${DOC}.`);
  for (const line of unnamed) console.error(line);
  return 1;
}

/**
 * What --added prints, `out` to standard output and `err` to standard error, and the exit code it
 * leaves. Its summary counts the old comments on added lines that the merge base already held, so
 * a pass is not read as there being no comment on those lines at all; when there are none it says
 * nothing of them. The hint under a failure says what --added refuses: a new or changed comment
 * that is not JSDoc or a listed directive, while one the merge base already held stays until the
 * sweep.
 */
function addedSummary({ shown, hits, read, held }) {
  const old = held === 0 ? '' : ` ${counted(held, 'old one')} the merge base already held`;
  if (hits.length === 0) {
    return { code: 0, out: [`comments:check: no comment on a line added since ${shown}${old && ` but${old}`}, across ${counted(read, 'changed file')} in scope.`], err: [] };
  }
  return {
    code: 1,
    out: [hits.map(hit => `${hit.path}:${hit.from} ${hit.kind}`).join('\n')],
    err: [
      `\ncomments:check: ${counted(hits.length, 'comment')} on lines added since ${shown} (${countsByKind(hits)})${old && `, besides${old}`}.`,
      `A new or changed comment is JSDoc or a listed directive; one the merge base already held stays until the sweep; see ${DOC}.`,
    ],
  };
}

/** --added: the branch's own refused comments on the lines it added. */
function runAdded(options, root, env) {
  const { base, hits, read, held } = addedHits({ root, rev: options.added, env });
  const summary = addedSummary({ shown: `${options.added} (merge base ${base.slice(0, 8)})`, hits, read, held });
  for (const line of summary.out) console.log(line);
  for (const line of summary.err) console.error(line);
  return summary.code;
}

/** --report: one JSON line per refused block. */
function runReport(options, root, inScope) {
  const owners = new Set(inScope);
  for (const { path, file } of selectFiles(options, root, inScope)) {
    for (const row of reportBlocks(populationOf(path), path, readFileSync(file, 'utf8'), owners)) console.log(JSON.stringify(row));
  }
  return 0;
}

/** --to-jsdoc: each run above a module- or class-level declaration becomes its JSDoc, proved first. */
function runToJsDoc(options, root, inScope) {
  const totals = { files: 0, runs: 0, merged: 0, refused: 0 };
  for (const { path, file } of selectFiles(options, root, inScope)) {
    if (populationOf(path) !== 'ts') continue;
    const before = readFileSync(file, 'utf8');
    const conversion = convertRuns(path, before);
    if (conversion.runs === 0) continue;
    const proof = verifyJsDoc(path, before, conversion, { loadPaths: loadPathsFor(file, path, root) });
    if (!proof.ok) {
      totals.refused += 1;
      console.error(`refused ${path}: ${proof.reason}`);
      continue;
    }
    totals.files += 1;
    totals.runs += conversion.runs;
    totals.merged += conversion.merged;
    if (!options.dryRun) writeFileSync(file, conversion.text);
  }
  const verb = options.dryRun ? 'would become' : 'became';
  console.log(`comments:check --to-jsdoc${options.dryRun ? ' --dry-run' : ''}: ${totals.runs} run(s) in ${totals.files} file(s) ${verb} JSDoc (${totals.merged} merged into one there), proved equal; ${totals.refused} file(s) refused.`);
  return totals.refused > 0 ? 1 : 0;
}

/** --write: every refused comment deleted, each file proved and read again before it is written. */
function runWrite(options, root, inScope) {
  const totals = new Map();
  const tally = population => {
    if (!totals.has(population)) totals.set(population, { read: 0, stripped: 0, comments: 0, refused: 0, kept: 0 });
    return totals.get(population);
  };
  for (const { path, file } of selectFiles(options, root, inScope)) {
    const population = populationOf(path);
    const counts = tally(population);
    counts.read += 1;
    const before = readFileSync(file, 'utf8');
    const strip = stripComments(population, path, before);
    for (const comment of strip.kept) console.error(`kept ${path}:${comment.from} directive: give it its reason; a strip does not delete a directive`);
    counts.kept += strip.kept.length;
    if (strip.removed === 0) continue;
    const proof = verifyStrip(population, path, before, strip.text, { loadPaths: loadPathsFor(file, path, root) });
    if (!proof.ok) {
      counts.refused += 1;
      console.error(`refused ${path}: ${proof.reason}`);
      continue;
    }
    counts.stripped += 1;
    counts.comments += strip.removed;
    if (!options.dryRun) writeFileSync(file, strip.text);
  }
  const verb = options.dryRun ? 'would be stripped' : 'stripped';
  console.log(`comments:check --write${options.dryRun ? ' --dry-run' : ''}:`);
  let failed = false;
  for (const [population, counts] of [...totals].sort()) {
    console.log(`  ${population.padEnd(6)} ${counts.read} read, ${counts.stripped} ${verb} of ${counts.comments} comment(s) and proved equal, ${counts.refused} refused, ${counts.kept} directive(s) kept for a reason`);
    failed ||= counts.refused > 0 || counts.kept > 0;
  }
  return failed ? 1 : 0;
}

/**
 * --prove: each file against its version at `rev`. Git runs with `env`, the process's own when none
 * is given; the self-test passes one without the caller's GIT_ variables, as it does for --added.
 */
function runProve(options, root, inScope, env) {
  const rev = options.prove;
  let files;
  if (options.paths.length > 0 || options.root) {
    files = selectFiles(options, root, inScope);
  } else {
    const changed = new Set(git(['diff', '--name-only', '-z', '--no-renames', rev, '--'], { cwd: root, env }).split('\0').filter(Boolean));
    files = inScope.filter(path => changed.has(path) && existsSync(join(root, path))).map(path => ({ path, file: join(root, path) }));
  }
  const totals = new Map();
  let failed = false;
  for (const { path, file } of files) {
    const population = populationOf(path);
    if (!totals.has(population)) totals.set(population, { equal: 0, differ: 0, fresh: 0 });
    const counts = totals.get(population);
    let before;
    try {
      before = git(['show', `${rev}:${path}`], { cwd: root, env });
    } catch {
      counts.fresh += 1;
      continue;
    }
    const proof = prove(population, path, before, readFileSync(file, 'utf8'), { loadPaths: loadPathsFor(file, path, root) });
    if (proof.ok) {
      counts.equal += 1;
    } else {
      counts.differ += 1;
      failed = true;
      console.error(`differs ${path}: ${proof.reason}`);
    }
  }
  console.log(`comments:check --prove ${rev}: ${files.length} file(s)`);
  for (const [population, counts] of [...totals].sort()) {
    console.log(`  ${population.padEnd(6)} ${counts.equal} equal, ${counts.differ} differ, ${counts.fresh} not at ${rev}`);
  }
  return failed ? 1 : 0;
}

/**
 * One mode run over the repository at `root`, and the exit code it leaves. The paths are listed
 * once, by git, run with `env` when one is given: the self-test passes its fixture's.
 */
function runMode(options, root, env) {
  if (options.added) return runAdded(options, root, env);
  const listed = listedPaths(root, env);
  const inScope = listed.filter(path => populationOf(path));
  if (options.report) return runReport(options, root, inScope);
  if (options.toJsDoc) return runToJsDoc(options, root, inScope);
  if (options.write) return runWrite(options, root, inScope);
  if (options.prove) return runProve(options, root, inScope, env);
  return runAll(options, root, inScope, unreadFolders(listed));
}

/** The command line: one mode, its options, and the exit code it leaves. */
function main(argv) {
  let options;
  try {
    options = parseArguments(argv);
  } catch (error) {
    console.error(`comments:check: ${error.message}`);
    process.exitCode = 2;
    return;
  }
  if (options.selfTest) {
    selfTest();
    return;
  }
  try {
    process.exitCode = runMode(options, repositoryRoot());
  } catch (error) {
    console.error(`comments:check: ${error.message}`);
    process.exitCode = 2;
  }
}

/**
 * The environment the --added fixture runs git with, under a scratch directory: `base` without a
 * single `GIT_` variable, then the fixture's own config, author and committer. Git exports GIT_DIR
 * and GIT_INDEX_FILE to a hook, and GIT_DIR to a `rebase -x` command in a linked worktree; kept,
 * they would point the fixture's init, add, commit and checkout at the caller's repository, its
 * index overwritten and its branch moved, and a hook running the self-test would run itself again.
 */
function fixtureEnv(base, scratch) {
  return {
    ...Object.fromEntries(Object.entries(base).filter(([key]) => !key.startsWith('GIT_'))),
    GIT_CONFIG_GLOBAL: join(scratch, 'gitconfig'),
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_AUTHOR_NAME: 'Fixture',
    GIT_AUTHOR_EMAIL: 'fixture@example.test',
    GIT_COMMITTER_NAME: 'Fixture',
    GIT_COMMITTER_EMAIL: 'fixture@example.test',
  };
}

/**
 * Runs `read` with GIT_DIR and GIT_INDEX_FILE naming the caller's repository in this process's own
 * environment, as a hook has them, and puts both back as they were after, an unset one unset again.
 * A git call of --added's that left the fixture's env out would then read the caller's repository,
 * which holds none of the fixture's commits, so the fixture's answer pins that every call passes it.
 */
function underCallersGit(caller, read) {
  const saved = { GIT_DIR: process.env.GIT_DIR, GIT_INDEX_FILE: process.env.GIT_INDEX_FILE };
  try {
    process.env.GIT_DIR = join(caller, '.git');
    process.env.GIT_INDEX_FILE = join(caller, '.git', 'index');
    return read();
  } finally {
    for (const [name, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  }
}

/** Fixture source from its lines. */
function src(...lines) {
  return `${lines.join('\n')}\n`;
}

/** The refused comments of a fixture as `line kind`. */
function kindsOf(path, text) {
  return hitsIn(populationOf(path) ?? 'ts', path, text).map(comment => `${comment.from} ${comment.kind}`);
}

const MIXED = {
  'src/app/a.ts': src(
    "import { x } from 'y';",
    '',
    '// a note',
    "const a = 'x // y'; // why",
    'const r = /\\/\\/ x/g, s = /[/*]/;',
    'const t = `a ${x} // b /* c */`;',
    '',
    '/* a block */',
    '',
    'export function f(): number {',
    '  // first',
    '',
    '  return typeof/* x */a === "string" ? 1 : 2;',
    '}',
  ),
  'src/app/a.component.html': src('<div>', '  <!-- a note -->', '  <span>https://x.test/a</span>', '</div>'),
  'src/app/a.component.scss': src(
    '.a {',
    '  // a note',
    '  color: red; /* why */',
    '  background: url(//x.test/a.png);',
    '}',
  ),
  'ios/App/App/A.swift': src('import Foundation', '', '// a note', 'let a = "// not" // why', '', '/// The b.', 'let b = 1'),
  'scripts/a.sh': src('#!/bin/bash', '# a note', 'echo "a # not" $# ${#x} # why'),
  'a.rules': src(
    "rules_version = '2';",
    '',
    '// a note',
    'service cloud.firestore {',
    '  // first',
    '',
    '  match /a/{id=**} { // why',
    "    allow read: if resource.data.url.matches('https?://.*'); /* a block */",
    '',
    '    // last',
    '  }',
    '}',
  ),
};

function selfTest() {
  const cases = [];
  function check(name, actual, expected) {
    cases.push({ name, ok: JSON.stringify(actual) === JSON.stringify(expected), actual, expected });
  }

  const linked = { '/repo/scripts/check-comments.mjs': '/repo/scripts/check-comments.mjs', '/tmp/link.mjs': '/repo/scripts/check-comments.mjs', '/tmp/other.mjs': '/tmp/other.mjs' };
  const resolved = path => {
    if (!Object.hasOwn(linked, path)) throw new Error(`no such file ${path}`);
    return linked[path];
  };
  check(
    'the script is run when node is given its own path or a symlink to it, and not when given another file, a path that does not resolve, or none',
    ['/repo/scripts/check-comments.mjs', '/tmp/link.mjs', '/tmp/other.mjs', '/tmp/gone.mjs', undefined].map(given => isEntryPoint('file:///repo/scripts/check-comments.mjs', given, resolved)),
    [true, true, false, false, false],
  );
  check(
    'a file of a kind the rule reads, in a folder its scope does not name or in an unread part of one it names, is listed under its top-level folder, and what the rule reads, leaves out by name or has no reader for is not',
    unreadFolders(['tools/b/c.ts', 'tools/a.mjs', 'tools/data.json', 'src/a.ts', 'src/a.json', 'docs/x.html', 'docs/tools/a.mjs', 'docs/tools/a.ts', 'functions/build.mjs', 'functions/src/a.ts', 'public/extra.js', 'public/share-target-sw.js', 'ios/App/CapApp-SPM/Package.swift', 'ios/App/App/A.swift', 'ios/App/a.html', 'README.md', '.github/workflows/ci.yml', '.github/scripts/a.cjs', 'page.html', 'eslint.config.js']),
    [
      { folder: '.github/', paths: ['.github/scripts/a.cjs'] },
      { folder: 'docs/', paths: ['docs/tools/a.ts'] },
      { folder: 'functions/', paths: ['functions/build.mjs'] },
      { folder: 'ios/', paths: ['ios/App/a.html'] },
      { folder: 'public/', paths: ['public/extra.js'] },
      { folder: 'the root', paths: ['page.html'] },
      { folder: 'tools/', paths: ['tools/a.mjs', 'tools/b/c.ts'] },
    ],
  );
  check(
    'a stylesheet under docs/ is listed, since no page there has one to leave out',
    unreadFolders(['docs/model-probe/page.scss', 'docs/x.html']),
    [{ folder: 'docs/', paths: ['docs/model-probe/page.scss'] }],
  );
  check('each entry of the files left out names where, which kinds and why', LEFT_OUT.filter(entry => !entry.under.endsWith('/') || entry.extensions.size === 0 || entry.reason.trim().length < 20), []);
  check(
    'reads the introduction\'s template, stylesheet and script, and not its copy or pictures',
    ['landing/template.html', 'landing/landing.css', 'landing/analytics.js', 'landing/copy/en.json', 'landing/img/en/a.webp', 'landing/robots.txt', 'landing/sitemap.xml'].map(populationOf),
    ['html', 'scss', 'ts', null, null, null, null],
  );
  check('reads src/ scripts, templates and stylesheets', ['src/app/a.ts', 'src/app/a.html', 'src/styles.scss', 'src/index.html'].map(populationOf), ['ts', 'html', 'scss', 'html']);
  check(
    'reads the scripts, functions, docs tools, root configs, worker, shell and Swift',
    ['scripts/check-x.mjs', 'functions/src/a.ts', 'docs/ui-audit/tools/a.mjs', 'docs/ui-audit/tools/probes/p1.js', 'eslint.config.js', 'capacitor.config.ts', 'public/share-target-sw.js', 'scripts/a.sh', 'ios/App/App/AppDelegate.swift'].map(populationOf),
    ['ts', 'ts', 'ts', 'ts', 'ts', 'ts', 'ts', 'shell', 'swift'],
  );
  check('reads the security rules, both files at the root and one in a folder', ['firestore.rules', 'storage.rules', 'functions/a.rules'].map(populationOf), ['rules', 'rules', 'rules']);
  check(
    'leaves out data, configuration, generated files, and every file under docs/ but a .mjs or .js tool script',
    ['src/assets/i18n/en.json', '.github/workflows/ci.yml', 'ios/App/App/Info.plist', 'ios/App/HomeAccountWidget/en.lproj/Localizable.strings', 'ios/App/CapApp-SPM/Package.swift', 'ios/App/App.xcodeproj/project.pbxproj', 'package-lock.json', 'tsconfig.json', 'docs/e2e.md', 'docs/model-probe/receipts.html', 'docs/a.cjs', 'docs/a.ts', 'public/manifest.json'].map(populationOf),
    [null, null, null, null, null, null, null, null, null, null, null, null, null],
  );

  check("a `//` and a `<!--` inside strings are text", kindsOf('src/app/a.ts', src("const a = 'x // y';", 'const b = "<!-- not a comment -->";', "const c = 'a /* b */ c';")), []);
  check('a template literal with a substitution is text, a `//` after it included', kindsOf('src/app/a.ts', src("const d = `a ${x} // b /* c */ ${'//'} e`;")), []);
  check('a regular expression is text', kindsOf('src/app/a.ts', src('const r = /\\/\\/ x/g;', 'const s = /[/*]/;', 'const t = /a*\\//;')), []);
  check("an https:// URL in a script's string is text", kindsOf('src/app/a.ts', src("const u = 'https://x.test/a';")), []);
  check("an https:// URL in a template is text", kindsOf('src/app/a.html', src('<a href="https://x.test/a">https://x.test/b</a>')), []);
  check('an https:// URL in a stylesheet is text', kindsOf('src/app/a.scss', src('.a { background: url("https://x.test/a.png"); }')), []);
  check('an unquoted url(//x.test/a.png) is text', kindsOf('src/app/a.scss', src('.a { background: url(//x.test/a.png); }', '.b { background: url(#{$base}//b.png); }')), []);
  check(
    'a JSDoc on a declaration at depth 0 is JSDoc',
    kindsOf('src/app/a.ts', src(
      "import { x } from 'y';",
      '/** A. */',
      'export function a(): void {}',
      '/** B. */',
      'export class B {',
      '  /** A field. */',
      '  field = 1;',
      '  /** A method. */',
      '  method(): void {}',
      '  /** An accessor. */',
      '  get value(): number {',
      '    return 1;',
      '  }',
      '}',
      '/** An interface. */',
      'interface C {',
      '  /** A member. */',
      '  x: number;',
      '}',
      '/** A type. */',
      'type D = 1;',
      '/** An enum. */',
      'enum E {',
      '  /** A member. */',
      '  A,',
      '}',
      '/** A namespace. */',
      'namespace F {}',
      'const o = {',
      '  /** A property. */',
      '  p: 1,',
      '};',
      '/** A decorated class. */',
      "@Component({ selector: 'g' })",
      'export class G {}',
    )),
    [],
  );
  check(
    'a JSDoc on a declaration inside a function is JSDoc',
    kindsOf('src/app/a.ts', src(
      "import { x } from 'y';",
      'export function a(): void {',
      '  /** The count. */',
      '  const count = 1;',
      '  /** A helper. */',
      '  function inner(): void {}',
      '}',
    )),
    [],
  );
  check('the one file overview, after a shebang, is JSDoc', kindsOf('scripts/a.mjs', src('#!/usr/bin/env node', '/**', ' * Overview.', ' */', '', "import { x } from 'y';", 'x();')), []);
  check(
    "each of a script's directives stays",
    kindsOf('src/app/a.ts', src(
      '// @ts-check',
      '/// <reference types="jasmine" />',
      "import { x } from 'y';",
      '// eslint-disable-next-line no-console -- the fixture prints',
      'console.log(x);',
      'console.log(x); // eslint-disable-line no-console -- the fixture prints on this line',
      '/* eslint-disable no-console -- a block of prints */',
      'console.log(x);',
      '/* eslint-enable no-console */',
      '// @ts-expect-error the key is required, so the call cannot leave it out',
      'x({});',
      "const colour = '#fff'; // colors:allow(brand) the brand's own mark",
      "// colors:allow-start(brand) the brand's own marks",
      "const more = ['#000'];",
      '// colors:allow-end',
    )),
    [],
  );
  check("a JavaScript `@type` block stays", kindsOf('tailwind.config.js', src('/** Overview. */', "const a = require('a');", "/** @type {import('tailwindcss').Config} */", 'module.exports = {};')), []);
  check(
    'a JavaScript `@type` block written over several lines stays',
    kindsOf('tailwind.config.js', src('/** Overview. */', "const a = require('a');", '/**', " * @type {import('tailwindcss').Config}", ' */', 'module.exports = {};')),
    [],
  );
  const markedScript = src(
    "import { x } from 'y';",
    "const c = '#fff'; // brand mark, colors:allow(brand) the provider's own logo",
    '/*',
    ' * The seeded categories.',
    ' * colors:allow-start(category-data) their own fills',
    ' */',
    "const d = ['#000'];",
    '// the end of them: colors:allow-end',
  );
  const markedStylesheet = src('/* the drawer slides in: direction:physical, it enters from the edge */', '@keyframes s { from { left: 0; } }');
  const markedTemplate = src("<!-- the bar's own fill, colors:allow(category-data) the category's colour -->", '<svg></svg>');
  check(
    'a house marker anywhere in a comment, on any of its lines, stays, as colors:check and direction:check find it there',
    [kindsOf('src/app/a.ts', markedScript), kindsOf('src/app/a.scss', markedStylesheet), kindsOf('src/app/a.html', markedTemplate)],
    [[], [], []],
  );
  const unreasoned = src(
    "import { x } from 'y';",
    "const c = '#fff'; // brand mark, colors:allow(brand)",
    '/*',
    ' * colors:allow-start(brand)',
    ' * the reason, a line below the marker, where colors:check does not read it',
    ' */',
    "const d = ['#000'];",
    '// colors:allow-end',
  );
  check(
    'a house marker anywhere in a comment with no reason on its line is a directive hit',
    [kindsOf('src/app/a.ts', unreasoned), kindsOf('src/app/a.scss', src('/* the drawer: direction:physical */', '.a { left: 0; }'))],
    [['2 directive', '3 directive'], ['1 directive']],
  );
  check(
    "a template's directives stay",
    kindsOf('src/app/a.html', src(
      '<!-- eslint-disable-next-line @angular-eslint/template/alt-text -- the fixture is the defect -->',
      '<img src="a.png" />',
      "<!-- colors:allow-start(brand) the mark's own colours -->",
      '<svg></svg>',
      '<!-- colors:allow-end -->',
      '<!-- direction:physical the drawer slides in from the left -->',
      '<div></div>',
    )),
    [],
  );
  check(
    'an `eslint-enable` stays with no reason of its own, in a script and a template: it closes a block whose `eslint-disable` gave one',
    [
      kindsOf('src/app/a.ts', src("import { x } from 'y';", '/* eslint-disable no-console -- a block of prints */', 'console.log(x);', '/* eslint-enable no-console */')),
      kindsOf('src/app/a.html', src('<!-- eslint-disable @angular-eslint/template/alt-text -- the fixtures are the defect -->', '<img src="a.png" />', '<!-- eslint-enable @angular-eslint/template/alt-text -->')),
    ],
    [[], []],
  );
  check(
    "a stylesheet's house markers stay",
    kindsOf('src/app/a.scss', src(
      '// colors:allow-start(scrim) a veil over a photo',
      '.a { color: #000; }',
      '// colors:allow-end',
      '/* direction:physical — the drawer slides from the left */',
      '@keyframes s { from { left: 0; } }',
    )),
    [],
  );
  check(
    'a `///` run directly above a Swift declaration stays',
    kindsOf('ios/App/App/A.swift', src(
      'import Foundation',
      '',
      '/// A store.',
      '/// It keeps things.',
      '@objc(Store)',
      'final class Store {',
      '    /// The count.',
      '    static let count = 1',
      '    /// Reads it.',
      '    private(set) var read = 0',
      '    /// Read the old way, above an attribute whose message holds parentheses and an escaped quote.',
      '    @available(*, deprecated, message: "use (b), not \\")\\"")',
      '    func a() {}',
      '    /// Its path, above an attribute holding a call.',
      '    @Argument(transform: URL.init(fileURLWithPath:))',
      '    var path: URL',
      '    /// On the same line as its attribute.',
      '    @available(*, deprecated, message: "use (b)") func c() {}',
      '}',
    )),
    [],
  );
  const swiftLiterals = ['let a = """', '    a " b // inside', '    """', 'let b = #"a "// x" b"#', 'let c = "\\("//") x"'];
  const swiftNested = src(...swiftLiterals, '/* outer /* inner */ still outer */', 'let d = 1');
  check('a Swift `"""` block, a raw string with quotes inside and an interpolation are text, and a block comment nests', kindsOf('ios/App/App/A.swift', swiftNested), ['6 block']);
  check('a shebang is not a comment, though it holds a `//`', [kindsOf('scripts/a.mjs', src('#!/usr/bin//env node', 'console.log(1);')), kindsOf('scripts/a.sh', src('#!/bin/bash', 'echo hi'))], [[], []]);
  check(
    'a shell `#` after a space inside quotes, in `$#` or `${#x}`, or inside a word is not a comment',
    kindsOf('scripts/a.sh', src('#!/bin/bash', 'echo "a # not" \'b #neither\' $# ${#x} a#b', 'cat <<EOF', '# heredoc text', 'EOF')),
    [],
  );
  const rulesLiterals = [
    "allow read: if url.matches('https?://.*');",
    'allow read: if url == "http://a.test/*" || a == \'it\\\'s // not\' || b == "\\"// nor";',
    'match /a/$(b)/{c=**} { allow read: if get(/databases/(default)/documents/a/$(b)).data.x > 4 / 2; }',
  ];
  check(
    'a `//` or a `/*` in a rules string is text, in either quote and past an escaped one, and a path or a division is code',
    kindsOf('firestore.rules', src(...rulesLiterals, '// a note')),
    ['4 line'],
  );
  check(
    'a rules string left open ends with its line, so the comments under it are still found',
    kindsOf('firestore.rules', src("allow read: if a == 'b;", '// a note')),
    ['2 line'],
  );
  const shellQuoting = ["echo $'it\\'s # not a comment'", 'echo $((1 << shift))', '(( n = (n << 1) << shift ))'];
  check(
    "a shell `$'…'` holds its escaped quote, a `$$` before a plain quote is the pid, and a `<<` in arithmetic is a shift, not a heredoc",
    kindsOf('scripts/a.sh', src('#!/bin/bash', ...shellQuoting, "echo $$'a\\' # after the pid, a backslash in plain quotes", '# a note')),
    ['5 trailing', '6 line'],
  );
  const heredocs = [
    ['cat <<\\EOF', '# one', 'EOF'],
    ['cat <<-\\EOF', '\t# two', '\tEOF'],
    ['cat <<E\\OF', '# three', 'EOF'],
    ['cat <<E\\', 'OF', '# four', 'EOF'],
    ["cat <<'END TEXT'", '# five', 'END TEXT'],
    ['cat <<E"O"F', '# six', 'EOF'],
    ['cat <<"A\\"B"', '# seven', 'A"B'],
    ['cat <<END-TEXT', '# eight', 'END-TEXT'],
    ['cat <<2', '# nine', '2'],
    ["cat <<$'EOF'", '# ten', 'EOF'],
    ["cat <<$'E\\'F'", '# eleven', "E'F"],
    ['cat <<$"EOF"', '# twelve', 'EOF'],
    ['cat <<""', '# thirteen', ''],
    ['cat << EOF; echo x', '# fourteen', 'EOF'],
  ].flatMap((lines, index) => [...lines, `echo ${index} # after it`]);
  check(
    "a shell heredoc ends where bash ends it, at the delimiter's word with its quotes removed, however it is quoted or spelled",
    kindsOf('scripts/a.sh', src('#!/bin/bash', ...heredocs)),
    heredocs.flatMap((line, index) => (line.endsWith('# after it') ? [`${index + 2} trailing`] : [])),
  );
  check(
    "a shell heredoc delimiter in `$'…'` is decoded as bash decodes it, so the body ends at the decoded word, and one that decodes to two lines never ends",
    [
      kindsOf('scripts/a.sh', src('#!/bin/bash', "cat <<$'\\x41'", '# in the body', 'A', 'echo done # after it')),
      kindsOf('scripts/a.sh', src('#!/bin/bash', "cat <<$'E\\tF\\101'", '# in the body', 'E\tFA', 'echo done # after it')),
      kindsOf('scripts/a.sh', src('#!/bin/bash', "cat <<$'E\\nF'", '# in the body', 'E', 'F', 'nF', 'EnF', '# still the body')),
      kindsOf('scripts/a.sh', src('#!/bin/bash', "cat <<$'E\\qF'", '# in the body', 'E\\qF', 'echo done # after it')),
    ],
    [['5 trailing'], ['5 trailing'], [], ['5 trailing']],
  );
  check(
    'a shell `#` after a blank inside `${…}` is text, on one line or two, and a comment after the closing brace is still a hit',
    kindsOf('scripts/a.sh', src('#!/bin/bash', 'echo ${x:-a #b} c # one', 'echo ${x:- #b}', 'echo ${x/ #/y} ${#x} ${x:-{a #b}}', 'echo ${x:-a', '  #b} d # two', 'f() { echo ${x}; } # three')),
    ['2 trailing', '6 trailing', '7 trailing'],
  );
  check(
    'a shell comment inside backquotes ends at the closing backquote or at its line, whichever comes first, and inside a `${…}` within them it is text',
    hitsIn('shell', 'scripts/a.sh', src('#!/bin/bash', 'echo `echo a # b` c', 'echo `echo a # b', 'echo z` d # e', 'echo `echo ${x:-a #b}` f', 'echo ${x:-`echo a # g`} h', 'echo ${x:-$(echo a # i', ')} j # k', 'echo `echo \\`echo a\\` # x` y')).map(comment => `${comment.from} ${comment.kind} ${comment.text}`),
    ['2 inline # b', '3 trailing # b', '4 trailing # e', '6 inline # g', '7 trailing # i', '8 trailing # k', '9 inline # x'],
  );
  check(
    'a shell `<<<` here-string and a `<<` in `$[…]` arithmetic start no heredoc',
    kindsOf('scripts/a.sh', src('#!/bin/bash', 'cat <<<word', '# a note', 'echo $[n<<shift]', '# another')),
    ['3 line', '5 line'],
  );

  check('a line comment is a hit', kindsOf('src/app/a.ts', src('const a = 1;', '// a note', 'const b = 2;')), ['2 line']);
  check('a trailing comment is a hit', kindsOf('src/app/a.ts', src('const a = 1; // a note')), ['1 trailing']);
  check('a plain block is a hit, alone or inline', kindsOf('src/app/a.ts', src('/* a note */', 'const a = f(1 /* one */, 2);')), ['1 block', '2 inline']);
  check(
    'a `/** */` above `describe(`, `it(` and a loop is a hit',
    kindsOf('src/app/a.spec.ts', src(
      "import { x } from 'y';",
      '/** The suite. */',
      "describe('x', () => {",
      '  /** The case. */',
      "  it('y', () => {",
      '    /** Each. */',
      '    for (const z of [1]) x(z);',
      '  });',
      '});',
    )),
    ['2 jsdoc', '4 jsdoc', '6 jsdoc'],
  );
  check('a second `/** */` above one declaration is a hit', kindsOf('src/app/a.ts', src("import { x } from 'y';", '/** First. */', '/** Second. */', 'export const a = x;')), ['2 jsdoc']);
  check('a second `/** */` before the first statement is a hit: only the first is the file overview', kindsOf('src/app/a.ts', src('/** Overview. */', '/** Another. */', "import { x } from 'y';")), ['2 jsdoc']);
  check(
    'the first `/** */` before the first statement is the file overview whatever that statement is, a `describe(` among them, and one above a later `describe(` is a hit',
    kindsOf('src/app/a.spec.ts', src('/** The suite. */', "describe('x', () => {});", '/** Another. */', "describe('y', () => {});")),
    ['3 jsdoc'],
  );
  check(
    'a `/** */` after the imports is the JSDoc of the undocumented declaration below it, across a blank line too, and a hit above one with its own',
    [
      kindsOf('src/app/a.ts', src("import { x } from 'y';", '/** The module. */', '', 'export const a = x;')),
      kindsOf('src/app/a.ts', src("import { x } from 'y';", '/** The module. */', '', '/** The a. */', 'export const a = x;')),
    ],
    [[], ['2 jsdoc']],
  );
  check('a JSDoc after a decorator, which TypeScript does not attach, is a hit', kindsOf('src/app/a.ts', src("import { x } from 'y';", 'class A {', '  @x()', '  /** After. */', '  value = 1;', '}')), ['4 jsdoc']);
  check(
    'a directive with no reason is a hit',
    kindsOf('src/app/a.ts', src(
      "import { x } from 'y';",
      '// eslint-disable-next-line no-console',
      'console.log(x);',
      '// @ts-expect-error',
      'x();',
      "const c = '#fff'; // colors:allow(brand)",
    )),
    ['2 directive', '4 directive', '6 directive'],
  );
  check(
    'a directive with no reason is a hit in each eslint and colors form',
    kindsOf('src/app/a.ts', src(
      "import { x } from 'y';",
      '/* eslint-disable no-console */',
      'x(); // eslint-disable-line no-console',
      '// colors:allow-start(brand)',
      "const c = ['#000'];",
      '// colors:allow-end',
    )),
    ['2 directive', '3 directive', '4 directive'],
  );
  check('a `@type` block above no declaration in TypeScript is a hit: only JavaScript reads it as a type', kindsOf('src/app/a.ts', src("import { x } from 'y';", '/** @type {number} */', 'x();')), ['2 jsdoc']);
  check('a directive with no reason is a hit in a template and a stylesheet', [kindsOf('src/app/a.html', src('<!-- eslint-disable-next-line x -->', '<img />')), kindsOf('src/app/a.scss', src('/* direction:physical */', '.a { left: 0; }'))], [['1 directive'], ['1 directive']]);
  check('a `/// <reference>` after the first statement is a hit', kindsOf('src/app/a.ts', src("import { x } from 'y';", '/// <reference types="jasmine" />')), ['2 line']);
  check('a template comment is a hit', kindsOf('src/app/a.html', src('<div>', '  <!-- a note -->', '  <span>x</span>', '</div>')), ['2 html']);
  check(
    "a component's inline template comment is a hit, on the file's line",
    kindsOf('src/app/a.component.ts', src(
      "import { Component } from '@angular/core';",
      '@Component({',
      "  selector: 'app-a',",
      '  template: `',
      '    <!-- a note -->',
      '    <b>x</b>',
      '  `,',
      '  styles: [`.a { color: red; /* why */ }`],',
      '})',
      'export class AComponent {}',
    )),
    ['5 html', '8 inline'],
  );
  check(
    "a `//` Angular drops from a binding, an interpolation, a handler or a block's expression is a hit",
    kindsOf('src/app/a.html', src(
      '<button (click)="save() // note" [title]="name // why">{{ total // sum }}</button>',
      '@if (ready // c) {',
      '  <i>x</i>',
      '}',
      '@let v = a // c;',
      '<i (click)="',
      '  save() // note',
      '">{{ v }}</i>',
    )),
    ['1 expression', '1 expression', '1 expression', '2 expression', '5 expression', '7 expression'],
  );
  check(
    "a `//` in an expression's string, or in an attribute that binds nothing, is text",
    kindsOf('src/app/a.html', src(`<a title="a // b" [href]="'https://x.test/a'">{{ 'x // y' }} {{ "a//" + b }}</a>`)),
    [],
  );
  check(
    "a component's inline template expression comment is a hit, on the file's line",
    kindsOf('src/app/a.component.ts', src("import { Component } from '@angular/core';", '@Component({', "  selector: 'app-a',", '  template: `<b>{{ a // b }}</b>`,', '})', 'export class AComponent {}')),
    ['4 expression'],
  );
  const hosted = (decorator, ...bindings) => src(`import { ${decorator} } from '@angular/core';`, `@${decorator}({`, "  selector: 'app-a',", '  host: {', ...bindings.map(binding => `    ${binding},`), '  },', '})', 'export class A {}');
  check(
    "a `//` Angular drops from a `host:` binding or listener of a component or a directive is a hit, on the binding's line",
    [
      kindsOf('src/app/a.component.ts', hosted('Component', "'[class.on]': 'on() // why'", "'(click)': 'toggle() // note'", "'[attr.title]': `name // why`")),
      kindsOf('src/app/a.directive.ts', hosted('Directive', "'[class.on]': 'on()'", "'(keydown.enter)': \"go($event) // it's the one key\"")),
    ],
    [['5 expression', '6 expression', '7 expression'], ['6 expression']],
  );
  check(
    "a `//` in a `host:` attribute that binds nothing, in a string inside a host expression, or in a `host` object that is no component's or directive's, is text",
    [
      kindsOf('src/app/a.component.ts', hosted('Component', "'data-href': 'https://x.test/a'", "'[attr.href]': \"'https://x.test/a'\"", "'[attr.title]': 'a + \\'//\\' + b'", "class: 'a // b'")),
      kindsOf('src/app/a.ts', src('export const options = {', '  host: {', "    '[class.on]': 'on() // why',", '  },', '};')),
    ],
    [[], []],
  );
  const hostComment = hosted('Component', "'[class.on]': 'on() // why'");
  check(
    '--write: a file whose `host:` binding holds a comment is refused, since the string it stands in prints differently once cut',
    [stripComments('ts', 'src/app/a.component.ts', hostComment).text.includes("'on()'"), /^prints differently/.test(prove('ts', 'src/app/a.component.ts', hostComment, stripComments('ts', 'src/app/a.component.ts', hostComment).text, {}).reason ?? '')],
    [true, true],
  );
  check(
    "an `overrideComponent` call's `set` template and `add` styles are read, and their comments are hits",
    kindsOf('src/app/a.spec.ts', src(
      "import { TestBed } from '@angular/core/testing';",
      "TestBed.overrideComponent(A, { set: { template: '<!-- x --><b>y</b>' } });",
      "TestBed.overrideComponent(B, { add: { styles: ['.b { color: red; /* why */ }'] } });",
    )),
    ['2 html', '3 inline'],
  );
  check(
    "a component's `styles:` given as one string is read, and its comment is a hit",
    kindsOf('src/app/a.component.ts', src("import { Component } from '@angular/core';", "@Component({ selector: 'a', template: '', styles: '.a { color: red; /* why */ }' })", 'export class A {}')),
    ['2 inline'],
  );
  check("a `<!--` in a string that is not a component's template is text", kindsOf('src/app/a.ts', src("const data = { template: '<!-- x -->' };")), []);
  check('an SCSS `//` and `/* */` are hits', kindsOf('src/app/a.scss', src('.a {', '  // a note', '  color: red; /* why */', '}', '/* a block */')), ['2 line', '3 trailing', '5 block']);
  check(
    'a Swift `//`, `// MARK:`, trailing comment and stray `///` are hits',
    kindsOf('ios/App/App/A.swift', src('import Foundation', '', '// MARK: Reading', '// a note', 'let a = 1 // why', '/// Not above a declaration.', '', 'func f() {}')),
    ['3 mark', '4 line', '5 trailing', '6 doc'],
  );
  check(
    'a rules `//` is a hit alone or trailing, and so is a `/* */`, inline and over lines, and a `/** */`, since the rules language has no JSDoc',
    kindsOf('firestore.rules', src('// a note', 'service cloud.firestore { // why', '  allow read: if /* now */ true;', '  /* one', '     two */', '  /** A. */', '  function a() { return true; }', '}')),
    ['1 line', '2 trailing', '3 inline', '4 block', '6 block'],
  );
  check('a shell `#` is a hit, alone or trailing', kindsOf('scripts/a.sh', src('#!/bin/bash', '# a note', 'echo hi # why')), ['2 line', '3 trailing']);

  const strip = (path, text) => stripComments(populationOf(path), path, text).text;
  check('--write: a comment-only line goes whole', strip('src/app/a.ts', src('const a = 1;', '// note', 'const b = 2;')), src('const a = 1;', 'const b = 2;'));
  check('--write: a trailing comment goes with the space before it', strip('src/app/a.ts', src('const a = 1; // note', 'const b = 2;   /* why */')), src('const a = 1;', 'const b = 2;'));
  check('--write: an inline comment leaves one space where words would meet', strip('src/app/a.ts', src('const a = typeof/* x */b;', 'f(1 /* one */, 2);')), src('const a = typeof b;', 'f(1, 2);'));
  check(
    '--write: blank lines are normalised only where a deletion happened',
    strip('src/app/a.ts', src('const a = 1;', '', '', 'const b = 2;', '', '// note', '', 'const c = 3;', 'function f() {', '  // note', '', '  return 1;', '', '  // closing note', '}')),
    src('const a = 1;', '', '', 'const b = 2;', '', 'const c = 3;', 'function f() {', '  return 1;', '}'),
  );
  check('--write: a header comment leaves no blank line at the top', strip('src/app/a.ts', src('// header', '', "import { x } from 'y';")), src("import { x } from 'y';"));
  check(
    '--write: nothing inside a string, template or regex token moves',
    strip('src/app/a.ts', src("const a = 'x // y'; // why", 'const r = /\\/\\/ x/g; /* why */', 'const s = /[/*]/; /* why */', 'const t = `a ${x} // b`; // why')),
    src("const a = 'x // y';", 'const r = /\\/\\/ x/g;', 'const s = /[/*]/;', 'const t = `a ${x} // b`;'),
  );
  check('--write: a template comment goes whole', strip('src/app/a.html', MIXED['src/app/a.component.html']), src('<div>', '  <span>https://x.test/a</span>', '</div>'));
  check('--write: a stylesheet keeps its url and loses its comments', strip('src/app/a.scss', MIXED['src/app/a.component.scss']), src('.a {', '  color: red;', '  background: url(//x.test/a.png);', '}'));
  check('--write: a Swift file keeps its doc line and string', strip('ios/App/App/A.swift', MIXED['ios/App/App/A.swift']), src('import Foundation', '', 'let a = "// not"', '', '/// The b.', 'let b = 1'));
  check('--write: a nested Swift block goes whole, and the literals above it keep every character', strip('ios/App/App/A.swift', swiftNested), src(...swiftLiterals, 'let d = 1'));
  check(
    '--write: a rules file keeps its strings and paths, and its proof takes the strip and no other change',
    [
      strip('a.rules', MIXED['a.rules']),
      strip('firestore.rules', src(...rulesLiterals.map(line => `${line} // why`))),
      prove('rules', 'a.rules', 'allow read: if a; // c\n', 'allow read: if a;\n', {}).ok,
      prove('rules', 'a.rules', 'allow read: if a; // c\n', 'allow read: if b;\n', {}).ok,
      prove('rules', 'a.rules', "a == 'b  c'; // c\n", "a == 'b c';\n", {}).ok,
    ],
    [
      src("rules_version = '2';", '', 'service cloud.firestore {', '  match /a/{id=**} {', "    allow read: if resource.data.url.matches('https?://.*');", '  }', '}'),
      src(...rulesLiterals),
      true,
      false,
      false,
    ],
  );
  check('--write: a shell script keeps its shebang and quoted `#`', strip('scripts/a.sh', MIXED['scripts/a.sh']), src('#!/bin/bash', 'echo "a # not" $# ${#x}'));
  check("--write: a shell `$'…'` and an arithmetic shift keep every character", strip('scripts/a.sh', src('#!/bin/bash', ...shellQuoting, '# a note')), src('#!/bin/bash', ...shellQuoting));
  check(
    '--write: every heredoc body keeps its `#` lines, and only the comments after the heredocs go',
    strip('scripts/a.sh', src('#!/bin/bash', ...heredocs)),
    src('#!/bin/bash', ...heredocs.map(line => line.replace(/ # after it$/, ''))),
  );
  check(
    '--write: a comment holding a house marker anywhere in it is kept, with its reason or without',
    [['src/app/a.ts', markedScript], ['src/app/a.ts', unreasoned], ['src/app/a.scss', markedStylesheet], ['src/app/a.html', markedTemplate]].map(([path, text]) => strip(path, text) === text),
    [true, true, true, true],
  );
  check('--write: a directive with no reason is left for a person to give it one', strip('src/app/a.ts', src("import { x } from 'y';", '// eslint-disable-next-line no-console', 'console.log(x); // why')), src("import { x } from 'y';", '// eslint-disable-next-line no-console', 'console.log(x);'));
  const bound = src('<button (click)="save() // note" [title]="name // why">Total {{ total // sum }} today</button>', '<i (click)="', '  save()', '  // closing note', '">x</i>');
  check(
    '--write: an expression comment goes with the space before it, and the template is taken',
    [strip('src/app/a.html', bound), verifyStrip('html', 'src/app/a.html', bound, strip('src/app/a.html', bound), {}).ok],
    [src('<button (click)="save()" [title]="name">Total {{ total }} today</button>', '<i (click)="', '  save()', '">x</i>'), true],
  );
  const encoded = src('<b [x]="a &amp;&amp; b // c">&amp;', '  {{ y &amp;&amp; z // d }}</b>');
  check(
    '--write: entities and blanks Angular decodes before an expression comment do not move where it is cut',
    [strip('src/app/a.html', encoded), verifyStrip('html', 'src/app/a.html', encoded, strip('src/app/a.html', encoded), {}).ok],
    [src('<b [x]="a &amp;&amp; b">&amp;', '  {{ y &amp;&amp; z }}</b>'), true],
  );
  const keepsDirective = ['src/app/a.ts', src("import { x } from 'y';", '// a note', '// eslint-disable-next-line no-console', 'console.log(x); // why')];
  check(
    '--write is idempotent, on a file the gate still lists a kept directive in as well',
    [...Object.entries(MIXED), keepsDirective].map(([path, text]) => strip(path, strip(path, text)) === strip(path, text)),
    [...Object.keys(MIXED), keepsDirective[0]].map(() => true),
  );
  check('every fixture passes the gate after --write', Object.entries(MIXED).map(([path, text]) => kindsOf(path, strip(path, text))), Object.keys(MIXED).map(() => []));
  check('every fixture proves equal after --write', Object.entries(MIXED).map(([path, text]) => prove(populationOf(path), path, text, strip(path, text), {}).ok), Object.keys(MIXED).map(() => true));

  const component = src(
    "import { Component } from '@angular/core';",
    '',
    '@Component({',
    "  selector: 'app-a',",
    '  template: `',
    '    <!-- the label -->',
    '    <b>x</b>',
    '  `,',
    '  styles: [`.a { color: red; /* why */ }`],',
    '})',
    'export class AComponent {}',
  );
  const componentPath = 'src/app/a.component.ts';
  const proveComponent = after => prove('ts', componentPath, component, after, {});
  check('--prove: a component whose inline template and styles lost their comments is equal', proveComponent(strip(componentPath, component)).ok, true);
  check('--prove: an inline template is compared as a template', /^its inline template: parses to another tree/.test(proveComponent(component.replace('<b>x</b>', '<i>x</i>')).reason ?? ''), true);
  check('--prove: inline styles are compared as a stylesheet', /^its inline styles: compiles to other CSS/.test(proveComponent(component.replace('color: red', 'color: blue')).reason ?? ''), true);
  check('--prove: the rest of the file is compared with those strings masked', /^prints differently with its comments removed/.test(proveComponent(component.replace("'app-a'", "'app-b'")).reason ?? ''), true);
  check('--prove: a deletion that merges two tokens differs', prove('ts', 'src/app/a.ts', 'const a = typeof b;\n', 'const a = typeofb;\n', {}).ok, false);
  const broken = src('const a = ;', '// x');
  check(
    '--prove: a script that does not parse clean after the strip differs, though it met the same syntax error before it, as the printer drops a token the parser skipped',
    [
      strip('src/app/a.ts', broken),
      /^parses with 1 syntax error/.test(prove('ts', 'src/app/a.ts', broken, strip('src/app/a.ts', broken), {}).reason ?? ''),
      prove('ts', 'src/app/a.ts', 'class A { ) }\n', 'class A { ] }\n', {}).ok,
    ],
    [src('const a = ;'), true, false],
  );
  check('--prove: text that a removed comment split and its removal joins differs', prove('html', 'src/app/a.html', 'foo <!-- c --> bar\n', 'foo bar\n', {}).ok, false);
  check('--prove: a stylesheet that compiles to other CSS differs', prove('scss', 'src/app/a.scss', '.a { color: red; }\n', '.a { color: blue; }\n', {}).ok, false);
  check('--prove: a Swift line that changed outside its comments differs', prove('swift', 'ios/App/App/A.swift', 'let a = 1 // c\n', 'let a = 2\n', {}).ok, false);
  const backquoted = src('#!/bin/bash', 'echo `echo hi # x` done', 'echo ${x:-a #b} # y');
  check(
    '--write: a comment inside backquotes goes and its closing backquote stays, a `#` inside `${…}` stays, and bash still parses the strip',
    [strip('scripts/a.sh', backquoted), prove('shell', 'scripts/a.sh', backquoted, strip('scripts/a.sh', backquoted), {}).ok],
    [src('#!/bin/bash', 'echo `echo hi` done', 'echo ${x:-a #b}'), true],
  );
  const based = src('#!/bin/bash', '(( n = 2 # 1 ))');
  check(
    '--prove: a shell strip bash no longer parses differs, though the lexer, taking a `#` after a blank in arithmetic for a comment, reads its lines as equal',
    [strip('scripts/a.sh', based), prove('shell', 'scripts/a.sh', based, strip('scripts/a.sh', based), {})].map(value => (typeof value === 'string' ? value : [value.ok, /^does not parse as bash/.test(value.reason ?? '')])),
    [src('#!/bin/bash', '(( n = 2'), [false, true]],
  );

  const toJsDoc = (text, path = 'src/app/a.ts') => convertRuns(path, text).text;
  check('--to-jsdoc: a one-line run becomes a one-line JSDoc', toJsDoc(src('// The count.', 'export const count = 1;')), src('/** The count. */', 'export const count = 1;'));
  check('--to-jsdoc: a longer run becomes a JSDoc block', toJsDoc(src('// The count.', '// Never negative.', 'export const count = 1;')), src('/**', ' * The count.', ' * Never negative.', ' */', 'export const count = 1;'));
  check(
    '--to-jsdoc: a run ending in eslint-disable-next-line keeps the directive as a line comment under the JSDoc',
    toJsDoc(src('// Reads a thing.', '// eslint-disable-next-line no-console -- the reader prints', 'export function read() {}')),
    src('/** Reads a thing. */', '// eslint-disable-next-line no-console -- the reader prints', 'export function read() {}'),
  );
  check('--to-jsdoc: a run that is only a directive is left alone', toJsDoc(src('// eslint-disable-next-line no-console -- prints', 'export function read() {}')), src('// eslint-disable-next-line no-console -- prints', 'export function read() {}'));
  check(
    "--to-jsdoc: a rule of dashes and the empty lines at a run's ends are dropped, and `*/` is escaped",
    toJsDoc(src('// ----------', '//', '// The count, a */ b.', '//', 'export const count = 1;')),
    src('/** The count, a *\\/ b. */', 'export const count = 1;'),
  );
  check(
    "--to-jsdoc: a rule of dashes or equals signs around a title is dropped, as a rule's own line is, and the title kept as a paragraph of its own",
    [
      toJsDoc(src('// ---- What is watched ------------------', '// Every entry is something to see.', 'export const watch = [];')),
      toJsDoc(src('// === Summary ===', 'export const failed = 0;')),
      toJsDoc(src('// The count.', '// --- Limits ---', '// Never negative.', 'export const count = 1;')),
      toJsDoc(src('// ---- Watched ----', '//', '// Every entry.', 'export const watch = [];')),
    ],
    [
      src('/**', ' * What is watched', ' *', ' * Every entry is something to see.', ' */', 'export const watch = [];'),
      src('/** Summary */', 'export const failed = 0;'),
      src('/**', ' * The count.', ' *', ' * Limits', ' *', ' * Never negative.', ' */', 'export const count = 1;'),
      src('/**', ' * Watched', ' *', ' * Every entry.', ' */', 'export const watch = [];'),
    ],
  );
  check(
    '--to-jsdoc: a line that a rule opens and none closes is prose, and keeps its dashes or equals signs',
    [
      toJsDoc(src('// --- a dash --- inside is prose', 'export const a = 1;')),
      toJsDoc(src('// === compares by identity', 'export const b = 1;')),
    ],
    [
      src('/** --- a dash --- inside is prose */', 'export const a = 1;'),
      src('/** === compares by identity */', 'export const b = 1;'),
    ],
  );
  check(
    '--to-jsdoc: a run under a JSDoc is merged into it after its words, and before tags that stand alone in it',
    [
      toJsDoc(src('/** Reads. */', '// Only once.', 'export function read() {}')),
      toJsDoc(src('/** @param a the thing */', '// Reads.', 'export function read(a: number) {}')),
    ],
    [
      src('/**', ' * Reads.', ' *', ' * Only once.', ' */', 'export function read() {}'),
      src('/**', ' * Reads.', ' *', ' * @param a the thing', ' */', 'export function read(a: number) {}'),
    ],
  );
  check(
    '--to-jsdoc: a run above a JSDoc is merged into it first, as it stood, and before its tags',
    [
      toJsDoc(src('// Only once.', '/**', ' * Reads.', ' * @param a the thing', ' */', 'export function read(a: number) {}')),
      toJsDoc(src('// Reads.', '/** @param a the thing */', 'export function read(a: number) {}')),
    ],
    [
      src('/**', ' * Only once.', ' *', ' * Reads.', ' *', ' * @param a the thing', ' */', 'export function read(a: number) {}'),
      src('/**', ' * Reads.', ' *', ' * @param a the thing', ' */', 'export function read(a: number) {}'),
    ],
  );
  const apart = src("import { x } from 'y';", '/** Overview. */', '', '// The counter.', 'let n = 0;');
  check(
    '--to-jsdoc: a run a blank line under a JSDoc becomes a JSDoc of its own, and the one above keeps only its words',
    [toJsDoc(apart), convertRuns('src/app/a.ts', apart).merged, verifyJsDoc('src/app/a.ts', apart, convertRuns('src/app/a.ts', apart), {}).ok],
    [src("import { x } from 'y';", '/** Overview. */', '', '/** The counter. */', 'let n = 0;'), 0, true],
  );
  check(
    "--to-jsdoc: a class member's run becomes its JSDoc",
    toJsDoc(src('export class A {', '  // The count.', '  count = 1;', '}')),
    src('export class A {', '  /** The count. */', '  count = 1;', '}'),
  );
  check(
    '--to-jsdoc: a run inside a function body, or apart from its declaration, is left alone',
    toJsDoc(src('export function f() {', '  // Inside.', '  const a = 1;', '}', '// Apart.', '', 'export const b = 2;')),
    src('export function f() {', '  // Inside.', '  const a = 1;', '}', '// Apart.', '', 'export const b = 2;'),
  );
  check(
    '--to-jsdoc: an @ word TypeScript would read as a tag stays prose, in backquotes, or escaped where backquotes already hold it',
    toJsDoc(src('// @once, the SDK types `temperature` @deprecated: no', '// plain @Input() (see @if), a@b, @ alone and `x @y`.', 'export const count = 1;')),
    src('/**', ' * `@once`, the SDK types `temperature` `@deprecated`: no', ' * plain `@Input()` (see `@if`), a@b, @ alone and `x \\@y`.', ' */', 'export const count = 1;'),
  );
  check(
    '--to-jsdoc: TypeScript reads no tag in a JSDoc built from prose, so nothing it builds marks a declaration deprecated',
    [
      src('// The SDK types `temperature` @deprecated: models released after it', 'export const models = [];'),
      src('// A computed over a plain @Input() has no producer, and the @for tracks rows.', 'export const a = 1;'),
      src('// @param is a word here', '// and `so @returns` is', 'export function f(a: number) {}'),
    ].map(text => {
      const after = parseScript('src/app/a.ts', toJsDoc(text));
      const declaration = after.statements[0];
      return [ts.getJSDocCommentsAndTags(declaration).some(ts.isJSDoc), ts.getJSDocTags(declaration).length, Boolean(ts.getJSDocDeprecatedTag(declaration))];
    }),
    [[true, 0, false], [true, 0, false], [true, 0, false]],
  );
  const belowImport = [src("import { x } from 'y';", '// The count.', 'export const count = x;'), src("import { x } from 'y';", '/** Reads. */', '// Only once.', 'export function read() {}')];
  check(
    '--to-jsdoc: what it built proves equal and is attached, read by the gate as JSDoc and not as a file overview',
    belowImport.map(text => {
      const after = toJsDoc(text);
      return [prove('ts', 'src/app/a.ts', text, after, {}).ok, readComments('ts', 'src/app/a.ts', after).map(comment => comment.allowed)];
    }),
    [[true, ['jsdoc']], [true, ['jsdoc']]],
  );

  const joined = '<p>foo <!-- c --> bar</p>\n';
  check('--write refuses a template whose strip joins two texts into one', verifyStrip('html', 'src/app/a.html', joined, strip('src/app/a.html', joined), {}).ok, false);
  check('--write refuses a strip that leaves a comment behind', /still holds 1 comment/.test(verifyStrip('ts', 'src/app/a.ts', 'const a = 1; // x\n', 'const a = 1; // x\n', {}).reason ?? ''), true);
  check('--write takes the strip of every fixture', Object.entries(MIXED).map(([path, text]) => verifyStrip(populationOf(path), path, text, strip(path, text), {}).ok), Object.keys(MIXED).map(() => true));
  const bare = src('export const a = 1;');
  check('--to-jsdoc refuses a converted declaration left without an attached JSDoc', verifyJsDoc('src/app/a.ts', bare, { text: bare, converted: [0] }, {}).ok, false);
  check(
    '--to-jsdoc takes what it built',
    belowImport.map(text => verifyJsDoc('src/app/a.ts', text, convertRuns('src/app/a.ts', text), {}).ok),
    [true, true],
  );
  check(
    "--report: a block's row holds its range, kind, text, constraint words, and the declarations around and below it",
    reportBlocks('ts', 'src/app/a.ts', src('export function f() {', '  // never call twice, see docs/x.md', '  return 1;', '}')),
    [{ file: 'src/app/a.ts', range: { from: 2, to: 2 }, kind: 'line', lang: 'ts', text: '// never call twice, see docs/x.md', words: ['never', 'docs/x.md'], declaration: 'function f', above: { kind: 'ReturnStatement', name: null, level: 'body' }, owner: null }],
  );
  check(
    '--report: a run of line comments is one block, and a variable statement below it is named as one',
    reportBlocks('ts', 'src/app/a.ts', src('// one', '// two, after #558', 'export const a = 1;')),
    [{ file: 'src/app/a.ts', range: { from: 1, to: 2 }, kind: 'line', lang: 'ts', text: '// one\n// two, after #558', words: ['after', '#558'], declaration: null, above: { kind: 'VariableStatement', name: 'a', level: 'module' }, owner: null }],
  );
  check(
    "--report: a template's row names the component class beside it",
    reportBlocks('html', 'src/app/a.component.html', src('<!-- must stay first -->', '<b>x</b>'), new Set(['src/app/a.component.ts'])),
    [{ file: 'src/app/a.component.html', range: { from: 1, to: 1 }, kind: 'html', lang: 'html', text: '<!-- must stay first -->', words: ['must'], declaration: null, above: null, owner: 'src/app/a.component.ts' }],
  );
  check(
    '--report: a run in a class names the class around it, the member below it at class level, and an ADR among its words',
    reportBlocks('ts', 'src/app/a.ts', src("import { x } from 'y';", 'export class A {', '  // must run before init, see ADR 0042 and #558', '  // second line', '  count = 1;', '}')).map(({ range, words, declaration, above }) => ({ range, words, declaration, above })),
    [{ range: { from: 3, to: 4 }, words: ['must', 'before', 'ADR 0042', '#558'], declaration: 'class A', above: { kind: 'PropertyDeclaration', name: 'count', level: 'class' } }],
  );
  check(
    '--report: a comment in a spec names the suite and the case it sits in',
    reportBlocks('ts', 'src/app/a.spec.ts', src("describe('x', () => {", "  it('y', () => {", '    // why it waits', '    expect(1).toBe(1);', '  });', '});')).map(row => row.declaration),
    ['describe "x" › it "y"'],
  );
  check(
    "--report: a stylesheet's row names the component class beside it",
    reportBlocks('scss', 'src/app/a.component.scss', src('.a {', '  // a', '  // b', '  color: red;', '}'), new Set(['src/app/a.component.ts'])).map(row => [row.range, row.owner]),
    [[{ from: 2, to: 3 }, 'src/app/a.component.ts']],
  );

  const diff = src(
    'diff --git a/src/a.ts b/src/a.ts',
    'index 1..2 100644',
    '--- a/src/a.ts',
    '+++ b/src/a.ts',
    '@@ -2,0 +3,2 @@',
    '+++ a line that looks like a header',
    '+// added',
    '@@ -9 +11 @@',
    '-old',
    '+new',
  );
  check('--added: reads the lines a diff adds, a header-like added line included', [...(addedLines(diff).get('src/a.ts') ?? [])], [3, 4, 11]);

  const renaming = readDiff(src(
    'diff --git a/src/old.ts b/src/new.ts',
    'similarity index 80%',
    'rename from src/old.ts',
    'rename to src/new.ts',
    'index 1..2 100644',
    '--- a/src/old.ts',
    '+++ b/src/new.ts',
    '@@ -3,3 +3,2 @@',
    '--- a/src/x.ts',
    '--- a/src/y.ts',
    '--- a/src/z.ts',
    '+// a new note',
    '+export const c = 3;',
    'diff --git a/src/b.ts b/src/b.ts',
    'index 3..4 100644',
    '--- a/src/b.ts',
    '+++ b/src/b.ts',
    '@@ -1 +1 @@',
    '-x',
    '+y',
    'diff --git a/src/c.ts b/src/c.ts',
    'new file mode 100644',
    'index 0..5',
    '--- /dev/null',
    '+++ b/src/c.ts',
    '@@ -0,0 +1 @@',
    '+// fresh',
  ));
  check(
    "--added: reads the path a renamed file comes from out of the diff's headers, not out of a deleted line that looks like one, and none for a changed or a new file",
    [[...renaming.sources], [...renaming.added].map(([path, lines]) => [path, [...lines]])],
    [[['src/new.ts', 'src/old.ts']], [['src/new.ts', [3, 4]], ['src/b.ts', [1]], ['src/c.ts', [1]]]],
  );
  const quoted = readDiff(src(
    'diff --git "a/src/tab\\there.ts" b/src/plain.ts',
    'similarity index 58%',
    'rename from "src/tab\\there.ts"',
    'rename to src/plain.ts',
    'index 1..2 100644',
    '--- "a/src/tab\\there.ts"',
    '+++ b/src/plain.ts',
    '@@ -3 +3,2 @@',
    '-  // why it is one',
    '+  if (ready) {',
    '+    // why it is one',
    'diff --git "a/src/a \\"q\\" \\\\ é.ts" "b/src/a \\"q\\" \\\\ é.ts"',
    'index 3..4 100644',
    '--- "a/src/a \\"q\\" \\\\ é.ts"\t',
    '+++ "b/src/a \\"q\\" \\\\ é.ts"\t',
    '@@ -1,0 +2 @@',
    '+// new q',
    'diff --git "a/src/ctl\\001caf\\303\\251.ts" "b/src/ctl\\001caf\\303\\251.ts"',
    'index 5..6 100644',
    '--- "a/src/ctl\\001caf\\303\\251.ts"',
    '+++ "b/src/ctl\\001caf\\303\\251.ts"',
    '@@ -1,0 +2 @@',
    '+// new z',
  ));
  check(
    '--added: reads a path git prints in C quotes, its tab, quote, backslash and other bytes escaped, as the path itself, on either side of a rename',
    [[...quoted.sources], [...quoted.added].map(([path, lines]) => [path, [...lines]])],
    [[['src/plain.ts', 'src/tab\there.ts']], [['src/plain.ts', [3, 4]], ['src/a "q" \\ é.ts', [2]], ['src/ctl\u0001café.ts', [2]]]],
  );

  const own = (path, before, after, lines) =>
    ownComments(
      readComments(populationOf(path), path, after),
      before === null ? null : readComments(populationOf(path), path, before),
      lines === 'all' ? 'all' : new Set(lines),
    ).map(comment => `${comment.from} ${comment.kind}`);
  check(
    "--added: an old marker the diff reads as deleted and added again beside a new check( is old, not the branch's",
    own(
      'scripts/check-x.mjs',
      src('// --- the sibling rule: must hit ---', "check('a', 1, 1);", '// --- the per-item rule: must not hit ---', "check('b', 2, 2);"),
      src('// --- the sibling rule: must hit ---', "check('a', 1, 1);", "check('c', 3, 3);", '// --- the per-item rule: must not hit ---', "check('b', 2, 2);"),
      [3, 4],
    ),
    [],
  );
  check(
    '--added: an old line comment and an old block comment re-indented inside a new block are old',
    own(
      'src/app/a.ts',
      src('export function f(ready: boolean): number {', '  // why it is one', '  /*', '   * and not two', '   */', '  return 1;', '}'),
      src('export function f(ready: boolean): number {', '  if (ready) {', '    // why it is one', '    /*', '     * and not two', '     */', '    return 1;', '  }', '  return 0;', '}'),
      [2, 3, 4, 5, 6, 7, 8, 9],
    ),
    [],
  );
  const spaced = src('export const a = 1; // the count ', '/*  ', ' * two\t', ' */');
  check(
    '--added: an old comment whose trailing white space the branch strips, and an old block comment whose file the branch turns to CRLF line ends, are old',
    [
      own('src/app/a.ts', spaced, src('export const a = 2; // the count', '/*', ' * two', ' */'), [1, 2, 3]),
      own('src/app/a.ts', spaced, spaced.replace(/\n/g, '\r\n'), [1, 2, 3, 4]),
    ],
    [[], []],
  );
  check(
    '--added: an old trailing comment on a line whose code changed is old',
    own('src/app/a.ts', src('export const a = 1; // the count', 'export const b = 2;'), src('export const a = 2; // the count', 'export const b = 2;'), [1]),
    [],
  );
  check(
    '--added: an old comment moved elsewhere in its file, with the function it stands in, is old',
    own(
      'src/app/a.ts',
      src('export function a(): number {', '  return 1;', '}', '', 'export function b(): number {', '  // b waits for a', '  return a() + 1;', '}'),
      src('export function b(): number {', '  // b waits for a', '  return a() + 1;', '}', '', 'export function a(): number {', '  return 1;', '}'),
      [1, 2, 3, 4, 5],
    ),
    [],
  );
  const styled = (line, styles) =>
    src("import { Component } from '@angular/core';", '', line, '/** The a. */', '@Component({', "  selector: 'app-a',", "  template: '<p>{{ a }}</p>',", `  styles: ['${styles}'],`, '})', 'export class AComponent {}');
  check(
    "--added: a comment is counted by its text alone, not its kind or place, so an old line comment the branch writes again as a trailing one, or moves into its component's inline styles, is old",
    [
      own('src/app/a.ts', src('// the count', 'export const a = 1;'), src('export const a = 1; // the count'), [1]),
      own('src/app/a.component.ts', styled('// a note', '.a { color: red; }'), styled('', '.a { color: red; } // a note'), [3, 8]),
    ],
    [[], []],
  );
  check(
    '--added: of two old copies of one marker, the one the diff reads as added is old',
    own(
      'scripts/check-x.mjs',
      src('// --- must not hit ---', "check('a', 1, 1);", '// --- must not hit ---', "check('b', 2, 2);"),
      src('// --- must not hit ---', "check('a', 1, 1);", "check('c', 3, 3);", '// --- must not hit ---', "check('b', 2, 2);"),
      [3, 4],
    ),
    [],
  );
  check(
    "--added: a new comment is the branch's",
    own('src/app/a.ts', src('export const a = 1;', 'export const b = 2;'), src('export const a = 1;', '// a new note', 'export const b = 2;'), [2]),
    ['2 line'],
  );
  const once = src('// --- the rule ---', "check('a', 1, 1);");
  const twice = src('// --- the rule ---', "check('a', 1, 1);", '// --- the rule ---', "check('b', 2, 2);");
  check(
    "--added: a second copy of a text the base holds once is the branch's, one hit on the later copy, whether or not the diff reads the old copy as added too",
    [own('scripts/check-x.mjs', once, twice, [3, 4]), own('scripts/check-x.mjs', once, twice, [1, 3, 4]), own('scripts/check-x.mjs', once, twice, [1, 2, 3, 4])],
    [['3 line'], ['3 line'], ['3 line']],
  );
  const thrice = src('// --- the rule ---', "check('a', 1, 1);", '// --- the rule ---', "check('b', 2, 2);", '// --- the rule ---', "check('c', 3, 3);");
  check(
    '--added: how many copies of a text hit does not depend on which of them the diff reads as added, but the lines listed do: one read on an old copy is listed on that line, which holds the same text',
    [own('scripts/check-x.mjs', once, twice, [1, 2]), own('scripts/check-x.mjs', once, thrice, [3, 4, 5, 6]), own('scripts/check-x.mjs', once, thrice, [1, 2, 3, 4])],
    [['1 line'], ['3 line', '5 line'], ['1 line', '3 line']],
  );
  check(
    "--added: an old comment whose words changed is the branch's",
    own('src/app/a.ts', src('export const a = 1;', '// the count of rows', 'export const b = 2;'), src('export const a = 1;', '// the count of columns', 'export const b = 2;'), [2]),
    ['2 line'],
  );
  check(
    "--added: a block comment one inner line of which changed is the branch's",
    own('src/app/a.ts', src('/*', ' * one', ' * two', ' */', 'export const e = 5;'), src('/*', ' * one', ' * two, reworded', ' */', 'export const e = 5;'), [3]),
    ['1 block'],
  );
  check(
    "--added: a JSDoc the base allowed on a declaration, moved above a statement or above an it(, is the branch's: the base held it as JSDoc, not as a comment",
    [
      own('src/app/a.ts', src('/** the a */', 'export const a = 1;'), src('console.log(1);', '/** the a */', 'console.log(2);'), [1, 2, 3]),
      own(
        'src/app/a.spec.ts',
        src("import { x } from 'y';", '', '/** Waits for the page. */', 'export function f(): void {}'),
        src("import { x } from 'y';", '', "describe('a', () => {", '  /** Waits for the page. */', "  it('b', () => {});", '});'),
        [3, 4, 5, 6],
      ),
    ],
    [['2 jsdoc'], ['4 jsdoc']],
  );
  const fresh = src('// fresh', 'export const d = 4; // and why');
  check(
    "--added: every comment of a file the merge base does not hold is the branch's, committed or untracked",
    [own('src/app/d.ts', null, fresh, [1, 2]), own('src/app/d.ts', null, fresh, 'all')],
    [['1 line', '2 trailing'], ['1 line', '2 trailing']],
  );
  check(
    "--added: comments are counted by text against the base list handed in, whatever path that list was read from, so a new comment is the branch's and the old ones around it are not",
    ownComments(
      readComments('ts', 'src/app/new.ts', src('// about a', 'export const a = 1;', '// a new note', 'export const c = 3;', '// about b', 'export const b = 2;')),
      readComments('ts', 'src/app/old.ts', src('// about a', 'export const a = 1;', '// about b', 'export const b = 2;')),
      new Set([3, 4, 5]),
    ).map(comment => `${comment.from} ${comment.kind}`),
    ['3 line'],
  );
  const shownBase = 'main (merge base 01234567)';
  check(
    '--added: the summary counts the old comments on added lines that the merge base already held, and names none when there are none, and the hint under a failure refuses a new or changed comment and lets an old one stay until the sweep',
    [
      addedSummary({ shown: shownBase, hits: [], read: 3, held: 0 }).out,
      addedSummary({ shown: shownBase, hits: [], read: 3, held: 2 }).out,
      addedSummary({ shown: shownBase, hits: [{ path: 'src/a.ts', from: 2, kind: 'line' }], read: 1, held: 1 }).err,
    ],
    [
      ['comments:check: no comment on a line added since main (merge base 01234567), across 3 changed files in scope.'],
      ['comments:check: no comment on a line added since main (merge base 01234567) but 2 old ones the merge base already held, across 3 changed files in scope.'],
      [
        '\ncomments:check: 1 comment on lines added since main (merge base 01234567) (line 1), besides 1 old one the merge base already held.',
        'A new or changed comment is JSDoc or a listed directive; one the merge base already held stays until the sweep; see docs/code-comments.md.',
      ],
    ],
  );

  check(
    "--added: the fixture's git sees none of the caller's GIT_ variables, only its own",
    Object.keys(fixtureEnv({ GIT_DIR: 'd', GIT_INDEX_FILE: 'i', GIT_WORK_TREE: 'w', GIT_CONFIG_PARAMETERS: 'p', PATH: 'x' }, 'scratch')).sort(),
    ['GIT_AUTHOR_EMAIL', 'GIT_AUTHOR_NAME', 'GIT_COMMITTER_EMAIL', 'GIT_COMMITTER_NAME', 'GIT_CONFIG_GLOBAL', 'GIT_CONFIG_NOSYSTEM', 'PATH'],
  );

  const scratch = mkdtempSync(join(tmpdir(), 'check-comments-'));
  try {
    const clean = fixtureEnv(process.env, scratch);
    writeFileSync(clean.GIT_CONFIG_GLOBAL, `[core]\n\thooksPath = ${join(scratch, 'no-hooks')}\n`);
    const caller = join(scratch, 'caller');
    const inCaller = (...args) => execFileSync('git', args, { cwd: caller, env: clean, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    mkdirSync(caller);
    inCaller('init', '-q', '-b', 'trunk');
    writeFileSync(join(caller, 'keep.txt'), 'kept\n');
    inCaller('add', 'keep.txt');
    inCaller('commit', '-q', '-m', 'caller');
    writeFileSync(join(caller, 'staged.txt'), 'staged\n');
    inCaller('add', 'staged.txt');
    const callerState = () => [inCaller('rev-parse', 'HEAD'), inCaller('branch', '--format=%(refname:short)'), inCaller('ls-files', '--stage')].join('');
    const callerBefore = callerState();

    const env = fixtureEnv({ ...process.env, GIT_DIR: join(caller, '.git'), GIT_INDEX_FILE: join(caller, '.git', 'index') }, scratch);
    const repo = join(scratch, 'repo');
    const run = (...args) => execFileSync('git', args, { cwd: repo, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    const put = (path, text) => {
      mkdirSync(dirname(join(repo, path)), { recursive: true });
      writeFileSync(join(repo, path), text);
    };
    let added;
    let reindented;
    let renamed;
    try {
      mkdirSync(repo);
      run('init', '-q', '-b', 'main');
      const block = ['/*', ' * one', ' */', 'export const e = 5;'];
      put('src/a.ts', src('export const a = 1;', '// old', 'export const b = 2;', ...block));
      put('src/d.ts', src('export function d(ready: boolean): number {', '  // why it is one', '  /*', '   * and not two', '   */', '  return 1;', '}'));
      put('src/old.ts', src('export const a = 1;', 'export const b = 2;', 'export function f(ready: boolean): number {', '  // about f', '  return a + b;', '}', 'export const c = 3;', 'export const d = 4;'));
      run('add', '-A');
      run('commit', '-q', '-m', 'base');
      run('checkout', '-q', '-b', 'branch');
      const branched = ['// old', 'export const a = 1;', '// old', 'export const b = 2;', '/*', ' * one, reworded on the branch', ' */', 'export const e = 5;', 'export const c = 3; // new'];
      put('src/a.ts', src(...branched));
      put('src/d.ts', src('export function d(ready: boolean): number {', '  if (ready) {', '    // why it is one', '    /*', '     * and not two', '     */', '    return 1;', '  }', '  // a new note', '  return 0;', '}'));
      run('mv', 'src/old.ts', 'src/moved.ts');
      put('src/moved.ts', src('export const a = 1;', 'export const b = 2;', 'export function f(ready: boolean): number {', '  if (ready) {', '    // about f', '    return a + b;', '  }', '  // a new note', '  return 0;', '}', 'export const c = 3;', 'export const d = 4;'));
      run('commit', '-q', '-am', 'branch');
      run('checkout', '-q', 'main');
      put('src/a.ts', src('export const a = 1;', '// old, which main later rewords', 'export const b = 2;', ...block));
      put('src/d.ts', src('export function d(ready: boolean): number {', '  // why it is one, reworded on main', '  /*', '   * and not two', '   */', '  return 1;', '}'));
      run('commit', '-q', '-am', 'main');
      run('checkout', '-q', 'branch');
      put('src/a.ts', src(...branched, '// not yet committed'));
      put('src/c.ts', src('export const s = 1; // staged, not committed'));
      run('add', 'src/c.ts');
      put('src/b.ts', src('// fresh', 'export const d = 4;'));
      const result = underCallersGit(caller, () => addedHits({ root: repo, rev: 'main', env }));
      const named = hits => hits.map(hit => `${hit.path}:${hit.from} ${hit.kind}`);
      added = named(result.hits.filter(hit => hit.path !== 'src/d.ts' && hit.path !== 'src/moved.ts'));
      reindented = named(result.hits.filter(hit => hit.path === 'src/d.ts'));
      renamed = [named(result.hits.filter(hit => hit.path === 'src/moved.ts')), result.held];
      run('reset', '-q', '--hard');
    } catch (error) {
      added = reindented = renamed = [`threw: ${String(error.message ?? error).split('\n')[0]}`];
    }
    check(
      "--added: flags the branch's comments, committed, staged or not yet staged, a block one inner line of which changed, an untracked file's, and of two copies of an old text the one the branch wrote, not the old one on a line main later changed",
      added,
      ['src/a.ts:1 line', 'src/a.ts:5 block', 'src/a.ts:9 trailing', 'src/a.ts:10 line', 'src/b.ts:1 line', 'src/c.ts:1 trailing'],
    );
    check(
      "--added: through git, an old line comment and an old block comment the branch re-indents, on lines every diff algorithm reads as added, are old against the merge base's copy, not main's, which rewords one later, and a new one in the same file is the branch's",
      reindented,
      ['src/d.ts:9 line'],
    );
    check(
      "--added: through git, a renamed file is read against its source path at the merge base, with the fixture's git and not the one GIT_DIR names in the process: its re-indented old comment is held, a new one is the branch's, and held, counted over the whole fixture, is d.ts's two and this one",
      renamed,
      [['src/moved.ts:8 line'], 3],
    );
    check('--added: a repository named by GIT_DIR and GIT_INDEX_FILE, as in a hook, is left as it was', callerState(), callerBefore);

    const quietly = mode => {
      const printed = [];
      const [log, error] = [console.log, console.error];
      console.log = console.error = (...parts) => printed.push(parts.join(' ').replace(/^((?:refused|differs) [^:]+):.*$/s, '$1'));
      try {
        return [mode(), printed];
      } finally {
        [console.log, console.error] = [log, error];
      }
    };
    const split = src('<p>foo <!-- c --> bar</p>');
    const noted = MIXED['src/app/a.component.html'];
    const inRepo = ['src/a.ts', 'src/b.ts', 'src/x.html', 'src/y.html'];
    const templates = () => ['src/x.html', 'src/y.html'].map(path => readFileSync(join(repo, path), 'utf8'));
    let modes;
    try {
      put('src/x.html', split);
      put('src/y.html', noted);
      run('add', 'src/x.html', 'src/y.html');
      run('commit', '-q', '-m', 'templates');
      const rehearsed = [...quietly(() => runWrite({ paths: ['src/x.html', 'src/y.html'], dryRun: true }, repo, inRepo)), templates()];
      const written = [...quietly(() => runWrite({ paths: ['src/x.html', 'src/y.html'] }, repo, inRepo)), templates()];
      const proved = quietly(() => runProve({ prove: 'HEAD', paths: [] }, repo, inRepo, env));
      put('src/y.html', src('<div>', '  <em>x</em>', '</div>'));
      const differing = quietly(() => runProve({ prove: 'HEAD', paths: ['src/y.html', 'src/b.ts'] }, repo, inRepo, env));
      modes = { rehearsed, written, proved, differing };
    } catch (error) {
      const threw = `threw: ${String(error.message ?? error).split('\n')[0]}`;
      modes = { rehearsed: threw, written: threw, proved: threw, differing: threw };
    }
    check(
      '--write --dry-run: refuses the file whose strip changes the parse, takes the other, and writes neither',
      modes.rehearsed,
      [1, ['refused src/x.html', 'comments:check --write --dry-run:', '  html   2 read, 1 would be stripped of 1 comment(s) and proved equal, 1 refused, 0 directive(s) kept for a reason'], [split, noted]],
    );
    check(
      '--write: a file whose strip changes the parse is refused and left as it was, and the other is written',
      modes.written,
      [1, ['refused src/x.html', 'comments:check --write:', '  html   2 read, 1 stripped of 1 comment(s) and proved equal, 1 refused, 0 directive(s) kept for a reason'], [split, src('<div>', '  <span>https://x.test/a</span>', '</div>')]],
    );
    check(
      '--prove: with no paths, every changed file in scope is read against `git show` of the revision, and a strip proves equal',
      modes.proved,
      [0, ['comments:check --prove HEAD: 1 file(s)', '  html   1 equal, 0 differ, 0 not at HEAD']],
    );
    check(
      '--prove: a named file whose code changed differs, and one the revision does not hold is counted apart',
      modes.differing,
      [1, ['differs src/y.html', 'comments:check --prove HEAD: 2 file(s)', '  html   0 equal, 1 differ, 0 not at HEAD', '  ts     0 equal, 0 differ, 1 not at HEAD']],
    );
    const noisy = src('// about a', 'export const a = 1;', 'export const b = 2; // why');
    const documented = src('/** The c. */', 'export const c = 3;');
    const rows = printed => printed.map(line => {
      const row = JSON.parse(line);
      return [row.file, row.range.from, row.range.to, row.kind, row.text, row.owner];
    });
    let loops;
    try {
      put('src/loop/n.ts', noisy);
      put('src/loop/clean.ts', documented);
      put('src/loop/n.html', src('<p>x</p>', '<!-- note -->'));
      const named = quietly(() => runMode({ paths: ['src/loop'] }, repo, env));
      const clean = quietly(() => runMode({ paths: ['src/loop/clean.ts'] }, repo, env));
      put('tools/a.mjs', src('export const t = 1;'));
      const unnamed = quietly(() => runMode({ paths: ['src/loop/clean.ts'] }, repo, env));
      const both = quietly(() => runMode({ paths: ['src/loop/n.html'] }, repo, env));
      rmSync(join(repo, 'tools'), { recursive: true });
      const [reportCode, reportLines] = quietly(() => runMode({ report: true, paths: ['src/loop'] }, repo, env));
      const rehearsed = [...quietly(() => runMode({ toJsDoc: true, dryRun: true, paths: ['src/loop'] }, repo, env)), readFileSync(join(repo, 'src/loop/n.ts'), 'utf8')];
      const converted = [...quietly(() => runMode({ toJsDoc: true, paths: ['src/loop'] }, repo, env)), readFileSync(join(repo, 'src/loop/n.ts'), 'utf8')];
      const after = quietly(() => runMode({ paths: ['src/loop/n.ts'] }, repo, env));
      loops = { named, clean, unnamed, both, report: [reportCode, rows(reportLines)], rehearsed, converted, after };
    } catch (error) {
      const threw = `threw: ${String(error.message ?? error).split('\n')[0]}`;
      loops = { named: threw, clean: threw, unnamed: threw, both: threw, report: threw, rehearsed: threw, converted: threw, after: threw };
    }
    const hint = `Move what a comment knows into JSDoc, a spec title, a withContext or a doc, then delete it; see ${DOC}.`;
    const unnamedLines = [
      'comments:check: tools/ holds 1 file of a kind the rule reads that its scope does not name: tools/a.mjs.',
      `Name the folder in populationOf() in scripts/check-comments.mjs, or leave the files out in LEFT_OUT there with the reason; see ${DOC}.`,
    ];
    check(
      "the default mode's loop: over a folder of the paths git lists, every refused comment is printed by file and line, counted by kind, and the run exits 1",
      loops.named,
      [1, ['src/loop/n.html:2 html\nsrc/loop/n.ts:1 line\nsrc/loop/n.ts:3 trailing', '\ncomments:check: 3 comments in 2 of 3 files (html 1, line 1, trailing 1).', hint]],
    );
    check("the default mode's loop: a file with JSDoc alone passes, counted, and the run exits 0", loops.clean, [0, ['comments:check: no comment but JSDoc and the listed directives, across 1 file in scope.']]);
    check(
      "the default mode's loop: a script in a top-level folder the scope does not name fails the run, whatever paths were asked for and though they hold no comment",
      loops.unnamed,
      [1, ['comments:check: no comment but JSDoc and the listed directives, across 1 file in scope.', ...unnamedLines]],
    );
    check(
      "the default mode's loop: the unnamed folder is printed under the comments when there are both",
      loops.both,
      [1, ['src/loop/n.html:2 html', '\ncomments:check: 1 comment in 1 of 1 file (html 1).', hint, ...unnamedLines]],
    );
    check(
      "--report's loop: one JSON row per block of each file read, a template's owner named only when its class file is in scope, and the run exits 0",
      loops.report,
      [0, [['src/loop/n.html', 2, 2, 'html', '<!-- note -->', 'src/loop/n.ts'], ['src/loop/n.ts', 1, 1, 'line', '// about a', null], ['src/loop/n.ts', 3, 3, 'trailing', '// why', null]]],
    );
    check(
      "--to-jsdoc --dry-run's loop: the run above a declaration is counted and proved, and nothing is written",
      loops.rehearsed,
      [0, ['comments:check --to-jsdoc --dry-run: 1 run(s) in 1 file(s) would become JSDoc (0 merged into one there), proved equal; 0 file(s) refused.'], noisy],
    );
    check(
      "--to-jsdoc's loop: the run is written as its declaration's JSDoc, a trailing comment is left, and the default mode then finds that one alone",
      [loops.converted, loops.after],
      [
        [0, ['comments:check --to-jsdoc: 1 run(s) in 1 file(s) became JSDoc (0 merged into one there), proved equal; 0 file(s) refused.'], src('/** about a */', 'export const a = 1;', 'export const b = 2; // why')],
        [1, ['src/loop/n.ts:3 trailing', '\ncomments:check: 1 comment in 1 of 1 file (trailing 1).', hint]],
      ],
    );
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }

  const failed = cases.filter(c => !c.ok);
  for (const c of cases) {
    console.log(`  ${c.ok ? 'ok  ' : 'FAIL'} ${c.name}`);
    if (!c.ok) {
      console.error(`       expected ${JSON.stringify(c.expected)}`);
      console.error(`       actual   ${JSON.stringify(c.actual)}`);
    }
  }
  if (failed.length > 0) {
    console.error(`\n${failed.length} self-test failure(s) — the checker itself is broken.`);
    process.exitCode = 1;
    return;
  }
  console.log(`check-comments self-test: ${cases.length} passed`);
}

/**
 * Whether node was started on this module: the module's own file and the path node was given name
 * one file once `real` has resolved the links in both, so a run through a symlink is a run. A path
 * that cannot be resolved is not this module.
 */
export function isEntryPoint(moduleUrl, argv1, real = realpathSync) {
  if (argv1 === undefined) return false;
  try {
    return real(fileURLToPath(moduleUrl)) === real(resolve(argv1));
  } catch {
    return false;
  }
}

if (isEntryPoint(import.meta.url, process.argv[1])) main(process.argv.slice(2));
