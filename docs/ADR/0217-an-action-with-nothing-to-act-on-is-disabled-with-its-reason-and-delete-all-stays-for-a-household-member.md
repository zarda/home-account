# 217. An action with nothing to act on is disabled with its reason, and Delete All stays for a household member

**Status:** Accepted, implemented · **Date:** 2026-12-06 · **Issues:** #589

Reference documentation lives in [../page-states.md](../page-states.md),
[../data.md](../data.md), [../one-shot-reads.md](../one-shot-reads.md),
[../accessibility.md](../accessibility.md),
[../ui-audit/ledger-2026-11.md](../ui-audit/ledger-2026-11.md) and
[../e2e.md](../e2e.md).

Reports' *Export* and the data page's *Full Backup*, *Transactions CSV*,
*Manage receipt images* and *Delete All* are now disabled when what each
acts on is known to count nothing, with the reason shown beside the control
and named as its description. A count that is still loading or could not be
read is not zero, and leaves its action offered. *Delete All* stays offered
at zero transactions for an account whose index names a household, where a
run still removes the account's rows from its households. The finding came
from the whole-app walk of
[0207](0207-the-whole-app-is-walked-in-tiers-what-the-size-rule-allows-is-fixed-and-read-again-the-rest-is-drafted-to-file-and-the-device-runs-read-webkit-against-the-emulators.md)
and is a row of tracker #622.

## Context

Read in a browser against the emulators on 2026-11-21, and on the unfixed
tree on 2026-12-06, in English:

- On a new account's empty month Reports' *Export* opened *Export Data*
  reading *0 transactions* with its own *Export* enabled. With the period's
  read still pending, *Export* stood enabled beside *Loading report
  data...* while the page held no rows.
- On `/data`, beside counts of 0 for every kind, *Full Backup*,
  *Transactions CSV*, *Manage receipt images* and the Danger Zone's
  *Delete All* were enabled. *Delete All* led through two confirms, the
  second asking for a typed DELETE, to delete nothing.
- `/ai` already did the opposite: its clears are disabled at 0.

*Delete All* at zero rows is not always over nothing.
`TransactionService.wipeTransactions` removes the rows and then takes the
account's copies out of every household its index names. When that purge
fails it rejects with `CopiesNotPurgedError`, and
`settings.transactionsDeletedCopiesKept` tells the reader to try again
through the same button. That retry finds no rows, deletes 0 and runs the
purge again.

## Decision

### Disabled, reachable, and described by its reason

A held control is `disabled` with `disabledInteractive`, so it stays in the
tab order and a screen reader reaches it. Its reason is a line of text
beside it, and the control names that line with `aria-describedby`, so the
reason is seen and heard. The line and the attribute are present only while
the control is held. A press on a held control does nothing: each handler
returns first when its own condition holds. It is the pattern the note
translation's button already used.
*Extended by
[0301](0301-a-held-queue-button-is-described-by-its-card-and-the-drain-asks-whose-receipt-it-was-before-it-writes.md):
the offline queue's *Sync Now* and *Clear Queue* are described the same way
while held, by the lines of their card that are drawn, with no line written
for the hold.*

### Unknown is not zero

A count still loading, or one the server would not give, leaves its action
offered. Each condition is true only for a count known to be 0.

### Reports

`ReportsComponent.exportHeldKey` is the reason as a catalog key, or null:

| The period's read | Reason |
|---|---|
| still out | `reports.exportLoading`, *Report data is still loading.* |
| failed before it answered ([0214](0214-a-read-that-fails-before-it-answers-says-so-with-a-retry-and-a-client-that-shut-down-sends-the-reader-to-a-reload.md)) | `reports.exportLoadFailed`, *Report data couldn't be loaded.* |
| answered with no row | `reports.exportNothing`, *There are no transactions to export in this period.* |

The export dialog refuses an empty set of its own accord: opened over no
transactions, its *Export* is held with `reports.exportNothing` as its
description, and `export()` returns at once.

### The data page

`DataManagementComponent` reads `StoredDataService.counts()`, which the
data hub above it already loads, and `ReceiptQuotaService.imageCount()`,
null until it is known:

| Action | Held when | Reason |
|---|---|---|
| *Full Backup* | every kind that has a count counts 0 | `settings.nothingToBackUp` |
| *Transactions CSV* | transactions count 0 | `settings.noTransactionsToExport` |
| *Manage receipt images* | the image count is 0 | `receiptImages.noneYet` |
| *Delete All* | transactions count 0 and the index names no household | `settings.noTransactionsToDelete` |

*Full Backup* looks only at kinds that have a count: the stored provider
keys have none (`subcollection: null`) and neither hold it open nor shut.
A new account's first sign-in is a stored security event, so *Full Backup*
is offered on an account that holds nothing else. The guard is in the
button's own handler, `onFullBackup()`: `exportFullBackup()` itself runs
whatever is stored, because account deletion awaits it.

While an export runs, the two export buttons are disabled outright, as
before.

The counts are read again after a wipe ends, whether it resolved or not,
after a backup restore or a CSV import, and after every transaction
written or removed while the page is open (`TransactionService.lastMutation`,
so a row added through the shell's quick-add), so the actions follow what
is left. An import's own rows are not read one by one; its closing read
covers them.

### Delete All and the household

The owner chose that *Delete All* at zero transactions stays for an account
in a household, since copies may still stand there, and that its words then
say what a run does.

"In a household" is read from the index the wipe itself walks:
`TransactionService.hasIndexedHouseholds()` reads
`users/{uid}/households` once as the page is built, **ended memberships
included**, since the purge covers them. It is not the household page's
listener, which is not open on `/data`. The answer is one of three:

- **none:** at zero transactions *Delete All* is held, with
  `settings.noTransactionsToDelete`;
- **some:** at zero transactions it stays enabled, described by
  `settings.deleteAllHouseholdOnly`, *You have no transactions of your own.
  Delete All will remove your rows from your households.*, and a run goes
  through both confirms to `wipeTransactions`;
- **unknown,** while the read is out and after it failed: counted as in a
  household.

Above zero transactions, or before the count is known, the button carries
no description.

### Where it is held

- **Reports.** `reports.component.spec.ts`, *Export, over a period with
  nothing to export*: held with its reason beside it and as its
  description in each of the three states, no dialog opened by a press,
  enabled over rows, the three reasons in each catalog inside a 320px page.
  `export-dialog.component.spec.ts`, *opened over no transactions*.
- **The data page.** `data-management.component.spec.ts`, *an action with
  nothing to act on*: each action at its own zero, while loading and while
  unavailable; `secrets` taking no part; *Full Backup* still running for
  account deletion; *Delete All* held with no household, offered with a
  current membership, an ended one and an index that could not be read,
  and still reaching `wipeTransactions`; the counts read again after a
  wipe, a restore and an import, and once for each transaction written or
  removed while the page is open.
- **The index.** `transaction.service.spec.ts`, *whether the index names
  any household*: a live and an ended membership, an ended one alone, an
  empty index, and a read that rejects.
- **On the emulators.** `page-states.smoke.spec.ts`: a new account's
  `/data` holds its two exports, its receipt images and *Delete All* with a
  reason each, and offers the exports and *Delete All* once a transaction
  is stored; Reports' *Export* is held on a month with no row and offered once
  a row dated today arrives.
- **In a browser.** Journey 147 in [../e2e.md](../e2e.md).

## What was rejected

- **Hiding the action.** A reader who expects *Export* finds nothing and
  no reason; `/data`'s layout would also move as counts land.
- **Plain `disabled`.** The control leaves the tab order, so a keyboard or
  screen-reader user never meets it or its reason.
- **A tooltip for the reason.** It shows on hover and focus only, and not
  at all on touch.
- **A door of its own for the household retry.** #589 offered it; the
  retry is the same run, and
  `settings.transactionsDeletedCopiesKept` already sends the reader to
  *Delete All*.
- **Reading "in a household" from the household page's listener.** It is
  not open on `/data`, and it knows nothing of ended memberships, which the
  purge still covers.
- **Counting unknown as none.** A failed index read would then take the
  retry away from the one account that needs it.
- **Counting a loading count as zero.** Every action would flash disabled
  on each visit.

## Consequences

- Five actions say why they cannot be used, to sight and to a screen
  reader, and none leads through a confirm to nothing.
- An account in any household, current or ended, keeps *Delete All* at
  zero rows, with words for what it does there.
- An action that gains a zero state binds three things: `disabled` with
  `disabledInteractive`, `aria-describedby`, and the reason's line.

## Departures from the issue and the plan

- **Reports' *Export* is also held over a failed read,** which the issue
  does not name; the period's rows are then another period's or nothing.
- **The *Full Backup* guard is in the button's handler,** not in
  `exportFullBackup()`, which account deletion calls.
- **A held export button is focusable only while it is held for its reason
  and no export runs;** during an export it is plainly disabled.

## Known gaps

- **The household line can show for a moment on a new account.** While the
  index read is out the answer is unknown, so at zero transactions the
  page reads `settings.deleteAllHouseholdOnly` until the read answers
  *none*.
- **An account whose index names only ended memberships** keeps *Delete
  All* at zero rows for good, whether or not a copy still stands; the
  index says nothing of that.
- **An account whose index read failed** is offered *Delete All* over
  what may be nothing, as before this record.
- **The counts are the hub's.** They are read as `/data` opens, after the
  page's own wipe, restore and import, and after a transaction written or
  removed in this tab while the page is open; a row added in another
  browser tab, and a record of any other kind, is not seen until the next
  of those.
- **No other action was read for a zero state.** #589 names these five.
- **Not driven in a browser:** a household member at zero rows running
  *Delete All*, for which the seeds hold no account. The unit spec holds
  the run and the smoke the held state.
- **Not measured in a browser:** Reports' reason beside its button at a
  true 320px, and the export dialog's reason in its actions row, which the
  page's own *Export* no longer lets a reader reach at zero. `/data`'s
  reasons were read at 320px and text size 1.3 in three languages.
