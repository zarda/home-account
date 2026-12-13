#!/usr/bin/env node
/**
 * Names the installed tree for the caches of .github/actions/setup and the
 * smoke lanes of .github/workflows/ci.yml.
 *
 * Every deployment bumps the version, and the version is written in
 * package.json and twice in package-lock.json. A cache keyed on a hash of
 * the lockfile therefore misses on every bump, which is nearly every merge
 * and every pull request that carries one, though the tree `npm ci` builds
 * is the same. This prints two names that do not move with the version:
 *
 *   modules=<sha256>         what decides node_modules: the lockfile and
 *                            package.json's dependency maps and install
 *                            scripts, the version left out of both; .npmrc;
 *                            and the postinstall patch, which rewrites a
 *                            file inside node_modules
 *   firebase-tools=<version> what decides the emulators' jars: the version
 *                            the lockfile pins firebase-tools to
 *
 * The lines are `name=value`, so the setup action appends them to
 * GITHUB_OUTPUT as they are.
 *
 * package.json's maps are in the name as well as the lockfile's copy of
 * them: a range edited in package.json alone leaves the lockfile as it was,
 * and `npm ci` refuses that pair. With the maps in the name such a change
 * misses the cache and meets `npm ci`, as it did before there was a cache.
 *
 * `--self-test` runs the naming over canned files and exits non-zero if
 * the script itself is broken; npm's dependency-key:check runs it.
 */

import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';

const PACKAGE = 'package.json';
const LOCKFILE = 'package-lock.json';
const NPMRC = '.npmrc';
const PATCH = 'scripts/patch-capacitor-firebase-auth.sh';
const FIREBASE_TOOLS = 'node_modules/firebase-tools';
const DEPENDENCY_MAPS = ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies', 'overrides'];
const INSTALL_SCRIPTS = ['preinstall', 'install', 'postinstall', 'prepare'];

function picked(source, names) {
  const out = {};
  for (const name of names) {
    if (source?.[name] !== undefined) out[name] = source[name];
  }
  return out;
}

/** Pure naming over the parsed files and the two texts, so selfTest() needs no disk. */
function modulesKey(pkg, lock, npmrc, patch) {
  const root = lock?.packages?.[''];
  if (root === null || typeof root !== 'object') {
    throw new Error(`${LOCKFILE} has no root entry under packages: the naming no longer matches the lockfile.`);
  }
  const lockWithoutVersion = { ...lock, packages: { ...lock.packages, '': { ...root } } };
  delete lockWithoutVersion.version;
  delete lockWithoutVersion.packages[''].version;

  const named = {
    maps: picked(pkg, DEPENDENCY_MAPS),
    scripts: picked(pkg?.scripts, INSTALL_SCRIPTS),
    lock: lockWithoutVersion,
    npmrc,
    patch,
  };
  return createHash('sha256').update(JSON.stringify(named)).digest('hex');
}

function firebaseToolsVersion(lock) {
  const version = lock?.packages?.[FIREBASE_TOOLS]?.version;
  if (typeof version !== 'string' || version.length === 0) {
    throw new Error(`${LOCKFILE} pins no version at packages["${FIREBASE_TOOLS}"].`);
  }
  return version;
}

function textOf(path) {
  return existsSync(path) ? readFileSync(path, 'utf8') : '';
}

function run() {
  const pkg = JSON.parse(readFileSync(PACKAGE, 'utf8'));
  const lock = JSON.parse(readFileSync(LOCKFILE, 'utf8'));
  console.log(`modules=${modulesKey(pkg, lock, textOf(NPMRC), textOf(PATCH))}`);
  console.log(`firebase-tools=${firebaseToolsVersion(lock)}`);
}

function selfTest() {
  const cases = [];
  function check(name, actual, expected) {
    cases.push({ name, ok: JSON.stringify(actual) === JSON.stringify(expected), actual, expected });
  }
  const thrown = fn => {
    try {
      fn();
      return false;
    } catch {
      return true;
    }
  };

  const pkgAt = (version, change = pkg => pkg) =>
    change({
      name: 'app',
      version,
      scripts: { start: 'ng serve', postinstall: 'bash scripts/patch.sh' },
      dependencies: { rxjs: '~7.8.0' },
      devDependencies: { 'firebase-tools': '^15.20.0' },
    });
  const lockAt = (version, change = lock => lock) =>
    change({
      name: 'app',
      version,
      lockfileVersion: 3,
      packages: {
        '': { name: 'app', version, dependencies: { rxjs: '~7.8.0' }, devDependencies: { 'firebase-tools': '^15.20.0' } },
        'node_modules/rxjs': { version: '7.8.2', integrity: 'sha512-a' },
        [FIREBASE_TOOLS]: { version: '15.28.2', integrity: 'sha512-b' },
      },
    });
  const key = (pkg, lock, npmrc = 'legacy-peer-deps=true\n', patch = 'sed one\n') => modulesKey(pkg, lock, npmrc, patch);
  const base = key(pkgAt('26.12.195'), lockAt('26.12.195'));

  check('the name is a sha256 in hex', /^[0-9a-f]{64}$/.test(base), true);
  check('the same files give the same name', key(pkgAt('26.12.195'), lockAt('26.12.195')), base);
  check('a version bump in all three places keeps the name', key(pkgAt('26.12.196'), lockAt('26.12.196')), base);
  check(
    'a range edited in package.json alone changes the name',
    key(pkgAt('26.12.195', pkg => ({ ...pkg, dependencies: { rxjs: '~7.9.0' } })), lockAt('26.12.195')) === base,
    false
  );
  check(
    'an override added to package.json changes the name',
    key(pkgAt('26.12.195', pkg => ({ ...pkg, overrides: { semver: '7.7.0' } })), lockAt('26.12.195')) === base,
    false
  );
  check(
    'a resolved version changed in the lockfile changes the name',
    key(
      pkgAt('26.12.195'),
      lockAt('26.12.195', lock => {
        lock.packages['node_modules/rxjs'].version = '7.8.3';
        return lock;
      })
    ) === base,
    false
  );
  check(
    'an integrity changed in the lockfile changes the name',
    key(
      pkgAt('26.12.195'),
      lockAt('26.12.195', lock => {
        lock.packages['node_modules/rxjs'].integrity = 'sha512-c';
        return lock;
      })
    ) === base,
    false
  );
  check(
    'a dependency of the same version as the app keeps its version in the name',
    key(
      pkgAt('26.12.195'),
      lockAt('26.12.195', lock => {
        lock.packages['node_modules/rxjs'].version = '26.12.195';
        return lock;
      })
    ) === base,
    false
  );
  check(
    'a postinstall line changed in package.json changes the name',
    key(pkgAt('26.12.195', pkg => ({ ...pkg, scripts: { ...pkg.scripts, postinstall: 'bash other.sh' } })), lockAt('26.12.195')) === base,
    false
  );
  check(
    'a script that is no install script keeps the name',
    key(pkgAt('26.12.195', pkg => ({ ...pkg, scripts: { ...pkg.scripts, 'lanes:check': 'node x' } })), lockAt('26.12.195')),
    base
  );
  check('a changed .npmrc changes the name', key(pkgAt('26.12.195'), lockAt('26.12.195'), '') === base, false);
  check('a changed patch changes the name', key(pkgAt('26.12.195'), lockAt('26.12.195'), undefined, 'sed two\n') === base, false);
  check(
    'the naming leaves the lockfile it was given as it was',
    (() => {
      const lock = lockAt('26.12.195');
      key(pkgAt('26.12.195'), lock);
      return [lock.version, lock.packages[''].version];
    })(),
    ['26.12.195', '26.12.195']
  );
  check('a lockfile with no root entry is refused', thrown(() => key(pkgAt('1.0.0'), { packages: {} })), true);
  check('a lockfile with no packages is refused', thrown(() => key(pkgAt('1.0.0'), {})), true);

  check('firebase-tools is read at its pinned version', firebaseToolsVersion(lockAt('26.12.195')), '15.28.2');
  check('a lockfile without firebase-tools is refused', thrown(() => firebaseToolsVersion({ packages: {} })), true);
  check(
    'a firebase-tools entry without a version is refused',
    thrown(() => firebaseToolsVersion({ packages: { [FIREBASE_TOOLS]: {} } })),
    true
  );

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
  console.log(`dependency-key self-test: ${cases.length} passed`);
}

if (process.argv.includes('--self-test')) {
  selfTest();
} else {
  run();
}
