# Why each rule is written as it is

`firestore.rules` and `storage.rules` carry their reasons as `//` lines,
because the rules language has no JSDoc ([code-comments.md](code-comments.md)
leaves both files out of the comment gate for that). This page holds the same
reasons, block by block and in the files' own order, so that the lines can
leave the two files without the reasons going with them (#621). Until they do,
a rule that changes is changed here in the same commit.

What the rules refuse is held by `firestore-rules.smoke.spec.ts` and
`storage.service.smoke.spec.ts` under `npm run smoke` ([testing.md](testing.md)); what the emulator cannot show of them is in
[emulator-blind-spots.md](emulator-blind-spots.md).

## Three habits the whole of `firestore.rules` keeps

- **An update is judged field by field.** `touched(field)` asks whether the
  write changes a field, and each update validator checks only the fields it
  does. The services send partial updates (`{ isActive: false }`,
  `{ order: index }`, `{ spent }`, `{ lastLoginAt }`), and a row written before
  a constraint existed may lack the field or hold a value the constraint would
  refuse; judging the whole document would lock such a row against every edit.
- **A closed field set (`hasOnly`) is required only where the collection
  cannot be older than its rule.** `categoryMemory`, `tagMemory`, `secrets`,
  `securityEvents`, `insightSnapshots`, `searchAnswers`, `feedback` and
  everything under `households` have no rows from before their rules. The
  older collections (transactions, budgets, goals, categories, recurring,
  saved searches, imports, the profile) take `hasAll` for what a create must
  carry and leave other keys alone.
- **A list's entries go unchecked.** Rules cannot loop over a list, so a list
  is held to its type and, where growth matters, its size. The one list whose
  entries are checked, a household budget's categories, is checked place by
  place up to its cap.

## Helpers

| Block | Why |
|---|---|
| `isAuthenticated`, `isOwner` | Everything under `users/{userId}` is that account's alone. |
| `touched` | The first habit above. |
| `ownerKept` | The owner stamp can never be pointed at another account. A document without the field passes, since older rows predate it. |
| `isPositive` | An amount is a number above zero wherever one is stored. |

## Transactions

| Block | Why |
|---|---|
| `receiptUrlValid` | The field may only ever hold a fetchable URL, not a `script:` payload or a blob of data, so it is a string under 2048 characters starting `http://` or `https://`. Plain `http` is allowed because the storage emulator issues `http://127.0.0.1:9199` URLs and this file runs against it. It must stay a string and never become a list: the image quota filters on `receiptUrl > ''`, a range filter matches only values of its operand's type, and a list would drop the row out of the count. |
| `txOptionalsValid`: `receiptUrls`, `receiptCount` | The cap of five is `MAX_RECEIPTS_PER_TRANSACTION` on the client and bounds the document's growth. |
| `txOptionalsValid`: `splitGroupId` | The id of the group's first row. Nothing queries it, so nothing stricter than a string is worth holding. |
| `txOptionalsValid`: `goalAmount` | The converted figure travels with its link: one without a `goalId` has nothing to be backed out of, so it cannot be written. |
| `txOptionalsValid`: `period` | The enum a budget's create holds. Transactions were the one place it went unchecked, because the field never reached a write. |
| `txOptionalsValid`: `location` | A location map has to say something: a name or a country. A nameless map is legal (ADR 0068), so `{}` and a bare pair of coordinates are the shapes to refuse, and a name that is present is not blank. `lat` and `lng` are numbers, since a nameless location is the shape where a bad coordinate would be the only other content; a country is two characters. |
| `txOptionalsValid`: `sharedWith` | The households the row is shared into, one key each, at most `MAX_HOUSEHOLDS_PER_ACCOUNT` (ten); `npm run ledger:check` fails when the two differ. A copy is admitted only for a household the row names (`copyFaithful`). |
| `txCreateValid` | A create carries the ten fields every reader assumes, with a positive amount and a category id that is not empty. |
| `txUpdateValid` | The first habit, plus `ownerKept`. |

## Budgets, goals and categories

| Block | Why |
|---|---|
| `budgetCreateValid`, `budgetUpdateValid` | A budget names a category, a positive amount and one of three periods. |
| `goalOptionalsValid` | A goal's items are checked on the client; the rule bounds the list at fifty. `linkedAmount` is a count that never goes below zero. |
| `goalCreateValid`, `goalUpdateValid` | A goal is a `saving` or a `project` with a positive target and a contributed amount of zero or more. |
| `categoryOptionalsValid` | `id` is tolerated because `initializeDefaultCategories` copies the document id into the body, and those seeded rows carry no `createdAt`. |
| `categoryCreateValid`, `categoryUpdateValid` | The eight fields the pickers read, with the type one of three. |

## Recurring

| Block | Why |
|---|---|
| `frequencyValid`: the interval | An interval below one is a rule that can never advance, and the walks that read it loop until the tab dies. `is number` rather than `is int`: nothing guarantees an older document stores a whole number, and `is int` would refuse the restore of an old backup or an edit of the schedule. NaN fails `>= 1` too, which closes the hole for a write the app did not make. |
| `frequencyValid`, `boundedOrAbsent`: day, weekday, month | Optional, and once present inside the range the model documents: 1 to 31, 0 to 6, 1 to 12. A day or month below one builds a date on or before the one it started from, the interval's hole by another road; above its range one still advances, on a date the rule was not given. A rule already stored outside the bounds keeps taking every update that leaves `frequency` alone. |
| `recurringOptionalsValid` | No ceiling on the reminder lead: the ceiling is a choice the picker and the service make, and one written here would refuse the restore of a rule an earlier build let through. |
| `saltValid` | The salt keys the ids a rule's postings are written under, so it is the one shape the client draws: 32 lower-case hex characters. It is optional (a rule from before the field has none until its next posting), and a removed key passes, since the update checks only a salt the write touches. |
| `recurringCreateValid`, `recurringUpdateValid` | The eleven fields a posting is built from. |

## Saved searches and stored answers

| Block | Why |
|---|---|
| `searchCreateValid`, `searchUpdateValid` | A query, whether it is pinned and when it was last used. |
| `isDayKey`, `answerScopeValid`: the dates | The scope is the range the figures were computed over. Its dates are day keys, not timestamps: the client revives them at local midnight, and a timestamp would carry a time zone into a record defined by calendar days. |
| `answerScopeValid`: `requireBounds` | An aggregate's figures mean nothing without their window, so it must carry both dates. A filter record stores what the question named, which may be one date or none (#250). |
| `answerScopeValid`: `categoryId` | Optional, and it may be empty, which names no category. One that is present is held to 64 characters, the length `planCategoryAt` holds a plan's category ids to (`SEARCH_SCOPE_CATEGORY_ID_MAX_LENGTH`; the client stores no record whose id is longer). The scope is frozen on update, so a record stored before the bound stays refreshable. ADR 0312. |
| `answerScopeValid`: `goalId` | A question about a goal stores the goal it resolved to. One about a budget does not: a budget resolves to a category and a window before it gets here. |
| `answerOptionalsValid` | Written as `!('x' in d)` rather than with `touched`: a refresh clears a vanished currency, extreme-row id or breakdown with `deleteField`, and `touched` is true for a key that was deleted, so the other pattern would refuse the deletions the service must send. `pinned` is typed here and not frozen, which is what lets a pin be toggled. |
| `answerFiguresValid`, `filterFiguresAbsent` | An aggregate carries its figures and a filter carries none: a filter record with a value would render as an answer nobody computed. |
| `answerCreateValid` | The closed set, the kind, and the pairing above. |
| `answerUpdateValid` | The question, its scope and its kind are the record's identity; a refresh replaces the figures and never what was asked. The pairing is checked again over the merged result, so an update cannot grow figures onto a filter (#275). A record from before `kind` is exempt: `kind` is frozen, so it can never gain one, and it must stay touchable and pinnable. |

## Category and tag memory

| Block | Why |
|---|---|
| `categoryMemoryValid` | The document id is the normalised merchant key and the entry repeats it, so a row cannot claim a merchant it is not filed under. |
| `tagMemoryValid` | The same contract. Both lists are required and either may be empty: what the user keeps for a merchant and what they have refused. |

## Import history

| Block | Why |
|---|---|
| `importOptionalsValid`: `door`, `engine`, `fellBackFrom`, `provider`, `errorType` | The receipt-attempt slots (#151) are closed lists, so a provider's error prose can never land in one. |
| `importOptionalsValid`: `receiptsSkipped`, `receiptsFailed` | Rows saved without their photos (#334). Counts, never a reason: the reason is prose and belongs in `errors`. |
| `importOptionalsValid`: `typesFlagged`, `typesFlipped` | Whole counts. One pass over the written rows derives both, so no rule holds one under the other. |
| `importOptionalsValid`: `imageCount` | How many images a record of several was made from, so its heading can word the count in the reader's language. A whole number of two or more: one image is named by its file and keeps no count. ADR 0311. |
| `importOptionalsValid`: `transactionIds`, `totalsByCurrency` | Lists by contract, entries unchecked. The totals are per currency because a sum across currencies is a figure nobody spent. |
| `importCreateValid`, `importUpdateValid` | The source is one of four and the status one of `importStatuses()`. |

## Insight snapshots

| Block | Why |
|---|---|
| `isMonthKey` | `yyyy-MM`. The month key is both the document id and a stored field, and the two must agree. |
| `snapshotFingerprintValid` | What a snapshot was computed from, a closed map. |
| `snapshotValid` | Create and update share it: a regeneration rewrites the whole document, so there is no partial shape to tolerate. The month key equals the document id and can never be pointed at another month. `is int` holds only because the SDK writes a whole JavaScript number as an integer, so a computed value is rounded before it is assigned. |

## Households

| Block | Why |
|---|---|
| `indexPath`, `householdPath`, `memberPath`, `invitePath` | The four paths the lookups below read. The index proves nothing to anyone else, since only its account reads or writes it; what grants is the member document it is tied to. |
| `memberAt`, `memberOf` | The generation stamp. A household id can be formed again after a dissolve, and nothing guarantees every member document of the old one was swept. A member document counts only while its `since` equals the live household's `createdAt`. |
| `liveGenerationRead` | A live member reads only the documents of its own generation: an orphan under a re-formed id names people the reader may never have shared a household with. A list must filter on the stamp for the rules to prove it of every document returned. |
| `householdNameValid` | 1 to 60 characters. |
| `householdCreateValid` | `createdAt` is the request time, never a client value: it is the generation every member document is stamped against, and a chosen value could be made to match an orphan's. The owner's member document and index document land in the same commit, so a household never exists without the membership that owns it. How many households an account holds is the client's limit. |
| `householdUpdateValid` | Only the name changes. |
| `memberPhotoValid` | Google's account-picture hosts only: every member's browser loads each member's picture, so another host would learn each viewer's address and when they open the page. `isMemberPhotoUrl` holds the same pattern. |
| `memberShapeValid` | A closed shape, with the display name at most 100 characters. |
| `foundingOwner` | The owner's document is written only in the commit that forms the household. |
| `invitedMember` | A joiner cannot read the household before it belongs, so the generation it is admitted to comes from the invite. Matching the invite's stamp and the live `createdAt` means an invite issued before a dissolve admits nobody to what was formed after. The invite is consumed in the same commit, so it admits once. |
| `memberCreateValid` | Every membership is created with the index document that lists it, in the same generation and role: the index is how the account's own client finds its memberships for the switcher, a leave and erasure, and a member document it did not list is one erasure could miss. |
| `indexShapeValid` | An index entry as a join, a create or a rejoin writes it, tied to a member document of the same generation and role. `endedAt` is never written at creation: it marks a membership whose ending is under way. |
| `membershipOver` | Whether the membership an entry lists is over once the write lands. |
| `indexTouchUpValid` | The account's own touch-ups: the cached name and the ending mark. The mark goes on only beside a membership that is over as the commit leaves it, so an ending decided before a rejoin cannot mark the live membership the rejoin made, and it stays once set. |
| `indexDeleteValid` | An entry goes only once its membership is over. A missing entry has nothing to shed, so a retried delete passes. |

## The household ledger

| Block | Why |
|---|---|
| `copyFaithful` | A copy reveals exactly what its row holds, and only while the row names the household. The row is read as the commit leaves it, so a copy can fall behind its row, never run ahead of it and never outlive its row's share. Every field the row decides has its term, and `ledger:check` fails when one is missing or extra. The key is `shareKey(householdId)`; the rules smoke builds every key with it, so a drift fails there. |
| `copyShapeValid` | The closed shape is `LEDGER_COPY_FIELDS` and `LEDGER_REQUIRED_FIELDS`. The generation is the household's live one and the stamp the server's, so a create sent again differs from the stored copy in its stamp alone. The revealed fields are bounded only as the row's own rules bound them, the description not at all: a tighter bound would leave a row its owner may keep unshareable. The category snapshot's strings are bounded (`LEDGER_SNAPSHOT_MAX_LENGTH`), and the projection cuts each to its bound rather than this rule refusing the row. |
| `goalLinkOnly` | The author's link of its copy to a household goal of the copy's own generation, or the link's removal, and nothing else. |

## The household's budgets and goals

| Block | Why |
|---|---|
| `householdPlanNameValid` | Every member's browser shows every plan, so its name is bounded at 100 characters, as a personal budget's is not. |
| `planCategoryAt` | A category id of 1 to 64 characters, which every built-in id fits. No entry may be another type or run long, since every member sees it. |
| `householdBudgetShapeValid` | The generation is the live one, so a plan left under a re-formed id is neither made nor edited into the new household. A budget stores nothing it spends: the page folds that from the shared copies. Rules cannot loop, so each of the ten places is checked by its own call, and `ledger:check` fails when the calls and the cap disagree. The currency is three capital letters, since an update can never change it and a malformed one could only be deleted. |
| `householdGoalShapeValid` | As a budget's. Its progress is read from the linked copies and the contributions, never stored. |
| `householdPlanCreateValid` | Made by a live member, who is named its maker, at the request time. |
| `householdPlanUpdateValid` | Any live member edits any plan: the plans are the household's. Maker, creation time, generation and currency stay. A create sent again is judged as an edit and refused over its creation time; the writer reads the plan back to tell that from a refusal. |
| `householdPlanDeleteValid` | The owner deletes any plan, as a dissolve does; the maker deletes its own while a member. A live member's delete of a plan that is gone passes. |
| `householdPlanReadable` | A live member asking for a document that is not there hears not-found; anyone else is refused either way, so a stranger cannot tell which ids exist. |
| `householdContributionShapeValid` | A member's own, in the live generation, to a goal of that generation, stamped with the request time. |

## Profile and feedback

| Block | Why |
|---|---|
| `userOptionalsValid` | `subscription` is not among these. It is the operator's field, and its shape goes unchecked: checked on every client write, a slip made by hand in the console would lock the account out of its own profile. |
| `userCreateValid` | A profile names no household (`householdId` is a retired field) and is created without a subscription. The tier sets the receipt limit, which the storage triggers' recount reads off this document, so only the operator writes it. ADR 0291. |
| `userUpdateValid` | A `householdId` left from before the index may only be removed. A subscription may not be touched at all; the clause asks only whether the write changes it, so a profile that carries one in whatever shape stays writable for the rest. |
| `feedbackCreateValid` | A closed set, a category of three, a message of 1 to 2000 characters. |

## The introduction's tally

| Block | Why |
|---|---|
| `tallyDay` | The current UTC day as year-month-day with no leading zeros, from the request's own time. A write names that document or none, so no client can raise another day's count. |
| `tallyStep` | One language's count is an integer that stays as it was or goes up by one. A count not there yet reads as 0, so it starts at 1. |
| `tallyRaisedByOne` | The document holds `en`, `ja` and `tc` and nothing else, and the write changes exactly one of them, by one step. The writer is a visitor with no account, so this is the whole of what an unsigned client may do. Rules cannot limit how often a client writes, so the count is a rough one. [ADR 0305](ADR/0305-the-introduction-is-measured-in-the-background-and-a-browser-that-opts-out-is-counted-apart.md). |

## The `match` blocks of `firestore.rules`

| Block | Why |
|---|---|
| `/currencies` | A retired shared rate cache, refused outright. Every signed-in account could write it, so one account could rewrite the rates that convert every other account's amounts, and a poisoned rate is well shaped. Rates moved to device-local storage. |
| `/users/{userId}` | The account reads and writes its own profile. Nothing holds its delete back: erasure finds memberships through the index, a subcollection that outlives the profile for a retry. |
| `transactions`, `budgets`, `goals`, `categories`, `recurring`, `savedSearches`, `imports`, `searchAnswers` | Owner only, through the validators above; delete is the owner's. A stored answer's delete also serves the client's pruning past its cap. |
| `categoryMemory`, `tagMemory` | Create and update share one validator, since an entry is written whole. |
| `users/{userId}/households` | The account's index of its memberships (#71). An update is a touch-up or a rejoin writing the entry whole. |
| `secrets` | Provider keys, kept out of the widely read profile. Delete has its own grant: a combined `write` would read `request.resource` on a delete, error, and refuse the purge account deletion makes. |
| `securityEvents` | The sign-in history, which is what a user checks after a suspected compromise, so no client may rewrite an entry. Delete is allowed because account deletion must empty the log and a rule cannot tell that from deleting one event; a thief gains nothing, the whole account being theirs to delete already. |
| `insightSnapshots` | Point-in-time records, not an audit trail, so the owner may delete them. A rewrite revalidates the whole document and must advance `revision`, so a regeneration is recorded rather than history amended. |
| `feedback` | Unrewritable: the operator is mailed a copy on create, and a rewrite would make the stored entry differ from the mail. Delete stays for account deletion. |
| `quota` | The receipt-image count, written only by the storage triggers through the Admin SDK, which bypasses rules. The owner reads the figure enforced against them; a client that could write it would pick its own limit. `storage.rules` reads it. |
| `users/{userId}/{subcollection}` | Any other subcollection is the owner's. Rules are additive, so every validated collection is named in the list here; one left out would have its field checks bypassed through this block, and `quota`'s refusal would be decorative. |
| `/households/{householdId}` | Read by live members; formed, renamed and dissolved by the owner. A read takes the generation from the document being read. A delete passes only when the owner's own member document goes in the same commit. |
| `households/…/members` | One's own document is always readable, so a member whose document is gone hears not-found. An update changes only the name and picture shown. A delete is a leave (never the owner of a household that survives the write, who dissolves instead), a removal by the owner, or tidying once the household is gone. |
| `households/…/ledger` | One copy per shared row, filed as `{author}_{row}`. Only the author writes it, while a live member. The author reads and deletes its copies at any time, a member or not, so a leave, a removal, a dissolve and erasure find them without a collection-group query. A missing copy's author is taken from its id before the first underscore, and a non-author asking after one is refused as for another's. A goal link is made only by an update. A commit of five copy writes stays inside the twenty lookups a commit may make. |
| `households/…/budgets`, `goals` | Made and edited by any live member, deleted by the maker or the owner, read in the live generation. |
| `households/…/goals/…/contributions` | Written once and never changed. Deleted by its author at any time, by the owner, by a live member once the goal is gone as the commit leaves it (a goal's delete cannot reach its subcollection, so the same commit deletes them), or by a live member when it is already gone. |
| `/householdInvites` | Written only by the invite callable through the Admin SDK: a client that could write one could name any generation and any account. Either party reads or deletes one. The callable's `inviteQuotas` and `mailBudget` have no block; the default refusal is their rule. |
| `/landingTally/{day}` | The introduction's own count of visits from browsers that send an opt-out (Global Privacy Control or Do Not Track), which are not sent to Google Analytics. It is the one block a client that is not signed in may write: a create or an update of the current UTC day's document that raises one language's count by one. No client reads or deletes it; the figures are read in the console. ADR 0305. |
| `/{document=**}` | Everything not named is refused. |

## `storage.rules`

| Block | Why |
|---|---|
| `underReceiptQuota` | Reads the count the storage triggers keep (`functions/src/index.ts`). A missing document passes: the triggers create it on the first object event, so every new account has a window without one, and refusing there would lock a new user out of a first receipt. `limit == 0` is the premium tier's unlimited, stored as written because neither JSON nor a rule carries an infinity. The repeated `get()` of one path is billed once. A document that exists must carry both fields, since reading an absent one errors and an error refuses; the trigger writes the whole document with `set()` and never a merge. [receipt-quota.md](receipt-quota.md). |
| `receipts`: read, delete | The owner's alone. A delete is never counted against the quota: deleting is how an account gets back under its limit. |
| `receipts`: create | A new image of at most 2 MiB consumes quota; before this rule the limit lived in the client alone. `resource != null` says an object is already there. It matters only in the emulator, which routes every upload through `create` and hands the object being replaced in as `resource`; without it no test could reach the overwrite exemption. |
| `receipts`: update | An overwrite does not grow the count, so it does not consult the quota: an account at its limit can still re-shoot a blurred photo. Size and type still apply. No upload reaches this branch in the emulator, so the smoke suite holds it through `updateMetadata()`. |
| `/{allPaths=**}` | Everything else is refused. |
