# 335. The rules files carry no comments, the reasons document holds each reason, and the comment gate reads both files

**Status:** Accepted · **Date:** 2026-12-31 · **Issues:** #621, #716

Reference documentation lives in [../rules-reasons.md](../rules-reasons.md),
[../code-comments.md](../code-comments.md) and [../deploy.md](../deploy.md).

`firestore.rules` and `storage.rules` were the last code in the repository
that explained itself in comments. They were left out of the comment rule
because their language has no JSDoc and their reasons had nowhere to go. The
reasons have a document now, each under the function or the `match` path it
explains, so the comments are gone from both files and the gate fails a new
one. No rule changed.

Narrows a gap of
[0198](0198-code-carries-no-comments-but-jsdoc-and-tool-directives-and-a-gate-holds-it.md):
of the files out of its scope that keep their comments, the two rules files no
longer do. The CI file, the JSONC configs, the plists and the `.strings` files
still do.

Departs from what 0198 rejected, bringing the security rules in, by the way it
named itself: a document of their own first.

Extends
[0316](0316-the-gates-read-a-list-joined-in-code-a-date-printed-past-its-writers-the-stylesheets-own-rules-a-sass-variable-by-its-scope-a-progress-bar-in-a-control-and-an-empty-catch.md)'s
listing check to the kind of file the new reader takes. Keeps
[0077](0077-merges-deploy-what-they-changed.md):
a merge deploys what it changed, these two files included.

## Context

- **Two copies of one reason (#621).** `docs/rules-reasons.md` had been
  written so that the lines could leave, and they had not left. Until then
  each change to a rule was to be explained twice, and nothing compared the
  two.
- **The lines were a third of the file.** `firestore.rules` had 535 comment
  lines of 1,725, thirty more than when 0198 counted them, and
  `storage.rules` 49 of 83.
- **The gate passed both over by name**, with a self-test case that pinned it.

## Decision

### The reasons first

Every comment was read against the document before any was removed, and what
the document lacked was written into it. It now says at its top that the files
carry no comments and that a rule that changes is changed there in the same
commit. What each household rule looks up has a section of its own, since the
app sizes its commits to that count; `docs/household.md` and
`docs/emulator-blind-spots.md`, which had pointed at the rules' comments for
it, point there. A review of the section corrected two statements: how a path
read twice is counted, and which fields an update is judged by.

### Then the lines, and nothing else

`firestore.rules` went from 1,725 lines to 1,175, 535 comments and 15 blank
lines that stood round them, and `storage.rules` from 83 to 34, 49 comments.
With comment and blank lines dropped from the old files and blank lines from
the new, each pair is identical to the byte, the two address patterns that
hold `//` in a string among it.

The rules' own suites read the same before and after: 529 cases on the
emulators. `storage.service.spec.ts` and the ledger contract check still read
the files as text, and neither looked at a comment.

### The gate reads them

`populationOf()` answers `rules` for a `.rules` file wherever it stands, and
the listing check knows the kind. The reader is a small lexer of the rules
language: a string in either quote is text, its escapes followed, and one
nothing closes ends with its line; `//` runs to the line's end and `/* */` to
its first close. Every comment is refused, a `/** */` too, and there is no
directive to spare. `--write` and `--prove` take the files as they take Swift
and shell, line for line outside comments and blanks.

### Where it is held

- `check-comments.mjs --self-test`, 161 cases where there were 156: a `//` or
  a `/*` in a rules string is text, in either quote and past an escaped one; a
  string left open ends with its line; a line, a trailing, an inline and a
  block comment and a `/** */` are each a hit; a strip keeps strings and paths,
  and its proof takes the strip and no other change; and the scope case that
  left the rules out now reads them.
- `npm run comments:check` over the tree, both files in it.
- `firestore-rules.smoke.spec.ts` and `storage.service.smoke.spec.ts` hold what
  the rules refuse, as before.

## What was rejected

- **Leaving the lines and the document side by side.** Two copies that nothing
  compares part ways, and the one beside the rule is the one that gets
  changed.
- **A line in each file that points at the document.** It is a comment, and
  the gate would need a directive for it.
- **A pattern for `//`.** Both address patterns hold one in a string.
- **Letting `/** */` stand above a function in the rules.** No tool reads it
  there, so it is a comment by another spelling.

## Consequences

- A rule is written with its row in `docs/rules-reasons.md` in one commit.
- **The merge that carries this deploys both rule sets**, though neither
  behaves otherwise than the one it replaces: a deploy goes by the files, and
  the files changed.
- Someone who opens a rules file sees no word on why a rule is as it is, and
  has to know of the document. `docs/code-comments.md` names it.

## Known gaps

- **Nothing checks that a changed rule changed its row**, or that a new
  function has one.
- **The proof reads both versions with the gate's own lexer**, so text it took
  for a comment by mistake would be blanked in one and gone from the other.
  The self-test holds the lexer, and the emulator compiles both files when the
  smoke suite starts.
- **The production deploy of the two files is the merge's**, and has not been
  seen from here.
- **The lookup counts are read from the rules, not measured.** The emulator
  does not enforce the limit.
