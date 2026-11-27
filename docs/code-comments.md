# Comments in code

Code in this repository carries no comments. What stays is documentation in the
form tools read as documentation, JSDoc on a declaration and a Swift `///` run
above one, and the short list of directives other tools act on. A reason that
would have been a comment is written where it is read: the declaration's JSDoc,
a spec's title or `withContext`, or the reference doc or ADR that owns the
subject.

The short version: **a comment is either documentation attached to a
declaration, or a directive a tool reads with its reason; anything else is
written somewhere else, and `npm run comments:check` holds the tree to it.**

## The rule

New and changed code carries no `//` comment, no `/* */` block, no `<!-- -->`
template comment, no `//` inside a template's binding, interpolation or handler
(Angular drops it as a comment), and no shell `#` comment. Old comments stay
where they are until the tree is swept, except one a change makes false, which
goes with the change. A comment is never added to make a spec or a gate pass.

Three things in the tree read comments, and each is why the rule needs a gate
rather than a habit:

| What reads comments | What it does with them |
|---|---|
| `colors:check`, `direction:check` | Read their markers out of comments, so those comments stay, each with its reason |
| Tailwind | Reads every non-spec `.ts` and `.html` under `src` as class candidates, comments and JSDoc included: a word in a comment can ship a utility (`.ring` once did; one template comment is today the only source of `.sticky`) |
| ESLint | `no-empty` and `@typescript-eslint/no-empty-function` pass a block that holds only a comment, and 39 blocks in `src` once passed for that reason alone. Now none does: `no-empty` takes `allowEmptyCatch` in `eslint.config.js`, a catch that swallows says why in its function's JSDoc, an arrow that does nothing returns `undefined`, and the one empty `else` is gone. A directive's reason stands after its ` -- `, not in a comment beside it |

## What counts as JSDoc

A `/** … */` block that TypeScript attaches to a declaration: a function, a
class, a method or constructor, a property, an accessor, a variable, a
parameter, a type alias, an interface, an enum or one of its members, a
namespace, or a call, construct or index signature. Depth does not matter: a
JSDoc on a `const` inside a function body is documentation of that `const`.

One more block is JSDoc: the file's overview, the first `/** */` standing
before the first statement, whatever that statement is. The gate scripts' long
headers are that block, and in a spec that opens with `describe(` and no import,
the block above it is the spec's overview, not the suite's comment.

TypeScript also attaches a block to statements, a `describe(` call, an `it(`
call or a loop among them, and reads only the last of several blocks above one
declaration. So "attached" is checked against the declaration kinds above, and
these are comments in JSDoc's clothes:

- a `/** */` above `describe(`, `it(`, `beforeEach(`, a loop or any other
  statement but the file's first; its reason moves into the case's title, a
  `withContext`, or the JSDoc of a named helper;
- a second `/** */` before the first statement;
- a second `/** */` above one declaration;
- a `/** */` after a decorator (`@Input()` then the block), or inside a
  one-line object literal, which TypeScript does not attach either;
- a module overview written after the imports, when the declaration under it
  has its own JSDoc or what follows is not a declaration. Above an undocumented
  declaration, TypeScript attaches it, across a blank line too, and it stays as
  that declaration's JSDoc.

In Swift, a run of `///` lines standing directly above a declaration (attribute
lines such as `@objc` or `@available(…)` may stand between, their arguments
holding strings and parentheses, as in `@available(*, deprecated, message:
"use (b)")`) is the JSDoc and stays. A `///` anywhere else, a `/** */` block
and `// MARK:` are comments. `// MARK:` is Xcode navigation, not a directive any
build or check reads.

## The directives that stay

A closed list. Each is kept only with its reason, because the reason is what
the next reader needs and the tool reads the directive either way.

| Directive | Where | Kept when |
|---|---|---|
| `eslint-disable`, `eslint-disable-line`, `eslint-disable-next-line` | scripts and templates (an inline template too, which `eslint.config.js` lints) | it gives its reason after ` -- `, the form ESLint itself parses |
| `eslint-enable` | scripts and templates | always: it closes a block whose `eslint-disable` gave the reason |
| `@ts-expect-error` | scripts | a reason follows it |
| `/// <reference … />` | scripts | it stands before the first statement, the only place TypeScript reads it |
| `// @ts-check` | scripts | it stands before the first statement |
| a JavaScript `/** @type {…} */`, on one line or several | `.js`, `.mjs`, `.cjs` | always: it is a type, not prose |
| `colors:allow(kind) reason`, `colors:allow-start(kind) reason`, `colors:allow-end` | scripts, templates, stylesheets | the kind and the reason are given on the marker's line (`colors:check` fails an empty reason too, and reads no other line for it) |
| `direction:physical reason` | templates, stylesheets | a reason follows it |

The ESLint pair is read as owing one reason per block, not one per directive:
the `eslint-disable` that opens a block gives it after ` -- `, and the
`eslint-enable` that closes the block owes none of its own, so a bare one stays.

A house marker is found the way the gate that reads it finds it: `colors:check`
takes the first `colors:allow` on each line of a comment and `direction:check`
any `direction:physical` in it, wherever it stands. So a comment that holds a
marker after a word of prose, or on its second line, is a directive and stays.

A shebang is not a comment. A directive with no reason is reported with the
kind `directive`, and `--write` never deletes one: deleting it would change what
the tool does, so it is left for its reason to be written.

## Which files

Every hand-written code file git tracks, and an untracked one git would track:
the gate lists files with `git ls-files --cached --others --exclude-standard` and
never walks a directory. That is what keeps the gitignored
`src/environments/environment.prod-local.ts`, whose bytes the deploy checks
against `environment.prod-local.sha256`, out of every mode that writes, and
`.vscode/environment.ts` with it. Naming an ignored file on the command line is
refused, not read.

In scope:

- `src/**`: scripts, specs, smoke specs, templates, `index.html`, stylesheets, and
  each component's inline `template:` and `styles:`;
- `functions/src/**`, `scripts/**`, and the `.mjs` and `.js` tool scripts under
  `docs/`, which are the only files there the rule names;
- the scripts at the root: `eslint.config.js`, `tailwind.config.js`,
  `postcss.config.js`, `capacitor.config.ts`;
- `public/share-target-sw.js`;
- the shell scripts;
- the Swift sources.

Out, each for a reason:

| Out | Why |
|---|---|
| `project.pbxproj`, `Package.resolved`, the storyboards, `ios/App/CapApp-SPM/`, the lockfiles | Generated: Xcode, SwiftPM, Interface Builder, Capacitor and npm write them, and the next write would put any edit back. CapApp-SPM's `Package.swift` says so on its first lines |
| YAML (`ci.yml`'s 240 `#` lines, Dependabot's), JSON and JSONC (the tsconfigs' two CLI lines each), plists, `.strings`, `.gitignore`, `.npmrc` | Data and configuration formats: no JSDoc, no declarations, and the comments in a workflow file are its documentation |
| `firestore.rules` (505 `//` lines), `storage.rules` (47) | The rules language has no JSDoc, so their reasons would have nowhere to go but a new document; and `storage.service.spec.ts` reads `storage.rules` as text |
| Markdown | Prose, not code |
| `docs/model-probe/receipts.html` | Not on the list. Under `docs/` the scope names only the `.mjs` and `.js` tool scripts, and this page of receipt fixtures, which a probe renders to images, is neither. Naming it brings it in |

## How each file is read

Never by a pattern over raw text: a `//` inside a string, a template literal, a
regular expression or a URL is text, and a stripper that cannot tell would
corrupt the gates' own fixtures, which hold comment syntax in strings.

| Population | Reader |
|---|---|
| `.ts`, `.js`, `.mjs`, `.cjs` | TypeScript's parse. Every comment is the trivia before some token, so the gate reads each token's trivia and nothing else; `ts.getJSDocCommentsAndTags` says which block a declaration owns |
| `.html`, inline `template:` | Angular's `parseTemplate` with `collectCommentNodes`. An inline template is read only in a `@Component` decorator or an `overrideComponent` call's `set` or `add`; a `<!--` in any other string is text. Each expression Angular parsed (a binding, an interpolation, an event handler, an `@let` value, a block's expression) is read for the `//` comment Angular's expression parser drops, by that parser's own rule: the first `//` outside quotes, running to the expression's end or, in an interpolation, to its `}}`. A `//` in a component's `host:` bindings, which Angular drops too, is read as text |
| `.scss`, inline `styles:` | A lexer that follows strings, an unquoted `url(…)` (so `url(//x.test/a.png)` is text) and `#{…}` interpolation |
| Swift | The gate's own copy of the lexer `check-i18n.mjs` reads the widget with, pinned by the gate's self-test rather than by check-i18n's: nested block comments, `"""` blocks, `#"…"#` raw strings and `\( … )` interpolation |
| Shell | A `#` starts a comment only at the start of a word, outside quotes and heredoc bodies, so `$#`, `${#x}` and `a#b` are code. A `$'…'` string runs past its backslash escapes, `\'` among them. A heredoc's body ends where bash ends it, at its delimiter: the word after `<<` or `<<-` with its quotes removed, so `<<\EOF`, `<<E"O"F` and `<<$'EOF'` end at a line `EOF`, `<<'END TEXT'` at `END TEXT` and `<<""` at the first empty line. A `<<<` here-string has no body, and a `<<` inside `$((…))`, `((…))` or `$[…]` is a shift, not a heredoc. A `#` after a blank inside `${…}` is still read as a comment, and one inside backquotes as running past the closing backquote: the proof's `bash -n` refuses the strip that cuts either open. A delimiter in `$'…'` holding an escape bash decodes, `\n` or `\x41`, is read as the letters written (`n`, `x41`), so its body runs on past the line bash ends it at, and a comment in that stretch is not found; nothing in it is cut |

## The gate

`scripts/check-comments.mjs`. Each mode reads one set of files, every file in
scope unless paths are given (a path may be a folder, meaning every file in
scope under it).

| Command | What it does |
|---|---|
| `node scripts/check-comments.mjs` | Lists every comment the rule refuses as `path:line kind`, and fails when there is one |
| `--added <rev>` | Fails only on the branch's own comments: one that touches a line added since `git merge-base <rev> HEAD`, on any of its lines, staged and unstaged changes included, and that the merge base's copy of its file (read with `git show`, a renamed file's from the path the diff renames it from) did not already hold. Comments are compared by their text, each line trimmed, and counted: of the copies of one text on added lines, as many pass as the base held beyond the copies still on unchanged lines, and the later ones fail. So a comment the base's file already holds is old wherever the diff puts it, re-aligned beside new code, re-indented, or beside code that changed, while a new or changed text, and an extra copy of an old one, is the branch's. The text alone is compared, not the comment's kind or place, so one the branch deletes in one place and writes again elsewhere in the same file passes as moved, a line comment written again as a trailing one and one moved into the file's inline template or styles included; one moved into another file is that file's new comment. An untracked file in scope, or one the merge base does not hold, counts as wholly added. Reading from the merge base, not from `rev`, means a line `rev` changed later is never taken for the branch's. The summary counts the old comments it passed |
| `--report [paths]` | One JSON line per block of refused comments: file, line range, kind, text, the constraint words it holds (must, never, do not, before, after, an ADR, an issue, a `docs/` path), the declaration around it, the declaration directly below it, and for a template or stylesheet its component class's file |
| `--to-jsdoc [paths]` | A `//` run standing directly above a module- or class-level declaration becomes that declaration's JSDoc, merged into the one it has (before its tags). A directive or house marker in the run stays a line comment directly above the declaration, under the JSDoc built; a run of directives alone is left alone. A run apart from its declaration by a blank line, or inside a function body, is left too |
| `--write [paths]` | Deletes every refused comment but a directive missing its reason, by its range: a line holding only comments goes whole, a trailing comment goes with the blanks before it, an inline one leaves a space only where two words would meet. Blank lines change only where something was deleted: two or more become one, and one left after an opener, before a closer or at either end of the file goes |
| `--prove <rev> [paths]` | Compares each file with `git show <rev>:<path>` by the equalities below; with no paths, every file in scope that differs from `rev` |
| `--dry-run` | With `--write` or `--to-jsdoc`: proves every file in memory and writes nothing |
| `--root <dir>` | Reads and writes the same repository paths under another directory, such as a copy of the tree in the temp directory |
| `--self-test` | The gate's own must-hit and must-not-hit fixtures for every reader, and the evaluator and check behind each mode: the strip and what refuses its write, every proof, the JSDoc conversion and what refuses it, and `--report`'s rows. Over a scratch repository in the OS temp directory, whose git is never pointed at the caller's repository by a hook's `GIT_DIR`, it runs `--added`; `--write`'s own loop, with and without `--dry-run`, on a file it refuses and one it takes; and `--prove`'s, with no paths and with paths, against `git show`. The loops of the default mode, `--report` and `--to-jsdoc` are not run |

The kinds a refused comment is listed with: `line` (alone on its line),
`trailing` (after code), `inline` (code after it on the same line), `block`,
`jsdoc` (a block in JSDoc's clothes, above), `directive` (a directive missing its
reason), `html`, `expression` (a `//` Angular drops from a template's
expression), `mark` (Swift's `// MARK:`) and `doc` (a Swift `///` standing above
no declaration).

`npm run comments:check` runs the self-test and then the default mode over every
file in scope, and CI runs it right after Lint. The tree has been swept, so
nothing is frozen: any comment the rule refuses fails, an old one as much as a
new one.

Until the sweep, the script ran `--added origin/main` instead, and the mode stays
in the tool for a tree that still holds comments that predate the rule. There, a
branch's own comments are refused, and an old one does not become the branch's
just because git's diff reads its line as added. The diff decides that by how it aligns the two texts, not by what the branch wrote: git's
default diff has read untouched `// --- … ---` markers in
`scripts/check-icon-labels.mjs` as deleted and added again beside new cases, and
a re-indented comment, or one beside code that changed, sits on an added line
under every diff. So `--added` counts each comment against the base's copy of
its file wherever the diff puts it. It compares the text alone, not the
comment's kind or place, so a comment the branch moves within its file passes as
old, written again as a trailing comment or into the file's inline template or
styles too; moved into another file, it is that file's new comment. Whether an
old comment beside changed code, or one moved, is still true is the author's to
judge, as the rule says, since the gate cannot read what a comment says. Run over
the whole tree, the gate needs none of that: nothing old outlives the sweep.

## The proof

`--write` and `--to-jsdoc` prove every file before they write it, and refuse
the write on any difference; `--prove` runs the same equalities against an
earlier commit.

| Population | Equal when |
|---|---|
| Scripts | TypeScript's printer, with comments removed, prints the file the same before and after, and the file parses with no syntax error. One that met a syntax error before is refused too: the parser skips a token it cannot place, so `class A { ) }` and `class A { ] }` print alike. A component's inline `template:` and `styles:` strings are masked for that comparison and compared on their own, as a template and as a stylesheet |
| Templates | The parsed node tree is the same, spans, offsets and `location` strings left out, and each expression's source text with them: its parsed form is compared instead, so deleting an expression's comment proves equal and changing the expression does not |
| Stylesheets | Sass compiles the file to the same compressed CSS |
| Swift, shell | The code is the same line for line, comments blanked, whitespace outside literals collapsed, blank lines dropped; and a shell file that `bash -n` parsed before still parses |

The Swift and shell equality reads both versions with the gate's own lexer, so it
shows only that nothing outside the comments that lexer found has moved. Text the
lexer took for a comment by mistake, a `//` inside a `"""` block say, is blanked
in one version and gone from the other, and the two compare equal. What holds
those lexers is the self-test: its cases read Swift's string forms and the
shell's quotes, `$'…'` strings, heredocs however their delimiters are quoted,
here-strings and arithmetic, and strip a Swift file and a shell script that hold
them. For shell, `bash -n` shares no code with the lexer: a strip that cuts a
quote, a backquote or a `${…}` open no longer parses, and is refused. A line cut
from a heredoc's body still parses, so there only the self-test's heredoc cases
stand between a misread delimiter and a deleted line of data. The Swift compile
around a sweep catches a strip that leaves broken code, but not text cut from
inside a string.

A strip is then read again, and refused when the gate still finds a comment in
the file other than a directive kept for its reason. A second strip deletes only
what that reading finds, so it has nothing left to change, and is not run.

Around the tool, a sweep of the tree is proved by the build and the suites, all
against the commit before it: the production build's JS chunks are
byte-identical (the baseline is built twice first, to show the build repeats);
the built CSS differs only by `.sticky`; `index.html` differs by its comments and
the stylesheet's hashed name; Karma's executed count, the functions' test count
and every gate's self-test count are equal; Swift passes `test:ios`, the
widget's typecheck from [widget.md](widget.md) and an App-scheme simulator build,
since CI compiles no Swift and `test:ios` compiles 8 of its 17 files.

## Before a sweep

What a comment knew is moved before the comment goes. A `//` run directly above
a module- or class-level declaration is documentation in the wrong syntax, and
`--to-jsdoc` makes it that declaration's JSDoc. Of the rest, every block that
`--report` finds holding a constraint word is read, and its reason goes to one
place:

| Where it was | Where its reason goes |
|---|---|
| A script | The enclosing declaration's JSDoc, in two sentences at most |
| A template or a stylesheet | The component class's JSDoc, or the reference doc that owns the subject |
| A spec | The case's title, or the assertion's `withContext` |
| A directive's neighbour | The directive's own reason (` -- reason`, `@ts-expect-error <reason>`) |
| Already recorded in an ADR or a doc | Nowhere: it is dropped |

Narration, a line saying what the next line does, is dropped. One dropped block
in ten, and every move into a doc, is read a second time before the strip. A
reason moved into JSDoc under `src` names no Tailwind utility: pinned, not
sticky; clipped, not overflow-hidden; focus indicator, not the utility's word.

## Blame across the sweep

The commits that only turned comments into JSDoc or deleted them are listed
in `.git-blame-ignore-revs` at the root, each under a line giving its subject.
GitHub's blame view reads that file by itself; a clone's `git blame` reads it
once it is told to:

```bash
git config blame.ignoreRevsFile .git-blame-ignore-revs
```

Blame then passes over those commits: a line that only lost a trailing
comment is put down to the commit that last changed its code, not to the
strip. A strip regenerated after a rebase has new ids, and the file follows
them in the same push.

## Measured, 21 November 2026

Over the branch's tree as the gate landed on it, 1,064 files in scope. 1,052 of
them are at the merge base `6933ef86`; the other 12 are the gate itself and the
eleven `docs/ui-audit/tools` scripts the branch added before it.

| | Files read | Holding a refused comment | Refused comments |
|---|---|---|---|
| Scripts | 850 | 683 | 21,690 (and 10 directives missing a reason) |
| Templates | 97 | 70 (69 under `src/app`, and `index.html`) | 381 |
| Stylesheets | 99 | 88 | 1,773 |
| Swift | 16 | 13 | 175 |
| Shell | 2 | 2 | 16 |

The default mode lists 24,045 comments in 856 files. Kept: 5,364 JSDoc blocks
on declarations, 94 file overviews, 285 Swift `///` lines, and 60 directives and
house markers with their reasons. Refused blocks in JSDoc's clothes: 369, of
which 331 stand above a call (286 `describe(`, 42 `it(`, a `beforeEach(`, an
`afterEach(` and a `registerLocaleData(`), 10 above a loop, 4 above a re-export,
2 on members of a union type, 4 directly above another comment (3 of them above
another JSDoc block) and 18 written after the imports and standing, across a
blank line, above the JSDoc of the declaration under them (most of them module
overviews).

`--write --dry-run` strips every one of those files in memory and proves each
equal, refusing none. `--to-jsdoc --dry-run` turns 643 runs in 128 files into
JSDoc, 3 of them merged into a JSDoc already there, all proved equal. Another 70
runs in the code outside the specs and `docs/`, 43 of them above a declaration
that already has JSDoc, end a blank line above their declaration (or above its
JSDoc), and are left for reading.
