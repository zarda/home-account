# 272. The wizard's own run ends a hand-off, and only an imperative navigation hands one over

**Status:** Accepted, implemented · **Date:** 2026-12-22 · **Issues:** #680

Reference documentation lives in
[../receipt-import.md](../receipt-import.md),
[../import-fields.md](../import-fields.md), [../routes.md](../routes.md),
[../testing.md](../testing.md) and [../e2e.md](../e2e.md).

A wizard that held a scan handed over by the camera or the form, and then
read files of its own, went on holding the hand-off: the import was
recorded under the scan's name, size, photos, diagnostics and door, and
the scan stayed in the history entry for a reload to offer again. Now
*Process* ends the hand-off before it reads. And the wizard read a review
from every navigation that ended on its page; now it reads one only from
a navigation the app began, the kind both doors make, so a Back or a
Forward can hand nothing over. The findings are rows of tracker #622,
from its follow-up bundle #680.

Closes two gaps of
[0262](0262-a-result-handed-to-a-wizard-already-open-joins-its-review.md):
a run after a hand-off confirming under the handed-over name, size and
photos, which that record lists, and the wizard taking the state of any
navigation that ended, which #680 lists and that record's own list did
not carry.

Amends 0262 on which navigations are read: one that ends on the page is
read only when its trigger is `'imperative'`. Applies
[0178](0178-a-schedule-is-held-to-its-ranges-and-a-refusal-says-what-was-written.md)'s
taking of a handed-over review out of the history entry to a second
moment, the start of a run.

Keeps 0262's join, its wait for a run, a confirm or a share's drain, its
once-only by the navigation's id, and its rule for what the entry holds
after a join.

## Context

### A run after a hand-off

A handed-over review sets `fromCamera`, `cameraImportResult`, the door
(`resultDoor`) and the photo count (`isMultiImage`,
`multiImageMetadata`). A hand-off's stepper is not linear, so the reader
can go back to the upload step, pick files and press *Process*.

`processFiles` in `import-wizard.component.ts` emptied the rows and read
the files, and cleared none of those five. The confirm then read the
hand-off where it should have read the run:

- `batchDescriptor` took the name and the size from `cameraImportResult`,
  not from the selected files;
- `sourceImageFiles` returned the hand-off's `sourceFiles`, so the rows
  just read were attached to the earlier scan's photos, by index;
- `confirmImport` took the hand-off's diagnostics and its door for the
  record's provenance;
- the processed-images card went on showing the hand-off's count;
- the history entry still held the handed-over review, so a reload
  dropped the run's rows and opened on the scan again.

0262 listed it, as older than its own work, and noted that a review which
began with the wizard's own files and then took a scan could now reach it
too.

### A navigation the browser began

0262 has the wizard read `router.lastSuccessfulNavigation()?.extras.state`
on each `NavigationEnd`, once per navigation id. The router copies a
popped entry's state into `extras.state`. So a Back or a Forward that
lands on an `/import/file` entry holding a hand-off, with the wizard
kept, would have handed that entry's review over a second time: rows the
wizard had already taken, joined to the review again.

Only the router's skip of a navigation to the address already shown kept
that out, and two entries of the page that differ by a query or a
fragment are not skipped. #680 lists it.

## Decision

### Process ends the hand-off, after taking its review out of the entry

After its busy guard, `processFiles` calls `consumeHandedOverReview()`
and then a new private `endHandOff()`.

The order matters. `consumeHandedOverReview` acts only while `fromCamera`
is set, and takes `importResult` out of `history.state`, leaving the
entry's other keys. `endHandOff` then sets:

| Field | To |
|---|---|
| `fromCamera` | `false` |
| `cameraImportResult` | `null` |
| `isMultiImage` | `false` |
| `multiImageMetadata` | `null`, its first value |
| `resultDoor` | `'camera'`, the field's first value |
| `recordReached`, `reviewConsumed` | `false` |

*Amended by
[0274](0274-an-import-that-never-started-gives-the-entry-back-what-it-held-and-scans-over-the-wizards-own-rows-are-kept-together.md):
`reviewConsumed` is removed, and `endHandOff` empties `keptForReload`,
what a reload may offer, in its place.*

`'wizard'` is not written to `resultDoor` here. That value stays
`joinHandOff`'s alone, since `keepForReload` reads it to know the held
rows are ones the wizard read itself. A confirm with no hand-off held
names the door `'wizard'` by itself.

`startOverWith`, a hand-off to a wizard with no rows, calls `endHandOff`
for the two flags it used to reset by hand, and then holds its own
result. What it does is unchanged.

### What the run's rows are after it

They are files this wizard read. The confirm names the record by the
first selected file, sizes it by the selected files, attaches the
selected photos, and records the run's own diagnostics under the door
`'wizard'`. The processed-images card shows no count.

### The entry

The handed-over review leaves the entry when the run starts, not at the
confirm. The entry keeps `fromCamera`, `door` and `multiImage`;
`ngOnInit` takes a hand-off only where `importResult` stands beside
`fromCamera`, so a reload reads them and holds nothing.

A run that fails, or one whose photos are queued offline, therefore
leaves no review to reload into. That is a change: before, the entry
still held the scan, and a reload after a failed run opened on it. The
rows of that review were already gone from the step, emptied by the run.

### A hand-off that arrives during the run

It waits, as 0262 decided, and is taken in the run's `finally`
(`takeWaitingHandOffs`). With rows read, it joins them as a join over a
wizard's own rows does: the door becomes `'wizard'`, and the arrived
result alone is written to the entry, under the arriving door. With
nothing read, it is a first hand-off.

### The stepper

The stepper is bound `[linear]="!fromCamera"`. It is linear again from
the render that follows *Process*. The button's handler is
`processFiles(); stepper.next()`: the flag is cleared before `next()`
runs, and the binding is refreshed after it, so in that click the stepper
is still the hand-off's and the step advances as it did.

### Selecting files ends nothing

`onFilesSelected` empties the rows on the step, as before, and leaves the
hand-off held and its review in the entry until *Process* is pressed. A
hand-off that arrives in that window finds no rows and takes the
`startOverWith` path.

### Only an imperative navigation hands a result over

`onNavigationEnd` records the navigation's id in `seenNavigationId`, as
before, and then returns unless `navigation.trigger === 'imperative'`.

- **The doors.** `camera-capture.component.ts` and
  `transaction-form.component.ts` both call
  `router.navigate(['/import/file'], { onSameUrlNavigation: 'reload', state })`,
  whose trigger is `'imperative'`.
- **The browser's.** A `popstate` and a `hashchange` navigation are
  recorded as seen. Their state is not read and nothing is queued.
- **The order.** The id is recorded before the trigger is asked. A
  navigation's trigger never changes, so the order cannot change which
  navigations are taken, and the id stays the one thing that makes a
  taking happen once.
- **The first navigation of a load** is imperative. It is `ngOnInit`'s,
  read from the history entry, and `onNavigationEnd` passes over it by
  its id, as 0262 decided.

### Where it is held

`import-wizard.component.spec.ts`.

- **The run.** Under *a scan handed to the wizard already open*, *once
  the wizard reads files of its own after a hand-off*, five cases:
  *confirms them under their own name, size, photos, diagnostics and
  door, not the hand-off's*; *takes the handed-over review out of the
  history entry as the run starts, and leaves the entry's other keys*;
  *stops counting the hand-off's photos on the processed-images card*;
  *puts no handed-over review back in the history entry when the run
  fails*; and *joins a hand-off that arrives during the run once it ends,
  and writes that one alone to the history entry*.
- **The stepper.** Under *the processing step as the user sees it*, with
  the real template and the real *Process* button: *moves to the
  processing step on Process after a hand-off, and is a linear stepper
  again from that render*. Its reading that the selected step is 1 is a
  guard: it held before the change and was never seen red. Its reading
  that the stepper is linear is the one the change turned.
- **The trigger.** Under *a scan handed to the wizard already open*, for
  `popstate` and for `hashchange` each: *takes no result from a
  navigation the browser began (…) into the review it holds, then or
  after a confirm*, and *queues no result from a navigation the browser
  began (…) while a run reads, and joins none once it ends*. And *takes
  the result of a navigation the app began (imperative), once*, which is
  a guard too: it passed on the wizard as it was.

The spec's navigation double now names its trigger, and `handOver` takes
one, `'imperative'` unless told otherwise.

A true Back between two entries of the page is not in the unit spec. Its
router is a double, and the testing harness's location writes no history.
Journey 207 reads it.

On the emulators, `import-wizard.smoke.spec.ts` holds the run, under
*ImportWizardComponent camera handoff (emulator smoke test)*: *a CSV the
wizard reads itself after a camera hand-off confirms under the CSV's name
and size, with the hand-off's row left out of the ledger and the record*. No
emulator case holds the trigger.

## What was rejected

- **Clearing only `fromCamera` and `cameraImportResult`**, the two fields
  #680 names. The entry would keep a review the wizard no longer holds,
  for a reload to offer; the card would keep the hand-off's photo count;
  and a `recordReached` left set by an earlier partial import would keep
  a later joined review from going back into the entry after a confirm
  that never started.
- **Ending the hand-off when files are selected.** A selection is not a
  run. The reader may take the file away again, and a share's drain
  selects files with no press at all; in both the review is still in the
  entry, and a reload still opens on it. Ending at the selection would
  take that away for a run that may never be made.
- **`trigger !== 'popstate'`.** A `hashchange` carries a popped entry's
  state as well. Naming the one trigger the doors use leaves nothing to
  list as the router gains others.

## Consequences

- Files read after a hand-off are recorded as what they are: their own
  name and size, their own photos, the run's diagnostics, the door
  `'wizard'`.
- After such a run the steps are locked in order again, as in a wizard
  that never took a hand-off.
- A reload after *Process* no longer opens on the earlier scan, whether
  the run read rows, failed or was queued offline.
- A Back or a Forward onto an entry of the page that holds a hand-off
  joins nothing.
- A caller that hands a result to the wizard must navigate with
  `router.navigate` or `navigateByUrl`. One that arrived by the browser's
  own history would be passed over.
- **The wizard's spec holds its history entry in memory for the hand-off
  cases.** Chrome drops a `history.replaceState` past the 200th within
  ten seconds, without a word. A count made while the cases of this work
  were written read 209 writes in about three seconds, five of them
  dropped, and whichever cases read the history last built their wizard
  on another case's entry. The describe *a scan handed to the wizard already open*
  now stands in `history.replaceState`, cloning each write with
  `structuredClone` as the browser clones one, and `history.state`, in a
  `beforeEach`. The browser's own entry is still read and written under
  *a review handed over in history*. A new case elsewhere in the file
  that writes the history counts against the 200.

## Departures from the issue and the plan

- **Seven things are reset, not two.** #680 names `fromCamera` and
  `cameraImportResult`. The photo count, the door and the two flags that
  answer for the entry go with them, for the reasons above.
- **The review leaves the entry at the run.** #680 speaks only of the
  name a confirm goes under.
- **`startOverWith` shares `endHandOff`.** Not asked for; the two resets
  it made are among the seven.
- **A `hashchange` is held beside a `popstate`.** #680 names the
  `popstate`.
- **The spec's history stand-in** was not planned. It came with the
  dropped writes.

## What the browser runs found

Journeys 206 and 207 of [e2e.md](../e2e.md), read on 2026-12-23 at 1024
by 768 on the tree at `2f26f3e5`, with the browser pane reported out of
view. Each hand-off was made with the app's own router, as journey 195
makes it; no model reads on the emulators.

**A run after a hand-off (206).** A two-row scan with two photos was
handed over, a two-row CSV chosen on the upload step and *Process*
pressed by a real Enter. The wizard then held no hand-off, no photo
count stood on the processing step, the stepper was linear, and the
entry kept `fromCamera`, `door` and `multiImage` without `importResult`
in each of forty-six samples from 50ms after the press. Confirmed by
real Enters, the import history listed *journey-206.csv*, 2
transactions, *CSV*, 99 B, and nothing under the scan's name. The
confirm's navigation takes the wizard's own entry, so one Back from its
landing passes the wizard by. After a second hand-off and run, a Back
onto the entry from the dashboard and a reload of it each opened the
upload step with nothing held. Selecting the file emptied the step's
rows and left the hand-off in the wizard and in the entry until
*Process*, as the gap below says.

**A Back between two entries (207).** With `/import/file?x=1` and then
`/import/file` in the history, the later entry holding a review joined
from two hand-offs, a Back and a Forward were each a `popstate`
navigation that kept the wizard. The Forward's `popstate` carried the
entry's `importResult`, two rows, and the wizard joined nothing: two
rows still, and the one notice of the join the app had made. From
another route, a Back built a new wizard that read the entry once as it
opened, and a Back and a Forward between the two entries again joined
nothing. A reload of the entry opened the review once.

**That reading needed results with no photo.** With a `File` in the
entry's state, as a door hands it over, the Forward's `popstate` carried
a `null` state in this browser, twice, and the router then wrote the
entry back with `navigationId` alone. A Back or a Forward could not have
joined a real scan there before the change either, and the entry no
longer offers the review to a later reload. A load of such an entry
does restore it, as journey 195 read.

Not read: a `hashchange`, a run of photos and what a confirm attaches
and records for it, a run that fails, a hand-off during a run, the
form's door, a real scan, and a second browser.

Read in view on 2026-12-23, over tree `c328c1ba`, the page drawing 24 or
25 frames in 400 ms at 1024 by 768, *Process* and the confirm pressed by
real clicks. 206, with a copy of the file under another name and other
rows, *journey-206b.csv*, the first being imported already: after the run
the wizard held no hand-off and no photo count, the stepper was linear,
and the entry held no `importResult` in each of 62 samples from 63ms after
the press; the history listed *journey-206b.csv*, 2 transactions, *CSV*,
99 B, and nothing under the scan's name; a Back onto the entry, a load of
its address and a reload each opened the upload step with nothing held.
207: the Back and the Forward were `popstate` navigations that kept the
wizard at two rows with the one notice, the Forward's carrying the entry's
two rows; from another route a Back built a new wizard that read the entry
once; a reload opened the review once with no notice. With a `File` in the
entry's state the Forward's `popstate` again carried `null` and the router
wrote the entry back with `navigationId` alone. `history.length` stood at
the browser's cap of 50, so entries were read by key and the count's
moving by one was not read. Not read: what the paragraph above lists.

## Known gaps

- **Selecting files after a hand-off empties the review's rows and ends
  nothing.** Until *Process* is pressed the wizard holds a hand-off with
  no rows on the step, and a reload brings the review back.
- **A run that fails after a hand-off leaves nothing to reload into**, by
  decision. After a failure that is no offline queueing the files stay
  selected, and *Retry* reads them again.
- **The other gaps of 0262 stand.** A hand-off that waited for a share's
  drain leaves the shared file selected on the upload step behind the
  review. Two scans joined in turn over a review the wizard read itself
  leave only the later scan in the entry. A hand-off that waits leaves
  only the arrived result in the entry until the join runs. The form's
  own scan, which needs a model's read, was not made.
  *The two-scans line is closed, and the waiting line accepted, by
  [0274](0274-an-import-that-never-started-gives-the-entry-back-what-it-held-and-scans-over-the-wizards-own-rows-are-kept-together.md).*
- **A confirm that never started, after the wizard read its own files and
  a scan joined them, put the whole joined review back into the entry**,
  the wizard's rows included, where the join had kept the scan alone. Not
  listed when this record was written; #685 lists it.
  *Closed by
  [0274](0274-an-import-that-never-started-gives-the-entry-back-what-it-held-and-scans-over-the-wizards-own-rows-are-kept-together.md):
  the wizard holds what a reload may offer, and a write that never
  started puts that value back, the scan alone.*
- **A true Back between two entries is held by no case**, only by the
  trigger a double names. Journey 207 is its one reading.
- **A history entry whose state holds a photo came back empty on a
  Forward inside the document**, in the pane's browser. The wizard kept
  shows the review still, and a later reload of that entry offers none.
  Not read in a window, nor in another engine.
  Read in view on 2026-12-23: the same, the Forward's `popstate` carrying
  `null` and the wizard still showing its rows.
- **No emulator case holds the trigger**, nor a run's photos, diagnostics
  or stepper; the one emulator case reads a CSV's name and size and what
  was written.
- **The 200-write limit is Chrome's.** What another engine does past it
  was not read; WebKit is known to throw (0178).
- **Not driven on a device.**
