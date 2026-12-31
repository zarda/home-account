# 198. Code carries no comments but JSDoc and tool directives, and a gate holds it

**Status:** Accepted, implemented · **Date:** 2026-11-27 · **Issues:** #558

Reference documentation lives in [../code-comments.md](../code-comments.md),
the root [../../README.md](../../README.md) (its Scripts table and its CI
order), [../testing.md](../testing.md), [../e2e.md](../e2e.md),
[../dates.md](../dates.md) and [../widget.md](../widget.md).

The tree carried its reasons between the lines of its code. At the merge
base, the files this rule now covers held 24,051 comments that were neither
JSDoc nor a directive any tool reads, in 856 of 1,052 files, beside 5,211
JSDoc blocks. A reason written there is found only by the line it stands
on, moves with every edit around it, and is read by nothing that could say
it has gone stale. This record decides that code carries no comment but
JSDoc on a declaration, a Swift `///` run on one, and a closed list of
directives a tool reads, each with its reason; that what the comments knew is moved into
JSDoc, a spec's title or `withContext`, or the reference doc that owns the
subject before any comment goes; and that `scripts/check-comments.mjs`,
`npm run comments:check`, holds every code file to it, in CI right after
Lint (#558).

A new decision. It applies
[0145](0145-a-class-found-by-reading-becomes-a-gate.md) (*A class found by
reading becomes a gate*): a comment compiles, lints and passes every spec,
so nothing but a gate of its own can refuse one. It keeps as directives the
markers of [0071](0071-direction-comes-from-the-locale-and-physical-css-is-frozen.md)
(`direction:physical`) and
[0164](0164-colours-come-from-theme-tokens-and-a-gate-keeps-them-there.md)
(`colors:allow`), which their gates read out of comments and which must give
their reasons.

## Context

**What the tree held.** Counted at the merge base `6933ef86` with the gate's
own readers, over the files its scope names:

| Population | Files | Refused comments |
|---|---|---|
| Scripts (`.ts`, `.js`, `.mjs`, `.cjs`) | 838 | 21,706 |
| Templates and `src/index.html` | 97 | 381 |
| Stylesheets | 99 | 1,773 |
| Swift | 16 | 175 |
| Shell | 2 | 16 |

The scripts' figure counts every `//` line on its own, the comments of the
components' inline templates and styles, and 369 blocks that look like JSDoc
but document no declaration. Beside them stood 5,211 JSDoc blocks, 82 file
overviews, 285 Swift `///` lines and 60 directives and markers. The survey
that preceded the issue counted about 2,300 comment blocks that stated a
constraint (must, never, before, after, an ADR, an issue, a doc path), 745
of them outside the specs.

**What read comments.** Four things leaned on them:

- `colors:check` and `direction:check` read their markers out of comments
  and fail one with no reason.
- Tailwind reads every non-spec `.ts` and `.html` under `src` as class
  candidates, comments included. A word in a comment ships the utility it
  names: *ring* in a spec comment once shipped `.ring`
  ([0187](0187-repeated-controls-name-their-item-the-upload-area-has-one-button-and-numbers-photos-among-photos-resting-text-is-a-token-sentences-end-in-the-readers-stop-and-a-spec-that-expects-nothing-fails.md)),
  [0195](0195-a-gate-holds-the-test-main-to-the-builders-init-specs-stay-out-of-the-stylesheet-a-lone-date-run-is-silent-and-the-opacity-gate-reads-a-url-in-a-comment-as-a-comment.md)
  took the specs out of what it reads, and one template comment was the only
  source of `.sticky`.
- ESLint's `no-empty` and `@typescript-eslint/no-empty-function` pass a
  block that holds only a comment. Thirty-nine blocks under `src` were legal
  for that reason alone: 35 `catch` blocks, three arrows and one `else`.
- The ten `eslint-disable-next-line` directives kept their reasons in the
  comment lines beside them, where ESLint does not look.

The reference docs also pointed into the code by `path:line`, and every edit
above such a line moved it.

## Decision

**Code carries no comment but JSDoc on a declaration, a Swift `///` run on
one, and a closed list of directives with their reasons. What a comment knew
is moved before the comment goes. `npm run comments:check` fails on any
other comment in the 1,085 files in scope, and CI runs it right after
Lint.**

### What counts as JSDoc

A `/** … */` block that TypeScript attaches to a declaration: a function, a
class, a method or constructor, a property, an accessor, a variable, a
parameter, a type alias, an interface, an enum or one of its members, a
namespace, or a call, construct or index signature, at any depth. One more
block is JSDoc: the first `/** */` standing before a file's first statement,
its overview, whatever that statement is.

TypeScript also attaches a block to an expression statement, a `describe(`
or `it(` call or a loop among them, and reads only the last of several
blocks above one declaration. So the gate asks the public
`ts.getJSDocCommentsAndTags` which block a declaration owns and checks that
declaration's kind against the list above. A block above a call or a loop, a
second block before the first statement, a second block above one
declaration and a block after a decorator are comments in JSDoc's clothes:
the reason one held moves into the case's title, a `withContext` or a named
helper's JSDoc.

In Swift, a run of `///` lines standing directly above a declaration, its
attribute lines allowed between, is the declaration's JSDoc and stays. Any
other `///` is a comment, and so is `// MARK:`, which is Xcode's navigation
and no build or check reads.

Held by the self-test cases *a JSDoc on a declaration inside a function is
JSDoc*, *the one file overview, after a shebang, is JSDoc*, *a `/** */` above
`describe(`, `it(` and a loop is a hit*, *a second `/** */` above one
declaration is a hit*, *a `///` run directly above a Swift declaration
stays* and *a Swift `//`, `// MARK:`, trailing comment and stray `///` are
hits*.

### Which files

Every code file git lists as tracked, or as untracked and not ignored
(`git ls-files --cached --others --exclude-standard`), never a directory
walk: a walk with `--write` would rewrite the gitignored production
environment file whose digest the deploy checks, and a gitignored path named
on the command line is refused, not read. Today that is 1,085 files:

| Where | Files |
|---|---|
| `src/`: non-spec scripts, the testing helpers among them | 389 |
| `src/`: unit, smoke and forced-colours specs | 395 |
| `src/`: templates and `index.html` | 97 |
| `src/`: stylesheets | 100 |
| `scripts/`, its two shell scripts among them | 29 |
| The `.mjs` and `.js` tool scripts under `docs/` | 23 |
| `functions/src/`, its tests among them | 30 |
| The root configs | 5 |
| `public/share-target-sw.js` | 1 |
| Swift, Capacitor's own package aside | 16 |

Out, each for its reason. Files a tool writes and writes again: the Xcode
project, `Package.resolved`, the storyboards, `ios/App/CapApp-SPM/` (whose
`Package.swift` asks not to be edited) and the lockfiles. Data and
configuration formats, which have no declarations to document: YAML, where
`ci.yml`'s 258 `#` lines are the CI file's own documentation, JSON and
JSONC, plists, `.strings`, `.gitignore` and `.npmrc`. The security rules,
`firestore.rules` with 505 `//` lines and `storage.rules` with 47: their
language has no JSDoc, so their reasons would have nowhere to go but a new
document, and `storage.service.spec.ts` reads `storage.rules` as text. Under
`docs/`, everything but the tool scripts, `model-probe/receipts.html`
included.

Held by the self-test's two scope cases: *reads the scripts, functions,
docs tools, root configs, worker, shell and Swift*, and the one beside it
that leaves out data, configuration, the files tools write, the rules and
every file under `docs/` but a tool script.

### The directives that stay

A closed list, each kept with its reason, since the reason is what the next
reader needs and the tool acts on the directive either way:

- `eslint-disable`, `eslint-disable-line` and `eslint-disable-next-line`,
  with the reason after ` -- `, the form ESLint itself parses; and
  `eslint-enable`, which owes none, since the `eslint-disable` that opened
  its block gave it;
- `@ts-expect-error` with its reason;
- `/// <reference … />` and `// @ts-check`, before the first statement, the
  one place TypeScript reads them;
- a JavaScript `/** @type {…} */`, which is a type, not prose;
- the house markers `colors:allow(kind) reason`,
  `colors:allow-start(kind) reason`, `colors:allow-end` and
  `direction:physical reason`, found wherever in a comment the gate that
  reads each finds it.

A shebang is not a comment. A directive with no reason is a hit of the kind
`directive`, and `--write` never deletes one, since that would change what
the tool does. Today the gate keeps 73 directives and markers: ten
`eslint-disable-next-line` lines, each with its reason, two
`@ts-expect-error` lines, `// @ts-check` at the head of `eslint.config.js`,
13 `/// <reference … />` lines, and the house markers.

Held by *each of a script's directives stays*, *a directive with no reason
is a hit*, *an `eslint-enable` stays with no reason of its own, in a script
and a template: it closes a block whose `eslint-disable` gave one* and *a
house marker anywhere in a comment, on any of its lines, stays, as
colors:check and direction:check find it there*.

### What a comment knew moves before it goes

Two steps came before any strip.

**The conversion.** A `//` run standing directly above a module- or
class-level declaration was documentation in the wrong syntax. `--to-jsdoc`
made each such run that declaration's JSDoc, merged into one it already had,
and left a directive or marker in the run as a line comment under the JSDoc
it built: 635 runs in 128 files became JSDoc, 5 of them merged, and every
file printed the same with comments removed
(*docs: comments that stood above declarations become their JSDoc*). The
JSDoc blocks on declarations went from 6,176 to 6,800, the file overviews
from 110 to 115, and the comments left to refuse from 23,627 to 22,084. A
run inside a function body, or a blank line away from its declaration, was
left for the reading.

**The reading.** `--report` listed what was left to read: 2,821 blocks in 597
files. That is every block holding a constraint word (2,517), every block in
JSDoc's clothes whether it held one or not, and the 107 one-line section
labels the conversion had made the JSDoc of the member under them
(*Signals*, *Computed signals*). Each block was read in its file, in 36
chunks, and given one verdict:

| Verdict | Blocks | Where the reason went |
|---|---|---|
| Recorded | 1,716 | Nowhere: an ADR, a reference doc, a JSDoc or a case already said it |
| JSDoc | 559 | The enclosing declaration's JSDoc, or a Swift declaration's `///` lines, two sentences at most |
| Context | 260 | The assertion's `withContext` |
| Title | 23 | The case's title, 18 unit and 5 smoke |
| Doc | 39 | The reference doc that owns the subject: 13 new passages, 26 merged into one there |
| Drop | 221 | Nowhere: narration, or a claim no longer true |
| Flag | 3 | Nowhere yet: the code, not the comment, looked wrong (*Known gaps*) |

Of the 107 labels, 101 were reworded for the member they head, 3 went to a
doc and 3 were dropped. A template's or stylesheet's reason went into its
component class's JSDoc or a doc, so no template or stylesheet changed. A
reason moved into JSDoc under `src` names no Tailwind utility, since
Tailwind reads JSDoc too: *pinned*, not sticky; *clipped*, not
overflow-hidden; *focus indicator*, not the utility's word.

A second reading then took every tenth drop of each chunk (41), every move
into a doc (39), every block called recorded (1,716, each target opened),
every label (107) and every sixth edit (157), and overturned one drop, to
recorded. A re-proof made apart from both readings sampled 60 drops and 40
edits again and found no reason lost and no edit false.

The reading's seven commits touched 348 files, 3,444 lines in and 540 out,
and changed no behaviour: the 152 non-spec files print the same with
comments removed, and 185 of the 187 specs are the same with their case
titles masked and their `withContext` calls left out; the other two differ
only by a string a helper passes on as `withContext`. None of the 23 old
titles is quoted anywhere else.

### The strip is the gate's own tool, and every file proves equal

`--write` deletes each refused comment by its range in the file's own parse,
never by a pattern over raw text: the gates' fixtures hold comment syntax in
strings (475 such literals in the files of the first strip, 372 in the
specs), and a stripper that could not tell would have rewritten them. The
readers are TypeScript's comment ranges, where every comment is the trivia
before a token, so a `//` in a string, a template literal, a regular
expression or a URL is text; Angular's `parseTemplate` with its comment
nodes collected, which also finds the `//` Angular's expression parser drops
from a binding; a lexer for stylesheets and inline `styles:` that knows
strings, an unquoted `url(…)` and `#{…}`; a Swift lexer that knows `"""`
blocks, raw strings, interpolation and nested block comments; and a shell
reader that knows quotes, `$'…'`, heredocs however their delimiters are
quoted, here-strings and arithmetic.

A line holding only comments goes whole, a trailing comment goes with the
blanks before it, and an inline one leaves a space only where two words
would meet. Blank lines change only where something was deleted.

Each file is proved before it is written, and the write refused on any
difference: a script prints the same through TypeScript's printer with
comments removed and parses with no syntax error, its inline templates and
styles masked for that and compared on their own, as a template and as a
stylesheet; a template parses to the same tree, spans left out and each
expression compared in its parsed form; a stylesheet compiles to the same
compressed CSS; a Swift or shell file keeps the same code line for line
outside its comments, and a shell file `bash -n` parsed still parses. The
strip is then read again and refused if the gate still finds a comment in
it other than a directive kept for its reason. `--prove <rev>` runs the same
equalities against an earlier commit.

Held by *--write: nothing inside a string, template or regex token moves*,
*--prove: a deletion that merges two tokens differs*, *--prove: inline
styles are compared as a stylesheet*, *--write refuses a strip that leaves a
comment behind* and *--prove: a shell strip bash no longer parses differs,
though the lexer, taking a `#` in backquotes for a comment, reads its lines
as equal*.

The strip came in four commits, each proved file by file against the commit
before it:

| Commit | Files | Comments | By kind | `--prove` |
|---|---|---|---|---|
| *refactor: the scripts, the tools, the configs, the functions and the share-target worker carry no comments* | 62 of 88 | 1,408 | 1,354 line, 31 trailing, 13 inline, 7 block, 3 in JSDoc's clothes | 60 scripts and 2 shell scripts equal |
| *refactor: the app's code, templates and stylesheets carry no comments* | 389 of 586 | 6,615 | 5,912 line, 379 template, 190 trailing, 112 block, 22 in JSDoc's clothes | 231 scripts, 70 templates and 88 stylesheets equal |
| *refactor: the specs carry no comments* | 367 of 395 | 13,886 | 13,412 line, 335 in JSDoc's clothes, 123 trailing, 9 block, 7 template | 367 equal |
| *refactor: the Swift sources carry no comments but their doc lines* | 13 of 16 | 175 | 163 line, 9 `// MARK:`, 3 trailing | 13 equal |

Together they took 22,084 comments, every one the gate counted in 831 files
at the commit before the first of them, and 26,134 lines. Of the 364 lines
they added, 360 are deleted lines that kept their code and lost a trailing
or inline comment, 3 are blank, and one is a line of the stylesheet gate's
overview, which stopped naming `.sticky` when its record let the utility go.

Around the tool, each strip was proved by the build and the suites against
the commit before it. The base was built twice from the same checkout and
came out byte for byte the same, 161 files. After the scripts' strip the
build was the same in every file but `share-target-sw.js`, a copy of
`public/`'s. After the app's strip the build differed in ways this record
accepts (*Departures from the issue*). The specs and Swift are not bundled,
and after their strips the build was the one before. After the app's strip
and again after the specs', the unit run executed 12,089 of 12,089, the date
run 1,577 in each zone with no `WARN: ` or `ERROR: ` line, and the smoke run
950, as before; after the specs', the smoke date run 61 in each zone. The
functions passed their 185 tests after the scripts' and the app's strips,
and after each strip every gate passed its own number of self-test cases,
the comment gate's 137 among them, and lint passed. For Swift, which CI
does not compile: `npm run test:ios` passed its 59 cases, the widget's two
files typechecked at iOS 15.6, 16.0 and 17.0 by the recipe in
[../widget.md](../widget.md), and an App-scheme build for the simulator
compiled every app-side file, since `test:ios` compiles 8 of the 16.

### The gate first, the sweep last

The gate landed on 21 November in a narrower form, `--added origin/main`,
which failed only a comment on a line the branch added since the merge base
(*feat: a gate reads every comment in the tree and tells JSDoc and tool
directives from the rest*). The wave's feature work was written against it,
comment-free, while the comments of the base still stood, most of them
where the survey had quoted them. The sweep ran on 27 November, after the
feature work and the device runs, on the final base: `origin/main` was
still `6933ef86` when it began and when the gate took the whole tree.
Should `main` move before the merge, the conversion and the strips are cut
again by the tool on the new base, never merged by hand, and the reading's
commits are carried over.

### An old comment is counted against the base's copy of its file

While the gate ran `--added`, git's default diff read untouched
`// --- … ---` markers in `scripts/check-icon-labels.mjs` as deleted and
added again beside new cases, so the gate failed on comments the branch had
never written. Since *fix: the comment gate takes a comment the base already
holds for old, however the diff aligns it*, a refused comment on an added
line is counted by its text, each line trimmed, against the merge base's
copy of its file, a renamed file's read from the path it was renamed from:
of the copies of one text on added lines, as many pass as the base held
beyond those still on unchanged lines. A comment re-aligned, re-indented,
left trailing beside code that changed or moved within its file passes; a
new or reworded text, an extra copy of an old one, and every comment of an
untracked file or of one the base lacks are the branch's. The summary says
how many old comments it let pass. Held by *--added:
an old marker the diff reads as deleted and added again beside a new check(
is old, not the branch's*, *--added: an old line comment and an old block
comment re-indented inside a new block are old* and *--added: a new comment
is the branch's*. The mode stays in the tool for a tree that still holds
comments older than the rule; `npm run comments:check` no longer uses it.

### No block needs a comment to be legal

Before any strip, *refactor: nothing in the tree needs a comment to pass
lint* made the 39 blocks legal on their own. A stripped copy of the tree
before it linted with 39 errors, 36 from `no-empty` and 3 from
`no-empty-function`; after it, with none. `no-empty` takes
`allowEmptyCatch` in `eslint.config.js`, and each of the 35 catches' reasons
now stands in its function's JSDoc: 24 declarations gained one, 8 had theirs
extended for 9 catches, and 2 already said it. The three arrows return
`undefined` (`.catch(() => undefined)`), their reasons in the JSDoc of the
`ngOnInit` that starts them, and the empty `else` in
`GeminiService.filterReasoningContextForAdvice` went, its reason in the
method's JSDoc. Two key codes a comment named in the transaction form's spec
became `DOWN_ARROW` and `END` from `@angular/cdk/keycodes`, and each
directive took its reason after ` -- `. With `allowEmptyCatch: false` the
stripped copy gives 35 `no-empty` errors, and another key swapped in for
either constant turns its closed-select case red.

### Where it lives

`scripts/check-comments.mjs`, 3,346 lines with its 137 self-test cases, in
the house shape of the other gates: a shebang, a JSDoc overview that says
what it cannot see, pure evaluators, a self-test the npm script runs first.
It parses with the project's own TypeScript, Angular compiler and Sass, and
lists files with git, not a walk. Its modes: the default (every refused
comment as `path:line kind`, exit 1 when there is one), `--added <rev>`,
`--report`, `--to-jsdoc`, `--write`, `--prove <rev>`, with `--dry-run` and
`--root <dir>` beside them. It keeps no freeze list.

`npm run comments:check` runs the self-test and then the default mode over
the whole tree (*ci: the comment gate holds the whole tree, right after
lint*), and CI runs it as *Check code carries no comments*, the step after
Lint. The rule, the directive list, what is out and why, where a reason goes
instead and the proof are in [../code-comments.md](../code-comments.md); the
README's Scripts table and its CI order name the step.

## What was rejected

- **Any `/** */` stays where it is.** The survey counted about 340 blocks
  above `describe(`, `it(` and loops. TypeScript attaches them, so a gate
  keyed on "attached" alone passes them, yet they document no declaration:
  they are comments, and their reasons belong in the case.
- **Bringing YAML, JSON, plists, `.strings` or the security rules in.** None
  has a place for a reason but a comment, and the CI file's comments are its
  documentation. The rules would need a document of their own first.
- **Keeping `// MARK:`** as a directive. It is navigation for a reader of
  Xcode, read by no build or check.
- **Stripping mechanically and accepting the loss.** About 2,300 blocks
  stated a constraint. The reading moved 881 reasons that nothing else held
  into JSDoc, cases and docs.
- **A pattern over raw text.** It cannot tell a `//` in a string, a URL or a
  regular expression from a comment, and the gates' fixtures are full of
  them.
- **The sweep first.** Every anchor the survey quoted would have moved, and
  the reasons the feature work read in comments would have been gone before
  that work was done. A pull request of its own, merged first, was the other
  way; the wave stays one pull request.
- **A directory walk**, the shape of the older gates. With `--write`, it
  would rewrite the gitignored production environment file the deploy
  hashes.
- **The step after the ADR index, with the other source gates.** A comment
  compiles and lints, so the gate fails fast right after Lint instead.
- **A statement in each empty `catch`.** Code that does nothing, written to
  satisfy lint; why a catch swallows belongs in its function's JSDoc.
- **A byte-identical stylesheet**, which would have kept one comment alive
  for a utility nothing uses, `.sticky`.
- **A stylesheet proof that compiles as the build does and refuses a lost
  `@charset`.** It would refuse the eleven sources that held a non-ASCII
  character only in a comment, and none can be made to keep the line: Sass
  drops an explicit `@charset` from its input. It ends in accepting the
  difference, or in keeping comments the whole-tree gate then fails.
- **Refreshing the reference docs' line numbers.** The next edit above a
  line breaks the number again; a symbol, a selector or a quoted line is
  found by `grep` for as long as it stands. The ADRs' own anchors are dated
  history and stay as written; `git show` reads one back at its commit.
- **Another diff algorithm for `--added`.** `--minimal`, `--histogram` and
  `--patience` read the moved markers as unchanged, but a re-indented
  comment, or one beside code that changed, sits on an added line under
  every diff; only a count against the base's copy tells old from new.
- **Holding the section labels back from the conversion.** The tool cannot
  tell a label from a description; the reading took each label instead.

## Consequences

- **No comment is left in the 1,085 files.** What stays, measured now:
  7,045 JSDoc blocks on declarations, 132 file overviews, 301 Swift `///`
  lines and 73 directives and markers with their reasons, against 5,211, 82,
  285 and 60 at the merge base.
- **A comment fails CI.** It compiles, lints and passes every spec, and
  `comments:check` names it as `path:line kind` and exits 1.
- **A failing case says why.** The reading wrote 23 titles and 272 new or
  changed `withContext` strings, so a reason that sat beside an assertion is
  now printed with its failure.
- **Tailwind still reads JSDoc.** A word in a JSDoc under `src` ships the
  utility it names, as a comment's did. A comment can no longer, and
  `stylesheet:check` holds the layer to its record, 128 class selectors,
  one fewer than before the strip.
- **The build changed only where a stylesheet did.** The global sheet went
  from 32,355 bytes to 32,309, and the initial-budget warning from 13.48 kB
  over to 13.41 kB over.
- **The functions and the worker change by their comments.** The merge
  redeploys the functions with no change in behaviour
  ([0077](0077-merges-deploy-what-they-changed.md)), and each client installs
  an identical share-target worker once more.
- **Blame passes over the sweep** once a clone is told to.
  `.git-blame-ignore-revs` lists the conversion and the four strips, each
  under its subject; GitHub reads it by itself, and a clone reads it after
  `git config blame.ignoreRevsFile .git-blame-ignore-revs`. A strip cut
  again after a rebase has new ids, and the file follows them.
- **29 reference-doc anchors name a symbol or quote a line now**, 19 in
  [../e2e.md](../e2e.md), 8 in [../testing.md](../testing.md) and 2 in
  [../dates.md](../dates.md), and `icon-labels:check`'s message names the
  split indicator's selector instead of a template line (*docs: reference
  docs point at symbols, not line numbers*). Two anchors into
  `node_modules`, whose lines the lockfile pins, stay.
- **The gates that mask comments keep their maskers.** A JSDoc block is
  still a comment to them, and their fixtures hold comment syntax.
- **Two older Known gaps have almost nothing left to read.**
  [0036](0036-a-user-facing-string-lives-in-the-catalog.md) counts a
  commented-out `t('some.key')` as a reference, and
  [0128](0128-a-material-module-a-template-never-uses-fails-the-build.md)
  passes a module named only inside an HTML comment. With no comment left in
  the code but JSDoc and directives, only JSDoc prose or a directive's reason
  could still carry such a call or name. Neither gate changed.
- **The gate costs** its script, a package script, a CI step, a row in the
  README's Scripts table and a place in its CI order, and
  [../code-comments.md](../code-comments.md). The sweep itself touched 128
  files in the conversion, 348 in the reading and 832 in the strips, none of
  them a change of behaviour.

## What the browser runs found

### Run 1, on 25 November 2026

Emulators only, served from this branch's checkout as it stood then, with
the bundle naming `demo-home-account` alone, as Alex, signed in by a session
record written into the page: Auth, Firestore and Storage, and the Functions
emulator as well for journey 130's second half. The run drove journeys 125
to 131 and the regressions of the journeys before them. The
gate stood in its `--added` form, and no comment had been converted or
stripped yet.

**Found:** nothing in this record's scope. No journey reads a comment, and
nothing this record decides has a browser surface: the gate, the conversion,
the reading and the strip run in node, in lint and in the build. The device
runs on the iPhone simulator, on 26 and 27 November, also drove the tree
before the sweep.

**The swept tree.** At the date of this record no browser or device run has
driven the tree after the sweep. Run 2, below, drove it in the browser on
28 November, and no device run has. What stands for the journeys that only
the strip could change is the build: after the specs and Swift strips it is
the build of the app's strip, whose JavaScript is the build before it but
for the `@charset` lines and the chunk names they move, and whose stylesheet
differs as *Departures from the issue* sets out. For Swift it is the 59
logic tests, the widget's typecheck at three floors and the App-scheme
build, which compiled every app-side file; nothing was installed or
launched.

### Run 2, on 28 November 2026

Emulators only, served from this branch's checkout with the bundle naming
`demo-home-account` alone, as Alex, signed in by his session record: Auth,
Firestore and Storage, and the Functions emulator as well for journey 130's
second half. A first pass drove the swept tree at `e34a7112`, from 19:01 UTC
on 27 November to 00:25 UTC the next day: journeys 125 to 132 but 130's
second half, which its pre-flight stopped, and the regressions of the
journeys before them. A re-drive at `85f9a75d`, from 02:04 to 05:23 UTC,
read again the fixes the first pass had asked for, took again the readings
the first pass had left partial or unquoted, and drove 130's second half.
The pane reported itself hidden throughout both, while its page read
`visible`.

- **What was driven on the swept tree.** Every journey from 125 to 132, and
  of the journeys before them each step whose trigger under *When it runs*
  the branch, from `6933ef86` to `e34a7112`, touched by a change other than
  the strip, unless one of 125 to 131 had already driven it that day: in
  the first pass journeys 86, 101, 112, 114, 121, 122, 123 and 124; in the
  re-drive 100's first step, 101.5 again, 101.6, 120.4, 120.5, 121.10 and
  123.9, steps the first pass had left undriven, had read on another
  element or had not timed.
- **What the build stood in for.** The steps whose triggers only the strip
  touched were not driven: 86.6 and the `/about` half of 86.7, the install
  card, whose template and stylesheet the strip alone changed; and 101.1 to
  101.4 and 101.9, the date adapter, its intl and its parse, the Settings
  format select and the bottom bar's labels, which no commit but the strip
  touched. For them the build stands in, as *When it runs* in
  [../e2e.md](../e2e.md) says.
- **The gate.** The one tracked change of the re-drive, to the
  audit's probes P7 and P8
  ([0207](0207-the-whole-app-is-walked-in-tiers-what-the-size-rule-allows-is-fixed-and-read-again-the-rest-is-drafted-to-file-and-the-device-runs-read-webkit-against-the-emulators.md)),
  read *comments:check: no comment but JSDoc and the listed directives,
  across 1085 files in scope.* before it was committed; the change is in
  each file's opening JSDoc and one expression.

**Found:** nothing in this record's scope. Every defect met is
another record's, and no reading turned on a comment the strip took.

## Departures from the issue

- **The production build's JavaScript is not byte-identical.** After the
  app's strip, 13 of the 129 bundled JavaScript files differed. Seven differ
  by eight lost `@charset "UTF-8";` prefixes of component style strings, and
  six only by the import order and alias suffixes that follow the chunks
  renamed by the seven. Sass heads a stylesheet with that line only when its
  output holds a character outside ASCII, and in eight component styles, one
  of them an inline `styles:`, the only such characters were dashes and
  signs inside `/* */` comments, in the sheets themselves or in the
  `_breakpoints` partial two of them use. Compared alias for alias, 122 files
  are equal, 7 equal but for those eight prefixes, and none differs
  otherwise. A build with the eleven sources that wrote them held back at the
  commit before is byte-identical in all 129 files, so the strip of every
  other file changed no byte of JavaScript.
- **The stylesheet differs by more than `.sticky`.** The global sheet lost
  its own `@charset "UTF-8";` for the same reason, its non-ASCII characters
  having stood in its comments and in those of the `_fonts` partial. Its two
  adjacent `html` rules, the colour scheme and Material's tokens, then
  `font-size: calc(100% * var(--app-font-scale, 1))`, became one once the
  comment that stood between them was gone, since the minifier joins
  neighbouring rules of one selector. No selector was gained, and only
  `.sticky` was lost. The built `index.html` differs, beside its eight
  comments, the blank lines they stood on and the stylesheet's hashed name,
  by its inlined critical CSS, which holds the joined rule, and by the
  preload and `main` names that follow the renamed chunks.

  None of these changes what a browser reads. A component's styles reach
  the page as text, in a `<style>` element or a constructed sheet, where
  `@charset` declares nothing and the style sheet object keeps no rule for
  it: a page in headless Chrome read the same rules with the line and
  without it, in both. The global sheet is fetched as bytes, but every byte
  of it, before the strip and after, is ASCII, so it decodes to the same
  text whether or not a line names UTF-8. The joined `html` rule holds the
  same declarations in the same order, with nothing that stood between them.
  And no class attribute, class binding, `@apply` or string uses `.sticky`;
  the two `position: sticky` declarations, in the transaction list's and
  the transaction row's stylesheets, are written out, not the utility.
- **635 runs became JSDoc, not 759.** The survey counted every `//` block in
  a declaration's leading trivia, a blank line between them included; the
  conversion takes a run standing directly above its declaration, and the
  runs a blank line away went to the reading.
- **Swift held 163 `//` lines, not 165**, beside 9 `// MARK:` lines and 3
  trailing comments, 175 in all, by the gate's count at the merge base and
  at the strip. Its `///` lines stood at 301 when the strip kept them, not
  285: the reading added 17 and removed 1.
- **The reading took more than the blocks that state a constraint**: every
  block in JSDoc's clothes and every section label too, and the second
  reading went past one drop in ten to every move into a doc, every label
  and a sixth of the edits.
- **29 anchors were re-pointed, not 20.** The issue counted the anchors
  written as `path:line` in one piece; read doc by doc, nine more named the
  file or the function first and gave the line apart from it, as a bare
  `:line`.
- **The gate keeps no freeze list at all**, where the issue asks for an
  empty one, and it reads untracked files git would track as well as
  tracked ones.

## Things that only became apparent while building

- **git's default diff moves untouched comments.** Beside new cases in
  `scripts/check-icon-labels.mjs`, it read old `// --- … ---` markers as
  deleted and added again, which made `--added` fail on comments the branch
  never wrote. The work beside those markers was shaped around the
  misreading until the gate counted comments against the base's copy.
- **git prints some paths in C quotes**, a tab, a quote, a backslash and
  other bytes escaped, and `--added` first took such a path as printed, so
  it never read that file's copy at the base. Held by
  *--added: reads a path git prints in C quotes, its tab, quote, backslash
  and other bytes escaped, as the path itself, on either side of a rename*.
- **A heredoc ends where bash says it does.** The shell reader first took
  only a plain word after `<<`, so `--write` would have deleted the bodies of
  `<<\EOF`, `<<'END TEXT'` and `<<""`, and it read `<<<` and a shift inside
  `$[…]` as heredocs. Held by *a shell heredoc ends where bash ends it, at the
  delimiter's word with its quotes removed, however it is quoted or
  spelled*.
- **TypeScript starts a JSDoc tag at any `@` after a blank**, mid-line and
  inside backquotes too. Converted as written, the run above `CLAUDE_MODELS`
  would have marked it `@deprecated`, and an `@Input` or an `@if` in a run
  would have cut a description short at a tag. Such a word now goes in
  backquotes, or takes a backslash where backquotes already hold it (*fix: a
  comment made JSDoc keeps an @ word as prose, not a tag*; *--to-jsdoc:
  TypeScript reads no tag in a JSDoc built from prose, so nothing it builds
  marks a declaration deprecated*).
- **A banner is a rule around a title.** `// ---- Summary ----` would have
  become a declaration's JSDoc, dashes and all (*fix: a rule around a title
  in a comment made JSDoc goes, and the title stays*).
- **Where a run merges matters.** A run under a JSDoc that stood a blank
  line farther up joined a file's header block, and a run above a JSDoc
  came after its words, so a summary that stood first read second (*fix: a
  comment made JSDoc merges only into a JSDoc on the line above it*; *fix: a
  comment merged into the JSDoc under it keeps its place first*).
- **About a hundred runs were section labels**, *Signals* or *Form data*,
  which the conversion made the JSDoc of the first member under them. The
  reading reworded 101 of the 107 for their member.
- **Sass writes `@charset` for a comment's sake**, and the tool's stylesheet
  proof could not see it: Sass compiled compressed drops the comment and the
  line with it, while the build compiles expanded and its minifier keeps the
  line. A partial's comment reaches every stylesheet that uses it, which the
  proof, reading each file with the tree's own partials, cannot show either.
- **A build compares only with a build from the same checkout path.**
  esbuild's hashed names carry input paths; a change that renames `main`
  renames about ninety chunks, since almost every chunk imports it; and a
  worktree shares the main checkout's Angular cache unless `CI=1` turns it
  off. A doubled space between two template words, which Angular collapses,
  never reaches the build at all: only the template proof sees it.
- **A `//` in a spec's inline `styles:` is a Sass comment**:
  `inlineStyleLanguage` is `scss` for Karma's target as well as the
  application's. Two specs' host components lost such lines.
- **A trailing comment that named a value went with it.** The gRPC status
  names beside `TRANSIENT_CODES` in the household ledger cleanup were
  trailing comments with no constraint word, so no reading took them
  (*Known gaps*).
- **One case title said the opposite of its case.** *warns and stays
  unavailable when called with no key* asserted that nothing warned; it is
  now *stays unavailable, and does not warn, when called with no key: that
  branch returns before initialize()*.
- **The reading found code that looked wrong**, three times in a comment
  that no longer described its code and once in a switch that does nothing.
  Nothing was changed (*Known gaps*).

## Known gaps

### The rule

- **The gate cannot read what a comment said, or what a JSDoc says.** A
  JSDoc that narrates, or that the code has left behind, passes; only a
  reading finds it.
- **Tailwind reads JSDoc.** The utility a word in a non-spec JSDoc names
  ships, and this gate does not see it; `stylesheet:check` does.
- **The files out of scope keep their comments**: `ci.yml`'s 258 `#` lines,
  `firestore.rules`'s 505 `//` lines and `storage.rules`'s 47, the JSONC
  tsconfigs, the plists, the `.strings` files and the receipt fixtures page
  under `docs/model-probe/`. The rules' reasons would need a document of
  their own before they could leave.
  *Narrowed by
  [0335](0335-the-rules-files-carry-no-comments-the-reasons-document-holds-each-reason-and-the-comment-gate-reads-both-files.md):
  the rules have that document, their comments are gone, and the gate reads
  both files. The others keep theirs.*
- **A script in a folder the scope does not name is not read.** The scope
  names `src/`, `scripts/`, `functions/src/`, the tool scripts under
  `docs/`, the root, the worker, and shell and Swift files anywhere; a new
  top-level folder of scripts would have to be added to `populationOf`.
  *Closed by
  [0316](0316-the-gates-read-a-list-joined-in-code-a-date-printed-past-its-writers-the-stylesheets-own-rules-a-sass-variable-by-its-scope-a-progress-bar-in-a-control-and-an-empty-catch.md):
  a listed file of a read kind the scope does not reach fails the
  default mode.*
- **Nothing checks that a catch which swallows says why.** `allowEmptyCatch`
  passes any empty `catch`, 35 of them under `src` today, and no lint guard
  pins the option.
  *Closed by
  [0316](0316-the-gates-read-a-list-joined-in-code-a-date-printed-past-its-writers-the-stylesheets-own-rules-a-sass-variable-by-its-scope-a-progress-bar-in-a-control-and-an-empty-catch.md):
  the option is off and pinned, and each of the 34 calls `swallowed`
  with its reason.*

### What the readers cannot see

- **A `//` in a component's `host:` bindings** is read as text, though
  Angular drops it as it does in a template.
  *Closed by
  [0316](0316-the-gates-read-a-list-joined-in-code-a-date-printed-past-its-writers-the-stylesheets-own-rules-a-sass-variable-by-its-scope-a-progress-bar-in-a-control-and-an-empty-catch.md):
  a `[…]` or `(…)` key's value is read as the expression it is.*
- **A JSDoc TypeScript leaves unattached**, after a decorator or inside a
  one-line object literal, is reported as a comment, which is what
  TypeScript makes of it too.
- **The shell reader** still reads a `#` after a blank inside `${…}` as a
  comment, and one inside backquotes as running past the closing backquote;
  `bash -n` refuses the strip that cuts either open. It reads a heredoc
  delimiter in `$'…'` holding an escape bash decodes, `\n` or `\x41`, as the
  letters written, so it runs the heredoc on past the line where bash ends
  it, and a comment in that stretch is not found; nothing in it is cut.
  *Narrowed by
  [0316](0316-the-gates-read-a-list-joined-in-code-a-date-printed-past-its-writers-the-stylesheets-own-rules-a-sass-variable-by-its-scope-a-progress-bar-in-a-control-and-an-empty-catch.md):
  the three are read as bash reads them; a `#` in arithmetic is still
  misread.*
- **The Swift and shell proofs share the gate's lexers.** Text a lexer took
  for a comment by mistake is blanked in one version and gone from the other,
  and the two compare equal; the self-test's literal cases hold the lexers,
  and the Swift compile catches only a strip that leaves code broken.
- **The stylesheet proof compiles compressed, with the tree's partials.** It
  cannot see a lost `@charset`, two rules the minifier joins once a comment
  between them goes, or a partial's effect on its users; only a build
  compared with the build before shows them.
- **The self-test does not run the loops** of the default mode, `--report`
  or `--to-jsdoc`, only the evaluators behind them.
  *Closed by
  [0316](0316-the-gates-read-a-list-joined-in-code-a-date-printed-past-its-writers-the-stylesheets-own-rules-a-sass-variable-by-its-scope-a-progress-bar-in-a-control-and-an-empty-catch.md):
  each loop is run over the scratch repository.*

### The `--added` mode

- **It stays in the tool, unused by the npm script**, with what it cannot
  tell. A move edited past git's rename similarity reads as a new file, so
  all its comments count as the branch's. Its diff reader has a blind spot
  for binary files. A hit can be listed on an old copy's line, which holds
  the same text. Whether an old comment beside changed code is still true
  is the author's to judge.

### Blame

- **A clone told to read `.git-blame-ignore-revs` cannot blame a checkout
  that lacks it.** With `blame.ignoreRevsFile` set, `git blame` stops with
  `fatal: could not open object name list` on an older branch or in another
  worktree of the same clone, which shares the setting. Giving
  `--ignore-revs-file .git-blame-ignore-revs` per call avoids it.

### What the strip took that a name would hold

- **`TRANSIENT_CODES` is seven bare numbers.** In
  `functions/src/household-ledger-cleanup.ts` the set holds 1, 2, 4, 8, 10,
  13 and 14, whose gRPC names (`CANCELLED` to `UNAVAILABLE`) stood in
  trailing comments. Its JSDoc describes in words the failures a later
  delivery can outlast and names no status, and two of the seven,
  `CANCELLED` and `UNKNOWN`, match none of the failures it lists. A named
  constant per status would hold them. Other trailing comments that named a
  value and held no constraint word went the same way, unread.
  *Closed by
  [0284](0284-five-small-holds.md):
  each of the seven has a constant, and the two have a reason to stay. The
  other trailing comments are still unread.*

### Code the reading found wrong

- **The Firebase-warnings smoke case cannot see a changed advisory
  wording.** The header of `silence-firebase-warnings.smoke.spec.ts`, gone
  with the strip, said a new wording in `@angular/fire` would show there as
  a red build. It would not: every smoke file that reaches Firebase calls
  `silenceFirebaseWarnings()` at module scope, so the one-time advisory is
  spent when the bundle loads, before *keeps the injection-context quartet
  silent against the emulators* installs its spy; a wording the stand-in no
  longer drops prints then, and the case stays green. The rest of that
  header is in [0088](0088-the-smoke-harness-owns-the-noise-it-makes.md).
  Capturing the console around the module-scope call would close it.
  *Closed by
  [0315](0315-one-helper-reads-each-job-the-provider-stand-in-reaches-three-pages-and-the-audit-seed-takes-three-flags.md):
  the first silencing keeps what it saw, and the case reads it.*
- **`dateOf` is not the one coercion of a transaction's date.**
  `DuplicateDetectionService` still turns `existing.date` into a `Date` by
  hand in two places, with no fallback to the epoch, and the forecast
  repeats `dateOf`'s body inline (`toDate(t.date) ?? new Date(0)`). Folding
  them onto `dateOf`, as
  [0171](0171-second-copies-fold-into-one-copy-of-each-helper.md) folds
  second copies, would close it.
  *Closed by
  [0284](0284-five-small-holds.md):
  all three call `dateOf`.*
- **The usage-analytics switch stays where a failed save left it.**
  `AnalyticsSettingsComponent.onEnabledChange` only shows the error notice:
  the profile is merged only after a save resolves, so `enabled()` never
  changes, its `[checked]` binding is not dirty, and nothing puts the switch
  back. The case *should report a failed save and keep showing the stored
  value* reads `enabled()` alone, never the switch's state, and passes. The
  reminder and weekly-recap settings revert theirs; the same would close it.
  *Closed by
  [0279](0279-auto-sync-is-read-where-the-queue-drains-and-a-failed-save-puts-the-usage-switch-back.md):
  the switch goes back to the stored choice, and the case reads the switch.*
- **The Auto-sync switch does nothing.**
  `AiSettingsPageComponent.autoSync` is stored with the AI preferences, but
  nothing else reads it: `OfflineQueueService`'s online handler syncs the
  queue whenever the device comes back online with items waiting, whatever
  the switch says. Reading the preference there, or removing the switch,
  would close it.
  *Closed by
  [0279](0279-auto-sync-is-read-where-the-queue-drains-and-a-failed-save-puts-the-usage-switch-back.md):
  the queue reads the preference as the connection comes back, and with it
  off the receipts wait for Sync Now.*

*2026-12-31:* the security rules are in scope. *Out, each for its reason* and
*What was rejected* leave them out for want of a place for their reasons;
`docs/rules-reasons.md` is that place now, so the 535 and 49 comment lines the
two files had by then are gone and the gate refuses a new one
([0335](0335-the-rules-files-carry-no-comments-the-reasons-document-holds-each-reason-and-the-comment-gate-reads-both-files.md)).
The rest of what is out stays out, for the reasons given.
