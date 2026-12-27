# Your data

**Your Data** (`/data`, from the sidebar) is one page naming every kind of
record the app has stored for you, how much of each, and where it is managed.
It exists because the app grew a dozen kinds of stored record and each one got
whatever entry point its own feature happened to have — two of them ended up
with none at all. The reasoning, and what was rejected, is in
[ADR/0029](ADR/0029-every-stored-kind-has-one-door.md).

## The catalogue is the deletion cascade, read forwards

`AccountDeletionService.cloudSteps` enumerates every subcollection an account
erasure has to sweep. `STORED_DATA_KINDS` in `stored-data.service.ts` mirrors
that list, keyed to the same step ids, and `stored-data.service.spec.ts` fails
when the two disagree: a cascade step must either appear in the catalogue or
be named in `NOT_A_RECORD_KIND` with a reason.

The effect is that the next stored kind cannot be added without a decision
about its door. Adding a step to the cascade and nothing else breaks the suite.

| Kind | Collection | Managed from |
|---|---|---|
| Transactions | `transactions` | the Transactions page |
| Categories | `categories` | Settings → Categories |
| Budgets | `budgets` | Budgets → Budgets |
| Recurring rules | `recurring` | Budgets → Recurring |
| Goals | `goals` | Budgets → Goals |
| Saved searches | `savedSearches` | the Transactions filter panel |
| Search answers | `searchAnswers` | `/search-history` |
| Category memory | `categoryMemory` | the AI page |
| Tag memory | `tagMemory` | the AI page |
| Import history | `imports` | `/import/history` |
| Monthly snapshots | `insightSnapshots` | Reports → Insights |
| API keys | `secrets/providers` (a document, one field per provider: `gemini`, `openai`, `claude`, `openrouter`) | the AI page |
| Security activity | `securityEvents` | Settings → Preferences |
| Feedback | `feedback` | the About page |

Deliberately absent, and why: the app lock credential, the offline receipt
queue, the share stash, the log of which reminders this device has already
raised, and the recap week this device has already dismissed are all
device-local rather than account data; the user document is the profile
itself; the Firebase Auth user is not a collection of records. Receipt
images are Storage objects swept by the transactions step rather than a record
kind of their own, so the image manager stays in the Data Management section
below the index.

The household is absent too, and named in `NOT_A_RECORD_KIND` with its reason:
*Memberships, and the rows you shared into them, managed on the Household
page* ([household.md](household.md)). What the cascade's `household` step
erases is not one collection of the account's own records, so no one count
could describe it. An account holds up to ten memberships
(`MAX_HOUSEHOLDS_PER_ACCOUNT`), each listed in its membership index
(`users/{uid}/households`), but the membership itself is a member document
in a household other accounts share, and the rows it shared are copies in
that household's ledger (`households/{hid}/ledger`), not under the account.
The step ends every membership the index lists (an owned household is
dissolved, a joined one left once the account's own contributions to its
goals are deleted), takes the account's copies out of each, and deletes the
invites to and from the account; the `transactions` step then
takes out any copy still left ([account-deletion.md](account-deletion.md)).
The Household page's switcher names every live membership, and a shared row
carries its *Shared · name* chip on the Transactions page. A shared row is
still one of the account's transactions, so the Transactions count includes
it; its copies are not counted anywhere here.

The invite callable's `inviteQuotas` and `mailBudget` documents are
operational metadata — counters no client can read or write, kept at the top
level rather than under the account — so they are neither a kind here nor a
step of the cascade.

## What the numbers mean

Counts come from `FirestoreService.countDocuments`, which is
`getCountFromServer` — a server-side aggregate that downloads no documents.
One count is issued per countable kind when the page opens, and each lands on
its own row as it arrives, so a slow collection delays only itself.

A row shows one of three things:

- **a number** — the count, as the server reports it;
- **a dash** — the count was attempted and could not be fetched. The aggregate
  is server-only and does not fall back to the offline cache, so this is what
  the whole page reads offline. A wrong number here would be worse than none.
  The dash is hidden from a screen reader; while any count is unavailable, one
  line over the list says why (`data.countUnavailable`, *Not counted —
  this needs a connection.*, `id="data-count-note"`), and each such row's
  link takes that line as its description through `aria-describedby`
  ([ADR 0194](ADR/0194-one-painted-contrast-helper-and-one-focus-hand-off-a-card-is-scored-part-by-part-and-no-page-skips-a-heading-level.md));
- **nothing** — the kind has no countable collection. API keys are one
  document holding encrypted keys, not a collection of records.

A few counts are worth reading carefully:

- **Categories** counts what is *stored*, and the built-in categories are not.
  `CategoryService.loadCategories` merges stored documents with code-defined
  defaults, so a fresh account reads 0 while the category list is full. It is
  the only kind with this shape.
- **Transactions counts rows, not purchases.** A purchase split across
  categories (see [docs/splits.md](splits.md)) writes several documents that
  share one field, and each is a row like any other — the count on this page
  rises by however many parts a split produced, the same as every other "N
  transactions" figure in the app.
- The counts are a snapshot taken when the page opened. Deleting records on
  the page a row links to leaves the number stale until the next visit. The
  page's own *Delete All*, a backup restore and a CSV import each read the
  counts again once they end, and so does every transaction written or
  removed while the page is open (the shell's quick-add, an Undo:
  `TransactionService.lastMutation`), so the rows and the actions under
  them follow what is left ([below](#actions-with-nothing-to-act-on)). A
  write made in another browser tab, or to any other kind of record, is
  not seen until the next of those.

## Links land on the section, not the page

A row for a kind managed inside a tab or a panel carries a query parameter:
`/budgets?tab=recurring`, `/reports?tab=insights`, `/settings?panel=categories`.
Budgets and Reports read it into their tab index through
`tabIndexFromParam`, and follow it while they are open, not only as they are
built: each one's `followTabLink` opens the tab a link names, moves the strip
as well as the field, and then takes `tab` off the URL with `replaceUrl`, so a
second tap on the same link is a navigation the router does not ignore
([ADR 0191](ADR/0191-sorts-reminders-the-filter-dates-and-an-open-calendar-follow-the-readers-language-the-taxonomy-declares-only-what-is-sent-and-the-budgets-page-follows-its-tab-while-open.md)
for Budgets,
[ADR 0206](ADR/0206-a-categorizers-answer-names-the-ai-an-edit-takes-its-doubt-with-it-a-reminder-pending-this-morning-follows-the-language-the-taxonomy-is-typed-and-the-single-key-shortcuts-can-be-turned-off.md)
for Reports). Both move focus that sits on one of their tabs, or inside the
tab body the link takes away, to the tab the link opens, and leave focus
anywhere else where it is (#576, [accessibility.md](accessibility.md)).
Settings expands the
named panel and closes Preferences, because the accordion is `multi` and
Preferences is long enough to push the requested panel below the fold. It
follows `?panel=` while it is open, as Back and Forward change it, and leaves
it in the URL, so a second link to the panel already named there is no
navigation and opens nothing, even where the reader has closed that panel
([ADR 0298](ADR/0298-three-small-holds.md),
[routes.md](routes.md#panel)).

A value naming no section opens the first one rather than nothing — `indexOf`
returns -1 on a miss and a `MatTabGroup` handed -1 renders no tab at all, so a
stale link shows the wrong section rather than an empty page. The names are
checked in both directions: `stored-data.service.spec.ts` asserts every `?tab=`
value appears in the target page's exported list, and `app.smoke.spec.ts`
asserts each list still has as many entries as the strip it describes.

**Six rows name a section with `?section=`**, a card or a control inside a
page rather than a tab or a panel
([ADR 0220](ADR/0220-a-link-to-a-section-names-it-with-section-and-the-page-brings-it-into-view-and-hands-it-focus.md)). The page reads it once, on arrival,
and leaves it in the URL, as Settings' `?panel=` is left, so no second
navigation scrolls the page back to the top. It claims the arrival
(`PageArrivalService.claim()`), so the page's name is still announced but
focus goes to the section, not to the page's heading, and the section is
brought to the top of the view under the fixed header
(`landOnSection`, smooth unless the reader asks for reduced motion;
`.main-container`'s `scroll-padding-top` keeps the header off it):

| Row | Link | Lands on |
|---|---|---|
| Security activity | `/settings?section=security-activity` | the card's heading, with Preferences opened whatever `?panel=` says |
| Category memory | `/ai?section=category-memory` | the card's heading |
| Tag memory | `/ai?section=tag-memory` | the card's heading |
| API keys | `/ai?section=api-keys` | the *Cloud AI providers* heading |
| Feedback | `/about?section=feedback` | the card's *Send feedback* button |
| Saved searches | `/transactions?section=saved-searches` | the filters' search field, its suggestions open when the account has saved or recent searches |

A heading landed on takes `tabindex="-1"`, as the page's own heading does.
`/ai` lands once its keys have loaded, or their read has failed, so the
section does not drift as the key fields fill in; a landing that arrives
after the reader has put focus somewhere on the page moves neither focus
nor scroll
([ADR 0255](ADR/0255-an-arrival-waits-for-a-dialog-that-is-closing-and-a-late-landing-yields-to-the-reader.md)).
On `/transactions` the
filters open their panel and focus the search field through one public
method, `openSearch()`, and the field's own focus handler opens the
suggestions. Each page exports its list (`SETTINGS_SECTIONS`, `AI_SECTIONS`,
`ABOUT_SECTIONS`, `TRANSACTIONS_SECTIONS`) and reads the value through
`sectionFromParam`, beside `tabIndexFromParam`; `stored-data.service.spec.ts`
holds every row's value to its page's list. A value a page does not list
opens the page in its default shape, with its heading focused as on any
arrival. The six links are walked against the emulators by
`routes-arrival.smoke.spec.ts`, which follows each row from `/data`, finds the
section focused and inside the view, and goes Back to the hub.

The transactions page carries a different-shaped set of its own. `showAll`
and `date` describe state and persist, as `?panel=` does. `tx` and
`action` are one-shot actions instead — `tx` opens and highlights the
transaction an import-history link names, `action=add` opens the quick-add
dialog — and both strip themselves from the URL once consumed, navigating
with `queryParamsHandling: 'merge'` and `replaceUrl: true` so a reload or a
Back visit cannot replay them
([ADR 0082](ADR/0082-one-shot-query-params-leave-the-url-once-consumed.md)).
`tx` additionally clears the page's filters to all dates on arrival, because
the transaction it names is exactly as likely to sit outside the default
month as inside it
([ADR 0081](ADR/0081-the-history-shortcut-clears-the-filters-its-target-must-be-seen-through.md)).

## Export, import and the danger zone

The Data Management surface — full backup, CSV export, CSV/JSON restore,
receipt images, delete-all and account deletion — sits below the index on the
same page. It moved here from a Settings expansion panel; Settings keeps a link
card pointing at `/data`. Nothing about what those actions do changed, and the
consent flows in front of the destructive ones are unaltered. Four of them are
held while they have nothing to act on
([below](#actions-with-nothing-to-act-on)).

The page loads the category catalog for as long as it is open, as the
transactions and reports pages do: the transactions CSV names each row's
category from it, and the CSV import matches the file's names against it.
Before it did, a `/data` opened first, or from a page that loads no catalog,
exported every row's category as unknown and matched none of a file's
categories on the way back in
([ADR 0180](ADR/0180-a-saved-key-joins-the-wait-and-a-reader-sees-their-own-language.md)).

See [docs/account-deletion.md](account-deletion.md) for the erasure cascade the
catalogue is checked against, [docs/csv-format.md](csv-format.md) for what the
CSV contract carries, and [docs/backup-restore.md](backup-restore.md) for what
a JSON restore writes and what it deliberately leaves alone.

## Actions with nothing to act on

An account with nothing stored used to be offered *Full Backup*,
*Transactions CSV*, *Manage receipt images* and *Delete All* beside counts
of 0, the last through two confirms to delete nothing (#589). Each is now
held while what it acts on is **known** to count 0
([ADR 0217](ADR/0217-an-action-with-nothing-to-act-on-is-disabled-with-its-reason-and-delete-all-stays-for-a-household-member.md)):

| Action | Held when | Reason shown |
|---|---|---|
| *Full Backup* | every kind that has a count counts 0 | `settings.nothingToBackUp`, *There is nothing stored to back up yet.* |
| *Transactions CSV* | transactions count 0 | `settings.noTransactionsToExport`, *There are no transactions to export yet.* |
| *Manage receipt images* | the image count is 0 | `receiptImages.noneYet`, *There are no receipt images yet.* |
| *Delete All* | transactions count 0 and the account's index names no household | `settings.noTransactionsToDelete`, *There are no transactions to delete.* |

A held control is `disabled` with `disabledInteractive`, so the keyboard
still reaches it, and its reason is a line beside it that the control names
with `aria-describedby`; a press does nothing
([page-states.md](page-states.md#nothing-to-act-on)).

**Unknown is not zero.** The conditions read
`StoredDataService.counts()`, the counts the index above already loads, and
`ReceiptQuotaService.imageCount()`. A count still loading (absent) or
unavailable (`null`, the dash) leaves its action offered, and so does an
image count not yet read. Offline, when every count is a dash, every action
is offered.

**Full Backup counts what can be counted.** API keys are one document with
no count, and neither hold the backup open nor shut. A new account's first
sign-in is a stored sign-in event, so *Full Backup* is offered on an
account that holds nothing else. The guard is in the button's handler
(`onFullBackup()`); `exportFullBackup()` itself runs whatever is stored,
because account deletion offers a backup through it. While an export runs,
both export buttons are disabled outright, as before.

**Delete All in a household.** A run that finds no rows is not always over
nothing: `wipeTransactions` takes the account's copies out of every
household its index names, and when that purge fails the reader is told to
try again through the same button
([household.md](household.md)). So the page asks, once as it is built,
whether the index names any household
(`TransactionService.hasIndexedHouseholds()`, which reads
`users/{uid}/households`, ended memberships included;
[one-shot-reads.md](one-shot-reads.md#whether-the-index-names-a-household-589)):

| Transactions | The index | *Delete All* |
|---|---|---|
| above 0, loading or unavailable | any | enabled, no description |
| 0 | names no household | held, *There are no transactions to delete.* |
| 0 | names a household, current or ended | enabled, described by `settings.deleteAllHouseholdOnly`: *You have no transactions of your own. Delete All will remove your rows from your households.* |
| 0 | not read yet, or the read failed | as if it named one |

The run in the third and fourth rows goes through both confirms and calls
`wipeTransactions` as any other does.

`data-management.component.spec.ts`, *an action with nothing to act on*,
holds each row of both tables and the counts read again, after the page's
own runs and after a transaction written or removed while it is open;
`page-states.smoke.spec.ts` reads a new account's `/data` on the emulators,
held at zero and offered once a transaction is stored; journey 147 in
[e2e.md](e2e.md) reads it in a browser.

Left open: on a new account the household line can show for a moment
before the index read answers *none*; an account whose index names only
ended memberships keeps *Delete All* at zero rows for good; and a household
member at zero rows running *Delete All* was not driven in a browser, the
seeds holding no such account.
