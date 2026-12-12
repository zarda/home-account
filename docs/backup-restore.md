# The JSON backup and what a restore does to your account

The full backup is a single JSON file written from Data Management (`/data`),
and it is the only export that round-trips everything. The CSV export is a
report; this is a copy. Restoring one is the recovery path after a bad
delete-all, the migration path between accounts, and the reason the app can be
uninstalled without ceremony.

The reasoning behind how a restore writes, and what was rejected, is in
[ADR/0031](ADR/0031-a-restore-merges-into-the-row-it-finds.md).

## A restore has three rules, and the third is new

**Write at the backup's own id.** Every record goes back to the document it
came from. Restoring the same file twice therefore lands on the same documents
rather than appending a second copy of every row — which is what used to double
every balance, budget and chart while reporting success.

**Stamp the current account, never the backup's.** `userId` is taken from
whoever is signed in, not from the file. The security rules demand it, and it
is also what lets a backup be restored into a different account at all.

**Merge into the document already there.** A backup cannot carry everything a
row holds, so the write leaves keys it does not mention alone. This matters
most for receipt images: the file holds no Storage objects, and the objects are
reachable only through the transaction that names them, so a write that dropped
the receipt fields orphaned the bytes permanently — see
[docs/account-deletion.md](account-deletion.md) for why nothing can reach them
afterwards.

The cost of merging is stated rather than hidden: **a restore cannot clear a
field the backup dropped.** If you removed a note, a tag, a location or a
budget period after taking the backup, restoring that file leaves your removal
in place rather than bringing the old value back. Restoring is how you recover
data, not how you undo an edit.

## Two ways back in

There are two doors, and they are not two sizes of the same one.

**The `/data` restore** is this document's subject: the whole account, every
section, each record written at its own id and merged into whatever is already
there. Nothing is reviewed, nothing is checked against the rows you already
have, and the figures go back exactly as the file holds them — including a
fractional amount in a currency that has no place for one, if an older version
of the app wrote it. It is the recovery path.

**The import wizard's file picker** takes the same file and does something
narrower. Only the `transactions` array is read; categories, budgets, rules,
goals and snapshots are ignored. Every row lands on the review card as a new
transaction with a new id — not at the id the backup names, so this cannot
restore *over* anything — and it is duplicate-checked against the account
before you confirm. Every amount is rounded to its currency's minor unit on the
way in.

Three things are checked against the account rather than trusted from the
file ([ADR 0147](ADR/0147-a-row-is-graded-by-what-its-door-can-vouch-for.md)):

- **The category.** An id this account holds, active and on the row's own side
  of the ledger, keeps the full grade. One it does not hold — deleted since,
  from another account, or on the other side — and a row that names none are
  filed under the row's own catch-all (*Other* for an expense, *Other Income*
  for income) and flagged low-confidence rather than presented as settled.
- **The recurring-rule link.** It travels only when it names a rule this
  account holds, paused rules included; otherwise, or if the rules cannot be
  read, the row arrives with the file's `isRecurring` flag and no link. A link
  to a rule that does not exist is worse than none, because the recurring
  detector never clusters a linked row again. The review card cannot show a
  carried link yet.
- **The rate.** The row's stored exchange rate travels — never its converted
  figure, because the card can still change the amount — and at confirm the
  written snapshot is the amount actually being written at the file's rate. It
  applies only while the row keeps the currency the rate converts from and the
  file's base currency is the account's; a currency changed on the card, or a
  file stamped in another base currency, converts at today's rate instead.

What does not come with it, against the table below: the row's id, its
`createdAt` — the row is stamped with the moment it is imported — and its goal
link and that link's figure. Receipt images are sourced by neither door. Use
it to bring some transactions back, or to bring them into a different account,
and look at them first
([ADR 0113](ADR/0113-the-wizards-picker-takes-a-backup-and-grades-the-category-it-defaulted.md)).

The row the `/data` path never asks about is the duplicate: restoring a file
onto an account that still holds those rows is a no-op *because* of the
merge-by-id, not because anything compared them. Import the same file through
the wizard instead and the rows are new documents, so the duplicate pass is
the only thing standing between you and a second copy.

## What comes back verbatim, what is recomputed, and what is never sourced

| Section | Verbatim from the file | Recomputed after the restore | Never sourced from a file |
|---|---|---|---|
| Transactions | id, amount, currency, the historical rate and base-currency figure, category, description, date, note, tags, location, period, `createdAt`, the recurring link, the goal link and its figure | — | receipt images; the share keys (`sharedWith`), which the export leaves out |
| Categories | id, name, icon, colour, type, parent, display order, deleted-or-not | — | the built-in categories, which are generated rather than stored |
| Budgets | id, category, name, amount, currency, period, dates, alert threshold, active-or-not | `spent`, from the restored ledger | — |
| Recurring rules | id, name, type, amount, currency, category, description, frequency, dates, the reminder lead (`remindDaysBefore`), the `salt` its postings' ids are keyed by (a rule whose file holds none, or one that is not 32 lower-case hex characters, draws a fresh one), **paused-or-not** | `nextOccurrence`, from today | `lastProcessed` |
| Goals | id, kind, name, target, currency, target date, checklist items, note, contributed balance, active-or-not | `linkedAmount`, from the restored ledger | — |
| Monthly insights | the whole snapshot, at its month-key id | — | — |
| Saved searches | id, the query, its label, pinned-or-not, when it was last used | — | — |
| Stored answers | id, the question, its resolved scope, the figures it answered with, pinned-or-not, when it was computed | — | — |
| Category memory | the merchant key (which is the id), the category it settled on, the sample description, how many times it was confirmed | — | — |
| Tag memory | the merchant key (which is the id), the tags kept and the tags suppressed, the sample description, the count | — | — |
| Import history | id, the file and its source, the door and engine, the outcome and its counts, when it ran | the list of transaction ids, pruned to the rows this restore actually wrote | — |

One qualification to *verbatim*: a transaction's historical rate and
base-currency figure are restored only as a set. All three snapshot fields have
to be present, the base currency a non-empty string, the rate a finite
number above zero and the base-currency figure a finite number
(`readTransactionSnapshot`, shared with the wizard's picker —
[ADR 0147](ADR/0147-a-row-is-graded-by-what-its-door-can-vouch-for.md)); a row
whose snapshot fails that is written without one, and the write converts it at
today's rate.

The split is deliberate. Anything the app can derive from the restored data is
derived, so a restore cannot install a counter that disagrees with the ledger;
anything it cannot derive travels verbatim, because the alternative is
inventing it. A goal's contributed balance has no transaction source, so it
rides in the file; a budget's `spent` has one, so it does not. That is why
budgets are written after transactions and goals are settled after both.

## A paused rule comes back paused, and a deleted category stays deleted

Pausing a recurring rule and deleting a custom category are both stored as a
flag, and both used to be switched back on by a restore. A rule paused in March
came back active, and the dashboard's catch-up — which runs on load with no
user action — started posting money for it again at its next due date.

One thing does not survive: a restored rule has its `nextOccurrence` recomputed
from today, so nothing accrues for the time the backup sat on disk, and
resuming a restored pause later behaves like a fresh resume rather than picking
up the stored pointer. See [docs/recurring.md](recurring.md) for the catch-up
contract itself.

## A shared row comes back private

A row shared into a household names it in `sharedWith`, a list of share keys
(`households/{hid}`). The export leaves that field out of every row: each key
names a household of the account that took the backup, meaningless in any
other account, and together they would be a list of its memberships in a
file meant to be kept. The CSV export writes no share key either.

A restore never sources `sharedWith`, so no file shares a row into a
household. A row the restore creates is private; a row it merges onto a live
one keeps whatever keys that row already holds, since the merge leaves keys
it does not mention alone. The restore's confirmation says so before
anything is written: *A restored transaction that isn't already in this
account comes back private; share it again from Transactions. One that is
keeps its sharing.* Nothing else in the file depends on the keys, so a file
without them is still a complete `1.5` file, and leaving them out needed no
version bump.

A merged row can keep its keys while the fields its copies reveal change, and
a restored category can change what a copy shows. So before writing anything
the restore marks every live household in the account's index
(`users/{uid}/households`) as owed a full pass, and as it ends it waits for
one full pass over every live membership
(`LedgerShareService.reconcileAll('restore')`), which rewrites each copy that
differs from its row and takes out any copy whose row no longer names the
household. The households are marked again as each category and row write
lands: a sweep that read the categories or listed the rows before a write
reached the server began before that mark, and its end cannot clear it.
Neither step can fail the restore: the mark stays in this device's ledger
journal through a restore that stops part-way or ends offline, and the next
sweep runs the pass
([ADR 0159](ADR/0159-a-copy-follows-its-row-in-a-commit-of-its-own-and-a-sweep-repairs-what-the-follow-ups-miss.md)).

## Monthly insights yield to whatever is newer

Snapshots are the one section a restore may decline to write. Each carries a
`revision`, and the security rules require a rewrite to advance it — so
restoring a file whose snapshot is at the same revision as the stored one is
not a write the rules will take.

The restore reads the stored month first and then does one of three things: it
writes the snapshot if the month has none, it leaves the stored one alone if
that one is at or above the backup's revision, and it writes over the stored
one only if the backup is genuinely newer, keeping the `createdAt` already
there. A month left alone counts as restored, because the account already holds
what the file asked for.

The practical effect is that restoring the same file twice reports nothing
skipped, and restoring an old backup over months you have since regenerated
keeps your regenerated versions. Snapshots are derived data in any case — any
month can be rebuilt from the restored ledger with Regenerate.
[docs/insights.md](insights.md) covers what a snapshot holds.

## What the two toasts mean

The confirmation dialog names the count of every section in the file, matching
the preview panel above it. Afterwards one of two things is reported:

- **"N records restored"** — every row in the file is accounted for. `N` is the
  sum of every section, goals included, and counts months left alone because
  the stored snapshot was already current.
- **"N records restored, M skipped (sections)"** — `M` rows could not be
  written, and the sections they belong to are named, each once, by the
  label the Data hub gives its kind in the reader's language (*Categories,
  Goals*; *カテゴリ、目標*), joined by `common.listSeparator`, never by
  their ids; a section with no label, which only a code change could
  bring, is shown by its raw id rather than losing the notice
  ([ADR 0228](ADR/0228-a-list-and-a-rows-name-take-their-separators-from-the-catalog-and-a-notice-names-a-section-by-its-label.md)). The full list, with the
  reason for each row, goes to the browser console. A restore never abandons
  the rest of the file over one bad row.

A row is skipped when its write is refused or fails — a rule saved with a
frequency the app now refuses (an interval below 1, or a day, weekday or month
outside its range, listed as `INVALID_RECURRING_FREQUENCY` and refused before
anything is written), a transaction whose amount the rules reject, a network
error mid-restore. Re-running the same file is safe, and is the fix for a
network error; a refused row is refused again until the file is corrected or
the rule is made by hand ([recurring.md](recurring.md#restoring-a-backup-that-contains-a-bad-rule)).

## Versions

The file carries the schema version that wrote it, and the restore refuses
anything newer than the running build understands rather than half-reading it —
a file from a newer version may hold sections this build would silently drop.
Older versions are read: a backup without a section simply restores fewer of
them, and a flag that did not exist when the file was written reads as its
default.

| Version | Added |
|---|---|
| 1.0 | transactions, categories |
| 1.1 | monthly insight snapshots |
| 1.2 | budgets, recurring rules |
| 1.3 | goals |
| 1.4 | goal links on transactions |
| 1.5 | saved searches, stored answers, category memory, tag memory, import history |

Not every field a transaction later gains needs a row here. A field rides
across a restore for free the moment it is added to `CreateTransactionDTO`
and the restore's own field-by-field rebuild copies it across — a version
bump is only for a field that needs something recomputed from it once it is
back. `splitGroupId` (see [docs/splits.md](splits.md)) took the first path:
it joined the DTO and the restore's copy so a split purchase's rows keep
their shared id coming back in, with nothing to recompute and no bump.
`sharedWith` took neither path: the export leaves it out and the restore
never writes it ([above](#a-shared-row-comes-back-private)), again with no
bump. A recurring rule's `salt` needed none either: the restore hands it to
`createRecurring` beside the rule's id, and nothing is recomputed from it
([ADR 0174](ADR/0174-a-postings-digest-carries-a-salt-only-its-rule-holds-and-the-drain-reads-once.md)).

## Privacy

The file is written to wherever you save it and never leaves the device on its
own. It holds your full ledger in clear text — descriptions, notes, amounts and
category names — so it deserves the same handling as a bank statement. It does
not contain receipt images, credentials, or any authentication token, and
restoring it into another account rewrites every `userId` to that account's.

Three stored kinds are deliberately absent, and the deletion dialog names
all three before it erases anything. They are the only kinds the cascade
removes that the file does not carry, and a spec checks that list against the
cascade so a fourth cannot be added by omission
([ADR 0143](ADR/0143-the-backup-carries-what-erasure-takes-except-what-it-must-not.md)).

**Stored provider keys** (`users/{uid}/secrets`) are the credentials this file
promises not to hold, and reading them to count them would decrypt them for a
figure nobody needs.

**Feedback entries** (`users/{uid}/feedback`) are messages already delivered to
the developer, not account data worth migrating, and restoring them would
re-fire the mail trigger ([feedback.md](feedback.md)) and send every one again.

**The sign-in history** (`users/{uid}/securityEvents`) is an audit trail. The
rules refuse an update to a security event, so restoring the same file twice
would fail every row on the second pass and break the rule that a re-run is
safe; the service stamps each event with *now* and with the device doing the
restoring, so a restored log would say every historical sign-in happened during
the restore; and a file restored into a second account would furnish that
account with sign-ins it never had.

**Household memberships** are not in the file either, and they are not
among those kinds: the Data hub names them, with the rows shared into them,
as memberships rather than a record kind ([data.md](data.md)), so the three
above stay the whole list checked against the cascade. The deletion
dialog's backup offer names what belongs to the households all the same:
the file carries neither which households the transactions are shared with
nor anything that belongs to a household (its shared transactions, budgets,
goals and contributions), and restored transactions come back private. A
spec pins those phrases beside the three kinds. The file could not carry them
usefully in any case. A household belongs to every account in it, not to the
one being backed up; the rules admit a member only through a live invite of
the household's current generation, so a membership restored from a file —
into this account after a dissolve, or into another account altogether —
would be refused; and the index that lists them (`users/{uid}/households`)
is tied by the rules to those member documents, so it could not be restored
without them. The copies of shared rows, and a household's own budgets,
goals and contributions, live under the household and stay out for the same
reason. Rejoining is an invite away, and sharing a row again is a choice
made on the row ([household.md](household.md),
[ADR 0158](ADR/0158-an-account-holds-up-to-ten-memberships-each-named-by-an-index-it-owns.md)).
