#!/usr/bin/env node
/**
 * Holds `BUSY_BUTTONS` to the controls that bind `aria-busy`.
 *
 * `src/app/core/services/testing/busy-control.ts` lists every control of the
 * app that says `aria-busy` while it waits, by the file its markup is written
 * in, with how it stands while busy. The list is there so the buttons that
 * keep their fill while busy are named in one place: each of those needs a
 * case that reads its spinner's arc against the fill (`expectBusyArcSeen`),
 * since the arc is otherwise the primary colour on a primary fill. A list
 * kept by hand drifts, and it had: a nineteenth control bound `aria-busy` in
 * an inline template while the list, and the spec that counted it, said
 * eighteen.
 *
 * Five things fail:
 *   - `unlisted`: a file binds `aria-busy` more times than the list has rows
 *     for it. A control given the binding joins the list. Five spellings
 *     count: `[attr.aria-busy]`, `[aria-busy]`, `[ariaBusy]`, an
 *     interpolated value (`aria-busy="{{ … }}"`, `ariaBusy="{{ … }}"` or
 *     `attr.aria-busy="{{ … }}"`, which Angular binds like the bracketed
 *     ones) and a `@HostBinding` of any of the three names.
 *   - `stale`: the list has more rows for a file than the file has
 *     bindings, or names a file that is not there.
 *   - `repeated`: two rows name the same control of the same file.
 *   - `no-arc-case`: a row is `filled, stays enabled` and the spec beside its
 *     file never calls `expectBusyArcSeen`.
 *   - `no-arc-reading`: a row is `filled, disabled`, its file draws a
 *     spinner, and the spec beside it never calls `expectBusyArcRecorded`,
 *     which holds the arc on the disabled fill to the contrast measured.
 *
 * It reads every `.html` under `src/app` and every `.ts` there that is not a
 * spec, comments stepped over, so an inline template counts and a JSDoc
 * block that names the binding does not. The list is read from the source
 * text of `busy-control.ts`, one row an object literal with `markup`,
 * `control` and `standing`.
 *
 * What it deliberately cannot see:
 *   - Which row stands for which binding of a file with several: only the
 *     count is compared, so a row's words and its standing are the author's.
 *   - Whether the standing is true. A button listed `filled, disabled` that
 *     in fact stays enabled is caught by nobody; the three that stay enabled
 *     are held by their own cases.
 *   - `aria-busy` set by script (`setAttribute`), or written as a plain
 *     attribute that never changes.
 *   - Whether the arc case reads the control the row names: the spec only
 *     has to call the helper, once for a file with several rows, and a file
 *     that draws a spinner anywhere is asked for the reading even when the
 *     row's own control draws none, as the two OpenRouter buttons do.
 *   - A comment inside a template literal's `${ … }`, and a regex literal
 *     written straight after a closing bracket or a word other than
 *     `return`, `typeof` and `case`: the first is kept as string text, the
 *     second is read as a division.
 */

import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, sep } from 'node:path';

const SOURCE_DIR = 'src/app';
const LIST_FILE = 'src/app/core/services/testing/busy-control.ts';
const STANDINGS = ['filled, stays enabled', 'filled, disabled', 'not filled'];
const BINDING =
  /\[attr\.aria-busy\]|\[aria-busy\]|\[ariaBusy\]|\bHostBinding\s*\(\s*['"`](?:attr\.aria-busy|aria-busy|ariaBusy)['"`]|\b(?:attr\.)?(?:aria-busy|ariaBusy)\s*=\s*(?:"[^"]*\{\{|'[^']*\{\{)/g;
const ROW = /\{\s*markup:\s*'([^']+)',\s*control:\s*(?:'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)"),\s*standing:\s*'([^']+)',?\s*\}/g;
const ARC_CASE = /\bexpectBusyArcSeen\s*\(/;
const ARC_READING = /\bexpectBusyArcRecorded\s*\(/;
const SPINNER = /<mat-(?:progress-)?spinner\b/;

/** What a `/` may follow and still open a regex literal: an operator, an opening bracket, or nothing. */
const BEFORE_REGEX = /(?:^|[(,=:[!&|?{};+\-*%<>~^]|\breturn|\btypeof|\bcase)\s*$/;

/**
 * Blanks comments while preserving every byte offset. Strings and regex
 * literals are kept, and a comment mark or a quote inside one opens nothing:
 * an escape takes the character after it, so a string that ends in an
 * escaped backslash closes where it ends, and a regex ends at the first
 * slash outside a class that no backslash escapes. A `/` opens a regex only
 * after an operator, an opening bracket, `return`, `typeof` or `case`; after
 * anything else it divides. (Each gate script stays runnable on its own, so
 * this is its own copy.)
 */
function maskComments(source) {
  const out = source.split('');
  let i = 0;
  let state = 'code';
  let inClass = false;
  while (i < source.length) {
    const c = source[i];
    const next = source[i + 1];
    if (state === 'code') {
      if (c === '/' && next === '*') { state = 'block'; out[i] = out[i + 1] = ' '; i += 2; continue; }
      if (c === '/' && next === '/' && source[i - 1] !== ':') { state = 'line'; out[i] = out[i + 1] = ' '; i += 2; continue; }
      if (c === "'") state = 'single';
      else if (c === '"') state = 'double';
      else if (c === '`') state = 'template';
      else if (c === '/' && BEFORE_REGEX.test(source.slice(Math.max(0, i - 40), i))) { state = 'regex'; inClass = false; }
    } else if (state === 'block') {
      if (c === '*' && next === '/') { state = 'code'; out[i] = out[i + 1] = ' '; i += 2; continue; }
      if (c !== '\n') out[i] = ' ';
    } else if (state === 'line') {
      if (c === '\n') state = 'code';
      else out[i] = ' ';
    } else if (c === '\\') { i += 2; continue; }
    else if (state === 'single' && c === "'") state = 'code';
    else if (state === 'double' && c === '"') state = 'code';
    else if (state === 'template' && c === '`') state = 'code';
    else if (state === 'regex') {
      if (c === '\n') state = 'code';
      else if (c === '[') inClass = true;
      else if (c === ']') inClass = false;
      else if (c === '/' && !inClass) state = 'code';
    }
    i += 1;
  }
  return out.join('');
}

/** How many times a file's text binds `aria-busy`: a template as written, a source with its comments stepped over. */
export function bindingsIn(path, source) {
  const text = path.endsWith('.ts') ? maskComments(source) : source;
  return Array.from(text.matchAll(BINDING)).length;
}

/** The rows of the list, as its source text writes them. */
export function listedRows(source) {
  return Array.from(maskComments(source).matchAll(ROW), match => ({
    markup: match[1],
    control: (match[2] ?? match[3]).replace(/\\(.)/g, '$1'),
    standing: match[4],
  }));
}

/** The spec that stands beside a markup file: the component's own. */
export function specBeside(markup) {
  return markup.replace(/\.(?:html|ts)$/, '.spec.ts');
}

/**
 * What parts the list from the tree. `bindings` maps each file that binds
 * `aria-busy` to its count; `read` answers a file's text, or null when it
 * is not there.
 */
export function findingsFor(rows, bindings, read) {
  const findings = [];
  const listed = new Map();
  const seen = new Set();
  for (const row of rows) {
    listed.set(row.markup, (listed.get(row.markup) ?? 0) + 1);
    const name = `${row.markup}: ${row.control}`;
    if (seen.has(name)) findings.push({ kind: 'repeated', file: row.markup, text: `"${row.control}" is listed twice` });
    seen.add(name);
    if (!STANDINGS.includes(row.standing)) {
      findings.push({ kind: 'stale', file: row.markup, text: `"${row.control}" has the standing '${row.standing}', which is none of the three` });
    }
    if (row.standing === 'filled, stays enabled') {
      const spec = read(specBeside(row.markup));
      if (spec === null || !ARC_CASE.test(spec)) {
        findings.push({
          kind: 'no-arc-case',
          file: row.markup,
          text: `"${row.control}" keeps its fill while busy and ${specBeside(row.markup)} never calls expectBusyArcSeen`,
        });
      }
    }
    if (row.standing === 'filled, disabled' && SPINNER.test(read(row.markup) ?? '')) {
      if (!ARC_READING.test(read(specBeside(row.markup)) ?? '')) {
        findings.push({
          kind: 'no-arc-reading',
          file: row.markup,
          text: `"${row.control}" is disabled while busy and ${specBeside(row.markup)} never calls expectBusyArcRecorded`,
        });
      }
    }
  }
  for (const [file, count] of bindings) {
    const rowsFor = listed.get(file) ?? 0;
    if (count > rowsFor) {
      findings.push({ kind: 'unlisted', file, text: `binds aria-busy ${count} time(s) and the list has ${rowsFor} row(s) for it` });
    }
  }
  for (const [file, count] of listed) {
    const bound = bindings.get(file) ?? 0;
    if (count > bound) {
      findings.push({ kind: 'stale', file, text: `the list has ${count} row(s) for it and it binds aria-busy ${bound} time(s)` });
    }
  }
  return findings;
}

function walk(dir, found = []) {
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) walk(path, found);
    else if (entry.endsWith('.html') || (entry.endsWith('.ts') && !entry.endsWith('.spec.ts'))) found.push(path);
  }
  return found;
}

function posix(path) {
  return path.split(sep).join('/');
}

const ADVICE = {
  unlisted: `add a row for the control to BUSY_BUTTONS in ${LIST_FILE}, with how it stands while busy`,
  stale: `take the row out of BUSY_BUTTONS in ${LIST_FILE}, or correct its file`,
  repeated: 'tell the two controls apart in their words',
  'no-arc-reading': 'call expectBusyArcRecorded on the busy button in that spec, with the contrast it measures in light and in dark',
  'no-arc-case': 'call expectBusyArcSeen on the busy button in that spec, in light and in dark',
};

function run() {
  const rows = listedRows(readFileSync(LIST_FILE, 'utf8'));
  const bindings = new Map();
  const files = walk(SOURCE_DIR);
  for (const file of files) {
    const count = bindingsIn(file, readFileSync(file, 'utf8'));
    if (count > 0) bindings.set(posix(file), count);
  }
  const total = Array.from(bindings.values()).reduce((sum, count) => sum + count, 0);
  console.log(`Checked ${files.length} templates and sources: ${total} aria-busy binding(s) in ${bindings.size} file(s), ${rows.length} row(s) in BUSY_BUTTONS.`);

  if (rows.length === 0) {
    console.error(`\nNo row of BUSY_BUTTONS could be read from ${LIST_FILE}: the list's shape has changed, so fix the reading in scripts/check-busy-list.mjs first.\n`);
    process.exit(1);
  }

  const findings = findingsFor(rows, bindings, file => (existsSync(file) ? readFileSync(file, 'utf8') : null));
  if (findings.length > 0) {
    console.error(`\n${findings.length} difference(s) between BUSY_BUTTONS and the controls that bind aria-busy:\n`);
    for (const { kind, file, text } of findings) {
      console.error(`  ${file}  ${text}`);
      console.error(`      ${ADVICE[kind]}`);
    }
    console.error('\nReference: docs/testing.md, the BUSY_BUTTONS row of the shared helpers.\n');
    process.exit(1);
  }
  console.log('BUSY_BUTTONS names every control that binds aria-busy, and each filled one that draws an arc has the case its standing asks for.');
}

function selfTest() {
  const results = [];
  const check = (name, actual, expected) => {
    results.push({ name, ok: JSON.stringify(actual) === JSON.stringify(expected), actual, expected });
  };

  check('a template binding', bindingsIn('a.component.html', '<button [attr.aria-busy]="busy() ? \'true\' : null">Save</button>'), 1);
  check('two in one template', bindingsIn('a.component.html', '<a [attr.aria-busy]="a"></a>\n<b [attr.aria-busy]="b"></b>'), 2);
  check('an inline template', bindingsIn('a.component.ts', 'template: `<button [attr.aria-busy]="busy()">Save</button>`'), 1);
  check('a host binding', bindingsIn('a.component.ts', "host: { '[attr.aria-busy]': 'busy()' }"), 1);
  check('a JSDoc block that names the binding', bindingsIn('a.ts', '/** A control with `[attr.aria-busy]` joins the list. */\nexport const A = 1;'), 0);
  check('a plain attribute is not a binding', bindingsIn('a.component.html', '<div aria-busy="true"></div>'), 0);
  check('a property binding of the attribute\'s own name', bindingsIn('a.component.html', '<button [aria-busy]="busy()">Save</button>'), 1);
  check('a property binding of the ARIA property', bindingsIn('a.component.html', '<button [ariaBusy]="busy()">Save</button>'), 1);
  check('an interpolated attribute binding', bindingsIn('a.component.html', '<button attr.aria-busy="{{ busy() }}">Save</button>'), 1);
  check('a host binding of the ARIA property', bindingsIn('a.component.ts', "host: { '[ariaBusy]': 'busy()' }"), 1);
  check('an interpolated attribute of the plain name', bindingsIn('a.component.html', '<button aria-busy="{{ busy() }}">Save</button>'), 1);
  check('an interpolated ARIA property', bindingsIn('a.component.html', "<button ariaBusy='{{ busy() }}'>Save</button>"), 1);
  check('an interpolation after other text of the value', bindingsIn('a.component.html', '<button aria-busy="{{ busy() }}" attr.aria-busy="is{{ busy() }}">Save</button>'), 2);
  check('an interpolation in the attribute after a plain one', bindingsIn('a.component.html', '<div aria-busy="true" title="{{ name() }}"></div>'), 0);
  check('a HostBinding of the attribute', bindingsIn('a.directive.ts', "@HostBinding('attr.aria-busy') busy = 'true';"), 1);
  check('a HostBinding of the ARIA property', bindingsIn('a.directive.ts', '@HostBinding("ariaBusy") get busy() { return this.waiting(); }'), 1);
  check('a HostBinding of another attribute', bindingsIn('a.directive.ts', "@HostBinding('attr.aria-label') label = 'Save';"), 0);
  check(
    'a string that ends in an escaped backslash closes where it ends',
    bindingsIn('a.component.ts', "const sep = '\\\\';\n/** `[attr.aria-busy]` in a block after it */\nconst b = '[attr.aria-busy]';"),
    1
  );
  check(
    'a quote inside a regex literal opens no string',
    bindingsIn('a.component.ts', "const quote = /'/;\n/** `[attr.aria-busy]` in a block after it */\nconst b = '[attr.aria-busy]';"),
    1
  );
  check(
    'a slash in a regex class and an escaped one end no regex',
    bindingsIn('a.component.ts', "const r = x.replace(/[/']\\//g, '');\n/** `[attr.aria-busy]` */\nconst b = '[attr.aria-busy]';"),
    1
  );
  check('a division is no regex', bindingsIn('a.component.ts', "const half = a / 2; const q = '[attr.aria-busy]'; const r = b / 2;"), 1);

  const list =
    "export const BUSY_BUTTONS = [\n" +
    "  { markup: 'src/app/a/a.component.html', control: 'Save', standing: 'filled, stays enabled' },\n" +
    "  { markup: 'src/app/a/a.component.html', control: \"a receipt's preview\", standing: 'not filled' },\n" +
    "  /** { markup: 'src/app/gone.html', control: 'in a comment', standing: 'not filled' } */\n" +
    "  {\n    markup: 'src/app/b/b.component.ts',\n    control: 'Refresh',\n    standing: 'not filled',\n  },\n" +
    '];\n';
  const rows = listedRows(list);
  check(
    'the rows are read from the source, a comment stepped over',
    rows.map(row => `${row.markup} | ${row.control} | ${row.standing}`),
    [
      'src/app/a/a.component.html | Save | filled, stays enabled',
      "src/app/a/a.component.html | a receipt's preview | not filled",
      'src/app/b/b.component.ts | Refresh | not filled',
    ]
  );
  check('the spec beside a template', specBeside('src/app/a/a.component.html'), 'src/app/a/a.component.spec.ts');
  check('the spec beside an inline template', specBeside('src/app/b/b.component.ts'), 'src/app/b/b.component.spec.ts');

  const specs = { 'src/app/a/a.component.spec.ts': 'expectBusyArcSeen(theme, button, render, "Save");' };
  const read = file => specs[file] ?? null;
  const kinds = (theRows, bindings, reader = read) => findingsFor(theRows, new Map(bindings), reader).map(found => `${found.kind} ${found.file}`);

  check('a list that matches the tree', kinds(rows, [['src/app/a/a.component.html', 2], ['src/app/b/b.component.ts', 1]]), []);
  check(
    'a binding in a file the list does not name',
    kinds(rows, [['src/app/a/a.component.html', 2], ['src/app/b/b.component.ts', 1], ['src/app/c/c.component.ts', 1]]),
    ['unlisted src/app/c/c.component.ts']
  );
  check(
    'a second binding in a file listed once',
    kinds(rows, [['src/app/a/a.component.html', 2], ['src/app/b/b.component.ts', 2]]),
    ['unlisted src/app/b/b.component.ts']
  );
  check(
    'a row whose binding has gone',
    kinds(rows, [['src/app/a/a.component.html', 1], ['src/app/b/b.component.ts', 1]]),
    ['stale src/app/a/a.component.html']
  );
  check('a row whose file has gone', kinds(rows, [['src/app/a/a.component.html', 2]]), ['stale src/app/b/b.component.ts']);
  check(
    'a control listed twice',
    kinds([...rows, rows[2]], [['src/app/a/a.component.html', 2], ['src/app/b/b.component.ts', 2]]),
    ['repeated src/app/b/b.component.ts']
  );
  check(
    'a button that keeps its fill with no arc case',
    kinds(rows, [['src/app/a/a.component.html', 2], ['src/app/b/b.component.ts', 1]], () => 'it("saves", () => {});'),
    ['no-arc-case src/app/a/a.component.html']
  );
  check(
    'and with no spec at all',
    kinds(rows, [['src/app/a/a.component.html', 2], ['src/app/b/b.component.ts', 1]], () => null),
    ['no-arc-case src/app/a/a.component.html']
  );
  check(
    'a standing that is none of the three',
    kinds([{ markup: 'src/app/b/b.component.ts', control: 'Refresh', standing: 'filled' }], [['src/app/b/b.component.ts', 1]]),
    ['stale src/app/b/b.component.ts']
  );
  const off = [{ markup: 'src/app/d/d.component.html', control: 'Export', standing: 'filled, disabled' }];
  const offIn = (markup, spec) =>
    kinds(off, [['src/app/d/d.component.html', 1]], file => (file.endsWith('.spec.ts') ? spec : markup));
  check(
    'a button that is disabled while busy, its arc recorded by no case',
    offIn('<button><mat-spinner diameter="20" /></button>', 'it("exports", () => { expectBusyArcSeen(theme, button); });'),
    ['no-arc-reading src/app/d/d.component.html']
  );
  check('and with no spec at all', offIn('<button><mat-progress-spinner /></button>', null), ['no-arc-reading src/app/d/d.component.html']);
  check(
    'a disabled one whose arc is recorded',
    offIn('<button><mat-spinner diameter="20" /></button>', "expectBusyArcRecorded(theme, button, render, 'Export', { light: 2, dark: 2 });"),
    []
  );
  check('a disabled one whose file draws no spinner has no arc to record', offIn('<button><mat-icon>link</mat-icon></button>', 'it("links", () => {});'), []);
  check('each kind names what to do about it', Object.keys(ADVICE).sort(), ['no-arc-case', 'no-arc-reading', 'repeated', 'stale', 'unlisted']);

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
  console.log(`check-busy-list self-test: ${results.length} passed`);
}

if (process.argv.includes('--self-test')) {
  selfTest();
} else {
  run();
}
