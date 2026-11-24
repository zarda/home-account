#!/usr/bin/env node
/**
 * Fails when Tailwind's layer ships a class selector RECORDED does not hold, or no longer ships one it
 * does.
 *
 * Tailwind writes a rule for every utility whose name it finds standing alone in a file its `content`
 * reads, and it reads every word there: a template's class, but also a comment, JSDoc, a string or a
 * variable's name, and a `!` before a word as that utility made important. A word chosen for its
 * meaning then ships a rule nothing uses, and no spec turns red: `.ring` shipped from a spec's comment
 * and `.\!hidden` from `!hidden.has(row.id)` until each was found by hand (docs/performance.md, ADR
 * 0195).
 * This rebuilds the layer in node, postcss running tailwindcss with the repository's tailwind.config.js
 * over `@tailwind base; @tailwind components; @tailwind utilities;`, in about a second and with no
 * build, and compares the class tokens of its rules' selectors with RECORDED, written as postcss
 * prints them, sorted, one per line:
 *
 *   - a token the record does not hold fails, with the word it stands for and the content files that
 *     spell it: a word that names a utility by accident is reworded, and a class a template starts to
 *     use is recorded;
 *   - a recorded token the layer no longer ships fails, so the record follows the sheet;
 *   - a record out of order, or holding a token twice, fails.
 *
 * The record holds what the layer ships, the incidental utilities included (`.blur` from the
 * templates' `(blur)` bindings, `.filter`, `.static`, `.sticky` from a template comment): they are
 * recorded, not hunted, and any change to them is seen. Nothing else is allowed: there is no list of
 * tolerated tokens beside the record and the config's blocklist.
 *
 * tailwind.config.js block-lists `container` and `!container`. No template uses the class, and the
 * word names things in code: the negations `!container` in the notification-tap service and the
 * swipe-reveal directive shipped six important `.\!container` rules, the bare one and one per
 * breakpoint, until the two variables were renamed `serviceWorker` and `scope`, and the word left in
 * other files still ships `.container`. The blocklist keeps both out whatever a file names its things.
 *
 * The config's `content` leaves out four kinds of file: the specs, the `*.testing.ts` helpers,
 * src/app/core/services/testing/ and src/test-main.ts. Today only the first keeps a token out of the
 * layer, so `--self-test` pins each with a fixture tree under the OS temp directory:
 * the real config's globs rebased onto it, one file of each kind spelling a utility no other file
 * does, and a plain template spelling a control word that ships. The control word is one the
 * repository's layer does not ship, and a word that layer ships stays out of the tree's, so a reader
 * of the repository, or of globs resolved from the working directory, fails. The same tree read with
 * the exclusions taken out ships every word, so no case passes on a word that is no utility. The tree
 * is removed afterwards, also when a case fails. An exclusion the config gains fails the self-test
 * until it has its own fixture file and case.
 *
 * postcss and tailwindcss are the installed devDependencies, loaded through `createRequire` as the
 * other gates load theirs. The files that spell a word are listed with fast-glob, the lister Tailwind
 * itself reads `content` with, loaded from tailwindcss's own install, and each is searched for the
 * word standing alone. A token no file spells mostly comes from the config itself: its safelist, its
 * dark-mode selector or a variant's parent class.
 *
 * What it does not see: the stylesheet the build ships, which adds styles.scss's own rules and
 * Material's to this layer. The files it names come from a search, not from Tailwind's extractor, so a
 * word Tailwind reads in a shape the search does not take for standing alone fails with no file named.
 * `--self-test` runs the readers, the evaluator and the run's verdict over canned selectors and
 * sources, and Tailwind over the fixture tree; npm's stylesheet:check chains it first. As with the
 * other gate scripts there is no .spec.ts: the self-test is the spec.
 */

import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);
const postcss = require('postcss');
const tailwindcss = require('tailwindcss');
const fastGlob = createRequire(require.resolve('tailwindcss'))('fast-glob');

const SELF = 'scripts/check-stylesheet.mjs';
const CONFIG = 'tailwind.config.js';
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/** The three layers src/styles.scss asks Tailwind for, without the stylesheet's own rules. */
const LAYERS = '@tailwind base;\n@tailwind components;\n@tailwind utilities;\n';

/**
 * Every class selector Tailwind's layer ships, as postcss prints it, sorted, one per line. Taken from
 * the measured layer once the two `container` variables were renamed and the word block-listed.
 */
const RECORDED = String.raw`
.-mt-2
.\!h-12
.\!min-w-0
.\!pb-4
.\!px-6
.\!py-4
.\!w-12
.absolute
.bg-brand-soft
.bg-error-soft
.bg-surface-active
.bg-surface-background
.bg-surface-card
.bg-surface-elevated
.bg-surface-hover
.bg-surface-hover-active
.bg-surface-muted
.bg-surface-strong
.bg-surface-subtle
.bg-surface-sunken
.block
.blur
.border
.border-accent-light
.border-line
.border-line-strong
.border-line-subtle
.collapse
.contents
.filter
.fixed
.flex
.flex-1
.flex-col
.flex-shrink
.font-medium
.font-normal
.font-semibold
.gap-1\.5
.gap-2
.gap-3
.gap-4
.grid
.grid-cols-1
.grow
.h-12
.h-16
.hidden
.inline
.inline-block
.inline-flex
.invisible
.isolate
.italic
.items-center
.justify-between
.justify-center
.leading-none
.lg\:grid-cols-3
.lowercase
.max-w-sm
.mb-0
.mb-1
.mb-2
.mb-3
.mb-4
.mb-6
.md\:p-6
.me-2
.min-w-0
.mt-1
.mt-2
.mt-4
.mt-6
.opacity-80
.outline
.p-4
.p-6
.px-2\.5
.px-3
.px-4
.py-1
.py-12
.py-16
.py-4
.py-6
.py-8
.relative
.resize
.rounded
.rounded-full
.select-all
.shadow
.shrink
.sm\:grid-cols-2
.space-y-2
.static
.sticky
.table
.table-row
.text-2xl
.text-accent
.text-ai
.text-base
.text-brand
.text-brand-text
.text-center
.text-error-text
.text-expense-text
.text-fg
.text-fg-disabled
.text-fg-inverse
.text-fg-muted
.text-fg-secondary
.text-income-text
.text-lg
.text-sm
.text-success-text
.text-warning-text
.text-xl
.text-xs
.transform
.transition
.truncate
.visible
.w-12
.w-16
.w-28
.w-full
`
  .trim()
  .split('\n')
  .filter(Boolean);

/** Thrown where tailwind.config.js no longer has the shape this script reads. */
class ShapeError extends Error {}

/**
 * A class selector: a dot, then an identifier, read by CSS's own escape rule: a backslash and up to six
 * hex digits with the one blank that may close them, or a backslash and any other character.
 */
const CLASS_TOKEN = /\.(?:\\(?:[0-9a-fA-F]{1,6}[ \t\n\r\f]?|[^0-9a-fA-F\n\r\f])|[\w-]|[^\x00-\x7F])+/g;

/** One CSS escape, its hex digits or its character captured. */
const ESCAPE = /\\(?:([0-9a-fA-F]{1,6})[ \t\n\r\f]?|([^\n\r\f]))/g;

/** A character that continues a class word, so the word does not stand alone beside it. */
const WORD_CHARACTER = '[\\w-]';

/**
 * What may not stand before a word: a character that continues it, or the `!` or a variant's `:` that
 * make it another candidate, since Tailwind ships `.\!pb-4` alone from `!pb-4` and `.md\:italic` alone
 * from `md:italic`.
 */
const BEFORE_WORD = '[\\w!:-]';

/**
 * The class tokens of a stylesheet's rules, sorted, each once, as postcss prints them: a dot, then an
 * identifier with its escapes. A keyframe's stops are no selectors, so `33.3%` reads as no class.
 */
export function classTokens(css) {
  const tokens = new Set();
  postcss.parse(css).walkRules(rule => {
    if (rule.parent?.type === 'atrule' && /keyframes$/i.test(rule.parent.name)) return;
    for (const match of rule.selector.matchAll(CLASS_TOKEN)) tokens.add(match[0]);
  });
  return [...tokens].sort();
}

/** The word a token stands for: the identifier after its dot, each CSS escape read back. */
export function wordOf(token) {
  return token
    .slice(1)
    .replace(ESCAPE, (_, hex, character) => (hex === undefined ? character : String.fromCodePoint(parseInt(hex, 16))));
}

/**
 * The paths of the sources whose text holds `word` standing alone: no letter, digit, `_` or `-` beside
 * it, and no `!` or `:` before it.
 */
export function filesSpelling(word, sources) {
  const literal = word.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
  const standing = new RegExp(`(?<!${BEFORE_WORD})${literal}(?!${WORD_CHARACTER})`);
  return sources.filter(source => standing.test(source.text)).map(source => source.path);
}

/** Each place the record breaks its order: a token standing after one it sorts before, or listed twice. */
export function recordFaults(recorded) {
  const faults = [];
  for (let index = 1; index < recorded.length; index++) {
    const [before, token] = [recorded[index - 1], recorded[index]];
    if (token === before) faults.push(`${token} is listed twice`);
    else if (token < before) faults.push(`${token} stands after ${before}`);
  }
  return faults;
}

/**
 * The measured layer against the record. `sources`, the content files as `{ path, text }`, are read
 * for the files that spell an added token's word.
 */
export function evaluateLayer({ measured, recorded, sources = [] }) {
  const held = new Set(recorded);
  const shipped = new Set(measured);
  const added = measured
    .filter(token => !held.has(token))
    .map(token => ({ token, files: filesSpelling(wordOf(token), sources) }));
  const lost = [...new Set(recorded.filter(token => !shipped.has(token)))];
  const faults = recordFaults(recorded);
  return { ok: added.length === 0 && lost.length === 0 && faults.length === 0, added, lost, faults };
}

/** `count` class selector(s), in words. */
function selectors(count) {
  return `${count} class selector${count === 1 ? '' : 's'}`;
}

/** What a failing evaluation prints, one finding per line under the rule it breaks. */
export function failureMessage(result) {
  const lines = [];
  if (result.added.length > 0) {
    lines.push(`Tailwind's layer ships ${selectors(result.added.length)} the record does not hold:`);
    for (const { token, files } of result.added) {
      const named = `  ${token} (the word ${wordOf(token)})`;
      lines.push(
        files.length > 0
          ? `${named}: ${files.join(', ')}`
          : `${named}: no content file spells it standing alone; the config may add it (its safelist, its dark-mode selector or a variant's parent class)`,
      );
    }
    lines.push(
      'A word that names a utility by accident, in a comment, JSDoc, a string or a name (a `!` before a name ships its important form), ' +
        `is reworded; a class a template now uses is added to RECORDED in ${SELF}, in order.`,
    );
  }
  if (result.lost.length > 0) {
    lines.push(`The record holds ${selectors(result.lost.length)} the layer no longer ships:`);
    for (const token of result.lost) lines.push(`  ${token}`);
    lines.push(`Take each out of RECORDED in ${SELF}.`);
  }
  if (result.faults.length > 0) {
    lines.push(`RECORDED in ${SELF} keeps its tokens sorted, each once:`);
    for (const fault of result.faults) lines.push(`  ${fault}`);
  }
  return lines.join('\n');
}

/**
 * How a run over `result` ends: exit 1 with the failure message when the layer and the record differ,
 * else 0.
 */
export function verdict(result) {
  return result.ok ? { code: 0 } : { code: 1, text: failureMessage(result) };
}

/**
 * The config's `content` globs rebased onto `root`, a negated glob kept negated, so the layer reads that
 * tree from any working directory: Tailwind resolves a relative glob from the working directory. A
 * `content` that is not a list of globs is a shape failure.
 */
export function contentGlobs(content, root) {
  if (!Array.isArray(content) || content.length === 0 || !content.every(glob => typeof glob === 'string')) {
    throw new ShapeError(
      `${CONFIG}: \`content\` is no longer a list of globs, the shape ${SELF} rebases. ` +
        'Fix the reading before trusting this check.',
    );
  }
  return content.map(glob => (glob.startsWith('!') ? `!${join(root, glob.slice(1))}` : join(root, glob)));
}

/** The class tokens of Tailwind's layer for the tree at `root`, built with `config`. */
export async function layerTokens(root, config) {
  const result = await postcss([tailwindcss({ ...config, content: contentGlobs(config.content, root) })]).process(LAYERS, {
    from: join(root, 'tailwind-layer.css'),
  });
  return classTokens(result.css);
}

/**
 * The files `config`'s `content` reads under `root`, as `{ path, text }`, `path` relative to `root`,
 * listed as Tailwind lists them: fast-glob over the same globs. The globs are read from `root` as the
 * working directory, not rebased onto it, so a root whose name holds a glob character, a copied
 * checkout's `copy (2)`, is a path and not a pattern; Tailwind escapes the base it rebases for the same
 * reason.
 */
export function contentSources(root, config) {
  return fastGlob
    .sync(contentGlobs(config.content, '.'), { cwd: root, absolute: true })
    .map(file => ({ path: relative(root, file).split(sep).join('/'), text: readFileSync(file, 'utf8') }))
    .sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
}

/** The real run: the repository's layer against RECORDED. */
async function run() {
  const config = require(join(ROOT, CONFIG));
  const started = performance.now();
  const measured = await layerTokens(ROOT, config);
  const elapsed = Math.round(performance.now() - started);
  let result = evaluateLayer({ measured, recorded: RECORDED });
  if (result.added.length > 0) {
    result = evaluateLayer({ measured, recorded: RECORDED, sources: contentSources(ROOT, config) });
  }
  const { code, text } = verdict(result);
  if (code === 0) console.log(`Tailwind's layer ships the ${measured.length} class selectors ${SELF} records, built in ${elapsed} ms.`);
  else console.error(text);
  return code;
}

/**
 * A tree of one file per kind `content` reads or leaves out, each spelling its own utility. The plain
 * template's word, `tabular-nums`, is one the repository's own layer does not ship.
 */
const FIXTURE = {
  'src/app/a.component.html': '<p class="tabular-nums"></p>\n',
  'src/app/x.spec.ts': "export const word = 'underline';\n",
  'src/app/y.testing.ts': "export const word = 'uppercase';\n",
  'src/app/core/services/testing/z.ts': "export const word = 'ordinal';\n",
  'src/test-main.ts': "export const word = 'invert';\n",
};

/** Selectors as Tailwind 3.4 prints them: escapes, a combinator, a media query, a list and `:where()`. */
const ESCAPED = String.raw`.gap-1\.5 { gap: 0.375rem; }
.lg\:grid-cols-3 > :not([hidden]) ~ :not([hidden]) { margin: 0; }
.\!h-12 { height: 3rem !important; }
@media (min-width: 1536px) { .\32xl\:p-4 { padding: 1rem; } }
.w-1\/2, .bg-\[\#fff\] { width: 50%; }
.dark\:text-sm:where(.dark-theme, .dark-theme *) { font-size: 0.875rem; }
`;

/** The tokens ESCAPED holds, sorted. */
const ESCAPED_TOKENS = String.raw`.\!h-12 .\32xl\:p-4 .bg-\[\#fff\] .dark-theme .dark\:text-sm .gap-1\.5 .lg\:grid-cols-3 .w-1\/2`.split(' ');

/** What `fn` throws, by kind: `shape` for a ShapeError, `error` for any other, `none` when it returns. */
function thrown(fn) {
  try {
    fn();
    return 'none';
  } catch (error) {
    return error instanceof ShapeError ? 'shape' : 'error';
  }
}

async function selfTest() {
  const cases = [];
  function check(name, actual, expected) {
    cases.push({ name, ok: JSON.stringify(actual) === JSON.stringify(expected), actual, expected });
  }

  check('reads an escaped selector as one token', classTokens(ESCAPED), ESCAPED_TOKENS);
  check('reads no class from a keyframe stop', classTokens('@keyframes ping { 33.3% { opacity: 0; } to { opacity: 1; } }'), []);
  check(
    'reads the word an escaped token stands for',
    [String.raw`.\!container`, String.raw`.gap-1\.5`, String.raw`.\32xl\:p-4`, String.raw`.bg-\[\#fff\]`, String.raw`.w-1\/2`].map(wordOf),
    ['!container', 'gap-1.5', '2xl:p-4', 'bg-[#fff]', 'w-1/2'],
  );
  check(
    'finds a word only where it stands alone',
    filesSpelling('container', [
      { path: 'src/app/a.ts', text: 'const container = this.host;' },
      { path: 'src/app/b.ts', text: 'const containers = 1;' },
      { path: 'src/app/c.html', text: '<div class="my-container"></div>' },
      { path: 'src/app/d.html', text: '<div class="!container md:container"></div>' },
    ]),
    ['src/app/a.ts'],
  );
  check('finds a word that starts with ! where it stands alone', filesSpelling('!container', [{ path: 'src/app/a.ts', text: 'if (!container) return;' }]), ['src/app/a.ts']);

  check('accepts the sheet as recorded', evaluateLayer({ measured: ['.a', '.b'], recorded: ['.a', '.b'] }).ok, true);

  const added = evaluateLayer({
    measured: ['.\\!container', '.flex'],
    recorded: ['.flex'],
    sources: [
      { path: 'src/app/a.ts', text: 'if (!container) return;' },
      { path: 'src/app/b.html', text: '<div class="flex"></div>' },
    ],
  });
  check(
    'fails a class token the record does not hold',
    { ok: added.ok, added: added.added, lost: added.lost },
    { ok: false, added: [{ token: '.\\!container', files: ['src/app/a.ts'] }], lost: [] },
  );
  check('names the word of a token the record does not hold, the files that hold it, and what a ! before it ships', failureMessage(added).split('\n'), [
    "Tailwind's layer ships 1 class selector the record does not hold:",
    '  .\\!container (the word !container): src/app/a.ts',
    'A word that names a utility by accident, in a comment, JSDoc, a string or a name (a `!` before a name ships its important form), ' +
      `is reworded; a class a template now uses is added to RECORDED in ${SELF}, in order.`,
  ]);
  const unspelt = evaluateLayer({ measured: ['.flex', '.text-ai'], recorded: ['.flex'], sources: [{ path: 'src/app/b.html', text: '<div class="flex"></div>' }] });
  check(
    'says a token no content file spells comes from the config',
    failureMessage(unspelt).split('\n')[1],
    "  .text-ai (the word text-ai): no content file spells it standing alone; the config may add it (its safelist, its dark-mode selector or a variant's parent class)",
  );

  const lost = evaluateLayer({ measured: ['.flex'], recorded: ['.flex', '.font-bold'] });
  check('fails a recorded token the sheet lost', { ok: lost.ok, added: lost.added, lost: lost.lost }, { ok: false, added: [], lost: ['.font-bold'] });
  check('tells the record to follow a sheet that lost a token', failureMessage(lost).split('\n'), [
    'The record holds 1 class selector the layer no longer ships:',
    '  .font-bold',
    `Take each out of RECORDED in ${SELF}.`,
  ]);

  const disordered = evaluateLayer({ measured: ['.a', '.b', '.c'], recorded: ['.a', '.c', '.b', '.b'] });
  check('fails a record out of order or holding a token twice', { ok: disordered.ok, faults: disordered.faults }, {
    ok: false,
    faults: ['.b stands after .c', '.b is listed twice'],
  });
  check(
    'exits 1 with the failure on a sheet the record does not match, 0 on one it does',
    [added, lost, disordered, evaluateLayer({ measured: ['.a'], recorded: ['.a'] })].map(verdict),
    [{ code: 1, text: failureMessage(added) }, { code: 1, text: failureMessage(lost) }, { code: 1, text: failureMessage(disordered) }, { code: 0 }],
  );

  check(
    'rebases each content glob onto a root, a negated one kept negated',
    contentGlobs(['./src/**/*.{html,ts}', '!./src/**/*.spec.ts'], '/r'),
    ['/r/src/**/*.{html,ts}', '!/r/src/**/*.spec.ts'],
  );
  check(
    'refuses a content option that is not a list of globs',
    [thrown(() => contentGlobs({ files: ['./src/**/*.ts'] }, '/r')), thrown(() => contentGlobs([], '/r')), thrown(() => contentGlobs([{ raw: 'x' }], '/r'))],
    ['shape', 'shape', 'shape'],
  );

  const scratch = mkdtempSync(join(tmpdir(), 'check-stylesheet (2) '));
  try {
    for (const [path, text] of Object.entries(FIXTURE)) {
      mkdirSync(dirname(join(scratch, path)), { recursive: true });
      writeFileSync(join(scratch, path), text);
    }
    const config = require(join(ROOT, CONFIG));
    check(
      'pins every content exclusion the config holds',
      config.content.filter(glob => glob.startsWith('!')),
      ['!./src/**/*.spec.ts', '!./src/**/*.testing.ts', '!./src/app/core/services/testing/**', '!./src/test-main.ts'],
    );
    const shipped = await layerTokens(scratch, config);
    const unexcluded = await layerTokens(scratch, { ...config, content: config.content.filter(glob => !glob.startsWith('!')) });
    check('takes a control word the repository does not ship', RECORDED.includes('.tabular-nums'), false);
    check('ships the control word a plain template holds', shipped.includes('.tabular-nums'), true);
    check('reads the fixture tree, not the repository', [RECORDED.includes('.w-full'), shipped.includes('.w-full')], [true, false]);
    check('leaves out a word only a spec holds', shipped.includes('.underline'), false);
    check('leaves out a word only a *.testing.ts helper holds', shipped.includes('.uppercase'), false);
    check('leaves out a word only a file under core/services/testing holds', shipped.includes('.ordinal'), false);
    check('leaves out a word only src/test-main.ts holds', shipped.includes('.invert'), false);
    check(
      'ships every fixture word once the exclusions are taken out',
      ['.tabular-nums', '.underline', '.uppercase', '.ordinal', '.invert'].map(token => unexcluded.includes(token)),
      [true, true, true, true, true],
    );
    check(
      'lists only the content files the config reads, under a root whose name holds a parenthesis',
      [scratch.includes('(2)'), contentSources(scratch, config).map(source => source.path)],
      [true, ['src/app/a.component.html']],
    );

    mkdirSync(join(scratch, 'gate'));
    writeFileSync(join(scratch, 'gate/run.mjs'), '');
    symlinkSync(join(scratch, 'gate'), join(scratch, 'linked'), 'dir');
    const loaded = pathToFileURL(realpathSync(join(scratch, 'gate/run.mjs'))).href;
    check(
      'runs when node is asked for it through a symlink, and not for another file',
      [join(scratch, 'linked/run.mjs'), join(scratch, 'gate/run.mjs'), join(scratch, 'src/test-main.ts'), join(scratch, 'gate/gone.mjs'), undefined].map(argv1 =>
        isEntryPoint(loaded, argv1),
      ),
      [true, true, false, false, false],
    );
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
  check('removes its fixture tree', existsSync(scratch), false);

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
    return 1;
  }
  console.log(`check-stylesheet self-test: ${cases.length} passed`);
  return 0;
}

/** The command line: `--self-test`, or the real run; a shape failure exits 1 like a finding. */
async function main(argv) {
  try {
    process.exitCode = argv.includes('--self-test') ? await selfTest() : await run();
  } catch (error) {
    console.error(error instanceof ShapeError ? error.message : `stylesheet:check: ${error.stack ?? error}`);
    process.exitCode = 1;
  }
}

/**
 * Whether `argv1`, the path node was asked to run, names the module at `moduleUrl`, compared as real
 * paths: node loads a module from its real path, so a run through a symlinked checkout would otherwise
 * check nothing and exit 0. A path that does not exist names no module.
 */
export function isEntryPoint(moduleUrl, argv1) {
  if (argv1 === undefined) return false;
  try {
    return realpathSync(fileURLToPath(moduleUrl)) === realpathSync(resolve(argv1));
  } catch {
    return false;
  }
}

if (isEntryPoint(import.meta.url, process.argv[1])) await main(process.argv.slice(2));
