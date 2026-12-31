# Comments in code

Code in this repository carries no comments. What stays is documentation in the
form tools read as documentation, JSDoc on a declaration and a Swift `///` run
above one, and the short list of directives other tools act on. A reason that
would have been a comment is written where it is read: the declaration's JSDoc,
a spec's title or `withContext`, or the reference doc or ADR that owns the
subject; a security rule's is in [rules-reasons.md](rules-reasons.md).

The short version: **a comment is either documentation attached to a
declaration, or a directive a tool reads with its reason; anything else is
written somewhere else, and `npm run comments:check` holds the tree to it.**

The decision, what was rejected and what the sweep found are recorded in
[ADR 0198](ADR/0198-code-carries-no-comments-but-jsdoc-and-tool-directives-and-a-gate-holds-it.md).

## The rule

Code carries no `//` comment, no `/* */` block, no `<!-- -->` template comment,
no `//` inside a template's binding, interpolation or handler (Angular drops it
as a comment), no shell `#` comment, and no `//` or `/* */` in a security rules
file, in any file in scope, old or new: the tree was swept on 27 November 2026,
and the gate holds every file, so a comment fails CI wherever it stands. A
comment is never added to make a spec or a gate pass; a reason that would have
been one is written where *Before a sweep*, below, says.

Three things in the tree read comments, and each is why the rule needs a gate
rather than a habit:

| What reads comments | What it does with them |
|---|---|
| `colors:check`, `direction:check` | Read their markers out of comments, so those comments stay, each with its reason |
| Tailwind | Reads every non-spec `.ts` and `.html` under `src` as class candidates, comments and JSDoc included. A word in a comment could ship a utility: `.ring` once did, and one template comment was the only source of `.sticky` until the strip took it. A word in a JSDoc still can, which is why a reason moved into JSDoc under `src` names no utility, and why `stylesheet:check` holds Tailwind's layer to the 121 class selectors it records |
| ESLint | `no-empty` and `@typescript-eslint/no-empty-function` pass a block that holds only a comment, and 39 blocks in `src` once passed for that reason alone. Now none does: `no-empty` refuses an empty `catch` with every other empty block (`allowEmptyCatch` is off in `eslint.config.js`), a catch that swallows calls `swallowed(error, 'why')` (`core/utils/swallowed.utils.ts`) with the reason as its second argument, an arrow that does nothing returns `undefined`, and the one empty `else` is gone. A directive's reason stands after its ` -- `, not in a comment beside it |

A `catch` that drops a failure on purpose is written
`catch (error) { swallowed(error, 'a refused write costs one repeat next visit'); }`.
The helper does nothing at run time: it prints nothing, so the unit lane's
console floor is untouched, and it changes no control flow, so every site is
the `catch` it was. Lint holds it from both sides. `no-empty` fails an empty
`catch`, in app code and specs alike, and a `no-restricted-syntax` selector
fails a `swallowed(…)` call unless it has exactly two arguments and the
second is a string literal of at least three words: no reason, an empty one,
`'ignored'`, a template literal and a reason held in a constant all fail.
`lint-guards:check` resolves `no-empty` for app code, a spec, a testing
helper and FitTextDirective and fails if `allowEmptyCatch` comes back on, and
lists the reason selector in every population of `.ts` files. What the words
say is a reviewer's question; the rule asks only that they are there. A
promise's `.catch(() => {})` and `.catch(() => undefined)` are arrow
functions, not `catch` blocks, and are not read. `ng lint` reads `src/**`
only: `functions/` and `scripts/` are separate programs outside it
(`functions/src` holds no empty `catch`)
([ADR 0316](ADR/0316-the-gates-read-a-list-joined-in-code-a-date-printed-past-its-writers-the-stylesheets-own-rules-a-sass-variable-by-its-scope-a-progress-bar-in-a-control-and-an-empty-catch.md)).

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

The default mode also reads the whole listing for what the scope misses. A
listed file of a kind one of the readers takes (a script, a template, a
stylesheet, a Swift, shell or rules file) that `populationOf()` does not reach,
and that no entry of `LEFT_OUT` in `scripts/check-comments.mjs` leaves out with
its reason, fails the run, named under the top-level folder it stands in:

```
comments:check: tools/ holds 1 file of a kind the rule reads that its scope does not name: tools/a.mjs.
Name the folder in populationOf() in scripts/check-comments.mjs, or leave the files out in LEFT_OUT there with the reason; see docs/code-comments.md.
```

So a new top-level folder of scripts is read or refused, never passed over,
and so is a script in a part of a known folder the rule does not reach: one
under `functions/` outside `functions/src/`, a second script under `public/`,
a `.ts` under `docs/`. The check runs whatever paths the command was given,
since it is about the listing, not about the files asked for. `LEFT_OUT` has
two entries today: the `.html` pages under `docs/`, which are
documents a probe or an audit renders, and the Swift package Capacitor
generates under `ios/App/CapApp-SPM/`.

In scope:

- `src/**`: scripts, specs, smoke specs, templates, `index.html`, stylesheets, and
  each component's inline `template:` and `styles:`;
- `functions/src/**`, `scripts/**`, and the `.mjs` and `.js` tool scripts under
  `docs/`, which are the only files there the rule names;
- the scripts at the root: `eslint.config.js`, `tailwind.config.js`,
  `postcss.config.js`, `capacitor.config.ts`, `karma.forced-colors.conf.cjs`,
  `karma.reduced-motion.conf.cjs`;
- `public/share-target-sw.js`;
- the shell scripts;
- the security rules, `firestore.rules` and `storage.rules`;
- the introduction's template, stylesheet and script under `landing/`;
- the Swift sources, Capacitor's own package under `ios/App/CapApp-SPM/`
  aside.

That is 1,245 files on 31 December 2026: under `src`, 446 non-spec scripts (the
testing helpers among them), 472 unit, smoke and forced-colours specs, 98
templates and `index.html`, and 107 stylesheets; 38 under `scripts/`, its two
shell scripts among them; 25 tool scripts under `docs/`; 31 under
`functions/src/`; the 6 root scripts; the worker; 3 under `landing/`; the 2
rules files; and 16 Swift sources.

The rules files were out until that day, since the rules language has no JSDoc
and their reasons had nowhere to go. [rules-reasons.md](rules-reasons.md) is
where they went, by function and `match` path, and then the lines left both
files, 535 from `firestore.rules` and 49 from `storage.rules`, no other line
changed (#621). A comment in one now fails the gate; a reason for a rule is
written in that document in the commit that writes the rule.

Out, each for a reason:

| Out | Why |
|---|---|
| `project.pbxproj`, `Package.resolved`, the storyboards, `ios/App/CapApp-SPM/`, the lockfiles | Tools write them: Xcode, SwiftPM, Interface Builder, Capacitor and npm, and the next write would put any edit back. CapApp-SPM's `Package.swift` says so on its first lines |
| YAML (`ci.yml`'s 318 `#` lines, the setup action's 20, Dependabot's), JSON and JSONC (the tsconfigs' two CLI lines each), plists, `.strings`, `.gitignore`, `.npmrc` | Data and configuration formats: no JSDoc, no declarations, and the comments in a workflow file are its documentation |
| Markdown | Prose, not code |
| `docs/model-probe/receipts.html` | Left out by name: `LEFT_OUT` in the gate leaves the `.html` pages under `docs/` unread, as documents a probe or an audit renders. Under `docs/` the scope names only the `.mjs` and `.js` tool scripts; a `.ts` or a `.scss` there would fail the listing check until it is named |

## How each file is read

Never by a pattern over raw text: a `//` inside a string, a template literal, a
regular expression or a URL is text, and a stripper that cannot tell would
corrupt the gates' own fixtures, which hold comment syntax in strings.

| Population | Reader |
|---|---|
| `.ts`, `.js`, `.mjs`, `.cjs` | TypeScript's parse. Every comment is the trivia before some token, so the gate reads each token's trivia and nothing else; `ts.getJSDocCommentsAndTags` says which block a declaration owns |
| `.html`, inline `template:` | Angular's `parseTemplate` with `collectCommentNodes`. An inline template is read only in a `@Component` decorator or an `overrideComponent` call's `set` or `add`; a `<!--` in any other string is text. Each expression Angular parsed (a binding, an interpolation, an event handler, an `@let` value, a block's expression) is read for the `//` comment Angular's expression parser drops, by that parser's own rule: the first `//` outside quotes, running to the expression's end or, in an interpolation, to its `}}`. The value of each `[…]` and `(…)` key in the `host:` of a `@Component` or `@Directive` decorator is an expression too, and is read by the same rule, as the string it is: `'[class.on]': 'on() // why'` is a hit of kind `expression` on the binding's line. A key that binds nothing (`class`, `'data-href'`) holds text, and so does a `//` inside a string in the expression (`"'https://x.test/a'"`). A `host` object outside those decorators is not read. `--write` refuses a file holding such a comment, since the string it stands in prints differently once cut: it is deleted by hand. Where the string holds a backslash escape the hit stands at the value's first line |
| `.scss`, inline `styles:` | A lexer that follows strings, an unquoted `url(…)` (so `url(//x.test/a.png)` is text) and `#{…}` interpolation |
| Swift | The gate's own copy of the lexer `check-i18n.mjs` reads the widget with, pinned by the gate's self-test rather than by check-i18n's: nested block comments, `"""` blocks, `#"…"#` raw strings and `\( … )` interpolation |
| Shell | A `#` starts a comment only at the start of a word, outside quotes and heredoc bodies, so `$#`, `${#x}` and `a#b` are code. A `$'…'` string runs past its backslash escapes, `\'` among them. A heredoc's body ends where bash ends it, at its delimiter: the word after `<<` or `<<-` with its quotes removed, so `<<\EOF`, `<<E"O"F` and `<<$'EOF'` end at a line `EOF`, `<<'END TEXT'` at `END TEXT` and `<<""` at the first empty line. A `<<<` here-string has no body, and a `<<` inside `$((…))`, `((…))` or `$[…]` is a shift, not a heredoc. Inside `${…}`, which the first `}` outside a quote closes, a `#` is text wherever it stands (`${x:- #b}`, `${x/ #/y}`), on one line or several; a `$(…)` or backquotes opened inside hold commands again, and a comment there is a comment. Inside backquotes a comment ends at the closing backquote when that comes before the line's end, since bash cuts the backquoted text out before it reads it: in `` echo `echo a # b` c `` the comment is `# b`, and a strip leaves `` echo `echo a` c ``. A delimiter in `$'…'` is decoded as bash decodes it (the letter escapes, octal, `\xHH`, `\uHHHH`, `\UHHHHHHHH`, `\cX`; any other keeps its backslash), so `<<$'\x41'` ends at a line `A`, and one that decodes to two lines, `<<$'E\nF'`, matches no line and runs to the end of the file, in bash as here. Still misread: a `#` after a blank inside `$((…))` or `((…))` is taken for a comment, and the proof's `bash -n` refuses the strip that cuts it open; nothing inside `"…"` is looked at, so a comment in a `$(…)` or backquotes standing in double quotes is not found; and a `#` that a backslash and a newline join to the word before it is taken for a comment |
| `.rules` | A lexer that knows the rules language's two quotes and their escapes, so the `//` of `'https?://.*'` is text; a string nothing closes ends with its line, so the comments under it are still found. `//` runs to the line's end and `/* */` to its first close. Every comment is refused, a `/** */` too, and no directive is read there. A path is code |

## The gate

`scripts/check-comments.mjs`. Each mode reads one set of files, every file in
scope unless paths are given (a path may be a folder, meaning every file in
scope under it). The script runs when node is given its own path or a
symlink to it: the module's file and the path node was given are compared
with the links in both resolved.

| Command | What it does |
|---|---|
| `node scripts/check-comments.mjs` | Lists every comment the rule refuses as `path:line kind`, and fails when there is one |
| `--added <rev>` | Fails only on the branch's own comments: one that touches a line added since `git merge-base <rev> HEAD`, on any of its lines, staged and unstaged changes included, and that the merge base's copy of its file (read with `git show`, a renamed file's from the path the diff renames it from) did not already hold. Comments are compared by their text, each line trimmed, and counted: of the copies of one text on added lines, as many pass as the base held beyond the copies still on unchanged lines, and the later ones fail. So a comment the base's file already holds is old wherever the diff puts it, re-aligned beside new code, re-indented, or beside code that changed, while a new or changed text, and an extra copy of an old one, is the branch's. The text alone is compared, not the comment's kind or place, so one the branch deletes in one place and writes again elsewhere in the same file passes as moved, a line comment written again as a trailing one and one moved into the file's inline template or styles included; one moved into another file is that file's new comment. An untracked file in scope, or one the merge base does not hold, counts as wholly added, and so does a file moved and edited past git's rename similarity, which the diff reads as new. Reading from the merge base, not from `rev`, means a line `rev` changed later is never taken for the branch's. The summary counts the old comments it passed. A binary file in the diff is a blind spot of its reader |
| `--report [paths]` | One JSON line per block of refused comments: file, line range, kind, text, the constraint words it holds (must, never, do not, before, after, an ADR, an issue, a `docs/` path), the declaration around it, the declaration directly below it, and for a template or stylesheet its component class's file |
| `--to-jsdoc [paths]` | A `//` run standing directly above a module- or class-level declaration becomes that declaration's JSDoc, merged into the one it has (before its tags). A directive or house marker in the run stays a line comment directly above the declaration, under the JSDoc built; a run of directives alone is left alone. A run apart from its declaration by a blank line, or inside a function body, is left too |
| `--write [paths]` | Deletes every refused comment but a directive missing its reason, by its range: a line holding only comments goes whole, a trailing comment goes with the blanks before it, an inline one leaves a space only where two words would meet. Blank lines change only where something was deleted: two or more become one, and one left after an opener, before a closer or at either end of the file goes |
| `--prove <rev> [paths]` | Compares each file with `git show <rev>:<path>` by the equalities below; with no paths, every file in scope that differs from `rev`, and with `--root` and no paths, every file in scope that stands under the root, changed or not. A file `rev` does not hold is counted apart, not failed |
| `--dry-run` | With `--write` or `--to-jsdoc`: proves every file in memory and writes nothing |
| `--root <dir>` | Reads and writes the same repository paths under another directory, such as a copy of the tree in the temp directory |
| `--self-test` | The gate's own must-hit and must-not-hit fixtures for every reader, and the evaluator and check behind each mode: the strip and what refuses its write, every proof, the JSDoc conversion and what refuses it, and `--report`'s rows, 161 cases today. Over a scratch repository in the OS temp directory, whose git is never pointed at the caller's repository by a hook's `GIT_DIR`, it runs `--added`; `--write`'s own loop, with and without `--dry-run`, on a file it refuses and one it takes; `--prove`'s, with no paths and with paths, against `git show`; and, from the listing git gives down to what is printed, written and returned, the default mode's loop (comments found, none found, a folder the scope does not name, both at once), `--report`'s and `--to-jsdoc`'s, with and without `--dry-run`. The command line's own parse and the exit code set from a loop's answer are not run |

The kinds a refused comment is listed with: `line` (alone on its line),
`trailing` (after code), `inline` (code after it on the same line), `block`,
`jsdoc` (a block in JSDoc's clothes, above), `directive` (a directive missing its
reason), `html`, `expression` (a `//` Angular drops from a template's
expression), `mark` (Swift's `// MARK:`) and `doc` (a Swift `///` standing above
no declaration).

`npm run comments:check` runs the self-test and then the default mode over every
file in scope, and CI runs it as *Check code carries no comments*, the step
right after Lint: a comment compiles and lints, so the gate fails fast there.
The tree has been swept, so nothing is frozen: any comment the rule refuses
fails, an old one as much as a new one, and the gate keeps no freeze list.

Until the sweep, the script ran `--added origin/main` instead, and the mode stays
in the tool for a tree that still holds comments that predate the rule. There, a
branch's own comments are refused, and an old one does not become the branch's
just because git's diff reads its line as added. The diff decides that by how
it aligns the two texts, not by what the branch wrote: git's default diff,
myers, read untouched `// --- … ---` markers in
`scripts/check-icon-labels.mjs` as deleted and added again beside new cases,
where `--minimal`, `--histogram` and `--patience` read them as unchanged; and
a re-indented comment, or one beside code that changed, sits on an added line
under every diff. So `--added` counts each comment against the base's copy of
its file wherever the diff puts it, rather than trusting another diff
algorithm. It compares the text alone, not the comment's kind or place, so a
comment the branch moves within its file passes as old, written again as a
trailing comment or into the file's inline template or styles too; moved into
another file, it is that file's new comment. Whether an old comment beside
changed code, or one moved, is still true is the author's to judge, since the
gate cannot read what a comment says. Run over the whole tree, the gate needs
none of that: nothing old outlives the sweep.

## The proof

`--write` and `--to-jsdoc` prove every file before they write it, and refuse
the write on any difference; `--prove` runs the same equalities against an
earlier commit.

| Population | Equal when |
|---|---|
| Scripts | TypeScript's printer, with comments removed, prints the file the same before and after, and the file parses with no syntax error. One that met a syntax error before is refused too: the parser skips a token it cannot place, so `class A { ) }` and `class A { ] }` print alike. A component's inline `template:` and `styles:` strings are masked for that comparison and compared on their own, as a template and as a stylesheet |
| Templates | The parsed node tree is the same, spans, offsets and `location` strings left out, and each expression's source text with them: its parsed form is compared instead, so deleting an expression's comment proves equal and changing the expression does not |
| Stylesheets | Sass compiles the file to the same compressed CSS |
| Swift, shell, rules | The code is the same line for line, comments blanked, whitespace outside literals collapsed, blank lines dropped; and a shell file that `bash -n` parsed before still parses. A shell file `bash -n` did not parse before is refused: nothing can be proved of it |

The Swift, shell and rules equality reads both versions with the gate's own
lexer, so it shows only that nothing outside the comments that lexer found has
moved. Text the lexer took for a comment by mistake, a `//` inside a `"""`
block say, is blanked in one version and gone from the other, and the two
compare equal. What holds those lexers is the self-test: its cases read Swift's
string forms and the shell's quotes, `$'…'` strings, heredocs however their
delimiters are quoted, here-strings and arithmetic, and the rules' two quotes,
and strip a Swift file, a shell script and a rules file that hold them. For the
rules, the emulator compiles both files when the smoke suite starts, and
`ledger:check` and the functions' tests read `firestore.rules` as text. For
shell, `bash -n` shares no code with the lexer: a strip that cuts a quote or an
arithmetic `((…))` open no longer parses, and is refused. A comment cut at a
closing backquote is compared with the blanks before it taken too, as the strip
takes them, so the blank a strip removes before the backquote is not read as a
change. A line cut from a heredoc's body still parses, so there only the
self-test's heredoc cases stand between a misread delimiter and a deleted line
of data. The Swift compile around a sweep catches a strip that leaves broken
code, but not text cut from inside a string.

A strip is then read again, and refused when the gate still finds a comment in
the file other than a directive kept for its reason. A second strip deletes only
what that reading finds, so it has nothing left to change, and is not run.

Around the tool, a sweep of the tree is proved by the build and the suites, all
against the commit before it. The baseline is built twice first, to show the
build repeats byte for byte, and each build runs with `CI=1` from the same
checkout path, since esbuild's hashed names carry input paths and a worktree
otherwise shares the main checkout's Angular cache. Then the production
build's JavaScript must be the build before it, and the built CSS must lose
no selector but what the strip meant to take; `index.html` differs by its
comments and the stylesheet's hashed name; Karma's executed count, the
functions' test count and every gate's self-test count are equal; Swift
passes `test:ios`, the widget's typecheck from [widget.md](widget.md) and an
App-scheme simulator build, since CI compiles no Swift and `test:ios`
compiles 8 of the 16 Swift files the rule reads.

**What the build showed, and what it accepted.** The sweep's build differed
from the one before in more than its comments, and none of the difference
reaches what a browser reads:

- **`@charset` lines.** Sass heads a stylesheet with `@charset "UTF-8";`
  only when its output holds a character outside ASCII. In eight component
  styles, one of them an inline `styles:`, the only such characters were
  dashes and signs in `/* */` comments, in the sheets themselves or in the
  `_breakpoints` partial, so 7 of the 129 JavaScript files lost 8 such
  prefixes of component style strings, and 6 more changed only by the import
  order and alias suffixes of the chunks those renamed. A component's styles
  reach the page as text, in a `<style>` element or a constructed sheet,
  where `@charset` declares nothing, and headless Chrome read the same rules
  with the line and without it. A build with the eleven sources that wrote
  the line held back was byte-identical in all 129 files.
- **The global sheet.** It lost its own `@charset` for the same reason, its
  non-ASCII characters having stood in its comments and the `_fonts`
  partial's; every byte of it, before the strip and after, is ASCII, so it
  decodes to the same text. Its two adjacent `html` rules became one once
  the comment between them went, since the minifier joins neighbouring
  rules of one selector, the same declarations in the same order. And
  `.sticky` went, the utility the stripped comment alone had shipped: no
  class attribute, class binding, `@apply` or string uses it, and the two
  `position: sticky` declarations the transaction list's and row's
  stylesheets held then were written out (the row's has gone since). No selector was gained. The sheet went from
  32,355 bytes to 32,309.
- **What the tool's proof cannot see.** It compiles each stylesheet
  compressed, with the tree's own partials, so a lost `@charset`, two rules
  joined once a comment between them goes, and a partial's effect on the
  sheets that use it show only in a build compared with the build before.
  A doubled space between two template words, which Angular collapses, is
  the reverse: it never reaches the build, and only the template proof
  sees it.

## Before a sweep

What a comment knew is moved before the comment goes. A `//` run directly above
a module- or class-level declaration is documentation in the wrong syntax, and
`--to-jsdoc` makes it that declaration's JSDoc. Of the rest, every block that
`--report` finds holding a constraint word is read, and so is every block in
JSDoc's clothes, and every one-line section label (*Signals*, *Form data*)
the conversion made the JSDoc of the member under it, since the tool cannot
tell a label from a description. Each reason goes to one place:

| Where it was | Where its reason goes |
|---|---|
| A script | The enclosing declaration's JSDoc, in two sentences at most |
| A template or a stylesheet | The component class's JSDoc, or the reference doc that owns the subject |
| A spec | The case's title, or the assertion's `withContext` |
| A security rules file | Its function's or `match` block's row in [rules-reasons.md](rules-reasons.md) |
| A directive's neighbour | The directive's own reason (` -- reason`, `@ts-expect-error <reason>`) |
| Already recorded in an ADR, a doc, a JSDoc or a case | Nowhere: it is dropped |
| A section label | Reworded for the member it heads, or dropped |

Narration, a line saying what the next line does, is dropped, and so is a
claim no longer true. Where the code, not the comment, looks wrong, nothing
is changed: it is flagged for an issue of its own. One dropped block in ten,
and every move into a doc, is read a second time before the strip. A reason
moved into JSDoc under `src` names no Tailwind utility: pinned, not sticky;
clipped, not overflow-hidden; focus indicator, not the utility's word. A
case's reworded title or new `withContext` changes no behaviour: the reading
is proved like the strip, the non-spec files printing the same with comments
removed and the specs the same with their titles masked and their
`withContext` calls left out.

## Blame across the sweep

The commits that only turned comments into JSDoc or deleted them, the
conversion and the four strips, are listed in `.git-blame-ignore-revs` at the
root, each under a line giving its subject. GitHub's blame view reads that
file by itself; a clone's `git blame` reads it when it is named:

```bash
git blame --ignore-revs-file .git-blame-ignore-revs <path>
```

Blame then passes over those commits: a line that only lost a trailing
comment is put down to the commit that last changed its code, not to the
strip. A strip regenerated after a rebase has new ids, and the file follows
them in the same push.

Name the file per call rather than setting `blame.ignoreRevsFile` in the
clone's configuration. With the setting, `git blame` stops with
`fatal: could not open object name list: .git-blame-ignore-revs` on any
checkout that lacks the file, an older branch or another worktree of the same
clone, which shares the setting, and an empty `--ignore-revs-file ""` on the
command line does not get past it.

## Measured, 27 November 2026

**Before the sweep.** The gate's readers today, run over the merge base
`6933ef86`, find 24,051 refused comments in 856 of the 1,052 files in scope
there:

| | Files read | Holding a refused comment | Refused comments |
|---|---|---|---|
| Scripts | 838 | 683 | 21,706, 10 of them directives missing a reason |
| Templates | 97 | 70 | 381 |
| Stylesheets | 99 | 88 | 1,773 |
| Swift | 16 | 13 | 175 |
| Shell | 2 | 2 | 16 |

By kind: 22,778 `line`, 391 `html` (the components' inline templates
included), 369 `jsdoc`, 348 `trailing`, 131 `block`, 15 `inline`, 10
`directive` and 9 `mark`. Kept beside them: 5,211 JSDoc blocks on
declarations, 82 file overviews, 285 Swift `///` lines, and 60 directives and
house markers with their reasons. When the gate landed on 21 November, over
the branch's tree of 1,064 files, its first readers listed 24,045; of the
369 blocks in JSDoc's clothes, 331 stood above a call (286 `describe(`, 42
`it(`, a `beforeEach(`, an `afterEach(` and a `registerLocaleData(`), 10
above a loop, 4 above a re-export, 2 on members of a union type, 4 directly
above another comment and 18 written after the imports, a blank line above
the JSDoc of the declaration under them.

**The sweep.** Each step was a commit of its own, cited here by subject:

- *refactor: nothing in the tree needs a comment to pass lint* made the 39
  blocks lint passed only for their comment legal on their own: 35 empty
  `catch` blocks under `allowEmptyCatch`, each reason in its function's
  JSDoc, three arrows returning `undefined` and one empty `else` gone. A
  stripped copy of the tree before it linted with 39 errors, after it with
  none.
- Since then the 34 empty `catch` blocks left in `src` each call
  `swallowed(error, '…')`, and `allowEmptyCatch` is off: the reason that
  stood in the function's JSDoc is also on the line that drops the failure,
  and a new `catch` cannot be written empty.
- *docs: comments that stood above declarations become their JSDoc*:
  `--to-jsdoc` turned 635 runs in 128 files into JSDoc, 5 of them merged
  into one already there, every file proved equal. JSDoc blocks went from
  6,176 to 6,800 and the comments left to refuse from 23,627 to 22,084.
- The reading, in seven commits: 2,821 blocks in 597 files, read in their
  files in 36 chunks, every block holding a constraint word (2,517), every
  block in JSDoc's clothes and the 107 section labels. Each took one
  verdict: 1,716 already recorded, 559 to JSDoc, 260 to a `withContext`, 23
  to a case's title, 39 to a reference doc, 221 dropped, and 3 flagged
  where the code looked wrong. Of the labels, 101 were reworded, 3 went to
  a doc and 3 were dropped. A second reading took every tenth drop of each
  chunk, every move into a doc, every block called recorded, every label
  and every sixth edit, and overturned one drop; a re-proof made apart from
  both sampled 60 drops and 40 edits and found no reason lost.
- Four strips, each proved file by file against the commit before it:
  1,408 comments from the scripts, tools, configs, functions and worker;
  6,615 from the app's code, templates and stylesheets; 13,886 from the
  specs; and 175 from the Swift sources, 163 `//` lines, 9 `// MARK:` and
  3 trailing. Together 22,084 comments, every one the gate counted then,
  in 831 files.

**When it was done.** `npm run comments:check` passed its 137 self-test cases
of that day and found no refused comment in the 1,085 files then in scope. Kept: 7,045 JSDoc blocks on
declarations, 132 file overviews, 301 Swift `///` lines (the reading added 17
and removed 1) and 73 directives and house markers with their reasons: ten
`eslint-disable-next-line` lines, two `@ts-expect-error`, `// @ts-check` at
the head of `eslint.config.js`, 13 `/// <reference … />` lines, and the
markers `colors:check` and `direction:check` read.
