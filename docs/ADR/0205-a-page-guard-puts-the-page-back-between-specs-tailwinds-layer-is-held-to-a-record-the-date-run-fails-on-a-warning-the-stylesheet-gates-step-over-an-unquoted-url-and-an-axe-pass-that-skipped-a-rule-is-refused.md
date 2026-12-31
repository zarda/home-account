# 205. A page guard puts the page back between specs, Tailwind's layer is held to a record, the date run fails on a warning, the stylesheet gates step over an unquoted url, and an axe pass that skipped a rule is refused

**Status:** Accepted, implemented · **Date:** 2026-11-27 · **Issues:** #557

Reference documentation lives in [../testing.md](../testing.md),
[../performance.md](../performance.md),
[../accessibility.md](../accessibility.md),
[../emulator-blind-spots.md](../emulator-blind-spots.md),
[../dates.md](../dates.md), [../household.md](../household.md),
[../shortcuts.md](../shortcuts.md), [../rtl.md](../rtl.md),
[../ui-overflow.md](../ui-overflow.md), [../e2e.md](../e2e.md) and the root
[../../README.md](../../README.md).

[0194](0194-one-painted-contrast-helper-and-one-focus-hand-off-a-card-is-scored-part-by-part-and-no-page-skips-a-heading-level.md)
and
[0195](0195-a-gate-holds-the-test-main-to-the-builders-init-specs-stay-out-of-the-stylesheet-a-lone-date-run-is-silent-and-the-opacity-gate-reads-a-url-in-a-comment-as-a-comment.md)
left the test harness and its gates with places where a check still said
less than it seemed to, and #557 gathered them: colour reads taken before
motion settled, and probes written case by case; words axe leaves undecided
on six surfaces, and a pass in which axe skipped a rule read as clean
everywhere but the plan dialogs; specs that leave a theme class or a scroll
for the specs after them, with no guard to say so and no seed to run a
failing order again; a test-main gate with no room for such a guard, which
let the jasmine configuration stand anywhere and had a shape guard no case
read; a stylesheet looked at for two utilities alone, with three content
exclusions nothing pinned and six `.\!container` rules no template asks for;
a date run that passed whatever it printed; nine copies of a comment mask
without the url rule of the tenth; and a sign-in page read for one colour.

This record has the test main import a page guard, which puts the page back
before each spec and fails the run a spec left changed, and has a failing
run print its seed; has the two services that stamp `<html>` put back what
they found; holds Tailwind's layer to a recorded list of class selectors,
block-lists `container` and pins each content exclusion; runs the date specs
through a wrapper that fails on a `WARN: ` or `ERROR: ` line; gives the url
rule to the five gates that read stylesheets and pins its absence in the four
that do not; settles every painted read through two shared helpers and
scores the words axe leaves on six surfaces; and refuses an axe pass that
skipped a rule, the one now run on `/login` included.

Closes eight gaps of [0194](0194-one-painted-contrast-helper-and-one-focus-hand-off-a-card-is-scored-part-by-part-and-no-page-skips-a-heading-level.md):
the cases that read a node before its token settled, the household
switcher's panel that was never scored, Material's select values and the
slider's value label, the phone row's date, the category form dialog's words,
the plan dialogs alone refusing a skipped rule, no guard for a spec that
leaves the page behind, and the list case that measured a fixture row where
it happened to stand.

Narrows a ninth of 0194's, its inline probes: they fold onto `computedAs`
and `tokenValue`, and fourteen colour-and-ratio pairs onto `expectPainted`,
while thirteen more pairs and three reads stay by hand.

Closes seven gaps of [0195](0195-a-gate-holds-the-test-main-to-the-builders-init-specs-stay-out-of-the-stylesheet-a-lone-date-run-is-silent-and-the-opacity-gate-reads-a-url-in-a-comment-as-a-comment.md):
the jasmine configuration's place, the shape guard with no case, the content
exclusions nothing pinned, a sheet read for two utilities alone, nothing
failing the date run on a printed line, the nine other `maskComments` copies
without the url rule, and `/login` read for one colour and one absence.

Narrows one more of 0195's: a guard now stands with an allowance of its own,
puts the scroll back and fails a run that left an app class or the font scale
changed, while what a spec leaves in the DOM is still not read.

Amends 0195: the test main's copy holds three differences, not two, and must
hold the guard's import, with its jasmine configuration before the test-bed
init; and 0195's choice to give the url rule to no other copy is reversed for
the five that read stylesheets. Its *nine other copies* is corrected here by
record: four of the nine read no stylesheet and take no rule.

Amends 0194: `computedAs` and the probes it kept in single specs are the
shared helper's now, and the contribution dialog's `EUR`, which it counted
among the select values, is the amount field's suffix.

Applies [0145](0145-a-class-found-by-reading-becomes-a-gate.md) (a class
found by reading becomes a gate),
[0171](0171-second-copies-fold-into-one-copy-of-each-helper.md) (one copy of
each helper) and
[0123](0123-the-unit-sweep-is-silent-on-a-normal-path.md) (the unit sweep is
silent on a normal path), and keeps
[0187](0187-repeated-controls-name-their-item-the-upload-area-has-one-button-and-numbers-photos-among-photos-resting-text-is-a-token-sentences-end-in-the-readers-stop-and-a-spec-that-expects-nothing-fails.md)'s
rule that a spec expecting nothing fails: the guard never calls `expect`. The
rest of the same harness work, every page opening at `h1` and a heading run
on each Reports tab, is recorded in
[0202](0202-a-models-headings-sit-under-the-cards-title-every-card-title-and-settings-section-is-a-heading-a-page-opens-at-h1-and-a-title-or-a-link-looks-like-the-others-of-its-kind.md).

## Context

**What 0194 and 0195 left, as #557 restates it.**

- *The helpers.* Six spec files read a node's colour inside `expect(...)`
  before `.toBe(tokenValue(...))` settled motion for the token, so a node
  caught mid-transition was read at the colour it started from. Probes of
  other properties (`surface`, `fill`, `tokenSize`), single-token probes
  written in a case and the spending chart spec's `computedBackground` were
  written where they were used, and cases compared a colour with its token
  and took a ratio by hand.
- *The sweeps.* axe left the household switcher's choices, Material's select
  values and the slider's value label, a phone row's date, the category form
  dialog's words and the command palette's key hints undecided, so passes
  over them read clean without scoring them. Only the plan dialogs refused a
  pass in which axe skipped a rule on an error; anywhere else a page that
  made `color-contrast` throw passed.
- *The page between specs.* Specs that built the real ThemeService left
  `dark-theme` or `light-theme` on `<html>`; the axe harness's *either
  scheme* cases cleared both classes, and `auditPlanDialog` took its class
  off even where `<html>` had it; about seventeen spec files, a different set
  in each order, left the page scrolled. Nothing caught any of it, and no
  seed was printed, so a failing order could not be run again. The one file
  loaded before every spec, `src/test-main.ts`, is held by `test-main:check`
  to the Karma builder's init with room for the jasmine configuration alone,
  so a guard there would fail as drift; the gate let that configuration
  stand anywhere, and one of its shape guards had no case.
- *The stylesheet.* Only `.ring` and `.\!hidden` were looked for, so a word
  in any other non-spec file could ship a utility unseen. 0195's second run
  read six `.\!container` rules, shipped from `!container` in two files of
  code. Three of `tailwind.config.js`'s four content exclusions removed
  nothing and no test pinned them, and the selector diff that proved 0195's
  change was taken once.
- *The date run.* CI ran `test:dates` under New York and Tokyo and passed
  whatever either run printed.
- *The url rule.* `check-opacity.mjs` alone stepped over an unquoted
  `url(…)`; in the nine other copies of `maskComments`, the `//` of
  `url(//x)` would open a line comment.
- *`/login`* was read for one colour and one absence: no axe rule but
  `heading-order` had scored it.

**What the survey measured.** Before any change, a read-only survey of the
tree measured each of these, and several came out otherwise than the issue
says:

- Three of the six unsettled reads are of a border, which `expectPainted`, a
  colour and a ratio, cannot take, and eleven spec files, not six, held a
  colour read made before any settle. Fourteen colour-and-ratio pairs in
  eight files could fold into `expectPainted`; two more measure under a hover
  state layer, which it cannot express.
- The contribution dialog's `EUR` is the amount field's `matTextSuffix`, not
  a select value; the plan dialogs' real select values are the budget
  dialog's currency and period and the goal dialog's currency, beside the
  budget dialog's `%` suffix. The budget form's `80%` is Material's value
  bubble, not drawn until its thumb has focus.
- axe never applies `color-contrast` to an element whose own text is
  punctuation, which covers the palette's `?`, the `/` between two chords and
  the `+` in a chord; only `⌘` is left undecided, as `nonBmp`.
- A guard's `afterEach` in the test main would run before TestBed's
  teardown: `@angular/core/testing` registers its own hooks when it is
  imported, and jasmine runs `afterEach` hooks in reverse. An `expect` in a
  hook every spec runs would count as each spec's own expectation and
  quietly defeat `failSpecWithNoExpectations` (0187). The polyfills and
  `angular.json`'s scripts load before jasmine, and the specs vary with
  `--include`, so the test main is the only first-party code that runs after
  jasmine in every run.
- Replaying a seed needs no Karma config kept outside the repository:
  karma-jasmine hands the browser only its spec filter, so
  `jasmine.getEnv().configure({ seed })` in the test main replays an order,
  and the gate already allows that statement.
- Five more of the gate's shape guards had no case besides the one 0195
  named: no `usesZoneJS` declaration, a substitution that is no string, a
  spread that is no array, an init that does not parse, and test polyfills
  that are not a list.
- Tailwind's layer, rebuilt in node with the repository's config, held 139
  class tokens. Taking the spec exclusion out added nine; taking out any of
  the other three added none. The word `container` in code shipped
  `.container` as well as `.\!container`, and no template uses the class.
- Four of the nine other `maskComments` copies read no stylesheet:
  `check-dates.mjs` and `check-ledger-contract.mjs` walk TypeScript,
  `check-icon-labels.mjs` and `check-material-imports.mjs` read TypeScript
  and templates. There a `//` after `url(` is a comment, and a
  case-insensitive url rule would read `new URL(` as a url.

## Decision

**The test main imports a page guard that puts the page back before each
spec and fails, once, a run in which a spec left an app class or the font
scale changed; a failing run prints its seed; `test-main:check` allows that
import and requires it, and holds the jasmine configuration before the
test-bed init. ThemeService and AccessibilityService put back what they found
on `<html>` when their injector goes. `stylesheet:check` holds Tailwind's
layer to a recorded list of class selectors and pins each content exclusion,
and `container` is block-listed. `test:dates` runs through
`scripts/quiet-run.mjs`, which fails it on a `WARN: ` or `ERROR: ` line. The
five gates that read stylesheets step over an unquoted url as the opacity
gate does, and the four that read TypeScript and templates take no rule.
Painted reads go through `expectToken`, `computedAs` and `expectPainted`, the
words axe leaves on six surfaces are painted or swept, and every axe pass
refuses one in which axe skipped a rule on an error, `/login`'s included.**

### A page guard puts the page back before each spec, and fails the run that left it changed

`src/app/core/services/testing/page-guard.ts` is imported for its side
effects alone, once, by `src/test-main.ts`. What it reads and how it fails
live beside it in `page-state.ts`, which registers nothing when imported, so
a spec can call each part on the page as it stands.

- **What it reads.** `<html>`'s four app classes (`APP_CLASSES`:
  `light-theme`, `dark-theme`, `high-contrast`, `reduced-motion`),
  `--app-font-scale` on `<html>`'s own style, and the scrolling element's
  scroll. Never the whole class list: the CDK's `cdk-global-scrollblock`
  comes and goes with a dialog's overlay, which a module kept between cases
  keeps open.
- **When.** A top-level `beforeEach` compares the page with what the spec
  before started from, puts it back, and remembers which spec left it
  changed. The guard imports `@angular/core/testing`, so Angular's hooks
  register first and this `beforeEach` runs after the spec before's
  teardown: a module torn down after each spec has put back what its
  services stamped by the time the page is read.
- **How it fails.** A scroll is put back quietly: focusing a fixture
  appended below jasmine's report scrolls Karma's page by nature. A class or
  a scale left behind fails the run once, at its end, in a top-level
  `afterAll`, through `fail()` and never `expect`: *A spec left `<html>`'s
  app classes or font scale changed for the specs after them. The page guard
  put the page back before the next spec; fix each at its cause:*, then one
  line per spec with what it left (`leftBehindFailure` in `page-state.ts`).
  Karma reports it as *An error was thrown in afterAll*.
- **The last spec** has no next one, so the end-of-run check first calls
  `getTestBed().resetTestingModule()`, which destroys that spec's fixtures,
  and then reads the page.

`page-state.spec.ts` holds it: *names a scroll the case left*, *names a
theme class left on `<html>`*, *names a font scale left on `<html>`*, *reads
cdk-global-scrollblock as no change*, *fails through fail(), never expect*,
*puts the page back as a snapshot holds it*, *puts the page back as the spec
before started it, and names that spec* and *takes off the font scale and the
app classes a snapshot lacks, and leaves the classes it does not read*. Shown
by hand with temporary specs: one that left `dark-theme` failed the run at
its end and was named; one that only scrolled exited 0; one with no
expectation still failed; and on the emulators,
`reports-categories.smoke.spec.ts` with its theme restore taken out failed
the run, naming both its cases.

### A failing run prints its seed

The guard also registers `seedReporter`, which keeps the seed jasmine reports
as the run starts and prints one line, once, at a failing run's first failed
spec or suite, or at its end when only an `afterAll` failed it:

> `[jasmine] seed N: to run this order again, add seed: 'N' to jasmine.getEnv().configure(...) in src/test-main.ts and run the same command`

A run that passes prints nothing, so the noise floor's LOG count stays 0.
The line asks for the same command because jasmine orders specs by a hash of
the seed and each spec's id, and ids are handed out in the order specs
register: another `--include` gets another order from the same seed. The
edit it names passes `test-main:check`, and a seed put there was checked to
replay. Cases: *prints the seed once, at the first failure*, *prints the seed
when only an afterAll at the top fails the run* and *prints nothing on a run
that passes*.

### `test-main:check` holds the configuration's place, every shape guard and the guard's import

- **Kind `order`.** A copy whose `jasmine.getEnv().configure(...)` stands
  after `getTestBed().initTestEnvironment(...)` fails, naming both
  statements. The place has no effect at run time while karma-jasmine
  configures again at its start, so the gate pins a convention. *fails a copy
  whose jasmine configuration stands after the test-bed init* read *match*
  before the rule.
- **Every shape guard has a case**, the one 0195 named and five more: *flags
  a loadContent whose contents is no array literal*, *flags a builder with no
  usesZoneJS declaration as a shape failure*, *flags an init line whose
  substitution is not a string as a shape failure*, *flags a spread in the
  init that is not an array as a shape failure*, *flags a builder whose init
  does not parse as a shape failure* and *flags a test target whose polyfills
  are not a list as a shape failure*. Each reads the guard's own words as
  well as the kind, since some removals fall through to another guard that
  still answers `shape`.
- **One side-effect import, and that one required.** The copy holds
  `import './app/core/services/testing/page-guard'`; a copy without it fails
  with kind `guard`, and a second guard import, or any other side-effect
  import, is drift. Cases: *accepts a copy that imports the page guard*,
  *fails a copy without the page guard import*, *fails a second guard
  import* and *fails another side-effect import*.

The self-test has 43 cases; 0195 left it with 32. On today's tree the gate
reads `@angular/build 22.1.6`, five top-level statements, and three
allowances: the jasmine configuration, the guard's import, and the localize
import left to the test polyfills.

### What stamps `<html>` puts back what it found

The guard names a leak; these take away the ones it would have named.

- **ThemeService** records `light-theme` and `dark-theme` as its constructor
  runs and toggles each back on `DestroyRef.onDestroy`: *puts back the
  classes `<html>` had once its injector goes*, on the real document, was red
  first.
- **AccessibilityService** records `--app-font-scale`, `high-contrast` and
  `reduced-motion` the same way, puts them back through one `DestroyRef`,
  and takes its system-preference listener off there: *puts back the classes
  and the font scale `<html>` had once its injector goes* and *stops
  listening for the system preference once its injector goes*.
- Both restores are inert in the app: `main.ts` bootstraps once, and the
  root injector that builds both services lasts as long as the page.
- **A smoke spec that keeps its module** (`teardown: { destroyAfterEach:
  false }`) never lets either service go, so `keepTheThemeWhereFound()`, in
  `painted-contrast.ts` and called first in such a describe, records the four
  app classes and the scale at each case's start and puts them back after the
  describe's own hooks, leaving the scroll alone. Thirteen smoke specs call
  it today; `app-lock.smoke.spec.ts` and `transaction-form.smoke.spec.ts`
  keep their module too but build neither service. Cases: *puts back the
  theme a ThemeService stamped on a module the case kept, whose injector
  never goes*, *puts back what an AccessibilityService stamped on a module
  the case kept, whose injector never goes* and *leaves the scroll where the
  case left it*.
- **The helpers that stripped theme classes restore instead.** The axe
  harness's *either scheme* describe records what `<html>` had, resets the
  testing module and toggles both classes back. `auditPlanDialog` forces its
  scheme through the real ThemeService, built first (`withScheme`), and the
  plans section's axe pass runs inside `withTheme`: *leaves `<html>` with the
  theme classes it found*, *audits a dialog that reads ThemeService in the
  scheme it names, and leaves `<html>` as it found it once the module goes*
  and *runs the section's axe pass under its theme's class alone, and leaves
  `<html>` with the classes it found*.

### `stylesheet:check` holds Tailwind's layer to a record

`scripts/check-stylesheet.mjs`, `npm run stylesheet:check`, runs its
self-test first; CI runs it right after `colors:check`. It rebuilds
Tailwind's layer in node, postcss running tailwindcss with the repository's
`tailwind.config.js` over the three `@tailwind` directives, in under a second
and with no build, and compares the class tokens of the layer's selectors
with `RECORDED`, a sorted list in the script, one token per line as postcss
prints it.

- A token the record does not hold fails, naming the word it stands for, the
  content files that spell it standing alone, and that a `!` before a name
  ships its important form. A word that names a utility by accident is
  reworded; a class a template starts to use is recorded in the same commit.
- A recorded token the layer no longer ships fails, so the record follows the
  sheet, and so does a record out of order or holding a token twice.
- The record holds what the layer ships, the incidental utilities included
  (`.blur` from the templates' `(blur)` bindings, `.filter`, `.static`):
  recorded, not hunted. No list of tolerated tokens stands beside it.
- The files that spell a word are found by a search, not by Tailwind's
  extractor: a word counts where it stands alone with no `!` or `:` before
  it, since Tailwind ships only `.\!pb-4` from `!pb-4` and only `.md\:italic`
  from `md:italic`. The search lists files with the fast-glob tailwindcss
  installs, the lister it reads `content` with, from the root as the working
  directory.
- **Each content exclusion is pinned.** The self-test writes a tree under the
  OS temp directory: the real config's globs rebased onto it, one file of
  each excluded kind spelling a utility no other file spells, and a plain
  template spelling a control word the repository's layer does not ship.
  *leaves out a word only a spec holds*, *leaves out a word only a
  `*.testing.ts` helper holds*, *leaves out a word only a file under
  core/services/testing holds* and *leaves out a word only src/test-main.ts
  holds* each turn red when their negation leaves the config; *ships the
  control word a plain template holds* and *ships every fixture word once the
  exclusions are taken out* show no case passes on a word that is no utility;
  *reads the fixture tree, not the repository* fails a reader rebased onto
  the repository; *pins every content exclusion the config holds* fails an
  exclusion the config gains without a case of its own.

**`container` is block-listed.** `listenToWorker` in
`notification-tap.service.ts` and `onDocumentPointerDown` in
`swipe-reveal.directive.ts` named a local `container` and negated it, which
shipped six `.\!container` rules, the bare one and one per breakpoint, and
the word left in other files shipped `.container`. The locals are
`serviceWorker` and `scope` now, and `tailwind.config.js` block-lists
`container` and `!container`, so neither ships whatever a file names its
things. `theme-aliases.spec.ts`'s *ships no important rule that only a
negation in code names* reads `.\!container` beside `.\!hidden`; the
blocklist itself is held by the gate, whose layer ships `.container`, which
the record lacks, once the blocklist is taken out.

At the gate's commit the record held 129 tokens. The base of the branch
shipped 139: the blocklist took `.container` and `.\!container`, and eight
had already left with this branch's template commits (`.\!p-3`, `.\!pb-0`,
`.\!pt-3`, `.\!px-4` and `.\!rounded-xl` in b4006eec, `.\!text-sm` in
8f7f5708, `.font-bold` in 6b3cc2d6, `.pb-4` in 80a80cb0). Today it holds
128: the comment strip took the template comment that shipped `.sticky`
(f730cf43). Read with the gate's own reader over the base's tree and
today's, today's layer ships no token the base's did not.

### The date run fails on a `WARN: ` or `ERROR: ` line

`test:dates` is now `node scripts/quiet-run.mjs --self-test && node
scripts/quiet-run.mjs ng test …`. The wrapper spawns its command as
`emulator-ticker.mjs` spawns its own, with no shell, passing SIGINT and
SIGTERM on while the command runs; echoes stdout and stderr unchanged, each
to its own; reads each line with its ANSI sequences taken out and a carriage
return as a line end; and goes by the line's own level, the first `LOG: `,
`INFO: `, `DEBUG: `, `WARN: ` or `ERROR: ` at its start or after white
space.

- A `WARN: ` or `ERROR: ` line fails a run that passed: exit 1, each such line
  listed once after the command's output, with advice naming `quietConsole`,
  `consoleLines` and `expectEveryHeldLineRead` in
  `src/app/core/services/testing/console-quiet.ts`.
- Karma's own `WARN [web-server]: 404` lines put a bracket before the colon
  and pass; so do `LOG: `, `INFO: ` and `DEBUG: ` lines, and an `ERROR: `
  that a `LOG: ` line quotes.
- A failing command keeps its own exit code; a signal gives 1, named; a
  command that cannot start gives 127.
- The verdict waits for the output streams to close, but no more than two
  seconds (`CLOSE_GRACE_MS`) after the command exits.

Its 28 self-test cases include *fails a run that prints a WARN: line*,
*fails an ERROR: line behind an ANSI rewrite*, *passes Karma's WARN
[web-server]: 404 line* and *keeps a failing command's exit code*. CI's date
step and its two zones are unchanged; `test:ci` and `smoke:dates` are not
wrapped.

**Two specs join the date run.** `insight-chips.service.spec.ts` (last
month's fold against its live read) and `transaction-query.utils.spec.ts`
(the end-of-day bound of an `endDate` clause) held zone-sensitive cases that
only the UTC unit run ran. With them each zone ran 1552 cases, up from 1488,
and stayed silent. By hand, each mutation was red only off UTC: `endDate`'s
bound taken with `setUTCHours` failed three cases in New York and in Tokyo,
and last month's fold started at UTC midnight failed the fold case in both;
the old list, and UTC, stayed green under each.

### The gates that read stylesheets step over an unquoted url, and the four that read TypeScript do not

`check-direction.mjs`, `check-grid-tracks.mjs`, `check-motion.mjs`,
`check-colors.mjs` and `check-truncation.mjs` each carry `check-opacity.mjs`'s
`UNQUOTED_URL` and its code-state step: an unquoted `url(…)` has its address
blanked, offsets kept, and the lexer steps past its `)`, so the address's
`//` opens no comment. Each gate keeps its own copy, as each runs on its own.

- Direction, grid-tracks and motion read only stylesheets and take the step
  on every call. Colors takes it where it reads a stylesheet or an inline
  `styles:` string (`treeDeclared` through a new `declaredIn`,
  `stylesheetHits`, and `review`'s stylesheet mask), not over
  `color-contrast.utils.ts`; truncation for `.scss` and `.css`, not `.ts`. In
  TypeScript the case-insensitive rule would read `new URL(` as a url and
  swallow its literal: with the rule forced on everywhere, the masked text of
  `pwa.service.ts` differed on nine lines.
- An option, `blankAddress`, keeps the address's own text where a gate needs
  it: in colors' `review`, whose marker columns would otherwise read a blanked
  address as a comment and let a `colors:allow` spelled inside one exempt
  hits; and for the line a hit reports in direction, grid-tracks, motion and
  truncation, which shows the address with its comments still blanked.
- `check-dates.mjs`, `check-icon-labels.mjs`, `check-ledger-contract.mjs` and
  `check-material-imports.mjs` read no stylesheet and take no rule. Each pins
  its absence: *a new URL(`…${x()}`) stays code*, with a hit on its line and
  on the next still read and a `//` after it still a comment. Porting the
  opacity step into each copy turned its pin red, run by hand in all four.
- `check-opacity.mjs` loses its note that the url rule was its copy's alone,
  and nothing else.

Each of the five carries *an unquoted url()'s // does not hide a hit after
it on its line*, *nor does an upper-case URL( in a stylesheet* (*in a .css
file* for truncation) and *a url( in a comment does not reach past the
comment's end*, beside the line-based gates' address cases and colors' cases
for inline styles, a declared property and the markers. The self-tests went
from 53 to 60 (direction), 28 to 34 (grid-tracks), 32 to 39 (motion), 158 to
169 (colors), 49 to 56 (truncation), 28 to 29 (dates), 553 to 554
(icon-labels), 113 to 114 (ledger-contract) and 78 to 79 (material-imports,
91 today with later rules); opacity's stayed at 153. Every gate's real run
on the tree read the same before and after.

### Painted reads go through two shared helpers

- **`expectToken(node, token, label, property = 'color')`** settles the node,
  refuses one not drawn or not in the document, and holds any hyphenated
  longhand to the token read as that property; a camelCase name, a
  misspelling, a shorthand or a token the palette does not define throws. It
  is for a value with no ratio, an edge's colour say; words held to a floor
  go through `expectPainted`. *expectToken reads a border caught
  mid-transition at the colour it rests on* was red first against a body
  that read before settling: it saw the edge's starting `rgb(255, 255, 255)`.
  Beside it: *expectToken refuses a name that is not a hyphenated longhand,
  and a token the palette does not define, rather than comparing what they
  read*, *expectToken resolves the token as the property it compares, so a
  size is held to a size* and *expectToken refuses a node the page does not
  draw, and one not in the document, rather than comparing it*.
- **`computedAs(value, property = 'color')`** is the About spec's probe,
  lifted as it was: a span on the body, motion settled, read, removed.
  `tokenValue` reads through it. *computedAs reads a raw colour as the
  browser computes it, once motion settles* and *tokenValue reads a
  background and a size as computedAs reads var() of the token, and as a box
  set in it computes*; the second holds the readings equal, which a probe of
  `tokenValue`'s own would pass as well, not the routing.
- **The reads the survey found unsettled**, in eleven spec files, go through
  one or the other: the four edges through `expectToken` on
  `border-top-color`; text on an opaque ground and two glyphs through
  `expectPainted`, which adds the ratio the old reads lacked; and the
  sign-in title's look settles before it is read.
- **The private probes fold onto the two**: `fill`, `surface`, `tokenSize`,
  `computedBackground`, the local `computedAs` and `computed`,
  `computedFill`, `shadowOf` and seven inline `var()` probes. Fourteen
  colour-and-ratio pairs fold into `expectPainted`, each floor kept: 3 for
  the doubted-reading flags and the duplicate panel's header glyph, 4.5
  elsewhere. A suffix with no token of its own is held to its ratio through
  `paintedVerdict`, which refuses a node not drawn.
- **`shownRuns`**, pasted line for line in three specs, is one export of
  `axe.ts` now, held by *reads a control's shown runs as the preview table's,
  the legend's and the type toggle's own walkers did: each text node apart,
  its white space one space, past a mat-icon's ligature and whatever an
  aria-hidden element holds*.

No lint rule refuses `.toBe(tokenValue(`: it stands on 98 lines in 44 spec
files today, most of them borders, fills, sizes and hovered values with no
ratio to take.

### Six surfaces axe leaves are scored

| Surface | What axe did | The case | Red by hand |
|---|---|---|---|
| The household switcher's open panel | every choice undecided (`bgOverlap`) | *paints the setup choice in --color-primary-text at AA on the open panel, at rest and active, and in the chosen fill's own words once the setup shows, in the four palettes*; *paints each household choice's name and the owner's role at AA on the open panel, at rest, active and chosen, with a household shown and with the setup shown, in the four palettes*; the walkthrough paints the three live choices in each scheme after the open panel's axe pass | the setup choice in `--color-primary`, red first in dark (3.46:1 on the active layer); names and role forced to `#9e9e9e`, both cases red and 14 painted reads failing on the emulators while axe stayed silent |
| The budget form | both select values undecided (`bgOverlap`); the slider's value not drawn until its thumb has focus | *paints the currency and period values, and the value the slider's focused thumb shows, at AA on the dialog, in both themes* | the three forced to `#9e9e9e` |
| The plan dialogs | every select value and the contribution's `EUR` undecided (`bgOverlap`); the budget dialog's `%` never applied | *paints its category, currency and period values and its threshold's % suffix at AA on the dialog, in both themes*; *paints its currency value at AA on the dialog, in both themes*; *paints its amount's currency suffix at AA on the dialog, in both themes* | values and suffixes forced to `#9e9e9e` in the shared dialog stylesheet: all three red |
| A phone row's date | a picked row's date undecided (`pseudoContent`); an unpicked one scored | *paints a phone row's date at AA, picked or not, in the four palettes* | a picked row filled with `--color-primary`: 1.10:1 light, 1.46:1 dark |
| The category form dialog | the colour and preview labels and Cancel below body's box (`elmPartiallyObscured`), and the case kept only `button-name` lines | *passes the axe sweep on its dialog surface, title, labels and Cancel scored, in both themes* | red first on those three in both schemes, before the host stood on the dialog's surface |
| The command palette's keys | `?`, `/` and the `+` in a chord never applied; `⌘` undecided (`nonBmp`) | *paints every key, and the + and / between keys, at AA, in the four palettes* | the key column filled with `--text-secondary`: every mark 1:1, the axe case still green |

The budget form's `USD` and `Monthly` read 16.32:1 in light and 14.32:1 in
dark on the dialog, held to `--mat-sys-on-surface`; the slider's bubble,
which reads `80`, 6.48:1 and 7.74:1 on `--mat-sys-primary`. The plan
dialogs' suffixes inherit `--mat-sys-on-surface-variant` from the dialog's
content and read 8.87:1 and 14.37:1.

**The setup choice takes `--color-primary-text`.** In `--color-primary`,
`#7986CB` in dark, it read 3.46:1 on the open panel's active layer. It now
reads 7.39:1 active and 10.14:1 at rest in dark; light is unchanged, both
tokens being `#3F51B5` there. It is this record's one visible change
(17c76c63).

**Palettes per sweep.** The switcher, the phone row's date and the palette's
keys and marks read tokens high contrast overrides, so they run in the four
palettes. The budget form's and the plan dialogs' values read `--mat-sys-*`
tokens, which high contrast leaves alone, so plain light and dark. The
walkthrough forces each scheme through the real ThemeService, and so does
the category dialog's sweep, since its preview chip reads the service; its
labels are `--text-secondary` on the dialog's surface, and `contrast:check`
holds that token on `--surface-card` and `--surface-background` alone.

### An axe pass that skipped a rule is refused, and `/login` is swept

`axe.ts` gains `skippedOnError(results)`, each incomplete result that carries
an error as `<id> (<message>)`, and `runRefusingSkips(context, options)`,
which throws `axe skipped <id> (<message>)[, …] on an error`. It holds the
only `axe.run` in `axe.ts`: `runAxe` and `auditInView` through `runSettled`,
the contrast sweeps through `contrastUnscored`, and the heading runs through
`headingsOutOfOrder` all go through it. Ordinary incompletes (`bgImage`,
`bgOverlap`, `pseudoContent`) do not refuse. `auditPlanDialog`'s sweep drops
its own check and throws the message again with its stop,
`auditPlanDialog: <message> at stop <n> (<top>px)`. *refuses a pass in which
axe skipped a rule on an error* plants an errored result on each route;
*refuses color-contrast thrown on a page pinned above the viewport* pins
`<html>` 1700px up, as the CDK's block scroll does, where Chrome Headless
157 really throws on `color-contrast`, and holds the refusal to axe's own
message for that one rule. A full unit run made with the refusal printed no
`axe skipped`, and the whole smoke run since has printed none.

**The list case holds with the page scrolled.** *lands a page fetch quietly
when the view was destroyed mid-flight* now scrolls its first row to the
middle of the window before it measures, its describe puts the page's scroll
back after each case, and *lands a page fetch quietly when the view was
destroyed mid-flight, with the page scrolled past the fixture* runs the same
body at the foot of a 3000px spacer: red first at its precondition, the
row's bottom at -2755px.

**The three cases that walk every stop of the tall plan dialog take 15
seconds** (`FULL_SWEEP_TIMEOUT_MS`): each runs eight full passes, measured,
and one had once outlasted jasmine's 5 seconds under load.

**`/login` is swept.** `login.component.spec.ts`'s *passes axe's wcag2a and
wcag2aa rules in both schemes* runs the pass on the real template at rest and
with its error shown, in light and dark, expects `button-name` among the
rules that passed, and holds that `color-contrast` scored the sign-in
button's words (`expectContrastScored`). At rest axe scores only those,
10.3:1 in light and 13.46:1 in dark, and leaves the title, subtitle, lead
line and footer incomplete over the gradient (`bgGradient`), where the
spec's own ratios per gradient stop hold them; with the error shown it scores
the banner's words too. The walkthrough's *redirects unauthenticated visitors
to the login page* runs the walkthrough's pass in both schemes through the
real ThemeService, and the page heading run, on the real route. With the
button's words taken out, both failed `button-name` in both schemes.
`KNOWN_VIOLATIONS` stays empty.

### The shortcuts walk reads its section to the end in a short window

`shortcuts.smoke.spec.ts` had turned red when the palette's Shortcuts
section gained its Ctrl+Z row (6233fd9c): the section ended 7.31px under the
content area in Karma's 413px window, and the case held it to a fit four rows
cannot have. A reader meets no defect there, since the content area scrolls.
*opens the palette on its Shortcuts section from '?', passes the axe sweep,
and closes on Escape* now holds the section's top and title in view at open,
the panel never scrolling as a whole, the content area scrolled to the
section's end, every row's label scored in each scheme at that one stop, and
a focus move from the search box bringing what lay under the fold into view.
axe had scored the clipped row at open too, so the pass runs once, at the
end, where every row lies whole. Overflow hidden on the content area, and
`#7a7a7a` on the last label, each turned it red.

## What was rejected

- **Failing the spec that leaves the page changed.** The guard's `afterEach`
  would run before TestBed's teardown and blame every spec whose module the
  teardown cleans; the next spec's start is the first point the page can be
  read.
- **An `expect` in the guard's hooks.** It would count as an expectation in
  every spec, and a spec that sets none would pass.
- **Failing a scroll left behind**, and fixing each file that leaves one.
  Focusing a fixture below jasmine's report scrolls the page by nature, and
  the set of files changes with the order.
- **Putting everything back silently.** A class or a scale left behind is a
  spec's defect, fixed at its cause.
- **Reading `<html>`'s whole class list.** `cdk-global-scrollblock` stays
  while a kept module keeps its dialog open.
- **A guard in the polyfills or in `angular.json`'s scripts.** They load
  before jasmine.
- **Leaving the services as they were, with the guard putting back after
  them.** Every spec that built the real ThemeService would have been named,
  and a module kept between cases would still carry the class into its next
  case; the restore is inert in the app.
- **A guard exemption for the smoke specs that keep their module.** Each puts
  the page back itself.
- **Printing the seed on every run.** It would add a LOG line to every run
  and move the noise floor; a seed is wanted only when an order failed.
- **A Karma config kept outside the repository to replay a seed.** The
  configuration in the test main replays it and passes the gate.
- **Recording the built `styles-*.css`.** It needs a production build, CI's
  last step, and carries `styles.scss`'s rules and Material's beside the
  layer, which rebuilds in node in under a second.
- **Hunting the incidental utilities** (`.blur`, `.filter`, `.static` …)
  that words in code ship. They are recorded, so a change to them is seen.
- **Renaming the two variables alone.** The rename takes `.\!container` out,
  not `.container`; the blocklist keeps both out whatever a file names its
  things.
- **A list of the important selectors templates use in the Karma case.** The
  gate records them; the case reads only the two negations in code it was
  written for.
- **Failing the date run on a `LOG: ` line.** A spec may log on purpose;
  `WARN: ` and `ERROR: ` are what a quiet run must not print.
- **Reading CI's log for the levels instead of wrapping the command.** `npm
  run test:dates` itself must fail, locally as on CI.
- **Wrapping `test:ci` too.** Its lines come from specs off the date list,
  which this record does not take up.
- **One shared lexer for the gates**, or none in the stylesheet readers once
  stylesheets carry no comments. Each gate runs on its own, as 0195 chose,
  and the misreading is the lexer's own, made by code, so it outlives the
  comment strip.
- **The url rule in the four gates that read TypeScript and templates.**
  There `//` after `url(` is a comment, and the rule would read `new URL(` as
  a url.
- **A lint rule against `.toBe(tokenValue(`.** Most of its lines read a
  border, a fill, a size or a hovered value with no ratio to take.
- **Folding only the six reads #557 named.** Five more files read before
  any settle.
- **A parent argument for `computedAs`**, for `theme-aliases.spec.ts`'s probe
  inside the menu panel. That one read stays inline.
- **Cutting `auditPlanDialog`'s later stops to `color-contrast` alone** to
  fit jasmine's 5 seconds. It would change what the audit checks.
- **A painted read per gradient stop in the redirect case.** The unit spec
  holds the card's words over each stop.
- **Two axe stops in the shortcuts walk**, at the top and at the end. axe
  scored the clipped row at open, and the old pass at open alone caught a
  grey last label.
- **Keeping the setup choice in `--color-primary`.** It read under AA on the
  active layer in dark.

## Consequences

- **Every Karma run loads the guard**, unit, date and smoke alike. At the end
  of the comment strip a full unit run, 12,089 cases, and the whole smoke
  run, 950, ended with nothing named.
- **A class or a scale left behind fails the run at its end**, naming each
  spec, the one the change landed in (Known gaps).
- **A failing run prints one seed line**, which counts as two raw `LOG: `
  lines, since Karma's progress reporter prints each captured line twice; a
  passing run prints none.
- **The two restores cost initial bytes**: 160 for ThemeService's and 348 for
  AccessibilityService's, each measured against its parent commit. The
  blocklist took twelve rules out of the initial stylesheet, 520 bytes
  (`styles-*.css` from 32,786 to 32,266 bytes).
- **`auditPlanDialog` needs the real ThemeService**: a stub makes
  `withScheme` throw.
- **A commit that changes a non-spec `.ts` or `.html` under `src` runs
  `stylesheet:check`.** A word in JSDoc, a string or a name that spells a
  utility the layer did not ship fails it, with the word and the files. The
  gate costs `scripts/check-stylesheet.mjs`, 594 lines with its 27 cases, a
  package script, a CI step, a row in the root README's Scripts table and a
  place in its CI prose, and builds the layer in under a second. A copy of
  the tree with CI's stub of `environment.prod-local.ts`, which Tailwind's
  content reads, built the same 129 tokens as the checkout.
- **A warning on the date list fails CI**, in either zone; a spec that warns
  on purpose expects its line through `quietConsole`. The wrapper is 622
  lines with its 28 cases, whose run takes about three seconds. Each zone ran
  1,577 cases at the end of the comment strip.
- **`test-main:check` grows by eleven cases and two kinds**, `order` and
  `guard`.
- **No gate's real run changed with the url rule**, and the old and new
  maskers gave the same output over the 100 stylesheets then in the tree.
- **A painted read settles before it reads** wherever it goes through the
  helpers; the one private probe left is named under Known gaps.
- **The switcher's setup choice reads `--color-primary-text`** in dark.
- **Two smoke cases are new surfaces**: the redirect case sweeps `/login`,
  and the walkthrough paints the switcher's choices. The rest of this record
  runs in node or in Karma's unit run.

## What the browser runs found

### Run 1, on 25 November 2026

Emulators only, as Alex, served by `ng serve` from this branch's checkout,
at the pane's own 1024 by 768, light, English, text size 1; the pane was
hidden throughout, so every read followed a flush and finished animations.
Journeys 125 to 131 in [../e2e.md](../e2e.md) drove this wave's changes, and
journey 124's stylesheet and sign-in steps and journey 86's palette were
driven again as regressions.

- **Journey 124, the stylesheet.** On `/dashboard`: 977 style rules, none
  the bare `.ring`; `.text-fg-secondary` in the sheet; the alias probe and the
  `--text-secondary` probe both `rgb(55, 65, 81)`. **Pass.**
- **Journey 124, the sign-in page.** On `/login`, signed out: the outline
  `H1 Home Account`; the lead line painting the token probe's colour in each
  palette, `rgb(55, 65, 81)`, `rgb(31, 41, 55)` in high contrast,
  `rgb(229, 231, 235)` in dark and `rgb(243, 244, 246)` in dark high
  contrast; none of the page's 428 rules `.ring`. **Pass.**
- **Journey 86, the palette.** Each chord's keys on one line at 375 by 812
  and at 1024; in dark, every `kbd` 13.77:1, each `.shortcut-keys` and each
  `.shortcut-or` 14.97:1, each `.shortcut-label` 18.54:1. **Pass.**
- **Journey 125**, step 2, opened the household switcher and took its setup
  choice with real clicks; it read names, not colours.
- **Journey 131** opened the palette on its Shortcuts section, by Ctrl+K and
  by a dispatched `?`, at 1024 by 768 only.

**Found:** nothing in this record's scope; run 1's defects are other
records'.

**Most of this record has no browser surface.** The guard, the seed and the
test main's gate run in Karma and in node, and the stylesheet gate, the
wrapper and the url rule in node; no run can show them. Not read in the
pane: the absence of `.\!container`, the switcher's colours, the budget
form's and the plan dialogs' painted values, a phone row's date and the
category dialog's words. The device journeys,
[D1 to D4](../e2e.md#device-journeys), read nothing of this record.

### Run 2, on 28 November 2026

The same venue at `e34a7112`, the pane reported hidden while its page read
`visible`; the regressions from 23:12 to 23:50 UTC on 27 November, at 1024
by 768, light, English, text size 1 unless a step says otherwise.

- **Journey 124, the stylesheet.** On `/dashboard`:
  `[980, 0, true, 'rgb(55, 65, 81)', 'rgb(55, 65, 81)']`, 980 rules, none
  the bare `.ring`, `.text-fg-secondary` in the sheet, and the alias and the
  token probe one colour. **Pass.**
- **Journey 124, the sign-in page.** Robin signed out by real clicks: the
  lead line painting the token probe's colour in each palette,
  `rgb(55, 65, 81)`, `rgb(31, 41, 55)` in high contrast,
  `rgb(229, 231, 235)` in dark and `rgb(243, 244, 246)` in dark high
  contrast; none of the page's 425 rules `.ring`. **Pass.**
- **Journey 86, the palette.** In dark, every `kbd` 13.77:1, each
  `.shortcut-keys` and `.shortcut-or` 14.97:1 and each `.shortcut-label`
  18.54:1, run 1's figures exactly; each chord on one line at 1024 and at
  375 by 812, four chords now, *Ctrl+Z* and *⌘Z* beside *Ctrl+K* and *⌘K*,
  which the journey's written `[1, 1]` had not counted.
- **Journey 124's unnamed-controls read** listed the period pickers' two
  origins on the empty account's dashboard and Reports' five tabs:
  `visibility: hidden`, so neither focusable nor in the accessibility tree,
  but kept by a `checkVisibility()` called without `visibilityProperty`.
  With `{ visibilityProperty: true }` it read `[]` everywhere, and the
  journey's script now passes it.

**Found:** one defect of this record's kind, met building a fix, not in the
pane. The phone header's host class is `hidden`, the name of a utility
Tailwind's layer ships, `display: none`. Karma links the global stylesheet in
the body, after the component's own `<style>` in the head, so `.hidden`
outweighed `:host { display: block }` and focus could not enter the header
in a spec; the build links the global stylesheet in the head, and the app's
header stays laid out at `translateY(-64px)`. The header's spec lays its host
out inline as the app does. Whether the hidden header stays laid out rests on
the sheets' order: drafted for filing as
[F57](../ui-audit/ledger-2026-11.md#f57-the-phone-headers-hidden-class-shares-a-tailwind-utilitys-name).

*Followed by
[0243](0243-the-phone-headers-off-screen-class-is-its-own-and-its-tooltips-wait-for-it-to-come-to-rest.md):
the class is `scrolled-away`, a name the global stylesheet holds no rule
for, so the header stays laid out in either order of the sheets. Its spec
lays nothing out inline, and reads the off-screen host's `display` as
`block` on a page whose global sheet answers `hidden` with
`display: none`.*

## Departures from the issue

- **Three of the six unsettled reads take `expectToken`, not
  `expectPainted`.** The issue routes them through `expectPainted`, which
  reads a colour and a ratio; three read a border. The fold reached eleven
  files, five past the issue's six, and Budget Progress's period label goes
  through `expectToken` too: its case sets no theme, so a ratio there would
  be read in whatever theme the run left.
- **The url rule went into five copies, not nine.** The other four read no
  stylesheet (Context), and each pins the rule's absence.
- **The recorded list is Tailwind's layer, not the built sheet.** The issue
  asks for a list of the built sheet's class selectors; the layer rebuilds in
  node in under a second, where the built sheet needs a production build and
  carries `styles.scss`'s and Material's rules beside it.
- **The guard fails the run, not the spec, and puts a scroll back without
  failing it.**
- **The seed is printed only by a failing run**, so the LOG count stays 0.
- **The services put back what they found.** The issue asks for a guard;
  ThemeService and AccessibilityService also restore `<html>` when their
  injector goes, inert in the app, and the smoke specs that keep their module
  put it back themselves.
- **`test-main:check` requires the guard's import** (kind `guard`) as well as
  allowing it.
- **The palette's `?`, `/` and `+` were never undecided.** axe never applies
  `color-contrast` to punctuation; painted reads score them and `⌘` alike.
  The issue missed the `+`.
- **`EUR` is a suffix.** The plan dialogs' real select values are painted,
  and their two suffixes held to a ratio.
- **`/login` is swept at rest and with its error shown, not busy.** Its busy
  button holds a spinner whose host is a focusable `progressbar`, which fails
  `nested-interactive` (Known gaps).
- **The heavy-load timeout was not seen again.** Three cases get 15 seconds,
  the one whose content cannot scroll among them; the issue named one.
- **Past the issue's words:** the date run takes two more specs; the
  shortcuts walk, red since the palette's Ctrl+Z row, is repaired; the plans
  section's axe pass, older than the branch (f26a7c49), leaves the theme it
  found; three pasted walkers fold into `shownRuns`; and the switcher's
  setup choice changes colour in dark.

## Things that only became apparent while building

- **The hook order, measured.** TestBed's teardown, fixtures then root
  injector, runs before the guard's next `beforeEach`; for a kept module,
  Angular's own `beforeEach` destroys the fixtures before the guard's runs.
- **The end-of-run reset tears down no kept module.** `resetTestingModule`
  destroys the last spec's fixtures and never a module set
  `destroyAfterEach: false`, so `keepTheThemeWhereFound` stays required
  there.
- **The budget dialog's light audit had run dark.** Its category glyph pipe
  built ThemeService inside the class `withTheme` had stamped; the service
  took that class as found and put it back at teardown, and stamped the
  machine's scheme over the audit's. Where Chrome resolves the dark scheme,
  all five stops of its `light-theme` audit ran under `dark-theme`. Hence
  `withScheme` through the real service, built first.
- **Ten smoke specs that keep their module left `dark-theme` from their first
  case** where Chrome resolves dark; `app.smoke.spec.ts` and
  `shortcuts.smoke.spec.ts` already left none.
- **AccessibilityService left its classes and the scale.** Under a launcher
  that forces reduced motion, the guard failed the run on
  `chart-theme.service.spec.ts`'s four real-service cases. And
  `profile-settings.overflow.spec.ts`'s twelve Extra-large cases had been
  measuring at 16px: the service's first pass took the 1.3 they stamped by
  hand off `<html>`. They set the scale through the service now and measure
  20.8px.
- **A `beforeAll` change reads as the spec before's.** Jasmine runs a
  describe's `beforeAll` before the guard's `beforeEach` for its first spec,
  so the change is put back before the describe's specs run and named
  against the spec before them; a change the specs need goes in a
  `beforeEach`. None in the tree does otherwise.
- **The six shape cases bite in different ways.** Two read *match* until the
  self-test's builder learned new options; removing a guard turned its case
  red as a drift, a named CallExpression, or a TypeError that ended the
  self-test.
- **axe really throws here.** On a page pinned 1700px above the viewport,
  Chrome Headless 157 throws on `color-contrast`, *Cannot read properties of
  undefined (reading 'getCellFromPoint')*, the way a CDK block-scroll dialog
  on a scrolled Karma page once made it.
- **Under Karma the list's scroll parent is body**, since jasmine's sheet
  sets body's `overflow-y: scroll`; the case's precondition is stricter than
  `runAnchored`'s own test.
- **The survey's readings of the sweeps were partly wrong.** Only a picked
  row's date is `pseudoContent`; without the fill, three of the category
  dialog's six parts were unscored, not all; the slider's bubble reads `80`,
  not `80%`; and the palette's `⌘` chords hold no `+`, so only Ctrl+K's and
  Ctrl+Z's do. Focusing the slider's thumb scrolled Karma's page 258px, so
  the case focuses it with `preventScroll` and holds the scroll.
- **`contrastUnscored` counts a `+` chord as scored** because its `kbd`
  children pass; painted reads are the only check on the marks.
- **The setup choice failed only on the active layer in dark**: 3.46:1
  against 4.75:1 at rest.
- **129 tokens, not the 137 expected.** The survey's 137 was the base's 139
  less the two `container` tokens; eight more had left with this branch's
  template commits before the gate was written. The rename alone took only
  `.\!container`.
- **The stylesheet gate's own faults, met while building it:** a reader
  rebased onto the repository, or onto the working directory, passed every
  fixture case until the control word was one the repository does not ship;
  a root whose name holds a parenthesis listed no file while the root was
  part of the pattern; and run through a symlink, the gate printed nothing and
  exited 0. Each now has a case.
- **Both date zones were already silent** before the wrapper, 1488 cases
  each, so nothing needed quieting first.
- **Karma prints a bare `WARN: `** for a `console.warn()` with no arguments,
  which a trimmed line missed; and a `LOG: ` line quoting `ERROR: ` read as
  noise under the first rule, so a line's first level word decides now.
- **A process the command started can hold its output open** after the
  command exits; the wrapper waits two seconds for it, then reads what it
  left.
- **Under a pipe, Angular's build spinner prints plain `Building...`
  lines**; Karma's reporter prints as on a terminal, and to stdout.
- **The colours gate's marker columns read a blanked address as a comment**,
  so a `colors:allow` spelled inside an unquoted url's address would have
  exempted hits; the mask `review` reads keeps the address now. And
  `treeDeclared`'s stylesheet option had no case until it went through
  `declaredIn`.
- **The palette's `max-block-size: 60vh` does nothing.** `styles.scss` sets
  `.mat-mdc-dialog-content { max-height: none !important }` (2caf397e, older
  than the palette's c9b3e93e), so the palette is held by the dialog pane's
  90vh: its content area is 299px tall in Karma's 413px window.
- **axe scores a row the scroller clips in part**: the last shortcut row,
  7.31px under the fold, passed at open.

## Known gaps

### The page guard and the seed

- **The guard reads four classes, the font scale and the scroll, and nothing
  else.** A spec that leaves nodes in body, an open overlay, a timer, storage,
  the document's title, focus, `<html>`'s `lang` or `dir`, a class on body,
  or the theme-color meta changed is not named. 0195's guard gap is narrowed
  for this, not closed.
  *Narrowed by
  [0232](0232-a-japanese-heading-or-label-leaves-no-character-alone-on-a-line.md):
  `<html lang>` is read and put back, quietly, as a scroll is.*
  *Narrowed by
  [0318](0318-the-page-guard-puts-back-and-names-six-more-things-a-spec-leaves-and-fails-no-run-for-them.md):
  nodes in body, an open overlay, focus, `dir`, the title and the
  theme-color meta are read, put back and named, failing no run; a timer,
  storage and a class on body are still unread.*
  *Narrowed by
  [0337](0337-the-gates-read-a-spinner-where-its-template-is-stamped-a-chip-written-as-an-attribute-a-router-link-off-a-link-and-a-mix-from-another-module-and-the-page-guard-names-body-classes-and-storage-keys.md):
  a class on body and a key left in a storage are read, taken out and named; a
  timer is still unread.*
- **A scroll left behind is put back, never failed**, and the files that
  leave one are not fixed.
- **The spec named is the one a change landed in.** A class or a scale that
  lands after a spec's teardown, from a timer, a late promise or a live
  effect in a module kept between cases, is named against the spec that
  started last before it landed.
- **ThemeService's system-preference listener is never taken off**;
  AccessibilityService's is.
  *Closed by
  [0312](0312-undo-over-a-row-the-resume-took-says-it-came-too-late-a-settled-delete-takes-its-lock-request-back-the-lock-screen-keeps-clear-of-the-insets-and-a-stored-scopes-category-id-is-bounded.md):
  it is taken off as the service's injector goes.*
- **Under forced reduced motion the unit run is not green.**
  `painted-contrast.spec.ts`'s *computedAs reads a raw colour as the browser
  computes it, once motion settles* fails under such a launcher, and when
  the guard was written about eighteen to twenty-three layout and colour
  specs did too; the whole suite has never run under it. A machine with
  Reduce Motion on may fail the unit run.
  *Closed by
  [0319](0319-the-unit-suite-runs-under-forced-reduced-motion-in-a-local-lane-and-forced-colours-read-a-stroked-button-the-fabs-and-a-dialogs-row-line.md):
  the whole suite runs under it, green, in a local lane.*
- **A seed replays only the same command's order.**

### The stylesheet gate

- **It holds Tailwind's layer, not the shipped stylesheet**: `styles.scss`'s
  rules and Material's are not read. A word Tailwind reads in a shape the
  gate's search does not take for standing alone fails with no file named.
  *Narrowed by
  [0316](0316-the-gates-read-a-list-joined-in-code-a-date-printed-past-its-writers-the-stylesheets-own-rules-a-sass-variable-by-its-scope-a-progress-bar-in-a-control-and-an-empty-catch.md):
  `styles.scss`'s own rules are held to a second record; Material's
  are not read.*
- **Its file lister is the fast-glob tailwindcss installs**, not a declared
  dependency, so a Tailwind release without it breaks the listing; the token
  reader is pinned to Tailwind 3.4's printed forms.
  *Closed by
  [0316](0316-the-gates-read-a-list-joined-in-code-a-date-printed-past-its-writers-the-stylesheets-own-rules-a-sass-variable-by-its-scope-a-progress-bar-in-a-control-and-an-empty-catch.md):
  the files are listed with node's own glob.*
- **The incidental utilities ship**: `.blur`, `.filter`, `.static` and the
  rest the record holds cost bytes no template asks for.
- **Two other gates print nothing through a symlink.** `check-comments.mjs`
  and `check-colors.mjs` compare their module's URL with the path node was
  given without resolving links: run through a link, they print nothing and
  exit 0. `check-stylesheet.mjs` and `quiet-run.mjs` resolve both.
  *Closed by
  [0316](0316-the-gates-read-a-list-joined-in-code-a-date-printed-past-its-writers-the-stylesheets-own-rules-a-sass-variable-by-its-scope-a-progress-bar-in-a-control-and-an-empty-catch.md):
  both resolve links now.*

### The date run

- **Karma's three font 404 lines stay.** 0187's *The fonts stay unserved*
  stands.
- **The silence is the date list's.** `test:ci` is not wrapped, and a full
  unit run still prints WARN and ERROR lines from specs off the list: the
  last before this record, after the strip, printed 36 WARN and 42 ERROR,
  counted halved.
- **stdout and stderr can come out grouped by stream** where a bare run
  interleaves them; Karma writes its lines to stdout, so the date run is not
  affected.
- **A real Ctrl-C from a terminal has not been tried**; the forwarding is
  shown by the self-test.
- **The two new specs' zone cases move with the month**; a month that crosses
  a clock change has not been run.
- **A line a started process writes more than two seconds after the command
  exits is not read.**

### The url rule

- **The opacity gate blanks the address in the statement it reports**, where
  the five others now show it, and it has no quoted-url or upper-case `URL(`
  case of its own.
  *Closed by
  [0316](0316-the-gates-read-a-list-joined-in-code-a-date-printed-past-its-writers-the-stylesheets-own-rules-a-sass-variable-by-its-scope-a-progress-bar-in-a-control-and-an-empty-catch.md):
  it shows the address, and has both cases; `font-size:check` too.*
- **Each copy is a copy.** A sixth gate that reads stylesheets takes the
  rule itself.

### Painted reads and the sweeps

- **Thirteen colour, token and ratio reads are still taken by hand**,
  outside the survey's list: the duplicate panel's row icons, the saved
  answers' meta line, the goal form, the goal card, Budget Progress three
  times, the dashboard, Recent Transactions, the spending chart twice,
  Upcoming Bills and the weekly recap. Reads made before any settle remain
  in the snapshot timeline's strip, the dropzone bubble's gradient stops, the
  transaction form's actions row (`minHeight`, `borderTopStyle`) and three
  font sizes in the goal card, Goals and the recurring list.
  *Narrowed by
  [0315](0315-one-helper-reads-each-job-the-provider-stand-in-reaches-three-pages-and-the-audit-seed-takes-three-flags.md):
  the thirteen are folded onto `expectPainted` and `expectToken`; the
  reads made before any settle remain.*
  *Closed by
  [0336](0336-a-landed-save-the-lock-screens-refused-states-and-a-failed-token-refresh-are-driven-on-the-emulators-a-card-draws-one-edge-in-forced-colours-and-no-unit-spec-reaches-the-network.md):
  those reads end the page's transitions first.*
- **Three reads stay inline by choice**: `theme-aliases.spec.ts`'s probe
  inside the menu panel, and the transaction form's scan button and the
  recurring list's glyph hovered under the state layer, which
  `expectPainted` cannot express.
- **Nothing refuses a hand-written `.toBe(tokenValue(`.**
- **The setup choice's light active state reads 4.677:1**: AA, with no
  margin.
  *Closed by
  [0334](0334-nameless-members-go-by-one-number-in-the-members-list-the-overviews-member-lines-and-the-plans-a-new-row-is-written-to-the-account-that-started-it-and-the-setup-choice-clears-its-contrast-with-room.md):
  in `--mat-sys-on-primary-container` it reads 6.356:1 there, and 6:1 or
  better at rest and active in the four palettes.*
- **axe still scores no punctuation and leaves `⌘` undecided.** Painted reads
  hold the palette's marks; nothing holds a mark elsewhere.
- **A busy button fails `nested-interactive`.** Fourteen buttons show a
  `mat-spinner` inside themselves while they wait (the sign-in button, three
  on the AI settings page, the feedback dialog's, the camera's, two in the
  transaction form, the import wizard's, the budget form's, the household
  goal, budget and contribution dialogs', and the export dialog's), and the
  spinner's host is a focusable `progressbar`. No sweep reads a busy state,
  and `/login`'s pass leaves its own out. How a busy button shows its spinner
  is not decided.
  *Closed by
  [0281](0281-a-busy-buttons-spinner-takes-no-focus.md):
  the spinner gives up its `tabindex`, each busy control has a case and
  `/login`'s pass reads its own, and `icon-labels:check` holds the next.*
- **The walkthrough sweeps no `/lock`, `/ai`, `/search-history` or
  `/import/history`.**
  *Narrowed by
  [0312](0312-undo-over-a-row-the-resume-took-says-it-came-too-late-a-settled-delete-takes-its-lock-request-back-the-lock-screen-keeps-clear-of-the-insets-and-a-stored-scopes-category-id-is-bounded.md):
  `/lock` is read by axe in `app-lock.smoke.spec.ts` and in its component
  spec; the walkthrough still opens none.*
- **The palette's 60vh cap is dead**; whether it goes or is made to hold is a
  look decision. The shortcuts walk branches on what it measures, so the
  branch where the section fits unscrolled has not run in Karma's window, and
  the keys' path to the fold was read through a focus call and a dispatched
  ArrowDown, not a real Tab.

### Runs

- **No browser has read the painted values** of the switcher, the budget
  form, the plan dialogs, the phone row or the category dialog, nor the
  absence of `.\!container`. Journey 86 read the palette's marks in dark at
  1024 only, and no run has scrolled its Shortcuts section at a phone's
  height.

*2026-12-31:* The household switcher's setup choice moved again, from
`--color-primary-text` to `--mat-sys-on-primary-container`
([0334](0334-nameless-members-go-by-one-number-in-the-members-list-the-overviews-member-lines-and-the-plans-a-new-row-is-written-to-the-account-that-started-it-and-the-setup-choice-clears-its-contrast-with-room.md)).
What this record says of it is of the earlier token in four places: the case
in its table, now *paints the setup choice in --mat-sys-on-primary-container
at 6:1 or better on the open panel …*; the paragraph that gives it
`--color-primary-text`, whose 7.39:1 active and 10.14:1 at rest in dark are
now 9.21:1 and 12.64:1; the consequence that names the token; and the known
gap on its light active state. Light changed this time too: 4.68:1 active and
5.93:1 at rest are now 6.36:1 and 8.06:1.
