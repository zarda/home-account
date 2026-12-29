#!/usr/bin/env node
/**
 * Keeps docs/analytics.md honest about what the app actually reports to GA4.
 *
 * Three sets have to agree:
 *   1. the taxonomy, the typed object src/app/core/config/analytics-events.ts
 *      exports, which the script transpiles and loads alone (`loadTaxonomy`),
 *   2. the AnalyticsService call sites in the app's own code under src/app,
 *   3. the registry table in docs/analytics.md.
 * The app's own code is every non-spec `.ts` under src/app but a testing
 * helper: a file in a `testing/` directory or named `*.testing.ts`, which only
 * specs import (`isAppSource`). A helper is neither a call site nor a place a
 * value is written.
 * A tracking call belongs in a class. One made from a template, an `.html`
 * file or a component's inline `template:`, fails (`templateCallProblems`),
 * and a template is read neither for call sites nor for written values: its
 * attribute values (`mode="none"`) would pass a common word.
 * Two further pairs are checked the same way. The routed paths in
 * app.routes.ts against the automatic screen_view table, because the iOS
 * transport builds screen names by hand and the table is the only place the
 * two platforms are stated to match. And the parameter names the taxonomy
 * declares against the doc's Parameter values table and against the list of
 * GA4 custom dimensions its console setup tells whoever sets it up to
 * register: a parameter nobody registered is collected but appears in no
 * report, and GA4 does not backfill, so the days before it is registered stay
 * unreported. A name in either place that no event declares fails too. Both
 * are read between markers (`analytics-params`, `analytics-dimensions`), the
 * way the registry and screen tables are. Each row of the Parameter values
 * table also lists exactly the values the taxonomy declares for its
 * parameter, across every event that declares it (`valueCellProblems`). A
 * digit range in a cell stands for each of its numbers, written with an en
 * dash or a hyphen, between two backticked numbers or inside one pair of
 * backticks (`expandDigitRanges`).
 *
 * And every value the taxonomy declares has to be written as a quoted literal
 * within reach of its event's senders: in a file that calls the event's
 * wrapper, a file such a file names in a relative import, re-export or
 * `import()`, or a file one of those names in turn, and no further
 * (`VALUE_REACH`), never a testing helper or a skipped file (`senderGraphs`,
 * `valueProblems`). Otherwise the taxonomy (and with it the GA4 dimension)
 * advertises a value no sender can produce.
 *
 * Without this, "where does this event come from" and "is this screen tagged"
 * are answerable only by grepping, and a renamed route or a deleted call site
 * leaves a row that documents something the app no longer does.
 *
 * `--self-test` runs each comparison above over synthetic files and documents
 * (the parameter lists, the value cells, the senders' graph, the testing
 * helpers, the template rule and the loader). It also runs `run()`, the whole
 * check, over a small synthetic tree handed in through the reader `run()`
 * takes: once agreeing, then once for each early stop and each comparison,
 * with the one thing changed that the comparison exists to catch, so a loop
 * deleted from `run()` fails the self-test. Of the repository it reads one
 * thing: that each file, directory and skipped path `run()` names
 * (`RUN_INPUTS`) exists.
 *
 * What it deliberately cannot see:
 *   - Which event a value cell's word belongs to. A cell is held to its
 *     parameter's values across every event, so a word the `action` cell
 *     files under the wrong event passes.
 *   - Whether the event's own sender can produce a declared value. Its
 *     senders' reach is a floor: it runs two imports out and through
 *     type-only imports, and a quote counts wherever it stands, a type
 *     included, so a common word (`none`) that some file within reach
 *     writes passes for every sender that reaches the file. A value first
 *     written three imports from every sender fails, though the sender
 *     could be handed it: it is then written, or typed, nearer.
 *   - What `DISK` does: the reader the live run hands `run()`, the walk
 *     under src/app and the three reads, is held by the live run alone.
 *   - A range written any other way (`0` to `5`, `0..5`): its ends read as
 *     two values, and the cell fails for the numbers between.
 *   - Whether a parameter the wrapper fills from a boolean or a number
 *     (`has_tags`, `receipt_image_count`) can take each declared value: such a
 *     list is never looked for (`isCoerced`).
 *   - Whether the console has the dimensions. The list is what the doc says to
 *     register; the registering is done by hand.
 *   - Which parameters a call site actually passes. The payload is an object
 *     literal spanning lines, carrying conditionals and values computed from
 *     signals; a regex over it would fail more often than it would catch. The
 *     compiler holds the names, and each value a wrapper types from the
 *     taxonomy (AnalyticsEventParams is derived from its typed object); and
 *     AnalyticsService drops anything outside the allowlist at runtime.
 *   - A value a call site builds at run time and casts past its type: only
 *     AnalyticsService's runtime drop holds it.
 *   - A tracking call whose method name is computed rather than written out.
 *     There are none today; the typed API makes them awkward to write.
 *   - A template that no `template:` of a decorator written as `Component`
 *     holds as written, such as one kept in a constant or under an aliased
 *     decorator (`Component as C`, `core.Component`), and a component's `host`
 *     bindings: a tracking call in either reads as a call from the class.
 *   - Direct SDK use that bypasses AnalyticsService — the no-restricted-imports
 *     rule in eslint.config.js covers that, and scripts/check-lint-guards.mjs
 *     fails the build if that rule ever stops resolving (#262).
 */

import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, posix, relative } from 'node:path';

const require = createRequire(import.meta.url);
const ts = require('typescript');

const TAXONOMY = 'src/app/core/config/analytics-events.ts';
const ROUTES = 'src/app/app.routes.ts';
const DOC = 'docs/analytics.md';
const SOURCE_DIR = 'src/app';

/**
 * Files that name events without being call sites: the service declares the
 * typed wrappers, and the taxonomy is the taxonomy. Counting them would make
 * every event look used and kill the dead-event check.
 */
const SKIP_PREFIXES = [
  'src/app/core/services/analytics.service.ts',
  'src/app/core/services/analytics-transport.ts',
  'src/app/core/services/analytics-screen-view.ts',
  'src/app/core/config/analytics-events.ts',
];

/** `analytics.trackReportView(` — the wrapper name is what identifies the event. */
const CALL_SITE = /\.(track[A-Z][A-Za-z0-9]*)\s*\(/g;

/** A registry row: | `event` | trigger | params | source | since | */
const TABLE_ROW =
  /^\|\s*`([a-z][a-z0-9_]*)`\s*\|([^|]*)\|([^|]*)\|([^|]*)\|\s*([^|\s]+)\s*\|/;

/** `path: 'dashboard'` in the routes file. Redirects are filtered by the caller. */
const ROUTE_PATH = /path:\s*'([^']*)'/g;

/** The two tables of the doc run() reads itself, each between its own markers. */
const REGISTRY_MARKER = 'analytics-registry';
const SCREENS_MARKER = 'analytics-screens';

/**
 * Everything run() reads by a fixed name: the three files, the directory it walks, and the files
 * it skips. The self-test holds each to a path that exists, and each list to one that is not
 * empty.
 */
const RUN_INPUTS = { files: [TAXONOMY, ROUTES, DOC], directories: [SOURCE_DIR], skipped: SKIP_PREFIXES };

/** TypeScript's "'{0}' expected.": something is missing before the token the diagnostic starts at. */
const EXPECTED_BEFORE = 1005;

/**
 * The 1-based line a syntax error is reported at. TypeScript starts a diagnostic at the token it
 * could not place; when what is wrong is something left out before that token (a comma after an
 * event's closing brace), the token stands on a later line, past any blank lines and comments. So
 * for that diagnostic the line is where the token before it ends, found by scanning the file's
 * tokens up to the diagnostic. Every other error is the fault of the token it starts at, and is
 * reported there.
 */
function faultLine(sourceFile, diagnostic) {
  const lineAt = position => sourceFile.getLineAndCharacterOfPosition(position).line + 1;
  if (diagnostic.code !== EXPECTED_BEFORE) return lineAt(diagnostic.start);
  const scanner = ts.createScanner(ts.ScriptTarget.ES2022, true, ts.LanguageVariant.Standard, sourceFile.text);
  let end = null;
  for (let kind = scanner.scan(); kind !== ts.SyntaxKind.EndOfFileToken && scanner.getTokenStart() < diagnostic.start; kind = scanner.scan()) {
    end = scanner.getTokenEnd();
  }
  return end === null ? lineAt(diagnostic.start) : lineAt(Math.max(0, end - 1));
}

/**
 * The `ANALYTICS_EVENTS` object the taxonomy file exports, from its source. The file is
 * transpiled alone and imported from a `data:` URL, as measure-receipt-parser.mjs loads the
 * parser: importing the `.ts` itself makes Node warn that package.json names no module type. A
 * module loaded from a `data:` URL resolves no relative specifier, so the file must import
 * nothing, and one that imports anything, a type included, is refused by name. A file that does
 * not parse is refused at its first syntax error, on the line faultLine() gives it, because transpileModule repairs what it can
 * and would hand the check an object the compiler rejects. A file that throws as it loads, or
 * that exports no `ANALYTICS_EVENTS` object, is refused by name too.
 */
async function loadTaxonomy(source) {
  const imported = ts.preProcessFile(source, true, false).importedFiles.map(({ fileName }) => fileName);
  if (imported.length > 0) {
    throw new Error(`${TAXONOMY} imports ${imported.join(', ')}; it is loaded alone, so it must import nothing`);
  }
  const { outputText, diagnostics = [] } = ts.transpileModule(source, {
    fileName: TAXONOMY,
    reportDiagnostics: true,
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  });
  const syntax = diagnostics.find(diagnostic => diagnostic.category === ts.DiagnosticCategory.Error);
  if (syntax) {
    const line = syntax.file && syntax.start !== undefined ? `:${faultLine(syntax.file, syntax)}` : '';
    throw new Error(`${TAXONOMY}${line} does not parse: ${ts.flattenDiagnosticMessageText(syntax.messageText, ' ')}`);
  }
  const module = await import(
    `data:text/javascript;base64,${Buffer.from(outputText, 'utf8').toString('base64')}`
  ).catch(error => {
    throw new Error(`${TAXONOMY} does not load: ${error.message}`);
  });
  const events = module.ANALYTICS_EVENTS;
  if (typeof events !== 'object' || events === null || Array.isArray(events)) {
    throw new Error(`${TAXONOMY} exports no ANALYTICS_EVENTS object`);
  }
  return events;
}

/** The `.ts` files but specs, and the `.html` files, under a directory, at any depth. */
function walk(dir) {
  const out = [];
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) {
      out.push(...walk(path));
    } else if ((/\.ts$/.test(entry) && !/\.spec\.ts$/.test(entry)) || /\.html$/.test(entry)) {
      out.push(path);
    }
  }
  return out;
}

/**
 * Blank comments rather than delete them, so a match's index still maps to the
 * right line. Line comments are only stripped when `//` opens the line, so a
 * `//` inside a string survives.
 */
function blankComments(text) {
  return text
    .replace(/\/\*[\s\S]*?\*\//g, block => block.replace(/[^\n]/g, ' '))
    .replace(/^[ \t]*\/\/.*$/gm, line => ' '.repeat(line.length));
}

function lineOf(text, index) {
  return text.slice(0, index).split('\n').length;
}

/** trackReportView -> report_view */
function eventNameOf(method) {
  return method
    .replace(/^track/, '')
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .replace(/([A-Z])([A-Z][a-z])/g, '$1_$2')
    .toLowerCase();
}

function sliceBetween(text, marker) {
  const start = text.indexOf(`<!-- ${marker}:start -->`);
  const end = text.indexOf(`<!-- ${marker}:end -->`);
  if (start === -1 || end === -1 || end < start) {
    return null;
  }
  return { body: text.slice(start, end), offset: start };
}

/**
 * Whether a file is the app's own code rather than a testing helper: a helper sits in a
 * `testing/` directory or is named `*.testing.ts`, and only specs import it. A literal a helper
 * writes is no value the app can send, and a wrapper a helper called would be no call site.
 */
function isAppSource(path) {
  return !path.split(/[\\/]/).slice(0, -1).includes('testing') && !/\.testing\.ts$/.test(path);
}

/** `text` with each `{ start, end }` span blanked, newlines kept, so an index still maps to its line. */
function blankSpans(text, spans) {
  let out = text;
  for (const { start, end } of spans) {
    out = out.slice(0, start) + out.slice(start, end).replace(/[^\n]/g, ' ') + out.slice(end);
  }
  return out;
}

/** A template with its `<!-- -->` comments blanked, newlines kept. */
function blankTemplateComments(text) {
  return text.replace(/<!--[\s\S]*?-->/g, comment => comment.replace(/[^\n]/g, ' '));
}

/**
 * The inline templates of a `.ts` file, as `{ start, end }` offsets into `text`: the value of each
 * `template:` in the metadata of a decorator written as `Component`, read whole whatever is written
 * there. The file is parsed, so a `template:` in a comment or a string is none. A template kept in
 * a constant or imported is not followed: only the expression written as the value is read. A
 * decorator written any other way (`Component as C`, `core.Component`) is not matched.
 */
function inlineTemplates(path, text) {
  if (!/\btemplate\b/.test(text)) return [];
  const file = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true);
  const spans = [];
  const visit = node => {
    if (
      ts.isDecorator(node) &&
      ts.isCallExpression(node.expression) &&
      ts.isIdentifier(node.expression.expression) &&
      node.expression.expression.text === 'Component'
    ) {
      const [metadata] = node.expression.arguments;
      for (const property of metadata && ts.isObjectLiteralExpression(metadata) ? metadata.properties : []) {
        const { name } = property;
        if (
          ts.isPropertyAssignment(property) &&
          (ts.isIdentifier(name) || ts.isStringLiteral(name)) &&
          name.text === 'template'
        ) {
          spans.push({ start: property.initializer.getStart(file), end: property.initializer.end });
        }
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return spans;
}

/**
 * Every template the app's own files hold, as `{ path, text }`: each `.html` file whole, and each
 * inline template of a `.ts` with the rest of its file blanked, so an index into `text` is one
 * into the file. A template's `<!-- -->` comments are blanked.
 */
function templatesOf(files) {
  const templates = [];
  for (const { path, text } of files) {
    if (!isAppSource(path) || SKIP_PREFIXES.includes(path)) continue;
    if (path.endsWith('.html')) {
      templates.push({ path, text: blankTemplateComments(text) });
    } else if (path.endsWith('.ts')) {
      for (const { start, end } of inlineTemplates(path, text)) {
        const outside = [
          { start: 0, end: start },
          { start: end, end: text.length },
        ];
        templates.push({ path, text: blankTemplateComments(blankSpans(text, outside)) });
      }
    }
  }
  return templates;
}

/**
 * Pure: every tracking call made from a template, as `{ message, sites }`. Call sites are read
 * from the classes only, so a call made from a template would leave its event looking unsent and
 * its Source cell stale. Reading templates as call sites instead would also read their attribute
 * values (`mode="none"`) as written values and thin the value check further, so a call there
 * fails, at its line, whether the template is an `.html` file or a component's inline
 * `template:`. Only a call naming a taxonomy event counts: a `[trackBy]` binding, or a function
 * an `@for`'s `track` calls, is no wrapper's call. `templates` is what templatesOf returns, read
 * once by the caller, since finding an inline template parses its file.
 */
function templateCallProblems(templates, events) {
  const problems = [];
  for (const { path, text } of templates) {
    for (const match of text.matchAll(CALL_SITE)) {
      if (!events.includes(eventNameOf(match[1]))) continue;
      problems.push({
        message: `${path}:${lineOf(text, match.index)} calls ${match[1]} from a template; call it from the class`,
        sites: [],
      });
    }
  }
  return problems;
}

/**
 * Pure: what the app's own files hold for the checks. `files` is `{ path, text }` for each file
 * the walk found, `path` relative to the repository, and `events` the taxonomy's event names.
 * Returns each event's call sites (`event -> Set of file:line`), the number of `track*()` calls
 * that name no event, and every file a declared value could be written in, its inline templates
 * blanked. A `track*()` call naming no event is some other method on some other object; it is
 * counted so that the summary cannot quietly hide a renamed wrapper. A testing helper
 * (isAppSource), the files SKIP_PREFIXES names and a template (an `.html` file, or a `.ts`
 * file's inline template) are neither call sites nor sources: templateCallProblems reads the
 * templates.
 */
function appCode(files, events) {
  const callSites = new Map();
  const sources = [];
  let unknownMethods = 0;
  for (const { path, text: raw } of files) {
    if (!path.endsWith('.ts') || !isAppSource(path) || SKIP_PREFIXES.includes(path)) continue;
    const code = blankSpans(raw, inlineTemplates(path, raw));
    sources.push({ path, text: code });
    const text = blankComments(code);
    for (const match of text.matchAll(CALL_SITE)) {
      const event = eventNameOf(match[1]);
      if (!events.includes(event)) {
        unknownMethods++;
        continue;
      }
      const seen = callSites.get(event) ?? new Set();
      seen.add(`${path}:${lineOf(text, match.index)}`);
      callSites.set(event, seen);
    }
  }
  return { callSites, unknownMethods, sources };
}

/** A Parameter values row: | `name` | values | — only the first cell names one. */
const PARAM_ROW = /^\|\s*`([^`]+)`\s*\|/;

/** Every `name` a marked list spells out. */
const BACKTICKED = /`([^`]+)`/g;

/** The names a table's rows lead with, each with its offset into `body`. */
function tableNames(body) {
  const found = [];
  let offset = 0;
  for (const line of body.split('\n')) {
    const match = PARAM_ROW.exec(line);
    if (match) found.push({ name: match[1], index: offset });
    offset += line.length + 1;
  }
  return found;
}

/** The backticked names of a list, each with its offset into `body`. */
function listNames(body) {
  return [...body.matchAll(BACKTICKED)].map(match => ({ name: match[1], index: match.index }));
}

/**
 * The two places the doc spells every parameter name out. Each is read between
 * its own markers, so a backticked word anywhere else in the page cannot be
 * mistaken for a name.
 */
const PARAMETER_REGIONS = [
  {
    marker: 'analytics-params',
    label: 'the Parameter values table',
    namesIn: tableNames,
  },
  {
    marker: 'analytics-dimensions',
    label: 'the custom-dimension list under Console setup',
    namesIn: listNames,
  },
];

/** Every parameter name any event declares. */
function declaredParameters(taxonomy) {
  return new Set(Object.values(taxonomy).flatMap(event => Object.keys(event.params)));
}

/**
 * Pure: the problems between the parameter names the taxonomy declares and
 * the doc's two spellings of them, as `{ message, sites }`. Names are compared
 * as sets, so order, repeats across events and the values beside a name do not
 * matter.
 */
function parameterProblems(taxonomy, docText) {
  const declared = declaredParameters(taxonomy);
  const problems = [];

  for (const { marker, label, namesIn } of PARAMETER_REGIONS) {
    const region = sliceBetween(docText, marker);
    if (!region) {
      problems.push({
        message: `${DOC} is missing the <!-- ${marker}:start/end --> markers around ${label}`,
        sites: [],
      });
      continue;
    }

    const at = index => `${DOC}:${lineOf(docText, region.offset + index)}`;
    const found = namesIn(region.body);
    if (found.length === 0) {
      problems.push({ message: `${label} has its markers but names no parameter`, sites: [at(0)] });
      continue;
    }

    const named = new Set(found.map(entry => entry.name));
    for (const name of declared) {
      if (!named.has(name)) {
        problems.push({
          message: `${name} — declared in the taxonomy but missing from ${label}`,
          sites: [at(0)],
        });
      }
    }
    for (const { name, index } of found) {
      if (!declared.has(name)) {
        problems.push({
          message: `${name} — in ${label} but declared by no event in the taxonomy`,
          sites: [at(index)],
        });
      }
    }
  }

  return problems;
}

/**
 * A value cell's digit range: it stands for each whole number from one end to the other. Written
 * between two backticked numbers (`0`–`5`) or inside one pair of backticks (`0–5`), with an en dash
 * or a hyphen, blanks allowed around one that stands between backticks. Only digits on both sides
 * make a range, so a hyphenated word (`a-b`) is a value.
 */
const DIGIT_RANGE = /`(\d+)`\s*[–-]\s*`(\d+)`|`(\d+)[–-](\d+)`/g;

/**
 * A value cell with each digit range written out as its backticked numbers. A pair of numbers
 * inside one pair of backticks that `values`, what the cell's parameter declares, holds as
 * written (a size bucket `1-3`) is that value and is left as it is.
 */
function expandDigitRanges(cell, values = new Set()) {
  return cell.replace(DIGIT_RANGE, (written, from, to, innerFrom, innerTo) => {
    if (innerFrom !== undefined && values.has(written.slice(1, -1))) return written;
    const numbers = [];
    for (let number = Number(from ?? innerFrom); number <= Number(to ?? innerTo); number++) numbers.push(`\`${number}\``);
    return numbers.join(', ');
  });
}

/**
 * Pure: the problems between the Parameter values table's value cells and the values the taxonomy
 * declares, as `{ message, sites }`, each sited at its row's line. A row's second cell is prose
 * around its values, so its values are its backticked words, less any word that names an event
 * (the `action` cell is split by event, and an aside says which event it is about) and is not
 * itself one of that parameter's values, with each digit range written out (expandDigitRanges). They are compared both ways with the union of every value any event
 * declares for that parameter, not event by event: a word no event declares fails, and so does a
 * declared value the cell leaves out. The table's markers and its names are parameterProblems'.
 */
function valueCellProblems(taxonomy, docText) {
  const region = sliceBetween(docText, 'analytics-params');
  if (!region) return [];
  const declared = new Map();
  for (const { params } of Object.values(taxonomy)) {
    for (const [parameter, values] of Object.entries(params ?? {})) {
      declared.set(parameter, new Set([...(declared.get(parameter) ?? []), ...values]));
    }
  }
  const problems = [];
  let offset = 0;
  for (const line of region.body.split('\n')) {
    const start = offset;
    offset += line.length + 1;
    const row = PARAM_ROW.exec(line);
    if (!row) continue;
    const parameter = row[1];
    const values = declared.get(parameter) ?? new Set();
    const cell = expandDigitRanges(line.split('|')[2] ?? '', values);
    const listed = new Set(
      [...cell.matchAll(BACKTICKED)]
        .map(match => match[1])
        .filter(word => !Object.hasOwn(taxonomy, word) || values.has(word))
    );
    const sites = [`${DOC}:${lineOf(docText, region.offset + start)}`];
    for (const word of listed) {
      if (!values.has(word)) {
        problems.push({ message: `\`${parameter}\` lists \`${word}\`, which no event declares`, sites });
      }
    }
    for (const value of values) {
      if (!listed.has(value)) {
        problems.push({ message: `\`${parameter}\` omits declared \`${value}\``, sites });
      }
    }
  }
  return problems;
}

/**
 * Whether a parameter's values are filled in by the wrapper from a boolean or
 * a number (`has_tags`, `receipt_image_count`), so that no code writes them
 * as text. Only a list that is all one or all the other: a list that mixes a
 * digit with a word is looked for whole.
 */
function isCoerced(values) {
  return (
    values.length > 0 &&
    (values.every(value => value === 'true' || value === 'false') || values.every(value => /^\d+$/.test(value)))
  );
}

const escapeRegExp = text => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * The files a file reaches by a relative specifier, among `files` (`path -> text`): each `import`,
 * `export … from` and `import()` naming `./x` or `../x` lands on `x.ts`, else `x/index.ts`, else
 * nowhere. TypeScript's own scan reads the specifiers, so one in a comment or a string is none. A
 * package specifier is never followed: the app names its own files only relatively, as tsconfig
 * declares no `paths`.
 */
function importsOf(path, files) {
  const reached = [];
  for (const { fileName } of ts.preProcessFile(files.get(path), true, false).importedFiles) {
    if (!/^\.\.?\//.test(fileName)) continue;
    const base = posix.normalize(posix.join(posix.dirname(path), fileName));
    const file = [`${base}.ts`, `${base}/index.ts`].find(candidate => files.has(candidate));
    if (file) reached.push(file);
  }
  return reached;
}

/**
 * How many imports from a sender a file may stand and still be read for a value: the sender, a file
 * it imports, and a file one of those imports. Two is the least that holds today's tree: the doors
 * `receipt_import` is handed (`camera`, `wizard`, `form`) and the severities
 * `budget_exceeded_viewed` reads are spelled out two imports from their senders, and nothing the
 * taxonomy declares is first written further off.
 */
const VALUE_REACH = 2;

/**
 * Pure: each event's senders and their import graph, as `event -> { senders, graph }`, each a Set
 * of paths. An event's senders are the files that call its wrapper (CALL_SITE, comments blanked);
 * its graph is those files and every file they import, re-export or load with `import()`,
 * followed `reach` imports from a sender and no further (importsOf), each file at its least
 * distance from any sender. Only the app's own files are entered: never a testing helper
 * (isAppSource), and never a file SKIP_PREFIXES names, since the taxonomy quotes every value and
 * the service declares every wrapper, so either would pass every value. An event no file sends
 * has no graph. Each file's imports are read once, however many graphs reach it.
 */
function senderGraphs(sources, reach = VALUE_REACH) {
  const files = new Map(
    sources
      .filter(({ path }) => isAppSource(path) && !SKIP_PREFIXES.includes(path))
      .map(({ path, text }) => [path, text])
  );
  const senders = new Map();
  for (const [path, text] of files) {
    for (const match of blankComments(text).matchAll(CALL_SITE)) {
      const event = eventNameOf(match[1]);
      senders.set(event, (senders.get(event) ?? new Set()).add(path));
    }
  }
  const edges = new Map();
  const imported = path => {
    if (!edges.has(path)) edges.set(path, importsOf(path, files));
    return edges.get(path);
  };
  const graphs = new Map();
  for (const [event, sent] of senders) {
    const graph = new Set(sent);
    let ring = [...sent];
    for (let distance = 0; distance < reach && ring.length > 0; distance += 1) {
      const next = [];
      for (const path of ring) {
        for (const found of imported(path)) {
          if (graph.has(found)) continue;
          graph.add(found);
          next.push(found);
        }
      }
      ring = next;
    }
    graphs.set(event, { senders: sent, graph });
  }
  return graphs;
}

/**
 * Every value the taxonomy declares that nothing within reach of its event's senders writes as a
 * quoted literal. `sources` is `{ path, text }` for each file a value could be written in; comments are
 * blanked first, so a value named in one is not written. A value counts only when a file in its
 * event's senders' import graph (senderGraphs: a sender, a file it imports, a file one of those
 * imports) quotes it, wherever the quote stands, a type included: `receipt_confirm` and `budget_exceeded_viewed` are handed values a helper or a model
 * file wrote, and their senders import those files. The graph runs down from a sender, never up
 * to its callers, so the values `receipt_import`'s callers hand in (`path`'s `camera`, `wizard`
 * and `form`, and `failure`'s `nothing_extracted` and `queue_write`) pass only because types in
 * its sender's graph spell them out (`ReceiptDoor`, `ReceiptFailureReason`, `ReceiptFailureClass`);
 * typing those from AnalyticsEventParams would fail all five. An event no file sends is left to the
 * dead-event check. A value is reported at the taxonomy and at each of its event's senders, the
 * files a developer can write it in or have import it. `graphs` is senderGraphs(sources), passed
 * in by a caller that also reads it.
 *
 * It is a floor, not a proof that the sender can produce the value: a graph runs two imports out
 * and through type-only imports, and a common word (`none`) still has more than one writer in a
 * graph. It catches what it was built for: a value declared for a sender that was never written,
 * as `ai_import` and `mixed` were (#517), now even when some file the sender never reaches, or
 * reaches only three imports out, writes the same word.
 */
function valueProblems(taxonomy, sources, graphs = senderGraphs(sources)) {
  const texts = new Map(sources.map(source => [source.path, blankComments(source.text)]));
  const problems = [];
  for (const [event, { params }] of Object.entries(taxonomy)) {
    if (!graphs.has(event)) continue;
    const { senders, graph } = graphs.get(event);
    const written = [...graph].map(path => texts.get(path));
    for (const [parameter, values] of Object.entries(params ?? {})) {
      if (!Array.isArray(values) || isCoerced(values)) continue;
      for (const value of values) {
        const quoted = new RegExp(`(['"\`])${escapeRegExp(value)}\\1`);
        if (!written.some(text => quoted.test(text))) {
          problems.push({
            message:
              `${event}.${parameter} declares \`${value}\`, which nothing its senders import writes; ` +
              'write it in a sender below or a file one imports, or drop it from the taxonomy',
            sites: [TAXONOMY, ...senders],
          });
        }
      }
    }
  }
  return problems;
}

async function selfTest() {
  const results = [];
  const check = (name, actual, expected) => {
    results.push({ name, ok: JSON.stringify(actual) === JSON.stringify(expected), actual, expected });
  };

  const taxonomy = {
    first: { since: '1.0.0', params: { method: ['a', 'b'], setting: ['x'] } },
    second: { since: '1.0.0', params: { action: ['x', 'y'] } },
    third: { since: '1.0.0', params: { method: ['a', 'b'] } },
    fourth: { since: '1.0.0', params: {} },
  };
  const names = ['method', 'setting', 'action'];

  const page = (rows, dimensions, { table = true, list = true } = {}) =>
    [
      '### Parameter values',
      '',
      ...(table ? ['<!-- analytics-params:start -->'] : []),
      '| Parameter | Values |',
      '|---|---|',
      ...rows.map(name => `| \`${name}\` | \`a\`, \`b\` — a \`word\` in the prose |`),
      ...(table ? ['<!-- analytics-params:end -->'] : []),
      '',
      '4. **Register custom dimensions.** One dimension per parameter:',
      ...(list ? ['   <!-- analytics-dimensions:start -->'] : []),
      `   ${dimensions.map(name => `\`${name}\``).join(', ')}.`,
      ...(list ? ['   <!-- analytics-dimensions:end -->'] : []),
      '   Unregistered `ignored` parameters are still collected.',
    ].join('\n');
  const messages = text => parameterProblems(taxonomy, text).map(problem => problem.message);

  check('matching rows and dimensions report nothing', messages(page(names, names)), []);
  check(
    'order, a repeated name and backticked prose around the lists are not compared',
    messages(page([...names].reverse(), [...names, 'method'])),
    []
  );

  check(
    'a parameter with no row is reported',
    messages(page(['method', 'action'], names)),
    ['setting — declared in the taxonomy but missing from the Parameter values table']
  );
  check(
    'a row for a parameter no event declares is reported',
    messages(page([...names, 'merchant'], names)),
    ['merchant — in the Parameter values table but declared by no event in the taxonomy']
  );
  check(
    'a parameter missing from the dimension list is reported',
    messages(page(names, ['method', 'setting'])),
    ['action — declared in the taxonomy but missing from the custom-dimension list under Console setup']
  );
  check(
    'a dimension no event declares is reported',
    messages(page(names, [...names, 'merchant'])),
    ['merchant — in the custom-dimension list under Console setup but declared by no event in the taxonomy']
  );
  check(
    'the table and the list are held independently',
    messages(page(['method'], [...names, 'merchant'])),
    [
      'setting — declared in the taxonomy but missing from the Parameter values table',
      'action — declared in the taxonomy but missing from the Parameter values table',
      'merchant — in the custom-dimension list under Console setup but declared by no event in the taxonomy',
    ]
  );

  check(
    'a missing row is reported where the table starts, a stray one on its own line',
    parameterProblems(taxonomy, page(['method', 'merchant', 'setting'], names)).map(problem => problem.sites),
    [['docs/analytics.md:3'], ['docs/analytics.md:7']]
  );
  check(
    'a stray dimension is reported on the list line',
    parameterProblems(taxonomy, page(names, [...names, 'merchant'])).map(problem => problem.sites),
    [['docs/analytics.md:13']]
  );

  check('a page without the table markers is reported', messages(page(names, names, { table: false })), [
    'docs/analytics.md is missing the <!-- analytics-params:start/end --> markers around the Parameter values table',
  ]);
  check('a page without the list markers is reported', messages(page(names, names, { list: false })), [
    'docs/analytics.md is missing the <!-- analytics-dimensions:start/end --> markers around the custom-dimension list under Console setup',
  ]);
  check('markers around nothing are reported', messages(page([], [])), [
    'the Parameter values table has its markers but names no parameter',
    'the custom-dimension list under Console setup has its markers but names no parameter',
  ]);

  const celled = {
    add: { since: '1.0.0', params: { method: ['manual', 'scan'], count: ['0', '1', '2', '3'] } },
    confirm: { since: '1.0.0', params: { method: ['manual'], action: ['keep'] } },
    household: { since: '1.0.0', params: { action: ['share', 'unshare'] } },
  };
  const cellPage = rows =>
    [
      '### Parameter values',
      '',
      '<!-- analytics-params:start -->',
      '| Parameter | Values |',
      '|---|---|',
      ...rows.map(([name, cell]) => `| \`${name}\` | ${cell} |`),
      '<!-- analytics-params:end -->',
    ].join('\n');
  const cellMessages = rows => valueCellProblems(celled, cellPage(rows)).map(problem => problem.message);

  check(
    'a value the doc lists and the taxonomy does not is reported',
    valueCellProblems(
      celled,
      cellPage([
        ['method', '`manual`, `scan`, `import` — the form was filled by hand, by a scan, or by an import'],
        ['count', '`0`, `1`, `2`, `3`'],
      ])
    ).map(({ message, sites }) => [message, ...sites]),
    [['`method` lists `import`, which no event declares', 'docs/analytics.md:6']]
  );
  check(
    'a declared value missing from its cell is reported',
    cellMessages([
      ['method', '`manual` — the form was filled by hand'],
      ['count', '`0`, `1`, `2`, `3`'],
    ]),
    ['`method` omits declared `scan`']
  );
  check(
    'an event name in a cell is not a value',
    cellMessages([
      ['method', '`manual`, `scan` — a confirmed import sends `confirm`, not this'],
      ['action', 'Per event. `confirm`: `keep`. `household`: `share`, `unshare`'],
    ]),
    []
  );
  check(
    'a declared value that is also an event name can be listed',
    valueCellProblems(
      { ...celled, scan: { since: '1.0.0', params: {} } },
      cellPage([
        ['method', '`manual`, `scan`'],
        ['action', '`keep`, `share`, `unshare`; a scan also sends `scan`'],
      ])
    ).map(problem => problem.message),
    []
  );
  check(
    'a digit range stands for each digit',
    cellMessages([
      ['method', '`manual`, `scan`'],
      ['count', '`0`–`3` — how many were attached'],
    ]),
    []
  );
  check(
    'a digit range written with a hyphen, between two backticked numbers or inside one pair of backticks, stands for each digit too',
    [
      cellMessages([['method', '`manual`, `scan`'], ['count', '`0`-`3` — how many were attached']]),
      cellMessages([['method', '`manual`, `scan`'], ['count', '`0-3`']]),
      cellMessages([['method', '`manual`, `scan`'], ['count', '`0–1`, `2` - `3`']]),
    ],
    [[], [], []]
  );
  check(
    'a hyphenated word is one value, not a range, and so is a pair of numbers its parameter declares as written',
    [
      valueCellProblems({ add: { since: '1.0.0', params: { kind: ['a-b', 'x'] } } }, cellPage([['kind', '`a-b`, `x`']])).map(problem => problem.message),
      valueCellProblems({ add: { since: '1.0.0', params: { size: ['1-3', '4'] } } }, cellPage([['size', '`1-3`, `4`']])).map(problem => problem.message),
      cellMessages([['method', '`manual`, `scan`'], ['count', '`0`, `1`, `1-b`, `2`, `3`']]),
    ],
    [[], [], ['`count` lists `1-b`, which no event declares']]
  );

  const valued = {
    add: { since: '1.0.0', params: { method: ['manual', 'scan'], has_tags: ['true', 'false'], count: ['0', '1', '2'] } },
    view: { since: '1.0.0', params: { method: ['manual'], kind: ['list'] } },
  };
  const source = (path, text) => ({ path, text });
  const values = sources => valueProblems(valued, sources).map(problem => problem.message);
  const sends = 'analytics.trackAdd(added); analytics.trackView(viewed);\n';
  const notWritten = (name, value) =>
    `${name} declares \`${value}\`, which nothing its senders import writes; ` +
    'write it in a sender below or a file one imports, or drop it from the taxonomy';

  check(
    "every value its senders' graph writes, in any quote, reports nothing",
    values([
      source('a.ts', `${sends}import { KIND } from './b';\ntrack({ method: scanned ? 'scan' : "manual" });`),
      source('b.ts', 'export const KIND = `list`;'),
    ]),
    []
  );
  check(
    'a value no code writes is reported once for each event and parameter that declares it',
    values([source('a.ts', `${sends}track({ method: 'scan', kind: 'list' });`)]),
    [
      notWritten('add.method', 'manual'),
      notWritten('view.method', 'manual'),
    ]
  );
  check(
    'a value named only in a comment is not written',
    values([
      source('a.ts', `${sends}/* 'manual' and 'list' were sent once */\n// method: 'scan'\ntrack({ method: 'manual', kind: 'list' });`),
    ]),
    [notWritten('add.method', 'scan')]
  );
  check(
    'a value that is only part of a longer word is not written',
    values([source('a.ts', `${sends}track({ method: 'manual_entry', other: 'rescan', kind: 'list' }); const m = 'manual';`)]),
    [notWritten('add.method', 'scan')]
  );
  check(
    'a parameter the wrapper fills from a boolean or a number is not looked for',
    values([source('a.ts', `${sends}track({ method: 'manual', other: 'scan', kind: 'list', has_tags: tags.length > 0, count });`)]),
    []
  );
  check(
    'a value list that mixes words with digits is looked for whole',
    valueProblems({ mixed: { since: '1.0.0', params: { step: ['1', 'done'] } } }, [
      source('a.ts', "analytics.trackMixed(step);\ngo('done')"),
    ]).map(problem => problem.message),
    [notWritten('mixed.step', '1')]
  );
  check(
    'an event nothing sends is left to the dead-event check',
    valueProblems({ only: { since: '1.0.0', params: { kind: ['list'] } } }, [
      source('a.ts', "export const KIND = 'other';"),
    ]).map(problem => problem.message),
    []
  );

  const graphed = { add: { since: '1.0.0', params: { method: ['manual', 'scan'] } } };
  const graphValues = (sources, taxonomy = graphed) =>
    valueProblems(taxonomy, sources).map(problem => problem.message);
  const addForm = lines =>
    source(
      'src/app/features/add/add-form.component.ts',
      [...lines, "analytics.trackAdd({ method: scanned ? SCANNED : 'manual' });"].join('\n')
    );
  const scanned = path => source(path, "export const SCANNED = 'scan';");

  check(
    "a value written only outside its sender's import graph is reported",
    graphValues([
      addForm([]),
      source(
        'src/app/features/scan/scan.utils.ts',
        "// analytics.trackAdd({ method: SCANNED });\nexport const SCANNED = 'scan';"
      ),
    ]),
    [notWritten('add.method', 'scan')]
  );
  check(
    'a value nothing its senders import writes is reported at the taxonomy and at each sender',
    valueProblems(graphed, [
      addForm([]),
      source('src/app/features/add/quick-add.component.ts', "analytics.trackAdd({ method: 'manual' });"),
      scanned('src/app/features/scan/scan.utils.ts'),
    ]).map(({ message, sites }) => [message, ...sites]),
    [
      [
        'add.method declares `scan`, which nothing its senders import writes; ' +
          'write it in a sender below or a file one imports, or drop it from the taxonomy',
        TAXONOMY,
        'src/app/features/add/add-form.component.ts',
        'src/app/features/add/quick-add.component.ts',
      ],
    ]
  );
  check(
    'a value an imported helper writes passes',
    graphValues([
      addForm(["import { methodOf } from '../../core/utils/method.utils';"]),
      source(
        'src/app/core/utils/method.utils.ts',
        "import { SCANNED } from '../../models/method.model';\nexport const methodOf = () => SCANNED;"
      ),
      scanned('src/app/models/method.model.ts'),
    ]),
    []
  );
  const chained = far => [
    addForm(["import { methodOf } from '../../core/utils/method.utils';"]),
    source('src/app/core/utils/method.utils.ts', "import { read } from './read.utils';\nexport const methodOf = () => read();"),
    source('src/app/core/utils/read.utils.ts', `import { SCANNED } from '../../models/method.model';\nexport const read = () => SCANNED;${far ? '' : "\nexport type Read = 'scan';"}`),
    scanned('src/app/models/method.model.ts'),
  ];
  check(
    'a value written three imports from its sender is not written for it, though the whole graph reaches the file, and one written two imports away is',
    [graphValues(chained(true)), graphValues(chained(false))],
    [[notWritten('add.method', 'scan')], []]
  );
  check(
    "a sender's reach is itself, what it imports and what those import, and a file two senders reach at different distances is read at the nearer",
    [...senderGraphs([...chained(true), source('src/app/features/add/quick-add.component.ts', "import { read } from '../../core/utils/read.utils';\nanalytics.trackView({});")])].map(([event, { graph }]) => [event, ...[...graph].map(path => path.replace('src/app/', '')).sort()]),
    [
      ['add', 'core/utils/method.utils.ts', 'core/utils/read.utils.ts', 'features/add/add-form.component.ts'],
      ['view', 'core/utils/read.utils.ts', 'features/add/quick-add.component.ts', 'models/method.model.ts'],
    ]
  );
  check(
    'an index barrel is followed',
    graphValues([
      addForm(["import { SCANNED } from '../../shared';"]),
      source('src/app/shared/index.ts', "export * from './method';"),
      scanned('src/app/shared/method.ts'),
    ]),
    []
  );
  check(
    'a skipped file is never entered',
    graphValues(
      [
        addForm([
          "import { ANALYTICS_EVENTS } from '../../core/config/analytics-events';",
          "import { fakeCamera } from '../../core/services/testing/camera-fake';",
        ]),
        source(
          'src/app/core/config/analytics-events.ts',
          "import { SCANNED } from '../../models/method.model';\nexport const ANALYTICS_EVENTS = { add: ['manual', 'scan', 'camera'] };"
        ),
        scanned('src/app/models/method.model.ts'),
        source('src/app/core/services/testing/camera-fake.ts', "export const fakeCamera = 'camera';"),
      ],
      { add: { since: '1.0.0', params: { method: ['manual', 'scan', 'camera'] } } }
    ),
    [
      notWritten('add.method', 'scan'),
      notWritten('add.method', 'camera'),
    ]
  );
  check(
    'a dynamic import() is followed',
    graphValues([
      addForm(["const scanStep = () => import('./scan-step').then(step => step.SCANNED);"]),
      scanned('src/app/features/add/scan-step.ts'),
    ]),
    []
  );
  check(
    'an import cycle ends',
    graphValues([
      addForm(["import { SCANNED } from './add-form.values';"]),
      source(
        'src/app/features/add/add-form.values.ts',
        "import { AddFormComponent } from './add-form.component';\nexport const SCANNED = 'scan';"
      ),
    ]),
    []
  );

  const helperCall = "analytics.trackReportView({ report_type: 'list' }); fake.trackOther();";
  const read = appCode(
    [
      source('src/app/core/services/testing/report-fake.ts', helperCall),
      source('src/app/features/reports/reports.testing.ts', helperCall),
      source('src/app/features/reports/reports.component.ts', `\n${helperCall}`),
    ],
    ['report_view']
  );
  check(
    'a testing helper is neither a source nor a call site',
    {
      sources: read.sources.map(file => file.path),
      calls: [...(read.callSites.get('report_view') ?? [])],
      unrelated: read.unknownMethods,
    },
    {
      sources: ['src/app/features/reports/reports.component.ts'],
      calls: ['src/app/features/reports/reports.component.ts:2'],
      unrelated: 1,
    }
  );

  const templateCalls = (files, events = ['report_view']) =>
    templateCallProblems(templatesOf(files), events).map(problem => problem.message);
  check(
    'a tracking call in a template is reported',
    templateCalls([
      source(
        'src/app/features/reports/reports.component.html',
        [
          '<!--',
          '  <button type="button" (click)="analytics.trackReportView({ report_type: \'list\' })">Show</button>',
          '-->',
          '<section>',
          '  <button type="button" (click)="analytics.trackReportView({ report_type: \'list\' })">Show</button>',
          '</section>',
        ].join('\n')
      ),
    ]),
    ['src/app/features/reports/reports.component.html:5 calls trackReportView from a template; call it from the class']
  );
  check(
    'a trackBy binding is not a call',
    templateCalls(
      [
        source(
          'src/app/features/transactions/transaction-list/transaction-list.component.html',
          [
            '<table mat-table [dataSource]="rows" [trackBy]="trackById">',
            '  @for (row of rows; track trackById($index, row)) {',
            '    <tr>{{ row.name }}</tr>',
            '  }',
            '  @for (cell of cells; track grid.trackCell($index, cell)) {',
            '    <td>{{ cell }}</td>',
            '  }',
            '</table>',
          ].join('\n')
        ),
      ],
      ['report_view', eventNameOf('trackById')]
    ),
    []
  );

  const inlineComponent = source(
    'src/app/features/reports/report-card.component.ts',
    [
      '@Component({',
      "  selector: 'app-report-card',",
      '  template: `',
      '    <button type="button" (click)="analytics.trackReportView({ report_type: \'list\' })">Show</button>',
      '  `,',
      '})',
      'export class ReportCardComponent {',
      '  protected readonly analytics = inject(AnalyticsService);',
      '  show(tab: string) { this.analytics.trackReportView({ report_type: tab }); }',
      '}',
    ].join('\n')
  );
  const quotedKey = source(
    'src/app/features/reports/report-chip.component.ts',
    [
      '@Component({',
      "  selector: 'app-report-chip',",
      `  "template": "<a (click)='analytics.trackReportView({ report_type: tab })'>Show</a>",`,
      '})',
      'export class ReportChipComponent {',
      '  protected readonly analytics = inject(AnalyticsService);',
      '}',
    ].join('\n')
  );
  const inline = appCode([inlineComponent, quotedKey], ['report_view']);
  check(
    'a tracking call in an inline template is reported, and the template is neither a call site nor a source',
    {
      problems: templateCalls([inlineComponent, quotedKey]),
      calls: [...(inline.callSites.get('report_view') ?? [])],
      unwritten: valueProblems({ report_view: { since: '1.0.0', params: { report_type: ['list'] } } }, [
        ...inline.sources,
        source(
          'src/app/features/reports/reports.component.ts',
          [
            "import { ReportCardComponent } from './report-card.component';",
            "import { ReportChipComponent } from './report-chip.component';",
            'analytics.trackReportView({ report_type: tab });',
          ].join('\n')
        ),
      ]).map(problem => problem.message),
    },
    {
      problems: [
        'src/app/features/reports/report-card.component.ts:4 calls trackReportView from a template; call it from the class',
        'src/app/features/reports/report-chip.component.ts:3 calls trackReportView from a template; call it from the class',
      ],
      calls: ['src/app/features/reports/report-card.component.ts:9'],
      unwritten: [notWritten('report_view.report_type', 'list')],
    }
  );

  const taxonomyFile = [
    '/** The events, their parameters and the values each may take. */',
    'export const ANALYTICS_EVENTS = {',
    "  add: { since: '1.0.0', params: { method: ['manual', 'scan'] } },",
    "  create: { since: '1.0.0', params: {} },",
    '} as const satisfies Record<string, { since: string; params: Record<string, readonly string[]> }>;',
    '',
    'export type AnalyticsEventName = keyof typeof ANALYTICS_EVENTS;',
    '',
    'export const ANALYTICS_EVENT_NAMES = Object.keys(ANALYTICS_EVENTS) as AnalyticsEventName[];',
    '',
    'export function validateAnalyticsParams(event: string, params: Record<string, unknown>): Record<string, string> | null {',
    '  return event in ANALYTICS_EVENTS ? (params as Record<string, string>) : null;',
    '}',
  ].join('\n');
  check('the loader reads the events the taxonomy file exports', await loadTaxonomy(taxonomyFile), {
    add: { since: '1.0.0', params: { method: ['manual', 'scan'] } },
    create: { since: '1.0.0', params: {} },
  });
  check(
    'a taxonomy file that imports anything is refused',
    await loadTaxonomy(`import type { Method } from './method';\n${taxonomyFile}`).then(
      () => 'loaded',
      error => error.message
    ),
    `${TAXONOMY} imports ./method; it is loaded alone, so it must import nothing`
  );
  check(
    'a taxonomy file that does not parse is refused',
    await loadTaxonomy(taxonomyFile.replace("'manual', 'scan'", "'manual' 'scan'")).then(
      () => 'loaded',
      error => error.message
    ),
    `${TAXONOMY}:3 does not parse: ',' expected.`
  );
  check(
    'a parse error over something left out is reported at the line it was left out of, not the line of the token after it',
    await Promise.all(
      [
        taxonomyFile.replace("['manual', 'scan'] } },", "['manual', 'scan'] } }"),
        taxonomyFile.replace("['manual', 'scan'] } },", "['manual', 'scan'] } }\n\n  /** The next event. */"),
        taxonomyFile.replace("['manual', 'scan'] } },", "['manual', 'scan'] }, },,"),
      ].map(broken => loadTaxonomy(broken).then(() => 'loaded', error => error.message))
    ),
    [`${TAXONOMY}:3 does not parse: ',' expected.`, `${TAXONOMY}:3 does not parse: ',' expected.`, `${TAXONOMY}:3 does not parse: Property assignment expected.`]
  );
  check(
    'a taxonomy file that exports no ANALYTICS_EVENTS is refused',
    await loadTaxonomy(taxonomyFile.replaceAll('ANALYTICS_EVENTS', 'EVENTS')).then(
      () => 'loaded',
      error => error.message
    ),
    `${TAXONOMY} exports no ANALYTICS_EVENTS object`
  );
  check(
    'a taxonomy file that throws as it loads is refused by name',
    await loadTaxonomy(`${taxonomyFile}\nexport const ORDER = ANALYTICS_EVENTS.add.params.missing.length;`).then(
      () => 'loaded',
      error => error.message
    ),
    `${TAXONOMY} does not load: Cannot read properties of undefined (reading 'length')`
  );

  check(
    'every file, directory and skipped path run() reads by name exists, and none of its lists is empty',
    {
      missing: [...RUN_INPUTS.files, ...RUN_INPUTS.directories, ...RUN_INPUTS.skipped].filter(path => !existsSync(path)),
      empty: Object.entries(RUN_INPUTS).filter(([, list]) => list.length === 0).map(([name]) => name),
      skippedOutside: RUN_INPUTS.skipped.filter(path => !RUN_INPUTS.directories.some(directory => path.startsWith(`${directory}/`))),
      taxonomySkipped: RUN_INPUTS.skipped.includes(TAXONOMY),
    },
    { missing: [], empty: [], skippedOutside: [], taxonomySkipped: true }
  );

  const REPORTS = 'src/app/features/reports/reports.component.ts';
  const BUDGETS = 'src/app/features/budgets/budgets.component.ts';
  const tree = (change = {}) => {
    const files = new Map([
      ...SKIP_PREFIXES.map(path => [path, 'export class Internal {\n  trackReportView(params: unknown): void {}\n}\n']),
      [
        TAXONOMY,
        [
          'export const ANALYTICS_EVENTS = {',
          "  report_view: { since: '1.0.0', params: { report_type: ['list', 'chart'], count: ['0', '1', '2'] } },",
          "  budget_create: { since: '1.1.0', params: {} },",
          '};',
        ].join('\n'),
      ],
      [ROUTES, ["  { path: '', redirectTo: 'reports' },", "  { path: 'reports', component: Reports },", "  { path: 'budgets', component: Budgets },", "  { path: '**', redirectTo: 'reports' },"].join('\n')],
      [REPORTS, "analytics.trackReportView({ report_type: chart ? 'chart' : 'list', count });\nother.trackSomething();"],
      [BUDGETS, 'analytics.trackBudgetCreate();'],
      ['src/app/features/budgets/budgets.component.html', '<p>{{ total }}</p>'],
      [
        DOC,
        [
          '<!-- analytics-registry:start -->',
          '| Event | Trigger | Params | Source | Since |',
          '|---|---|---|---|---|',
          `| \`report_view\` | a report opens | \`report_type\`, \`count\` | \`${REPORTS}\` | 1.0.0 |`,
          `| \`budget_create\` | a budget is saved | — | \`${BUDGETS}\` | 1.1.0 |`,
          '<!-- analytics-registry:end -->',
          '<!-- analytics-screens:start -->',
          '| Path | Screen |',
          '|---|---|',
          '| `reports` | Reports |',
          '| `budgets` | Budgets |',
          '<!-- analytics-screens:end -->',
          '<!-- analytics-params:start -->',
          '| Parameter | Values |',
          '|---|---|',
          '| `report_type` | `list`, `chart` |',
          '| `count` | `0`-`2` |',
          '<!-- analytics-params:end -->',
          '<!-- analytics-dimensions:start -->',
          '`report_type`, `count`.',
          '<!-- analytics-dimensions:end -->',
        ].join('\n'),
      ],
    ]);
    for (const [path, edit] of Object.entries(change)) {
      if (edit === null) files.delete(path);
      else files.set(path, typeof edit === 'function' ? edit(files.get(path)) : edit);
    }
    return {
      read: path => {
        if (!files.has(path)) throw new Error(`no such file ${path}`);
        return files.get(path);
      },
      exists: path => files.has(path),
      files: directory => [...files].filter(([path]) => path.startsWith(`${directory}/`) && /\.(ts|html)$/.test(path)).map(([path, body]) => ({ path, text: body })),
    };
  };
  const ran = async change => {
    const { code, err } = await run(tree(change));
    return [code, ...err.map(line => line.trim()).filter(line => line !== '' && !/^\d+ problem\(s\):$/.test(line))];
  };
  const update = `Update ${DOC} and ${TAXONOMY} in the same commit as the tagging change.`;
  const without = part => body => {
    if (!body.includes(part)) throw new Error(`the fixture holds no ${part}`);
    return body.replace(part, '');
  };
  const swapped = (part, other) => body => {
    if (!body.includes(part)) throw new Error(`the fixture holds no ${part}`);
    return body.replace(part, other);
  };

  check('run(): a tree whose taxonomy, call sites, routes and doc agree exits 0, having counted each', await run(tree()), {
    code: 0,
    out: [
      'Checked 2 events (1 unrelated track*() call skipped) against 2 registry rows, and 2 routed paths against 2 documented screens, ' +
        'and 2 parameters against the Parameter values table and the custom-dimension list, and 2 value cells against the values their parameters declare, ' +
        'and every declared value against what its senders write or import within 2 imports (1 to 1 of 3 source files), and 1 templates for a tracking call',
      `Every analytics call site and parameter is registered in ${DOC}, each value cell lists what its parameter declares, no template makes a tracking call, ` +
        'and every declared value is written by a sender, a file it imports, or a file one of those imports.',
    ],
    err: [],
  });
  check(
    'run(): stops, exit 1, on a taxonomy that does not load or declares nothing, a skipped path that is gone, and a table without its markers or its rows',
    [
      await ran({ [TAXONOMY]: swapped("['0', '1', '2'] } },", "['0', '1', '2'] } }") }),
      await ran({ [TAXONOMY]: 'export const ANALYTICS_EVENTS = {};' }),
      await ran({ [SKIP_PREFIXES[1]]: null }),
      await ran({ [DOC]: without('<!-- analytics-registry:start -->') }),
      await ran({ [DOC]: body => body.split('\n').filter(line => !line.includes('a report opens') && !line.includes('a budget is saved')).join('\n') }),
      await ran({ [DOC]: without('<!-- analytics-screens:end -->') }),
    ],
    [
      [1, `${TAXONOMY}:2 does not parse: ',' expected.`],
      [1, `${TAXONOMY} declares no events. That is never a real state — check the file.`],
      [1, `Skip path ${SKIP_PREFIXES[1]} does not exist. A stale entry silently turns its internal event names into call sites — fix the list.`],
      [1, `${DOC} is missing the <!-- analytics-registry:start/end --> markers.`],
      [1, `${DOC} has the registry markers but no rows between them.`],
      [1, `${DOC} is missing the <!-- analytics-screens:start/end --> markers.`],
    ]
  );
  check(
    'run(): an event without its row, a row without its call site, and a row for no event each fail',
    [
      await ran({ [DOC]: body => body.split('\n').filter(line => !line.includes('a budget is saved')).join('\n') }),
      await ran({ [BUDGETS]: 'export class Budgets {}' }),
      await ran({ [DOC]: swapped('| `budget_create` | a budget is saved', '| `budget_create` | a budget is saved | — | `x.ts` | 1.1.0 |\n| `goal_create` | a goal is saved') }),
    ],
    [
      [1, `budget_create — in the taxonomy but not listed in ${DOC}`, `${BUDGETS}:1`, update],
      [1, `budget_create — listed in ${DOC} but never sent from src/app`, `${DOC}:5`, update],
      [1, 'budget_create — sent from files the Source column does not list', BUDGETS, 'budget_create — Source column lists files with no call site', 'x.ts', `goal_create — listed in ${DOC} but absent from the taxonomy`, `${DOC}:6`, update],
    ]
  );
  check(
    "run(): a row's Params, Since and Source columns are each held to the taxonomy and the call sites",
    [
      await ran({ [DOC]: swapped('| `report_type`, `count` |', '| `count`, `report_type` |') }),
      await ran({ [DOC]: swapped(' | 1.1.0 |', ' | 1.2.0 |') }),
      await ran({ [DOC]: swapped(`\`${BUDGETS}\``, `\`${BUDGETS}\`, \`${REPORTS}\``) }),
      await ran({ 'src/app/features/budgets/quick-budget.component.ts': 'analytics.trackBudgetCreate();' }),
    ],
    [
      [1, `report_view — Params column disagrees with the taxonomy\n      ${DOC}:4   count, report_type\n      taxonomy            report_type, count`, update],
      [1, 'budget_create — Since column says 1.2.0, taxonomy says 1.1.0', `${DOC}:5`, update],
      [1, 'budget_create — Source column lists files with no call site', REPORTS, update],
      [1, 'budget_create — sent from files the Source column does not list', 'src/app/features/budgets/quick-budget.component.ts', update],
    ]
  );
  check(
    'run(): a routed path without its screen row and a screen row without its route each fail',
    [await ran({ [DOC]: without('| `budgets` | Budgets |') }), await ran({ [ROUTES]: without("  { path: 'budgets', component: Budgets },") })],
    [
      [1, `budgets — routed in ${ROUTES} but missing from the screen table`, ROUTES, update],
      [1, `budgets — in the screen table but not routed in ${ROUTES}`, DOC, update],
    ]
  );
  check(
    "run(): the parameter names, the value cells and the senders' reach are each wired to a failure",
    [
      await ran({ [DOC]: swapped('`report_type`, `count`.', '`report_type`.') }),
      await ran({ [DOC]: swapped('| `count` | `0`-`2` |', '| `count` | `0`-`3` |') }),
      await ran({ [REPORTS]: swapped("chart ? 'chart' : 'list'", "'list'") }),
    ],
    [
      [1, 'count — declared in the taxonomy but missing from the custom-dimension list under Console setup', `${DOC}:19`, update],
      [1, '`count` lists `3`, which no event declares', `${DOC}:17`, update],
      [1, 'report_view.report_type declares `chart`, which nothing its senders import writes; write it in a sender below or a file one imports, or drop it from the taxonomy', TAXONOMY, REPORTS, update],
    ]
  );
  check(
    'run(): a tracking call in a template fails alone, with no word about the doc, and beside another failure the doc is named',
    [
      await ran({ 'src/app/features/budgets/budgets.component.html': '<a (click)="analytics.trackBudgetCreate()">Add</a>' }),
      await ran({ 'src/app/features/budgets/budgets.component.html': '<a (click)="analytics.trackBudgetCreate()">Add</a>', [DOC]: without('| `budgets` | Budgets |') }),
    ],
    [
      [1, 'src/app/features/budgets/budgets.component.html:1 calls trackBudgetCreate from a template; call it from the class'],
      [1, 'src/app/features/budgets/budgets.component.html:1 calls trackBudgetCreate from a template; call it from the class', `budgets — routed in ${ROUTES} but missing from the screen table`, ROUTES, update],
    ]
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
  console.log(`check-analytics-registry self-test: ${results.length} passed`);
}

/** The repository as run() reads it from the working directory. */
const DISK = {
  read: path => readFileSync(path, 'utf8'),
  exists: path => existsSync(path),
  files: dir => walk(dir).map(file => ({ path: relative('.', file), text: readFileSync(file, 'utf8') })),
};

/**
 * The whole check, over `io`: `read(path)` a file's text, `exists(path)`, and `files(dir)` the
 * `{ path, text }` of each file walk() would list under a directory. Hands back the exit code and
 * the lines for standard output (`out`) and standard error (`err`), and prints nothing itself. It
 * stops at the first thing that leaves nothing to compare: a taxonomy that does not load or
 * declares no event, a skipped path that is gone, a table without its markers or without a row.
 * Otherwise every comparison runs and each problem is one failure: the template rule, the
 * registry's rows against the taxonomy and the call sites, the screen table against the routes,
 * the parameter names, the value cells, and the declared values against their senders' reach. A
 * failure marked `template` is a tracking call made from a template; it is fixed in the
 * component's class, so it alone asks for no change to the doc or the taxonomy.
 */
async function run(io = DISK) {
  const out = [];
  const err = [];
  const stop = message => {
    err.push(message);
    return { code: 1, out, err };
  };
  const failures = [];
  const fail = (message, sites = [], { template = false } = {}) => failures.push({ message, sites, template });

  let taxonomy;
  try {
    taxonomy = await loadTaxonomy(io.read(TAXONOMY));
  } catch (error) {
    return stop(error.message);
  }
  const taxonomyEvents = Object.keys(taxonomy);
  if (taxonomyEvents.length === 0) {
    return stop(`${TAXONOMY} declares no events. That is never a real state — check the file.`);
  }

  for (const prefix of RUN_INPUTS.skipped) {
    if (!io.exists(prefix)) {
      return stop(
        `Skip path ${prefix} does not exist. A stale entry silently turns its ` +
          `internal event names into call sites — fix the list.`
      );
    }
  }

  const appFiles = RUN_INPUTS.directories.flatMap(directory => io.files(directory));
  const { callSites, unknownMethods, sources } = appCode(appFiles, taxonomyEvents);
  const templates = templatesOf(appFiles);
  const templateCount = templates.length;

  for (const { message, sites } of templateCallProblems(templates, taxonomyEvents)) {
    fail(message, sites, { template: true });
  }

  const doc = io.read(DOC);

  const registry = sliceBetween(doc, REGISTRY_MARKER);
  if (!registry) {
    return stop(`${DOC} is missing the <!-- ${REGISTRY_MARKER}:start/end --> markers.`);
  }

  const rows = new Map();
  for (const line of registry.body.split('\n')) {
    const match = TABLE_ROW.exec(line);
    if (!match) continue;
    const [, event, , params, source, since] = match;
    rows.set(event, {
      params: params
        .split(',')
        .map(cell => cell.trim().replace(/`/g, ''))
        .filter(Boolean)
        .filter(cell => cell !== '—'),
      source: source
        .split(',')
        .map(cell => cell.trim().replace(/`/g, ''))
        .filter(Boolean),
      since: since.trim(),
      line: lineOf(doc, registry.offset + registry.body.indexOf(line)),
    });
  }

  if (rows.size === 0) {
    return stop(`${DOC} has the registry markers but no rows between them.`);
  }

  for (const event of taxonomyEvents) {
    const sites = callSites.get(event);
    const row = rows.get(event);

    if (!row) {
      fail(`${event} — in the taxonomy but not listed in ${DOC}`, [...(sites ?? [])]);
      continue;
    }

    if (!sites || sites.size === 0) {
      fail(`${event} — listed in ${DOC} but never sent from ${SOURCE_DIR}`, [`${DOC}:${row.line}`]);
      continue;
    }

    const declared = Object.keys(taxonomy[event].params);
    if (row.params.join(',') !== declared.join(',')) {
      fail(
        `${event} — Params column disagrees with the taxonomy\n` +
          `      ${DOC}:${row.line}   ${row.params.join(', ') || '—'}\n` +
          `      taxonomy            ${declared.join(', ') || '—'}`
      );
    }

    if (row.since !== taxonomy[event].since) {
      fail(
        `${event} — Since column says ${row.since}, taxonomy says ${taxonomy[event].since}`,
        [`${DOC}:${row.line}`]
      );
    }

    const actual = new Set([...sites].map(site => site.split(':')[0]));
    const listed = new Set(row.source);
    const missing = [...actual].filter(path => !listed.has(path));
    const stale = [...listed].filter(path => !actual.has(path));

    if (missing.length > 0) {
      fail(`${event} — sent from files the Source column does not list`, missing);
    }
    if (stale.length > 0) {
      fail(`${event} — Source column lists files with no call site`, stale);
    }
  }

  for (const event of rows.keys()) {
    if (!taxonomyEvents.includes(event)) {
      fail(`${event} — listed in ${DOC} but absent from the taxonomy`, [
        `${DOC}:${rows.get(event).line}`,
      ]);
    }
  }

  const screens = sliceBetween(doc, SCREENS_MARKER);
  if (!screens) {
    return stop(`${DOC} is missing the <!-- ${SCREENS_MARKER}:start/end --> markers.`);
  }

  const routesText = io.read(ROUTES);
  const routedPaths = new Set();
  for (const line of routesText.split('\n')) {
    if (line.includes('redirectTo')) continue;
    ROUTE_PATH.lastIndex = 0;
    let match;
    while ((match = ROUTE_PATH.exec(line)) !== null) {
      if (match[1] === '' || match[1] === '**') continue;
      routedPaths.add(match[1]);
    }
  }

  const documentedScreens = new Set();
  for (const line of screens.body.split('\n')) {
    const match = /^\|\s*`([^`]+)`\s*\|/.exec(line);
    if (match) documentedScreens.add(match[1]);
  }

  for (const path of routedPaths) {
    if (!documentedScreens.has(path)) {
      fail(`${path} — routed in ${ROUTES} but missing from the screen table`, [ROUTES]);
    }
  }
  for (const path of documentedScreens) {
    if (!routedPaths.has(path)) {
      fail(`${path} — in the screen table but not routed in ${ROUTES}`, [DOC]);
    }
  }

  for (const { message, sites } of parameterProblems(taxonomy, doc)) {
    fail(message, sites);
  }

  for (const { message, sites } of valueCellProblems(taxonomy, doc)) {
    fail(message, sites);
  }

  const eventGraphs = senderGraphs(sources);

  for (const { message, sites } of valueProblems(taxonomy, sources, eventGraphs)) {
    fail(message, sites);
  }

  const graphSizes = [...eventGraphs]
    .filter(([event]) => taxonomyEvents.includes(event))
    .map(([, { graph }]) => graph.size);
  const graphRange =
    graphSizes.length > 0
      ? ` (${Math.min(...graphSizes)} to ${Math.max(...graphSizes)} of ${sources.length} source files)`
      : '';
  const valueCells = tableNames(sliceBetween(doc, 'analytics-params')?.body ?? '').length;

  out.push(
    `Checked ${taxonomyEvents.length} events ` +
      `(${unknownMethods} unrelated track*() call${unknownMethods === 1 ? '' : 's'} skipped) ` +
      `against ${rows.size} registry rows, ` +
      `and ${routedPaths.size} routed paths against ${documentedScreens.size} documented screens, ` +
      `and ${declaredParameters(taxonomy).size} parameters against the Parameter values table ` +
      `and the custom-dimension list, ` +
      `and ${valueCells} value cells against the values their parameters declare, ` +
      `and every declared value against what its senders write or import within ${VALUE_REACH} imports${graphRange}, ` +
      `and ${templateCount} templates for a tracking call`
  );

  if (failures.length > 0) {
    err.push(`\n${failures.length} problem(s):\n`);
    for (const { message, sites } of failures) {
      err.push(`  ${message}`);
      for (const site of [...sites].sort()) {
        err.push(`      ${site}`);
      }
    }
    if (failures.some(failure => !failure.template)) {
      err.push(`\nUpdate ${DOC} and ${TAXONOMY} in the same commit as the tagging change.`);
    }
    return { code: 1, out, err };
  }

  out.push(
    `Every analytics call site and parameter is registered in ${DOC}, each value cell lists what its ` +
      `parameter declares, no template makes a tracking call, ` +
      `and every declared value is written by a sender, a file it imports, or a file one of those imports.`
  );
  return { code: 0, out, err };
}

if (process.argv.includes('--self-test')) {
  await selfTest();
  process.exit(0);
}

const result = await run();
for (const line of result.out) console.log(line);
for (const line of result.err) console.error(line);
process.exit(result.code);
