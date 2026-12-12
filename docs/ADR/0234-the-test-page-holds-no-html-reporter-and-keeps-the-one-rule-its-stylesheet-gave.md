# 234. The test page holds no HTML reporter and keeps the one rule its stylesheet gave

**Status:** Accepted, implemented · **Date:** 2026-12-11 · **Issues:** #661

Reference documentation lives in [../testing.md](../testing.md),
[../accessibility.md](../accessibility.md) and
[../emulator-blind-spots.md](../emulator-blind-spots.md).

Every `ng test` reports through Karma's progress reporter alone. Jasmine's
HTML reporter no longer stands in the document the fixtures render in, so
the page stays the size it starts at however many specs have run. The one
rule the reporter's stylesheet gave the page outside its own box,
`body { overflow-y: scroll; }`, moves to a stylesheet of the test page's
own. A spec holds both, and a run that brings the reporter back fails it by
name.

Amends
[0194](0194-one-painted-contrast-helper-and-one-focus-hand-off-a-card-is-scored-part-by-part-and-no-page-skips-a-heading-level.md),
*What was rejected*: removing the reporter needs no Karma config of the
app's own, and it is removed.

## Context

The `Lint, Test & Build` job took 18 to 27 minutes, and its *Unit tests*
step 13 to 15 of them (run 48441520268: 843 s of 24.5 minutes, 800 s of it
for 13,109 specs). The step had grown faster than the suite:

| Run | Specs | Per spec on the runner |
|---|---|---|
| 23 October 2026 | 9,900 | 11 ms |
| 20 November 2026 | 11,167 | 19 ms |
| 28 November 2026 | 12,103 | 60 ms |
| 10 December 2026 | 13,109 | 60 ms |

Within one run the specs slowed from first to last.

`@angular/build`'s built-in Karma configuration (`getBuiltInKarmaConfig` in
`src/builders/karma/karma-config.js`) sets
`reporters: ['progress', 'kjhtml']`. `kjhtml`
(`karma-jasmine-html-reporter`) puts jasmine's `HtmlReporter` and
`jasmine.css` on the test page. Its `suppressAll` option, which the builder
sets, blanks the reporter's spec-complete and run-complete hooks on Karma's
side; the page keeps its report, and the reporter still prints every
browser log. The reporter is the first box in `<body>`, after the bundles'
script elements, TestBed appends every fixture after it, and it adds a node
for each spec that ends: read every 500 specs, the document held 877 nodes
after 500 and 13,377 after 13,000, one more per spec, and 367 at every
reading with the reporter off. Every style and layout pass over the page
reads that tree.

Measured on a laptop, `npm run test:ci`, 13,109 specs, with Chrome's own
counters read over the DevTools protocol:

| Run | Spec time | Layout | Style |
|---|---|---|---|
| As it was | 457 s | 68 s | 110 s |
| The page guard's scroll read off | 438 s | | |
| No coverage | 450 s | | |
| `--reporters=progress` | 98 s | 4 s | 8 s |

Two suspects were measured and let go. The page guard of
[0205](0205-a-page-guard-puts-the-page-back-between-specs-tailwinds-layer-is-held-to-a-record-the-date-run-fails-on-a-warning-the-stylesheet-gates-step-over-an-unquoted-url-and-an-axe-pass-that-skipped-a-rule-is-refused.md)
reads the page's scroll before each spec, which forces a layout, and it
landed in the week the cost per spec tripled; taking the read out saved 19 s
of 457. Coverage instrumentation saved 7 s.

0194 met the reporter as the thing that pushed a fixture out of the window,
and rejected removing it because that "needs a Karma config of the app's
own". The builder has a `reporters` option, in `angular.json` and on the
command line, and it sets Karma's list with the stock configuration.

## Decision

### The reporter list is set once, for every run

`angular.json`'s test options hold `"reporters": ["progress"]`. `npm test`,
`test:ci`, `test:dates`, the smoke scripts and `test:forced-colors` all run
the one `test` target, so none of them stands the reporter on the page.

The builder hands its list to Karma over a `--karma-config` file's own:
with `karma.forced-colors.conf.cjs` still listing `kjhtml`, a run through
it had no reporter on the page. That file's `reporters` line now reads as
`angular.json`'s does, so it says what a run gets, and its JSDoc names the
second difference from the built-in configuration.

`karma-jasmine-html-reporter` stays installed, and stays in the
forced-colours file's `plugins`. A run that wants the report asks for it:
`npx ng test --reporters=progress,kjhtml`.

### The body rule has a stylesheet of the test page's own

`jasmine.css` holds one rule outside `.jasmine_html-reporter`:
`body { overflow-y: scroll; }`. It makes body a scroll region to axe, and
three cases lean on that. Two set up the failure 0194 found, in which axe
files everything under such a body in body's grid and leaves a body pinned
above the viewport out of every grid: `axe.spec.ts`'s *refuses
color-contrast thrown on a page pinned above the viewport* and
`household-plan-dialog.testing.spec.ts`'s *refuses the sweep when the page
stays pinned above the viewport and color-contrast throws*. The third pins
nothing: `axe.spec.ts`, *below body's box*, *leaves words below body's box
unscored until their host stands on the page's fill*. Without the rule axe
scores those words, and the case fails with
`with no fill, passed or failed: Expected [ 'color-contrast' ] not to contain 'color-contrast'.`
So the blind spot `standOnThePage` works around is the rule's doing as much
as the short frame's. With the reporter off and no rule, the three fail and
the other 55 cases of the two files pass. With the rule back, all 58 pass,
untouched.

The rule lives in `src/app/core/services/testing/test-page.scss`, listed
after `src/styles.scss` in the test target's `styles`. The builder bundles
both into the one `styles.css` the page loads. The app's own targets do not
list it, so the app's body is as `styles.scss` leaves it.

It also keeps the page's width: with the rule the viewport always draws its
scrollbar, so a fixture is 748px wide in the 756px window whether or not
the page overflows, as it was under jasmine's stylesheet.

### A spec holds the page

`src/app/core/services/testing/test-page.spec.ts`, *the page a spec starts
on*, has two cases: *holds no HTML reporter, which would grow the page by a
node a spec* and *scrolls its body, as the page did under jasmine's
stylesheet*. The first was written before the change and failed with
`Expected <div class="jasmine_html-reporter">...</div> to be null.` A run
with `--reporters=progress,kjhtml` fails it the same way, and passes every
other case.

## What was rejected

- **Turning the reporter off in the headless scripts alone**, with
  `--reporters=progress` on `test:ci` and its siblings. A page that differs
  between `npm test` and CI is the kind of difference 0194 and 0205 spent
  their length on: a fixture would land in one place in a watched run and
  another in the run that gates a merge.
- **Hiding the reporter with a rule.** The nodes would still be added, and
  the page would then carry two stylesheets to keep in step for nothing a
  run reads.
- **A Karma config of the app's own**, as 0194 assumed. It would be a second
  copy of the built-in configuration to keep in step with the builder,
  beside the forced-colours one, to change one list the builder already
  takes as an option.
- **Keeping `jasmine.css` on the page** for its one rule. It would bring
  the reporter's whole sheet, and tie the page's layout to a package whose
  reporter no longer runs.
- **The rule in `src/test-main.ts`**, as an inline style. `test-main:check`
  holds that file to three named differences from the builder's init
  ([0195](0195-a-gate-holds-the-test-main-to-the-builders-init-specs-stay-out-of-the-stylesheet-a-lone-date-run-is-silent-and-the-opacity-gate-reads-a-url-in-a-comment-as-a-comment.md),
  as 0205 left it), and a style is not one of them.
- **The rule in `src/styles.scss`.** It would ship: the app's body would
  draw a scrollbar it has never drawn.
- **Dropping the rule and rewriting the three cases** to make body a scroll
  region themselves. The cases prove what axe does on the page every other
  spec runs on; a page of their own would prove it of that page only.
- **Removing `karma-jasmine-html-reporter`.** The builder requires it when
  it builds its configuration, and a run can still ask for the report.

## Consequences

- **The unit suite's spec time fell from 457 s to 98 s on a laptop**, 13,111
  specs, with coverage; the whole `npm run test:ci`, build included, took
  2 min 12 s. Rebased onto `26.12.194`, 13,345 specs took 102 s. The smoke
  suite is bound by the emulators and did not change.
- **On the runner the *Unit tests* step fell from 628 s to 169 s, and the
  job from 19 min 18 s to 11 min 55 s.** Two runs thirteen minutes apart on
  12 December 2026, on the same tree but for this change:

  | Run | Specs | *Unit tests* step | Spec time | Per spec | Job |
  |---|---|---|---|---|---|
  | 48937159698, `main` before | 13,343 | 628 s | 586 s | 44 ms | 1,158 s |
  | 48938351004, this change | 13,345 | 169 s | 125 s | 9.4 ms | 715 s |

  The nine green runs before it, from 7 to 12 December, took 608 to 941 s
  for the step; 169 s is 3.6 to 5.6 times as fast. The other long steps did
  not move: the date specs 63 s and 68 s, the smoke suite 245 s and 240 s,
  the smoke date specs 95 s and 99 s. No spec failed on the runner: 13,345
  unit, 1,679 in each zone, 991 smoke and 61 in each zone.
- **A spec costs the same at the run's end as at its start.** Read from the
  two logs' timestamps, a spec on the old page cost 5 ms over the first
  thousand, 28 ms from 3,000 to 5,000, 53 ms from 7,000 to 9,000 and 78 ms
  from 11,000 to 13,000. On the new page each of those stretches cost
  between 6 and 13 ms, the last of them the least.
- **A fixture starts at the page's top.** A full run, probed at the start of
  each of its specs, found the page unscrolled and 413px tall every time.
  Before, a fixture started at the reporter's foot, more than 3,000px down
  by a run's end. `keepThePageWhereFound`, `intoTheWindow`, `fromThePageTop` and
  the page guard's quiet scroll put-back stay: a focus below the fold still
  scrolls the page within a spec. `withPageAbove` is now the only thing
  that stands page above a fixture, so the hit-test cases that use it are
  the only cover for a fixture that lands below the window.
- **A console line prints once.** Each reporter printed every browser log,
  so a line came out twice, once behind the progress reporter's cursor
  rewrite and once plain. The noise floor is now the raw count, no longer
  half of it: 47 `ERROR: `, 35 `WARN: `, no `LOG: `, 7 web-server 404s. The
  seed line of a failing run prints once. `quiet-run.mjs` already read a
  repeated line once, so the date run's verdict is as it was.
- **A watched run lists nothing in its window.** The Karma window of
  `npm test` no longer shows specs or failures; the terminal does. Clicking a spec's name
  to run it alone goes with the report; `--include` and `fdescribe` remain.
- **The page's layout no longer depends on a reporter's stylesheet.** What
  the page is made of is `src/styles.scss`, `test-page.scss` and what a
  spec puts there.

## Departures from the issue and the plan

- The plan numbered this record 0226 and the version 26.12.194. Another
  branch merged first with both, so the record is 0234 and the version
  26.12.195.
- The plan named three JSDocs to reword. The reading found the same three
  and no fourth; `page-scroll.ts` lost its sentence on where a case starts
  instead of gaining a new one, since every case now starts at the top.
- The plan expected the forced-colours file's `reporters` to decide
  nothing. It was checked: a copy still listing `kjhtml` ran with no
  reporter on the page.

## Known gaps

- **One run on the runner.** The old page's step ranged from 608 to 941 s
  over nine runs; the new page has one run, so how far its step moves from
  run to run is not known yet. The cases that depend on the Linux runner's
  fonts and widths passed in that one run.
- **The spec that holds the page runs in two scripts.** `npm test` and
  `test:ci` load `test-page.spec.ts`; the smoke scripts and
  `test:forced-colors` run `--include` lists that leave it out, so a
  reporter asked for there fails nothing.
- **Dependabot's `jasmine-core` ignore still gives the reporter's boot as
  its reason.** That boot now loads only in a run that asks for `kjhtml`.
  Whether jasmine-core 6 runs the suite without it was not tried.
- **Nothing holds the page's size over a run.** The spec holds that no
  reporter stands on the page. Another node-a-spec leak, a listener or an
  overlay left behind by every case, would slow a run the same way and
  pass. The DevTools counters that found this one are not kept as a script.
- **Why the runner's cost per spec tripled in one week is not settled.** The
  page guard landed on 24 November, between the 19 ms run and the 60 ms
  one, and its scroll read lays out a page the reporter had made long; on a
  laptop that read was 19 s of 457. With the reporter gone both costs go,
  and which of the two the runner was paying for was not separated.
- **The cost per spec was not measured beyond the reporter.** 98 s for
  13,111 specs is 7.5 ms a spec on a laptop and 9.4 ms on the runner, flat
  across the run; what the remaining milliseconds are spent on was not
  read.
- **`suppressAll` is still set** in the forced-colours file, for a reporter
  that no longer runs unless asked for.
- **The job is still serial.** Lint, the checks, the date specs, both smoke
  suites and the build still wait on one another; lanes are another record.
