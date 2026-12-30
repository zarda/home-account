# 285. The parser's harness grades with the device lane's own module, and one mixed set is pinned

**Status:** Accepted · **Date:** 2026-12-26 · **Issues:** #552

Reference documentation lives in [../receipt-import.md](../receipt-import.md),
[../testing.md](../testing.md) and [../performance.md](../performance.md).

[0188](0188-a-total-is-read-by-where-its-figures-are-printed-under-a-discount-past-round-cash-and-beside-an-unmarked-change-and-the-parser-is-measured-by-a-harness-that-is-kept.md) kept the script that measures the device's text parser,
`scripts/measure-receipt-parser.mjs`, and [0189](0189-a-price-is-no-part-of-a-date-a-total-with-no-currency-mark-is-read-on-a-sum-a-reading-past-an-aside-asks-its-type-and-a-receipt-that-prints-a-code-and-no-sign-disputes-the-model.md) grew it. Three things
about it were left open, and #552 lists them. It graded the model lane with
a copy of the lane's grade functions written out by hand, and nothing held
the copy to the lane. Its mixed sets changed with every class added, so no
record's set counts could be set beside another's. And its last line gave
one count of the receipts that newly read silently, without saying whether
any of them had read right before, which is what a parser change is kept or
dropped on.

This record changes the harness and no reading. The parser is untouched and
no grade moves. The lane's amount grades move, as they are, to a module a
script can load, and the harness grades each side of a comparison with that
side's own file, where the base ref holds one. One mixed set of 40,000
receipts is fixed, and pinned by a digest. A run's last line says how many of
the newly silent read right before, and its first line names the commit each
side stood at.

Closes a gap of [0188](0188-a-total-is-read-by-where-its-figures-are-printed-under-a-discount-past-round-cash-and-beside-an-unmarked-change-and-the-parser-is-measured-by-a-harness-that-is-kept.md), the copy of the model lane's two grade
functions that the harness kept by hand.

Narrows two gaps of [0189](0189-a-price-is-no-part-of-a-date-a-total-with-no-currency-mark-is-read-on-a-sum-a-reading-past-an-aside-asks-its-type-and-a-receipt-that-prints-a-code-and-no-sign-disputes-the-model.md): the mirror of the model lane, which is
gone while the receipts are generated as before, and the mixed sets whose
counts cannot be set beside an earlier record's, of which one set now can
be, from this record on.

Amends [0188](0188-a-total-is-read-by-where-its-figures-are-printed-under-a-discount-past-round-cash-and-beside-an-unmarked-change-and-the-parser-is-measured-by-a-harness-that-is-kept.md) and [0189](0189-a-price-is-no-part-of-a-date-a-total-with-no-currency-mark-is-read-on-a-sum-a-reading-past-an-aside-asks-its-type-and-a-receipt-that-prints-a-code-and-no-sign-disputes-the-model.md). Their rules stand, and so does every count
they state. 0188's harness loses its hand copy of the grades. It gains the
fixed set, a first line that names two commits, two lines under it, and a
last line that counts the right readings lost; it exits 1 where it did.
0189's `--grades-before-0189` is gone, with the parameter it set: the base
side is graded by the base ref's own module where the ref holds one, and by
the working tree's where it holds none.

## Context

`scripts/measure-receipt-parser.mjs` reads the same generated receipts on
two versions of the parser, a git ref's and the working tree's, joined and
split, and counts what moved. For the model lane it asks, for every figure a
receipt prints, what a model that answered that figure would be graded
beside the parser's reading.

- **The grades were a copy.** `agreedAmountGrade` and `disputedAmountGrade`
  sat in `native-receipt.service.ts`, the file of an Angular service, which
  a script cannot load. The script held four constants and a function
  written out beside them by hand. 0188 recorded that a change to the lane
  which the copy did not follow was caught by nothing but its reader. 0189
  put its code-only rule in both, and gave the script an option,
  `--grades-before-0189`, that left the rule off for the base side.
- **The copy had already parted from the lane**, in three places. A total a
  fraction of a yen off the printed one is the same total to the lane, which
  compares at the currency's minor unit, and was another total to the copy,
  which compared to half a cent whatever the currency. An answer of nothing
  above zero is graded 0 by the lane, and the copy graded it as it graded
  any other total. A total that differs from a reading under the bar that
  has no currency field, over a text with no currency sign, is disputed by
  the lane as on a receipt that prints a code and no sign, and the copy
  lifted it. The parser hands out no such reading: the self-test's
  hand-made ones were.
- **The mixed sets grow.** Each of the six seeded sets draws from every
  class the script holds, so a class added changes nearly all of their
  receipts. 0189 added sixteen classes and recorded that its set counts
  could not be set beside 0188's.
- **The last line gave one count.** A run exited 1 on any receipt that newly
  read silently and ended `N receipt(s) newly read silently.` How many of
  them had read right before was a column to sum by hand over every row. On
  a failing run the line went to stderr, so a run kept by its stdout lost
  the line it is read for.
- **The first line named a ref.** `origin/main against the working tree`
  says nothing once the ref has moved or the tree has been edited.

## Decision

### The amount grades live in a module the script can read

`src/app/core/utils/receipt-amount-grade.utils.ts` holds `MODEL_READ_GRADE`,
`agreedAmountGrade`, `disputedAmountGrade` and the three helpers under
them, `demotedBesideCurrency`, `pickedByRule` and `printsACodeAndNoSign`,
with the pattern the last reads a currency sign by, moved as they were. Two
functions name what the service did inline:
`readTheSameTotal(text, amount, currency)`, the comparison at a currency's
minor unit, and `modelAmountGrade(text, ocrText, amount, currency)`, the
choice between nothing read, an agreement and a dispute.
`native-receipt.service.ts` calls those two, grades a date the model read
by `MODEL_READ_GRADE`, and keeps `typeVerdict`, which the harness never
copied. No grade changes.

The module imports exactly three files, each by its own path and never
through a barrel:

- `../services/receipt-text-parser`, for `DEMOTION_FACTOR` and the type of a
  reading;
- `../../models/import-history.model`, for `VERIFY_FIELD_THRESHOLD` and
  `REVIEW_AMOUNT_CONFIDENCE`;
- `../../models/currency.model`, for `roundToMinorUnit`.

`REVIEW_AMOUNT_CONFIDENCE` moved to `src/app/models/import-history.model.ts`
for that, beside the bar it sits under: `receipt-consolidation.ts`, where it
lived, imports values a script cannot follow. That file still exports the
constant, so the five specs that read it there keep their path.

*Amended by
[0327](0327-a-hidden-flag-shares-its-control-with-no-second-tooltip-a-flag-that-leaves-takes-its-touch-and-the-bundles-growth-is-attributed.md):
the second export is gone, and the five specs read the constant where it is
declared.*

### Two model files must stay loadable alone

The harness loads every version from source text: transpiled with the
repository's own TypeScript and imported from a `data:` URL. A module loaded
so resolves no relative path. The lane's file is loaded with each of its
three imports replaced by the module it names: the parser as that side
already loaded it, its one import replaced by the helper's five lines as
0188 records, and each model file loaded alone, which it can be only with no
import left once its types are dropped.

So the move leaves a standing constraint. `import-history.model.ts` and
`currency.model.ts` may take nothing but types from what they import, as
both do today. An import added to the lane's file, or a value import added
to either model file, has to be one the script loads too. And
`modelAmountGrade`'s parameters change only together with the script, which
makes the same call on the working tree's copy of the file and on an older
commit's.

The script parses the lane's file and each model file once transpiled, and
refuses, by name, any import or re-export it still holds that is not a
module already loaded: `scripts/measure-receipt-parser.mjs: <path> imports
<specifier>, which this loader does not load`. A lane's file that exports no
`modelAmountGrade` is refused by name as well, and so is the working tree's
`import-history.model.ts` where it exports no number for the bar. The
self-test plants an import the loader does not load in the lane's file and
in each model file, and CI's static lane runs the self-test
(`.github/workflows/ci.yml`, *Self-test the receipt-parser harness*). That
step is what holds the constraint.

### Each side is graded by its own lane

The script grades with the loaded file's own `modelAmountGrade`. The model
it stands in for names no currency, so the call is
`modelAmountGrade(reading, text, answer, '')` and the two totals are
compared at the parser's currency.

The working tree's side is graded by the working tree's file, bound to the
tree's parser and the tree's two model files. The base side is graded by the
base ref's own copy of the file, bound to the ref's parser and the ref's
model files, where the ref holds one. Where the ref holds none, both sides
are graded by the working tree's lane, which is what the copy's single
constants did. A run's second line says which:

- `model lane: each side is graded by its own`
- `model lane: <base> holds none, so both sides are graded by the working
  tree's`

`--grades-before-0189` is gone, and so is the parameter it set, which left
the code-only rule off in the copy. Reading the base ref's own module is
what shows a change to the lane.

No grade of the lane is written in the script. The review bar it judges both
sides by is `VERIFY_FIELD_THRESHOLD`, read once from the working tree's
`import-history.model.ts`, and the title of the date column is built from
it. `judge` keeps the two type grades it repeats from `silentStrictly` in
`receipt-text-parser.battery.spec.ts`: they are the battery's stricter
sense of silent, and no grade of the lane.

### One mixed set is fixed, and pinned by its digest

`FIXED` in the script is one more mixed set: seed 552, 40,000 receipts,
drawn from thirty-one class names written out as a list, the fifteen classes
of 0188 and the sixteen of 0189 in the script's order. The six seeded sets
still draw from every class the script holds. A class added joins those six
and never this one.

The set is pinned by a sha256 taken over every receipt in order: its text,
its split text, the amount it was written to say, its kind and its figures.
That is what is read and what the reading is held against, in both layouts,
and nothing of the reading or the grading. The receipts are written with no
clock, zone, locale or day order, so there is one digest for every run.

- A run prints `fixed set 546a059ed91b: 31 classes, seed 552, 40000
  receipts` as its third line, the digest's first twelve characters, and two
  rows named `fixed`, joined and split, after the last set.
- It takes no `--seed`, `--per-class`, `--sets` or `--size`. Every run
  measures it whole, and `--per-class 0 --sets 0` measures it alone, under
  class rows of 0 receipts each.
- Its rows join the count of newly silent receipts, and so the exit code.
- A run refuses to measure where the set it generated gives another digest,
  naming the digest it got and the pinned one. It checks before either
  parser is loaded or a line is printed, and again where the rows are
  gathered, before any receipt is read. A class of the list that the script
  no longer holds is refused by name the same way.

**It pins the receipts, not the ruler.** Two records' fixed rows compare
where both print the same digest and `judge`, `sameAmount`, `count` and the
review bar have not changed between them. The model columns move with the
lane besides.

**A re-pin is made on purpose.** An edit that moves one receipt of the set
fails the self-test by name, and the failure prints the digest it got: an
edit to a class the set holds, to the writer, to a table a class draws from,
to the noise, to the split or to the seeded generator. Such an edit is
undone, or `FIXED.digest` is re-pinned in a commit that says so, and rows
printed before that commit no longer compare with rows printed after. A new
shape is a new class. No class is added to the list.

### The last line says how many read right before

One function, `verdict`, gives a run's last line and its exit code, from
every row the run printed: each class, each set and the fixed set, joined
and split.

| Last line | Exit code |
|---|---|
| `No receipt newly reads silently.` | 0 |
| `N receipt(s) newly read silently, none of them right before.` | 1 |
| `N receipt(s) newly read silently, M of them right before.` | 1 |

The line is printed on stdout whatever the code, and the process ends by its
exit code and not by a call to exit, so nothing written is cut short. The
code is as before: 1 for any newly silent receipt. A refusal, of an import
or of a set that moved, is an error the script does not catch: it prints no
row and no last line, and Node exits 1.

A receipt that read right before and newly reads silently is what no parser
change is kept with. One that read wrong and was flagged before has lost its
flag: the run still exits 1, and a record may accept it by class, layout and
count, as 0189 accepted its nine and eleven.

### The first line names the commit each side stood at

A run's first line reads `<base> (<commit>) against the working tree at
<commit>`, then the seed, the zone and the day order as before. Both commits
are in git's short form. The first is the one the base ref named when the
run was made, asked of git as `<ref>^{commit}` so that a tag gives its
commit. The second is the tree's `HEAD`, followed by `, modified` where
`git status --porcelain` prints anything, a file git does not track
included.

The script's header lists the four commands a record's counts come from,
each with its zone set: `America/New_York` and `Asia/Tokyo`, month first and
`--day-first`.

### Where it is held

- **The lane, on the service.** `native-receipt.service.spec.ts`, pinned
  before the move and green on the code as it stood: *reads a model total a
  fraction of a yen off the printed total as the same total*; *compares at
  the text parser's currency where the model named none, and at the model's
  where it named one*.
- **The lane, on the emulators.** `native-receipt.service.smoke.spec.ts`:
  *a model total a fraction of a yen off the total the text parser read
  comes back as the same total, at the grade of a model reading*, for
  12,050.4 yen answered over `Total: ¥12,050`. The case answers Vision and
  the on-device model itself.
- **The module.** `receipt-amount-grade.utils.spec.ts`, eighteen cases under
  *the device lane's amount grades*, which name each branch by the reading
  it takes. Its readings are written by hand at the grades the parser hands
  out, and *stands on the grades the text parser hands out* reads five texts
  to hold those grades to the parser. Two cases stand on a reading the
  parser does not hand out today, 0.6 with no demotion: *lifts an agreement
  with a reading at a moved pick's grade that carries no demotion: no rule
  picked it* and *lifts a model total that differs from a reading at a moved
  pick's grade that carries no demotion*. Nothing else shows that a pick is
  a rule's by the demotion it carries and not by its grade alone.
- **The constant's new home.** `import-history.model.spec.ts`: *holds the
  grade of an amount to check under the review bar*.
- **The self-test** of `scripts/measure-receipt-parser.mjs`, which is 100
  cases where it was 69:
  - the lane loaded on both sides: *the lane loads from ${name}*, for the
    working tree and for `HEAD`, *a ref that holds the lane is graded by its
    own*, *a ref that holds no lane is graded by the working tree's*, *each
    side's answers are graded by its own lane*;
  - no number in the script answering for the lane: *a lane edited at a ref
    grades by its own text*, *and by the ref's own model files*, *the one
    that rounds to a minor unit among them*, *a wrong amount at the app's
    own bar is silent*, *and one a hundredth under it is not*;
  - the constraint: *a lane that imports a module this loader does not load
    is refused by name*, *and so is the model file that holds the bar*, *and
    the one that rounds to a minor unit*, *a lane that imports less still
    loads, and no file it does not name is read*;
  - where the copy had parted: *a model that answers nothing above zero is
    graded 0*, *a model a fraction of a yen off the parser read the same
    total*;
  - the fixed set: *the fixed set is the one pinned*, *every class of the
    fixed set is still a class*, *and one that is gone is refused by name*,
    *a class added to the script leaves the fixed set as it was*, *and joins
    the growing sets*, *a generator that draws once more moves the fixed
    set*, *and a run refuses to measure it, naming the digest it got and the
    pinned one*, *a run's rows end with the fixed set's two, after its last
    set, on every pinned receipt*, *the fixed set is counted in both
    layouts*;
  - the last line: *a run that moves nothing says so and exits 0*, *a run
    with newly silent receipts says how many read right before and exits 1*,
    *and says none of them did where each was wrong and flagged before*,
    *the two kinds are counted apart across every row*;
  - the first line: *a run's first line names the commit each side stood
    at*, *and says modified where git status prints anything*, *the tree's
    own commit is read from git, the same on both sides*.

  A run gets every row from one function, `everyRow`, and the self-test
  calls the same function, so the refusal and the fixed rows of a run are
  held by cases and not by a run made by hand.

## The score

### The four comparisons

Four full runs were saved on the script as it stood with its copy, and made
again once it graded with the lane's own file: `--base origin/main`, in
`America/New_York` and in `Asia/Tokyo`, month first and day first. Each
before file was then set against its after file, whole. All eight carry the
first line as it then was, which names no commit.

| Zone | Day order | Lines, before → after | Lines that differ | Exit, before and after |
|---|---|---|---|---|
| `America/New_York` | month first | 78 → 79 | one, added | 0 and 0 |
| `America/New_York` | day first | 78 → 79 | one, added | 0 and 0 |
| `Asia/Tokyo` | month first | 78 → 79 | one, added | 0 and 0 |
| `Asia/Tokyo` | day first | 78 → 79 | one, added | 0 and 0 |

The one line is the same in all four, the new second line: `model lane:
origin/main holds none, so both sides are graded by the working tree's`.
The first line, the row of column titles, the 62 class rows, the 12 set rows
and the last line, `No receipt newly reads silently.`, are equal line for
line.

Summed over the 74 rows, the same before and after: 666,000 readings, 63,120
of them silent, and on the model lane 243,346 wrong answers at or over the
bar and 166,059 right answers flagged.

Two things qualify what that shows.

- The tree's parser was `origin/main`'s, byte for byte, so every pair a row
  prints is equal and no rule is measured here. What the four comparisons
  show is that no count of any row moved: by its rows, the lane's own
  function grades the answers the generator writes as the copy did, and
  none of the three places where the copy had parted shows in one. No
  answer was set beside its two grades one by one.
- The four runs print the same rows as one another, before and after alike.
  The zone and the day order moved nothing in this measurement.

The six seeded sets, 480,000 readings over both layouts, read 45,279
silently, with 201,252 wrong answers at or over the bar on the model lane
and 117,017 right answers flagged. Those are the three counts 0189 states as
its own after.

### The fixed set on `origin/main`

The baseline later records compare with. A full run in `America/New_York`,
month first, against `origin/main` exited 0 with `No receipt newly reads
silently.` Its first line, too, is of the old form, and names no commit.
Its 62 class rows and 12 set rows are those of the comparison above, line
for line, and it prints three lines more: the third header line and the two
fixed rows.

| Layout | Receipts | Silent | Newly silent | Of them right before | Right, newly flagged | Right → wrong | Wrong → right | Model: wrong kept | Model: right flagged | Type newly asked |
|---|---|---|---|---|---|---|---|---|---|---|
| Joined | 40,000 | 2,964 → 2,964 | 0 | 0 | 0 | 0 | 0 | 15,962 → 15,962 | 8,088 → 8,088 | 0 |
| Split | 40,000 | 4,672 → 4,672 | 0 | 0 | 0 | 0 | 0 | 17,786 → 17,786 | 11,304 → 11,304 | 0 |

Four runs of the fixed set alone, in both zones and both day orders, print
the same digest and the same two rows. So did a full run made once the first
and last lines had changed: the same 76 rows and the same last line, under a
first line that names `origin/main` at `5f51e8a4`. That is the commit the
baseline stands on.

Since both sides read with one parser here, the figure before each arrow is
the figure after it. A later record's fixed rows are read against these
where it prints `546a059ed91b` and the ruler has not changed.

### What a run costs, and the two paths that end in 1

- A full run with the fixed set took 192 seconds, and each of four runs of
  the fixed set alone between 20 and 22. The self-test runs in about three
  seconds. No full run was timed before the fixed set was added, so what it
  adds to a full run is read from the runs of it alone.
- With a regression planted in the tree's parser, and stdout kept alone, a
  small run (`--per-class 1 --sets 0`) exited 1. Its stdout ends `39480
  receipt(s) newly read silently, 32679 of them right before.`, its stderr
  is empty, and its first line says `, modified`.
- With one noise label changed, a run of the fixed set exited 1 with nothing
  on stdout, and its stderr names the digest it got and the pinned one.

The move added 100 bytes to the initial bundle, 2,547,934 to 2,548,034, all
of it JavaScript (2,512,541 to 2,512,641; the stylesheet is 35,393 in
both). The bundle stood over the build's 2.442 MB warning before the move,
by 105,934 bytes on `origin/main`'s code, and the move crossed nothing.

## What was rejected

- **Small files that import nothing**, for the two constants and the
  minor-unit rounding, re-exported from where they are, so that only those
  files would be held. Both model files already load alone, since all they
  import is types. The other way moves the bar and the review grade out of
  the import-history model, and `roundToMinorUnit`, `currencyDecimalPlaces`
  and the three constants it reads out of the currency model, for a rule
  the self-test already holds by name.
- **Grading both sides with the working tree's lane, always.** It is what
  the copy did, and it is the fallback. As the rule it would mean that a
  change to the lane never shows in a run: the model columns would move with
  the parser alone, and nothing would do the job `--grades-before-0189` did
  for 0189.
- **Pinning the six sets as they are today**, in the place of one fixed set.
  A run makes 666,000 readings without a fixed set. One set adds 80,000 to
  that, and six would add 480,000.
- **Printing the fixed rows and leaving them out of the exit code.** A
  receipt that newly reads silently in the one set every record prints would
  then pass the run. The rule is the same for every row.
- **Keeping a parser change only where every run exits 0.** 0189 kept its
  rules over nine and eleven receipts that read wrong before and had only
  lost a flag, and named them. The exit code stays as strict as it was, and
  the last line now tells that case from a right reading made silent, which
  is the one no record may accept.

## Consequences

- Nothing a reader sees changes: no reading, no grade and no page.
- A change to the lane's amount grades is measured by the command that
  measures a parser change, with `--base` at a commit that holds the lane's
  file.
- A value import added to `receipt-amount-grade.utils.ts`,
  `import-history.model.ts` or `currency.model.ts` fails CI's static lane
  until the script loads it too. So does a rename of `MODEL_READ_GRADE`,
  `REVIEW_AMOUNT_CONFIDENCE` or `DECIMAL_PLACE_OVERRIDES`: the self-test
  rewrites each by its text in a ref's file, and its case fails by name
  where the text is not found.
- A class added to the script is measured by its own rows and by the six
  sets. The fixed rows do not move for it, and a record states them beside
  this record's.
- A run made for a record is made on a clean tree, with its output written
  outside the repository. Otherwise its first line says `, modified`.
- A run kept by its stdout alone keeps its last line.
- The option 0189 names for its code-only counts no longer does anything
  (below).

## Departures from the issue

- **The two copies had parted.** #552 read them side by side and found that
  they agreed. They differed in three places (Context), and no row of the
  four comparisons shows one.
- **Two of the three files #552 names already loaded alone.** It counts the
  homes of the bar, the review grade and the minor-unit rounding as modules
  that import the Firestore SDK or a provider service.
  `import-history.model.ts` and `currency.model.ts` take nothing but types
  from what they import, the SDK among it, so each loads as it is. Only
  `REVIEW_AMOUNT_CONFIDENCE` moved.
- **The generators are not frozen.** Of the two ways #552 offers to keep a
  fixed set fixed, the digest is the one taken: an edit that moves a receipt
  fails the self-test, and nothing keeps the edit from being made.
- **The exit code still asks more than #552's last acceptance line.** The
  line asks that no receipt newly silent read right before, and the issue
  reads a run against the line and not against its exit code. A run still
  exits 1 on any newly silent receipt, and its last line now answers the
  acceptance line in words.
- **No shape of #552 is taken up here.** Its first acceptance line is about
  the parser, which this record leaves untouched.

## Things that only became apparent while building

- Run through the lane's own function as its readings stood, one of the
  self-test's kept cases, *a model disputing a weak reading is lifted*,
  would have been disputed. Its hand-made reading carried no currency field,
  which the lane takes for a currency read, and its text prints no sign: a
  receipt that prints a code and no sign, to the lane. The self-test's
  readings carry an empty currency now, as the parser's do.
- The product of the bar and the demotion factor is 0.5249999999999999 in
  floating point, so a spec that wrote a boundary reading as that product
  would stand on a grade the parser never hands out. The module's cases are
  written at the parser's own grades.
- A case meant to hold the bar to the app's judged at the script's own
  number, and so held only the comparison sign: a bar written in the script
  above the app's passed every case. It now judges at the number read from
  the model file, apart from the script's.
- No case held that a ref's lane is bound to the ref's own model files. A
  loader that took them from the working tree passed, while the second line
  said each side was graded by its own. Two cases hold it now.
- The first refusal case called the pin alone, so a run that never checked
  it passed. That is what `everyRow` is for.
- The stand-in for git answered any command that began with `status`. Plain
  `git status` always prints something, so a header built without
  `--porcelain` would have called every tree modified, and no case said so.
  It answers the header's own three commands now, word for word, and no
  other.
- `git ls-tree` reads a path against the directory it is run in. Without
  `--full-tree`, a run started from `scripts/` would find no lane at any
  ref.

## Known gaps

### The measurement

- **The receipts are generated**, in four currencies and Latin labels, as
  0188 and 0189 record. The harness measures a rule's effect on a class, not
  real receipts.
- **Only the fixed set compares, and only from this record on.** The six
  sets still change with every class added. No run of 0188 or 0189 printed a
  fixed set, so 0188's set counts still cannot be set beside 0189's or
  beside this record's, and neither record's beside those of a run made
  after a class is added. No class was added between 0189 and this record:
  the six sets here print the three counts 0189 states as its own after
  (The score).
- **Nothing holds the ruler.** The digest covers the receipts. A change to
  `judge`, `sameAmount`, `count` or the review bar moves the fixed rows with
  the same digest printed above them, and only the record that makes the
  change can say so.
  *Closed by
  [0326](0326-a-price-column-whose-signs-come-back-as-middle-dots-gives-its-total-where-the-cash-less-the-change-is-it.md):
  the self-test holds a table of what the three functions answer, written out
  as values, and a moved bar fails it.*
- **The fixed set holds thirty-one classes for good.** A shape added later
  is never in it, and it judges no date, as the six sets judge none.
- **Against a base that holds no lane file, a lane change does not show.**
  Both sides are then graded by the working tree's, as in every run this
  record counts. It shows with `--base` at a commit that holds the file.
- **`--grades-before-0189` is ignored without a word.** A run made with it
  exits as any other, and only its second line hints that the base side was
  not graded as 0189 graded it. No ref holds the lane's file without the
  code-only rule, so this script cannot count again the 9,694 that 0189
  counted before the rule.
- **The digest was taken on one machine**, in two zones, two day orders and
  under a German locale. Whether another machine writes the same receipts
  is held by the self-test, which fails by name where the digest differs.
  CI's runner is the first other machine to run it.
- **A run given `--seed 551` starts its first set at the fixed set's own
  seed.** While the script holds only the thirty-one classes, that set and
  the fixed set are then the same receipts, counted twice. No command a
  record quotes passes that seed.
- **What grading with the lane's own function adds to a run is not timed.**
  None of the four runs before it, or of the four after, was timed.

### The bundle

- **The initial bundle stands over its warning**, as it did on
  `origin/main`'s code before this record. The warning is not moved here.
  What grew the bundle past it is not read here, and goes to a follow-up
  issue.
  *Narrowed by
  [0327](0327-a-hidden-flag-shares-its-control-with-no-second-tooltip-a-flag-that-leaves-takes-its-touch-and-the-bundles-growth-is-attributed.md):
  what grew it is read, about half in newer packages and half in the app's own
  source. The warning still stands under the figure.*

### The self-test

- **What `main` does with its rows is held by runs alone**: that it gathers
  them through `everyRow`, prints the last line on stdout and sets the exit
  code. A real run measures the fixed set whole, about 20 seconds, which is
  too slow for a case.
- **Two branches of the loader have no case.** A module the lane's file only
  passes on, by a re-export, is refused by the same line as an import, and
  that half is planted nowhere. And the answer that a ref holds no lane file
  is stood in for, never asked of git for a path that is absent. Either
  would fail a real run loudly, not miscount it.
- **A bar written in the script that equals the app's today** passes every
  case until the app's bar moves.

### The first line

- **The tree's commit is asked of git where the run is started**, and the
  tree's files are read beside the script. Started from another checkout by
  the script's path, a run would name that checkout's commit over a tree it
  did not read. The four commands are run from the repository's root.

### The browser and the device

- **No browser run was made for this record.** Nothing it decides has a
  browser surface: the script is run by hand and by CI, and the lane grades
  a model's total in the native build alone.
- **The moved grades were read on no device.** That the lane grades on a
  phone as it did before the move is held by the service's specs and by the
  case on the emulators, each of which answers Vision and the on-device
  model itself, and by no device reading recorded here.
