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
 * templates' `(blur)` bindings, `.filter`, `.static`): they are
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
 * The layer is one half of the global stylesheet; the other is what src/styles.scss writes itself, and
 * the partials under src/theme it loads. That half is compiled here with Sass, with the load paths the
 * build compiles it with (node_modules and angular.json's `includePaths`), in a second or two, and the
 * class tokens of its rules are held to a second record, OWN, by the same three rules: a token OWN does
 * not hold fails, a token it holds that the stylesheet no longer writes fails, and so does an OWN out of
 * order. Two more things are held there:
 *
 *   - a class the stylesheet writes a rule for and the layer ships too fails, since the two rules would
 *     meet on one class and the later would win;
 *   - the compiled stylesheet must ask Tailwind for `base`, `components` and `utilities`, in that
 *     order and once each, and hold no `@apply`, `@layer`, `@screen`, `@variants`, `@responsive` or
 *     `@config`: its rules are read as Sass prints them, before Tailwind runs, so a directive Tailwind
 *     expands would ship something this has not read. That also proves LAYERS is what the stylesheet
 *     asks for.
 *
 * postcss, tailwindcss and sass are loaded through `createRequire` as the other gates load theirs. The
 * files that spell a word are listed with node's own `fs.globSync` over the config's positive globs,
 * files only, a link to a file included, and each negated glob taken out with `path.matchesGlob`: no
 * package is asked for the listing. Both exist from Node 22; on an older node the listing says so. A
 * dot file or a file under a dot directory is not listed, as Tailwind's own lister does not read one.
 * Each listed file is searched for the word standing alone. A token no file spells mostly comes from
 * the config itself: its safelist, its dark-mode selector or a variant's parent class.
 *
 * What it does not see: Material's own stylesheets and each component's, which the build ships beside
 * the global one. The files it names come from a search, not from Tailwind's extractor, so a word
 * Tailwind reads in a shape the search does not take for standing alone fails with no file named.
 * `--self-test` runs the readers, the evaluators and the run's verdict over canned selectors and
 * sources, and Tailwind, Sass and the lister over the fixture tree; npm's stylesheet:check chains it
 * first. As with the other gate scripts there is no .spec.ts: the self-test is the spec.
 */

import fs, { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path, { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);
const postcss = require('postcss');
const tailwindcss = require('tailwindcss');
const sass = require('sass');

const SELF = 'scripts/check-stylesheet.mjs';
const CONFIG = 'tailwind.config.js';
const SHEET = 'src/styles.scss';
const WORKSPACE = 'angular.json';

/**
 * Where Sass looks for a module the stylesheet loads by name: node_modules for Material, and the
 * build's `stylePreprocessorOptions.includePaths` in angular.json, which the self-test pins.
 */
const INCLUDE_PATHS = ['src/theme'];
const LOAD_PATHS = ['node_modules', ...INCLUDE_PATHS];

/** The layers the stylesheet asks Tailwind for, in the order it asks. */
const ASKED = ['base', 'components', 'utilities'];

/** The at-rules Tailwind expands, beside `@tailwind`: one in the stylesheet ships what this has not read. */
const EXPANDED = new Set(['apply', 'layer', 'screen', 'variants', 'responsive', 'config']);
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
.gap-4
.grid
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
.lowercase
.max-w-sm
.mb-0
.mb-1
.mb-2
.mb-3
.mb-4
.mb-6
.me-2
.min-w-0
.mt-1
.mt-2
.mt-4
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
.space-y-2
.static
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

/**
 * Every class selector src/styles.scss and the partials it loads write a rule for, as postcss prints
 * it, sorted, one per line: the half of the global stylesheet that is not Tailwind's layer.
 */
const OWN = String.raw`
.action-notice-shown
.bottom-nav-shown
.cdk-global-overlay-wrapper
.cdk-keyboard-focused
.cdk-overlay-pane
.cdk-program-focused
.dark-theme
.high-contrast
.light-theme
.main-container
.mat-button-toggle
.mat-button-toggle-button
.mat-calendar-body-cell
.mat-expansion-panel-header
.mat-focus-indicator
.mat-form-field-appearance-outline
.mat-icon
.mat-mdc-button-base
.mat-mdc-button-disabled
.mat-mdc-button-disabled-interactive
.mat-mdc-card
.mat-mdc-card-avatar
.mat-mdc-card-header-text
.mat-mdc-card-outlined
.mat-mdc-card-title
.mat-mdc-checkbox
.mat-mdc-chip
.mat-mdc-chip-action-label
.mat-mdc-dialog-actions
.mat-mdc-dialog-content
.mat-mdc-dialog-panel
.mat-mdc-dialog-surface
.mat-mdc-dialog-title
.mat-mdc-fab-base
.mat-mdc-form-field-type-mat-select
.mat-mdc-icon-button
.mat-mdc-list-item
.mat-mdc-menu-item
.mat-mdc-menu-item-text
.mat-mdc-mini-fab
.mat-mdc-option
.mat-mdc-outlined-button
.mat-mdc-radio-button
.mat-mdc-raised-button
.mat-mdc-slide-toggle
.mat-mdc-slider
.mat-mdc-snack-bar-container
.mat-mdc-snack-bar-handset
.mat-mdc-snackbar-surface
.mat-mdc-tab
.mat-mdc-tab-label-container
.mat-mdc-tab-list
.mat-mdc-unelevated-button
.mat-step-header
.mat-tonal-button
.mat-warn
.material-icons
.material-icons-outlined
.mdc-button
.mdc-button__label
.mdc-evolution-chip
.mdc-evolution-chip--with-trailing-action
.mdc-evolution-chip__action
.mdc-linear-progress
.mdc-notched-outline--notched
.mdc-notched-outline__notch
.mdc-slider__thumb
.mdc-snackbar__label
.mdc-snackbar__surface
.mdc-switch
.mdc-switch--selected
.mdc-tab__ripple
.mdc-tab__text-label
.menu-item-destructive
.notice-clear-of-actions
.onboarding-actions
.reduced-motion
.snackbar-error
.snackbar-info
.snackbar-success
.with-bottom-nav
`
  .trim()
  .split('\n')
  .filter(Boolean);

/** Thrown where tailwind.config.js, the stylesheet or node no longer has the shape this script reads. */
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

/**
 * The stylesheet's own class tokens against OWN, and against the layer: `added` is not in the record,
 * `lost` is in it and no longer written, `faults` is where the record breaks its order, and `shared` is
 * a class the stylesheet writes a rule for that the layer ships too.
 */
export function evaluateOwn({ measured, recorded, layer }) {
  const held = new Set(recorded);
  const written = new Set(measured);
  const shipped = new Set(layer);
  const added = measured.filter(token => !held.has(token));
  const lost = [...new Set(recorded.filter(token => !written.has(token)))];
  const faults = recordFaults(recorded);
  const shared = measured.filter(token => shipped.has(token));
  return { ok: added.length === 0 && lost.length === 0 && faults.length === 0 && shared.length === 0, added, lost, faults, shared };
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

/** What a failing evaluation of the stylesheet's own rules prints, one finding per line under its rule. */
export function ownFailureMessage(result) {
  const lines = [];
  if (result.added.length > 0) {
    lines.push(`${SHEET} writes rules for ${selectors(result.added.length)} its record does not hold:`);
    for (const token of result.added) lines.push(`  ${token}`);
    lines.push(`A class the stylesheet starts to style is added to OWN in ${SELF}, in order.`);
  }
  if (result.shared.length > 0) {
    lines.push(`${SHEET} writes a rule for ${selectors(result.shared.length)} Tailwind's layer ships too:`);
    for (const token of result.shared) lines.push(`  ${token}`);
    lines.push('The two rules meet on one class and the later wins; name the class something no utility is called.');
  }
  if (result.lost.length > 0) {
    lines.push(`OWN holds ${selectors(result.lost.length)} ${SHEET} no longer writes a rule for:`);
    for (const token of result.lost) lines.push(`  ${token}`);
    lines.push(`Take each out of OWN in ${SELF}.`);
  }
  if (result.faults.length > 0) {
    lines.push(`OWN in ${SELF} keeps its tokens sorted, each once:`);
    for (const fault of result.faults) lines.push(`  ${fault}`);
  }
  return lines.join('\n');
}

/**
 * How a run ends: exit 1 with each failure message when the layer and its record differ, or the
 * stylesheet's own rules and theirs (`own`, taken as passing when not given), else 0.
 */
export function verdict(result, own = { ok: true }) {
  if (result.ok && own.ok) return { code: 0 };
  return { code: 1, text: [result.ok ? null : failureMessage(result), own.ok ? null : ownFailureMessage(own)].filter(text => text !== null).join('\n') };
}

/**
 * The global stylesheet of the tree at `root` as Sass prints it: src/styles.scss with every module it
 * loads, Material's theme included, before Tailwind runs, so its `@tailwind` directives still stand.
 */
export function ownSheet(root) {
  return sass.compile(join(root, SHEET), { loadPaths: LOAD_PATHS.map(loadPath => join(root, loadPath)) }).css;
}

/**
 * The layers a compiled stylesheet asks Tailwind for, in order, and every other directive in it that
 * Tailwind expands, as written.
 */
export function tailwindDirectives(css) {
  const asked = [];
  const expanded = [];
  postcss.parse(css).walkAtRules(rule => {
    if (rule.name === 'tailwind') asked.push(rule.params.trim());
    else if (EXPANDED.has(rule.name)) expanded.push(`@${rule.name} ${rule.params}`.trim());
  });
  return { asked, expanded };
}

/** Why a stylesheet's directives leave its own rules, read before Tailwind, short of what ships. */
export function directiveFaults({ asked, expanded }) {
  const faults = [];
  if (asked.join(' ') !== ASKED.join(' ')) {
    faults.push(`${SHEET} asks Tailwind for \`${asked.join(', ')}\`, not for ${ASKED.join(', ')} once each and in that order, the layers ${SELF} builds`);
  }
  for (const directive of expanded) {
    faults.push(`${SHEET} holds \`${directive}\`, which Tailwind expands after Sass: its rules are read before Tailwind runs`);
  }
  return faults;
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

/** Whether `file` is a file once any link is followed; a link to nothing is not. */
function isFile(file) {
  try {
    return statSync(file).isFile();
  } catch {
    return false;
  }
}

/**
 * The files under `root` the globs `read` name and no glob of `left` does, as paths relative to `root`,
 * sorted, each once: files only, a link to a file among them, and no dot file, as Tailwind's own lister
 * reads them. `lister` is node's `fs.globSync` and `path.matchesGlob`; a node without either, one older
 * than 22, is a shape failure.
 */
export function listFiles(root, read, left, lister = { globSync: fs.globSync, matchesGlob: path.matchesGlob }) {
  if (typeof lister.globSync !== 'function' || typeof lister.matchesGlob !== 'function') {
    throw new ShapeError(`${SELF} lists the content files with node's own fs.globSync and path.matchesGlob, which node ${process.versions.node} lacks; run it on Node 22 or newer.`);
  }
  const listed = new Set();
  for (const entry of lister.globSync(read, { cwd: root, withFileTypes: true })) {
    const file = join(entry.parentPath, entry.name);
    const named = relative(root, file).split(sep).join('/');
    if (left.some(glob => lister.matchesGlob(named, glob))) continue;
    if (entry.isFile() || (entry.isSymbolicLink() && isFile(file))) listed.add(named);
  }
  return [...listed].sort();
}

/**
 * The files `config`'s `content` reads under `root`, as `{ path, text }`, `path` relative to `root`.
 * The globs are read from `root` as the working directory, not rebased onto it, so a root whose name
 * holds a glob character, a copied checkout's `copy (2)`, is a path and not a pattern; Tailwind
 * escapes the base it rebases for the same reason.
 */
export function contentSources(root, config) {
  const globs = contentGlobs(config.content, '.');
  const read = globs.filter(glob => !glob.startsWith('!'));
  const left = globs.filter(glob => glob.startsWith('!')).map(glob => glob.slice(1));
  return listFiles(root, read, left).map(file => ({ path: file, text: readFileSync(join(root, file), 'utf8') }));
}

/** The real run: the repository's layer against RECORDED, and the stylesheet's own rules against OWN. */
async function run() {
  const config = require(join(ROOT, CONFIG));
  const started = performance.now();
  const measured = await layerTokens(ROOT, config);
  const elapsed = Math.round(performance.now() - started);
  let result = evaluateLayer({ measured, recorded: RECORDED });
  if (result.added.length > 0) {
    result = evaluateLayer({ measured, recorded: RECORDED, sources: contentSources(ROOT, config) });
  }
  const compiling = performance.now();
  const sheet = ownSheet(ROOT);
  const compiled = Math.round(performance.now() - compiling);
  const faults = directiveFaults(tailwindDirectives(sheet));
  if (faults.length > 0) throw new ShapeError(`${faults.join('\n')}\nFix the reading before trusting this check.`);
  const written = classTokens(sheet);
  const { code, text } = verdict(result, evaluateOwn({ measured: written, recorded: OWN, layer: measured }));
  if (code === 0) {
    console.log(`Tailwind's layer ships the ${measured.length} class selectors ${SELF} records, built in ${elapsed} ms.`);
    console.log(`${SHEET} writes rules for the ${written.length} class selectors it records beside them, compiled in ${compiled} ms.`);
  } else console.error(text);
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

  const sheet = '.own { color: red; }\n@tailwind base;\n@tailwind components;\n@media (min-width: 1px) { .wide { @apply flex; } }\n@tailwind utilities;\n@layer components { .card { color: red; } }\n';
  check('reads the layers a stylesheet asks Tailwind for, and each directive Tailwind would expand', tailwindDirectives(sheet), {
    asked: ['base', 'components', 'utilities'],
    expanded: ['@apply flex', '@layer components'],
  });
  check('accepts a stylesheet that asks for the three layers and nothing else', directiveFaults({ asked: ['base', 'components', 'utilities'], expanded: [] }), []);
  check(
    'refuses a stylesheet that asks for other layers, or in another order, or holds a directive Tailwind expands',
    [
      directiveFaults({ asked: ['base', 'utilities'], expanded: [] }).length,
      directiveFaults({ asked: ['base', 'utilities', 'components'], expanded: [] }).length,
      directiveFaults({ asked: ['base', 'components', 'utilities', 'utilities'], expanded: [] }).length,
      directiveFaults({ asked: ['base', 'components', 'utilities'], expanded: ['@apply flex', '@layer components'] }),
    ],
    [1, 1, 1, [`${SHEET} holds \`@apply flex\`, which Tailwind expands after Sass: its rules are read before Tailwind runs`, `${SHEET} holds \`@layer components\`, which Tailwind expands after Sass: its rules are read before Tailwind runs`]],
  );

  check('accepts a stylesheet whose own rules are as recorded', evaluateOwn({ measured: ['.a', '.b'], recorded: ['.a', '.b'], layer: ['.flex'] }).ok, true);
  const ownAdded = evaluateOwn({ measured: ['.a', '.b', '.flex'], recorded: ['.a'], layer: ['.flex', '.grid'] });
  check(
    "fails a class the stylesheet's own rules name that its record does not hold, and one the layer ships too",
    ownAdded,
    { ok: false, added: ['.b', '.flex'], lost: [], faults: [], shared: ['.flex'] },
  );
  check("names each, the record it belongs in and why a shared class fails", ownFailureMessage(ownAdded).split('\n'), [
    `${SHEET} writes rules for 2 class selectors its record does not hold:`,
    '  .b',
    '  .flex',
    `A class the stylesheet starts to style is added to OWN in ${SELF}, in order.`,
    `${SHEET} writes a rule for 1 class selector Tailwind's layer ships too:`,
    '  .flex',
    'The two rules meet on one class and the later wins; name the class something no utility is called.',
  ]);
  const ownLost = evaluateOwn({ measured: ['.a'], recorded: ['.a', '.c', '.b'], layer: [] });
  check(
    'fails a recorded class the stylesheet no longer writes, and a record out of order',
    ownLost,
    { ok: false, added: [], lost: ['.c', '.b'], faults: ['.b stands after .c'], shared: [] },
  );
  check('tells the record to follow the stylesheet', ownFailureMessage(ownLost).split('\n'), [
    `OWN holds 2 class selectors ${SHEET} no longer writes a rule for:`,
    '  .c',
    '  .b',
    `Take each out of OWN in ${SELF}.`,
    `OWN in ${SELF} keeps its tokens sorted, each once:`,
    '  .b stands after .c',
  ]);
  check(
    "exits 1 on a stylesheet whose own rules its record does not match, with the layer's failure first when both fail",
    [verdict(evaluateLayer({ measured: ['.a'], recorded: ['.a'] }), ownLost), verdict(lost, ownAdded), verdict(evaluateLayer({ measured: ['.a'], recorded: ['.a'] }), evaluateOwn({ measured: [], recorded: [], layer: [] }))],
    [{ code: 1, text: ownFailureMessage(ownLost) }, { code: 1, text: `${failureMessage(lost)}\n${ownFailureMessage(ownAdded)}` }, { code: 0 }],
  );
  check('keeps OWN sorted, each token once, and apart from RECORDED', [recordFaults(OWN), OWN.filter(token => RECORDED.includes(token))], [[], []]);
  check(
    'refuses to list on a node that has no glob of its own',
    [thrown(() => listFiles('/r', ['src/**/*.ts'], [], {})), thrown(() => listFiles('/r', ['src/**/*.ts'], [], { globSync: () => [] }))],
    ['shape', 'shape'],
  );

  const disordered = evaluateLayer({ measured: ['.a', '.b', '.c'], recorded: ['.a', '.c', '.b', '.b'] });
  check('fails a record out of order or holding a token twice', { ok: disordered.ok, faults: disordered.faults }, {
    ok: false,
    faults: ['.b stands after .c', '.b is listed twice'],
  });
  check(
    'exits 1 with the failure on a sheet the record does not match, 0 on one it does',
    [added, lost, disordered, evaluateLayer({ measured: ['.a'], recorded: ['.a'] })].map(result => verdict(result)),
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
    mkdirSync(join(scratch, 'src/app/folder.ts'));
    mkdirSync(join(scratch, 'src/.cache'));
    writeFileSync(join(scratch, 'src/.cache/c.ts'), "export const word = 'sepia';\n");
    writeFileSync(join(scratch, 'src/app/.hidden.ts'), "export const word = 'sepia';\n");
    writeFileSync(join(scratch, 'elsewhere.html'), '<p></p>\n');
    symlinkSync(join(scratch, 'elsewhere.html'), join(scratch, 'src/app/linked.html'), 'file');
    symlinkSync(join(scratch, 'gone.html'), join(scratch, 'src/app/dangling.html'), 'file');
    check(
      'lists only the content files the config reads, under a root whose name holds a parenthesis: a link to a file, and no folder, dot file, dangling link or excluded file',
      [scratch.includes('(2)'), contentSources(scratch, config)],
      [
        true,
        [
          { path: 'src/app/a.component.html', text: FIXTURE['src/app/a.component.html'] },
          { path: 'src/app/linked.html', text: '<p></p>\n' },
        ],
      ],
    );
    check(
      'lists every file the positive globs name once no glob is negated',
      listFiles(scratch, ['src/**/*.{html,ts}', 'src/app/*.html'], []),
      ['src/app/a.component.html', 'src/app/core/services/testing/z.ts', 'src/app/linked.html', 'src/app/x.spec.ts', 'src/app/y.testing.ts', 'src/test-main.ts'],
    );

    mkdirSync(join(scratch, 'src/theme'));
    writeFileSync(join(scratch, 'src/theme/_part.scss'), '$ink: red;\n.part-rule { color: $ink; }\n');
    writeFileSync(
      join(scratch, SHEET),
      "@use 'part' as part;\n@tailwind base;\n@tailwind components;\n@tailwind utilities;\n.own-rule { .nested-rule & { color: part.$ink; } }\n@keyframes spin { 50.5% { color: part.$ink; } }\n",
    );
    const compiled = ownSheet(scratch);
    check(
      'compiles the stylesheet with Sass, a partial found on the include path, and reads the classes of its own rules',
      [classTokens(compiled), tailwindDirectives(compiled)],
      [['.nested-rule', '.own-rule', '.part-rule'], { asked: ASKED, expanded: [] }],
    );
    const workspace = JSON.parse(readFileSync(join(ROOT, WORKSPACE), 'utf8'));
    check(
      'pins the include paths the build compiles the stylesheet with',
      Object.values(workspace.projects).map(project => project.architect.build.options.stylePreprocessorOptions.includePaths),
      [INCLUDE_PATHS],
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
