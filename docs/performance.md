# Performance

What the browser downloads and parses before the first screen appears, and
what keeps it from growing back
(see [ADR 0023](ADR/0023-the-initial-bundle-carries-only-the-entry-route.md)).

## What ships eagerly

`index.html` loads `polyfills` and `main`. `main` carries the Angular
runtime, Firebase, Material, the app shell (`MainLayoutComponent`, header,
sidebar), the login page, the guards, and everything rooted services reach
at module scope.

Every page under the shell — dashboard, transactions, budgets, reports,
settings, about — is a `loadComponent` entry in `app.routes.ts`, so opening
one downloads that page and not the other five. `login` and the layout
itself stay eager: the layout renders the outlet the others load into, and
login is where an unauthenticated visitor lands.

No service worker caches or prefetches the app. The only service worker,
`public/share-target-sw.js`, answers the share-target POST and raises
reminders' notifications, and every other request goes to the network
([share-import.md](share-import.md)). The Angular service worker the
production build used to emit was never registered, so its prefetch of every
lazy chunk, which this page once counted as a cost, never ran, and it is gone
([ADR 0170](ADR/0170-the-animations-runtime-the-unregistered-worker-and-nine-dead-items-come-out.md)).
A returning visitor's lazy chunks come from the network or from the HTTP
cache under Hosting's default headers.

The faces ship with the app. PT Sans (latin and latin-ext) and the two
Material Icons styles are `@font-face` rules in `src/theme/_fonts.scss` over
`src/assets/fonts`, in place of chained, render-blocking Google CDN imports,
so text and icons draw on first paint and need no third-party host. Text
takes `font-display: swap`; the icon fonts take `block`, so an icon's ligature
name never flashes as text while its font loads.

## The heavy dependencies, and where each one loads

| Dependency | Size | Loaded by |
|---|---|---|
| `jspdf` + `jspdf-autotable` | ~388 kB | `ExportService.exportToPDF` |
| `pdfjs-dist` | ~434 kB | `pdf-raster.utils.ts` |
| `html2canvas` | ~203 kB | jspdf, on its own |
| `openai`, `@anthropic-ai/sdk`, `@google/generative-ai` | — | `OpenAIService`, `ClaudeService` and `GeminiService`, each through its own `loadSdk`, and `OpenRouterService` through its own, which loads the same `openai` chunk and adds no package; on a build that ships a Gemini key, `GeminiService`'s constructor starts Gemini's fetch at start-up, for an arm the first bring-up supersedes ([ADR 0179](ADR/0179-a-provider-arm-applies-only-if-nothing-superseded-it.md)) |

The rule is the same in every case: a dependency that serves one screen or
one button is imported inside the function that needs it, never at module
scope. `ExportService` is the cautionary example — it is
`providedIn: 'root'` and is injected from three places, so a module-scope
`import 'jspdf'` reached the initial bundle no matter which route was open.

## Chart.js pieces

`CHART_REGISTERABLES` in `core/config/chart.config.ts` lists exactly the
controllers, elements, scales and plugins the app draws. The default
registry also carries polar area, radar, bubble and scatter, which this app
has never rendered.

A chart type added later must add its pieces to that list. Most omissions
fail loudly — an unregistered controller or scale throws on render — but
`Filler` does not: the shaded areas under the spending-analysis lines just
stop being drawn. `chart.config.spec.ts` names it for that reason, and
`spending-analysis.component.spec.ts` renders a real chart and checks the
filler attached.

Specs and smoke tests provide `provideAppCharts()` rather than their own
registry. A spec that registered the full set would pass against pieces
production does not ship.

## Tailwind's utilities in the stylesheet

`styles` is an initial output, and Tailwind writes into it a rule for every
utility whose name it finds standing alone in a file its `content` reads,
comments and strings included. `tailwind.config.js`'s `content` reads
`./src/**/*.{html,ts}` and leaves out `!./src/**/*.spec.ts`,
`!./src/**/*.testing.ts`, `!./src/app/core/services/testing/**` and
`!./src/test-main.ts` (Tailwind 3.4.19 reads a negated glob), so a word in a
spec, a testing helper or the test main ships nothing. A word in an app
template or `.ts` still ships its utility, a JSDoc included, the one kind of
comment code keeps
([code-comments.md](code-comments.md)): no such file
holds *ring* standing alone, and `theme-aliases.spec.ts`'s case *ships no
rule for a utility that only a spec names* fails when the sheet Karma builds
from the same config holds a `.ring` selector. It first finds
`.text-fg-disabled`, which only the safelist ships, so that the absence is
read from a sheet that was read. Tailwind also reads `!` before a utility's
name as that utility made important, in code as in a template, so a
negation of a variable that shares a utility's name ships one:
`!hidden.has(row.id)` on the transactions page shipped a `.!hidden` rule
until the set was named `hiddenRows`, and the case beside it, *ships no
important rule that only a negation in code names*, now holds the sheet
free of it
([ADR 0195](ADR/0195-a-gate-holds-the-test-main-to-the-builders-init-specs-stay-out-of-the-stylesheet-a-lone-date-run-is-silent-and-the-opacity-gate-reads-a-url-in-a-comment-as-a-comment.md)).

The config's `safelist` holds the nineteen role aliases of
[ADR 0164](ADR/0164-colours-come-from-theme-tokens-and-a-gate-keeps-them-there.md)
that no file still in `content` names, `text-fg-disabled` and `text-ai`
among them. They ship as the theme's documented colour API, which
`theme-aliases.spec.ts` reads off the page in every palette, and their rules
come to 1,015 bytes of the built sheet. A template that starts naming one
makes its entry redundant, not wrong. The other eight aliases ship because
templates name them.

Leaving the specs out was proved on the built sheet, by
`npm run build:analyze` before and after on 2026-11-19: `styles-*.css` went
from 32,655 to 31,811 bytes, 844 less, the initial bundle from 2,428,963 to
2,428,119, and the sheet's class selectors from 173 to 166. The seven that
left, `.flex-wrap`, `.invert`, `.line-through`, `.ordinal`, `.ring`,
`.underline` and `.uppercase`, were each a word only a spec held, and a
rule-by-rule diff of the two sheets shows nothing else changed. None came.

**`npm run stylesheet:check`** (`scripts/check-stylesheet.mjs`, the CI step
*Check Tailwind's layer against its record*, right after `colors:check`)
holds Tailwind's layer to a record, so the next such word fails the commit
that writes it rather than shipping a rule nothing uses. It rebuilds the
layer in node, postcss running
tailwindcss with the repository's config over the three `@tailwind`
directives, in about a second and with no build, and compares the class
selectors of its rules with `RECORDED`, a sorted list in the script. A token
the record does not hold fails, naming the word and the content files that
spell it standing alone: a word that names a utility by accident is
reworded, and a class a template starts to use is recorded in the same
commit. A recorded token the layer no longer ships fails too, so the record
follows the sheet. The record holds the incidental utilities as well
(`.blur` from the templates' `(blur)` bindings, `.filter`, `.static`), and
nothing is tolerated beside it.

The layer is one half of the global stylesheet. The other is what
`src/styles.scss` writes itself, with the partials under `src/theme` it
loads and Material's theme: the gate compiles it with Sass (`sass`, a
devDependency `package.json` declares at the version the build compiles
with), with the load paths the build uses (`node_modules` and
`angular.json`'s `includePaths`), in a second or two, and holds the class
selectors of its rules to a second sorted record, `OWN`, 81 of them, by the
same three rules. A class the stylesheet writes a rule for that the layer
ships too fails, since the two rules would meet on one class. The compiled
stylesheet must ask Tailwind for `base`, `components` and `utilities`, once
each and in that order, and hold no `@apply`, `@layer`, `@screen`,
`@variants`, `@responsive` or `@config`: its rules are read before Tailwind
runs, so a directive Tailwind expands would ship something unread, and the
run stops there. A live run prints `Tailwind's layer ships the 121 class
selectors scripts/check-stylesheet.mjs records, built in … ms.` and
`src/styles.scss writes rules for the 81 class selectors it records beside
them, compiled in … ms.`, and its `--self-test`, 41 cases, pins each of the
four `content` exclusions and the build's include path with a fixture tree
of its own. The files that spell a word are listed with node's own
`fs.globSync` and `path.matchesGlob` (Node 22 or newer), files only, a link
to a file among them, no dot file: no package is asked for the listing
([ADR 0316](ADR/0316-the-gates-read-a-list-joined-in-code-a-date-printed-past-its-writers-the-stylesheets-own-rules-a-sass-variable-by-its-scope-a-progress-bar-in-a-control-and-an-empty-catch.md),
extending
[ADR 0205](ADR/0205-a-page-guard-puts-the-page-back-between-specs-tailwinds-layer-is-held-to-a-record-the-date-run-fails-on-a-warning-the-stylesheet-gates-step-over-an-unquoted-url-and-an-axe-pass-that-skipped-a-rule-is-refused.md#stylesheetcheck-holds-tailwinds-layer-to-a-record)).

`tailwind.config.js` block-lists `container` and `!container`. Two locals
named `container` and negated, in `notification-tap.service.ts` and
`swipe-reveal.directive.ts`, shipped six important `.\!container` rules, the
bare one and one per breakpoint, and the word left in other files shipped
`.container`, which no template uses. The locals are `serviceWorker` and
`scope` now, and the blocklist keeps both rules out whatever a file names
its things. It took twelve rules out of the initial stylesheet, 520 bytes
(`styles-*.css` from 32,786 to 32,266, at `b71aaa84`). At the gate's commit
the record held 129 class selectors, where the branch's base had shipped
139: the blocklist took two, and eight had left with the branch's template
commits. It held 128 once the comment strip took the template comment that
alone spelled `sticky` (`f730cf43`), and holds 121 today.

## What a component declares

A Material module in a component's `imports: [...]` that its template never
uses is dead weight nothing could see. It puts that module's directives into
the component's template scope and its providers into the component's
injector, and it makes a claim about the template — *this one renders
chips* — that the next edit can falsify silently. Twenty such entries stood
across eighteen components before anything looked.

Nothing already in the repo could look. ESLint counts the symbol as used the
moment it appears inside the array; Angular's own `unusedStandaloneImports`
diagnostic is blind to NgModules by construction — it raises `NG8113` only
for a standalone directive, component or pipe, so no `Mat*Module` ever
reaches it.

Two gates cover the two halves.

**`npm run material:check`** (`scripts/check-material-imports.mjs`, a CI step
after *Check direction*) holds four rules. The first parses each
`@Component`'s `imports:` array and the template it declares, and fails when
a listed Material module contributes no selector that template uses. The
second is about one select's empty option (below). The third fails a
component whose template declares a `<mat-datepicker>` without
`RelabelOpenCalendarDirective` in its `imports`, since a calendar open across
a change of language would keep its close button's old words and nothing else
would say so ([locale-formatting.md](locale-formatting.md#what-a-datepicker-shows-and-reads),
[ADR 0191](ADR/0191-sorts-reminders-the-filter-dates-and-an-open-calendar-follow-the-readers-language-the-taxonomy-declares-only-what-is-sent-and-the-budgets-page-follows-its-tab-while-open.md)).
It holds a calendar created in code to the same rule, a `createComponent(`
or `new ComponentPortal(` of `MatDatepicker` that does not name the
directive in its `directives`, and fails any range picker, in a template or
in code, whose labels the directive cannot relabel
([ADR 0206](ADR/0206-a-categorizers-answer-names-the-ai-an-edit-takes-its-doubt-with-it-a-reminder-pending-this-morning-follows-the-language-the-taxonomy-is-typed-and-the-single-key-shortcuts-can-be-turned-off.md#the-calendar-rule-reaches-a-range-picker-and-a-calendar-made-in-code)).
The fourth fails a card part (`mat-card-title`, `mat-card-subtitle`,
`mat-card-header` or `mat-card-content`) whose `class` holds a Tailwind
utility that Material's card sheet overrides in the built app: the app links
the global sheet before the sheets components add as they render, while
Karma links it last, so on a tie the utility wins in every spec and loses in
the app. It reads each part's selectors and properties from the installed
`card.mjs`, and what a utility sets from the installed tailwindcss over
`tailwind.config.js`
([ADR 0202](ADR/0202-a-models-headings-sit-under-the-cards-title-every-card-title-and-settings-section-is-a-heading-a-page-opens-at-h1-and-a-title-or-a-link-looks-like-the-others-of-its-kind.md#materialcheck-fails-a-utility-materials-own-card-styles-override)).
What the first proves is bounded on purpose:

- A table maps **28 Material modules** to their full transitively-exported
  selector sets, spelled as the installed `@angular/material` spells them.
  `--self-test` asserts every string in it against the selectors the
  installed package actually declares, plus the three re-export edges it
  leans on (List → Divider, Input → FormField, Select → Option); its 104
  cases cover the other three rules' fixtures too, so it prints
  `check-material-imports self-test: 104 passed`. A Material upgrade that
  renames a selector fails the self-test, where the fix is the table — not
  the app, where the fix would look like deleting a live import.
- Matching is lenient in every direction but one: an attribute selector
  matches on its attribute alone, bare and bound spellings both count, and
  commented-out markup counts as a use. Every leniency can only miss a dead
  entry, never invent one, so a clean run is a floor rather than a proof.
- What it skips is **counted and named in the output**: any module not in
  the table. A live run prints `Checked 352 Mat*Module entries across 107
  components (0 with no template).`, `Skipped 0 entries outside the
  table.`, `No unparsed files.` and the findings; for the other rules it
  prints `Checked 10 components that declare a calendar.`, `Checked 0
  calendars created in code.` and `Checked 89 card parts (3 with a class)
  against Material's card sheet.` It had a second skip, for
  provider-only modules, which held one, `MatNativeDateModule`; no component
  imports it now, and the skip went with it. A file whose
  `@Component(` count exceeds the decorators the parser could read is listed
  as unparsed and fails the run: a component the gate cannot see is reported,
  never silently skipped.

**Adding a module to the table** is what you do the first time the app uses
a Material module it has not used before: add its name with the selector set
the package exports for it, and run `npm run material:check` — the self-test
fails on a misspelling immediately. Until it is in the table, its entries are
skipped and counted rather than checked, and the run says so by name.

**A select that offers a null or undefined option can select it.** Material
reads an option whose value is `null` or `undefined` as a reset option unless
the select sets `canSelectNullableOptions`, so a field whose model holds
either showed empty, with its label sitting unfloated inside it, whatever the
option was labelled: *Same day as the start date*, *Off*, *None*, *All*. The
browser run for #490 met it on four selects whose empty option holds `null`,
the recurring dialog's day and reminder and the transaction form's budget
period and goal,
and the second rule followed
([ADR 0178](ADR/0178-a-schedule-is-held-to-its-ranges-and-a-refusal-says-what-was-written.md),
under the class rule of
[ADR 0145](ADR/0145-a-class-found-by-reading-becomes-a-gate.md)). The five
*All* options in the transaction filters, bound to `undefined`, showed empty
for the same reason; once the owner chose *All* for an unset filter, they took
the attribute and the rule widened to them
([ADR 0180](ADR/0180-a-saved-key-joins-the-wait-and-a-reader-sees-their-own-language.md)).
In any template under `src/app`, a `<mat-select>` whose body holds a
`<mat-option` bound `[value]="null"` or `[value]="undefined"` must carry
`canSelectNullableOptions` on its opening tag; only a literal `false` there
fails, and a bound expression is trusted. The body runs to the select's own
`</mat-select>`, matched exactly, so a `<mat-select-trigger>` ahead of the
options does not end it, and HTML comments are masked first. A live run
prints `Checked 43 mat-select elements across 97 templates (8 offer a null or
undefined option).` It cannot see an option whose null comes from data (the
reminder select's, which the dialog's real-template spec covers), an option
bound to an expression that is undefined without naming it, such as
`[value]="void 0"`, which no template writes today, or an inline
`template:`.

**`unusedStandaloneImports: "error"`** in `tsconfig.json`'s
`angularCompilerOptions` covers the half Angular can see. It was measured at
zero before being raised — and probed, since a silent zero is not evidence a
check ran: a deliberately unused `RouterLink` raised `NG8113`, and the build
was clean again once it was removed. `"error"` rather than the default
warning breaks the **dev** build as well as CI, by design; a warning in an
`ng serve` scrollback is exactly the state the NgModule half had been in all
along. `tsconfig.spec.json` extends the root config, so spec test hosts are
held to it too.

The reasoning, and what each gate deliberately cannot see, is in
[ADR 0128](ADR/0128-a-material-module-a-template-never-uses-fails-the-build.md).

**The date modules are banned outright.** A module's providers land in the
injector of the component that imports it, and for Material's date modules
that was the harm, not dead weight: `MatDatepickerModule` provides its own
calendar labels, `MatNativeDateModule` the native date adapter and its
formats, and `NativeDateModule` the adapter alone, and a routed page or a
dialog that imports one shadows the app's single adapter and labels, so its
pickers fall back to the browser's language and English. The pickers import
the standalone `MatDatepicker`, `MatDatepickerInput` and
`MatDatepickerToggle`, which provide nothing, and
`@typescript-eslint/no-restricted-imports` bans the three module names, by
`importNames`, in every file under `src/app`, specs included.
`lint-guards:check` keys each path with its names, so a name dropped from
the list is a diff. What it cannot see is a component that lists
`provideNativeDateAdapter()`, or a `DateAdapter` provider, in its own
`providers`
([ADR 0182](ADR/0182-a-control-reads-in-the-accounts-language-and-date-format-and-nothing-re-provides-materials-adapter-or-words.md)).

Three more template bans, in the `.html` block of `eslint.config.js`, keep
the boot locale out of what a template formats: Angular's `date`, `number`
and `currency` pipes, each replaced by an impure pipe that follows the
reader ([locale-formatting.md](locale-formatting.md#in-templates)).

## Change detection

Every component declares `ChangeDetectionStrategy.OnPush`, enforced by
`@angular-eslint/prefer-on-push-component-change-detection`
(see [ADR 0024](ADR/0024-every-component-checks-with-onpush.md)).

Two rules follow from it:

- **View state written after an `await` must be a signal.** A plain field
  assigned in a promise callback will not repaint the view. Fields written
  only from event handlers or `ngOnChanges` are fine — both already mark the
  view dirty.
- **`markForCheck()` is for state nothing Angular tracks**, a third-party
  imperative API's above all, and the reason goes in the JSDoc of the member
  that calls it, since code carries no other comment
  ([code-comments.md](code-comments.md)). Material's datepicker is the
  first case: it caches `dateClass` results outside anything Angular
  tracks.

Note what this did *not* buy. Profiling one dashboard period toggle before
and after showed 117 versus 122 template updates — noise. The app was
already signal-driven with no `async` pipes and event coalescing on, so
Angular's signal-based view marking was doing the work already. OnPush is
here as an invariant that survives growth and non-signal state, not as a
measured speedup. ADR 0024 has the full table.

Unit specs cannot see a stale view: `fixture.detectChanges()` checks a view
whether or not anything marked it dirty. The route smoke drives the period
toggle on real routed UI instead.

The `translate` pipe memoizes each binding: after its first answer it asks
the catalog again only when the key, the params, the locale or the
catalog's version changes. An argument the template computes for it is
outside that memo and runs each time the view is checked. Since the fixes
for what ADR 0187's third browser run found, the names that put a
description in the reader's own quotation marks call
`TranslationService.t('common.quotedName')` in such an argument for every
transaction or review row that has a description: the transaction list's
note and receipt buttons, the receipt manager's remove-all, convert and
remove buttons and its thumbnails' alt (each component's `quotedName`), a
transaction row's swipe *Edit* and *Delete* (the row's own `quotedName()`),
and the review card's per-row names (`announceDescription`, which thirteen
pipe arguments in its template read). The thumbnails' alt, the swipe
buttons and three of the review card's thirteen, *Add location*, *Add tag*
and *Notes*, came with the per-item names of
[ADR 0192](ADR/0192-a-control-repeated-per-item-names-its-item-in-its-own-text-too-a-button-is-named-in-every-branch-and-an-unlabelled-switch-fails-the-axe-pass.md).
The review card's row checkbox makes the same call without
the pipe: its name is `selectLabel(row)`, a method the template calls on
each check, which asks the catalog for `import.selectRowLabel` with
`announceDescription`'s answer. Before, a description went in as it stood,
with no call. That is one more catalog walk per binding per check; it is
accepted and has not been measured.

## The budget

`angular.json` carries an `initial` budget in both the `production` and
`production-local` configurations — the same numbers in both, because
`build:ios` uses the second one and they would otherwise drift;
`build-configurations.spec.ts` pins that they are equal.

| | Warning | Error |
|---|---|---|
| Initial bundle | 2.442 MB | 2.7 MB |

Against 2,441,750 bytes (JavaScript 2,409,347, stylesheet 32,403, in 63
initial files), summed from the initial files of a production build of
`26.11.187` (`CI=1 npm run build`) with the phone header's hold on keyboard
focus in, on 2026-11-28; 2,441,568 before it (JavaScript 2,409,165),
measured by `npm run build:analyze` with the alert slider's focus indicator
in, the same day.

The warning went up, to 2.442 MB, when the work of #557, #554 and the
comment rule (#558), whose parts the table below lists with their records,
put the initial bundle at 2,441,415 bytes, 13,415 over the 2.428 MB it stood
at. The fix that keys the sign-in card's alert by a field (`5d554a5b`) took
59 more after the warning moved, all in `main`, the alert slider's focus
indicator (`1bd8c7e4`) 94 after that, all in the stylesheet (32,309 to
32,403), and the phone header's focus listener and its guard (`ead03a14`,
`ef8f7e73`), which the second browser run asked for, 182 after that, all
JavaScript (2,409,165 to 2,409,347): the other two fixes it asked for, in
Settings and the category manager, are lazy. Up to the slider's, of the
13,653 bytes of the growth over a clean build of `6933ef86`, 12,943 are
JavaScript, in code the first page already holds: the pending delete's
store, lock and window, Ctrl/Cmd+Z and the palette's row for it, the
count's matcher, the notice's focus listener, the reminder service's
re-book and its watch on a quiet week, the typed taxonomy, the restores the
page guard asks of two services, the reads that end quietly, and what the
sign-in page, the welcome and the camera say and where they hand focus. The
other 710 are the stylesheet's:
the focus indicator's rules, the slider's among them, and the notice's,
less the `container`
blocklist, the utilities no template asks for any more and what the comment
strip took (the parts are below). The resume that finishes a kept delete,
the transactions page and its list, the review card and the import wizard
are lazy and are not in the figure. The warning moved to the whole kilobyte
above the figure and no more, which left 585 bytes of headroom (2,442,000
less 2,441,415), 526 since that fix (2,442,000 less 2,441,474), 432
since the slider's (2,442,000 less 2,441,568), and 250 since the header's
(2,442,000 less 2,441,750). Before
it, `26.11.186` read 2,427,920 bytes (JavaScript 2,396,227, stylesheet
31,693, in 64 initial files) on 2026-11-20.

The bundle has since passed the warning, and stands over it. Six later
readings, each the `Initial total` line over a production build. For the
first two the script still looked for the stats file under its old name, so
the file the builder wrote was copied to that name before the script read it;
the last four are `npm run build:analyze` as it stands:

| Read | On | Initial total | JavaScript | Stylesheet | Over the 2,442,000 |
|---|---|---|---|---|---|
| 2026-12-25 | `5f51e8a4`, `26.12.205` | 2,547,934 bytes | 2,512,541 | 35,393 | 105,934 |
| 2026-12-25 | `7f04d0c8`, the device lane's amount grades moved to a module of their own ([ADR 0285](ADR/0285-the-parsers-harness-grades-with-the-device-lanes-own-module-and-one-mixed-set-is-pinned.md)) | 2,548,034 bytes | 2,512,641 | 35,393 | 106,034 |
| 2026-12-26 | `cb954145` | 2,550,392 bytes | 2,514,999 | 35,393 | 108,392 |
| 2026-12-30 | `0acee073`, `26.12.211` | 2,571,554 bytes | 2,535,502 | 36,052 | 129,554 |
| 2026-12-30 | `c413600e`, `26.12.211` | 2,575,593 bytes | 2,539,541 | 36,052 | 133,593 |
| 2026-12-31 | `96b8788a`, `26.12.213` | 2,587,702 bytes | 2,551,346 | 36,356 | 145,702 |

The first three are in 57 initial files, the next two in 56 and the last in
55. The move of the
grades added its 100 bytes, all JavaScript; the 2,358 after it are
JavaScript too and were not read input by input. Between the third and the
fourth the bundle took 21,162 more, 20,503 of JavaScript and 659 of
stylesheet, not split from the rest of the growth below. The 4,039 between the
fourth and the fifth are all JavaScript and were not read input by input
either. The 12,109 between the fifth and the last, 11,805 of JavaScript and
304 of stylesheet, are the work of ADRs 0328 to 0338 and were not read input
by input. At the last reading the build says `Budget 2.44 MB was not met by
145.70 kB with a total of 2.59 MB` and completes, 112,298 bytes under the
error.

The growth up to `0acee073` was read input by input on 2026-12-30, against
two builds of
`ef8f7e73`, the last tree read under the warning, summed over the initial
outputs and matched by input path as the `26.11.187` growth is below. With
its own locked packages it reads 2,441,753 bytes, three over the figure
recorded for it. With the packages of `26.12.211` in place of its own and
its source as it was, it reads 2,512,367. So of the 129,801 bytes of growth,
70,614 came with the packages and 59,187 with the app's own source:

| Part | Bytes | What it is |
|---|---|---|
| The packages, all JavaScript | 70,614 | Angular and Material 22.1.4 to 22.2.7, the builder 22.1.6 to 22.2.8, Firebase 12.15.0 to 12.19.0 |
| The app's JavaScript | 55,538 | below |
| The stylesheet | 3,649 | 32,403 to 36,052 |

The figures by input are the stats file's attribution before the final chunk
pass, which sums higher than the parts above.

**The packages.** Three modules hold most of it: Material's `chips.mjs`
+25,370 (93,730 to 119,100), Firebase Auth +24,176 (89,251 to 113,427) and
`chart.js` +12,366 (183,984 to 196,350). `chart.js` is 4.5.1 in both builds,
its file the same byte for byte, so its share is the newer builder keeping
more of the same code. `chips.mjs` is 1,692 bytes longer as published,
before it is minified, which does not account for its share either. What of
Firebase Auth's is its own change and what is the builder's was not told
apart, nor was it read which code is kept that was dropped before. After
them, `button.mjs` +3,461, `forms.mjs` +2,156, the router +1,775,
`menu.mjs` +1,356, the form field +1,093 and `datepicker.mjs` +1,085.

**The app.** By directory: the core services +29,715, the layout +12,639,
the shared directives +6,392, the transactions feature +4,314, the shared
utilities +3,674, the core utilities +3,357, the shared components +3,336,
the core configuration +1,466 and the sign-in page +1,092. The inputs that
took 2,000 or more:

| Input | Growth |
|---|---|
| `stale-line.component.ts` | +4,840, new |
| `header.component.ts` | +3,980 |
| `focus-when-rendered.ts` | +3,675 |
| `share-intake.service.ts` | +3,349 |
| `transaction-form.component.ts` | +2,984 |
| `openrouter.service.ts` | +2,980, new |
| `notification.service.ts` | +2,903 |
| `ai-search-dialog.component.ts` | +2,661 |
| `scroll-region.directive.ts` | +2,459, new |
| `offline-queue-processor.service.ts` | +2,354 |
| `open-flag-tooltip.directive.ts` | +2,152, new |
| `page-arrival.service.ts` | +2,104, new |
| `stale-reads.service.ts` | +2,094, new |

*New* is an input the initial bundle did not hold at `ef8f7e73`. The rest is
spread over many inputs of less than 2,000 each. The first three readings
above lie between the two ends and were not split this way.

The warning was not moved to fit. The rule at the end of this section moves
it in the commit that moves the number, and says what bought the space. The
growth is now attributed and none of it has been taken back or bought, so
the readings are recorded and the budget stands where it was.

The work of #557, #554 and #558 ran the initial bundle past the 2.428 MB
warning as it was built: a build over the warning completes
([Known gaps](#known-gaps)), and the warning moved once for the whole of it,
in both configurations, by the rule at the end of this section. Each part
measured the figure from a production build as it landed, against the
2,428,000-byte warning, and the warning stood at 2.428 MB through all of it:

| Part | Measured at | Over the warning | What moved, as the part measured it |
|---|---|---|---|
| One focus indicator on every Material control ([ADR 0201](ADR/0201-focus-goes-through-one-helper-one-indicator-marks-every-material-control-a-picker-gives-focus-back-to-its-menus-button-focus-after-a-delete-follows-the-row-that-followed-and-nothing-focused-stays-under-the-undo-notice.md)) | `5d0d11b6` | 1.18 kB | the indicator's rules in the global stylesheet, 1,311 bytes (`styles-*.css` from 31,693 to 33,004) at `269977a1`, from 2,427,860 bytes before it, measured again at `26.11.187` on the commit as it stands; the part's later commits were not split input by input |
| Headings and looks ([ADR 0202](ADR/0202-a-models-headings-sit-under-the-cards-title-every-card-title-and-settings-section-is-a-heading-a-page-opens-at-h1-and-a-title-or-a-link-looks-like-the-others-of-its-kind.md)) | `8e1b48c2` | 796 bytes | `MatButtonModule` left Budget Progress |
| The count that knows what it counted ([ADR 0203](ADR/0203-a-confirmed-delete-outlives-its-page-the-reader-sets-how-long-undo-waits-and-the-count-knows-what-it-counted.md)) | `f4610331` | 1,259 bytes | +463, the matcher |
| The kept delete (ADR 0203) | `4b3cce0b` | 3,673 bytes | +2,414: the store and the lock, then the arming and `holds`, then the session check; the resume is a lazy chunk, 1,838 bytes |
| The reader's window, the dialog hold and Ctrl/Cmd+Z (ADR 0203) | `7040ed01` | 5,855 bytes | +2,182, which ADR 0203 splits by input |
| Focus after a delete and clear of the notice (ADR 0201) | `9ad3a864` | 7,629 bytes | +1,774: the notice's listeners, its mark on the body, its height property and `keepClear`; the transaction list is lazy |
| Reads that end quietly ([ADR 0204](ADR/0204-a-read-that-stops-ends-quietly-at-its-source-and-keeps-what-the-page-showed-and-the-server-sweeps-the-receipts-nothing-names.md)) | `0c5242d4` | 8,200 bytes | +571 since before `452dec7a`: the client half, in the services it changes |
| The restores the page guard asks for ([ADR 0205](ADR/0205-a-page-guard-puts-the-page-back-between-specs-tailwinds-layer-is-held-to-a-record-the-date-run-fails-on-a-warning-the-stylesheet-gates-step-over-an-unquoted-url-and-an-axe-pass-that-skipped-a-rule-is-refused.md)) | `ce7f138c`, `d40f4c27` | 8,360 and 8,708 bytes | +160 for `ThemeService`'s, +348 for `AccessibilityService`'s |
| The `container` blocklist (ADR 0205) | `b27da64d` | 8,188 bytes | −520, twelve rules out of the stylesheet ([above](#tailwinds-utilities-in-the-stylesheet)) |
| #554 ([ADR 0206](ADR/0206-a-categorizers-answer-names-the-ai-an-edit-takes-its-doubt-with-it-a-reminder-pending-this-morning-follows-the-language-the-taxonomy-is-typed-and-the-single-key-shortcuts-can-be-turned-off.md)) | `a169455c`, `8b90cd34`, `64d3b1d6`, `2a2baad3` | 8,481, 8,894, 8,892 and 11,451 bytes | +293 for the review sentences and the doubt, +413 for the reminder re-book's `stillPending`, −2 for the typed taxonomy, +2,559 for the rest (below) |
| The fixes the first browser run asked for | `2e696db5` | 11.48 kB | — |
| The whole-app audit's fixes ([ADR 0207](ADR/0207-the-whole-app-is-walked-in-tiers-what-the-size-rule-allows-is-fixed-and-read-again-the-rest-is-drafted-to-file-and-the-device-runs-read-webkit-against-the-emulators.md)) | `7015ba0c`, `5d1cc9cb` | 12.24 and 13.48 kB | — |
| The comment strip ([ADR 0198](ADR/0198-code-carries-no-comments-but-jsdoc-and-tool-directives-and-a-gate-holds-it.md)) | `f730cf43` | 13.41 kB | the global sheet from 32,355 bytes to 32,309: its `@charset` and `.sticky`, which only a template comment asked for, gone, and two adjacent `html` rules joined |
| The records, the references and the version | `546b1d7c` | 13,415 bytes | nothing: the docs ship no bytes, and `26.11.187` is as long as `26.11.186` |

#554's last 2,559 bytes, input by input over the initial outputs (summed
`bytesInOutput`, esbuild's attribution before its final chunk pass, which
sums higher than the total): `relabel-open-calendar.directive.ts` +175, and
Material's `datepicker.mjs` +430, `select.mjs` +240 and `core.mjs` +88,
since `MatDatepickerInput` is now referenced from an initial chunk, for the
date field that drops a stale parse error (`ee3caaab`), beside the chunk
regrouping that followed (the pseudo-checkbox +421, the option chunk −408,
the CDK's selection model −249, `list.mjs` −146); `app.config.ts` +271
and `notification-route.utils.ts` +150, for the tap heard before the app is
idle (`59ee88f1`); `reminder.service.ts` +909, for the quiet week's watch
(`75e05e32`); and for the single-key switch (`2a2baad3`) the palette's
template +1,209, `keyboard-shortcut.service.ts` +572, `user.model.ts` +60
and `analytics-events.ts` +27. `drag-drop.mjs` +907 against
`ai-import.service.ts` −603 and `color-contrast.utils.ts` −172 is the
minifier renaming once two chunks merged; no source of theirs changed.

The growth input by input, measured against the stats of a clean build of
`6933ef86`, the merge of #556, whose source is `26.11.186`'s (summed over the
initial outputs and matched by input path); that build reads 2,427,915
bytes, five under the figure recorded for `26.11.186`. Every initial input
the wave changed past a comment moved, but for `import-history.model.ts`,
whose one such change, `'model'` added to its `CategorySource` type,
compiles to nothing. In `main`: the command palette took
1,523 bytes (9,219 to 10,742), its row for Ctrl/Cmd+Z and the single-key
switch; `reminder.service.ts` 1,501 (11,721 to 13,222), the re-book of a
reminder pending this morning in the new language, the watch on this
device's own writes after a quiet answer and its reads that end quietly;
`pending-delete.service.ts` 1,230 (3,357 to 4,587), the arming, `holds`,
the session check, the reader's window, the dialog hold and the undo by key;
`keyboard-shortcut.service.ts` 1,212 (1,352 to 2,564), Ctrl/Cmd+Z and the
single-key switch; `app.config.ts` 924 (2,804 to 3,728), the tap heard
before the app is idle and the resume armed at a signed-in start;
`camera-capture.component.ts` 833 (24,027 to 24,860), its 40px arrows and
remove, focus that follows a photo that moves, and its hints in the muted
token; `onboarding-dialog.component.ts` 568 (6,809 to 7,377), focus handed
on to Done or Next; `login.component.ts` 211 (9,739 to 9,950), a failed
sign-in said at once in an alert keyed by a field, the pop-up blocker named
and the title set like every page's; `main-layout.component.ts` 150 (7,107
to 7,257), the Ctrl/Cmd+Z
binding; `search-answer-history.service.ts` 70 and
`search-history.service.ts` 64, reads that end quietly;
`transaction-form.component.ts` 12 (69,306 to 69,318), three subscriptions
that end with the form and a queued receipt's 40px remove; and
`header.component.ts` 10 (9,947 to 9,957), the sidebar toggle's state and a
hint that follows the single-key switch. `main` took 975 on disk (488,113
to 489,088), less than its inputs did, since Material's `core.mjs` and the
form field's internal chunk left it (below).

In the initial chunk that holds Firestore, `notification.service.ts` took
2,017 (1,592 to 3,609), the notice's focus listener, its mark on the body,
its height property and `keepClear`; `accessibility.service.ts` 412 (1,961
to 2,373) and `theme.service.ts` 187 (1,577 to 1,764), what each puts back
on `<html>` when its injector goes; `user.model.ts` 396 (2,058 to 2,454),
`undoWindowSeconds` and the single-key setting; and `auth.service.ts` 11
(9,154 to 9,165). That chunk took 2,536 on disk (552,328 to 554,864).
`pending-delete-store.ts`, the store and the lock that keep a confirmed
delete on the device, brought 1,565 into an initial chunk of its own, 1,346
bytes on disk, since lazy chunks import it too. `analytics-events.ts`
took 2,286 (417 to 2,703) and `analytics-events.json`, 2,252 bytes, left the
build: the taxonomy is typed in TypeScript, `undo_window` and
`character_shortcuts` among its values, 34 more in all; the analytics chunk
took 37 on disk. `transaction-query.utils.ts` took 560 (1,442 to 2,002), the
matcher that counts a waiting row out, in the chunk that holds
`transaction.service.ts`, which took 467 on disk.
`import-review.utils.ts` took 344 (6,348 to 6,692), an edit that takes its
doubt with it, and its own chunk 292; `relabel-open-calendar.directive.ts`
176 (418 to 594), in the datepicker's chunk, a date field that drops a stale
parse error; `firebase-error.utils.ts` 160 (165 to 325), `listenerStopped`,
and its own chunk 143; `notification-route.utils.ts` 150 (458 to 608), the
tap heard before the app is idle, and its own chunk 133;
`recurring.service.ts` 63, `goal.service.ts` 65 and `category.service.ts`
50, reads that end quietly, each in a chunk of its own, which took 118, 116
and 102; `categorization.utils.ts` 10, in the chunk it shares with the
catalogs' category names, an answer with no number sourced as the model's;
and `gemini.service.ts` 1 (13,700 to 13,701), in the chunk that holds the
receipt prompts, whose one edit past a comment took out an `else` that held
only a comment. Those 30 inputs took 16,761 bytes, 14,509 with the JSON that
left.

The rest moved with no edit past a comment. The builder regrouped the
initial chunks: the import service's chunk (36,079 bytes, nine modules)
went into the one that holds the CDK's drag and drop (57,072 to
93,064); Material's option and pseudo-checkbox chunks and the CDK's
selection model (3,356) went into one (4,594 to 21,305), with the form
field's internal chunk out of `main`, while Material's select kept a chunk
of its own (38,416 to 26,800); Material's `core.mjs` left `main` for the
datepicker's chunk, which also took the chunk of `color-contrast.utils.ts`
and `category-glyph.pipe.ts` (2,496) and grew from 92,473 to 99,386; and
the confirm dialog left Material's dialog chunk (32,848 to 30,109) for an
initial chunk of its own, 2,976 bytes, with the dialog hold (ADR 0203). So
the 64 initial files are 63. The 38 inputs under `src` that only the
comment strip touched moved by 977 less between them,
`ai-import.service.ts` −616 and `confirm-dialog.component.ts` +336 the
most; 16 that nothing touched by 27 less, the catalogs' category names,
which the categorizer imports, by 3 or 4 bytes each among them; and 73
under `node_modules`, none edited, by 1,526 more (3,013 more and 1,487
less): the CDK's `drag-drop.mjs` +896, Material's `datepicker.mjs` +699,
Angular's `_debug_node-chunk.mjs` +442 and the pseudo-checkbox +421 the
most, against the option chunk −411, `list.mjs` −278 and the CDK's selection
model −249. Summed over the initial outputs the inputs come to 2,916,991
bytes (2,901,327 at the base), 15,664 more, against 13,559 on disk before
the slider's indicator; the 2,105 between the two measures is not
attributed.

The stylesheet's 710 bytes, read rule by rule against the clean build: the
focus indicator's rules took 1,311 (ADR 0201), the tokens and the
high-contrast width on thirteen Material controls where they stood on the
buttons alone, `:focus-visible`'s outline taken off the same controls under
`forced-colors: none`, the calendar cell's round indicator, the on switch's
band, a chip label that no longer cuts off the indicator of a chip with a
remove, and a list item's margin under `forced-colors: active`, a query new
to the sheet, 30 of the bytes. The notice's took 207: the bottom nav takes
a tap while a notice stands above it, 89 (`bf4ae10c`, ADR 0203), and the
main container pads its foot by the notice's height while an Undo notice
stands, so nothing focused stays under it, 118 (`3b569e0b`, ADR 0201). The
`container` blocklist took out 520, twelve rules and the five queries that
held only them (ADR 0205); eight utilities no template asks for any more,
336: `.!rounded-xl`, `.!p-3`, `.!px-4`, `.!pb-0` and `.!pt-3`, which Budget
Progress no longer wears (`b4006eec`), `.!text-sm` (`8f7f5708`), `.pb-4`
(`80a80cb0`) and `.font-bold` (`6b3cc2d6`) (ADR 0202); and the comment strip
46, its `@charset` 17, `.sticky` 24 and five where two `html` rules joined
(ADR 0198). The alert slider's indicator took 94 after the version: its
selector in the tokens' rule, 16, and under high contrast, 31, and its
thumb in the on switch's band rule, 47 (`1bd8c7e4`, ADR 0201).

The `anyComponentStyle` budget did not move, and no build of the wave raised
its warning. The review card's sheet, compiled by Sass and compressed, went
from 10,922 bytes at `6933ef86` to 11,788 with the phone card
(`06b518b9` to `37a40f01`), 212 under the 12,000-byte warning: each phone
rule compiles twice, once under the viewport query and once under the
table's container query
([ui-overflow.md](ui-overflow.md#where-each-rule-is-enforced)), so a later
one costs its bytes twice. The import wizard's went from 11,101 to 11,133
with its phone gutter (`3e872610`) and to 11,191 with the step header's
focus rules (`1e641950`). Since then only the comment strip (`f730cf43`) has
touched either sheet, and it changed neither: measured again at
`26.11.187`, the review card's reads 11,788 and the wizard's 11,191, 809
under the warning. The next largest, the AI settings page's, reads 9,533.

The warning went up, to 2.428 MB, when the work of #542, #543, #544, #545,
#546 and #555
([ADR 0197](ADR/0197-a-deleted-transaction-can-be-brought-back-for-ten-seconds-because-the-delete-waits.md):
a deleted transaction that can be brought back for ten seconds, because its
delete waits, and the notice that offers it;
[ADR 0196](ADR/0196-sibling-controls-say-what-they-act-on-a-name-holds-its-shown-words-a-focused-button-shows-an-indicator-inside-it-focus-stays-in-the-list-after-a-delete-and-a-failed-dashboard-read-is-quiet.md):
an indicator drawn inside a focused button; and
[ADR 0194](ADR/0194-one-painted-contrast-helper-and-one-focus-hand-off-a-card-is-scored-part-by-part-and-no-page-skips-a-heading-level.md):
one focus hand-off for thirteen components) put the initial bundle at
2,427,920 bytes, 2,920 over the 2.425 MB it stood at. Of the 3,627 bytes of
the growth, 3,301 are JavaScript, in code the first page already holds: the
pending delete, which the header injects so that a waiting delete is made
real before a sign-out; the notice that carries its Undo; the shell's mark
on the body that lifts every notice over the phone's bottom nav; the answer
card's *View matching transactions*, which names its answer; and the
transaction form's named dismissals and type group. The shared focus
hand-off is one initial file more and gave back more than it brought. The
other 326 are the stylesheet's: the rules that draw Material's focus
indicator inside every Material button and the one that opens every notice
above the phone's bottom bar, less the utilities only specs named and the
`!text-base` Budget Progress's title no longer asks for (the parts are
below). The transactions page and its list, the dashboard and the import
wizard are lazy and are not in the figure. The warning moved to the whole
kilobyte above the figure and no more, which leaves 80 bytes of headroom
(2,428,000 less 2,427,920). Before it, `26.11.185` read 2,424,293 bytes
(JavaScript 2,392,926, stylesheet 31,367, in 63 initial files) on
2026-11-17.

The growth input by input, measured against the stats of a clean build of
`16f0ddca`, the merge of #553, whose source is `26.11.185`'s (summed over the
initial outputs and matched by input path): `pending-delete.service.ts`, the
root `PendingDeleteService` that holds a deleted transaction's delete
through its ten-second Undo window, and makes real a delete confirmed
while a sign-out waits, brought 3,357 bytes, and
`header.component.ts`, which injects it and waits for it before a sign-out,
took 76 (9,871 to 9,947). `notification.service.ts` took 964 (628 to
1,592) for `withAction`, a notice with one action in place of Close; it is
in the initial chunk that holds Firestore, which took 821 on disk.
`main-layout.component.ts` took 134 (6,973 to 7,107) for the class it puts
on the body while the bottom nav is shown, which the notice's lift reads.
`nl-answer-card.component.ts` took 402 (5,051 to 5,453)
([ADR 0192](ADR/0192-a-control-repeated-per-item-names-its-item-in-its-own-text-too-a-button-is-named-in-every-branch-and-an-unlabelled-switch-fails-the-axe-pass.md)),
`transaction-form.component.ts` 149 (69,157 to 69,306), and
`login.component.ts`, whose title is now the page's `h1`, 9 (9,730 to
9,739). `transaction.service.ts` gave back 159 (32,035 to 31,876): a delete
asks storage only for the slots that still hold an image, and a clear
tombstones only the slots it swept, with no span. The shared focus
hand-off, `shared/utils/focus-when-rendered.ts`, brought 1,074 into an
initial chunk of its own, 935 bytes on disk, which also holds
`focus.utils.ts`, out of `main` (136 to 104). It is initial because the
transaction form's split parts import it and `quick-add.service.ts` imports
the form, and it is a chunk of its own because lazy chunks import it too.
The private copies it replaced gave back 1,717:
`receipt-viewer-dialog.component.ts` 923 (10,415 to 9,492; its initial
chunk 772 on disk), `note-translation.component.ts` 649 (6,960 to 6,311)
and `split-parts.component.ts` 145 (5,967 to 5,822). At its commit the
initial bundle fell 582 bytes, from 2,424,691 to 2,424,109, with one initial
file more. `main`, which holds the pending delete, the header, the shell,
the answer card, the form, the sign-in page, the note lens and the split
parts, took 2,636 on disk. Material's chips, which nothing here edited, gave
back 445 (94,175 to 93,730; their initial chunk 321 on disk): the import's
feature list reads as words
([ADR 0193](ADR/0193-a-row-that-is-no-photo-is-no-drag-item-the-receipt-or-statement-chips-are-measured-and-the-upload-area-shows-where-a-photo-will-land.md)),
and the chip avatar, which only that list used, left the build.
`styles.scss`, the global stylesheet, took 326 (31,349 to 31,675); its
parts are below. Fifty-seven other inputs moved and none was edited: 29
under `node_modules` by 1 to 91 bytes, 223 more between them, Firestore's 91
the most, and 28 under `src` by 1 to 12 bytes, 14 more between them.
Summed over the initial outputs the inputs come to 2,901,331 bytes
(2,896,956 at the base), 4,375 more, against 3,628 on disk, where the clean
build read 2,424,292, one byte under the figure recorded for `26.11.185`;
the 747 between the two measures is not attributed.

The stylesheet's 326 bytes are 1,211 in and 885 out. The focus indicator's
rules took 1,108 (ADR 0196) and the notice's 103 (ADR 0197), keyed on the
shell's class on the body; keyed first on `:has()`, it was 121. A `.!hidden`
rule of 33 bytes, which no template asks for, came and went on the way:
Tailwind read `!hidden` standing alone in `transactions.component.ts`'s
`!hidden.has(row.id)`, a line of the pending delete's, and the set is named
`hiddenRows` now, with `theme-aliases.spec.ts` holding the sheet free of the
rule. Leaving specs out of `content` took out 844
([Tailwind's utilities in the stylesheet](#tailwinds-utilities-in-the-stylesheet)),
818 of them in six utilities the sheet already held at `26.11.185` and 26 in
`.flex-wrap`, which a spec's inline style had brought in on the way. Budget
Progress's title, which now wears the other dashboard cards' title look, no
longer asks for `!text-base`, 67 (ADR 0194).

The warning went up, to 2.425 MB, when the work of #535, #505, #517 and the
last cheap gap of #446
([ADR 0190](ADR/0190-a-review-sentence-names-where-its-grade-came-from-and-quotes-a-percentage-only-where-a-model-reported-one.md):
a review sentence that names where its grade came from; and
[ADR 0191](ADR/0191-sorts-reminders-the-filter-dates-and-an-open-calendar-follow-the-readers-language-the-taxonomy-declares-only-what-is-sent-and-the-budgets-page-follows-its-tab-while-open.md):
sorts, reminders, the filter dates and an open calendar in the reader's
language, and a budgets page that follows its tab while open) put the
initial bundle at 2,424,293 bytes, 2,293 over the 2.422 MB it stood at. All
3,002 bytes of the growth are JavaScript, in code the first page already
holds: the reminder service's record of the language its reminders were
booked in and the sweep that books them again; the transaction form's
doubt sentence and the scan state behind it; the marks consolidation, the
cloud readers, the import service, the categorization helpers and the import
strategy stamp beside the grades they set; the
directive that relabels an open calendar, which the form imports; and the
collator beside the formatters. The budgets page, the review card, the
category chip and the filters are lazy and are not in the figure. The
stylesheet did not move. The warning moved to the whole kilobyte above the
figure and no more, which leaves 707 bytes of headroom (2,425,000 less
2,424,293). Before it, `26.11.184` read 2,421,291 bytes (JavaScript
2,389,924, stylesheet 31,367, in 63 initial files) on 2026-11-15.

The warning went up, to 2.422 MB, when the work of #524, #525, #526 and #529
([ADR 0189](ADR/0189-a-price-is-no-part-of-a-date-a-total-with-no-currency-mark-is-read-on-a-sum-a-reading-past-an-aside-asks-its-type-and-a-receipt-that-prints-a-code-and-no-sign-disputes-the-model.md):
the device's text parser keeping a price out of a date, reading a date that
wrapped, was glued to a number or was printed year first, reading a total
printed with no currency mark on a sum, and asking about the type of a
reading past an aside) put the initial bundle at 2,421,291 bytes, 3,291 over
the 2.418 MB it stood at. The parser is initial code, and all 3,332 bytes of
the growth are JavaScript: the date reader's scan, its bar on figures a sign
touches and its four new readings, the unmarked total's sum, the sign's
capitals read from the platform's currency data, and the model lane's
code-only rule. The stylesheet did not move; the review list's fold is in
the review card's own, which is lazy. The warning moved to the whole
kilobyte above the figure and no more, which leaves 709 bytes of headroom
(2,422,000 less 2,421,291). Before it, `26.11.183` read 2,417,959 bytes
(JavaScript 2,386,592, stylesheet 31,367, in 63 initial files) on
2026-11-14.

The warning went up, to 2.418 MB, when the work of #527, #528 and #530
([ADR 0188](ADR/0188-a-total-is-read-by-where-its-figures-are-printed-under-a-discount-past-round-cash-and-beside-an-unmarked-change-and-the-parser-is-measured-by-a-harness-that-is-kept.md):
the device's text parser reading a total by where its figures are printed,
under a discount, past round cash and beside an unmarked change) put the
initial bundle at 2,417,959 bytes, 959 over the 2.417 MB it stood at. The
parser is initial code, reached through the import strategy the wizard and
the form both hold, and all 1,701 bytes of the growth are JavaScript: a
figure's place in reading order and the two-pass line loop, the pair's place
in the cash-tendered sum, the discount's sum, the count's sum and the shared
sign's tie-break. The stylesheet did not move; the review card's own, where
the amount flag's gap went, is lazy. The warning moved to the whole kilobyte
above the figure and no more, which leaves 41 bytes of headroom (2,418,000
less 2,417,959). Before it, `26.11.182` read 2,416,258 bytes (JavaScript
2,384,891, stylesheet 31,367, in 63 initial files) on 2026-11-06, after the
fixes for what that work's third browser run and a reading of the whole
branch found.

The warning went up, to 2.416 MB, when the work of #531, #532, #533, #534,
#536 and #537
([ADR 0187](ADR/0187-repeated-controls-name-their-item-the-upload-area-has-one-button-and-numbers-photos-among-photos-resting-text-is-a-token-sentences-end-in-the-readers-stop-and-a-spec-that-expects-nothing-fails.md):
a control stamped once per item named by its item, the upload area's one
Browse button and its photos numbered among the photos, resting text in the
muted token rather than a fade, two sentences joined in the reader's own
stop, and a spec that expects nothing failing) put the initial bundle at
2,415,396 bytes, 396 over the 2.415 MB it stood at; it moved to the whole
kilobyte above the figure and no more, which left 604 bytes of headroom
(2,416,000 less 2,415,396). The fixes for what the work's second browser run
found took 343 of them, which left 261 (2,416,000 less 2,415,739), so the
warning did not move for them. The fixes for what the work's third browser
run and a reading of the whole branch found added 519 more, which put the
figure 258 bytes over the 2.416 MB it stood at, so the warning moved again,
to 2.417 MB, the whole kilobyte above the figure and no more, which leaves
742 bytes of headroom (2,417,000 less 2,416,258). The work of the six issues
grew the initial JavaScript by 737 bytes and the stylesheet by 171. One
initial file was added, a 78-byte chunk that holds
`transaction-display.utils.ts` alone:
`transactionDisplayName`, which names a transaction with no description as
the list names it, is imported by four chunks, the receipt viewer's initial
one among them, so the builder gives it a chunk of its own. No other input
moved from one chunk to another. The base is the figure this page recorded:
a clean build of `133179db`, the merge of #523, reads 2,414,488 to the byte.

This work's growth up to the 2,415,396-byte build, measured the same way
against the stats of that base, `26.11.181` at 2,414,488 bytes (summed over
the initial outputs and matched by input path):
`onboarding-dialog.component.ts` took 153 bytes (6,656 to 6,809): its step
count's clip moved off Tailwind's `sr-only` onto the shared
`a11y.visually-hidden` mixin, whose declarations ship in the component's own
styles. `transaction-form.component.ts` took 148 (68,831 to 68,979): its
image controls name the image by its number, new or stored, two queued
photos of one picture keep a row each, and the Tags field reads the filter
panel's short hint. `receipt-viewer-dialog.component.ts` took 137 (10,282 to
10,419): its subtitle names a transaction with no description by the list's
word; its chunk took 163 on disk. `camera-capture.component.ts` took 128
(23,903 to 24,031): its arrows and remove buttons name the image by its
number. `ai-search-dialog.component.ts` took 112 (15,940 to 16,052): a saved
answer's pin and delete buttons name its question and its date.
`transaction-display.utils.ts` brought 113 into the initial set.
`import-review.utils.ts` took 28 (6,023 to 6,051): `joinSentences` takes the
reader's `t` and joins with the catalog's separator; its chunk took 23.
`translation.service.ts` took 9 (2,985 to 2,994): the catalog walk is
`translateFrom`, which the service calls and the specs share; its chunk took
23. The camera, the form, the onboarding dialog and the search dialog are in
`main`, which took 469 on disk. Thirty-five other inputs moved by 1 to 6
bytes, 15 less between them, and none was edited: the minifier renaming
around the changed modules. On disk, fourteen other initial files moved by 1
to 13 bytes, 19 less between them. Summed over the 63 initial outputs the
inputs come to 2,885,955 bytes (2,884,980 at the base), 975 more, against
2,415,396 (2,414,488) on disk and 908 more, a difference of 67 bytes between
the two measures that is not attributed.

The stylesheet's 171 bytes were no rule of this work. Tailwind's `content`
then read every `.ts` under `src`, specs included, and *ring*, a word
standing alone in a comment of `file-dropzone.component.spec.ts`, is the
name of Tailwind's bare `ring` utility, which it then generated. Nothing in
the app used it. Specs brought about 1.8 kB of Tailwind's utilities into
the stylesheet in all, some of them on purpose (`theme-aliases.spec.ts`
reads every semantic alias's utility off the page), so leaving specs out of
`content` was more than a one-line change, and ADR 0187 recorded it as a
known gap. ADR 0195 closed it: specs are out of `content`, which took the
`.ring` rule and six others, 844 bytes, out of the sheet, and the aliases no
template names are safelisted, 1,015 bytes of rules
([Tailwind's utilities in the stylesheet](#tailwinds-utilities-in-the-stylesheet)).

The `anyComponentStyle` budget is unchanged. Compiled by Sass, compressed,
the import wizard's and the preview table's stylesheets read as before; the
dropzone's took 232 bytes, the ring drawn on the zone while Browse has
keyboard focus, and the transaction list's 128, the select column's clipped
header label, and both stay well under.

The fixes for what the second browser run found (ADR 0187 records the run)
brought the figure to 2,415,739 bytes, 343 more than the 2,415,396 above, all
of it JavaScript; the stylesheet did not move. No chunk was cut or added, and
each of the 63 initial files holds the same inputs as one of the
2,415,396-byte build's 63, but for `main`, which also holds
`dialog.config.ts`, new with the fixes. Their growth, measured the same way
against the stats of the 2,415,396-byte build, not of `26.11.181`'s:
`dialog-header.component.ts` took 270 bytes (1,791 to 2,061). So that a
dialog drawn with the shared header is named by its title alone, the header's
row is a `div` that holds the title's `h2` and the close button side by side,
where the `h2` was the row and held the button, and the row draws the 40px strut
Material gives a dialog title, which the title no longer draws; the header's
own initial chunk took 261 on disk (1,777 to 2,038). `dialog.config.ts`
brought 180: `provideAppDialogs()`, the app's dialog options spread over
`new MatDialogConfig()`, so every dialog keeps Material's other defaults, its
`dialog` role among them. `app.config.ts` gave back 153 (2,958 to 2,805), the
inline options it held, and `chart.js`, unedited, 9; all three are in `main`,
which took 35 on disk. The chunk that holds Material's dialog took 7 on disk
for one more export, `MatDialogConfig`, which `main` now imports from it.
`transaction-display.utils.ts` took 49 (113 to 162): `isUntitled`, which the
delete and stop-sharing confirms read to pick a sentence of their own, with
no quotes, for a transaction with no description; its chunk took 46 (78 to
124). Twenty other inputs moved by 1 to 4 bytes, 12 more between them, and
none was edited: the minifier renaming around the changed modules. On disk,
the chunk that holds `ai-import.service.ts` gave back 8 and two other initial
files took a byte each. Summed over the 63 initial outputs the inputs come to
2,886,304 bytes (2,885,955 at the 2,415,396-byte build), 349 more, against
343 on disk, a difference of 6 bytes between the two measures that is not
attributed. The rest of the fixes are in lazy chunks: the filter panel's
suggestions and save-search box, the transaction list's confirms, the upload
area's removes, the budget dialog's row, the tab strip's reveal and the
review card's keep-date and currency-offer tooltips. Among the lazy chunks,
`import-focus.ts`, which the filter panel then imported too, moved out of the
import wizard's chunk into a small one it shared with
`country-options.utils.ts`; it has since become
`shared/utils/focus-when-rendered.ts`, an initial chunk of its own (above).
The confirms' new sentences are in the catalogs, which are fetched at
runtime. In the same stats, the component stylesheets
the fixes touched stay well under the `anyComponentStyle` warning: the dialog
header's took 164 bytes (425 to 589), the filter panel's 42 (5,425 to 5,467)
and the budget dialog's 20 (663 to 683). A component's styles ship inside its
chunk, each selector scoped to the component by a 19-byte attribute, so the
dialog header's 164 and 57 more for its three new selectors are part of the
270 that `dialog-header.component.ts` took above.

The fixes for what the third browser run and a reading of the whole branch
found (ADR 0187 records both) brought the figure to 2,416,258 bytes, 519
more than the 2,415,739 above, all of it JavaScript; the stylesheet did not
move. No chunk was cut or added, and each of the 63 initial files holds the
same inputs as one of the 2,415,739-byte build's 63, but for `main`, which
then also held `focus.utils.ts`, new with the fixes. Their growth, measured the
same way against the stats of the 2,415,739-byte build: `dialog.config.ts`
took 278 bytes (180 to 458): `provideAppDialogs()` now provides, beside the
options, one rule for where focus goes when a dialog closes,
`returnFocusPastTheMenu`, by which a dialog a menu's entry opened gives
focus back to the menu's button if focus has fallen to the page.
`focus.utils.ts` brought 136: `focusDropped`, the one test of whether focus
has fallen to the page, which that rule reads. It moved there out of the
household page's focus helpers, which load with that page, and the
transactions page and the transaction list read it too. Both files were in
`main`, which took 347 on disk; `focus.utils.ts` has since moved into the
shared focus hand-off's own initial chunk (*The budget*, above). `transaction-display.utils.ts` took 95 (162
to 257): `quotedTransactionName`, which the list's note and receipt buttons
and the receipt manager's image controls read, puts a description in the
reader's own quotation marks (`common.quotedName`: none in en and ja, 「」 in
tc) and leaves an untitled transaction's stand-in bare, since in quotes it
would read as its name; its chunk took 82 (124 to 206).
`import-review.utils.ts` took 82 (6,051 to 6,133): `joinSentences` keeps a
lead's own question mark and adds only what follows the stop in the
catalog's separator, a space in en and nothing in ja and tc, so the review
card's keep-date and currency-offer buttons open their names with the words
their chips show; its chunk took 77 (5,293 to 5,370). Eighteen other inputs
moved by 1 to 4 bytes, 11 more between them, and none was edited: the
minifier renaming around the changed modules. On disk, the chunk that holds
Angular's core took 9 and the one that holds `ai-import.service.ts` 8, the
receipt viewer's initial chunk gave back 6, and two other initial files took
a byte each. Summed over the 63 initial outputs the inputs come to 2,886,906
bytes (2,886,304 at the 2,415,739-byte build), 602 more, against 519 on
disk, a difference of 83 bytes between the two measures that is not
attributed. The rest of the fixes are in lazy chunks: the household
overview's goal button; the note and share dialogs' stand-in, which now
follows a language switch; Save search's open state and the rings round the
filter panel's two text boxes; the review card's names; and the guard in
`import-focus.ts` that keeps a held Enter or Space from pressing what the
filter panel, the upload area and the review card hand focus to, which now
lives in `focus-when-rendered.ts` and guards the hand-offs of all thirteen
of its callers. The catalogs, which gained `common.quotedName`, lost two
keys the review card no
longer reads and in tc lost the quotation marks round a description, are
fetched at runtime. The filter panel's stylesheet, which took the rings,
raised no `anyComponentStyle` warning. The changes to `icon-labels:check`,
`opacity:check` and `i18n:check` are scripts that CI runs, and ship nothing.

The warning went up, to 2.415 MB, when the work of #515, #516 and #518
([ADR 0186](ADR/0186-a-date-stops-at-a-currency-sign-and-a-line-break-a-total-read-past-an-aside-or-under-a-count-is-flagged-and-a-shared-file-lands-in-the-upload-area.md):
a date that stops at a currency sign and a line break, a total read past an
aside or under a count flagged, a shared file that lands in the upload area or
is told there with the reason the share gate refused it, a file's size in the
reader's language, and the device's flags on an amount or a date naming the
scan) put the initial bundle 3,488 bytes over the 2.411 MB it stood at; it
moved to the whole kilobyte above the figure and no more, which left 512
bytes of headroom (2,415,000 less 2,414,488). That work grew the initial
JavaScript by 3,844 bytes and left the stylesheet alone. No chunk was cut or
added, and no input moved from one chunk to another: each of the 62 initial
files holds the same inputs as one of the base's 62. The base is the figure
this page recorded: a clean build of `c3708366`, the merge of #519, reads
2,410,644 to the byte.

That work's growth, measured the same way against the stats of that base
(summed over the initial outputs and matched by input path):
`receipt-text-parser.ts` took 3,073 bytes (6,266 to 9,339). A date's
separator stops at a currency sign and a line break, and a date whose year
comes last never starts inside a figure, nor at a figure its sign is glued
to (`BEFORE_DATE`); a figure is money
where a sign or the receipt's code touches it, or where it has cents or
grouping, and a bare whole number beside money is a count, a size or a code,
the two halves of a time neither; a larger count beside money that might have
been the total, a word after it past marks or a percent figure (`%` or `％`),
grades the reading 0.6, `'count'`; and a figure in parentheses
that also hold a letter is an aside, passed for the total at 0.75× its tier,
`'aside'`, fullwidth parentheses and one the next line closes included.
`native-receipt.service.ts` took 287 (3,696 to 3,983): the model lane's
grades for a total a rule picked or moved, which an agreement leaves at the
parser's grade and a disagreement disputes at 0.5 where the parser read its
figure beside a currency mark. The two share an initial chunk with
`ai-strategy.service.ts`, and that chunk took 2,693 bytes on disk (19,850 to
22,543). `locale-format.service.ts` took 747 (2,720 to 3,467):
`formatFileSize` and the Intl unit formatters it keeps, a file's size in the
reader's language, in Intl's own short units from kB up and in the catalog's
byte step below. Only the dropzone and Import History call it, and both are
lazy, but the service is eager, so the method ships in the service's own
initial chunk, which took 593 (2,208 to 2,801).
`transaction-form.component.ts` took 108 (68,723 to 68,831) and its
stylesheet nothing: `scanReadOnDevice`, set from the scan's `source`, so a
doubted amount or date the device read names the scan
(`import.verifyAmountOnDevice`, `import.verifyDateOnDevice`) where it quoted
a percentage no model reported. The choice between the two sentences is
`fieldDoubtSentence`, which the review card reads too:
`import-review.utils.ts` took 228 for it (5,795 to 6,023), and that module's
own initial chunk 208 (5,062 to 5,270). `ai-import.service.ts` took 52
(28,407 to 28,459), the `readOnDevice` mark the converter sets, which the
review card's amount flag reads the same way; its chunk took 39. `share-intake.service.ts`
took 258 (2,677 to 2,935): `shareRefusal`, which replaces `isAcceptedShare`
and says why it turns a file away (too large, a backup, a type the import
does not take, or empty), and `consumeAll()`, which hands back the refused
files with their reasons beside the accepted ones. The form and the share
gate are in `main`, which took 321 on disk. Thirty-five other inputs moved
by 1 to 18 bytes, 43 more between them (66 more and 23 less), and none was
edited past a comment: the largest, `ai-strategy.service.ts` (18) and
`share-stash.store.ts` (10), are the minifier renaming around the changed
modules. On disk, seventeen other initial files moved by 1 to 15 bytes, 10
less between them, against 3,854 for the five chunks named here.
The rest of this work is in lazy chunks: the dropzone, which takes a shared
file in or says why one was refused, the import wizard, which hands it over,
the preview table and Import History. The translation catalogs, which carry
the new sentences, are fetched at runtime and are in no chunk. Summed over
the 62 initial outputs the inputs come to 2,884,980 bytes (2,880,184 at the
base), 4,796 more, against 2,414,488 (2,410,644) on disk and 3,844 more, a
difference of 952 bytes between the two measures that is not attributed.

That figure, 2,414,488 bytes (JavaScript 2,383,292, stylesheet 31,196, in 62
initial files), was measured from a clean production build of `26.11.181` on
2026-11-01, as `26.10.181` read on 2026-10-31 after the whole-branch review's
fixes. Before them `26.10.181` read 2,414,407, and that tree at `26.10.180`
2,414,409: the version is the same length, but at `26.10.181` the builder
names two lazy chunks one character shorter than at `26.10.180` (jsPDF's,
which the export service loads, and the Anthropic SDK's, which the Claude
provider loads), and each initial chunk whose `import()` names one is a byte
shorter. No code moved. The fixes gave both chunks their `26.10.180` names
back, so no figure below moved for the version.

The `anyComponentStyle` budget stays at 12 kB for the warning and 16 kB for the
error. The two largest component stylesheets are the import wizard's (10,892
bytes) and the preview table's (10,736), so they sit 1,108 and 1,264 bytes
under the warning. The wizard's took 94 (from 10,798): below 600px it clips
the step labels in place, where `display: none` left four tabs with no name.
The preview table's scss was not edited. The dropzone's took 739 (6,258 to
6,997), its rows laid out for a narrow list and its controls at full strength
at rest, and sits well under. The category chip's gave back 11 (1,315 to
1,304), its caret no longer faded at rest.

The warning went up, to 2.411 MB, when the work of #464
([ADR 0185](ADR/0185-a-refund-is-asked-about-at-every-door-and-a-category-follows-its-rows-side-there-and-back.md):
the cloud readers asked whether the money came back, a category that follows
its row's side in the form and on the review card, the parser's misses, and the
type grade reaching the import's record and the analytics) put the initial
bundle 3,644 bytes over the 2.407 MB it stood at; it moved to the whole
kilobyte above the figure and no more, which left 356 bytes of headroom
(2,411,000 less 2,410,644, measured on 2026-10-27). That work grew the initial
JavaScript by 3,729 bytes and left the stylesheet alone. No chunk was cut or
added: the 62 initial files were the base's 62. All of it landed in initial
chunks, but not all of it was code the first screen runs.

That work's base was not the figure this page had recorded. `f2b3d2c4`, the
merge of #509, built at 2,406,915 bytes where this page had said 2,406,497, so
418 bytes had gone in unrecorded. They were #509's
([ADR 0184](ADR/0184-the-lock-fails-closed-while-the-profile-is-unknown.md)),
which had moved the figure without a re-measure: a build of the merge before
it, `4da72b6c`, read 2,406,497 to the byte. Measured per input from the
build's own stats, `app-lock.service.ts` took 506 bytes (4,163 to 4,669), the
lock a profile that could not be read keeps and the stand-down that waits for
the profile to settle. Six inputs around it came to 24 less between them
(`app-lock.utils.ts` 9, `biometric-auth.service.ts` 8, `pin-hash.utils.ts` 6 and
three moves of one byte), which was the minifier renaming around the changed
module. The inputs came to 482 more and the output total to 418, a difference of
64 bytes between the two measures that was not attributed. The figure was 85
bytes under the 2.407 MB warning there, so the warning did not move for it.

That work's growth, measured the same way against the stats of that base
(summed over the initial outputs and matched by input path, since the output
names and their hashes change between builds):
`transaction-form.component.ts` took 2,185 bytes, initial because
`quick-add.service.ts` imports the form, 56 of them its stylesheet, which the
component carries (7,473 to 7,529). The type flag takes the checked segment's
icon, where it sat beside the toggle, and each segment's name leads with the
flag's sentence; a type change says aloud when it clears the category and keeps
that category to give back on the way back; the scan's reading, which the type
change drops from the form, is held for the save to report as `receipt_confirm`;
and the flags on the amount and the date take focus from the keyboard.
`receipt.prompts.ts` took 478 (13,892 to 14,370): the receipt prompts ask
whether the money came back, in the same words for the three providers, and put
`type` in the skeleton of the envelope they ask for. `import-review.utils.ts`
took 441 (5,354 to 5,795): `readerFlaggedType`, `answerTypeFlag` and
`countTypeAnswers`, which keep the side a reader flagged through a flip and
count the answers, and the category a flip or a merge holds to its row's side.
`receipt-extraction.utils.ts` took 433 (1,696 to 2,129): `readTransactionType`,
which reads income only when a model says exactly that, `modelTypeGrade` with
the grade it gives an income, and `extractedFieldConfidence`, now the one place
a row's amount and date grades are built. That helper is why two services came
out smaller: `ai-import.service.ts` 301 less (28,708 to 28,407) and
`ai-strategy.service.ts` 161 less (11,465 to 11,304) each built the object by
hand, twice in the first and once in the second, and each gained something
besides, the type counts the import's record carries in the first and the type
the receipt mapper passes on in the second, which it had filed as an expense.
The report took 592 bytes between three inputs: `analytics-events.json` 289
(1,991 to 2,280; the taxonomy is a typed object in `analytics-events.ts` since
#554), the `receipt_confirm` entry and its four parameters;
`receipt-attempt.service.ts` 227, `buildReceiptConfirmPayload`, the payload the
camera, the wizard and the form all build; and `analytics.service.ts` 76,
`trackReceiptConfirm`. `receipt-consolidation.ts` took 155, the type grade a
consolidated receipt's row carries on every multi-photo path;
`category.service.ts` 115, `categoriesOrDefaults`, the catalogue a receipt read
before the account's categories load is filed against, which
`cloud-llm-provider.base.ts` and
`offline-queue-processor.service.ts` (12) now ask for; `receipt-text-parser.ts`
103, a minus glued to a CJK label, a parenthesis or an equals sign marking a
refund's total; `cloud-llm-provider.base.ts` 83 and `native-receipt.service.ts`
77, the strict reading of a model's type answer, the refund a cloud reader finds
on one photo filed as income and asked about, and a negative on a total the
model did not read flagging its purchase; `gemini.service.ts` 14, the same
strict reading and the direction of its one-row summary. `import-history.model.ts`
took 47 (12 to 59), `gradeNeedsVerification`, the one rule that says whether a
grade sends its field to review, which the form and `import-dto.utils.ts` (10
less) read where each compared the threshold; the model's other additions are
types and cost nothing, as do `ai-types.ts`, `llm-provider.interface.ts` and the
signature of `import-history.service.ts`, which did not move.
`duplicate-detection.service.ts` took 23: an exact match needs the same type, so
a purchase and its refund on one day are two transactions. One input gave some
back with no code of its own: `camera-capture.component.ts` came to 118 less
(24,026 to 23,908) because its stylesheet lost the `min-width` the dialog's
content kept from 768px up, wider than the content box the dialog gives it;
the stylesheet's own output came to 67 bytes smaller (4,433 to 4,366).
Fifty-four other inputs moved by 1 to 35 bytes, 6 more between them, and none
was edited: the largest, in the Firebase Analytics SDK's file, was the minifier
renaming around the changed modules. The edits to the import wizard, the
preview table (its marks, its merges, the category re-filed when the account's
categories arrive) and Import History's tiles were in lazy chunks. Summed over
the 62 initial outputs the inputs came to 2,880,184 bytes (2,876,010 at the
base), 4,174 more, against 2,410,644 (2,406,915) on disk and 3,729 more, a
difference of 445 bytes between the two measures that was not attributed.

The warning came down to 2.407 MB after the work of #500 and #441 (a date picker,
an amount and a name that read in the account's language and date format, and
a tap on the home-screen widget;
[ADR 0182](ADR/0182-a-control-reads-in-the-accounts-language-and-date-format-and-nothing-re-provides-materials-adapter-or-words.md)
and
[ADR 0183](ADR/0183-the-widget-reaches-the-lock-screen-opens-the-dashboard-names-itself-in-the-devices-language-and-follows-the-accounts-language-currency-and-hidden-cards.md))
took the initial bundle 4,959 bytes under the 2,411,435 it stood at, to
2,406,476. All of it is JavaScript, from 2,380,239 to 2,375,280; the stylesheet
did not move. The figure had been over the 2.412 MB warning along the way, at 2,412,862
bytes with the adapter in and at 2,414,244 with the calendar's labels, and the
work still put code in the initial files. Measured per input from the build's
own stats, against a rebuild of the work's base, `563c3eeb` (2,411,435 bytes in
60 files there, the recorded figure to the byte), `src/app` grew by 6,070 bytes
and the libraries gave back 13,242.

`app-datepicker-intl.ts` (1,483 bytes), `app-date-adapter.ts` (990) and
`datepicker.config.ts` (126) are new to the initial files, 2,599 bytes between
them: the calendar's words, the adapter that shows and reads a date in the
account's format and language, and the one provider function `app.config.ts`
now calls where it called `provideNativeDateAdapter()`, which is why they are
initial at all (`app.config.ts` itself took 19). The stepper's words are not
among them: the import wizard provides them, so Material's stepper stays in the
wizard's lazy chunk. A typed date took 1,434: `parseTypedDate` and its
patterns in `transaction-date.utils.ts` (586), the table of the three fixed
formats with the order each reads, the preference and `parseDate` in
`date-format.service.ts` (422), and `fieldOrder`, read once per locale from the
date formatter's own parts, in `locale-format.service.ts` (426). The
transaction form, initial because `quick-add.service.ts` imports it, took 322:
the message its date field shows for a typed text that does not parse, and the
three standalone picker directives it imports where it imported two modules.
The header's name took 623: `person-name.utils.ts` is a new module in the
initial files, 406 bytes, and `header.component.ts` took 217 for the name it
shows in the account's language. The widget took 382:
`widget-snapshot.service.ts` 254 (the cards a reader hid, left out of the
snapshot and named in it, the read of the translation catalog's version, and
the return when no one is signed in), `widget-snapshot.plugin.ts` 92 for the
token's `addListener`, which the adapter the factory hands out on a device now
forwards beside `write`, and `widget-snapshot.model.ts` 36, which became
initial. The tap's own code, `NotificationTapService`, stays in its lazy chunk.
The lock took 226: `app-lock.service.ts` 179 for `relockTarget`, which keeps the
target of a navigation still under way across a relock, and
`notification-route.utils.ts` 47 for `widgetRoute`. `app-lock.service.ts` now
imports `safeAppRoute` from that module beside `reminder.service.ts`, and the
module was cut out of the chunk that held it into an initial chunk of its own,
387 bytes and a file more, the cut described below for
`category-display.utils.ts`. The bottom bar took 97: `nav-items.ts` 47 and
`bottom-nav.component.ts` 50, for the shorter label a destination may read
there. Fifty-seven other `src/app` inputs moved by 1 to 93 bytes, 368 between
them, and only one of them, `auth.service.ts` (4 fewer), was edited:
`ai-search-dialog.component.ts` (+93), `login.component.ts` (+59) and
`command-palette.component.ts` (+57) head the list, which is the minifier
renaming around the changed modules.

The libraries gave back more than that. `@angular/common`'s
`_common_module-chunk.mjs`, 11,605 bytes of the initial files in the base build,
holds 1,764: nine reports components imported Angular's `CurrencyPipe` for their
amounts, each reads `LocaleCurrencyPipe` now, which formats through
`CurrencyService`, and the pipe's code, which the base build held in an initial
chunk, is in no chunk of this one. That is 9,841 bytes, 9,802 with the
package's smaller moves. `@angular/core`'s `_debug_node-chunk.mjs` came to 2,554
bytes less (141,014 to 138,460); the stats name the input and not the symbols,
and which removal took them out is not isolated. Material and the CDK came to
755 bytes less between them (875 with these seven; the two packages' smaller
moves give back 120): `datepicker.mjs` 708 and Material's `core.mjs` 363
less, the two files that declare the dropped `MatDatepickerModule`,
`MatNativeDateModule` and `provideNativeDateAdapter()` (the adapter's own base
class, `NativeDateAdapter`, stays), and `_pseudo-checkbox-chunk.mjs` 421 and
`select.mjs` 248 less, against `_option-chunk.mjs` 410, the CDK's
`_selection-model-chunk.mjs` 249 and `list.mjs` 206 more, which no edit has been
traced to. The chunks around them changed shape. The datepicker chunk no longer
carries Material's `core.mjs`; `select.mjs`, the option chunk and the option
module share an output file of 38,410 bytes, where `select.mjs` had one of its
own and the option chunk another, and the pseudo-checkbox (an output file of
4,594 bytes) and the CDK's selection model (3,355), which the option chunk held,
came out into files of their own. With the 387-byte output file above, that is
the two initial files more (62 where there were 60). The per-input figures in
this account are the build stats' `bytesInOutput`. They compare one input across
the two builds, and they do not add up to the output total: summed over the 62
initial outputs they come to 2,875,511 bytes (2,882,683 in the base build),
against 2,406,476 (2,411,435) on disk, and the 387-byte file holds an input of
458. The inputs came to 7,172 bytes less between the builds and the output
total to 4,959 less, a difference of 2,213 bytes between the two measures that
is not attributed. After that measure, the bump to 26.10.178 took a byte off
(2,406,475), and the fixes of the whole-branch review brought the figure to
2,406,494, all of it JavaScript. `widget-snapshot.service.ts` took 16 bytes for
the month of the window the figures were summed over, which `monthKey` now
reads instead of the clock, and `transaction-date.utils.ts` took 4 for `・` and
`ー`, the Japanese keyboard's slash and hyphen, as separators. Four other
initial inputs moved by one or two bytes each, a byte less between them, which
is the minifier renaming around the changed modules. A last fix added `。`,
the same keyboard's full stop, as a separator: 3 bytes in
`transaction-date.utils.ts` against a build without it, to 2,406,497
(2,375,301 of JavaScript). The currency pipe's unsigned zero, the dashboard,
the household members page and the reports' best month are in lazy chunks.
The figure sits under the 2.407 MB warning.

The warning went up again, to 2.411 MB, when the work of #495 and #497 put the
initial bundle 1,738 bytes over the 2.409 MB it stood at; it moved to the whole
kilobyte above the figure and no more. That work grew the initial JavaScript by
1,744 bytes (from 2,378,042) and left the stylesheet alone. All of it lands in
initial chunks, but not all of it is code the first screen runs. Measured per
input from the build's own stats, against a rebuild of the work's base,
`b8d400ac` (2,408,989 bytes there, five fewer than the 2,408,994 recorded when
the work began; nobody has explained the five): `ai-strategy.service.ts` took
939 bytes. A key saved in settings is now a bring-up of its own that a waiting
caller joins (`applyProviderKey`, and the attempt that comes up behind a save
still out for its account), the readiness wait reads the keys once more when
its bring-up's own read failed, and the bring-up answers with that outcome; the
setter nothing called went out. `cloud-llm-provider.service.ts` took 375: the
bring-up guard, the generation a bring-up takes on entry and a reset bumps with
its checks after each await, the outcome that names a failed key read, and the
clear a removed Gemini key, or a model switch with no stored key, now makes.
`gemini.service.ts` took 194, `cloud-llm-provider.base.ts` 130, and
`openai.service.ts` and `claude.service.ts` 110 each, for the arm guard that
stops a provider arm still loading its SDK from applying after a later
reinitialize or a clear (the arm counter and its two methods in the base, a
check after the SDK load and another in the failure branch of each service) and,
in Gemini, for the seam through which it now loads its SDK.
`provider-key.service.ts` took 127: the three checks that the signed-in account
is still the one a read or a write started for, before its keys or its failure
flag are touched. `export.service.ts` itself came to 6 bytes less, but its use
of `categoryNameOrUnknown` gave
`category-display.utils.ts` a second initial importer, so the module was cut out
of the entry chunk into an initial chunk of its own, 132 bytes and the sixtieth
initial file, and the cut costs the export and import lines around it: the
entry chunk fell 90 bytes while the new chunk took 132 and the exporter's
chunk, which it is imported into, 33. The prompt modules that share a chunk
with the providers, and the receipt parser and native receipt service beside
`ai-strategy.service.ts`, moved by one to thirteen bytes each, which is the
minifier renaming around the changed modules. Twelve chunks whose source did not
change moved by one byte each, the new content hashes leaving a chunk file name
they import with a ninth character, as a version bump does (below). The work's
edits to the AI settings page, the transaction filters, the dashboard chart, the
reports, the recurring tab, the import wizard's category suggestions and the
insight cards are in lazy chunks. After that measure (2,410,738 bytes), the four
fixes the work's first browser run made, and the bump to 26.10.177, brought the
figure to 2,410,890. The stylesheet took 156 bytes, the one rule that gives a
floated select label Material's own floated cap; four initial chunks came out
a byte smaller each, for the names their new content hashes import; the other
three fixes, Sync Now's double press, the data page's category catalog and the
compact filter field's resting label, are in lazy chunks. The bump alone moved
nothing: the figure was 2,410,890 before it and after. The second browser
run's fixes then brought it to 2,410,982. The stylesheet took 88 bytes more,
the one rule that lets a Material text-label button grow with a wrapped label
(its `min-height`, its block padding and its line height); the filter grid's
tracks, the preview's date and row, the desktop table's date and the button
rows of `/data` and `/ai` are in lazy chunks; and three initial chunks came
out four bytes heavier between them, for the names their new content hashes
import. The fixes of the whole-branch review then brought it to 2,411,095,
95 bytes over 2.411 MB, so the warning moved once more, to the whole
kilobyte above, 2.412 MB. The chunk that carries `ai-strategy.service.ts`
took 115 bytes: a counter the strategy's signed-out branch bumps on every
run, which a key save, and an attempt queued behind one, is tied to, so
neither brings anything up in a session after the one it started in, and
the outcome a refused save keeps from the bring-up it waited for. Two other
initial chunks came out a byte smaller each, for the names the minifier
gave. The stylesheet did not move, its button rule gaining only a comment;
the busy spinners of the budget dialog and the import wizard and the AI
page's refused clear are in lazy chunks. The review's second pass then
brought it to 2,411,435, 565 bytes under 2.412 MB. The same chunk took 336
bytes more: the hold a key save keeps on a wait, which the account's
leaving releases, and the account an attempt queued behind a save checks
besides the counter. The AI import service's chunk came out 4 bytes
heavier, though nothing in it changed; the AI page's refused typed save is
in a lazy chunk.

The warning before it had gone up, to 2.409 MB, when the work of #490 and #468
put the initial bundle 843 bytes over the 2.408 MB it stood at; it moved to the
whole kilobyte above the figure and no more. That work grew the initial
JavaScript by 1,004 bytes (from 2,376,948) and left the stylesheet alone. All of it lands in
initial chunks, but not all of it is code the first screen runs. Measured per input from the build's
own stats, against the same figures at `697c13ab`: `ai-strategy.service.ts`
took 424 bytes, the wait a queued scan makes for its account's providers to be
up (the memoised bring-up, and the loop that follows a newer one when the
account or the connection changes during the wait). `nl-search.service.ts`, in
the entry chunk because the header reaches the AI search dialog, took 268: a
search or a Refresh reads the category catalog once when the signal is still
empty, and threads that one list through the scope, the names and the roll-up.
`recurring.service.ts` took 206: a rule's day, weekday and month are held to
their ranges wherever the interval already was. `ai-import.service.ts` took
145: a refusal before the import's record opened is told apart from one after
it. `offline-queue-processor.service.ts` took 106: the drain asks the strategy
whether the providers are up, and puts the entry back without spending a retry
when they are not. `ai-models.ts` took 58, for the Claude Sonnet 5.5 entry; its
dated source lines are comments and cost nothing. The import wizard's handling
of both refusals, and the recurring dialog's repair of a day out of range, are
in lazy chunks. The other inputs moved by one to three bytes each, which is the
minifier renaming around the changed modules. The final build adds 152 bytes to
those figures. Sixty are JavaScript in the transaction form's chunk, which is
initial because `quick-add.service.ts` imports the form, where the commit
"fix(ui): a select's empty option shows its own label" lets the period and goal
selects show their *None* option. Sixty-one are stylesheet, from the home-screen
bottom bar's rules in `styles.scss`, which #494 merged into main while this work
was open. The commit "fix(ui): a category the catalog cannot name reads Unknown
in the reader's language", as first committed, came to 18 bytes less with the
renames around it as measured (2,408,965 to 2,408,947), and 17 less against
the 2,408,964 recorded before it; nobody has explained the one byte between the
two baselines. The answer card and the AI search dialog, both in the entry
chunk, shared one copy of the name rule where each had kept its own. The branch
review's fixes after it added 48 bytes of JavaScript, all of it in initial
chunks: the rule moved into core, into a module of its own in the entry chunk,
`core/utils/category-display.utils.ts`, reading `common.unknownCategory`, a
longer key than the one it read before, and the search counting its AI use
only after its catalog reads. The import wizard's and Import
History's fixes, and `CategoryHelperService` and the insight chips, which read
the moved rule, are in lazy chunks.

The warning went back up, to 2.408 MB, when the work of #486, #487 and #488
put the initial bundle 647 bytes over the 2.407 MB it had been lowered to; it
moved to the whole kilobyte above the figure and no more. That work grew the
initial JavaScript by 1,036 bytes (from 2,375,720) and left the stylesheet
alone. All of it lands in initial chunks, but not all of it is code the first
screen runs. `recurring.service.ts` took 502 bytes: the per-rule salt, with the draw that gives a rule one and the
shape check on one a restore hands back, and the lookup a stalled rule makes,
before it posts, for the occurrence its walk is stuck on. `opaque-id.utils.ts`
took 139 (331 to 470): the 128-bit seed generator and its check, which
`recurring.service.ts` and the offline queue now both import instead of the
queue drawing its own. `ai-import.service.ts` shares its initial chunk with
`receipt-attempt.service.ts`, and the chunk took 428: a whole-import failure
now keeps the code it was refused with, and the attempt classifier reads
whether a provider is set (a key check and the two services it injects) before
it files a drain's cloud failure as a network one. `import-review.utils.ts`
took 236 (to 4,681): the reader of a failure's family and its two key tables.
Only the lazy import wizard and Import History call them; they are initial only
because the module's other exports have eager importers (`ai-import.service.ts`,
`duplicate-detection.service.ts`, `receipt-attachment.utils.ts`, the transaction
form). The chunk of `rag-context.service.ts` took 124: the cent-rounded, id-tied
category changes and the id-tied anomaly order of `spending-insight.utils.ts`.
One chunk is new. `errorCode` gained an eager importer, `ai-import.service.ts`,
beside the lazy ones it already had, so `firebase-error.utils.ts` is cut out of
the chunk that held it into an initial chunk of its own, 121 bytes, which also
carries `isRefused`, read only by the lazy household and ledger-share code, the
cut described below for `import-review.utils.ts` and `ai-error.utils.ts`. Two
removals gave some back. The queue drain reads each entry once now:
`offline-queue.service.ts` lost `getQueuedImage`, `getQueuedImageAsFile` and its
private seed draw for the one `queuedImageFile`, which took 315 bytes off the
chunk it shares with the `idb` wrapper, and the processor in the entry chunk
lost two of its three reads and a branch, 199 bytes net. The final build adds
192 bytes to those figures: 118 in the entry chunk, where the commit "fix(ui): the
search history and the search dialog load the category catalog" put the
catalog's subscription (the AI search dialog subscribes it, and the header
reaches the dialog), 72 more there, where the queue drain now waits for the
account's key read before it opens its attempt, so a drain with no key set is
filed as no provider after a cold offline start too, and one byte each in two
lazy-imported initial chunks, which the bump to 26.10.173 renamed through the
lengths of their content hashes, as the bump to 26.10.172 did (below).

The warning had come down from 2.472 MB to 2.408 MB when the
deprecated animations runtime went out: `provideAnimations()`, the
`@angular/platform-browser/animations` wrapper it pulled in and the
`@angular/animations` package behind it were 64,539 bytes of the initial
JavaScript, from 2,471,499 bytes before. The budget gave back 64 kB of that,
rounded down to the whole kilobyte, so the rest is headroom. Material and the
CDK animate with CSS and need none of it, and the specs turn motion off with
`provideNoMotion()` instead.

It came down once more, to 2.407 MB, when the removals of #437 took 1,075
bytes net off the 2,406,960 bytes the animations runtime's removal had left
([ADR 0170](ADR/0170-the-animations-runtime-the-unregistered-worker-and-nine-dead-items-come-out.md)).
The removals were larger than that and some of what came in beside them is
eager: out went the background-sync seam nothing answers (in `PwaService` and
the offline queue), the monthly totals and the category getter of
`TransactionService` that nothing called, and the position, row-number and
free-text fields the import carried and nothing read. In came the shared
category fold, which `cloud-llm-provider.base` now imports from
`transaction-aggregation.utils` (a 2,593-byte initial chunk of its own), and
the opaque row-id helper that `recurring.service` and the offline queue reach
at startup (331 bytes).

That lowering ran ahead of the final figure. It was set when the drop was
1,075 bytes, and the branch's later code took some of it back: the net saving
since the animations runtime's removal is 349 bytes (2,406,960 less
2,406,611), less than the kilobyte the warning was lowered by. Two of the
later additions are pure split points of modules the initial graph already
held. The import history, a lazy chunk, came to import `importFailureKey` from
`import-review.utils.ts` for its error lines, and `parseAIError` with its
codes from `ai-error.utils.ts` to read the classifier's own sentences. A
module with a second, lazy importer is cut out of the chunk that held it into
one of its own, and the cut costs the export and import lines around it.
`import-review.utils.ts` is now a shared initial chunk of 4,445 bytes (+347)
and `ai-error.utils.ts` one of 3,078 bytes (+189). The last addition is not a
split. The offline queue card's count is taken again whenever the signed-in
account changes, so `OfflineQueueService`, an initial service, gained an
effect on the account, a `catch` for the recount's read and the release of
its handle on destroy: +192 bytes (2,406,419 to 2,406,611), 100 of them the
effect and 92 the `catch` and the release.

The warning then stood at 2.407 MB, the whole kilobyte above the final build's
2,406,497 bytes: 503 bytes of headroom (2,407,000 less 2,406,497), about the
501 bytes the main branch had under the 2.472 MB warning at `8a6e2c9a`
(2,471,499 bytes). `about.component.ts` and
`feedback.service.ts` import `package.json` whole, but a version string of the
same length adds nothing of its own. The bump from 26.10.171 to 26.10.172 moved
the total from 2,406,421 to 2,406,419 bytes all the same, and all of it in the
entry chunk: the new content hashes left two fewer of the chunk file names it
imports with a ninth character. So a bump can still move the figure by a byte
or two.

The warning had stood at 2.45 MB until household sharing (#465) put the
initial bundle 12.85 kB over it, and moved by that much and no more. It then
moved, from 2.47 MB to 2.472 MB, when the theme, dashboard and
notification work of #436, #440, #442, #446 and #461 put it 1,499 bytes
over. That work grew the initial JavaScript by 5.9 kB and shrank the
stylesheet by 0.9 kB: the theme aliases came in and the palette ramp and
every palette utility went out. The JavaScript is what the first screen now
reaches without a route change: the `categoryGlyph` pipe the eagerly loaded
transaction form uses, `AuthService`'s field-level preference writes and
the re-read every writer merges through, the routes reminders carry and
the arming of the tap service (from an idle task on the web, at once in
the iOS app; the service itself is a dynamic import; since #554 a listener
in the first load also hears a tap that comes before the idle task, and its
message reader is initial, [ADR 0206](ADR/0206-a-categorizers-answer-names-the-ai-an-edit-takes-its-doubt-with-it-a-reminder-pending-this-morning-follows-the-language-the-taxonomy-is-typed-and-the-single-key-shortcuts-can-be-turned-off.md#a-tap-heard-before-the-app-is-idle-lands)), the weekly recap's fold that the reminder sweep's nudge gate runs
(`ReminderService` is built at startup), the `?` shortcut and the palette's
inline Shortcuts section, the header's palette button and its one-time
hint, and the install prompt `PwaService` now holds.

The earlier move's space is code the first screen reaches without a route
change:
`FirestoreService`'s batch commit and server aggregate, the Firestore SDK's
`arrayUnion`/`arrayRemove` in the shared chunk, the transaction service's
follow-up that carries a shared row's edit to its copies, and the
transaction form's *Shared with* chips, which QuickAdd loads eagerly. The
service that shares and sweeps is reached by dynamic import, and the ones that
fold household figures load with the household page's own route, so neither
is in it. To re-measure after a change that could move it:

```bash
rm -rf dist && npm run build:analyze
```

Read the `Initial total` line it prints last: the exact bytes, and the
JavaScript and the stylesheet apart. The build's own chunk table rounds each
file to 0.01 kB and the total to 0.01 MB, which is too coarse when the
headroom is under a kilobyte. A budget set from an incremental build is worse
than no budget, hence the `rm -rf`. If a deliberate change moves the number,
move the budget in the same commit and say what bought the space — a budget
quietly raised to fit the app stops being a gate, which is the state this one
was in before it was lowered.

## What fills the initial bundle

`npm run build:analyze` (`scripts/analyze-bundle.mjs`) runs the production
build with `--stats-json`, which makes the builder write
`dist/home-account/browser-stats.json`, the browser bundle's metafile, and
then reads that file. For every initial
output, largest first, it prints the ten inputs that put the most bytes into
it, and then the initial total. So when the figure moves, the line that
moved names the module, where before it meant reading the chunk table and
grepping `dist/` for a symbol, as the `jsPDF` check in ADR 0023 did.

"Initial" is the builder's own rule, mirrored from `@angular/build`: an
output that carries an entry point and is named `main`, `polyfills` or
`styles`, plus everything those reach through static imports, transitively.
A dynamic import is lazy however large its target, and a lazy chunk carries
an entry point too, so the entry point alone decides nothing. The total sums
every initial output's bytes, the stylesheet included, which is the sum the
initial budget is measured against. A metafile the script no longer
understands fails the run rather than printing a total over the wrong files.

Its `--self-test` checks that rule against an inline metafile and runs in
CI. It also reads the installed builder's source
(`node_modules/@angular/build/src/builders/application/execute-build.js`) for
the stats file's name, and fails where the builder no longer writes one of
that name: an earlier release called it `stats.json`, and the script failed
on every real run once the name had changed, with nothing in CI to say so.
The real run needs a production build, so it is local only
([ADR 0170](ADR/0170-the-animations-runtime-the-unregistered-worker-and-nine-dead-items-come-out.md)).

## Known gaps

- Nothing measures the initial bundle in CI beyond the budget. The budget
  catches growth past a threshold, not a steady creep beneath it, and
  `build:analyze` runs only when someone runs it.
- The warning stops nothing. A build over it completes, as the builds of
  the work of #542 to #546 and #555, and of #557, #554 and #558, did until
  the warning moved ([the budget](#the-budget)); only the 2.7 MB error fails
  one.
- The initial bundle stands 145,702 bytes over the warning, and the last
  12,109 of them were not read input by input ([the budget](#the-budget)).
  While it does, the build's warning is on every production build, so it
  cannot tell a new overrun from the old one: only the exact total can.
- `stylesheet:check` holds the global stylesheet, Tailwind's layer and
  `styles.scss`'s own rules, not everything the build ships: Material's
  own stylesheets and each component's are not read. The incidental
  utilities its record holds (`.blur`, `.filter`, `.static` and the rest)
  still ship bytes no template asks for (ADR 0205, ADR 0316). Three
  of the four `content` exclusions (`*.testing.ts`,
  `core/services/testing/**`, `test-main.ts`) still remove nothing today;
  the gate's fixture cases now pin each.
