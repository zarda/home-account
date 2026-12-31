/// <reference types="jasmine" />

/**
 * What the page guard (page-guard.ts) reads off the page between specs, how
 * it puts the page back, how it fails a run, and how it names what it put
 * back without failing one. Importing this registers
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
  /** `<html dir>`, as AppDirectionality sets it: '' when unset. */
  dir: string;
  /** The document's title, as the route table's title strategy sets it. */
  title: string;
  /** Each theme-color meta in the page with its content, as ThemeService rewrites it: none in a page that has no such meta. */
  themeColor: { meta: HTMLMetaElement; content: string | null }[];
  /** `<body>`'s own child nodes, each by identity. */
  body: ChildNode[];
  /** What stands in the CDK's overlay containers: each open overlay's wrapper, backdrop or bounding box, by identity. */
  overlays: Element[];
  /** The element that holds focus, or null when `<body>` or nothing does. */
  focus: Element | null;
  /** `<body>`'s own classes, as NotificationService and MainLayoutComponent put one on for a notice or the bottom bar. */
  bodyClasses: string[];
}

/**
 * One way the page differs from a snapshot. The guard puts a scroll back
 * quietly, since focusing a fixture below the fold scrolls the page by
 * nature, and a language too, since a spec of the real `setLocale` sets it
 * by nature; a class or a scale left behind fails the run. A language left
 * behind would carry a `:lang(ja)` rule into the specs after it, by the
 * order they ran in. The other eight (`NAMED`) are put back and named at the
 * run's end, and fail nothing: a node left on `<body>`, an overlay left
 * open, focus left on a node, `<html dir>`, the title, a theme-color meta, a
 * class of `<body>` and a key left in either storage.
 */
export interface PageChange {
  kind: 'scroll' | 'class' | 'scale' | 'lang' | 'nodes' | 'overlay' | 'focus' | 'dir' | 'title' | 'theme-color' | 'body-class' | 'storage';
  text: string;
}

/**
 * The changes the guard puts back and names without failing the run. A
 * module kept between cases (`teardown: { destroyAfterEach: false }`) is
 * exempt from all eight: its injector never goes, so its overlay container,
 * its open dialogs, its router's title, its shell's class on `<body>`, what
 * it stored and whatever holds focus stand until the run ends, and its later
 * cases read them.
 */
export const NAMED: readonly PageChange['kind'][] = ['nodes', 'overlay', 'focus', 'dir', 'title', 'theme-color', 'body-class', 'storage'];

/** A spec that left the page changed, by its full name, and what it left. */
export interface LeftBehind {
  spec: string;
  changes: PageChange[];
}

const FONT_SCALE = '--app-font-scale';

const THEME_COLOR = 'meta[name="theme-color"]';
const OVERLAY_CONTAINER = 'cdk-overlay-container';

/** What stands in each of `doc`'s overlay containers, in document order. */
function overlayNodes(doc: Document): Element[] {
  const containers = doc.getElementsByClassName(OVERLAY_CONTAINER);
  if (containers.length === 0) return [];
  return Array.from(containers).flatMap(container => Array.from(container.children));
}

/** The element of `doc` that holds focus, or null when `<body>` or nothing does. */
function focusHeld(doc: Document): Element | null {
  const active = doc.activeElement;
  return active && active !== doc.body && active !== doc.documentElement ? active : null;
}

/** The two storages a page has. */
const STORAGES = ['localStorage', 'sessionStorage'] as const;

type StorageName = (typeof STORAGES)[number];

/** The keys `doc`'s window holds in the storage `name`, sorted: none when it has no window. */
function storedKeys(doc: Document, name: StorageName): string[] {
  const storage = doc.defaultView?.[name];
  return storage ? Object.keys(storage).sort() : [];
}

/**
 * Watches localStorage and sessionStorage for the keys a spec leaves, apart
 * from `PageSnapshot`: a describe's `beforeAll` stores what its cases need
 * (the smoke files' exchange rates), and it runs before the guard's next
 * `beforeEach`, where a snapshot would take that key for the last spec's and
 * remove it. So the storages are read as the spec ends, and once more at the
 * next thing jasmine reports, which comes before any `beforeAll`: a key
 * written by work that ends just after its case is the spec's too. A key is
 * read by name, never by what it holds; one that was there, or that a spec
 * took out, is no change.
 */
export class StorageWatch {
  private found: Record<StorageName, string[]> | undefined;
  private ended = false;
  private kept = false;
  private readonly left: Record<StorageName, Set<string>> = { localStorage: new Set(), sessionStorage: new Set() };

  constructor(private readonly doc: Document = document) {}

  /** A spec starts from the storages as they stand. */
  begin(): void {
    this.found = { localStorage: storedKeys(this.doc, 'localStorage'), sessionStorage: storedKeys(this.doc, 'sessionStorage') };
    this.ended = false;
  }

  /** The spec ended, its hooks and its module's teardown included. What a module that is `kept` stored stays, unnamed. */
  end(kept: boolean): void {
    if (this.ended) this.close();
    if (!this.found) return;
    this.kept = kept;
    this.ended = true;
    this.takeOut();
  }

  /** Jasmine reported the next thing after the spec's end: the last reading that is the spec's. Nothing on a later call. */
  close(): void {
    if (!this.ended) return;
    this.takeOut();
    this.found = undefined;
    this.ended = false;
  }

  /** What the last spec left, once: undefined when it left nothing. */
  taken(): PageChange | undefined {
    const text = STORAGES.filter(name => this.left[name].size > 0)
      .map(name => {
        const keys = Array.from(this.left[name]).sort();
        this.left[name].clear();
        return `${keys.length} ${keys.length === 1 ? 'key' : 'keys'} left in ${name}: ${keys.join(', ')}`;
      })
      .join('; ');
    return text ? { kind: 'storage', text } : undefined;
  }

  private takeOut(): void {
    if (!this.found || this.kept) return;
    for (const name of STORAGES) {
      for (const key of added(this.found[name], storedKeys(this.doc, name))) {
        this.left[name].add(key);
        this.doc.defaultView?.[name].removeItem(key);
      }
    }
  }
}

/**
 * The page's scroll, its app classes, its font scale, its language and
 * direction, its title, its theme-color metas, `<body>`'s nodes and classes,
 * its open overlays and what holds focus, read off `doc`.
 */
export function pageSnapshot(doc: Document = document): PageSnapshot {
  const root = doc.documentElement;
  const page = doc.scrollingElement ?? root;
  return {
    top: page.scrollTop,
    left: page.scrollLeft,
    classes: APP_CLASSES.filter(name => root.classList.contains(name)),
    fontScale: root.style.getPropertyValue(FONT_SCALE).trim(),
    lang: root.lang,
    dir: root.getAttribute('dir') ?? '',
    title: doc.title,
    themeColor: Array.from(doc.querySelectorAll<HTMLMetaElement>(THEME_COLOR), meta => ({ meta, content: meta.getAttribute('content') })),
    body: doc.body ? Array.from(doc.body.childNodes) : [],
    overlays: overlayNodes(doc),
    focus: focusHeld(doc),
    bodyClasses: doc.body ? Array.from(doc.body.classList) : [],
  };
}

/** A node as the notice names it: `<div#id.one.two>` by its tag, id and first two classes, a text node by its first words. */
function nodeName(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) return `text "${(node.textContent ?? '').trim().slice(0, 24)}"`;
  if (!(node instanceof Element) && node.nodeType !== Node.ELEMENT_NODE) return node.nodeName.toLowerCase();
  const element = node as Element;
  const classes = Array.from(element.classList).slice(0, 2);
  return `<${element.tagName.toLowerCase()}${element.id ? `#${element.id}` : ''}${classes.map(name => `.${name}`).join('')}>`;
}

/** The first three of `nodes` by name, and how many more there are. */
function nodeNames(nodes: readonly Node[]): string {
  const named = nodes.slice(0, 3).map(nodeName).join(', ');
  return nodes.length > 3 ? `${named} and ${nodes.length - 3} more` : named;
}

/** Those of `now` that `then` does not hold, by identity: none, with no search, when the two lists match. */
function added<T>(then: readonly T[], now: readonly T[]): T[] {
  if (then.length === now.length && now.every((item, index) => item === then[index])) return [];
  const held = new Set(then);
  return now.filter(item => !held.has(item));
}

/** The contents of a page's theme-color metas, as one line: `unset` when it has none. */
function themeColorText(metas: PageSnapshot['themeColor']): string {
  return metas.length === 0 ? 'unset' : metas.map(({ content }) => content ?? 'no content').join(', ');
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
  const nodes = added(before.body, after.body);
  if (nodes.length > 0) {
    changes.push({ kind: 'nodes', text: `${nodes.length} ${nodes.length === 1 ? 'node' : 'nodes'} left on <body>: ${nodeNames(nodes)}` });
  }
  const overlays = added(before.overlays, after.overlays);
  if (overlays.length > 0) {
    changes.push({
      kind: 'overlay',
      text: `${overlays.length} overlay ${overlays.length === 1 ? 'node' : 'nodes'} left open: ${nodeNames(overlays)}`,
    });
  }
  if (after.focus && after.focus !== before.focus) changes.push({ kind: 'focus', text: `focus left on ${nodeName(after.focus)}` });
  if (before.dir !== after.dir) {
    changes.push({ kind: 'dir', text: `<html dir> ${after.dir || 'unset'}, was ${before.dir || 'unset'}` });
  }
  if (before.title !== after.title) changes.push({ kind: 'title', text: `title "${after.title}", was "${before.title}"` });
  const colourBefore = themeColorText(before.themeColor);
  const colourAfter = themeColorText(after.themeColor);
  if (colourBefore !== colourAfter || added(before.themeColor.map(({ meta }) => meta), after.themeColor.map(({ meta }) => meta)).length > 0) {
    changes.push({ kind: 'theme-color', text: `theme-color ${colourAfter}, was ${colourBefore}` });
  }
  const classes = added(before.bodyClasses, after.bodyClasses);
  if (classes.length > 0) changes.push({ kind: 'body-class', text: `${classes.join(' and ')} left on <body>` });
  return changes;
}

/**
 * Puts `doc`'s app classes, font scale, language and scroll back as
 * `snapshot` holds them, at once, and nothing else: what a describe that
 * keeps its module puts back for itself (`keepTheThemeWhereFound`), and what
 * the guard puts back after a spec that kept its module.
 */
export function putPageBack(snapshot: PageSnapshot, doc: Document = document): void {
  putBack(snapshot, doc, false);
}

/**
 * Puts back what `putPageBack` does and the things of `NAMED` with it, the
 * storages apart, whose keys `StorageWatch` takes out:
 * takes off `<body>` each node the snapshot lacks and out of the overlay
 * containers each overlay it lacks, takes focus off a node that did not hold
 * it and off `<body>` a class it lacked, and puts back the direction, the
 * title and the theme-color metas. The guard's put-back after a spec whose module was torn down.
 */
export function putWholePageBack(snapshot: PageSnapshot, doc: Document = document): void {
  putBack(snapshot, doc, true);
}

/** The scroll goes last, once the page is as tall as it was. */
function putBack(snapshot: PageSnapshot, doc: Document, whole: boolean): void {
  const root = doc.documentElement;
  for (const name of APP_CLASSES) root.classList.toggle(name, snapshot.classes.includes(name));
  if (snapshot.fontScale) root.style.setProperty(FONT_SCALE, snapshot.fontScale);
  else root.style.removeProperty(FONT_SCALE);
  if (snapshot.lang) root.lang = snapshot.lang;
  else root.removeAttribute('lang');
  if (whole) putTheRestBack(snapshot, doc);
  (doc.scrollingElement ?? root).scrollTo({ top: snapshot.top, left: snapshot.left, behavior: 'instant' });
}

/** The seven things of `NAMED` a snapshot holds, put back as it holds them. */
function putTheRestBack(snapshot: PageSnapshot, doc: Document): void {
  const root = doc.documentElement;
  if (doc.body) for (const node of added(snapshot.body, Array.from(doc.body.childNodes))) node.remove();
  for (const node of added(snapshot.overlays, overlayNodes(doc))) node.remove();
  const focused = focusHeld(doc);
  if (focused && focused !== snapshot.focus) (focused as HTMLElement | SVGElement).blur();
  if (snapshot.dir) root.setAttribute('dir', snapshot.dir);
  else root.removeAttribute('dir');
  if (doc.title !== snapshot.title) doc.title = snapshot.title;
  const metas = snapshot.themeColor.map(({ meta }) => meta);
  for (const meta of added(metas, Array.from(doc.querySelectorAll<HTMLMetaElement>(THEME_COLOR)))) meta.remove();
  for (const { meta, content } of snapshot.themeColor) {
    if (!meta.isConnected) doc.head.appendChild(meta);
    if (content === null) meta.removeAttribute('content');
    else if (meta.getAttribute('content') !== content) meta.setAttribute('content', content);
  }
  for (const name of added(snapshot.bodyClasses, Array.from(doc.body?.classList ?? []))) doc.body.classList.remove(name);
}

/**
 * The guard's step between two specs: compares `doc` with `started`, the page
 * as the spec `by` started from it; on a change, puts the page back as
 * `started` holds it and returns that spec with what it left. Returns
 * undefined, and leaves the page alone, when nothing changed. A spec that
 * `kept` its module is read for the scroll, the classes, the scale and the
 * language alone, and what else it left stays where it is.
 */
export function settlePage(started: PageSnapshot, by: string, doc: Document = document, kept = false): LeftBehind | undefined {
  const all = pageChanges(started, pageSnapshot(doc));
  const changes = kept ? all.filter(change => !NAMED.includes(change.kind)) : all;
  if (changes.length === 0) return undefined;
  if (kept) putPageBack(started, doc);
  else putWholePageBack(started, doc);
  return { spec: by, changes };
}

/**
 * Whether the module `testBed` holds is kept once its spec ends (`teardown:
 * { destroyAfterEach: false }`), by the question TestBed's own hooks ask. It
 * is asked while the spec's module still stands, in the guard's `afterEach`:
 * TestBed forgets the answer as it resets. A TestBed that no longer answers
 * reads as torn down, and page-state.spec.ts holds that it still does.
 */
export function keepsItsModule(testBed: object): boolean {
  const ask = (testBed as { shouldTearDownTestingModule?: () => boolean }).shouldTearDownTestingModule;
  return typeof ask === 'function' ? ask.call(testBed) === false : false;
}

/** The changes the guard puts back without failing the run. */
const QUIET: readonly PageChange['kind'][] = ['scroll', 'lang', ...NAMED];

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
 * Prints once, through `log`, each spec in `left` that left one of the eight
 * things of `NAMED` and what it left, and prints nothing when none did. It
 * fails nothing and sets no expectation: the guard has put each back, and
 * the line is there for the spec to be fixed at its cause.
 */
export function leftBehindNotice(left: readonly LeftBehind[], log: (line: string) => void): void {
  const named = left
    .map(({ spec, changes }) => ({ spec, changes: changes.filter(change => NAMED.includes(change.kind)) }))
    .filter(({ changes }) => changes.length > 0);
  if (named.length === 0) return;
  log(
    `[page guard] ${named.length === 1 ? 'A spec' : `${named.length} specs`} left the page changed beside what fails a run. ` +
      'Each was put back before the next spec; fix each at its cause:\n' +
      named.map(({ spec, changes }) => `  ${spec}: ${changes.map(change => change.text).join('; ')}`).join('\n')
  );
}

/** The hosts a unit spec may ask: this machine, by either name. */
const LOCAL_HOSTS = ['localhost', '127.0.0.1'];

/**
 * `send` with every request to another host refused: it rejects with the
 * address, as a machine with no network would, and is never sent. An answer
 * from the network lands when it likes, and one that lands after its spec
 * stores what it brought in another spec's page. A request to this machine,
 * and one for a `data:` or a `blob:` the page holds, is sent as given.
 */
export function refusingFetch(send: typeof fetch): typeof fetch {
  return (input, init) => {
    const { href, protocol, hostname } = new URL(input instanceof Request ? input.url : String(input), document.baseURI);
    if (!/^https?:$/.test(protocol) || LOCAL_HOSTS.includes(hostname)) return send(input, init);
    return Promise.reject(new Error(`[page guard] a unit spec asked the network for ${href}`));
  };
}

/** Whether the files Karma serves hold a smoke file, whose cases run on the emulators and may use the network. */
export function runsOnEmulators(files: readonly string[]): boolean {
  return files.some(file => /\.smoke\.spec\.js$/.test(file));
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
