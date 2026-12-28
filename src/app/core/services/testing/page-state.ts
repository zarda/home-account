/// <reference types="jasmine" />

/**
 * What the page guard (page-guard.ts) reads off the page between specs, how
 * it puts the page back, and how it fails a run. Importing this registers
 * nothing: the guard's hooks live in page-guard.ts, which src/test-main.ts
 * imports, so a spec can call each function here on the page as it stands.
 */

/**
 * The classes the app sets on `<html>`: the scheme ThemeService resolves to,
 * and AccessibilityService's high contrast and reduced motion. Only these are
 * read, never the whole class list: the CDK's `cdk-global-scrollblock` comes
 * and goes with a dialog's overlay, which a module kept between cases keeps
 * open, and is no change the app made.
 */
export const APP_CLASSES = ['light-theme', 'dark-theme', 'high-contrast', 'reduced-motion'] as const;

export type AppClass = (typeof APP_CLASSES)[number];

/** The page as a spec found it, or left it. */
export interface PageSnapshot {
  /** How far the page is scrolled down, in px: the document's scrolling element, as `keepThePageWhereFound` reads it. */
  top: number;
  /** How far the page is scrolled across, in px. */
  left: number;
  /** The app's classes `<html>` carries, in `APP_CLASSES` order. */
  classes: AppClass[];
  /** `--app-font-scale` on `<html>`'s own style, as AccessibilityService sets it: '' when unset, as the default scale leaves it. */
  fontScale: string;
  /** `<html lang>`, as TranslationService's `setLocale` sets it: '' when unset. */
  lang: string;
}

/**
 * One way the page differs from a snapshot. The guard puts a scroll back
 * quietly, since focusing a fixture below the fold scrolls the page by
 * nature, and a language too, since a spec of the real `setLocale` sets it
 * by nature; a class or a scale left behind fails the run. A language left
 * behind would carry a `:lang(ja)` rule into the specs after it, by the
 * order they ran in.
 */
export interface PageChange {
  kind: 'scroll' | 'class' | 'scale' | 'lang';
  text: string;
}

/** A spec that left the page changed, by its full name, and what it left. */
export interface LeftBehind {
  spec: string;
  changes: PageChange[];
}

const FONT_SCALE = '--app-font-scale';

/** The page's scroll, its app classes, its font scale and its language, read off `doc`. */
export function pageSnapshot(doc: Document = document): PageSnapshot {
  const root = doc.documentElement;
  const page = doc.scrollingElement ?? root;
  return {
    top: page.scrollTop,
    left: page.scrollLeft,
    classes: APP_CLASSES.filter(name => root.classList.contains(name)),
    fontScale: root.style.getPropertyValue(FONT_SCALE).trim(),
    lang: root.lang,
  };
}

/** The two classes ThemeService stamps on `<html>`, one at a time. */
const THEME_CLASSES = ['light-theme', 'dark-theme'] as const;

/**
 * Gives `doc`'s `<html>` the theme class ThemeService resolves to with no
 * saved preference, `dark-theme` on a host whose scheme is dark and
 * `light-theme` on any other, unless the page already carries one of the two,
 * and answers the class the page carries. The guard calls it once, as its
 * module loads, before jasmine runs a spec: ThemeService is built lazily and
 * stamps from an effect, so without it a component's first render is laid out
 * with no theme class, and a style read forced during that render starts
 * colour transitions on a dark host when the class lands (#693). The service
 * puts back the classes it found once its injector goes, so the stamped class
 * is the page every spec starts from.
 */
export function stampHostScheme(
  doc: Document = document,
  dark: boolean = window.matchMedia('(prefers-color-scheme: dark)').matches
): AppClass {
  const root = doc.documentElement;
  const carried = THEME_CLASSES.find(name => root.classList.contains(name));
  if (carried) return carried;
  const stamped = dark ? 'dark-theme' : 'light-theme';
  root.classList.add(stamped);
  return stamped;
}

/** Each way `after` differs from `before`, each named for the run's report; none when they match. */
export function pageChanges(before: PageSnapshot, after: PageSnapshot): PageChange[] {
  const changes: PageChange[] = [];
  if (before.top !== after.top || before.left !== after.left) {
    changes.push({
      kind: 'scroll',
      text: `scrolled to (${after.left}, ${after.top}) from (${before.left}, ${before.top})`,
    });
  }
  for (const name of APP_CLASSES) {
    const had = before.classes.includes(name);
    const has = after.classes.includes(name);
    if (had !== has) changes.push({ kind: 'class', text: `${name} ${has ? 'put on' : 'taken off'} <html>` });
  }
  if (before.fontScale !== after.fontScale) {
    changes.push({
      kind: 'scale',
      text: `${FONT_SCALE} ${after.fontScale || 'unset'}, was ${before.fontScale || 'unset'}`,
    });
  }
  if (before.lang !== after.lang) {
    changes.push({ kind: 'lang', text: `<html lang> ${after.lang || 'unset'}, was ${before.lang || 'unset'}` });
  }
  return changes;
}

/** Puts `doc`'s app classes, font scale, language and scroll back as `snapshot` holds them, at once. */
export function putPageBack(snapshot: PageSnapshot, doc: Document = document): void {
  const root = doc.documentElement;
  for (const name of APP_CLASSES) root.classList.toggle(name, snapshot.classes.includes(name));
  if (snapshot.fontScale) root.style.setProperty(FONT_SCALE, snapshot.fontScale);
  else root.style.removeProperty(FONT_SCALE);
  if (snapshot.lang) root.lang = snapshot.lang;
  else root.removeAttribute('lang');
  (doc.scrollingElement ?? root).scrollTo({ top: snapshot.top, left: snapshot.left, behavior: 'instant' });
}

/**
 * The guard's step between two specs: compares `doc` with `started`, the page
 * as the spec `by` started from it; on a change, puts the page back as
 * `started` holds it and returns that spec with what it left. Returns
 * undefined, and leaves the page alone, when nothing changed.
 */
export function settlePage(started: PageSnapshot, by: string, doc: Document = document): LeftBehind | undefined {
  const changes = pageChanges(started, pageSnapshot(doc));
  if (changes.length === 0) return undefined;
  putPageBack(started, doc);
  return { spec: by, changes };
}

/** The changes the guard puts back without failing the run. */
const QUIET: readonly PageChange['kind'][] = ['scroll', 'lang'];

/**
 * Calls `fail` once, naming each spec in `left` that left a class or the font
 * scale changed and what it left, and does nothing when none did: a scroll or
 * a language alone is no failure. Never `expect`: an expectation set from a
 * hook every spec runs would count as each spec's own, and a spec that sets
 * none would no longer fail (failSpecWithNoExpectations, ADR 0187).
 */
export function leftBehindFailure(left: readonly LeftBehind[], fail: (message: string) => void): void {
  const named = left
    .map(({ spec, changes }) => ({ spec, changes: changes.filter(change => !QUIET.includes(change.kind)) }))
    .filter(({ changes }) => changes.length > 0);
  if (named.length === 0) return;
  fail(
    `${named.length === 1 ? 'A spec' : `${named.length} specs`} left <html>'s app classes or font scale ` +
      'changed for the specs after them. The page guard put the page back before the next spec; ' +
      'fix each at its cause:\n' +
      named.map(({ spec, changes }) => `  ${spec}: ${changes.map(change => change.text).join('; ')}`).join('\n')
  );
}

/**
 * A jasmine reporter that prints the run's seed once, through `log`, at the
 * first failure it hears of: a spec or a suite that failed, or a run that
 * ended failed, which is how an `afterAll` at the top fails one (the page
 * guard's end-of-run check among them). A run that passes, or ends
 * incomplete on a focused spec, prints nothing, so a green run adds no `LOG: `
 * line. Jasmine runs the specs in random order and makes up a seed when none
 * is set; the line says how to run the same order again: that seed in
 * src/test-main.ts's jasmine configuration, which test-main:check allows and
 * karma-jasmine's start leaves alone, and the same command. Jasmine orders
 * by a hash of the seed and each spec's id, and ids are handed out in the
 * order the specs register, so a run that loads another set of files (a
 * focused `--include`, another `--exclude`) gets another order from the same
 * seed.
 */
export function seedReporter(log: (line: string) => void): jasmine.CustomReporter {
  let seed: string | undefined;
  let printed = false;
  const printOnce = (): void => {
    if (printed || seed === undefined) return;
    printed = true;
    log(
      `[jasmine] seed ${seed}: to run this order again, add seed: '${seed}' to jasmine.getEnv().configure(...) in src/test-main.ts and run the same command`
    );
  };
  return {
    jasmineStarted: info => {
      seed = String(info.order.seed);
    },
    specDone: result => {
      if (result.status === 'failed') printOnce();
    },
    suiteDone: result => {
      if (result.status === 'failed') printOnce();
    },
    jasmineDone: info => {
      if (info.overallStatus === 'failed') printOnce();
    },
  };
}
