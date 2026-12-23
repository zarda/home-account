# 274. An import that never started gives the entry back what it held, and scans over the wizard's own rows are kept together

**Status:** Accepted, implemented · **Date:** 2026-12-23 · **Issues:** #685, #680

Reference documentation lives in
[../receipt-import.md](../receipt-import.md),
[../import-fields.md](../import-fields.md),
[../testing.md](../testing.md) and [../e2e.md](../e2e.md).

A wizard that read a CSV itself and then took a scan kept the scan alone
in its history entry, for a reload to offer. When *Import* was then
pressed and the write never started, the wizard put the whole joined
review into the entry in the scan's place, the CSV's rows with it, and a
reload would have offered those rows as receipt rows under the scan's
door. Now the wizard holds, in memory, what a reload may offer, and
writes the entry from that value alone: after a write that never started
the entry holds the scan again. The same value keeps scans together: two
scans joined in turn over rows the wizard read itself, or after a partial
import, are both kept for a reload, where only the later was. The
findings are rows of tracker #622, from its follow-up bundles #685 and
#680.

Closes a gap of
[0272](0272-the-wizards-own-run-ends-a-hand-off-and-only-an-imperative-navigation-hands-one-over.md)
that #685 lists and that record's own list did not carry, the putting
back of the whole joined review after a confirm that never started, and a
gap of
[0262](0262-a-result-handed-to-a-wizard-already-open-joins-its-review.md),
two scans joined in turn over a review the wizard read itself leaving
only the later scan in the entry.

Settles a second line of 0262's that #680 lists, a hand-off that waits
leaving only the arrived result in the entry until the join runs: it is
accepted, wait by wait, below.

Amends 0262 on what the entry holds where it may not hold the whole
review: the arrived results together, in the order they came, and no
longer the last one alone. Amends 0272's table of what `endHandOff`
resets: `reviewConsumed` is gone, and `keptForReload` is emptied in its
place.

Keeps 0262's rule that a reload never restores rows the wizard read
itself, its whole joined review in the entry for a review that came
through a door, and
[0178](0178-a-schedule-is-held-to-its-ranges-and-a-refusal-says-what-was-written.md)'s
taking of the review out of the entry before the write and its putting
back when the write never started.

## Context

### What went back after a write that never started

0178 takes a handed-over review out of the wizard's history entry as
*Import* is pressed, and puts it back when the service answers
`IMPORT_NOT_STARTED`: nothing was written, so a reload may offer it
again. `restoreHandedOverReview` in `import-wizard.component.ts` wrote
`cameraImportResult` there.

0262 let a scan join rows the wizard read itself. `joinHandOff` then
builds one result out of the wizard's state and the scan, and holds it as
`cameraImportResult`, under the door `'wizard'`. For the entry 0262
decided otherwise: `keepForReload` wrote the arrived scan alone, since a
reload restores an entry as one batch of receipt rows, which rows read
from a CSV are not.

So the two writes disagreed. After a CSV, a scan and a confirm that never
started, the entry held the whole joined review beside `fromCamera` and
the scan's door. A reload would have opened it as a handed-over review:
every row marked a receipt row, the CSV's among them. #685 lists it, read
in code only. The emulator case written for this change read it before
the fix: the entry held three rows under the CSV's name.

### Scans over the wizard's own rows, and after a partial import

Wherever the entry could not hold the whole review, `keepForReload` wrote
the arrived result alone. A second scan's write therefore replaced the
first's. 0262 lists it for a review the wizard read itself. The same held
after a partial import, where a round has reached the record and the
review still holds rows that may have landed: of two scans joined after
it, a reload offered the later.

### Why the entry cannot be read for it

Each door hands its scan over by a navigation to the address already
shown. The router replaces the entry's state with that navigation's own
before the navigation ends, so the earlier scan is gone from
`history.state` by the time the join runs. And a browser may refuse any
write to the history. What a reload may offer has to be held by the
wizard.

## Decision

### One value: what a reload may offer

A private `keptForReload: HandOff | null`: the handed-over results none
of whose rows can have been written, with the door and the photo flag the
entry carries beside them.

| When | `keptForReload` becomes |
|---|---|
| a first hand-off is held (`holdHandOff`) | that hand-off, as it arrived |
| a scan joins (`joinHandOff`) | what `keepForReload` decides, below |
| a round reaches the history record (`reachRecord`) | nothing |
| the hand-off is over (`endHandOff`): a run of the wizard's own, or a hand-off to a wizard with no rows | nothing, and then the new hand-off where there is one |

The entry is written from this value and never read back for it.
`reviewConsumed` is removed: the value being empty or not says what it
said.

### What a join keeps

`keepForReload(handOff)` sets the value by one rule and writes it.

- **A review that came through a door, no round of it having reached the
  record:** the whole joined review as it stands, under the review's
  door, as 0262 decided.
- **Otherwise**, the held rows being ones the wizard read itself
  (`resultDoor` is `'wizard'`) or a round having reached the record:
  - with nothing kept yet, the arrived result alone, under the door that
    handed it over;
  - with something kept, that value joined with the arrived result
    (`arrivalsJoined`), under the first one's door, and `multiImage`
    true once the joined result counts two images or more.

So two scans over a CSV are both kept, and a third with them; and two
scans after a partial import are both kept, with no row of the round that
reached the record.

### How two arrivals are joined

`arrivalsJoined` calls `joinImportResults`, the review's own join, with
`warnings` defaulted to an empty list on both sides, since a door may
hand none over and the join spreads them. It then runs
`findWithinBatchDuplicates` over the joined rows, as a run does, and a
row that repeats another of the batch is flagged a duplicate and
unticked. One receipt scanned twice is therefore not offered ticked twice
by a reload.

The rows are the scans' as their doors handed them over, not as the
reviewer has edited them on the step. That is how a single scan over a
CSV was already kept.

### The write

`writeKeptForReload` writes `importResult` and `fromCamera: true` into
the current entry beside its other keys, with `door` and `multiImage`
where the value knows them, and answers whether the browser took the
write. With nothing held it writes nothing.

### The putting back

`restoreHandedOverReview` now calls `writeKeptForReload`, while the
wizard holds a hand-off and has not been torn down. What goes back is
therefore:

- a handed-over review, whole, when no round reached the record, as
  before;
- over rows the wizard read itself, the scans that joined them and not
  the review on the step;
- nothing once a round has reached the record, unless a scan has joined
  since, which goes back alone or with the scans that joined beside it.

A browser that refuses the write leaves the entry as it is, and the value
stays held: the next *Import* that never starts tries again.

### What does not move

The review in memory is untouched. After a write that never started the
wizard stays on its step with every row, and a second *Import* writes
them all, the scan's photo attached.

A reload still restores no row the wizard read itself. After a CSV and a
scan it opens on the scan; the CSV is read again from its file.

A run of the wizard's own ends the hand-off (0272) and with it the value:
a scan that joins the next run's rows goes into the entry alone.

### A hand-off that waits: accepted, wait by wait

While a hand-off waits, the entry holds the arrived result alone, because
the router wrote it. #680 lists that. For each of the four waits:

| The wait | What the entry lost |
|---|---|
| a run reading files | nothing: *Process* had already taken the review out of the entry and ended the hand-off (0272) |
| a confirm writing rows | nothing: the review was taken out of the entry for the write |
| a share being drained | nothing: a drain starts only in a wizard with no rows |
| a first review still on its way to the step | the first review, for one task: until the join runs and writes both |

The fourth is a real window. A reload inside that task, or a browser that
refuses the join's write, loses the first scan from the entry. It is left
as it is, and listed under the known gaps.

### Where it is held

`import-wizard.component.spec.ts`, under *a scan handed to the wizard
already open*.

- **The write that never started.** Under *an import that never started,
  over rows the wizard read itself and a scan that joined them*, three
  cases: *gives the history entry back the scan alone, under the door
  that handed it over*; *keeps the whole review on the step, and a second
  Import writes every row with the scan's photo*; and *a reload of that
  entry opens on the scan's rows only*.
- **Scans kept together.** Under *scans that arrive where the history
  entry may not hold the whole review*, seven cases: *keeps two scans
  joined in turn over a CSV together, under the first one's door, and a
  third with them*; *a reload of that entry opens on the scans' rows, as
  one review and with no notice*; *keeps two scans joined in turn after a
  partial import together, and no row of the round that reached the
  record*; *joins a scan handed over with no warnings to the one kept,
  without a throw*; *flags and unticks, in what it keeps, a receipt
  scanned twice over a CSV*; *starts over once the wizard reads files of
  its own again: the next scan goes in alone*; and *puts both scans back
  after an Import that never started*.
- **A refused write.** *puts a first hand-off back on the second Import
  that never starts, when the browser refused the first putting back*.

**The harness writes the entry as the router does.** The spec's
`handOver` now replaces the in-memory entry's state with the
navigation's, as the router does for a navigation to the address already
shown. Before, it left the entry as it was, and no case could tell a
value the wizard holds in memory from one it reads back from the entry.
Two cases that read the router's id beside the review now read the id of
the navigation that handed the scan over.

On the emulators, `import-wizard.smoke.spec.ts`, under
*ImportWizardComponent camera handoff (emulator smoke test)*: *an import
a shut client never starts, after a scan joined the rows of a CSV, gives
the entry back the scan alone, and a wizard built on that entry offers no
CSV row*. The case has a Firebase app of its own and terminates its
Firestore, so the real service answers `IMPORT_NOT_STARTED`. It holds
what the entry is given back and what a wizard built on it offers. It
does not show the router replacing the entry, which the test bed's
location never reaches. It was run against the code before the fix and
failed: the entry held three rows under the CSV's name.

## What was rejected

- **Reading the earlier scan back from the entry at the join.** The
  router has replaced the entry's state by then, and a refused write
  would leave the entry behind what the wizard knows. A value held in
  memory keeps three paths whole: a second *Import* after a putting back
  the browser refused, a join's write the browser refused, and a Back to
  another entry of the page.
- **Putting the whole joined review back**, as the wizard did. A reload
  restores an entry as one batch of receipt rows, which rows read from a
  CSV are not, and 0262's rule that the wizard's own rows are never
  restored stands.

## Consequences

- After a CSV, a scan and an *Import* that never started, a reload offers
  the scan's rows and no CSV row.
- Two or more scans joined over rows the wizard read itself, or after a
  partial import, are all offered by a reload, as one review under the
  first one's door, with no notice.
- A receipt scanned twice over a CSV comes back from a reload with its
  second copy flagged and unticked.
- A putting back the browser refused is tried again by the next *Import*
  that never starts.
- After a partial import, a scan that joined and an *Import* that never
  started, the scan goes back into the entry; before, nothing did.
- A reload restores the scans as handed over. Edits made to their rows on
  the step are not in the entry.

## Departures from the issues and the plan

- **One commit carries both fixes.** The write that never started and the
  scans kept together both live in `keepForReload` and
  `restoreHandedOverReview`, over the one value.
- **`reviewConsumed` was removed**, where the plan kept it as a flag that
  no longer decided anything.
- **The harness change was asked for by neither issue.** It came with
  the value being held in memory, which no case could have told from a
  read of the entry.

## What the browser runs found

Journeys 209 and 210 of [e2e.md](../e2e.md), read on 2026-12-23 at 1024
by 768 on the tree at `abb450a5`, on the emulators as the seeded account.
The window was reported off screen for the whole run, so
neither was read in view: what is read is the model, the DOM and the
history entry, with real clicks that landed. Each hand-off was made with
the app's own router, as journey 195 makes it; no model reads on the
emulators.

**A reload after an import that never started (209).** The wizard read a
two-row CSV by a real click on *Process with AI*. A one-row scan with one
photo was handed over under the door `'form'`: three rows on the review,
one notice, and the entry holding the scan alone. The import service's
`confirmImport` was replaced in the page by one that rejects with
`IMPORT_NOT_STARTED`, and *Continue 3* and *Import 3 Transactions* were
pressed by real clicks. The stand-in was called once with all three rows
under the CSV's name and the scan's photo; the notice read *The import
could not start, so nothing was saved. Check your connection and try
again.*; the wizard stayed on its step with three rows; and the entry
held the scan alone again, written back. A reload opened *Review 1
Transaction* on the scan's row, with no CSV row anywhere in the wizard.

**Two scans over a CSV (210).** A two-row CSV was read, and three scans
were handed over in turn, under the doors `'camera'`, `'form'` and
`'camera'`. After the first the entry held that scan alone; after the
second both, named *2 images (journey-210-a.png, ...)*, under the door
`'camera'` with `multiImage` true and no CSV row; after the third all
three. A reload opened *Review 3 Transactions* on the three scans' rows,
all ticked, with no CSV row, no notice standing and the live region
empty.

Nothing was imported in either.

Not read: a second *Import* letting the write through; a refusal by the
real service, which the emulator case holds on a shut client; a real
scan, which needs a model's read; the same receipt scanned twice and two
scans after a partial import, which the spec holds; a phone's width; and
either journey in view.

## Known gaps

- **A history entry whose state holds a `File` came back empty on a Back
  inside the document**, in the pane's browser, as 0272 records for a
  Forward. Journey 209's step 5 met it: after a real click on the
  sidebar's *Dashboard* and a Back, the entry held `navigationId` alone
  and the wizard opened on its upload step with nothing to offer, the old
  review included. Not read in a window, nor in another engine.
- **A hand-off that waits for a first review** leaves the arrived result
  alone in the entry for one task, by decision, as above.
- **A run that fails after a hand-off leaves nothing to reload into**, as
  0272 decided.
- **The rows kept are the scans' as handed over.** A reviewer's edits to
  a joined scan's rows are lost to a reload, as a single scan's already
  were.
- **The emulator case does not show the router replacing the entry.** Its
  hand-off is a real `router.navigate`, but the test bed's location never
  writes the real history.
- **Both journeys are diagnostic-grade**: the hand-offs are made by the
  router from the page, and in 209 the failure is a stand-in. Neither was
  read in view.
- **Not driven on a device.**
