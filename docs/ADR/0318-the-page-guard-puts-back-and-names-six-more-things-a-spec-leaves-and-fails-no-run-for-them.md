# 318. The page guard puts back and names six more things a spec leaves, and fails no run for them

**Status:** Accepted · **Date:** 2026-12-29 · **Issues:** #621

Reference documentation lives in [../testing.md](../testing.md).

The page guard read `<html>`'s four app classes, the font scale, the
language and the scroll, and nothing else. A spec that left a node on
`<body>`, an overlay open, focus on a node, `<html dir>`, the document's
title or the theme-color meta changed handed that page to whichever spec
the order put next, and nothing said so. The guard now reads those six,
puts each back before the next spec, and names the spec that left it in
one line at the run's end. None of the six fails a run. No screen of the
app changes.

Narrows a gap of
[0205](0205-a-page-guard-puts-the-page-back-between-specs-tailwinds-layer-is-held-to-a-record-the-date-run-fails-on-a-warning-the-stylesheet-gates-step-over-an-unquoted-url-and-an-axe-pass-that-skipped-a-rule-is-refused.md):
of the things its guard gap lists as unread, six are now read, put back
and named; a timer, storage and a class on `<body>` are still not.

## Context

- **What 0205 left.** Its Known gaps list what the guard does not name: nodes
  in body, an open overlay, a timer, storage, the title, focus, `lang` or
  `dir`, a class on body, and the theme-color meta.
  [0232](0232-a-japanese-heading-or-label-leaves-no-character-alone-on-a-line.md)
  added `lang`, put back quietly.
- **A module kept between cases.** A spec that sets `teardown: {
  destroyAfterEach: false }` never lets its injector go. Its overlay
  container stays in `<body>` with whatever is open in it, its router's
  last title stands, and its later cases read them: the emulator lane's
  page helper keeps its module for every case. 0205 gave such a module one
  allowance, in what the guard reads: never `<html>`'s whole class list,
  since `cdk-global-scrollblock` stays while a kept module keeps its
  dialog open.
- **The cost of a step.** The guard runs before each of about 16,330 cases.
- **What the runs held.** Before any spec was changed, the widened guard
  named 39 specs in a full `test:ci`, every one for the title alone: 33 in
  `page-arrival.service.spec.ts` and six in `app.routes.spec.ts`, the two
  that navigate through the real title strategy. The emulator lane named
  two more, for the title again: the two cases of
  `dashboard-shutdown.smoke.spec.ts`, which tears its module down where
  the lane's other specs keep theirs. No spec left a node, an overlay,
  focus, a direction or a theme-color meta.

## Decision

### Six more readings, each put back

`pageSnapshot` in `core/services/testing/page-state.ts` also holds:

| Reading | What is held | Put back by |
|---|---|---|
| `nodes` | `<body>`'s own child nodes, by identity | taking off each node the snapshot lacks |
| `overlay` | each child of every `.cdk-overlay-container`, by identity | taking each one the snapshot lacks out of its container |
| `focus` | the element that holds focus, or none when `<body>` does | `blur()` on a node that did not hold it |
| `dir` | `<html dir>` | the attribute as it was, taken off when it was unset |
| `title` | `document.title` | the title as it was |
| `theme-color` | each `meta[name="theme-color"]` with its content | the content as it was, a meta the spec added taken out, one it took away put back in `<head>` |

A node taken off `<body>` and focus gone back to `<body>` are no change:
only what a spec leaves behind is read. `putWholePageBack` puts back the
six with the five the guard already put back; `putPageBack` keeps its
meaning, the classes, the scale, the language and the scroll, which is
what `keepTheThemeWhereFound` calls for a describe that keeps its module.

### Named at the run's end, and no failure

`leftBehindNotice` prints one line through the console Karma captures,
once, in the guard's top-level `afterAll`: *[page guard] N specs left the
page changed beside what fails a run. Each was put back before the next
spec; fix each at its cause:*, then a line for each spec with what it
left. A run that names none prints nothing, so a green run gains no
`LOG: ` line. A class or a scale left behind still fails the run through
`leftBehindFailure`, and a scroll and a language are still put back
quietly, as 0205 and 0232 decided.

### A module kept between cases is exempt from the six

The guard's top-level `afterEach` runs before TestBed's own, while the
spec's module still stands, and asks TestBed whether it is kept
(`keepsItsModule`, by `shouldTearDownTestingModule`, the question
TestBed's own hooks ask). After such a spec the six are neither put back
nor named, and the page as it stands becomes the page the next spec
starts from. The scroll, the classes, the scale and the language are
read for it as for any spec.

### The three specs the guard named put the title back

`keepTheTitleWhereFound()` in `core/services/testing/page-title.ts`,
called in a describe's body, records the title before each case and puts
it back after. `page-arrival.service.spec.ts`, `app.routes.spec.ts` and
`dashboard-shutdown.smoke.spec.ts` call it. The guard had named 41 cases
of theirs, each one that left a title; the describes that call it hold 51
cases between them, the ten that left none included. A full
`test:ci` then names no spec, and neither does the date lane in either
zone, the emulator lane, the forced-colours lane or the reduced-motion
lane.

### What a step costs

Timed in Karma on this Mac, 16,330 steps of the guard on a page that did
not change take 41 to 50 ms in all, of which the five readings it already
made take 25 to 30 ms: about 20 ms added to a run, and one `afterEach`
that asks TestBed a question. A full `test:ci` took 165 s of wall time
before the change and 171 s, 183 s and 173 s in three runs after it, which
is the spread between any two runs here; the browser's own count went
from 2 min 9 s for 16,310 cases to 2 min 13 s, 2 min 18 s and 2 min 14 s
for 16,322, 16,328 and 16,328.

### Where it is held

`page-state.spec.ts`, under *what a spec leaves beside `<html>`'s
classes*: *names each node left on `<body>`, and takes it off*; *leaves a
node the snapshot lacks where it is when only the classes, the scale, the
language and the scroll are put back*; *reads a node taken off `<body>`
as no change*; *names an overlay left open in a container that was
there, and takes it off*; *names focus left on a node, and takes it
off*; *reads focus gone back to `<body>` as no change*; *names a
direction left on `<html>`, and puts it back as found, unset included*;
*names a title left on the document, and puts it back*; *names a
theme-color meta rewritten, added or taken away, and puts each back*;
*leaves what a module kept between cases left, unnamed and where it is,
and still puts a class back*; *settles a module torn down*; *asks TestBed
whether the running spec keeps its module*; and *prints the specs once,
through the log it is given, and fails nothing*. `page-title.spec.ts`
holds the helper. Shown by hand with a temporary spec: a case that left a
button on `<body>` with focus on it and `dir="rtl"` was named for all
three and the run exited 0; a case beside it that kept its module and
left a node was not named.

## What was rejected

- **Failing the run for any of the six.** #621's acceptance line asks the
  guard to fail a run that leaves an overlay open, focus moved, or `lang`
  or `dir` changed. A language is set by nature in a spec of the real
  `setLocale`, which is why 0232 put it back quietly, and the emulator
  lane's kept modules leave overlays and focus by design. Naming is enough
  to fix a spec at its cause, and a run that names none stays the bar.
- **A warning.** The date lane fails on a `WARN: ` line (0205), so one
  named spec there would fail the lane; a `LOG: ` line does not.
- **Printing as each spec is found.** One line at the end, beside the
  failure's, is where the guard already speaks.
- **Putting the six back after a kept module too.** Its later cases read
  the overlay, the title and the focus it left.
- **Reading `cdk-global-scrollblock`.** 0205 turned down `<html>`'s whole
  class list for it; an overlay taken out by the guard may leave the class
  on, as the same overlay left open would have.
- **Restoring the title in `AppTitleStrategy` as its injector goes.** The
  title belongs to the page; the strategy would carry bytes for the
  specs' sake alone.
- **Wrapping `configureTestingModule` to learn that a module is kept.**
  TestBed already answers.

## Departures

- **#621 asks for a failure with a self-test case; the guard names and
  fails nothing.** The plan's call, for the reasons above. The cases hold
  each reading, each put-back and the notice.
- **`keepsItsModule` asks a method TestBed does not publish in its
  types.** A TestBed that stops answering reads as torn down, and a case
  holds that it still answers.
- **Each new case was written with its implementation**, since the spec
  could not compile without the exports it calls; the first run of each
  was green. The title helper and the reduced-motion page rule of
  [0319](0319-the-unit-suite-runs-under-forced-reduced-motion-in-a-local-lane-and-forced-colours-read-a-stroked-button-the-fabs-and-a-dialogs-row-line.md)
  were seen to fail first.

## Consequences

- Every Karma run takes the six readings before each spec and prints one
  line at its end when a spec left one.
- A describe that changes one of the six in a `beforeAll` finds it put
  back before its first spec, as 0205 records for a class: the change
  goes in a `beforeEach`. The full runs named no such describe.
- A spec that navigates the real route table calls
  `keepTheTitleWhereFound()`.

## Known gaps

- **A timer, storage and a class on `<body>`** are still not read, the
  notice's `action-notice-shown` among them.
  *Narrowed by
  [0337](0337-the-gates-read-a-spinner-where-its-template-is-stamped-a-chip-written-as-an-attribute-a-router-link-off-a-link-and-a-mix-from-another-module-and-the-page-guard-names-body-classes-and-storage-keys.md):
  a class and a stored key are taken out and named; a timer is still not
  read.*
- **A node moved, or changed inside**, is not read: only a node added to
  `<body>` or to an overlay container.
- **An overlay the CDK lays beside its trigger**, outside any container, is
  read only as part of the node it stands in.
- **`cdk-global-scrollblock`** is not read, and stays when the guard takes
  out the overlay that set it.
- **A kept module leaves the six for the rest of the run.** What a later
  spec then adds is read against that page.
- **The spec named is the one a change landed in**, as 0205 records for a
  class.
- **A notice is read by a person.** No lane fails on the line, so a spec
  that starts to leave a title is seen only by whoever reads the run's
  end.

*2026-12-31:* the guard names eight things and not six
([0337](0337-the-gates-read-a-spinner-where-its-template-is-stamped-a-chip-written-as-an-attribute-a-router-link-off-a-link-and-a-mix-from-another-module-and-the-page-guard-names-body-classes-and-storage-keys.md)):
the two more are a class left on `<body>` and a key left in localStorage or
sessionStorage. The storages are read as a spec ends and not with the other
readings, so what a `beforeAll` stores for its cases stays. Neither fails a
run, and `cdk-global-scrollblock` is still not read, as decided here.
