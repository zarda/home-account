/// <reference types="jasmine" />

/**
 * The page guard: puts the page back before each spec, and fails the run a
 * spec left changed. Imported for these side effects alone, once, by
 * src/test-main.ts, the only first-party code that runs after jasmine in
 * every run (test-main:check allows exactly that import).
 *
 * Before each spec, a top-level `beforeEach` compares `<html>`'s app classes,
 * the font scale, `<html lang>` and the page's scroll with what the spec
 * before started from, puts them back, and remembers which spec left them. A
 * scroll and a language are put back quietly. A class or a scale left behind fails the run once, at its
 * end, naming each spec, through `fail()` in a top-level `afterAll`, never
 * through `expect`. It also registers `seedReporter`, which prints the run's
 * seed once, at a failing run's first failure, through the console Karma
 * captures; a run that passes prints nothing.
 *
 * As the module loads, before jasmine runs a spec, it gives `<html>` the
 * theme class ThemeService resolves to on this host (`stampHostScheme`), so
 * no component's first render is laid out with neither class. The first
 * snapshot is taken after it, which makes the stamped class the page every
 * spec starts from and is put back to; ThemeService finds it as it is built
 * and puts it back as its injector goes.
 *
 * Hook order: this module imports `@angular/core/testing`, whose own
 * top-level hooks therefore register first. Jasmine runs a suite's
 * `beforeEach` hooks in the order they were registered and its `afterEach`
 * hooks in reverse, so this `beforeEach` runs after TestBed's and after the
 * spec before's teardown: a module torn down after each spec has put back
 * what its services stamped by the time the page is read. An `afterEach` here
 * would run before TestBed's teardown, which is why the leaking spec itself
 * cannot be failed and the guard reads the page as the next spec starts.
 *
 * The last spec has no next one, so the end-of-run check first calls
 * `getTestBed().resetTestingModule()`, which destroys that spec's fixtures,
 * then reads the page. A module kept between cases (`teardown: {
 * destroyAfterEach: false }`) is never torn down, by that call or by TestBed's
 * own hooks, so its injector never goes and its services never put back what
 * they stamped: such a spec puts the theme back itself, through
 * `keepTheThemeWhereFound` (painted-contrast.ts).
 *
 * A describe's `beforeAll` runs before this `beforeEach` does for the
 * describe's first spec. A change it makes to the page is therefore put back
 * before any of the describe's specs run, and named as left by the spec that
 * ran before them: a change the describe's specs need goes in a `beforeEach`,
 * and is put back in an `afterEach`. A change a describe's `afterAll` leaves
 * is named as left by the describe's last spec.
 *
 * The guard reads the page only between specs, so it names the spec a change
 * lands in, not the one that set it going: a class or a scale that lands
 * after a spec's teardown, from a timer, a late promise or a live effect in a
 * module kept between cases (an appearance switch on the machine mid-run, say),
 * is named as left by the spec that started last before it landed.
 */
import { getTestBed } from '@angular/core/testing';

import {
  LeftBehind,
  PageSnapshot,
  leftBehindFailure,
  pageSnapshot,
  seedReporter,
  settlePage,
  stampHostScheme,
} from './page-state';

/** The full name of the spec jasmine started last. */
let running = '';

/** The page as the running spec started from, once put back, and that spec's full name. */
let started: { page: PageSnapshot; by: string } | undefined;

/** Each spec that left the page changed, with what it left, in the order the run met them. */
const left: LeftBehind[] = [];

/**
 * Compares the page with what the spec before started from; on a change,
 * remembers that spec and what it left, and puts the page back. Returns the
 * page as it now stands, for the next spec to start from. When nothing
 * changed, that is the snapshot the spec before started from, which matches
 * the page in each thing a snapshot holds, so the page is read once per spec.
 * After a put-back the page is read again: a scroll the page can no longer
 * reach lands short of the snapshot.
 */
function settle(): PageSnapshot {
  if (!started) return pageSnapshot();
  const leak = settlePage(started.page, started.by);
  if (!leak) return started.page;
  left.push(leak);
  return pageSnapshot();
}

stampHostScheme();

jasmine.getEnv().addReporter({
  specStarted: result => {
    running = result.fullName;
  },
});

jasmine.getEnv().addReporter(seedReporter(console.log.bind(console)));

beforeEach(() => {
  started = { page: settle(), by: running };
});

afterAll(() => {
  try {
    getTestBed().resetTestingModule();
  } finally {
    settle();
    leftBehindFailure(left, fail);
  }
});
