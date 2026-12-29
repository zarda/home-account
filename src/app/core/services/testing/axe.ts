import { NgZone } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import axe, { type AxeResults, type ElementContext, type RunOptions, type Result } from 'axe-core';
import type { EffectiveTheme, ThemeService } from '../theme.service';
import { INTL_LOCALES, type SupportedLocale } from '../translation.service';

/**
 * An axe-core pass a Karma spec can run over one rendered route.
 *
 * Every accessibility rule in this repo is a hand-written assertion: a label
 * this component must carry, a hit box that must reach 40px, an
 * `aria-current` the router must move. Each was written after somebody found
 * the defect by reading, and none of them sweeps for the next instance of
 * its own class — docs/accessibility.md's Known gaps has said "no automated
 * accessibility check in CI" since it was written. This is that sweep, run
 * over the routes `app.smoke.spec.ts` visits against the emulators; that
 * spec's `expectNoAxeViolations` keeps the list, and the routes it never
 * reaches.
 *
 * Three constraints bound what it can honestly assert, and all three are
 * properties of the harness rather than of axe:
 *
 *   - **i18n is not served.** Karma's asset config does not publish the
 *     catalogs, so `| translate` renders the raw key. Every accessible name
 *     on screen is therefore a non-empty string like
 *     `transactions.title` — which is exactly what a presence rule needs, and
 *     useless to a rule about content. Contrast is unaffected.
 *   - **Karma's window is 756px** (docs/ui-overflow.md). This is a phone and
 *     small-tablet audit; a rule that only fires on a desktop layout is not
 *     reached.
 *   - **The run is scoped to the routed element**, never `document`. Karma's
 *     debug.html owns `<html lang>`, a banner, its own headings and its own
 *     controls, so a document-wide run audits the test runner's chrome and
 *     reports failures nobody can fix in this repo.
 *
 * That scoping is what forces DISABLED_RULES below: a rule about the page as
 * a whole has no meaning when the thing being audited is a fragment of one.
 * Each is disabled by name rather than by dropping a whole tag, so everything
 * else in wcag2a/wcag2aa still runs — and the list is short enough to read.
 *
 * Four more limits would make a pass read clean where it never looked, and
 * each has a helper below rather than a caveat:
 *
 *   - **The fold.** Every page renders inside the shell's fixed scroller,
 *     and under a fixed ancestor axe skips whatever starts at or below the
 *     viewport's bottom. Karma's frame is a few hundred pixels tall.
 *     `auditInView` scrolls a node into the band axe can score first.
 *   - **Body's box.** A fixture rendered without the shell runs on below
 *     body, whose box is the frame's height, and axe leaves text down there
 *     with no fill of its own unscored. `standOnThePage` paints the
 *     fixture's host as body is painted.
 *   - **The scheme.** A pass renders the host's `prefers-color-scheme`:
 *     dark on a dark Mac, light on CI. `withScheme` forces each of
 *     `AUDIT_SCHEMES` through the real ThemeService.
 *   - **A rule that throws.** axe files it under `incomplete` with its
 *     error and runs on, so the lines it never scored read clean.
 *     `runRefusingSkips`, which every pass here goes through, throws
 *     instead.
 *
 * What is deliberately NOT disabled:
 *   - **color-contrast.** `src/styles.scss` is in the Karma test target and
 *     component styles compile, so the computed colours are the real ones.
 *     It is the rule with the most to say here and the slowest to run; the
 *     walkthrough's timeout is raised for it.
 *
 * What is deliberately not included:
 *   - **wcag22aa.** Its headline rule is `target-size`, and at an 800×600
 *     headless window on a mobile-first layout that measures the viewport
 *     rather than the markup. The 40px hit boxes are pinned by
 *     `transaction-list.component.spec.ts` and friends, at the widths they
 *     were designed for.
 *   - **best-practice.** Not a conformance level; it would make this a
 *     matter of opinion. One of its rules is run, apart from the pass:
 *     `heading-order`, by `headingsOutOfOrder`. A reader who moves by
 *     headings takes a skipped level for a missing section, and the
 *     walkthrough asks it once per page, since the scheme cannot move a
 *     heading.
 */
export const DISABLED_RULES = [
  'html-has-lang',
  'document-title',
  'landmark-one-main',
  'landmark-unique',
  'landmark-banner-is-top-level',
  'page-has-heading-one',
  'bypass',
  'region',
] as const;

/**
 * Why each rule frozen in KNOWN_VIOLATIONS is allowed to fire, keyed by rule
 * id. They are debts with names, not exemptions — the point of freezing them
 * is that the NEXT violation fails, on any route, without anybody
 * remembering to look.
 *
 * Empty is the goal state, not a special case: nothing here means nothing is
 * tolerated, and two tests in axe.spec.ts hold that shape rather than
 * assuming it — a route added to KNOWN_VIOLATIONS with no matching
 * reason, or a reason left behind for a rule nobody freezes any more, fails
 * either way.
 */
export const KNOWN_VIOLATION_REASONS: Readonly<Record<string, string>> = {};

/**
 * The violations the pass tolerates, per route: where one found later is
 * frozen, with its reason in KNOWN_VIOLATION_REASONS, until its fix lands.
 * Anything not listed here fails, which is the whole point: a debt is frozen
 * and visible, and the next regression is loud.
 *
 * Rule ids, not node counts. Counts would be a tighter ratchet, but a
 * loading spinner is on screen only while a page is still fetching — a
 * count, or a requirement that a listed rule still fire, would make this
 * spec race the emulator. So a fixed violation does not fail here; it is
 * simply removed from the table when its fix lands, and the table is short
 * enough to read.
 */
export const KNOWN_VIOLATIONS: Readonly<Record<string, readonly string[]>> = {};

/**
 * The options every pass shares, so the smoke run and the fixture agree.
 *
 * `button-name` runs without its `explicit-label` check. That check names a
 * button by any `<label for>` pointing at it, and passes outright when the
 * label is out of sight, whatever it says. Material's slide toggle renders
 * such a label beside its `role="switch"` button and hides it while it
 * projects nothing (`label:empty { display: none }`), so a switch nobody named
 * passed every sweep. A named switch still passes: Material points the
 * button's `aria-labelledby` at that label, and so at the words it projects,
 * unless the page gives an `aria-label` or names other words. The entry is
 * scoped to the one rule: explicit-label is shared with the rules that name
 * fields, and a field named by its `<label for>` alone must keep that name.
 * Nothing else here labels a `<button>` that way.
 *
 * The entry is a plain const because axe's `RuleObject` declares `enabled`
 * alone, though axe reads a rule's `checks` too; a const is not held to the
 * object-literal check that would refuse the extra key.
 */
export function axeOptions(): RunOptions {
  const buttonName = { enabled: true, checks: { 'explicit-label': { enabled: false } } };
  return {
    runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa'] },
    rules: {
      ...Object.fromEntries(DISABLED_RULES.map(id => [id, { enabled: false }])),
      'button-name': buttonName,
    },
    resultTypes: ['violations'],
  };
}

/**
 * Jumps every running transition and finite animation in the document to
 * its end, so `color-contrast` scores the colours the page rests on.
 *
 * `provideNoMotion` stops Material's and the CDK's animations, not plain CSS
 * ones, and headless Chrome need not paint a frame between a class landing and
 * the pass — so a transition can sit on its first colours for the whole run. The
 * transactions quick filters mark "This month" after first render and carry
 * `transition: all 0.15s`; audited mid-flight, their active button read as
 * the inactive one, and a 3.45:1 dark pair passed every run but one.
 *
 * An animation with no end (a spinner, a skeleton pulse) cannot be finished —
 * `finish()` throws on it — and is left running.
 */
export function settleAnimations(doc: Document): void {
  for (const animation of doc.getAnimations()) {
    if (Number.isFinite(Number(animation.effect?.getComputedTiming().endTime))) {
      animation.finish();
    }
  }
}

/**
 * Each rule axe skipped on an error in `results`, as `<id> (<message>)`.
 *
 * axe does not fail a rule that throws. It files the rule under `incomplete`
 * with its error and runs on, so the rule's lines are never scored, and a
 * pass whose verdicts are read from `violations` or `passes` reads as clean
 * where the rule never ran. The error is all that tells the two apart.
 */
export function skippedOnError(results: AxeResults): string[] {
  return results.incomplete.flatMap(rule => (rule.error ? [`${rule.id} (${rule.error.message})`] : []));
}

/**
 * `axe.run` over `context` with `options`, refusing a pass in which axe
 * skipped a rule on an error: it throws `axe skipped <id> (<message>) on an
 * error`, each rule {@link skippedOnError} finds named in turn, rather than
 * give results that read clean where the rule never ran. Every pass this file
 * runs goes through it: the shared pass, the contrast sweep, the
 * nested-interactive run and the heading run.
 */
export async function runRefusingSkips(context: ElementContext, options: RunOptions): Promise<AxeResults> {
  const results = await axe.run(context, options);
  const skipped = skippedOnError(results);
  if (skipped.length > 0) {
    throw new Error(`axe skipped ${skipped.join(', ')} on an error`);
  }
  return results;
}

/** Runs `options` over one element, once its motion has settled, through {@link runRefusingSkips}. */
function runSettled(element: Element, options: RunOptions): Promise<AxeResults> {
  settleAnimations(element.ownerDocument);
  return runRefusingSkips(element, options);
}

/**
 * Runs the shared pass over one element, once its motion has settled. Throws,
 * as {@link runRefusingSkips} does, when axe skipped a rule on an error.
 */
export function runAxe(element: Element): Promise<AxeResults> {
  return runSettled(element, axeOptions());
}

/**
 * The shared pass cut to `color-contrast`. A `rule` runOnly runs the rules it
 * names whatever `enabled` flag the `rules` map gives them, but axe still reads
 * a running rule's check options from that map, so the map is kept whole.
 * Every node that passed or was left incomplete is kept, each with its
 * element, so a result can be read back to the part that holds it.
 */
function contrastOptions(): RunOptions {
  return {
    ...axeOptions(),
    runOnly: { type: 'rule', values: ['color-contrast'] },
    resultTypes: ['passes', 'incomplete'],
    elementRef: true,
  };
}

/** One element to score for contrast, and the label a failure names it by. */
export type ContrastPart = readonly [element: Element, label: string];

/**
 * Runs `color-contrast` once over every part's element and gives, for each
 * part none of whose text passed, its label and, when axe left the rule
 * `incomplete` there, why. An empty list means every part was scored.
 *
 * A part's pass is a node of the rule's passes inside its element (the
 * element itself or a descendant), so a part is not held by the text of
 * another part, nor by text around it. A run in which axe skipped the rule on
 * an error throws, as {@link runRefusingSkips} does, rather than read every
 * part as unscored for no reason it can name.
 */
export async function contrastUnscored(parts: readonly ContrastPart[]): Promise<string[]> {
  const [first] = parts;
  if (!first) return [];
  settleAnimations(first[0].ownerDocument);
  const results = await runRefusingSkips({ include: parts.map(([element]) => element) }, contrastOptions());
  const inside = (element: Element, kind: Result[]) =>
    kind
      .find(result => result.id === 'color-contrast')
      ?.nodes.filter(node => node.element !== undefined && element.contains(node.element)) ?? [];
  return parts.flatMap(([element, label]) => {
    if (inside(element, results.passes).length > 0) return [];
    const left = inside(element, results.incomplete)[0];
    const why = left ? `, left incomplete: ${(left.any[0]?.data as { messageKey?: string } | undefined)?.messageKey ?? left.failureSummary ?? 'no reason given'}` : '';
    return [`${label}: no pass of its own${why}`];
  });
}

/**
 * Runs `color-contrast` once over every part and expects each among the
 * passes: axe measured text inside the part's element and found it clears AA.
 * Each failure names its part by its label and says why axe left the rule
 * `incomplete` there when it did.
 *
 * Only a pass inside the part proves that part was scored. `axeOptions`
 * keeps every violation but one pass node per rule, so a pass over a whole
 * step holds `color-contrast` as soon as any one node there clears it (over
 * the upload step, the hidden file input), whether or not the words in
 * question were measured. Read back to the part, the pass can only come from
 * inside it. Point each part at what holds the words, apart from any glyph
 * beside them: Karma serves no icon font, so axe reads a ligature as text,
 * and a glyph's pass would hold the part by itself.
 *
 * One run for the whole sweep, with the one rule, because a run's cost is
 * mostly axe walking the page: run once per node, a sweep of twenty
 * outlasted jasmine's five seconds on a loaded full run with coverage, as a
 * sweep of fifteen did with the whole wcag2a/wcag2aa pass per node. The
 * other rules cannot change this rule's verdicts. Each rule scores its own
 * nodes, and the one shared cache whose value depends on who fills it, a
 * node's background colour (kept with whatever text-shadow bound its first
 * caller passed), has one other caller, `link-in-text-block`, which axe runs
 * after this rule.
 */
export async function expectEachContrastScored(parts: readonly ContrastPart[]): Promise<void> {
  expect(parts.length).withContext('the parts to score').toBeGreaterThan(0);
  expect(await contrastUnscored(parts)).withContext('the parts with no pass of their own').toEqual([]);
}

/** {@link expectEachContrastScored} for one element. */
export async function expectContrastScored(el: Element, label: string): Promise<void> {
  await expectEachContrastScored([[el, label]]);
}

/**
 * The nested-interactive run: that rule alone, by a rule-type runOnly with no
 * rules map, since the rule reads no check option from it. Every judged node
 * is kept with its element, so a verdict can be read back to the control.
 */
function nestedInteractiveOptions(): RunOptions {
  return {
    runOnly: { type: 'rule', values: ['nested-interactive'] },
    resultTypes: ['passes', 'violations', 'incomplete'],
    elementRef: true,
  };
}

/**
 * Runs `nested-interactive` alone over `control` (a button, or an element in
 * the button role) and gives its violations in `summarizeViolations`' form.
 * An empty list means axe judged the control and found nothing inside it that
 * can take focus. A `tabindex="-1"` counts as taking focus, and an
 * `aria-hidden` on what holds it does not excuse it.
 *
 * The rule judges only elements whose role makes their children
 * presentational, and a progressbar is one too, so a run can pass on the
 * spinner alone. An element axe never judged itself therefore throws rather
 * than read clean, as does a run in which axe skipped the rule on an error
 * ({@link runRefusingSkips}).
 *
 * A node axe could not decide is a finding too, written
 * `nested-interactive, left incomplete (<count>): <targets>`: the control
 * itself when axe filed it under `incomplete`, which counts as judged, and
 * any node inside a control that passed. Neither is a pass, and read from
 * `violations` alone both were lost (#693).
 *
 * It is one rule because a busy state is audited on every control that waits,
 * and the shared pass on each would cost many times more for the same verdict.
 */
export async function nestedInteractiveFindings(control: Element): Promise<string[]> {
  const results = await runRefusingSkips(control, nestedInteractiveOptions());
  const judged = [...results.passes, ...results.violations, ...results.incomplete].some(result =>
    result.nodes.some(node => node.element === control)
  );
  if (!judged) {
    throw new Error('nested-interactive: axe never judged the element itself, so point the run at the control');
  }
  const undecided = results.incomplete.flatMap(result => {
    const nodes = result.nodes.filter(node => !!node.element && control.contains(node.element));
    return nodes.length > 0 ? [`${result.id}, left incomplete (${nodes.length}): ${nodes.map(node => node.target.join(' ')).join(', ')}`] : [];
  });
  return [...summarizeViolations(results), ...undecided];
}

/** Expects nothing inside `control` to take focus, by {@link nestedInteractiveFindings}. `label` names the control in a failure. */
export async function expectNoNestedInteractive(control: Element, label: string): Promise<void> {
  expect(await nestedInteractiveFindings(control)).withContext(`nested-interactive on ${label}`).toEqual([]);
}

/**
 * Gives `host` the fill of the page it stands on, `--surface-background`,
 * which body paints in both schemes.
 *
 * styles.scss holds html and body at the frame's height, Karma's frame is
 * short (413px), and the test page's stylesheet (test-page.scss) makes body
 * a scroll region, so a long fixture runs on below body's box. Text down
 * there with no fill of its own gets no background: axe finds body's fill
 * behind it, sees that the fill does not reach that far, and leaves the
 * text's contrast `incomplete` (elmPartiallyObscured), neither passed nor
 * failed. A pass over it reads clean without having measured it.
 */
export function standOnThePage(host: HTMLElement): void {
  host.style.backgroundColor = 'var(--surface-background)';
}

/**
 * Runs `read` over a virtual tree of `el`'s document that axe builds for this
 * one read and tears down after it.
 *
 * axe's text functions read the tree that `axe.setup` or a running pass
 * builds. `runAxe` calls neither `setup` nor `configure`: `axe.run` builds
 * its own tree and tears it down when it settles. So a read between passes
 * leaves nothing behind for the next one. A pass still in flight holds its
 * tree, and `setup` refuses to build over it; this throws there rather than
 * tear the pass's tree down under it.
 */
function readFromAxeTree<T>(el: Element, read: () => T): T {
  if (!el.isConnected) {
    throw new Error('axe: the element is not in the document, so it has no accessible name');
  }
  try {
    axe.setup(el.ownerDocument);
  } catch (error) {
    throw new Error(`axe: a pass is still running, so no name can be read until it settles (${error})`);
  }
  try {
    return read();
  } finally {
    axe.teardown();
  }
}

/**
 * `el`'s accessible name, as axe computes it for its own rules: a
 * `display:none` label gives none, a label clipped out of sight keeps its
 * words, and `aria-labelledby` and `aria-label` win over the content.
 */
export function accessibleName(el: Element): string {
  return readFromAxeTree(el, () => axe.commons.text.accessibleText(el));
}

/**
 * `el`'s accessible description: the text of the nodes its
 * `aria-describedby` names, in the attribute's order and each read by the
 * same computation as a name, so one that is hidden still counts, as it does
 * for a screen reader. With no such node it is `aria-description`, or ''. A
 * `title` used as a description is not read.
 */
export function accessibleDescription(el: Element): string {
  return readFromAxeTree(el, () => {
    const root = el.getRootNode() as Document | ShadowRoot;
    const described = (el.getAttribute('aria-describedby') ?? '')
      .split(/\s+/)
      .map(id => (id ? root.getElementById(id) : null))
      .filter((node): node is HTMLElement => node !== null);
    const text = described.length
      ? described.map(node => axe.commons.text.accessibleText(node, { inLabelledByContext: true })).join(' ')
      : (el.getAttribute('aria-description') ?? '');
    return text.replace(/\s+/g, ' ').trim();
  });
}

/**
 * Whether a control's accessible `name` holds the words it `shows` whole, so
 * a voice user can say what they see (WCAG 2.5.3, Label in Name). Both are
 * read without regard to case in the reader's own locale, and a run of white
 * space reads as one space, as it does in a computed name. The words must
 * stand as words in the name: "Edit" inside "Credit" is not held, since a
 * voice user saying "Edit" would not reach that control. Japanese and
 * Chinese put no space between words, so beside a Han or kana character the
 * edge is not read. A control that shows no words has nothing to hold, and
 * every name would pass, so that throws.
 */
export function holdsShownWords(name: string, shown: string, locale: SupportedLocale): boolean {
  const intl = INTL_LOCALES[locale];
  const read = (text: string) => text.replace(/\s+/g, ' ').trim().toLocaleLowerCase(intl);
  const words = read(shown);
  if (!words) {
    throw new Error(`holdsShownWords: the control shows no words, so "${name}" has nothing to hold`);
  }
  const whole = read(name);
  const first = /^[\s\S]/u.exec(words)?.[0] ?? '';
  const last = /[\s\S]$/u.exec(words)?.[0] ?? '';
  for (let at = whole.indexOf(words); at !== -1; at = whole.indexOf(words, at + 1)) {
    const before = /[\s\S]$/u.exec(whole.slice(0, at))?.[0];
    const after = /^[\s\S]/u.exec(whole.slice(at + words.length))?.[0];
    if (standsApart(first, before) && standsApart(last, after)) return true;
  }
  return false;
}

/**
 * Each run of words `control` shows, as a voice user sees them (WCAG 2.5.3):
 * its text nodes in document order, each on its own with its white space read
 * as one space, past a mat-icon's ligature and whatever an aria-hidden element
 * holds, which nobody reads as words. A node of white space alone is no run.
 * A name built in TypeScript is read by no gate, so a spec holds each run in
 * the control's name on its own, through {@link holdsShownWords}.
 */
export function shownRuns(control: Element): string[] {
  const runs: string[] = [];
  const walker = document.createTreeWalker(control, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (node.parentElement?.closest('mat-icon, [aria-hidden="true"]')) continue;
    const run = (node.textContent ?? '').replace(/\s+/g, ' ').trim();
    if (run) runs.push(run);
  }
  return runs;
}

/** A letter or a digit, in any script. */
const WORD_CHARACTER = /[\p{L}\p{N}]/u;
/** A script written without spaces between its words. */
const UNSPACED_CHARACTER = /[\p{Script_Extensions=Han}\p{Script_Extensions=Hiragana}\p{Script_Extensions=Katakana}]/u;

/**
 * Whether shown words ending in `edge` stand apart from the name's
 * `beside` character: nothing is there, either is not a letter or digit,
 * or either is from a script with no spaces between its words.
 */
function standsApart(edge: string, beside: string | undefined): boolean {
  return (
    beside === undefined ||
    !WORD_CHARACTER.test(edge) ||
    !WORD_CHARACTER.test(beside) ||
    UNSPACED_CHARACTER.test(edge) ||
    UNSPACED_CHARACTER.test(beside)
  );
}

/** header.component.scss's toolbar height; the header is fixed over the viewport's top. */
const HEADER_PX = 64;

/**
 * Scrolls `node` to the middle of the viewport, waits a frame, and runs the
 * shared pass over it.
 *
 * A plain pass never scores a page's lower cards. Every routed page renders
 * inside the shell's `.main-container`, a fixed scroller, and axe treats a
 * node under a fixed ancestor as offscreen once its top reaches the
 * viewport's bottom: it is skipped outright, not even reported
 * `incomplete`. Karma's frame is a few hundred pixels tall (413px where
 * ADR 0151 measured it), so most of a long page is never looked at.
 *
 * Throws before auditing unless the whole node lies in the band between the
 * header and the viewport's bottom. Text under the header is overlapped,
 * which axe reports as `incomplete`, and a descendant past the bottom is
 * skipped as offscreen; either way part of the node would read as clean
 * without having been scored. A node too tall for the band, or one no
 * scroll can move, is audited as smaller nodes instead.
 */
export async function auditInView(node: Element): Promise<AxeResults> {
  const view = node.ownerDocument.defaultView ?? window;
  node.scrollIntoView({ block: 'center', behavior: 'instant' });
  await new Promise<void>(resolve => view.requestAnimationFrame(() => resolve()));

  const rect = node.getBoundingClientRect();
  const bottom = view.innerHeight;
  if (rect.top < HEADER_PX || rect.bottom > bottom) {
    const name = node.tagName.toLowerCase() + [...node.classList].map(c => `.${c}`).join('');
    const spans = `${Math.round(rect.top)}–${Math.round(rect.bottom)}px`;
    throw new Error(
      `auditInView: ${name} spans ${spans} once scrolled, outside the band axe can score ` +
        `(${HEADER_PX}–${bottom}px, from under the header to the viewport's bottom)`
    );
  }
  return runAxe(node);
}

/** The schemes every sweep runs under, in the order it runs them. */
export const AUDIT_SCHEMES: readonly EffectiveTheme[] = ['light', 'dark'];

/**
 * `TestBed.tick()`, run inside the Angular zone.
 *
 * ThemeService's effect is flushed in a run of the zone the service was
 * created in, and a component that reads the theme creates it inside the
 * Angular zone. Ticked from outside it, as a spec calls withScheme, leaving
 * that run empties the zone, and the zone scheduler starts a tick while this
 * one is still running: Angular refuses it as NG0101 and only logs it. Inside
 * the zone the effect's run is nested, so nothing is asked for until this
 * tick has finished.
 */
function tickInZone(): void {
  TestBed.inject(NgZone).run(() => TestBed.tick());
}

/**
 * Runs `fn` with the app forced into `scheme` through the real ThemeService,
 * as the theme choice in Settings does, then restores the preference and
 * both theme classes on `<html>`. When `fn` returns a promise, the restore
 * waits for it to settle.
 *
 * Without it a pass renders one scheme, the host's, so a pair that fails
 * only in the other passes wherever it is run. `withTheme`
 * (painted-contrast.ts) stamps the classes alone, which leaves anything that
 * reads `effectiveTheme()` (the category chip, the chart palette) on the
 * host's scheme.
 *
 * The preference is restored and flushed before the classes are. The
 * service's effect stamps a class whenever the effective theme changes, so
 * classes put back first would be overwritten on the next tick, leaking a
 * theme into whichever spec runs next (ADR 0151).
 */
export function withScheme<T>(themeService: ThemeService, scheme: EffectiveTheme, fn: () => T): T {
  const root = document.documentElement;
  const other: EffectiveTheme = scheme === 'dark' ? 'light' : 'dark';
  const stamped = () =>
    root.classList.contains(`${scheme}-theme`) && !root.classList.contains(`${other}-theme`);
  const had = {
    light: root.classList.contains('light-theme'),
    dark: root.classList.contains('dark-theme'),
  };
  const preference = themeService.theme();
  const restore = () => {
    try {
      themeService.setTheme(preference);
      tickInZone();
    } finally {
      root.classList.toggle('light-theme', had.light);
      root.classList.toggle('dark-theme', had.dark);
    }
  };

  let pending = false;
  try {
    themeService.setTheme(scheme);
    tickInZone();
    if (!stamped()) {
      themeService.setTheme(other);
      tickInZone();
      themeService.setTheme(scheme);
      tickInZone();
    }
    if (!stamped()) {
      throw new Error(`withScheme: ThemeService did not put .${scheme}-theme alone on <html>`);
    }
    const result = fn();
    if (result instanceof Promise) {
      pending = true;
      return result.finally(restore) as T;
    }
    return result;
  } finally {
    if (!pending) restore();
  }
}

/**
 * One line per violation: the rule, how many nodes broke it, and the first
 * few of their selectors. A failing expectation prints this list, so the
 * message names what to fix rather than "expected 3 to equal 0".
 */
export function summarizeViolations(results: AxeResults): string[] {
  return results.violations
    .map((violation: Result) => {
      const targets = violation.nodes
        .slice(0, 3)
        .map(node => node.target.join(' '))
        .join(', ');
      const more = violation.nodes.length > 3 ? `, +${violation.nodes.length - 3} more` : '';
      return `${violation.id} (${violation.nodes.length}): ${targets}${more}`;
    })
    .sort();
}

/**
 * The heading run: `heading-order` alone, by a rule-type runOnly with no
 * rules map. Nothing of the shared pass rides along with it. A tag run spread
 * over `axeOptions()` would carry `button-name`, whose entry there says
 * `enabled: true`, since axe honours a rule's own flag ahead of its tags.
 */
function headingOrderOptions(): RunOptions {
  return {
    runOnly: { type: 'rule', values: ['heading-order'] },
    resultTypes: ['violations'],
  };
}

/** The line {@link headingsOutOfOrder} gives for a root with no heading to order. */
const NO_HEADING_FOUND = 'heading-order: no heading found';

/**
 * Runs `heading-order` over `root` and gives one line per heading that sits
 * more than one level under the heading before it, in `summarizeViolations`'
 * form. An empty list means `root` holds headings and none skips a level.
 *
 * A root with no heading leaves the rule inapplicable, and an inapplicable
 * rule reports no violation: a page whose headings had all gone would read
 * as ordered. So a run that neither passed nor failed a heading gives the
 * line `heading-order: no heading found`. A run in which axe skipped the rule
 * on an error throws, as {@link runRefusingSkips} does: it neither passed nor
 * failed a heading, and would read as a page with none.
 *
 * axe orders every heading of the document and judges those inside `root`,
 * so the first heading in `root` is judged against the last one before it
 * anywhere in the document. Karma's page has none, and the first heading of
 * the document passes at any level.
 */
export async function headingsOutOfOrder(root: Element): Promise<string[]> {
  const results = await runRefusingSkips(root, headingOrderOptions());
  const lines = summarizeViolations(results);
  const judged = [...results.passes, ...results.violations].some(result => result.id === 'heading-order');
  return judged ? lines : [...lines, NO_HEADING_FOUND];
}

/**
 * Expects `root` to hold headings, none more than one level under the
 * heading before it. `where` names the root in a failure.
 */
export async function expectHeadingsInOrder(root: Element, where = 'the root'): Promise<void> {
  expect(await headingsOutOfOrder(root)).withContext(`heading-order on ${where}`).toEqual([]);
}

/**
 * {@link headingsOutOfOrder}'s lines for a root that stands for a whole page,
 * and one more when the page's first heading is not an h1:
 * `heading-order: the page opens at h2, not h1`.
 *
 * axe judges the first heading of the document at any level, and Karma's
 * page holds no heading of its own, so a routed page whose h1 had gone, or
 * been made an h2, opened at h2 and read as ordered. `page-has-heading-one`
 * asks for an h1, but it judges the whole document and is disabled here
 * (DISABLED_RULES). The page's first heading is {@link firstReachableHeading},
 * the first one `heading-order` itself orders, at the level
 * {@link headingLevel} reads. A root with no heading gives only the line that
 * says so.
 */
export async function pageHeadingsOutOfOrder(root: Element): Promise<string[]> {
  const lines = await headingsOutOfOrder(root);
  const opening = firstReachableHeading(root);
  const level = opening === undefined ? undefined : headingLevel(opening);
  return level === undefined || level === 1
    ? lines
    : [...lines, `heading-order: the page opens at h${level}, not h1`];
}

/**
 * The first heading under `root` a reader can reach: an h1 to h6 or a
 * `role="heading"` that {@link headingLevel} reads as a heading, is drawn and
 * not `visibility: hidden`, and sits under no `inert` or `aria-hidden="true"`
 * element. `heading-order` orders only the headings a screen reader reaches,
 * so a hidden h1 ahead of a page's h2 does not open the page, and a hidden h2
 * ahead of its h1 does not either. {@link headingOutline} lists every h1 to
 * h6, reached or not.
 */
function firstReachableHeading(root: Element): Element | undefined {
  return Array.from(root.querySelectorAll('h1, h2, h3, h4, h5, h6, [role="heading"]')).find(
    heading =>
      headingLevel(heading) !== undefined &&
      heading.checkVisibility({ visibilityProperty: true }) &&
      !heading.closest('[inert], [aria-hidden="true"]')
  );
}

/**
 * The level a reader hears for `element`, as `heading-order` reads it: its
 * `aria-level` when that is a whole number from 1 up, else its tag's level,
 * else 2 for a `role="heading"` that gives neither. Undefined when the first
 * word of its `role` names another role, as an h1 with `role="presentation"`
 * is heard as no heading.
 */
function headingLevel(element: Element): number | undefined {
  const role = element.getAttribute('role')?.trim().toLowerCase().split(/\s+/)[0];
  if (role && role !== 'heading') {
    return undefined;
  }
  const ariaLevel = parseInt(element.getAttribute('aria-level') ?? '', 10);
  if (ariaLevel >= 1) {
    return ariaLevel;
  }
  const tagLevel = /^h([1-6])$/i.exec(element.tagName)?.[1];
  return tagLevel === undefined ? 2 : Number(tagLevel);
}

/**
 * Expects `root`, a whole page, to open at h1 and to hold headings none more
 * than one level under the heading before it. `where` names the page in a
 * failure.
 */
export async function expectPageHeadingsInOrder(root: Element, where = 'the page'): Promise<void> {
  expect(await pageHeadingsOutOfOrder(root)).withContext(`heading-order on ${where}`).toEqual([]);
}

/**
 * Every h1 to h6 under `root`, in document order, reached or not, each as
 * its level's tag and its trimmed text: `h2 Budget Progress`, for a spec to
 * hold the outline whole. It reads a heading's text, an icon's ligature
 * included, not the name a reader moving by heading hears, so a heading
 * whose words and name differ is read by a spec's own reader.
 */
export function headingOutline(root: Element): string[] {
  return Array.from(root.querySelectorAll('h1, h2, h3, h4, h5, h6'), heading =>
    `${heading.tagName.toLowerCase()} ${heading.textContent?.trim()}`
  );
}

/** The same lines, with every violation this route already carried dropped. */
export function unexpectedViolations(
  results: AxeResults,
  route: string,
  known: Readonly<Record<string, readonly string[]>> = KNOWN_VIOLATIONS
): string[] {
  const frozen = known[route] ?? [];
  return summarizeViolations(results).filter(line => !frozen.includes(line.split(' ')[0]));
}
