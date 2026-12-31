# 337. The gates read a spinner where its template is stamped, a chip written as an attribute, a router link off a link and a mix from another module, and the page guard names body classes and storage keys

**Status:** Accepted · **Date:** 2026-12-31 · **Issues:** #693, #621, #685, #716

Reference documentation lives in [../testing.md](../testing.md) and
[../accessibility.md](../accessibility.md).

Shapes the gates and the page guard passed without a word, and earlier
records listed. `icon-labels:check` reads a spinner in the control whose
outlet stamps its template, reads a chip written as an attribute as the chip
it is, and has a sixteenth rule: a router link stands on a link or a button.
`colors:check` follows a tinted mix out of another Sass module and through a
custom property, and reads the rings in the shadow tokens. The self-test of
`material:check` runs the whole check and holds which list a finding lands
in. The arc of each filled button that is disabled while busy is measured and
held to its measure. The page guard puts back and names a class left on
`<body>` and a key left in storage. No screen of the app changes, and the tree
held no hit of any new rule.

Closes two gaps of
[0316](0316-the-gates-read-a-list-joined-in-code-a-date-printed-past-its-writers-the-stylesheets-own-rules-a-sass-variable-by-its-scope-a-progress-bar-in-a-control-and-an-empty-catch.md):
a spinner stamped through `ngTemplateOutlet`, and a ring carried through a
custom property with what the `--shadow-*` tokens hold.

Closes a gap of
[0281](0281-a-busy-buttons-spinner-takes-no-focus.md): a spinner in a template
written outside the control that stamps it is read.

Closes a gap of
[0199](0199-names-say-their-item-and-what-they-act-on-across-a-page-and-hold-the-words-their-controls-show-in-each-language-by-a-gate.md):
a chip written as an attribute is read.

Closes a gap of
[0206](0206-a-categorizers-answer-names-the-ai-an-edit-takes-its-doubt-with-it-a-reminder-pending-this-morning-follows-the-language-the-taxonomy-is-typed-and-the-single-key-shortcuts-can-be-turned-off.md):
the self-test holds which list `run()` files a finding under.

Narrows a gap of 0316 and two of
[0273](0273-a-rows-scrolling-strip-stands-24px-and-every-date-range-toggle-40px-wide-the-colour-gate-reads-a-ring-and-a-files-own-variable.md):
a mix is followed through `@use` and `@forward`, and not out of a mixin or a
function. Narrows a gap of
[0295](0295-a-spinner-inside-a-control-is-hidden-and-its-words-name-the-control-once.md):
a shared spinner is read through an outlet, and not where another component
stamps it. Narrows a gap of
[0318](0318-the-page-guard-puts-back-and-names-six-more-things-a-spec-leaves-and-fails-no-run-for-them.md)
and the guard gap of
[0205](0205-a-page-guard-puts-the-page-back-between-specs-tailwinds-layer-is-held-to-a-record-the-date-run-fails-on-a-warning-the-stylesheet-gates-step-over-an-unquoted-url-and-an-axe-pass-that-skipped-a-rule-is-refused.md):
of what they list only a timer is still unread. Narrows a gap of
[0207](0207-the-whole-app-is-walked-in-tiers-what-the-size-rule-allows-is-fixed-and-read-again-the-rest-is-drafted-to-file-and-the-device-runs-read-webkit-against-the-emulators.md):
a new `routerLink` on a `div` fails.

Keeps 0318's rejections, a run failed by the guard and a reading of
`cdk-global-scrollblock`, and 0295's of a wider set of controls for the
spinner rules.

## Context

- **A template read where it is written.** The thirteenth and fifteenth rules
  ask what a spinner stands in. One in an `<ng-template>` beside the button
  that stamps it stood in nothing.
- **A stop that opens nothing.** `RouterLink` takes any element. On a `<div>`
  it adds a click and a tab stop, and no role, no address and no answer to
  Enter. 0207's walk found one on Settings' cards and said nothing stopped
  the next.
- **A mix one step away.** The rule that keeps a tinted edge in the
  `tinted-edge` mixin read a `color-mix()` written at the edge or held by a
  variable of the same file. One declared in another module, or carried there
  by `var(--line)`, passed, and so did a faint ring in a `--shadow-*` token.
- **A run nothing ran.** The self-test of `check-material-imports.mjs` held
  its evaluators. Which list a finding was filed under, and whether that list
  failed the run, was held by nothing.
- **Arcs nobody had measured.** 0281's cases hold the three filled buttons
  that stay enabled while busy. The ones that are disabled draw their arc on
  the translucent disabled fill, and #693 says it was never read.
- **What a spec leaves in the storages.** The first full unit run that read
  them named 44 cases, 36 of them in describes that already cleared up as
  each case ended. Their write came after the clear.

## Decision

### A template is read where its outlet stamps it

A spinner in an `<ng-template>` stands in every control that holds an outlet
naming the template's reference, `[ngTemplateOutlet]`, `bind-` or starred,
and through any number of templates between. It is one hit at its own line
however many controls stamp it, in the first that does not name itself. A
control written round the spinner inside the template comes first.

### A chip written as an attribute is the chip

`<span mat-chip-option>` is read as `<mat-chip-option>` by every rule that
reads a chip, in each of Material's four spellings that act. The thirteenth
and fifteenth rules keep their three controls.

### A router link stands on a link or a button

The sixteenth rule (`scanLinksOffAnchors`) fails a `routerLink`,
`[routerLink]` or `bind-routerLink` on any element but an `<a>`, an `<area>`,
an `<svg:a>` or a `<button>`. A literal role does not clear it, since a role
answers no key. The tree holds 15 router links and no hit.

### The colour gate follows the mix

- **Another module's variable** is read under its namespace, an `as` name or
  none, through an `@forward` and its prefix, where the address leads to a
  file beside the stylesheet or under `src/theme`.
- **A custom property** that carries a mix, itself or through another
  property, fails at the edge or the ring that reads it. A name the reading
  stylesheet declares is read by its own declarations; any other by every
  stylesheet's, so one mixed anywhere is taken to carry the mix.
- **A ring among the `--shadow-*` tokens** of `src/styles.scss` fails when it
  is a mix or a literal with an alpha under 1. Every other literal there is
  still where a literal belongs.

### `material:check`'s run is run

`run(io)` takes a reader and hands back the exit code, the lines and the
lists, and any list with an entry fails it. The self-test runs it over a small
tree that passes, and over one for each list, each finding pinned to that list
alone. A list added with no case fails the self-test.

### An arc on a disabled fill is measured, not judged

`expectBusyArcRecorded` reads the arc over the disabled fill, on the surface
the button stands on, and holds it to its measure less 0.1. It asks for no 3
to 1: a disabled control is exempt from it, and 0281 leaves Material's arc
there.

| Button | Light | Dark |
|---|---|---|
| The camera's process button, *Save* in the three household dialogs, the three key tests | 4.83 | 8.18 |
| *Import* | 4.69 | 8.31 |

*Export* read 2.24 and 2.87 in the same pass, from a rule of its own, which
[0336](0336-a-landed-save-the-lock-screens-refused-states-and-a-failed-token-refresh-are-driven-on-the-emulators-a-card-draws-one-edge-in-forced-colours-and-no-unit-spec-reaches-the-network.md)
removes; it now stands in the first row. `busy:check` fails a *filled,
disabled* row whose file draws a spinner and whose spec has no such call
(`no-arc-reading`). `busyArcRatios` reads a `<mat-progress-spinner>` as it
reads a `<mat-spinner>`, and leaves out an arc that is faded to nothing.

### The guard names two things more

- **A class of `<body>`** that the page did not have is taken off and named,
  `action-notice-shown` among them.
- **A key left in localStorage or sessionStorage** is taken out and named, by
  its name and never by what it holds. The storages are read as the spec ends
  and once more at the next thing jasmine reports (`StorageWatch`), so a write
  that lands just after its case is that case's, and what a `beforeAll` stores
  for its cases stays.

Neither fails a run, and both exempt a module kept between cases, as 0318's
six do. `keepTheStorageWhereFound()` in `page-storage.ts` puts both storages
back one turn after a case. The describes the first unit run named call it,
and so do the eight emulator files whose 57 cases the first smoke run named;
`category.service.spec.ts` waits for the work its writes left running.

### Where it is held

The self-tests, which CI runs before each check: `icon-labels:check` 640
cases, `material:check` 104, `colors:check` 238 and `busy:check` 38. For the
harness, `busy-control.spec.ts`, `page-state.spec.ts` and
`page-storage.spec.ts`; for each arc, the spec of the component that draws it.

## What was rejected

- **Failing a run for a class or a key left behind.** 0318 turned it down for
  its six, and the reasons stand.
- **Reading the storages in the guard's `beforeEach`**, with the rest. A
  describe's `beforeAll` runs first, and the exchange rates the smoke files
  store there would be taken for the last spec's and removed.
- **Asking 3 to 1 of a disabled button's arc.** The record would be a rule
  the app never agreed to. A recorded figure still fails an arc that dims.
- **Letting a role clear a router link.** `role="link"` on a `<div>` is
  announced and still does not open on Enter.
- **Reading every literal in the shadow tokens.** An offset or blurred shadow
  is a shadow. Only a ring draws an edge.
- **A wider set of controls for the spinner rules.** 0295 turned it down.

## Consequences

- A control's busy template can be written anywhere in its file and is still
  read.
- A new row in a list that opens a page is an `<a>`.
- A busy button that is filled and disabled needs one more case, with the
  contrast it measures.
- A spec whose app stores something calls `keepTheStorageWhereFound()`.

## Known gaps

- **A template that reaches a control by anything but an outlet naming its
  reference** is read where it is written: an `*ngIf … else`, an input, a
  query, an `@let` or a member of the class. A spinner another component
  stamps is not read either.
- **A `RouterLink` a directive's host carries, and a navigation made in code
  from a click**, are not seen. A `<button routerLink>` that reads as a link
  passes.
- **A mix out of a mixin or a function's result**, and a variable set from
  another of its own file (`$line: $edge`), are not followed. An `@import` is
  not followed.
- **Which rule a custom property inherits from is not read.** A property mixed
  in one component and a token in another fails at an edge in a third.
- **`busy:check` asks a file, not a row.** One reading serves a file with
  several rows, and a file that draws a spinner anywhere is asked for one.
- **A timer** a spec leaves, what a key that was already stored holds, and
  `cdk-global-scrollblock` are not read.
- **A class put on `<body>` in a `beforeAll`** is laid to the spec before it
  and removed. The storages alone are safe to set there.
- **The new shapes are held by fixtures alone**, since the tree holds none.
