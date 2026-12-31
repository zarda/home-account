# 334. Nameless members go by one number in the members list, the overview's member lines and the plans, a new row is written to the account that started it, and the setup choice clears its contrast with room

**Status:** Accepted · **Date:** 2026-12-31 · **Issues:** #716, #710, #621

Reference documentation lives in [../household.md](../household.md),
[../accessibility.md](../accessibility.md) and [../i18n.md](../i18n.md).

Three answers that were read twice, or read too close. The members list told
two nameless members apart as *A member (1)* and *A member (2)* while the
overview and the plans called both *A member*; all three now read one map. A
new row was composed with the account's id taken first and written to a path
read from the session again after its waits; both now come from the first
read, and nothing is written once nobody is signed in. And the switcher's setup choice stood at 4.677:1 in light when active,
over the line with nothing to spare; it takes a token that reads above 6:1 at
rest and active in all four palettes. With them goes a smaller one of the same
kind: the ids that elements are named by come from one count, where eleven
counters each kept their own.

Narrows a gap of
[0311](0311-two-alike-are-told-apart-by-name-a-flag-and-a-dot-speak-through-their-button-a-photo-moves-by-one-menu-at-both-doors-and-a-record-counts-its-images.md):
the members list is no longer alone in numbering nameless members; a shared
row's chip still carries no number.

Narrows a gap of
[0301](0301-a-held-queue-button-is-described-by-its-card-and-the-drain-asks-whose-receipt-it-was-before-it-writes.md):
an account that changes inside `addTransaction` no longer splits the row from
its path.

Closes a gap of
[0205](0205-a-page-guard-puts-the-page-back-between-specs-tailwinds-layer-is-held-to-a-record-the-date-run-fails-on-a-warning-the-stylesheet-gates-step-over-an-unquoted-url-and-an-axe-pass-that-skipped-a-rule-is-refused.md):
the setup choice has a margin.

Closes a gap of
[0313](0313-a-charts-table-is-built-when-it-is-opened-its-region-has-a-name-of-its-own-its-heads-stay-in-view-and-monthly-comparisons-tooltip-prints-the-tables-figure.md):
the eleven id counters it left outside Reports and the charts are gone.

Amends 0205: the setup choice no longer takes `--color-primary-text`, and
light changes with dark. Keeps 0311's numbers, which count only while two or
more gave no name and are stored nowhere, and 0301's owner asked before each
row.

## Context

- **Two sections, one person, no way to match them.** *A member (2)* in the
  list paid something in the overview above it, where both nameless members
  read alike. A number counted in each section over its own order would have
  been worse: one person with two numbers on one page.
- **A path read again.** `addTransaction` waits for the exchange rates, for a
  receipt's quota and upload, for the sharing code and for a goal link's own
  rates. An account that changed in one of those waits got its path into the
  first account's write. The rules refuse such a row, so nothing landed in
  the wrong ledger; the write was still addressed to somebody else's.
- **A ratio with no margin.** The open panel's active layer lies under the
  words, so the least contrast is not the one at rest. `contrast:check`
  scores no `--mat-sys-*` text token, and axe leaves the panel undecided: the
  painted case is the only thing that reads it.

## Decision

### One map of numbers

`HouseholdService.memberListNumbers` holds `namelessOrdinals` of `members()`,
by uid. The members list, the overview's member lines and a goal's
contributions read it. The plans' template reads it as it draws, not through
a goal's view: a goal being counted again keeps its last view, and would keep
a number the list has since given to somebody else.

### The account an add started with

`addTransaction` takes the account's id once. The row, the id drawn for it,
the receipt's folder, the row's path and the goal's path are all of that
account; `writeNewRow` and `createWithGoalLink` are handed the id, take no path
from the session, and ask it only whether anybody is signed in.

They ask that just before the write, and so does a plain row's own: with
nobody signed in the add fails with *User not authenticated* and writes
nothing. The rules would refuse the row in any case. Offline, though, an
issued write is said to wait for a connection, and this one could only be
refused once it had one. Another account signed in by then is not asked
about: the row is issued to the path of the account that started it, and the
rules refuse it.

### The setup choice's token

`.switcher-setup` is painted in `--mat-sys-on-primary-container`.

| State | `--color-primary-text` | `--mat-sys-on-primary-container` |
|---|---|---|
| Light, active | 4.677:1 | 6.356:1 |
| Light, at rest | 5.928:1 | 8.057:1 |
| Dark, active | 7.387:1 | 9.213:1 |
| Dark, at rest | 10.138:1 | 12.644:1 |

Chosen, it still reads the chosen fill's own words.

### One count for the ids of elements

The eleven counters in ten components that numbered ids for
`aria-describedby`, `aria-labelledby` and the like are gone, and each id comes
from `uniqueElementId(prefix)` (`core/utils/element-id.utils.ts`), as the
charts' and Reports' already did: the AI settings page, the transaction list,
the transaction filters (two), the upload area, the receipt viewer, the
category suggestion, the import preview table, the data page, the note's
translation and the failed state. Each keeps its prefix.

Two counters stay, since neither names an element:
`import-row-id.utils.ts` numbers the rows of an import, and
`core/services/testing/test-data.ts` the documents of a spec's fixtures.

### Where it is held

- `household.service.spec.ts`, *numbers the members who gave no name by their
  place in the members list, whichever order they arrive in, and none once
  one is left*; a case each in the overview's and the plans' specs, whose
  rows stand in another order than the list, and *gives a held goal's
  nameless contributor the number the members list gives them now*.
- `transaction.service.spec.ts`, *an account that changes between its
  awaits*, five cases: a plain row and one at a chosen id while the rates
  load, a shared row while the sharing code loads, a row with a receipt while
  the quota is read, and a goal-linked row while the link's rates load. Each
  reads every path written. Under it, *to nobody*, four more, each expecting
  no write and no word that one was issued: *refuses a plain row*, *refuses a
  row at an id its caller chose*, *refuses a shared row when the sharing code
  is what it waited for, and follows no copy*, and *refuses a goal-linked row,
  and leaves the goal's counter, when the link's own rates load is what it
  waited for*.
- `household.component.spec.ts`, *paints the setup choice in
  --mat-sys-on-primary-container at 6:1 or better on the open panel, at rest
  and active, and in the chosen fill's own words at AA once the setup shows,
  in the four palettes*. The household walkthrough in `app.smoke.spec.ts`
  holds the live choice to the same token.

## What was rejected

- **Counting the nameless in each section.** The same person would read
  *(1)* in one and *(2)* in the next.
- **Asking the session again and stopping when it differs.** Each wait would
  need its own question, and one missed would leave the two halves apart as
  before. One id, handed on, cannot come apart. What is asked before the write
  is only whether anybody is signed in.
- **Other tokens for the setup choice.** `--color-primary-dark` reads 2.46:1
  active in dark; `--mat-sys-primary` 4.41:1 and `--color-accent` 4.28:1 at
  their least; `--mat-sys-on-surface` and `--text-primary` clear it and give
  up the primary hue that sets the choice apart from the households.

## Consequences

- *A member (1)* is one person in the members list, the overview and the
  plans.
- An add that was waiting when another account signed in is addressed to the
  account that made it. The rules refuse it there too, since the client then
  speaks for the other account, so the row is not written; nothing of the
  other account's is addressed.
- An add that was waiting when its account signed out fails, and nothing of it
  is written or said to be waiting.
- The setup choice looks darker in light and lighter in dark than it did.

## Known gaps

- **A shared row's chip carries no number.** In the overview's list of rows
  it reads *A member* for each nameless member.
- **A number moves when the list does**, and a failed removal keeps the one
  its row had, as 0311 records.
- **An add refused for want of an account after its receipt was uploaded
  leaves the image in storage.** Read in the code; no case holds it.
- **Only a new row is written this way.** `addSplitTransaction`,
  `splitTransaction`, an edit, a delete and a receipt's change take their
  paths from the signed-in account as they go, and the rules are what stops
  one whose account changed.
- **`LedgerShareService` reads the signed-in account when it is called**, not
  the account the add started with.
- **No gate scores the setup choice.** The painted cases are its only guard.
- **Not read in a browser by hand, and not heard on a screen reader.**
  *Narrowed by 0338: journeys 269 and 270 read the numbers and the setup
  choice in a browser, from the page's own boxes in a pane out of view.*

*2026-12-31:* `.switcher-setup` also names its colour in the list's label, hover
and focus tokens
([0338](0338-a-notice-is-placed-against-a-dialog-as-it-will-stand-once-opened-the-room-under-it-outranks-the-dialogs-own-padding-the-setup-choice-keeps-its-colour-beside-the-side-navigation-and-a-change-that-rounds-to-nothing-reads-no-change.md)).
The side navigation's list brings a stylesheet that colours the words of every
list item, an option's among them, so beside it the choice read in the
households' own colour, 14.80:1 in light and 12.65:1 in dark. It is now painted
in `--mat-sys-on-primary-container` with that list on the page or without it,
at the ratios above. The numbers of nameless members and the choice's colour
were read in a browser, in a window that stayed out of view; the row written
to the account that started it was not.
