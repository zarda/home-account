# 316. The gates read a list joined in code, a date printed past its writers, the stylesheet's own rules, a Sass variable by its scope, a progress bar in a control and an empty catch

**Status:** Accepted · **Date:** 2026-12-29 · **Issues:** #621, #664, #671, #685, #693, #708

Reference documentation lives in [../accessibility.md](../accessibility.md),
[../i18n.md](../i18n.md), [../dates.md](../dates.md),
[../code-comments.md](../code-comments.md), [../analytics.md](../analytics.md),
[../performance.md](../performance.md) and [../testing.md](../testing.md).

Each gate's own record lists what the gate could not see, and six follow-up
lists carried those lines forward: #708, #693, #664, #671, #685 and the
gate clauses of #621. This change takes them up in one pass that touches no
screen. Twelve scripts and the lint configuration read more than they did;
one gate is new. Where a widened gate could have raised a finding in the
tree it raised none, but for the empty `catch` blocks, which were
converted. What each gate still cannot see is under Known gaps, gate by
gate.

Closes four gaps of
[0198](0198-code-carries-no-comments-but-jsdoc-and-tool-directives-and-a-gate-holds-it.md):
a script the scope does not name fails the listing, a `catch` that
swallows says why on its own line and lint holds it, a `//` in a `host:`
binding is read, and the self-test runs the loops. Narrows one more of that
record's: the shell reader takes `${…}`, backquotes and a `$'…'`
delimiter as bash does, and arithmetic is still misread.

Closes three gaps of
[0205](0205-a-page-guard-puts-the-page-back-between-specs-tailwinds-layer-is-held-to-a-record-the-date-run-fails-on-a-warning-the-stylesheet-gates-step-over-an-unquoted-url-and-an-axe-pass-that-skipped-a-rule-is-refused.md):
the file lister is node's own, the comment and colour gates run through a
symlink, and the opacity gate shows an address in what it reports. Narrows
one more of that record's: `stylesheet:check` reads `styles.scss`'s own
rules, and Material's stylesheets and the components' stay unread.

Closes two gaps of
[0206](0206-a-categorizers-answer-names-the-ai-an-edit-takes-its-doubt-with-it-a-reminder-pending-this-morning-follows-the-language-the-taxonomy-is-typed-and-the-single-key-shortcuts-can-be-turned-off.md):
a hyphen makes a range and a missing comma is reported at its own line,
and the main section's wiring is run by the self-test. Narrows one more of
that record's: the value check reaches two imports from a sender and is
still a floor.

Closes a gap of
[0228](0228-a-list-and-a-rows-name-take-their-separators-from-the-catalog-and-a-notice-names-a-section-by-its-label.md):
`i18n:check` reads a list joined in code.

Closes a gap of
[0229](0229-a-numeric-date-follows-the-date-format-wherever-it-stands.md):
`dates:check` counts every `toLocaleDateString` and a
`localeDate:'short'` against a baseline that may only shrink.

Closes a gap of
[0281](0281-a-busy-buttons-spinner-takes-no-focus.md):
the thirteenth rule reads `mat-progress-bar`.

Narrows two gaps of
[0201](0201-focus-goes-through-one-helper-one-indicator-marks-every-material-control-a-picker-gives-focus-back-to-its-menus-button-focus-after-a-delete-follows-the-row-that-followed-and-nothing-focused-stays-under-the-undo-notice.md):
the render-hook rule reads the other two hooks, a namespace call, a
computed member, `.call`, `.apply`, `.bind`, a reference handed on and
`focusVia`; and one inline shape of a hand-off inside an Enter `keydown`
fails lint.

Narrows a gap of
[0241](0241-a-glyph-beside-words-is-sized-by-the-type-scale-and-a-gate-holds-every-font-size-in-px.md):
a font size written on a style from TypeScript fails lint, outside
FitTextDirective and the testing helpers.

Narrows two gaps of
[0273](0273-a-rows-scrolling-strip-stands-24px-and-every-date-range-toggle-40px-wide-the-colour-gate-reads-a-ring-and-a-files-own-variable.md):
the variable rule reads Sass's scope, and the partials under `src/theme`
are scanned; order, `@use` and a ring through a custom property are as
they were.

Narrows a gap of
[0295](0295-a-spinner-inside-a-control-is-hidden-and-its-words-name-the-control-once.md):
an empty literal is no message. Keeps its rejection of the wider set of
controls: the spinner rules read the same three.

Extends the gate of
[0314](0314-a-hover-look-stands-under-a-hovering-pointer-in-every-stylesheet-a-dialogs-cap-has-a-floor-and-gives-a-keyboard-no-inset-and-a-nested-card-keeps-its-edge.md)
by six shapes, and holds the list
[0315](0315-one-helper-reads-each-job-the-provider-stand-in-reaches-three-pages-and-the-audit-seed-takes-three-flags.md)
added to the sources with a gate of its own.

## Context

- **Spinners in a control (#708, #693).** The fifteenth rule of
  `icon-labels:check` asked a shared spinner in a control for a `message`
  and took any attribute value that was not blank as one, so
  `[message]="''"`, `[message]="null"` and `[message]="undefined"` passed
  and left the control with a hidden arc and no words. The thirteenth and
  fifteenth rules share one test for a control: a `<button>`, an `<a>`, a
  literal `role="button"`. #708 also asked them to read a spinner in
  another role or in a Material host that projects its content into the
  button it renders, which 0295 had weighed and turned down. The fifteenth held a control
  named by `aria-label` to the rule though such a control takes no name
  from what it holds. The thirteenth's header said outright that
  `mat-progress-bar` was not read, though Material writes the same
  `tabindex="-1"` on its host.
- **A list joined in code (#664).** [0228](0228-a-list-and-a-rows-name-take-their-separators-from-the-catalog-and-a-notice-names-a-section-by-its-label.md)
  moved every list a reader sees onto `joinList` and recorded that nothing
  would stop the next `names.join(', ')`. Read at this branch's head there
  are ten `.join(', ')` in non-spec TypeScript under `src/app`: six in the
  app's own code and four in helpers under `core/services/testing/`, which
  word a failure for whoever runs the suite. None of the six builds text a
  reader of the interface sees: three are lines of a prompt and three are
  CSS selector lists.
- **An inline template found by its name alone.** `i18n:check` took any
  `template:` followed by a quote, anywhere in a `.ts` file, as an inline
  template, a comment's included, and four checks read what it returned as
  markup. `busy-control.ts` named its field `markup` to stay out of the
  way.
- **A date printed past the date writers (#664).**
  [0229](0229-a-numeric-date-follows-the-date-format-wherever-it-stands.md)
  recorded that no gate bans `toLocaleDateString` or `localeDate:'short'`
  in feature code. Nine calls stand in non-spec TypeScript: one is
  `DateFormatService.formatRelativeDate`, and the other eight, in six
  components, each pass the app's locale and options that word a month or
  name a year. None prints a date in figures. No template binds
  `localeDate:'short'`.
- **A font size from TypeScript (#671).** `font-size:check` reads
  stylesheets and templates. Two files write a size on a style from
  code, in three writes: `fit-text.directive.ts`, twice, and
  `core/services/testing/icon-box.ts`, which sizes a probe to read a
  token.
- **An empty `catch` (#621).** `allowEmptyCatch` passed any empty `catch`
  and no guard pinned the option. With the option off, lint found 34 under
  `src`, all in app code.
- **The render-hook focus rule (#621).**
  [0201](0201-focus-goes-through-one-helper-one-indicator-marks-every-material-control-a-picker-gives-focus-back-to-its-menus-button-focus-after-a-delete-follows-the-row-that-followed-and-nothing-focused-stays-under-the-undo-notice.md)
  lists what the rule passed: `el['focus']()`, `.focus.call()`, a
  reference, `focusVia`, the other render hooks, a namespace call. The
  same record's D126-1 is a hand-off made inside Enter's `keydown`, whose
  landing the `keypress` that follows then presses; no rule found another.
  The tree has thirteen `(keydown.enter)` bindings: twelve call a method
  and one calls `fileInput.click()`.
- **The colour gate's variable rule and its roots (#685).** The rule
  collected every `$name: … color-mix(…)` of a file into one set, at
  whatever depth, so a mix in one block failed a border in a sibling block
  that declared the name again with a token. The scan's roots were
  `src/app` and `src/styles.scss`: the ten partials under `src/theme`,
  which hold 106 hexes in the palettes and one `color-mix()` in the
  tinted-edge mixin, reached every stylesheet that loads them and were
  read by no gate.
- **The stylesheet gate (#621).** It held Tailwind's layer, built over
  three `@tailwind` directives in a string, and never opened
  `src/styles.scss`. It listed the files that spell a word with the
  fast-glob that tailwindcss installs. Measured before the change: Sass
  compiles `src/styles.scss` in 0.3 to 1.3 s to 67 rules naming 80 class
  tokens, with exactly the three directives; run through Tailwind the
  whole sheet holds 201 class tokens, the layer's 121 and those 80, none
  shared. So the stylesheet's own half can be read from Sass's output
  alone.
- **An address blanked in a report (#621).** `check-opacity.mjs` and
  `check-font-size.mjs` reported a statement and its rules from the mask
  that blanks an unquoted `url(…)`'s address, so a finding under
  `@supports (mask: url(//x.test/m.svg))` named *@supports (mask: url( ))*.
- **A gate run through a symlink (#621).** `check-comments.mjs` and
  `check-colors.mjs` compared their module's URL with the path node was
  given, links unresolved: through a link each printed nothing and exited
  0.
- **The comment gate's scope and readers (#621).** The scope was a
  hand-kept list in `populationOf()`, and a script in a new top-level
  folder, or under `functions/` outside `functions/src/`, was passed over
  with no word. The shell reader took a `#` after a blank inside `${…}`
  for a comment, ran a comment inside backquotes past the closing
  backquote, and read a `$'…'` heredoc delimiter as the letters written.
  A `//` in a `host:` binding was read as text though Angular drops it.
  The self-test ran only the evaluators behind the default mode,
  `--report` and `--to-jsdoc`.
- **The analytics check (#621).** Its main section was top-level code, so
  the loops that turn each pure check's answer into a failure ran only in
  the live run: deleting the loop over the value cells left the self-test
  green. The value check counted a quoted literal anywhere in the senders'
  transitive import graph, 51 to 232 of 368 files for an event. Measured
  over the tree, of the 94 declared values looked for, 62 are written in a
  sender, 7 only as a type there, 19 one import out and 6 two imports out;
  none is first written further. A hyphen in a cell's range read as two
  values, and a missing comma was reported at the next token's line.
- **The hover gate and the busy list.** `hover:check`, which
  [0314](0314-a-hover-look-stands-under-a-hovering-pointer-in-every-stylesheet-a-dialogs-cap-has-a-floor-and-gives-a-keyboard-no-inset-and-a-nested-card-keeps-its-edge.md)
  added, did not read six shapes a hover look can be written in. The
  list of busy controls
  [0315](0315-one-helper-reads-each-job-the-provider-stand-in-reaches-three-pages-and-the-audit-seed-takes-three-flags.md)
  added was kept by hand and said eighteen: the stale line's Refresh
  button, written in an inline template, was missing.

## Decision

### The spinner rules read a progress bar, an empty message and a control's own name

- **The controls are the three they were**: a `<button>`, an `<a>` and an
  element with a literal `role="button"`. A self-test case for each rule
  pins a spinner in another role, a button toggle, a chip that acts and a
  panel header as not read.
- **`mat-progress-bar` is a spinner to the thirteenth rule**: inside a
  control it carries `[attr.tabindex]="null"`.
- **An empty literal is no message.** A `[message]` whose expression is
  `''`, `""`, an empty template literal, `null` or `undefined`, in any
  parentheses, is read as none.
- **A control that names itself is let through the fifteenth rule**: one
  with a literal `aria-label` or `aria-labelledby` that is not blank, or a
  bound one that is no empty literal and has no state in which it names
  nothing, so `busy() ? null : label` does not count. Only the innermost
  control's own label counts. The thirteenth rule does not look at the
  label, since focus does not depend on the name.
- Over the app the counts are what they were, 15 and 2, with no finding
  and nothing frozen.

### `i18n:check` reads a list joined in code, and finds an inline template by its decorator

- **The list join.** The check reads the app's own TypeScript, specs and
  `core/services/testing/` aside, for a string or a template literal with
  no substitution that is a list separator and the whole argument of
  `.join()`. A separator is `,` followed by whitespace, or `、` with or
  without it. A join no reader sees is a row of `MACHINE_LIST_JOINS`
  (file, line text, count, reason): an unnamed join fails and a row whose
  count has moved fails. Six rows stand, three prompt lines and three
  selector lists, and no source file changed.
- **The inline template.** The reader lexes the file, finds
  `@Component({` in code, walks the metadata object with literals
  stepped over, and takes the literal of a `template` property at the
  object's top level only. Over every non-spec `.ts` under `src/app` the
  old reader and the new return the same text for the ten files that hold
  one, so no finding appeared or went. `busy-control.ts` keeps `markup`:
  `busy:check` reads the field by that name.

### `dates:check` counts the dates printed past the date writers

A sixth shape: `.toLocaleDateString(` in production TypeScript and
`localeDate:'short'` in a `.html` template or an inline one. The gate
read no `.html` before and now reads 97. It is a per-file ratchet,
`PRINTED_DATES`, eight uses in six files, each row with a count and what it
prints: a use in an unlisted file fails, a file over its count fails, and a
row over its file is stale and fails. `DateFormatService` and
`LocaleFormatService` are exempt by name in `DATE_WRITERS`, each with its
reason. `--print-baseline` prints the map. No call site was rewritten.

### Lint holds a size written on a style, an empty `catch`, more of a render hook's focus, and one Enter hand-off

- **A font size from TypeScript.** Three `no-restricted-syntax` selectors
  in the app's list: an assignment to a member named `fontSize`, plain or
  computed as `'fontSize'` or `'font-size'`, a
  `setProperty('font-size', …)`, and a `setStyle(el, 'font-size', …)` or
  `setStyle(el, 'fontSize', …)`, on a renderer or called bare. No file
  calls `setStyle` with either today. FitTextDirective and the testing helpers
  each have an exemption block that restates the rest of the list and
  carries its reason.
- **An empty `catch`.** `no-empty` is set with `allowEmptyCatch: false`,
  stated so the guard has a value to hold. A `catch` that drops a failure
  on purpose calls `swallowed(error, reason)`, in
  `src/app/core/utils/swallowed.utils.ts`, which does nothing at run time.
  A selector refuses a call that has not exactly two arguments, the second
  a string literal of three words or more. All 34 sites were converted,
  each reason taken from the site's own JSDoc and the code around it.
  `lint-guards:check` pins the option for four files and the selector in
  six populations.
- **Focus in a render hook.** One selector, wider at both ends. A hook is
  `afterNextRender`, `afterEveryRender` or `afterRenderEffect`, bare or
  as a member call. Inside one, a member named `focus` or `focusVia`,
  plain or computed, fails when it is called, when `.call`, `.apply` or
  `.bind` is taken off it, or when it is handed on as an argument. No
  finding in the tree: the three `afterRenderEffect` hooks move no focus.
- **A hand-off inside an Enter `keydown`.** A template selector fails a
  `(keydown.enter)` binding whose expression calls `.focus()`, an optional
  call included, and does not call `preventDefault()`. No finding in the
  tree.
- **`lint-guards:check`** holds each exemption block to the rest of the
  list in both directions and proves by fixture that an exempt file is
  still under every other selector.

### `colors:check` reads `src/theme` and finds a variable by Sass's scope

- **The roots.** The scan lists the global stylesheet, `src/app` and the
  `.scss` files under `src/theme`; the run reads 106 stylesheets where it
  read 96.
- **Token sources.** `TOKEN_SOURCES` holds a row for each partial that
  defines colour: the one rule it is let off, a count and a reason. Hits
  of that rule are taken out of the file's findings and counted, and the
  count fails in both directions. Two rows: `_theme-colors.scss`
  (`literal`, 106) and `_tinted-edge.scss` (`color-mix`, 1). Every other
  rule applies in both files, and the eight other partials have no row.
- **Scope.** File level is a scope and a block is one. `!global` writes
  the file's variable. A declaration under `@if`, `@else`, `@each`, `@for`
  or `@while` belongs to the block around it. A declaration in a block
  nested in one that declares the name writes that outer variable, as Sass
  assigns to a local already in scope. A mixin's or a function's arguments
  and a loop's variables belong to its block. A read walks outwards from
  its block to the first scope that holds the name. No new finding came of
  it.
- **The entry point** resolves the module's file and the path node was
  given before comparing them, so the script runs through a link.

### `stylesheet:check` reads `styles.scss`'s own rules, and lists files with node's glob

- **The second record.** The gate compiles `src/styles.scss` with Sass,
  with the load paths the build uses, reads the class tokens of its rules
  and holds them to `OWN`, 81 of them (80 when this was written;
  `notice-clear-of-actions` joined on 2026-12-29), by the rules the layer's record is
  held by. A class the stylesheet writes a rule for that the layer ships
  too fails.
- **The directives.** The compiled stylesheet must ask Tailwind for
  `base`, `components` and `utilities`, once each and in that order, and
  hold no directive Tailwind expands; otherwise the run stops, since its
  rules are read before Tailwind runs.
- **`sass` is declared.** `package.json` names `sass` in
  `devDependencies` at 1.104.1, the version the build compiles with, since
  the gate now loads it by name.
- **The listing.** `fs.globSync` over the config's positive globs, files
  only, with each negated glob taken out by `path.matchesGlob`, lists the
  same 481 files fast-glob did. A node without either is a failure that
  says so.

### `opacity:check` and `font-size:check` show the address

The masker takes an option that keeps an unquoted `url(…)`'s address, as
`check-motion.mjs`'s does. Each scan still reads from the blanking mask,
and cuts what it reports, the statement and the rules above it, from the
keeping one at the same offsets. Each gained the quoted-url and upper-case
`URL(` cases the earlier record said it lacked.

### `comments:check` fails a listed file its scope misses, and reads more of shell and of `host:`

- **The listing.** The default mode reads the whole listing and fails on
  any file of a kind a reader takes that `populationOf()` does not reach
  and no `LEFT_OUT` entry (a prefix, its extensions, a reason) covers,
  grouped by top-level folder. Two entries: the `.html` and `.scss` pages
  under `docs/`, and the Swift package Capacitor generates.
- **Shell.** The lexer keeps a stack of `${`, backquote and `$(`
  contexts: no comment while the innermost is a brace, and a comment
  inside backquotes stops at the closing backquote. A `$'…'` delimiter is
  decoded as bash decodes it. Each was checked against bash 3.2 before and
  after.
- **`host:`.** The string value of each `[…]` and `(…)` key in the
  `host:` of `@Component`, `@Directive` and an `overrideComponent` `set`
  or `add` is read by the rule templates' expressions are read by.
  `--write` refuses a file that holds such a comment.
- **The loops.** The dispatch `main` held is a function of its options,
  root and environment, so the self-test runs each mode's loop from git's
  listing to the printed lines and the return code over its scratch
  repository.
- **The entry point** resolves links, as `check-stylesheet.mjs`'s does.

### `analytics:check` runs its own wiring, and a value is written within two imports

- **`run()`.** The main section is a function that takes its reader and
  returns its code and its lines. The self-test runs it over a synthetic
  tree: one agreeing case, six early stops, and fourteen single changes
  across five cases, each pinned to its exit code and its lines. One case
  holds the files, the directory and the skipped paths it reads by name to
  ones that exist.
- **Reach.** The senders' graph follows imports two steps from a sender.
  The tree passes with no allowlist, and the events' graphs hold 39 to 171
  of the 368 source files.
- **Ranges and the fault line.** A digit range takes a hyphen or an en
  dash, between two backticked numbers or inside one pair. For
  TypeScript's *expected* diagnostic the line named is where the token
  before it ends.

### `hover:check` reads six more shapes, and `busy:check` holds the list of busy controls

- **`hover:check`** reads an `@apply` ended by its block's brace, a
  `[class.hover:…]` binding, a named group or peer (`group-hover/row:`),
  an arbitrary variant (`[&:hover]:`), a hover behind a bracketed variant
  (`data-[state=open]:hover:`, `[&_p]:hover:`, `has-[:checked]:hover:`),
  and an `:is()` or `:where()` list that mixes `:hover` with another
  state. An arbitrary variant whose `:hover` sits inside `:not(…)`
  (`[&:not(:hover)]:`) is the state at rest and is passed over, as the
  same selector is in a stylesheet. No finding in the tree.
- **`busy:check`** (`scripts/check-busy-list.mjs`, in CI's static job)
  holds `BUSY_BUTTONS` in `src/app/core/services/testing/busy-control.ts`
  to the 19 `aria-busy` bindings in 13 files, counted in five spellings
  (`[attr.aria-busy]`, `[aria-busy]`, `[ariaBusy]`, an interpolated
  `aria-busy="{{ … }}"`, `ariaBusy="{{ … }}"` or `attr.aria-busy="{{ … }}"`,
  and a `@HostBinding` of any of the three names; the tree writes only the
  first). A binding with no
  row, a row with no binding, a control listed twice, and a *filled, stays
  enabled* row whose sibling spec never calls `expectBusyArcSeen` each
  fail. The list now names the stale line's Refresh button.

### The focus indicator's corners are measured

[0201](0201-focus-goes-through-one-helper-one-indicator-marks-every-material-control-a-picker-gives-focus-back-to-its-menus-button-focus-after-a-delete-follows-the-row-that-followed-and-nothing-focused-stays-under-the-undo-notice.md)'s clip check reads boxes, and a box a clipping ancestor holds
can still lose a corner to that ancestor's rounding (#621).
`indicatorCornersCutBy(indicator)` in `focus-indicator.ts` reads the same
clipping ancestors at their padding edge, each with its corner radius less
its border, and walks the indicator line's own corner arcs against them;
`cornersCut(outer, inner)` is the geometry, held on four pairs of boxes.
Radii are scaled down together where two on a side outrun the side, as CSS
draws them: a toggle group's shape token computes wider than half its
height. `focus-indicator.spec.ts` reads a toggle group's first and last
segment and an expansion panel's header, open and closed, each focused by
the keyboard: none loses a corner. Material rounds the first and last
segment's indicator with the group's own shape, which is what holds; with
the line squared the case fails at all four controls. No rule changed.

### The self-tests

| Script | Cases before | Cases after |
|---|---|---|
| `check-icon-labels.mjs` | 611 | 619 |
| `check-i18n.mjs` | 208 | 250 |
| `check-dates.mjs` | 29 | 61 |
| `check-lint-guards.mjs` | 120 | 185 |
| `check-colors.mjs` | 205 | 224 |
| `check-stylesheet.mjs` | 27 | 41 |
| `check-opacity.mjs` | 153 | 158 |
| `check-font-size.mjs` | 148 | 153 |
| `check-comments.mjs` | 137 | 156 |
| `check-analytics-registry.mjs` | 40 | 53 |
| `check-hover.mjs` | 65 | 82 |
| `check-busy-list.mjs` | none | 34 |

Each new case that holds a rule was seen to fail before the change it
came with, or under a mutation of the line it holds; the cases that passed
before are the must-not-hit ones.

## What was rejected

- **The wider set of controls for the spinner rules**, which #708 asks
  for: the other literal control roles and the Material hosts that project
  their content into the control they render, a `mat-button-toggle`, a
  chip that acts and a `mat-expansion-panel-header`. It stays rejected, as
  [0295](0295-a-spinner-inside-a-control-is-hidden-and-its-words-name-the-control-once.md)
  decided: the thirteenth and fifteenth rules read the same three. That
  half of #708's line stays open for a decision.
- **Letting any bound label through the fifteenth rule.**
  `[attr.aria-label]="busy() ? null : name"` names nothing exactly while
  the spinner shows.
- **Failing a comma with no space in a join.** It would add six hits, all
  machine text: a CSV row, two halves of a stable stringify, an attachment
  key and two cache fingerprints. The sentence-join check draws the same
  line for a stop.
- **A file-level allowlist for joins**, under which a second join in a
  listed file would pass unread; and reading the testing helpers, four
  more rows for text only a failing run prints.
- **A ban on `toLocaleDateString`.** Eight correct calls would each need
  an exemption, which is the ratchet with more words. Failing only a call
  whose options are numeric would pass the calls a line-oriented gate
  cannot read: four of the eight have their options on the next line.
- **Rewriting the eight calls onto `LocaleFormatService`.** It has no
  month-and-year style today, and adding one changes screens.
- **Matching only `x.style.fontSize`.** A style held in a variable would
  pass, and no other object in the app has a `fontSize` member to assign.
- **A swallow helper that logs.** The unit lane gates console output, and
  most of these failures are storage refusals in private mode. A wrapper
  that takes the risky code as a callback would change control flow at 34
  sites, two of them async.
- **Refusing every read of a member named `focus` inside a hook.** It
  flagged four correct lines, where a hook reads `this.focus.injector` or
  `this.focus.host` off the component's focus context.
- **A TypeScript rule for the Enter hand-off**, over functions that test
  `key === 'Enter'` and move focus. The tree writes no handler that way, a
  selector cannot tell a `keydown` listener from a `keyup` one, and the
  correct handlers hand off too, after cancelling.
- **`colors:allow` markers round the palettes**, or exempting `src/theme`
  whole. A palette is where the tokens come from, and a row names one
  rule so the rest still apply.
- **Purely lexical shadowing.** Sass assigns to an enclosing local, so a
  lexical reading would pass a mix a nested block writes into its parent's
  variable.
- **One record of 201 class tokens**, from Tailwind run over the compiled
  stylesheet. It costs a second run and loses which half a token belongs
  to, so the message could not say whether to reword a file or record a
  class. Reading `styles.scss`'s selectors from its source would be a
  second Sass.
- **Adding fast-glob to `devDependencies`.** Node lists the same files.
- **One shared masker for the gates that read stylesheets.**
  [0205](0205-a-page-guard-puts-the-page-back-between-specs-tailwinds-layer-is-held-to-a-record-the-date-run-fails-on-a-warning-the-stylesheet-gates-step-over-an-unquoted-url-and-an-axe-pass-that-skipped-a-rule-is-refused.md)
  keeps each gate runnable on its own.
- **A list of named top-level folders for the comment gate.** It would
  catch `tools/a.mjs` and not `functions/build.mjs`.
- **Fixing the shell reader's arithmetic `#` here.** The counter that
  tracks `((…))` is a paren count that can drift, and gating comments on
  it would hide every comment after a miscount.
- **Counting a value in code within one import and in a type within
  two**, or value positions only. The first needs a parse of every file in
  reach; the second fails five values that callers hand in and a type
  spells out.

## Departures

- **#708's line on the spinner rules is taken in part.** The empty
  literal and the control that names itself are in; the wider set of
  controls is not, since
  [0295](0295-a-spinner-inside-a-control-is-hidden-and-its-words-name-the-control-once.md)
  turned it down. The exemption for a control that names itself is
  narrower than the issue's "named by `aria-label`": an empty bound label
  does not count, and `aria-labelledby` counts as `aria-label` does.
- **The joined-list rule found six uses, not seven.** #664 counted seven
  `.join(', ')`; six stand in the app's own code at this head, none
  reader-facing, and all six are allowed as machine lists. A bare
  `.join(',')` with no space is not read.
- **The sixth shape of `dates:check` is a ratchet, not a ban.** The issue
  asks for a ban on a numeric date in feature code. The gate cannot tell a
  worded date from a numeric one, so it counts every `toLocaleDateString(`
  call, eight in six files, with the two writer files exempt by name, and
  lets the count only fall.
- **Both checks of #664 went into the existing scripts**, where the issue
  speaks of new ones: the lexer, the row-and-count tables and the
  self-test harness were already there.
- **The Enter hand-off rule is a narrow template rule**: a `.focus()`
  written in a `(keydown.enter)` binding with no `preventDefault()`. All
  thirteen bindings in the tree call methods, which a selector cannot
  follow.
- **The render-hook rule reaches a reference written in place**, not one
  through a method's body or a variable's value, though the issue names
  both.
- **The swallow helper is `swallowed(error, reason)`**, 34 sites
  converted where the issue counted 35, with `allowEmptyCatch` off. A
  promise's `.catch(() => {})` is unread. Reasons at five sites were
  inferred where the JSDoc said only that the failure is let go.
- **Only a style write is gated for #671**, which names Chart.js beside
  FitText: a chart's option objects are no style.
- **`sass` is declared in `package.json`**, a dependency change in a pass
  about gates, because the stylesheet gate now compiles `src/styles.scss`.
- **`styles.scss` is read as a second record beside the layer's**, not as
  a wider first one.
- **The comment gate's listing check is stricter than the issue asks**: it
  fails on any unread file of a read kind anywhere in the listing, not
  only on a top-level folder of scripts.
- **The analytics check had no `run()`** for the issue's "lists" to belong
  to; the main section became one. Its self-test no longer ends before
  anything reads the repository, since it checks that the paths `run()`
  names exist.
- **Four summary lines changed their words**: the two spinner lines of
  `icon-labels:check`, the last line of `colors:check` and the value line
  of `analytics:check`.

## Consequences

- A progress bar that takes focus in a button, a list joined for a reader, a date
  printed by hand, a size written from code, a `catch` left empty, a hex
  in a theme partial, a class `styles.scss` starts to style and a script
  in a folder nobody named each fail a gate in the commit that writes
  them.
- A machine-read join, a printed date and a palette's tone count are rows
  in a script, edited in the commit that changes what they count.
- `stylesheet:check` compiles the stylesheet, a second or two more on
  each run.
- CI's static job has one more step, `busy:check`.

## Known gaps

### `icon-labels:check`

- **A spinner in an `<ng-template>` written outside the control that
  stamps it through `ngTemplateOutlet`** is still read where it is
  written, by neither rule. That half of #693's line stays open.
  *Closed by
  [0337](0337-the-gates-read-a-spinner-where-its-template-is-stamped-a-chip-written-as-an-attribute-a-router-link-off-a-link-and-a-mix-from-another-module-and-the-page-guard-names-body-classes-and-storage-keys.md):
  both rules read it in the control whose outlet names its template.*
- **A control of another kind**: an element with another control's
  literal role, a `mat-button-toggle`, a chip that acts, a
  `mat-expansion-panel-header`, and a role bound or set by a host. That
  half of #708's line stays open.
- **A bound message or a bound label that is empty when drawn** passes;
  only empty literals are read. An `aria-labelledby` that points inside
  the control lets the spinner through, and `bind-message` is not read as
  a message.
  *Narrowed by
  [0333](0333-a-read-that-replaces-a-retried-one-lands-in-its-place-a-refused-switch-shows-what-the-account-holds-a-memberships-read-that-fails-while-a-household-loads-lands-on-retry-and-a-wordless-spinner-keeps-a-name.md):
  a control whose spinner has no message when drawn is named by the arc. The
  gate reads what it read.*
- No control in the tree holds a progress bar or names itself round a
  shared spinner, so each new shape is held by fixtures alone.

### `i18n:check`

- **The list join** does not see a separator that arrives through a
  constant, a conditional or a helper; a list built without `.join()`;
  `.join(',')`, a full-width comma, a slash or a dash; a join inside a
  template's interpolation; a join in a spec or a testing helper; or a row
  whose line keeps its text while what it joins changes.
- **The inline-template reader** does not see metadata built elsewhere
  and handed over, a `template:` set through a spread, or a decorator
  imported under another name.

### `dates:check`

- **Another road to a printed date**: `toLocaleString` with date options,
  `Intl.DateTimeFormat`, date-fns `format`, Angular's `date` pipe,
  `formatDate(x, 'short')` in code, a style passed through a variable.
- **A recorded call whose options turn numeric keeps its row.** A use that
  moves between two listed files shows as one row stale and one over.

### Lint

- **A size** set by a `font` shorthand, `cssText`,
  `setAttribute('style', …)`, `Object.assign` on a style, a `setStyle`
  whose property name is not a string literal, or a custom
  property set from code; and Chart.js's option objects, by decision.
- **A reason's truth is not read**; three words pass. A `catch` holding
  only a `return` is not empty, a promise's `.catch(() => {})` is unread,
  and `functions/` and `scripts/` are outside `ng lint`.
- **A focus a hook reaches** through a method, a function held in a
  variable or a destructured member; a method of another name; a hook
  imported under another name. Any function declared `focusWhenRendered`
  is spared.
- **An Enter hand-off in a handler method**, a `host` listener, a
  `@HostListener` or an `addEventListener`. In practice the rule guards
  against one inline shortcut.

### `colors:check`

- **A mix brought in by `@use`**, by a mixin other than `tinted-edge`, or
  by a function; `@use … with (…)`, `@include … using ($x)` and a
  `@function`'s `@return`.
  *Narrowed by
  [0337](0337-the-gates-read-a-spinner-where-its-template-is-stamped-a-chip-written-as-an-attribute-a-router-link-off-a-link-and-a-mix-from-another-module-and-the-page-guard-names-body-classes-and-storage-keys.md):
  a variable is followed through `@use` and `@forward`. The rest is as it
  was.*
- **A ring carried through a custom property, and what the `--shadow-*`
  tokens hold.** That part of #685's line stays open.
  *Closed by
  [0337](0337-the-gates-read-a-spinner-where-its-template-is-stamped-a-chip-written-as-an-attribute-a-router-link-off-a-link-and-a-mix-from-another-module-and-the-page-guard-names-body-classes-and-storage-keys.md):
  a carried mix fails where an edge or a ring reads it, and a ring among the
  shadow tokens fails where it is declared.*
- **Order is not read.** A variable overwritten with a token before the
  edge reads it still fails, and a nested declaration is taken to write an
  outer block's variable even where the outer one is declared later. Both
  err towards failing.
- **`TOKEN_SOURCES` counts hits, not tones**: one hex swapped for another
  in a palette keeps the count. The palette's values are
  `contrast:check`'s and the painted specs'.

### `stylesheet:check`

- **Material's own stylesheets and each component's are not read.**
- **`OWN` holds class tokens, not rules**: a selector rewritten over the
  same classes passes.
- **The gate reads the stylesheet as the declared `sass` prints it**, and
  on Node 20 the listing stops with a message.

### `opacity:check` and `font-size:check`

- **Each copy of the url step is still a copy.** An eighth gate that reads
  stylesheets takes the step itself.
- **A font size's rule is keyed from text that keeps an address.** No rule
  in the tree holds one, so no recorded row moved.

### `comments:check`

- **A folder of scripts in a language no reader takes** is not something
  the listing check asks about.
- **A `host:` value** built with a substitution, kept in a constant, or
  under a decorator imported by another name is not read.
- **Shell**: a `#` after a blank in `$((…))` or `((…))` is still taken for
  a comment, and `bash -n` refuses the strip; nothing inside `"…"` is
  read; a `#` joined to the word before it by a backslash and a newline is
  taken for a comment.
- **The self-test does not run the command line's parse** or the exit code
  `main` sets.

### `analytics:check`

- **The value check is still a floor**: a quote counts wherever it stands
  within reach, a type included, and `none` keeps three writers within
  `receipt_import`'s reach. A re-export through a barrel costs one of the
  two steps.
- **The reader the live run hands `run()`** is held by the live run alone.
- **A range written any other way** (`0` to `5`, `0..5`) reads as its two
  ends, and an error TypeScript reports far from its cause is still
  reported there.

### `hover:check` and `busy:check`

- **`hover:check`** cannot see what
  [0314](0314-a-hover-look-stands-under-a-hovering-pointer-in-every-stylesheet-a-dialogs-cap-has-a-floor-and-gives-a-keyboard-no-inset-and-a-nested-card-keeps-its-edge.md)
  lists: a hover look laid by script, a selector or a class name put
  together at run time, or a stylesheet outside `src`. Three shapes of a
  hover utility are unread as well, none of them in the tree: an arbitrary
  variant with a bracket inside its brackets (`[&[data-open]:hover]:…`),
  one behind the child or descendant variant (`*:hover:…`, `**:hover:…`),
  and one behind a container query variant (`@md:hover:…`).
- **`busy:check` compares counts by file.** Which row stands for which
  binding, and whether a row's standing is true, stay the author's. Its
  comment mask keeps a regex literal only after an operator, an opening
  bracket, `return`, `typeof` or `case`, and does not look inside a
  template literal's `${ … }`.

### The focus indicator's corners

- **Read in Karma, in the light palette's layout, at one size.** A radius
  given in percent is read as pixels; no control read uses one. A
  clip-path's shape is not read, as in the clip check.
- **Only the toggle group and the expansion panel are read**, the two the
  gap named.

*2026-12-31:* `comments:check` has one more reader, for the security rules,
and its listing check asks after a `.rules` file as it does after the other
kinds. Its self-test runs 161 cases, five more than the table above counts
([0335](0335-the-rules-files-carry-no-comments-the-reasons-document-holds-each-reason-and-the-comment-gate-reads-both-files.md)).
Beside `colors:check`, whose reach is noted at its lines above,
three of the gates here read more
([0337](0337-the-gates-read-a-spinner-where-its-template-is-stamped-a-chip-written-as-an-attribute-a-router-link-off-a-link-and-a-mix-from-another-module-and-the-page-guard-names-body-classes-and-storage-keys.md)).
`icon-labels:check` has a sixteenth rule, a router link on a link or a button,
and reads a chip written as an attribute; `material:check`'s self-test runs
its whole check, as `analytics:check`'s does; and `busy:check` asks a button
that is filled and disabled while busy for a recorded reading of its arc.
