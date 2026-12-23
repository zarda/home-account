# 262. A result handed to a wizard already open joins its review

**Status:** Accepted, implemented · **Date:** 2026-12-20 · **Issues:** #603

Reference documentation lives in
[../receipt-import.md](../receipt-import.md), [../i18n.md](../i18n.md),
[../testing.md](../testing.md) and [../e2e.md](../e2e.md).

The camera dialog and the transaction form's scan hand their result to the
import wizard at `/import/file`. When the wizard was already open, holding
an earlier scan's review, a second scan closed its dialog and was never
shown: the wizard still showed the first scan's row. Now the second
result's rows join the review the wizard holds, each pointed at its own
photo, and a notice says how many were added. The finding is a row of
tracker #622.

Builds on
[0060](0060-a-confirmed-import-keeps-its-photos-and-names-its-source.md),
whose doors hand a result and its photos over in the navigation's state.
Amends
[0178](0178-a-schedule-is-held-to-its-ranges-and-a-refusal-says-what-was-written.md),
which takes a handed-over review out of the history entry before a write
and puts it back after a refusal: a joined review goes into that entry
whole, and only the arrived result once part of the review may have been
written or the held rows are ones the wizard read itself. Applies
[0082](0082-one-shot-query-params-leave-the-url-once-consumed.md)'s rule,
that a thing to do once is done once, to a navigation's state: a hand-off
is taken once, by its navigation's id. Follows
[0207](0207-the-whole-app-is-walked-in-tiers-what-the-size-rule-allows-is-fixed-and-read-again-the-rest-is-drafted-to-file-and-the-device-runs-read-webkit-against-the-emulators.md),
whose draft F40 this was.

## Context

Both doors call `router.navigate(['/import/file'], { state })` with the
result, `fromCamera: true` and the door's name. The wizard read
`history.state` once, in `ngOnInit`, and put the rows on the review step a
task later.

A navigation to the address already shown is skipped by the router unless
it is asked to run. So with the wizard open, the second door's navigate
did nothing: no `NavigationEnd`, no new state in the entry, no new
component. And had it run, the wizard would not have looked: it read the
state as it was built, and never again.

Device journey D4 met it once in the native app on 2026-11-27, and it was
drafted as F40 with its first criterion a reproduction on the emulators.
It reproduces there through the real router: with the wizard open on a
handed-over result, a second `navigate` with state as the camera makes it
leaves the review at one row. The smoke case written for it failed with
*the review never held 2 rows: it holds 1*.

F40 left the rule to the owner: the second scan replaces the first or
joins it. The owner chose that it joins.

## Decision

### The doors ask for the navigation

The camera dialog's and the form's `navigate` carry
`onSameUrlNavigation: 'reload'`. With the wizard open the navigation now
runs: the router keeps the component, replaces the entry and adds none,
and raises `NavigationEnd`. From any other page it is the navigation it
always was.

### The wizard takes a hand-off on each navigation's end, once

The wizard listens to `NavigationEnd` while it lives and reads the state
from `router.lastSuccessfulNavigation()?.extras.state`. `history.state` is
a fresh clone after every write, so identity cannot tell a new result from
the held one; the navigation's id can. The wizard notes the id of the
navigation that built it (`router.currentNavigation()?.id` in `ngOnInit`),
whose review the history entry already gave it, and then each id it has
read, and a navigation seen twice joins nothing. A navigation that carries
no review, or one not marked `fromCamera`, is left alone.

*Amended by
[0272](0272-the-wizards-own-run-ends-a-hand-off-and-only-an-imperative-navigation-hands-one-over.md):
only a navigation whose trigger is `'imperative'`, the kind both doors
make, is read. A Back, a Forward or a change of the hash is recorded as
seen and hands nothing over.*

### What a join is

`joinImportResults(held, arrived)` in
`import-wizard/join-import-results.ts` is a pure function that returns one
`ImportResult` and changes neither input.

- **Order.** Rows, duplicate checks, warnings and source files stand in
  order, the held ones first. A held row is the object it was, so an edit
  made on it is still there.
- **Photos.** Each arrived row's `imageIndex` moves past the held
  `sourceFiles`, its `imageId` is rewritten to match, and its
  `mergedFromImages` moves the same way.
- **Receipts.** Each arrived row's `receiptId` and `mergedReceiptIds` move
  past the highest receipt group a held row names, a merged-in group among
  them; where no held row names one they stay as they were. So
  `planReceiptAttachments` gives each scan's first row its own photo, and
  neither scan's rows join the other's group.
- **Ids.** The row-id counter restarts on a page load, while a restored
  review keeps the ids it was given before it, so two scans can both hold
  `import_1`. An arrived row whose id a held row carries is given a new one
  on the same prefix, checked against every id of both results; its
  duplicate check, a within-batch check that names it as the twin, and a
  `splitFrom` that names it follow.
- **What the first result keeps.** `diagnostics`, `confidence`, `rawData`,
  `source` and `fileType` are the held result's. Each is one value the
  confirm reads, and two cannot be folded into one.
- **Name, size and count.** Where the held result carries photos and the
  two hold more than one between them, the name is the count name a batch
  of several photos carries, *2 images (first-scan.png, ...)*, as
  `AIImportService` builds it. A held result with no photo, a CSV the
  wizard read, keeps its own name however many photos arrive. The size is
  the sum. `multiImageMetadata.totalImages` is the two counts added, each
  result's own figure or, without one, its files.

The door is not a field of a result. The wizard keeps it (`resultDoor`):
a joined review stays under the first scan's door.

### What the wizard does with the join

The held side is read from the review as it stands, the rows and checks
on the step and the warnings behind them, so the reviewer's edits and
ticks go into the join. Then the wizard:

- puts the joined rows on the step and marks the arrived ones receipt
  rows;
- adds the arrived result as a batch of its own to `processedBatches`, so
  the import record's kind follows the rows;
- settles the duplicate verdicts by the re-check's own second half,
  `settleVerdicts`: the stored checks both results came with, and the
  within-batch pass run again from nothing, less the rows the reviewer
  overruled. A new row that repeats a held one is flagged there and left
  unticked; an overruled verdict stays overruled;
- ticks the arrived rows that are no duplicate, and changes a held row's
  tick only where its verdict flipped;
- shows the warnings of both, and counts both results' photos;
- moves to the review step from whichever step is shown, after the next
  render, and puts the shell's scroller at its top
  ([0263](0263-in-the-ios-web-view-a-dialog-follows-the-visual-viewport-a-new-page-opens-at-its-top-and-the-drawers-first-focus-is-the-current-page.md));
- raises one info notice with how many rows were added.

| Key | en | ja | tc |
|---|---|---|---|
| `import.scanJoined` | *Added {{count}} row from the new scan to this review*, *Added {{count}} rows …* | *新しいスキャンの{{count}}件を確認中の一覧に追加しました* | *已將新掃描的 {{count}} 筆加入此次檢閱* |

### A wizard with no rows takes it as a first hand-off

A wizard that holds no rows, one just opened, or one whose every row was
imported or removed, has nothing to join to. The result becomes its review
as a first hand-off's does, with what an earlier review left cleared, and
no notice.

### A wizard that read its own files joins too

Files the wizard processed itself came through no door, so there is no
handed-over result to join to. One is built from the wizard's state: its
rows and checks, its photos, its diagnostics, and the batch's name and
size. From then on the review is a handed-over one, under the door
`'wizard'`, and confirms its own photos with the scan's. A reload does not
restore it whole (*What a reload restores*).

### A hand-off that lands at a bad moment waits

Four moments cannot take a join: the first review read from the history
entry is not on the step yet, a run is reading files, a confirm is
writing rows, or a share is still being drained into the upload step,
whose files would otherwise empty the review the hand-off had just
opened. A hand-off that lands then is kept, in order, and taken when
that ends. A confirm that ends with one waiting does not leave for Import
History or the transaction list: it stays, and where every row was written
the waiting scan opens as a review of its own.

### What a reload restores

After a join the wizard writes the joined result, as the review stood at
the join, into the history entry, so a reload opens on both scans. Once
part of the review may have been written, a round that reached the import
record or a review taken out of the entry for a write (0178), it writes
the arrived result alone, as its door handed it over, so nothing already
imported is offered again. It writes the arrived result alone, under the
arriving door, as well when the held rows are ones the wizard read itself:
a reload restores an entry as one batch of receipt rows, which rows read
from a CSV are not, and a wizard's own rows are never restored by a reload
anyway. So only a review whose held side was itself handed over opens on
both after a reload. A browser that refuses the write leaves the
entry as the navigation left it, holding the arrived result.

### Where it is held

- **The join.** `join-import-results.spec.ts`: the order; a held row kept
  as the object it was; image indexes, image ids and merged-from lists
  moved past the held files; receipt groups re-based past the highest held
  one, and left alone where none is named; each scan's first row given its
  own photo by `planReceiptAttachments`, with and without receipt ids; a
  colliding id re-keyed with its check, a twin that names it and a split
  off it; no id minted that either result holds, though the counter has
  restarted; the first result's diagnostics, confidence, raw data, source
  and file type kept; the count name for two results of one photo each,
  the summed size and the added photo counts; *keeps the name of a held
  file that is no photo, however many photos arrive*; and *changes neither
  input*.
- **The wizard.** `import-wizard.component.spec.ts`, under *a scan handed
  to the wizard already open*: both results' rows on the review step with
  the new non-duplicates ticked; an edit and an untick on a held row kept;
  a repeat flagged by the within-batch pass; an overruled verdict left
  overruled; a colliding id re-keyed; each new row on its own photo; the
  notice once, with its count, in en, ja and tc; the joined result in the
  history entry and a reload opening on both; the move to the review step
  from the first, the second and the fourth; nothing joined for a navigation seen
  twice, for the one that built the wizard, or for one that carries no
  review; a wizard with no rows; a hand-off during a run, during a run
  that read nothing, during a confirm that never started and during one
  that wrote every row; the arrived result alone in the entry after a
  partial import; both scans confirmed as one batch under the first's door
  and diagnostics; a wizard's own photos and rows kept; *puts the arrived
  result alone in the history entry when the held rows are ones the wizard
  read itself*; *holds a result handed over while a share is still
  draining, and shows it once the drain has ended*; and a hand-off that
  lands before the first review has reached the step.
- **The doors.** `camera-capture.component.spec.ts` and
  `transaction-form.component.spec.ts` hold `onSameUrlNavigation: 'reload'`
  on each navigate, the form's exactly and the camera's among its other
  extras.
- **On the emulators.** `import-wizard.smoke.spec.ts`, *a second camera
  hand-off to the wizard already open ends with both receipts' rows on the
  review and one notice*, over the real router: the same wizard, two rows
  under two ids on images 0 and 1, one notice, and both scans and both
  files in `history.state`.
- **The catalogs.** `npm run i18n:check` resolves `import.scanJoined` in
  the three languages.
- **In a browser and on a device.** Journey 195 and device journey D6 in
  [../e2e.md](../e2e.md).

## What was rejected

- **The second scan replaces the first.** F40's other rule. A reviewer
  part-way through a review would lose its edits to a scan made to add a
  receipt to it.
- **Telling a new result by identity.** `history.state` is a fresh clone
  after every write, so the held result and a new one never compare
  equal, and neither do two reads of the same one. The navigation's id
  tells them apart.
- **Folding the two results' diagnostics, confidence and raw data.** The
  import record holds one of each, and the confirm reads each as one
  value.
- **Joining while a run or a confirm is in flight.** Rows appended under
  a write would be neither in it nor clearly out of it.

## Consequences

- A scan made from **+** → **Scan Receipt**, or from the form, while a
  review is open adds to that review. Nothing is dropped unseen.
- One confirm writes both scans' rows as one import, with one history
  record, named by the photo count where the held side had photos, under
  the first scan's door and diagnostics.
- The history entry of an open wizard is rewritten on every join; Back
  still leaves the wizard in one step.
- A hand-off to `/import/file` from the page itself is now a real
  navigation: it raises the router's events, so the header's scroll reset
  runs for it as for any other.
- The wizard holds more state: a navigation id, a queue of waiting
  hand-offs, and whether its review is out of the entry.

## Departures from the issue and the plan

- **The door is the wizard's, not the join's.** The plan listed it among
  what the first result keeps; `ImportResult` has no such field, and the
  wizard's `resultDoor` carries it.
- **Beyond the plan:** a confirm that ends with a hand-off waiting does
  not leave the wizard; a hand-off that lands before the first review has
  reached the step waits for it; the wizard skips the navigation that
  built it by `currentNavigation()?.id`; a within-batch check's
  `existingTransactionId` is re-keyed with the row it names; and the
  re-check's second half became the private `settleVerdicts`, which the
  join shares.
- **The joined write-back holds the review as it stood at the join**, its
  edits and settled verdicts, not the two results as their doors handed
  them over.
- **Most cases were written after the code.** The smoke case was seen
  failing on the wizard as it was, with the row count above. The unit
  cases of the join and of the wizard were written once the implementation
  stood, and were not seen red.
- **The smoke case's first hand-off is seeded**, by `history.replaceState`
  and the harness's `navigateByUrl`: the testing harness's location never
  writes the real history. The second is a real `router.navigate` with
  `onSameUrlNavigation: 'reload'` and state.
- **The joined scan's smoke case is a commit of its own**, where the plan
  had one commit for all the emulator proofs.
- **Three rules came from the review of the finished change,** each with
  its case: a hand-off waits for a share in flight, a join over rows the
  wizard read itself writes the arrived result alone, and a held file that
  is no photo keeps its name. Over the final tree, with those three in,
  `test:ci` passed 14448 of 14448 and the smoke suite 1024 of 1024, with
  the static checks, the build, the functions' tests and the date specs in
  New York and Tokyo.

## What the browser and device runs found

Journey 195 of [e2e.md](../e2e.md), on 2026-12-20 against the emulators,
diagnostic-grade: the emulators have no provider, so each hand-off was
made with the app's own router, with state shaped as the camera's. The
first, from a dashboard scrolled to its end, opened `/import/file` on
*3 Review* with *Harbour Supplies* and the scroller at 0. The second, with
the review scrolled to 234, gave *Review 2 Transactions* with both rows
ticked, the notice *Added 1 row from the new scan to this review* on
screen and in the live region, the scroller at 0, and `history.length`
unchanged at 17. `history.state` held `import_1` on image 0 and receipt 0
and `import_2` on image 1 and receipt 1, the files `first-scan.png` and
`second-scan.png`, and the name *2 images (first-scan.png, ...)*. A load
of the same address restored both rows on the review step, and Back, once,
left for `/dashboard`.

Device journey D6, the same day in the native build on the iPhone
simulator, signed in to production and saving nothing, with two real scans
read on the device through **Choose from library**: the first, the
*Harbour Supplies* refund, opened *Review 1 Transaction* at its top. With
that review open, **+** → **Scan Receipt**, a second receipt and **Process
with AI** gave *Review 2 Transactions*, the notice *Added 1 row from the
new scan to this review*, the review at its top, and *Check 2 dates before
continuing*. The review was left by the bottom bar's *Dashboard*, and
nothing was imported.

The form's door was read in a browser on 2026-12-20, as journey 195's
step 6: two hand-offs under the door `form` joined as the camera's do, and
a reload restored both rows. The form's own scan was not made, there or on
the device.

Not read: a hand-off
during a run or a confirm; and a confirm of a joined review, which D6's
rule forbids.

## Known gaps

- **Back to the upload step and a new run, after a hand-off, confirms
  under the handed-over name, size and photos.** `processFiles` does not
  clear the hand-off's flag or its result. It was so for a camera review
  before this change; a review that began with the wizard's own files and
  then took a scan can now reach it too. Kept for filing.
  *Closed by
  [0272](0272-the-wizards-own-run-ends-a-hand-off-and-only-an-imperative-navigation-hands-one-over.md):
  a run takes the handed-over review out of the history entry and ends
  the hand-off before it reads, so its rows confirm under their own name,
  size, photos, diagnostics and door.*
- **The wizard read the state of any navigation that ended on its page.**
  A Back or a Forward between two `/import/file` entries carries the
  popped entry's state, and only the router's skip of a navigation to the
  address already shown kept a taken review from being handed over again.
  Not listed when this record was written; #680 lists it.
  *Closed by
  [0272](0272-the-wizards-own-run-ends-a-hand-off-and-only-an-imperative-navigation-hands-one-over.md):
  only an imperative navigation is read.*
- **The second scan's diagnostics, confidence and raw data are not
  recorded.** The import record holds the first's.
- **No case holds the write-back after a review was taken out of the
  entry for a write**, apart from the partial import's; and none holds a
  held row's tick following a verdict the join flipped.
- **The camera's navigate is pinned loosely**, as one of its extras; the
  form's exactly.
- **A share that arrives mid-review is as it was.** The share door drains
  its stash into the upload step, and joins no review. A hand-off that
  lands during the drain waits for it, and the shared file then stays
  selected on the upload step behind the review; no notice says so.
- **Two scans joined in turn over a review the wizard read itself leave
  only the later scan in the history entry.** Each join writes its arrived
  result alone there, so a reload offers the last scan and neither the
  wizard's own rows nor the scan before.
  *Closed by
  [0274](0274-an-import-that-never-started-gives-the-entry-back-what-it-held-and-scans-over-the-wizards-own-rows-are-kept-together.md):
  the wizard holds what a reload may offer and joins each arrived scan to
  it, so the entry holds the scans together, under the first one's door,
  and a reload offers them all. The wizard's own rows are still not
  restored.*
- **A hand-off that waits leaves only the arrived result in the entry
  until the join runs.** Not listed when this record was written; #680
  lists it.
  *Accepted by
  [0274](0274-an-import-that-never-started-gives-the-entry-back-what-it-held-and-scans-over-the-wizards-own-rows-are-kept-together.md),
  wait by wait: during a run, a confirm or a share's drain the entry had
  nothing else to lose; while a first review settles it holds the arrival
  alone for one task.*
- **The form's unsaved-change check is unchanged.**
- **A joined scan cannot be taken out again as one**, only row by row.
- **Journey 195 is diagnostic-grade**, and the form's door was read by
  its spec alone.
