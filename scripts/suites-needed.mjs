#!/usr/bin/env node
/**
 * Says whether a change can reach the unit, date and smoke suites, for the
 * `changes` job of .github/workflows/ci.yml.
 *
 * Reads the changed paths from stdin, one a line, as
 * `git -c core.quotePath=false diff --no-renames --name-only` prints them,
 * and prints `true` or `false` on stdout: `false` only when there is at
 * least one path and every path is one no spec, no bundle and no emulator
 * rule reads. Those are the paths under `docs/`, `ios/` and `functions/`,
 * a markdown file anywhere but under `src/`, `public/`, `landing/` or
 * `.github/`, and
 * the root's `.gitignore` and `LICENSE`. The functions workspace has its own tests,
 * which the static lane runs on every change; the checks that read the
 * docs run there too.
 *
 * It fails open. An empty list prints `true`: a diff that could not be
 * read is piped here as nothing. Every path it does not know prints
 * `true`, and so does every path under `.github/`, since a change to the
 * workflow is a change to how the suites run. What it decided, and the first path that decided
 * it, goes to stderr for the job's log.
 *
 * `--self-test` runs the decision over canned lists and exits non-zero if
 * the script itself is broken; npm's suites:check runs it, and the
 * `changes` job runs it before it reads the real diff.
 */

import { readFileSync } from 'node:fs';

const SKIPPABLE_FOLDERS = ['docs/', 'ios/', 'functions/'];
const SKIPPABLE_FILES = ['.gitignore', 'LICENSE'];
const NEVER_SKIPPED_FOLDERS = ['src/', 'public/', 'landing/', '.github/'];

function pathsOf(text) {
  return text.split('\n').filter(line => line.length > 0);
}

function cannotReachTheSuites(path) {
  if (SKIPPABLE_FOLDERS.some(folder => path.startsWith(folder))) return true;
  if (SKIPPABLE_FILES.includes(path)) return true;
  return path.endsWith('.md') && !NEVER_SKIPPED_FOLDERS.some(folder => path.startsWith(folder));
}

/** Pure decision over the list of paths, so selfTest() needs no diff. */
function decide(paths) {
  if (paths.length === 0) {
    return { suites: true, reason: 'no changed path was read, so the suites run' };
  }
  const reaching = paths.filter(path => !cannotReachTheSuites(path));
  if (reaching.length === 0) {
    return {
      suites: false,
      reason: `none of the ${paths.length} changed path(s) can reach the suites, so they are skipped`,
    };
  }
  const others = reaching.length === 1 ? '' : ` and ${reaching.length - 1} more`;
  return { suites: true, reason: `${reaching[0]}${others} can reach the suites, so they run` };
}

function run() {
  const decision = decide(pathsOf(readFileSync(0, 'utf8')));
  console.error(decision.reason);
  console.log(String(decision.suites));
}

function selfTest() {
  const cases = [];
  function check(name, actual, expected) {
    cases.push({ name, ok: JSON.stringify(actual) === JSON.stringify(expected), actual, expected });
  }
  const suites = (...paths) => decide(paths).suites;

  const skippable = [
    'docs/x.md',
    'docs/ADR/README.md',
    'docs/model-probe/receipts.html',
    'ios/App/a.swift',
    'ios/App/CapApp-SPM/README.md',
    'functions/src/a.ts',
    'functions/package-lock.json',
    'README.md',
    '.gitignore',
    'LICENSE',
  ];
  check('a change to only docs, ios, functions and markdown skips the suites', suites(...skippable), false);
  for (const path of skippable) {
    check(`${path} alone skips the suites`, suites(path), false);
  }

  const reaching = [
    'src/app/a.ts',
    'src/app/a.spec.ts',
    'src/assets/help.md',
    'public/a.png',
    'public/notes.md',
    'landing/template.html',
    'landing/copy/en.json',
    'landing/notes.md',
    'angular.json',
    'firebase.json',
    'firestore.rules',
    'firestore.indexes.json',
    'storage.rules',
    'package.json',
    'package-lock.json',
    'tsconfig.spec.json',
    'karma.forced-colors.conf.cjs',
    'scripts/a.mjs',
    '.github/workflows/ci.yml',
    '.github/actions/setup/action.yml',
    '.github/dependabot.yml',
    '.github/pull_request_template.md',
    '.github/actions/setup/README.md',
    'docs',
    'functions',
    'documents/a.txt',
    'iosfolder/a.swift',
    'src/functions/a.ts',
    'LICENSE.txt',
    'src/.gitignore',
    'a.MD',
  ];
  for (const path of reaching) {
    check(`${path} alone runs the suites`, suites(path), true);
    check(`${path} among skippable paths runs the suites`, suites('docs/x.md', path, 'functions/src/a.ts'), true);
  }

  check('an empty list runs the suites', suites(), true);
  check('empty input reads as an empty list', pathsOf(''), []);
  check('a lone newline reads as an empty list', pathsOf('\n'), []);
  check('a trailing newline adds no path', pathsOf('docs/a.md\nsrc/a.ts\n'), ['docs/a.md', 'src/a.ts']);
  check('a path with a space is read whole', pathsOf('docs/a b.md\n'), ['docs/a b.md']);
  check('a path with a space under docs skips the suites', suites('docs/a b.md'), false);
  check('a path with a space under src runs the suites', suites('src/app/a b.ts'), true);
  check('a non-ASCII path is read whole', pathsOf('docs/說明.md\nsrc/app/說明.ts\n'), ['docs/說明.md', 'src/app/說明.ts']);
  check('a non-ASCII path under docs skips the suites', suites('docs/說明.md'), false);
  check('a non-ASCII path under src runs the suites', suites('src/app/說明.ts'), true);
  check('a path git quoted, since nobody turned quoting off, runs the suites', suites('"docs/\\350\\252\\252.md"'), true);
  check('the reason names the first path that reaches the suites', decide(['docs/a.md', 'src/a.ts', 'src/b.ts']).reason.startsWith('src/a.ts and 1 more'), true);

  const failed = cases.filter(c => !c.ok);
  for (const c of cases) {
    console.log(`  ${c.ok ? 'ok  ' : 'FAIL'} ${c.name}`);
    if (!c.ok) {
      console.error(`       expected ${JSON.stringify(c.expected)}`);
      console.error(`       actual   ${JSON.stringify(c.actual)}`);
    }
  }
  if (failed.length > 0) {
    console.error(`\n${failed.length} self-test failure(s) — the script itself is broken.`);
    process.exit(1);
  }
  console.log(`suites-needed self-test: ${cases.length} passed`);
}

if (process.argv.includes('--self-test')) {
  selfTest();
} else {
  run();
}
