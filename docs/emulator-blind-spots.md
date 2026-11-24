# What the emulator suite cannot check

The smoke suite runs the real services against the Firebase emulators, and for
what it covers — rules verdicts, query semantics, real reads and writes — it is
the strongest evidence the repo produces. But two properties of the deployed
project are invisible to it, and both have shipped defects that every local
gate waved through.

**Composite indexes are not enforced.** The emulator serves any query it is
asked, indexed or not. A filter combination with no entry in
`firestore.indexes.json` passes every smoke test and throws
`failed-precondition` on its first real use — which is how ten of the fifteen
transaction filter combinations shipped broken (#249).

**The rules and indexes that matter are the deployed ones.** The emulator
loads the repo's `firestore.rules` and ignores the index file entirely.
Editing either file changes nothing in production until it is deployed, so a
fix that looks green locally can stay broken for every real user — and a rules
tightening that was never deployed protects nothing.

**The storage emulator does not split create from update.** Production routes
an overwrite through `update`; the emulator routes *every* upload through
`create` ([below](#the-storage-emulators-create-only-uploads-137)).

The reasoning and the rejected alternatives are in
[ADR 0035](ADR/0035-what-the-emulator-cannot-see-is-checked-from-the-files.md).

## The index contract (#249)

`buildTransactionWhere` (`src/app/core/utils/transaction-query.utils.ts`) is
the only place server-side transaction filters are composed. Its equality
fields — currently `type`, `categoryId`, `currency`, `goalId` and
`location.country` — can be combined freely by the filter panel, and both
consumers order by `date` in either direction. Firestore therefore needs a
composite index for **every non-empty subset of the equality fields, twice**
(date ascending and descending): thirty-one subsets, sixty-two
`transactions` entries.

`npm run indexes:check` (`scripts/check-firestore-indexes.mjs`) computes that
requirement from the source itself — it greps the equality pushes out of
`buildTransactionWhere`, takes the power set, and fails CI listing the exact
missing JSON entries. Because the field list is extracted rather than copied,
a new server-side filter cannot ship without its indexes; a shape guard fails
the check loudly if the extraction regex ever stops matching the source.

The file is mechanical, so regenerate rather than splice. The fifth equality
field, `location.country` (`e73f9c68`, 2026-08-26), already doubled the set
from 30 entries to 62, and a sixth would double it again, to 126 — Firestore
caps a project at 200 composite indexes and each one amplifies every document
write, so weigh that before adding one (`applyClientTransactionFilters` exists
precisely to keep amount, tags and text search off this contract).

A missing index is a deploy defect, not a transient fault, so
`TransactionWindowService.fetchPage` does not retry `failed-precondition` —
the error surfaces on the first attempt instead of after three rounds of
backoff behind the same banner.

### The household's lists (#71)

The household's own lists are a second, smaller contract with a check of its
own. Every list a member makes over a household's ledger, budgets, goals or
goal contributions leads with `gen ==` the household's live generation,
which is what lets the rules prove the list holds only that generation's
documents, and adds one field: the ledger's copies by date (descending), by
goal and by member; the active budgets and goals by `isActive`; one goal's
contributions by date (descending). (An author listing its own copies
filters on `memberUid` alone, a member list filters on `since` alone, and an
erasure listing the account's own contributions filters goals and
contributions on `gen` alone, keeping its own on the client; single-field
indexes serve all three.) Each shape is declared once, in
`LEDGER_QUERY_SHAPES` (`src/app/models/household-ledger.model.ts`), and the
services build their queries from it. `npm run ledger:check`
(`scripts/check-ledger-contract.mjs`, in CI right after `indexes:check`)
fails when a shape has no `COLLECTION`-scoped composite in
`firestore.indexes.json` with the same fields in the same order and
direction; the six composites the shapes need were added with them. The
check proves that each declared shape has its entry, not that every
household query is built from one: a list with another filter or order goes
into `LEDGER_QUERY_SHAPES` first, or nothing local notices it before
production answers `failed-precondition`. Beyond the check, journey 78 in
[e2e.md](e2e.md), live after the merge, is the proof that three of the
deployed composites serve the deployed app: the ledger's copies by date, and
the active budgets and goals, which the household page lists even when there
are none. The journey does not run the other three. A goal's contributions
by date and the copies by goal are queried only once a household has an
active goal, and the copies by member only in an owner's purge after a
removal; journey 78 makes no goal and removes no member. (Its dissolve does
set off the member trigger, whose server-side sweep lists a member's copies
in the same shape, but the journey reads nothing of that sweep's outcome.)
For those three what stands is a reasoned chain, not a run: the service
specs pin each query to its shape, `ledger:check` pins each shape to its
composite, and the deploy's index wait holds the run until each composite is
built. The first production goal, or the first removal, is their first live
use in the app.

The same blind spot shaped what the copy check counts. The sweep compares
two server counts, the account's rows naming a household against the
account's copies in its ledger, each served by the automatic single-field
indexes under its one filter. A sum would catch a copy behind its row in
amount, but a sum filtered on another field needs a composite of the filter
and the summed field in production (for the rows, one over every account's
transactions), and the emulator would never ask for it: a sum could pass
every smoke run and fail on its first real use. So a copy behind in a field
alone waits for the journal or the weekly full pass
([ADR 0159](ADR/0159-a-copy-follows-its-row-in-a-commit-of-its-own-and-a-sweep-repairs-what-the-follow-ups-miss.md)).

The rules' lookup ceiling is a third thing the emulator does not hold. A
commit may make at most 20 document lookups in production; the ledger and
plan commits are sized to that count as the rules' own comments tally it
(five copy writes of three lookups each; a goal delete's two with six
contribution deletes of three each), and probes of ten and of forty
contribution deletes in one commit were both allowed by the emulator. The
chunk sizes are reasoned, not tested: only a goal holding more than six of
other members' contributions, deleted on production by a member who is not
the owner, would exercise the chunk that has no headroom, and journey 78
makes no goal
([ADR 0160](ADR/0160-a-households-budgets-and-goals-are-its-own-counted-from-shared-copies-and-members-contributions.md)).

## Deploying

Neither file does anything until deployed. Since
[ADR 0077](ADR/0077-merges-deploy-what-they-changed.md) the deploy rides CI:
every merge to `main` that touches either file (or anything else the web
build serves) ships `--only hosting,firestore,storage` once the full
pipeline passes — [deploy.md](deploy.md) is the runbook. The local commands
remain as the fallback, and as the only path that deletes:

```bash
firebase deploy --only firestore:indexes
firebase deploy --only firestore:rules
```

Index builds on a populated collection are not instant — the deploy returns
before they finish, and every entry must be built before the queries it serves
stop erroring. CI does that waiting: `deploy-web` runs
`scripts/wait-for-indexes.mjs` after the deploy and fails when its bound is
hit, so a red there means shipped but unverified rather than not shipped
([deploy.md](deploy.md),
[ADR 0087](ADR/0087-the-deploy-is-not-green-until-its-indexes-are-built.md)).
The Firebase console (Firestore → Indexes) shows each entry's build state and
is the fallback for reading it when that step is the one that failed. The CLI
may also offer to delete indexes that exist in the project but not in the
file; the CI deploy declines that offer and continues, so a deletion only ever
happens locally, with `--force`, after reading the list.

## The storage emulator's create-only uploads (#137)

Cloud Storage decides between the `create` and `update` rule branches on
whether an object already exists at the path. The storage emulator does not:
`StorageLayer.uploadObject` validates every upload as
`RulesetOperationMethod.CREATE`
(`node_modules/firebase-tools/lib/emulator/storage/files.js:154`), and hands
the object being replaced in as `resource`. So in the emulator, an overwrite is
a `create` with a non-null `resource`; in production it is an `update`.

That is one blind spot with two faces, and the receipt quota
([receipt-quota.md](receipt-quota.md),
[ADR 0094](ADR/0094-the-receipt-quota-is-recounted-from-the-bucket-it-limits.md))
hit both.

**The `create` branch needs a clause that is inert in production.** The quota
must not be consulted for an overwrite — replacing a blurred photo does not
grow the count — so the rule reads:

```
allow create: if …
  && (resource != null || underReceiptQuota(userId));
```

In production `create` implies `resource == null`, so that first clause can
never be what decides the verdict. It is there so the emulator agrees with
production about overwrites, and so the exemption is reachable by a test at
all. Deleting it as dead code would break every overwrite case in the smoke
suite while changing nothing about what ships.

**The `update` branch cannot be reached by an upload at all.** No test that
uploads bytes will ever exercise the branch production takes for every
overwrite. `storage.service.smoke.spec.ts` covers it indirectly through
`updateMetadata()` — which the emulator does route through `update` — proving
that the branch exists and is still scoped to the owner. That is deliberate,
not an oversight, and it is why the quota's runbook carries a named post-deploy
check that an overwrite at the limit succeeds against the live project.

The denial half of the metadata case needs a **second signed-in account**, not
a second path: the rule is only reached with a full `resource` when the object
exists, so a write aimed at a stranger's empty path would be denied for the
object being absent and would prove nothing about the owner check.

## Drive the real call site (#250)

The rules smoke suite hand-builds its documents, which proves what the rules
accept — not what the services actually send. The two can disagree: every
hand-built filter record carried both scope dates, so the unconditional bounds
requirement in `answerScopeValid` looked correct while the one write
`recordFilter` actually issues — a dateless scope — was rejected in production
only (#250).

The rule that closes the class: **every collection door gets at least one
smoke case that goes through the service that owns it**, not only hand-built
payloads. `search-answer-history.service.smoke.spec.ts` ("records a dateless
filter interpretation through the real rules") is the pattern — real service,
real serialization, real server stamps, live rules verdict.

## The browser, the session and the wire

The suite renders nothing and crosses no page boundary. It proves what the
rules accept and what a query returns; it cannot show a person walking from
the list into a dialog into a form, with the real overlay stack on top of it,
under a real signed-in session against real rows.

Four things only a driven browser pass sees:

- **the router crossing**, with the dialogs and menus that ride on top of it —
  a control that exists at one width and not another, focus landing where it
  should, a panel that fits a 390px dialog or does not;
- **a real session**, rather than a hand-built uid: the deployed rules
  deciding a write the app actually issues, read back on the next load;
- **real data** — the account's own rows, in the scripts and currencies they
  were written in, at whatever length they happen to be;
- **the wire** — a real prompt to a real provider under a real key, and the
  answer parsed by the real client. Every layer in this repo is built to avoid
  exactly that.

That pass is a **protocol, not a gate**. The journeys are written down in
[e2e.md](e2e.md) and driven by hand twice per branch, with screenshots
attached to the pull request; nothing runs in CI and nothing goes red.
[ADR 0098](ADR/0098-the-browser-journeys-are-a-driven-protocol-not-a-suite.md)
records why it is not automated and the conditions under which it should be.
A step that could be a spec belongs in a spec — cheaper, repeatable, and it
actually runs.

It has two venues. **Production** stays the instrument for the wire and the
deployed rules: a real session, real rows, a real provider. **The emulator
serve** is the second, for journeys that need several accounts signed in,
which production cannot give without other real people's data. The app is
pointed at the emulators by a committed build configuration, `emulators`,
served with `npm run start:emulators` on port 4300, and
`docs/ui-audit/tools/seed-household.mjs` seeds three accounts in two
households: shared rows with their copies, private rows beside them, and the
households' own budgets and goals with a contribution each
([ADR 0155](ADR/0155-journeys-that-need-two-accounts-run-against-the-emulators.md)).
That venue shares the suite's own limits: the rules it loads are the
repository's, not the deployed ones, and nothing in it is real mail.

## Another tab is not something a suite can open (#469)

A page reloads on an account change it did not start
([ADR 0163](ADR/0163-a-page-reloads-on-an-account-change-it-did-not-start-and-the-web-keeps-the-session-in-local-storage.md)),
and in a browser that change comes from another tab of the origin: its
sign-in, sign-out or switch, written into the session the tabs share, carried
to this page by a storage event, and answered with a real reload. Karma runs
one page, and a real reload aborts the whole run
([testing.md](testing.md#a-real-reload-aborts-the-whole-run)). So the proof
is split three ways, and only the last of them has two tabs:

- **The transitions, on one Auth instance.** `auth.service.smoke.spec.ts`
  ("an account change this page did not start") drives what another tab's
  change hands the listener — a direct switch through an unsigned emulator
  token, a raw sign-out, a raw sign-in onto a signed-out page — against the
  real SDK and the emulator, with the reload stood in for by a spy, and
  checks that the page's own sign-out reloads nothing.
- **The channel, with a frame for the other tab.**
  `app.config.smoke.spec.ts` shows the app's Auth hearing a change another
  document writes. A same-origin iframe stands for the other tab: its own
  `localStorage.removeItem` of the session's key is what another tab's SDK
  writes on a sign-out, and the browser announces it to every other document
  on the origin and never to the writer. The same file shows a session the
  former IndexedDB persistence kept being carried into local storage.
- **The real thing, driven.** Two tabs of the emulator serve on
  `/transactions`, a swap, a sign-out and a sign-in made in one of them, the
  other reloading each time, and what the departing page reports on its way
  out: [e2e.md](e2e.md) journey 80. Nothing else can show that last part,
  because it is a race between two channels in a real browser — the run that
  found the departing refusals outrunning the reload is why the session now
  lives in local storage.

**Another tab's Web Lock** is the same kind of blind spot. A confirmed
delete holds a lock named for its account and row in the browser's own Web
Locks until it settles, so a start in another tab leaves a kept delete to
the page that still waits on it. Karma's one page can hold a lock and ask
for it, but not from a second tab. `pending-delete-resume.spec.ts` stands
the other tab in
with a holder in the same page, on the browser's real lock manager (*leaves
a record another tab holds in the browser's own Web Locks, without waiting
for it*), and `delete-undo.smoke.spec.ts` reads the page's own lock held
and let go through `navigator.locks.query()`. A lock held by a real second
tab, and the order in which that tab sees the lock asked for and the kept
delete written, wait for a later browser run. Nor has any run read whether
the iOS app's WebView offers Web Locks (`navigator.locks` under
`capacitor://`). Where it does not, `LOCK_MANAGER` is null and a start
skips only what its own page still holds, which
`pending-delete-resume.spec.ts` holds (*skips a delete this page still
holds where the browser has no Web Locks, and finishes it once its page
has let it go*). A later device run reads it.

## A page that closes inside the Undo window (#557)

A confirmed delete waits out its Undo window on the page, and the device
keeps it, under the account's key in local storage, until it is made or
taken back; a page that closes inside the window leaves it for the
account's next signed-in start to make. Karma can neither close its page
nor reload it ([testing.md](testing.md#a-real-reload-aborts-the-whole-run)),
so `delete-undo.smoke.spec.ts`'s *a delete its page did not live to settle*
plays the close with `kill`. It destroys the page's injector, which lets go
of the row's lock as the browser lets a closed page's locks go, waits until
the browser reports that lock neither held nor asked for, and deletes the
page's client, so nothing of the page is left to finish the delete. What
the page wrote to the device stays: the kept delete in local storage and,
in the offline case, the persistent cache its client kept in IndexedDB.
The next start is a second client signed in as the same account through an
emulator token (in the offline case, a client of the same name, which
opens that cache again), and a fresh injector over it, holding the services
a delete's finish reaches. Four cases run it:

- *makes, at the next start, a delete a killed page kept*: the row and its
  household copy go in one commit, finished by the start's own arming
  (`armPendingDeleteResume`) once the browser is idle;
- *sweeps the receipts and recalculates the budget of a kept delete whose
  commit landed*: the page's own flush deleted the row and stopped short of
  its receipt sweep, and the next start sweeps both receipts and
  recalculates the budget;
- *finishes at the next sign-in a delete queued offline at sign-out*: the
  delete queued in the offline client's cache is sent once the account
  signs in again;
- *keeps a waiting delete through a sign-out the page did not start, sends
  nothing, and makes it at the next sign-in*.

The last three call `PendingDeleteResume.finishKeptDeletes` directly, and
`app.config.spec.ts` holds the arming. None of them shows a real tab
closed, or an app swiped away, inside the window, where the flush the
transactions page makes when it is hidden races the close; nor the app's
own multi-tab cache carrying a queued delete across a reload, since the
cases' caches are one tab's, taken over at once. Those wait for a later
browser run and a later device run.

## No connection, played on the emulators (#557)

`disableNetwork` does not stand for a device with no connection: in a probe
run with the network off, a linked delete's transaction reached the
emulator and committed, since a transaction's reads and its commit go to
the server whether the network is on or off. So a case that needs no
connection opens a second client of the same name over a persistent cache
an online client filled, points it at port 10080, which Chrome refuses to
open, and turns its network off before its first read: it answers reads
from the cache and queues every write, and a transaction it runs fails
`unavailable`. The case first expects a fetch of that port to be refused,
so a Chrome that dropped the port from its restricted list fails the case
rather than passing it. `goal-link.smoke.spec.ts` plays it for *brings a
linked row deleted offline back with the error, deleting nothing and
backing nothing out of its goal*, and `delete-undo.smoke.spec.ts` for the
delete queued at sign-out, above.

**A preference saved with no connection** is not played. The single-key
shortcuts switch acts on this device as it is flipped, before the account
holds it, and is put back when its save fails:
`accessibility-settings.component.spec.ts` holds it with the write held
open (*turns n and ? off on this device as it is switched, while the
account is still saving it*; *puts the switch back when the save fails
before the page has drawn the flip*), and `keyboard-shortcut.service.spec.ts`
before the account has answered (*holds the switch on this device before
the account has it, until the account answers otherwise or another account
comes in*). The account holds a preference once Firestore answers its
write, so a save made with no connection waits for one;
`shortcuts.smoke.spec.ts` sets the preference through a stand-in for the
session and saves nothing, and no run saves one with no connection.

## The callable the smoke run never starts (#71)

`npm run smoke` starts the emulators `--only auth,storage,firestore`. The
functions emulator is not among them, so **the household invite callable,
`inviteToHousehold`, never runs in the suite**, and neither do the two
household cleanup triggers below. What covers the callable instead, in
three pieces:

- **Its decisions** — the ten-step refusal order, the counters, the seat
  count, the mail and its deadline — are pure modules and a handler that
  takes its I/O as injected dependencies, pinned over fakes by
  `npm --prefix functions test`, which CI runs.
- **What it writes** is written by the services' smoke specs the way it
  writes it: `household.service.smoke.spec.ts` and
  `account-deletion.smoke.spec.ts` put invites straight into Firestore past
  the rules, with the generation copied from the stored household, and
  provide a stand-in for the callable that refuses if it is ever called.
- **The real callable against real Auth and Firestore** — the Admin SDK's
  address lookup, its transactions, its region in the URL, its secrets
  loading — is exercised only in the emulator journeys in
  [e2e.md](e2e.md), driven by hand with the functions emulator started
  beside the others: journey 76 sends a real invite through it.

Two things about it no local run can see at all. **The public invoker**: a
callable answers the app only while `allUsers` holds `roles/run.invoker` on
its Cloud Run service, the functions emulator has no IAM, and a deploy that
failed to bind it leaves the function private without anything local
noticing — [household.md](household.md#operator-runbook) has the read-only
checks and the repair. **Real mail**: the journeys' SMTP host is a port
nothing listens on, so a mail that arrives is proved only by journey 78 on
production, and only when a recipient is named for it.

**The cleanup triggers**, `onHouseholdMemberDeleted` and
`onHouseholdDissolved`, fire when a member document or a household is
deleted, and delete what that membership or household left of its
generation: the member's copies, or the household's copies, budgets, goals,
contributions and member documents
([ADR 0161](ADR/0161-a-deleted-membership-or-household-is-swept-by-server-triggers-as-a-backstop.md)).
They are a backstop: the clients delete the same documents on their own
paths, and the smoke specs prove those paths through the rules without the
triggers. The triggers themselves are covered in two pieces:

- **Their decisions and their I/O** — the sweeps each deleted document plans
  and their order, the generation filters, the member-back guard, paging,
  a re-delivery that finds nothing left, and which errors are rethrown for
  another delivery — are a pure planner, a handler over injected
  dependencies and the Admin SDK dependencies, pinned over fakes by
  `npm --prefix functions test`. `household-client-mirrors.test.ts` also
  holds the member sweep's query to the app's `(gen, memberUid)` shape, whose
  composite `ledger:check` holds to the index file.
- **The real triggers on real deletes** run only in the emulator journeys:
  journeys 74 and 75 read their work in the functions emulator's log and past
  the rules, journey 75 including a copy no client could reach.

What no local run sees is the deployed side: that each trigger exists in
production, wired through Eventarc in the database's location, which
[deploy.md](deploy.md#firestore-event-triggers) reads back after the first
deploy.

## The receipt triggers the smoke run never starts (#557)

The same holds for the two triggers that delete what a row's receipts left
in storage: `onTransactionUpdated`, which deletes the object of each
receipt slot an update emptied, and `onTransactionDeleted`, which deletes
every object named for a deleted transaction; each object they delete sets
off the receipt quota's recount. They are a backstop for the app's own
sweeps, which are best-effort and ask only for the slots a row named when
read. With no functions emulator in `npm run smoke`, neither runs there,
so a smoke case that deletes a row or empties a slot proves the app's own
sweep and nothing of theirs. They are covered in two pieces:

- **Their decisions and their I/O** — the slots an update emptied, an
  object written after the event or named again by a later write kept, a
  legacy `receiptUrl` read as slot 0, another id sharing the prefix left
  alone, a second delivery that deletes nothing, a transient failure
  rethrown for another delivery — are a handler over injected storage calls
  and its Admin SDK deps, pinned over fakes by `npm --prefix functions test`
  (`receipt-reconcile-handler.test.ts`,
  `receipt-reconcile-admin-deps.test.ts`). `receipt-client-mirrors.test.ts`
  holds the objects they delete to the names the app's `StorageService`
  gives them, and `index-wiring.test.ts` holds each to the transaction
  document it fires on, and to its retry.
- **The real triggers on real writes** wait for a later browser run with
  the functions emulator started beside the others.

Three things no local run has answered: whether an event's `time` is its
commit's time, which decides whether an object written just after the
commit is kept, and which the fakes take as given; whether a real bucket,
or the storage emulator, keeps an object written again after a delete's
read, as the generation each delete names (`ifGenerationMatch`) should,
which only the fakes hold; and whether the functions' runtime service
account may delete objects in the receipt bucket, which only the deployed
project can say, after the first deploy that creates the triggers.

## The state that cannot be arranged (#432, #431)

The blind spots above are about what the suite does not see. This one is
about what it cannot be shown: the guard is sound and the suite is willing,
but there is no way to hand it the document, or the interleaving, that the
guard exists for.

**A NaN timestamp is not a document any client can write.** The recurring
engine reads every stored date through one seam and treats an unreadable
pointer as one to recompute, and an invalid date looks like the obvious way
to ask for that. It cannot be stored. `Timestamp.fromDate(new Date(NaN))`
builds a value happily (the constructor's range checks are `<` and `>=`, and
NaN satisfies neither, so `seconds` and `nanoseconds` both come out NaN) but
the write never reaches the wire: the web SDK encodes a timestamp as
proto3 JSON through `new Date(1000 * seconds).toISOString()`, which throws
`RangeError: Invalid time value`. So the emulator case writes the rule whole
through the SDK and only then breaks `nextOccurrence` to an integer through
the owner REST route (`recurring.service.smoke.spec.ts`, "a rule whose
pointer is malformed is repaired on the next catch-up and posts nothing"),
and the NaN branch of the seam is pinned by unit fixtures that hand the
reader a `toDate()` answering an invalid date (`recurring.service.spec.ts`).

**A rule missing its pointer is returned by nothing at all.** Every read that
could repair one orders by `nextOccurrence`: the live listener, the one-shot
list, the backup export and the catch-up work list all pass the same
`recurringQueryOptions()`, and Firestore omits a document that lacks the
field a query orders by. The one enumeration that passes no ordering is
`deleteAll`, the account-deletion sweep, and what that one finds it deletes.
No suite can therefore demonstrate such a rule being repaired — there is
nothing to repair it from, and no surface in the app can select it either,
since the edit dialog and the delete control open from a list ordered by the
same missing field, so the only route back is a restore from a backup taken
while the rule still held a pointer
([ADR 0141](ADR/0141-a-recurring-rule-in-a-bad-state-is-repaired-where-its-data-allows-and-refused-where-it-does-not.md),
[recurring.md](recurring.md)). It is worth separating from the blind spots
above: those have something else standing in for them, and this one has
nothing, because there is nothing to stand in for.

**An in-flight read cannot be held across a session swap.** The profile retry
re-arms when its own read is abandoned for an account that took the session
over while the read was out, so the proof needs that read still in flight at
the moment the swap lands. Against the emulator a read answers when Firestore
answers; the only lever on where it lands is a delay, and a case whose result
depends on one is a flake, not a proof. The emulator suite covers the shape
it can arrange — sign out first, then arm the retry
(`auth.service.smoke.spec.ts`, "a retry that resolves after sign-out does not
resurrect the session") — and the orderings themselves are driven by hand in
`auth.service.spec.ts`, where the profile read is a promise the spec resolves
where it chooses.

## The fixture that invents its input (#431)

Every blind spot above is about the server. This one is about the suite
itself, and no emulator can catch it, because the emulator is downstream of
it: a fixture is free to hand the code under test a shape nothing in the app
produces, and both suites will then agree the code handles it.

The drained receipt's photo is the case that shipped. The drain plans the
attachment off each row's own placement fields, and the fixture feeding it
stamped `imageIndex: 0` on those rows. Nothing the drain can reach stamps
it: the native read structures one transaction and places it nowhere, the
single-image cloud read converts one parsed receipt, and the reader that does
number its rows answers a door the drain never opens. So every drained
receipt on a real device lost its photo while a suite that connected the real
storage emulator, uploaded real objects and read them back stayed green. It
was proving the handling of an input that does not exist. A driven browser
pass found it on the first drain.

The check is to read the producer, not the type. A field the type marks
optional is a claim about the shape, not about who fills it, and the question
a fixture has to answer is which call site writes it on the path under test.
Where the answer is "none of them", the fixture specifies a reader that does
not exist yet, which is a legitimate thing to pin — as long as it says so
beside itself instead of passing for what the door receives today.

## What the axe pass can and cannot see

`app.smoke.spec.ts`'s `expectPage()` runs axe-core over every page it opens,
WCAG 2.0 A and AA (axe's `wcag2a` and `wcag2aa` tags), scoped to the routed
element. Eight properties, each of the harness or of how axe meets it, shape
what that can honestly mean:

- **i18n is not served.** Karma's asset config does not publish the catalogs,
  so `| translate` renders the raw key. Every accessible name on screen is a
  non-empty string like `transactions.title` — which is what a presence rule
  needs and useless to a rule about content. Contrast is unaffected: the real
  stylesheets compile. Two controls named by one slotted key read alike
  here: the filters' From and To calendar buttons both read
  `datepicker.openCalendarFor`, since with no catalog the key comes back
  whole before its field is put in. So the walkthrough reads them once
  through `echoTranslation`, which hands back each key with what was
  slotted into it: From reads
  `datepicker.openCalendarFor:{"field":"transactions.from"}` and To the
  same with `transactions.to`, apart, before the echo is lifted for every
  later read. The filters' unit spec reads each one filled with its own
  field's label, in en, ja and tc.
- **Karma's window is 756px**, so this is a phone and small-tablet audit. A
  rule that only fires on a desktop layout is never reached.
- **A page pass scores only what starts in the frame.** The frame the specs
  render in is 413px tall where it was measured, and every routed page
  renders inside the shell's `.main-container`, a `position: fixed`
  scroller. axe counts a node under a fixed ancestor as offscreen once its
  top reaches the viewport's bottom, and skips an offscreen node outright:
  it appears in no result at all, not even `incomplete`. (A node in plain
  flow, by contrast, is scored at any depth where a fill stands behind it,
  its own, as the fold fixture's pair in `axe.spec.ts` has, or its host's,
  as `standOnThePage` paints it; that is why the fixture wraps its pair in a
  fixed scroller. Below body's box, text with no fill behind it is left
  `incomplete` instead, as [testing.md](testing.md#karmas-frame-is-413-px-tall)
  says.) `auditInView(node)` in `core/services/testing/axe.ts` answers it
  for one node at a time: it scrolls the node to the middle of the scroller,
  instantly, waits a frame, and audits only if the whole node lies between
  the 64px header and the frame's bottom, since a part under the header
  reads as overlapped and a part past the bottom is skipped. The scroller
  runs from behind the header, so a centred node keeps its top clear of the
  header only while it is at most about 285px tall; a taller card is audited
  as its parts. The walkthrough audits fourteen nodes this way: the spending
  chart's legend list and the Budget Progress widget on `/dashboard`, the
  filter grid on `/transactions`, the overview on `/budgets` (256px), the
  Forecast tab's header and summary on `/reports` once a rule exists, the
  rules grid on the Recurring tab, Upcoming Bills once a rule exists, the
  goal card's header, progress, items, note and actions on the Goals tab,
  and the upload area's contents on `/import/file`. Everything else that
  starts below the frame is never scored. Two of them are reached in a way a
  reader would not expect:
  - **`/import/file` is audited by `.dropzone-content`, not the zone.** The
    zone, once centred, spans 356px, 28 to 384px, 7px more than the band
    from under the 64px header to the frame's 413px bottom, so an in-view
    pass over it throws. Its padding makes the difference, and its contents
    hold every word and Browse.
  - **The goal card is one the walkthrough writes.** No goal is seeded, so
    the walkthrough writes one with every part its card draws (a target
    date, linked money beside its contributions, two items with one done,
    and a note) through the client, so the rules check its shape, opens
    `/budgets?tab=goals` from the dashboard after Upcoming, sweeps the card,
    and deletes the goal in a `finally`, so the pages after it read what
    they read before. Opening it from the dashboard is the walkthrough's
    order, not a need: `BudgetsComponent` follows a `?tab=` link while it is
    open, which the walkthrough shows on `/budgets` by choosing the Goals
    tab and following `/budgets?tab=budgets`, twice.

  With a 0.4 fade laid on the words of each part, every new in-view audit
  failed in both schemes, and the page passes missed the goal card's status,
  items and note and the zone's hint, all below the fold
  ([ADR 0187](ADR/0187-repeated-controls-name-their-item-the-upload-area-has-one-button-and-numbers-photos-among-photos-resting-text-is-a-token-sentences-end-in-the-readers-stop-and-a-spec-that-expects-nothing-fails.md)).
  The goal card's actions joined the list later: with Contribute painted
  `#c8c8c8`, their own in-view audit failed on `color-contrast`, and no
  other pass did
  ([ADR 0192](ADR/0192-a-control-repeated-per-item-names-its-item-in-its-own-text-too-a-button-is-named-in-every-branch-and-an-unlabelled-switch-fails-the-axe-pass.md)).
  In the run that measured it, every page pass started from the top of the
  page, and these started below the frame: on `/dashboard`'s first visit,
  Recent Transactions (521px), the spending chart's card around its legend
  list (1018px) and AI Insights (1481px); on `/settings`, all but the top of
  the profile section (373px) and every section after it, from the rate
  status (549px) to the category manager (2236px); on `/data`, everything
  past the first 413px of a page 2687px tall; on `/household`'s member view,
  the second row of figures (472px), the member chips, the shared rows, the
  plans and the members; and on `/about`, every card after the first (420px).

  That is the shell's scroller. Inside a scroller of its own, such as a
  dialog's content area, axe scores a row the scroller clips in part: as
  the command palette opened in the 413px frame, its last Shortcuts row ran
  7.31px past the content area's bottom, inside the window, and its label
  was scored. So `shortcuts.smoke.spec.ts` (*opens the palette on its
  Shortcuts section from '?', passes the axe sweep, and closes on Escape*)
  scrolls the content area to the section's end, where every row lies whole
  inside the clip, before its pass in both schemes, reads each row's label
  scored there, and fails if the section's top has left the content area,
  so a section that outgrows it is not swept part-hidden.
- **The run is scoped to the routed element**, because the page Karma runs
  the specs in owns the `<html>` element and jasmine's report above every
  fixture. Eight page-level
  rules are therefore disabled by name (`html-has-lang`, `document-title`,
  `landmark-one-main`, `landmark-unique`, `landmark-banner-is-top-level`,
  `page-has-heading-one`, `bypass`, `region`) — a landmark rule has no meaning
  when the thing being audited is a fragment.
- **A switch's hidden label is no name.** Every pass runs `button-name`
  without its `explicit-label` check, which takes any `<label for>` pointing
  at a button as its name, even one out of sight: Material's slide toggle
  renders such a label beside its switch and hides it while it projects
  nothing, so a switch nobody named would pass
  ([testing.md](testing.md#what-the-shared-axe-pass-runs)). The `/settings`
  pass opens with the Preferences panel expanded, so its switches are in
  it, and the walkthrough then reads seven of them by name with
  `accessibleName` and expects the key of the words each shows: app lock,
  reminders, weekly recap and usage statistics, and the Accessibility
  section's high contrast, reduced motion and single-key shortcuts, each
  named by its own label and not by its hint. With the reminders switch's
  words taken away, the pass fails with `button-name (1)` on `/settings` in
  both schemes. The AI page's Auto sync switch is on a route the walkthrough
  never opens: the AI page's spec runs the pass over its real row, with
  Material's empty label in place, and journey 121 in [e2e.md](e2e.md)
  reads its name in a browser
  ([ADR 0192](ADR/0192-a-control-repeated-per-item-names-its-item-in-its-own-text-too-a-button-is-named-in-every-branch-and-an-unlabelled-switch-fails-the-axe-pass.md)).
- **Each pass runs in both schemes, forced in the spec.** The walkthrough's
  account keeps the default `theme: 'system'`, which follows the
  `prefers-color-scheme` of the machine running Chrome: light on the CI
  runner, dark on a Mac in dark mode. Left alone, a run would see one of the
  two, and a contrast failure in only the other would pass there, as the
  category chip's orange tile passed on every dark Mac while it failed CI
  ([ADR 0151](ADR/0151-the-frozen-accessibility-findings-are-fixed-and-the-freezes-stay-empty.md)).
  So every page pass, every in-view audit and the household switcher's panel
  run once for each of `AUDIT_SCHEMES`, `['light', 'dark']`, inside
  `withScheme`. It sets the scheme through `ThemeService.setTheme`, as the
  Settings control does, so the category chip, the glyph pipe and the chart
  palette follow it along with the stylesheet, then puts the preference and
  both theme classes on `<html>` back. Each failure names its scheme. The
  walkthrough sets the light preference before its first page, so between
  passes it renders the same scheme on any host, and puts the system
  preference back in a `finally`; `keepTheThemeWhereFound`'s `afterEach`
  then puts both theme classes on `<html>` back as the case found them, so
  no scheme leaks into the next smoke file. The page guard the test main
  loads (`core/services/testing/page-guard.ts`) fails a run in which any
  spec leaves one of the app's classes on `<html>`, or a font scale,
  behind, and the whole `npm run smoke` runs under it. What the walkthrough
  cannot reach is measured in both themes in a browser — journeys 45 and 57
  in [e2e.md](e2e.md) do.
- **Colours are read at rest, not in motion.** `provideNoMotion` stops
  Material's and the CDK's animations but not plain CSS transitions, and
  headless Chrome need not paint a frame between a class landing and the pass,
  so a transition can sit on its first colours for the whole audit. The
  transactions quick filters mark "This month" from a zero-delay timer after
  first render, and their `transition: all 0.15s` carried the active button
  across: five forced-dark runs out of five audited it still wearing the inactive
  button's gray-400 on `#1e1e1e`, while the colours it settles on — white on
  the dark `--color-primary`, 3.45:1 — failed the one earlier run that read
  them. So `runAxe` finishes every running transition and
  finite animation before it reads (an endless one, a spinner, keeps
  running), and `expectNoAxeViolations` lets the page's zero-delay timers
  land before that, so a class cannot start moving mid-audit.
- **A rule that throws is refused, not read as clean.** axe does not fail
  a rule that throws: it files the rule under `incomplete` with its error
  and runs on, so a pass read from its violations reads clean where the
  rule never ran. Every run in `core/services/testing/axe.ts` goes through
  `runRefusingSkips`, the page passes, the in-view audits and the heading
  runs alike, and it throws `axe skipped <id> (<message>) on an error`
  instead, which fails the case it runs in: a green `npm run smoke` is one
  in which no pass skipped a rule.

**Each page's headings are ordered once.** After its passes in both schemes,
`expectNoAxeViolations` runs `expectPageHeadingsInOrder` over the routed
element, once, since a scheme cannot move a heading: `heading-order` alone,
and a line of its own when the first heading a reader reaches is not an
`h1` (`pageHeadingsOutOfOrder` in `core/services/testing/axe.ts`). It fails
a heading more than one level under the heading before it, a page that
opens below `h1`, and a page with no heading at all. `heading-order` is best
practice, outside the two tags, so the pass itself never asks it
([testing.md](testing.md#what-the-shared-axe-pass-runs)), and axe alone
cannot see the opening: it judges a root's first heading against the last
heading before it in the document, Karma's page has none, and
`page-has-heading-one` stays off with the other page rules
([ADR 0194](ADR/0194-one-painted-contrast-helper-and-one-focus-hand-off-a-card-is-scored-part-by-part-and-no-page-skips-a-heading-level.md)).
The run is made on every page `expectPage` opens, on both `/household`
passes and on `/login`. With the Data page's first section put back from an
`h2` to an `h3`, `npm run smoke` failed on `heading-order on /data` with
`Unexpected $[0] = 'heading-order (1): h3' in array.` It orders what the
page shows when it runs, and nothing the walkthrough reaches only in view.

On `/reports` the walkthrough opens each tab after the first as well, and
runs the same check over the page with that tab's body alone shown: the
categories tab; the monthly tab, with its cards and again on last month,
when it draws its empty state; the insights tab; and the Forecast tab
before its first rule and once its chart is drawn. These are heading runs
only, with no pass: axe scores the first tab and, in view, the Forecast
tab's header and summary. Four outlines are read too. Three are read whole:
the first tab's card titles as `h2`s under the page's `h1`, and, each an
`h2` under it, the insights tab's getting-started title and the monthly
tab's empty state on last month. The fourth keeps only `/settings`' `h2`s:
the seven of its Preferences panel, in the order it shows them. What the
walkthrough cannot reach is the insights tab with a card or a narrative:
two expenses dated
today meet no detector's data gate and no provider is set up, so the tab
draws its getting-started state alone. Those levels are held by the
outline cases of the tab's own component spec, and journey 124 in
[e2e.md](e2e.md) reads the outline of all five tabs, and of `/ai`,
`/search-history` and `/import/history`, in a browser.

A pass audits whatever has rendered by then. `expectPage` waits for the
page's landmark, for the data it is told to expect, and until no
`app-loading-spinner` is left on the route, and nothing else; a section
that loads without a spinner is audited as it stands. Before that last
wait, `/reports`' light pass audited the report's loading spinner and the
dark pass, a moment later, the first tab. axe's `incomplete` results are
not read either: a one-character text, and a label axe finds overlapped by
another element, land there and are scored by no pass. In the runs that built the sweeps, the second kind
included the Paused chip's label, the period toggles' desktop labels, the
inputs on `/settings` and `/household`, and the household switcher's closed
trigger, and the first kind hid the Budgets tab badge's count at 4.42:1 in
dark until it was read by hand
([ADR 0169](ADR/0169-a-categorys-colour-is-drawn-through-the-chip-or-a-pipe-that-knows-its-surface-and-the-axe-pass-sweeps-both-themes-below-the-fold.md)).

And it sweeps only `/login` and the routes the walkthrough visits:
`/login` (signed out, where the redirect case lands), `/dashboard` (its top,
then the legend and the Budget Progress widget in view, and Upcoming Bills
once a rule exists), `/transactions` (with its filter grid in view),
`/budgets` (its Budgets tab with the
overview in view, then its Recurring tab with an active rule and a paused
one, in the walkthrough's orange category, the rules grid in view, then its
Goals tab with the goal card's parts in view), `/reports` (its first tab,
then its Forecast tab's header and summary in view once a rule exists),
`/settings`, `/data`, `/import/file` (its empty upload step, with the upload
area's contents in view), `/household`
(its setup state, then its member view: the walkthrough's account forms two
households through the service, shares one seeded row into the one shown
and is shown one pending invite, so the shared row, the plans section's
empty state, the members and the mail-status copy are swept; then again once
the household's own budget and goal, with a contribution, are made, so the
plans cards are swept too; and the switcher's open panel, which renders in
the overlay container outside the routed element, is audited on its own,
and each of its three choices' words is read against the token it should
paint, in both schemes, since axe leaves them undecided on the panel's
layers) and `/about`.

**`/login` is swept by the redirect case, at rest.** Signed out, the case
lands there and reads that the lead line's colour is what
`--text-secondary` computes to, in both schemes, and that the stylesheet
holds `.text-fg-secondary` and no `.ring` rule
([ADR 0195](ADR/0195-a-gate-holds-the-test-main-to-the-builders-init-specs-stay-out-of-the-stylesheet-a-lone-date-run-is-silent-and-the-opacity-gate-reads-a-url-in-a-comment-as-a-comment.md)),
then runs the pass in both schemes and the page's heading run. It presses
nothing, so the page's busy state and its error are not in that pass
(*The busy state between a click and its answer*, below). Of the card's
words, axe scores only the sign-in button's, on their own opaque fill. The
title, subtitle, lead line and footer stand on a decorative gradient, which
gives axe no opaque fill behind them, so it leaves `color-contrast` on them
`incomplete` (`bgGradient`, as the unit spec's pass says of the same page),
and no pass reads an incomplete result. `login.component.spec.ts` sweeps
the page at rest and with its error shown, in both schemes, and reads the
sign-in button's words scored in each; it lays each of the gradient's
stops under the card as a flat fill and reads the words over each; and it
holds the page's one `h1` with the page's heading run
([ADR 0194](ADR/0194-one-painted-contrast-helper-and-one-focus-hand-off-a-card-is-scored-part-by-part-and-no-page-skips-a-heading-level.md)).

**The walkthrough never visits `/lock`, `/ai`, `/search-history` or
`/import/history`**, so no pass and no heading run reaches them. Three are
rendered on the emulators by smoke specs of their own, none of which runs
axe: `app-lock.smoke.spec.ts` and `degraded-profile-lock.smoke.spec.ts`
route through `/lock`; `import-history.component.smoke.spec.ts` renders the
history page's component and reads its outline (*reads each stored
record's file name as an h2 under the page's h1*); and
`search-answer-history.component.smoke.spec.ts` renders the saved answers'
component and, through `echoTranslation`, reads Refresh's name as its key
with the answer's question and date slotted in. No smoke spec opens `/ai`.
No spec audits `/lock` at all: its component spec runs no pass, computes
no name with `accessibleName`, reads no outline and makes no heading run.
Nor does any journey read its outline; journey 85 in [e2e.md](e2e.md)
passes through it on its title's words, *App Locked*, and not on the
title's level.
`/import/file` is visited with
nothing picked: the wizard's upload step with photos picked, its review step
and its step headers under the phone rule are swept by the wizard's own spec
([accessibility.md](accessibility.md#what-is-tested)). Nor does
the walkthrough open a dialog, a category select or a menu: the switcher's
panel is the only overlay it audits, so the category pickers, the import
review's category menu and the category dialog are held by their component
specs alone. A dialog's role and name are held the same way, by
`dialog.config.spec.ts` and `dialog-header.component.spec.ts`, and a pass
over an open dialog would not have found what the second browser run read:
no axe rule asks a container to carry the `dialog` role, and none reads a
name for a word too many, such as the *Close* every dialog drawn with the
shared header ended on
([accessibility.md](accessibility.md#a-dialog-is-named-by-its-title-alone)).
Nor does any rule read where focus goes once a dialog closes: the third
browser run found it falling to the page after a confirm a row's menu
opened was cancelled, and `dialog.config.spec.ts` and
`transaction-list.component.spec.ts` hold its return to the menu's button.
After a confirmed delete there is no menu button to return to, since it
left with its row: `delete-undo.smoke.spec.ts` deletes a row between two
others by keyboard, through its menu and the real confirm, against the
emulator, and reads focus land on the menu button of the row now in its
place, and come back to the row's own once Undo brings it back. A case of
its own presses Ctrl+Z where that hand-off left focus, with no focus set by
script, and reads the row back and the key claimed (*brings the row back by
Ctrl+Z pressed from the list, with no focus set by script*)
([ADR 0196](ADR/0196-sibling-controls-say-what-they-act-on-a-name-holds-its-shown-words-a-focused-button-shows-an-indicator-inside-it-focus-stays-in-the-list-after-a-delete-and-a-failed-dashboard-read-is-quiet.md),
[ADR 0197](ADR/0197-a-deleted-transaction-can-be-brought-back-for-ten-seconds-because-the-delete-waits.md)).
`wcag22aa` is left out on purpose: its headline rule,
`target-size`, measures the 800×600 headless viewport rather than the markup
on a mobile-first layout, and the 40px hit boxes are pinned by the component
specs at the widths they were designed for.

The freeze table in `core/services/testing/axe.ts` is empty. The violations
that stood when the pass was wired in were frozen per route, each with its
reason, and all of them are fixed
([ADR 0151](ADR/0151-the-frozen-accessibility-findings-are-fixed-and-the-freezes-stay-empty.md)).
The table stays: a new violation fails the run on any route, and the only way
past is a row with its reason.

**No launcher is needed for the other theme.** The walkthrough renders both
schemes on any host, so a local run on a Mac in dark mode fails whatever
CI's light run fails, with no Karma config of your own and no launcher that
pins `prefers-color-scheme`. The command is the plain one:

```bash
npx firebase emulators:exec --only auth,storage,firestore --project demo-home-account \
  "npx ng test --watch=false --browsers=ChromeHeadless --include='**/app.smoke.spec.ts'"
```

A spec that measures a colour outside the walkthrough forces its own scheme
the same way, with `withScheme`, or stamps one with `withTheme` when it only
probes a token ([testing.md](testing.md#colour-as-painted)).

## A rule that tightens, and the data already stored (#454)

The emulator proves what a new rule *accepts and refuses*. It cannot tell you
whether anything **already in a real account** would now be refused, because
its data is whatever the spec just seeded.

Tightening `categoryId is string` to also demand `size() > 0` on transactions,
budgets and recurring rules had exactly that shape. Nine smoke cases proved the
clause; none of them could say whether a row somewhere carried `''` and would
become unwritable on its next edit. Two things closed it:

- **A live read before the rule shipped.** From the authed session:
  `countDocuments(path, { where: [{ field: 'categoryId', op: '==', value: '' }] })`
  against each of the three collections. 131 rows, zero empties — and zero
  whitespace-only, missing, non-string or dangling ids, which the clause would
  not have caught anyway.
- **The clause written inside the `touched()` guard**, so that even an unseen
  row stays editable for every other field and is refused only if a write tries
  to keep the id empty. That is the part that does not depend on the probe
  being complete.

The probe covers one account. Rules grant no collection-group read and no
service-account credential is configured here, so nothing in this project can
count such rows across every account — which is why the guarded form is load
bearing rather than belt-and-braces.

## A commit refused after the emulator's 2 s lock wait (#492)

This is another red run that says nothing about the tree it ran: a commit the
rules would admit, refused because a lock it waited for was never handed on.
The smoke lanes now prevent it (below); this section is how to recognise it if
it comes back, and why the fix is where it is.

**How to recognise it.**
- In the Karma log, a commit's `RPC 'Commit' … failed` warning arrives about
  **2.03 s** after the commit before it. On a passing run the commits of a
  case are a few tens of milliseconds apart.
- The refusal takes one of two forms:
  - `ABORTED: Transaction lock timeout.` The commit's own locks waited. The
    SDK's transaction runner retries it.
  - `permission-denied`, with `Service call error. Function: [get]` on a
    document that exists. A rules lookup waited. This is not retried, and the
    service reports it as `household.errors.refused`.
- In the emulator's own log (below), the second before the refusal has **no
  new connections at all**, while the suite around it opens 150 to 250 a
  second. Nothing was running; something was asleep.
- **The tell:** count the refusals the log records for each document the
  case wrote. More refusals than the client sent means a copy the client
  never made.

**What happens.** The emulator (`cloud-firestore-emulator-v1.22.0.jar`, read
with `javap -c -p`) locks every document a commit writes, and every document
its rules `get()`, before it judges the rules.
- **A refused commit is closed without waking anything.**
  `FirestoreEmulatorHelper.commitHelper` closes the refused transaction, and
  `EmulatorTransactionManager.close()` neither releases its locks nor wakes
  the commits queued on them. The locks are reclaimed only by the next lock
  request, from anyone, which looks through every waiting commit.
- **Until then, a queued commit sleeps.** It waits out the lock wait,
  `CloudFirestoreV1.LOCK_ACQUIRE_TIMEOUT`, two seconds, compiled in with no
  flag to change it.
- **Chrome makes the refused commit.** It sends a commit again when the
  connection it went out on closes before the answer (`net_error -100`), and
  the emulator still runs the first copy. In the failed runs:
  - the second copy of a goal's resend started 28 ms after the client already
    had the first copy's refusal;
  - it locked the goal in the same millisecond the next commit's rules asked
    to read it;
  - it was refused, and the contribution slept until its lookup failed.
- **Waiting on listings would not help.** Every listener of both members had
  answered before the contribution was sent. Listener opens take no locks at
  all: the emulator reads a snapshot for them.

**What the smoke lanes do about it.** `npm run smoke` and `npm run smoke:dates`
run their tests through `scripts/emulator-ticker.mjs`, which writes one
document as the emulator's owner every 200 ms
([testing.md](testing.md#the-emulators-lock-wait-and-the-ticker)). An owner
write skips the rules but takes locks like any commit, so a stranded commit
waits one interval at most.
- No case changed what it proves, and no retry or longer timeout was added.
- `household-plans.service.smoke.spec.ts` holds the goal with a refused commit
  on purpose and fails, every time, with the ticker off (`EMULATOR_TICK_MS=0`).

**What the emulator's log can and cannot say.** CI uploads it as the
`firestore-debug-log` artifact when a run fails (14 days).
- **What it keeps:** the JVM's output, every refused or failed operation with
  its rules trace, and one line per new connection, at one-second resolution.
- **What it never keeps:** a successful operation. So it can confirm this
  signature, but it cannot say what held a lock.
- The `debug_log_level=FINE` property firebase-tools passes does nothing in
  1.22.0.

**How the holder was named.** [ADR 0181](ADR/0181-a-refused-commit-on-the-emulator-wakes-nobody-and-the-smoke-runs-keep-its-waiters-awake.md)
names it from a soak of the zoned lane on GitHub's runners. Each round
recorded:
- a thread dump and a heap dump of the emulator, taken while a commit waited;
- JFR attached by `jcmd`;
- the emulator's `/requests` feed;
- Chrome's net log;
- a trace of every Firestore call both members made.

**What to do.** On a branch, re-run. On `main` a red `ci` job skips both
deploys; [deploy.md](deploy.md#when-the-ci-job-fails-on-main) says how to
get the merge out.

## A loaded smoke run can stop one Firestore client

Every blind spot above is a green run that misses something. This one is the
reverse: a red run that says nothing about the tree it ran.

On a machine starved of CPU, a smoke run can end with one Firestore client
stopped inside the SDK. Nothing points at the app or the rules, and
debugging their code will not find it; the Karma log's signature is what
tells it apart.

**How to recognise it.** The log carries
`FIRESTORE (11.10.0) INTERNAL ASSERTION FAILED: Unexpected state (ID: …)`,
thrown from the SDK copy under `@angular/fire` (below). Two IDs have been
seen:

- **`c050`** is the assertion in `fromVersion` that a commit time is present,
  reached from `PersistentWriteStream.onNext`: a write-stream response after
  the handshake that carries no commit time. It is not a watch message. It is
  thrown synchronously inside an operation of the SDK's async queue, before
  the queue attaches the handler that records a failure, so the queue never
  records one: no `INTERNAL UNHANDLED ERROR` line follows, and no `b815`. The
  queue's tail stays a rejected promise, and every later operation on that
  Firestore instance silently never runs. The SDK's logger line carries one
  timestamp while the same Error is reported hundreds of times: one event,
  not many. Every later case in the suite that owns the client times out at
  5000 ms, then its `afterAll` does, then Karma disconnects the browser after
  30 s with no message, and the several hundred cases after it never run.
- **`ca9`**, with the context `{"ve":-1}`, is its twin on the watch stream: a
  target response the client never asked for, which takes the target's count
  of outstanding responses below zero. It is thrown inside an async handler,
  so the queue does record it, and every later call on that instance fails
  at once with `b815`, the queue's already-failed check. A run hit by it
  fails fast rather than hanging. It has been seen once, in the
  import-wizard smoke suite: 24 of its cases failed with `b815` in under
  three seconds, and the run went on to its end.

**When.** Only on a CPU-starved machine: four or eight busy-loop processes
(`yes > /dev/null`) beside the run on an 8-core Mac, or other Karma builds
running at the same time. Twelve full runs, six beside four such processes
and six beside eight, stopped twice, once under each, both times on `c050`;
on an idle machine it has not been seen. A count of loaded runs cannot
compare two trees: at one stop in six runs, six loaded runs of a tree all
come through about one time in three, so six clean runs do not clear a
tree, and a stopped one does not implicate it. The #492 soak met both on
GitHub's runners too: in about one round in thirty when a round ran the UTC
smoke lane and then the zoned one back to back, as CI does, with or without
the ticker. It met neither in 240 rounds of the zoned lane alone.

**Where.** Both times the client that stopped was the `firestore.rules`
suite's own: `firestore-rules.smoke.spec.ts` builds its own app and Firestore
instance in `beforeAll`, runs no app service, never toggles the network and
never changes user after `beforeAll`. The first cases to time out were
*constrains the receiptUrl scheme in both directions* in one run and
*rejects a scope with no end date* in the other, far from any household. The
suite alternates refused and allowed writes, and a refused write closes the
write stream, so its client opens one write stream after another. The app
itself never calls `enableNetwork` or `disableNetwork`. Smoke specs do, each
only on clients it builds itself: `firestore.service.smoke.spec.ts`,
`auth.service.smoke.spec.ts`, `household-plans.service.smoke.spec.ts`,
`degraded-profile-lock.smoke.spec.ts`, and the offline clients of
`goal-link.smoke.spec.ts` and `delete-undo.smoke.spec.ts` (*No connection,
played on the emulators*, above).

**What the emulator can send.** `CloudFirestoreV1WriteStream` in
`~/.cache/firebase/emulators/cloud-firestore-emulator-v1.22.0.jar`, read with
`javap -c -p`, answers without a commit time in two places only: the
handshake, and a later request with no writes, after which it marks the
stream terminated and completes it. Every other answer is built from a
commit and carries that commit's time. The client sends a request with no
writes only while tearing a write stream down, after it has stopped hearing
that stream's answers, and the emulator's WebChannel `ForwardChannel` drops a
re-sent client message whose id it has already seen, so a client retry cannot
make it answer one handshake twice. What remains is a second handshake-type
answer reaching a live stream: either replayed by the emulator's transport
under starvation, or a stream-restart race inside the SDK. Which one fires
here is not known. Upstream,
[firebase-js-sdk#10405](https://github.com/firebase/firebase-js-sdk/issues/10405)
(open) reports `c050` from a redundant `enableNetwork()` with a write queued
across a reload, where the client starts two write streams and takes a
handshake reply for a commit answer; and
[firebase-js-sdk#9267](https://github.com/firebase/firebase-js-sdk/issues/9267)
(closed) reports `ca9` intermittently in an Angular app's end-to-end runs
against the emulator, while listened documents gain and lose permission. The
copy the app runs, 11.10.0, was released before that report was opened.

**What to do.** Re-run the suite on an idle machine: no load processes and no
other Karma builds. Do not debug app code for it: the signature above is
what tells it from a defect, and a run that shows it is evidence neither for
nor against the tree it ran.

**Which SDK to read.** The app and every smoke client run
`node_modules/@angular/fire/node_modules/@firebase/firestore` (4.8.0, which
reports itself as `Firestore (11.10.0)`, from the `firebase` 11.10.0 nested
under `@angular/fire`), as the stack's URLs show: `fromVersion` and
`PersistentWriteStream.onNext` are in its `dist/index.esm2017.js`. The
top-level `node_modules/@firebase/firestore` (4.16.0, from `firebase`
12.15.0) is not what runs, and its line numbers do not match these stacks.

## A Firestore that shuts down under a page (#557)

Deleting the site's IndexedDB under an open page makes Firestore
terminate, and `terminate` errors every open listener `aborted` ('Firestore
shutting down'). A smoke case can do that to a client it owns, and three
do, in two files.
Each case's `afterEach` deletes its client, since a terminated client takes
no further call, and deletes what the case wrote over REST as the
emulator's owner, which the client no longer can:

- `dashboard-shutdown.smoke.spec.ts` (*keeps every card and says nothing to
  the global handler when its Firestore shuts down*) opens the real
  `/dashboard` route over a seeded account, focuses a row of Recent
  Transactions, terminates the client, and waits until a listener of its
  own hears `aborted`. It then reads nothing announced, focus still on that
  row, no call to the global error handler and none to `NgZone.onError`, no
  error-level console line beyond the SDK's own transport lines, no warning
  in the words a stopped read uses (*… read stopped; the page keeps what it
  last showed*), and every card as it was: Budget Progress, the chart's
  legend, the summary's deltas, Recent Transactions, Upcoming and the
  insights card.
- `goal.service.smoke.spec.ts` (*GoalService when its Firestore shuts
  down*) terminates under `getGoals()`, the goals read, which feeds no
  dashboard card: the read completes with nothing on its error path, keeps
  the list it showed, lowers `isLoading` even when it had listed nothing
  yet, and logs nothing.

What they leave to others: a refusal (`permission-denied`) under a live
read, which `dashboard.component.spec.ts`'s *a live read that fails* holds
over fakes
([testing.md](testing.md#under-zonejs-window-never-hears-a-zoneawarepromise-rejection));
and the deletion that sets the shutdown off in a browser, which the last
step of journey 123 in [e2e.md](e2e.md) makes under `/dashboard`, reading no
`[GlobalErrorHandler]` line, no error notice, and the cards as they were
([ADR 0196](ADR/0196-sibling-controls-say-what-they-act-on-a-name-holds-its-shown-words-a-focused-button-shows-an-indicator-inside-it-focus-stays-in-the-list-after-a-delete-and-a-failed-dashboard-read-is-quiet.md)).

**A household's share chip through a shutdown** is held by nothing. The
dashboard case seeds no household, so no household's name is among what it
compares, and its warning filter lets through the line `RowSharingService`
prints when its index read ends `aborted`, *[RowSharing] The account's
households were not read; no share controls are offered*, which the smoke
run logs. `RowSharingService` answers no household for any error that read
meets, `aborted` included, and `row-sharing.service.spec.ts`'s *lists
nothing when the index cannot be read* holds that answer for a refusal. So
on an account in a household, Recent Transactions, which names a shared
row's household from those answers, would drop the row's share chip under
the same shutdown. Journey 123's last step lists that warning among the
lines it expects.

## What only a browser or a device shows (#557, #554)

Some things the emulators answer too readily, and some never reach them:
they live in the page, in WebKit, in the operating system or in a
listener's ear. For each, what holds it locally and what waits for a driven
run. A browser step that makes a failure inside the page itself, through a
stand-in laid there, is diagnostic-grade: it proves how the page answers
the failure, not that the failure happens.

- **An unavailable count on `/data`.** The data hub counts each stored kind
  through a server-side aggregate, and the emulator answers every one it is
  asked: the walkthrough waits for a count that lands as a number. A count
  that fails, or one asked for with no connection, leaves a dash and a note
  that says why. `data-hub.component.spec.ts` holds the note over a
  stand-in (*words one note for every unavailable count*; *explains an
  unavailable count on the page, and to the row's link as its
  description*, and *reads one note in the same words for one unavailable
  count and for every count offline*, each in en, ja and tc; its colour in
  the four palettes). In a browser, a request wrapper laid in the page
  fails the counts' aggregation requests, a diagnostic-grade step of a
  later run.
- **A failure only the page can make.** The emulators never fail a
  household purge part-way, never answer for a provider (no provider runs
  against them), and serve every query they are asked, so the transaction
  list's first page never fails beside a count that lands. Each is held
  over stand-ins: `household-members.component.spec.ts` (*says so when the
  member is out but their rows are not, counts the removal, and offers to
  try the purge again*; *keeps the offer, and focus on it, when the purge
  fails again*), `note-translation.component.spec.ts` (*moves focus onto
  Retry when the failure replaces the button*) and
  `transaction-window.service.spec.ts` (*takes its own count when the
  first page of a reset fails*; *raises the error of a reset whose page
  failed in the same step as its count*). A later browser run makes the
  purge fail in the page and has the in-page provider arm
  ([e2e.md](e2e.md#a-provider-that-answers-from-the-page)) refuse an answer,
  both diagnostic-grade.
- **The busy state between a click and its answer.** The emulators answer
  in milliseconds, so no pass audits a control while it shows that it is
  busy. A busy state appears on the emulators only where a case holds the
  answer open by hand, as the import wizard's smoke holds `confirmImport`
  to read every step header sealed (*the stepper header cannot leave
  Confirm while the import writes, and the wizard returns to Review when a
  row fails*), and no case runs axe over one. A pass over one would not be
  clean: a button that draws Material's spinner inside itself while busy
  is axe's `nested-interactive` in both schemes, the spinner's host
  carrying `role="progressbar"` and `tabindex="-1"`, as measured on the
  sign-in page. The same pattern stands on fourteen buttons: the sign-in
  button, the AI settings page's three, the feedback dialog's, camera
  capture's, the transaction form's two, the import wizard's, the budget
  form's, the household goal, budget and contribution dialogs' and the
  export dialog's. So `login.component.spec.ts` sweeps the page at rest and
  with its error shown and leaves its loading state out; its *should
  disable button while loading* holds what the busy state does.
- **WebKit's touch path.** Karma runs Chromium, so a finger and a tap are
  played there. `file-dropzone.component.spec.ts` drags a photo by its
  handle with dispatched touch events (`dragByTouch`; *reorders photos by a
  touch drag on the handle, the CSV held still*), and stands in for a tap
  in WebKit, which focuses no button, by leaving focus on the page (*a pick
  with body focused moves nothing*). The wizard's smoke drags with the
  mouse (`dragByHandle`). WebKit's own answer to a finger, and what a tap
  leaves focused there, wait for a later run in the iPhone simulator's
  Mobile Safari, against the emulators.
- **The Undo notice on a phone.** While the notice is up, a control that
  takes focus under it is scrolled clear of it, and on a phone the notice
  stands above the shell's bottom nav and the page gains room at its end,
  so its last row scrolls clear too. `notification.service.spec.ts`
  (*scrolls a control that takes focus under the notice clear of it*) and
  `main-layout.component.spec.ts` (*opens a notice above its own bottom nav
  on a phone, and only there*; *gives its page room at the end on a phone
  while a notice with an action is up, so the last row scrolls clear of
  it*) measure them in Karma's window, the main-layout cases with
  `--safe-bottom` set to 34px by hand for a home indicator. The service
  reads where focus landed after Chrome's own scroll into view; a real
  safe area, the notice's lift over the bar and the room on a device, and
  the order in which WebKit runs its own scroll into view and `focusin`,
  wait for a later browser and device run.
- **A service worker's message against the idle task.** On the web a
  notification tap reaches the page as a message from its service worker,
  and the page loads the service that opens its route only once the
  browser is idle; it listens for the message from the start, so a tap
  heard before then still lands. No smoke case registers a service worker.
  `app.config.spec.ts` holds the order with a stand-in worker (*opens the
  route a worker message named before the idle task armed the service*;
  *removes its early listener once the service is armed*; *never throws
  where the page refuses it the worker container, and logs why*), and a
  later browser run dispatches the message on the page's own
  `navigator.serviceWorker`, a diagnostic-grade step. A real worker's
  message against a real idle callback is timed by no run.
- **A notification booked on a device.** `reminder.service.smoke.spec.ts`
  runs the real sweep over stored rules with the notifications plugin a
  spy, and reads the requests it makes: a rule's reminder pending for 09:00
  today booked again in the new language, in the one schedule call, with
  nothing cancelled (*books a stored rule's reminder pending for 09:00 today
  again in the new language*), and the recap nudge booked once an expense
  this device adds gives a quiet fortnight news (*books the nudge once an
  expense this device adds gives a quiet fortnight news*). What iOS does
  with them is in no smoke case: the `at` it hands back for a pending
  request, an add under the same id replacing the request it holds, the
  09:00 banner's words and the tap landing. Those wait for a later device
  run on the native build.
- **Forced colours.** The smoke lanes run Chrome in its own colours. What
  forced colours keep is read by `npm run test:forced-colors` alone, which
  starts ChromeHeadless with `--force-high-contrast` over
  `focus-indicator.forced-colors.spec.ts` (a focused Material button of
  each kind, and the sidebar's links), and which CI does not run. No pass
  renders a page in forced colours.
- **What a screen reader speaks.** The specs compute a name or a
  description (`accessibleName`, `accessibleDescription`) and axe judges
  them, and what a page announces is read off `LiveAnnouncer`. No run
  listens to what VoiceOver or another reader says, or when
  ([accessibility.md](accessibility.md#known-gaps) keeps one such gap, the
  search box's placeholder).
- **A real pointer.** Every click in the suites is dispatched, and no
  pointer ever rests on an element. A `:hover` fill is read from the
  stylesheet's rules with `hoverValue`
  (`core/services/testing/painted-contrast.ts`), set on the element and
  measured, never painted under a pointer. Two answers turn on a real press
  and are not determined: whether the import wizard's Review step header
  matches `:focus-visible` after a real mouse Continue
  (`import-wizard.component.spec.ts` holds no focus fill on it, focused by
  Continue or by the keyboard: *lays no focus fill on the step header
  Continue focuses, in every palette*), and whether focus stays on Browse
  while the native file picker is open, which the hand-off to Add more
  after a pick relies on (`file-dropzone.component.spec.ts`, *hands focus
  to Add more once a pick through a focused Browse lists its files*). Both
  wait for a later browser run.
- **A key the operating system sends.** Every key in the suites is a
  dispatched `KeyboardEvent`: Ctrl+K, Ctrl+Z, `n`, `?` and Escape, which
  carries its `keyCode`, 27, for the overlay that reads it. A real press on
  a Mac's Cmd, an input method's composition and a held key's repeats are
  in no case; the guard against a held key's repeat is held with
  dispatched repeats (`pressKey(…, { repeat: true })`). A later browser run
  presses the keys it can send and dispatches the rest
  (diagnostic-grade); no pane or simulator can hold a key.

## What has no emulator surface

Most sections above are about something the emulator could be asked and
cannot answer, or answers only in part. Some work gives it nothing to read
at all, so no smoke case stands for it, and that is no gap the suite could
close:

- **The painted-contrast helpers.** Every spec's own `expectPainted` and
  `tokenValue` folded onto `core/services/testing/painted-contrast.ts`. That
  changes spec helpers only, no app code, so there is nothing for an
  emulator case to read
  ([testing.md](testing.md#a-node-held-to-its-token),
  [ADR 0194](ADR/0194-one-painted-contrast-helper-and-one-focus-hand-off-a-card-is-scored-part-by-part-and-no-page-skips-a-heading-level.md)).
- **The test-main gate, the date specs' console and the opacity gate's
  lexer.** The two gates run in node and the console work in Karma's unit
  run; the emulator smoke has nothing of theirs to read. The stylesheet
  change recorded with them does have a surface, the redirect case on
  `/login` (*What the axe pass can and cannot see*, above)
  ([ADR 0195](ADR/0195-a-gate-holds-the-test-main-to-the-builders-init-specs-stay-out-of-the-stylesheet-a-lone-date-run-is-silent-and-the-opacity-gate-reads-a-url-in-a-comment-as-a-comment.md)).

## Summary

| Blind spot | What covers it | Where |
|---|---|---|
| Composite indexes not enforced | power-set check computed from the query builder | `npm run indexes:check`, in CI |
| The household's composites not enforced | each declared household list shape held to its composite; the copy check counts rather than sums; the live journey after the merge, for the ledger view and the active plan lists | `npm run ledger:check`, in CI; the service specs; [e2e.md](e2e.md) journey 78 (three of the six) |
| The 20-lookup ceiling per commit not enforced | commit chunks sized to the rules' own lookup tally, reasoned rather than tested | `household-ledger.model.ts`, `household-plans.model.ts`, [ADR 0160](ADR/0160-a-households-budgets-and-goals-are-its-own-counted-from-shared-copies-and-members-contributions.md) |
| Index entries not deployed | the merge deploy + the CI wait that holds the run until every index is built | `deploy-web` in CI, `scripts/wait-for-indexes.mjs` |
| Rules edits not deployed | the merge deploy + a browser pass against the live project (manual) | `deploy-web` in CI, checklist above |
| Rules accept ≠ services send | one smoke case through the owning service per collection | `*.service.smoke.spec.ts` |
| Storage `update` unreachable by upload | a metadata-update case, plus a named post-deploy check on the live project | `storage.service.smoke.spec.ts`, [receipt-quota.md](receipt-quota.md) |
| Query composes but needs an index | multi-equality cases note the limit in their doc block | `transaction-window.service.smoke.spec.ts` |
| Nothing renders, and no journey crosses a page | the driven browser journeys — a protocol, not a gate | [e2e.md](e2e.md), by hand, twice per branch |
| A journey that needs several accounts | the same protocol on the emulator serve, with three seeded accounts in two households | [e2e.md](e2e.md) journeys 68–77 and 80, [ADR 0155](ADR/0155-journeys-that-need-two-accounts-run-against-the-emulators.md) |
| Another tab of the origin, and a real reload | the SDK's transitions on one Auth instance with the reload as a spy; a same-origin frame writing the other tab's change; the two real tabs in a driven journey | `auth.service.smoke.spec.ts`, `app.config.smoke.spec.ts`, [e2e.md](e2e.md) journey 80, above |
| Another tab's Web Lock on a row whose delete waits; whether the iOS app's WebView offers Web Locks | a holder in the same page on the browser's real lock manager; the page's own lock read held and let go in the smoke; a start with no Web Locks in the spec; a real second tab in a later browser run, and the native WebView's Web Locks in a later device run | `pending-delete-resume.spec.ts`, `delete-undo.smoke.spec.ts`, above |
| A page closed inside the Undo window | the page's injector destroyed and its client deleted, the device's storage kept, and the next start a second client and a fresh injector over it; the real close in a later browser and device run | `delete-undo.smoke.spec.ts`, above |
| A device with no connection | a second client over the cache an online one filled, on a port the browser refuses, its network off before its first read (`disableNetwork` alone lets a transaction through) | `goal-link.smoke.spec.ts`, `delete-undo.smoke.spec.ts`, above |
| A preference saved with no connection | the single-key switch acting on the device before its save and put back after a failed one, with the write held open in the specs; no run saves offline | `accessibility-settings.component.spec.ts`, `keyboard-shortcut.service.spec.ts`, above |
| The invite callable is outside the smoke run | its decisions over fakes in the functions tests; its writes reproduced by the smoke specs; the real callable in the emulator journeys | `npm --prefix functions test`, `household.service.smoke.spec.ts`, [e2e.md](e2e.md) journey 76, above |
| The household cleanup triggers are outside the smoke run | their plans, handler and Admin deps over fakes in the functions tests; the clients' own deletes through the rules in the smoke specs; the real triggers in the emulator journeys | `npm --prefix functions test`, [e2e.md](e2e.md) journeys 74 and 75, above |
| A Firestore trigger's deployed wiring | a read-only Eventarc listing after the deploy that creates it | [deploy.md](deploy.md#firestore-event-triggers) |
| A callable's public invoker binding | a read-only IAM check before the first deploy and after it | [household.md](household.md#operator-runbook), [deploy.md](deploy.md) |
| The receipt triggers are outside the smoke run | their handler and Admin deps over fakes in the functions tests, the object names held to the app's, the wiring held to the document and its retry; the real triggers in a later browser run with the functions emulator | `npm --prefix functions test`, above |
| The receipt triggers against a real event, bucket and project: an event's `time` as its commit's, the generation each delete names, the functions' delete grant on the receipt bucket | nothing local: the fakes take the time as given and hold the generation; the deployed project answers the grant after the first deploy that creates the triggers | `receipt-reconcile-handler.test.ts`, `receipt-reconcile-admin-deps.test.ts`, above |
| The iOS App Group container and the widget extension: its sizes, its tap, its name in each language | `AppTests` for the decoder, the face every size draws, the hidden cards and the tap URL; `i18n:check`'s sixth scan for the name's string tables and their wiring; a signed simulator session for the rest, its file cross-checked against the app's own screens by hand and the run recorded | `WidgetSnapshotTests.swift`, [widget.md](widget.md#verifying-on-the-simulator) |
| A stored shape no client write can produce | a unit fixture standing in for the value; the emulator seeds the nearest shape it can hold | `recurring.service.spec.ts`, `recurring.service.smoke.spec.ts` |
| A document missing the field every read orders by | nothing, and nothing can — it is invisible until the form rewrites it | [ADR 0141](ADR/0141-a-recurring-rule-in-a-bad-state-is-repaired-where-its-data-allows-and-refused-where-it-does-not.md) |
| An interleaving the server cannot be asked for | the orderings driven by hand, with the read replaced by a promise the spec resolves | `auth.service.spec.ts` |
| A fixture asserting a shape no producer emits | nothing local — the producing call site is read by hand, and the driven browser pass is what meets the real one | [e2e.md](e2e.md), above |
| An accessibility defect nobody wrote a spec for | an axe-core pass over every route the walkthrough opens through `expectPage`, and over `/login` in the redirect case, in both schemes forced through `ThemeService`, at 756px with unserved i18n; above the frame's fold, plus fourteen nodes scrolled into view; then one heading run per page and per Reports tab, which also fails a page that opens below `h1`; every pass refusing a rule axe skipped | `app.smoke.spec.ts`, `core/services/testing/axe.ts`, above |
| A row a dialog's own scroller clips in part, scored all the same | the palette's content area scrolled to its section's end before the pass in both schemes, the section's top held inside it | `shortcuts.smoke.spec.ts`, above |
| A switch named by nothing but Material's hidden, empty label | `button-name` without its `explicit-label` check in every pass; seven Settings switches read by name against the words they show; the AI page's switch in its own spec | `core/services/testing/axe.ts`, `app.smoke.spec.ts`, `ai-settings-page.component.spec.ts`, above |
| A heading on a page or state the walkthrough does not reach: `/lock`, `/ai`, `/search-history`, `/import/history`, the insights tab with a card or a narrative | the outline cases of each component spec; the import history's outline on the emulators, in its own smoke spec; journey 124 in a browser; for `/lock`, nothing: no spec runs a pass, a heading run or `accessibleName` on it | the component specs, `import-history.component.smoke.spec.ts`, [e2e.md](e2e.md) journey 124, above |
| Words on `/login` over a decorative gradient | the lead line's colour against its token in both schemes in the smoke, beside a pass that scores the sign-in button's words alone; the words over each gradient stop in the unit spec | `app.smoke.spec.ts`, `login.component.spec.ts`, above |
| A tightened rule meeting data that already exists | a live owner-scoped read before the rule ships, and the clause written inside the `touched()` guard so a legacy row stays editable | above, [ADR 0146](ADR/0146-an-icon-that-carries-a-label-is-not-hidden-and-a-category-id-is-never-empty.md) |
| A commit refused after the emulator's 2 s lock wait | the smoke lanes run through a ticker that keeps the emulator's lock waiters awake; a case that holds a goal with a refused commit fails with the ticker off | `scripts/emulator-ticker.mjs`, `household-plans.service.smoke.spec.ts`, above |
| An SDK assertion from a CPU-starved run | nothing: re-run on an idle machine; the signature (`c050` hanging the suite, or `ca9` then `b815`) tells it apart | above |
| A Firestore that shuts down under a page; a refusal under a live read; the IndexedDB deletion that sets the shutdown off | `terminate` on a client the case owns, under the dashboard and the goals read; the refusal over fakes; the deletion in a browser step | `dashboard-shutdown.smoke.spec.ts`, `goal.service.smoke.spec.ts`, `dashboard.component.spec.ts`, [e2e.md](e2e.md) journey 123, above |
| A household's share chip through a Firestore shutdown | nothing: the shutdown case seeds no household and lets the `[RowSharing]` warning through, and the share targets answer no household once their read fails | `row-sharing.service.spec.ts`, above |
| An unavailable count on `/data` | the note over a stand-in in the hub's spec; a request wrapper laid in the page in a later browser run (diagnostic-grade) | `data-hub.component.spec.ts`, above |
| A failure only the page can make: a purge that fails, a refused provider answer, a list page that fails beside its count | the component and service specs over stand-ins; diagnostic-grade steps in a later browser run | `household-members.component.spec.ts`, `note-translation.component.spec.ts`, `transaction-window.service.spec.ts`, above |
| The busy state between a click and its answer, and the spinner fourteen buttons draw inside themselves while busy | the specs that hold an answer open; no pass audits one, and one would fail each of the fourteen on `nested-interactive` | `login.component.spec.ts`, `import-wizard.smoke.spec.ts`, above |
| WebKit's touch path: a touch drag, a tap that leaves no focus | dispatched touch events and a page-focused pick in Chromium; a later run in the simulator's Mobile Safari | `file-dropzone.component.spec.ts`, above |
| The Undo notice on a phone: a focused control kept clear of it, its lift over the bottom nav, the last row's room | measured in Karma's window, the safe area set by hand; a real safe area and WebKit's order of its own scroll into view and `focusin` in a later browser and device run | `notification.service.spec.ts`, `main-layout.component.spec.ts`, above |
| A service worker's message against the idle task | a stand-in worker in the spec; a dispatched message in a later browser run (diagnostic-grade) | `app.config.spec.ts`, above |
| A notification booked on a device: the re-booked reminder, the recap nudge | the real sweep over stored rules with the plugin a spy; iOS's own answer in a later device run | `reminder.service.smoke.spec.ts`, above |
| Forced colours | a local lane over the focused button and the sidebar's links, which CI does not run | `npm run test:forced-colors`, above |
| What a screen reader speaks | nothing listens: names and descriptions are computed, announcements read off `LiveAnnouncer` | above |
| A real pointer: a hover fill, `:focus-visible` after a mouse press, focus while the file picker is open | `:hover` rules read from the stylesheet and measured; the focus hand-offs with dispatched presses; a later browser run | `painted-contrast.ts`, `import-wizard.component.spec.ts`, `file-dropzone.component.spec.ts`, above |
| A key the operating system sends | dispatched `KeyboardEvent`s, a held key's repeat among them; real keys where a later browser run can send them | above |
| Work with nothing for the emulator to read: the painted-contrast helpers, the test-main gate, the date specs' console, the opacity lexer | the specs and node gates that hold each | `painted-contrast.ts`, `npm run test-main:check`, `npm run opacity:check`, above |

## When you add another one

**A new server-side filter field?** Add it inside `buildTransactionWhere` and
run `npm run indexes:check` — it will print the entries the file now needs.
Regenerate the file — merging deploys it, and CI waits for the build, so the
console is only there to read if that step goes red. If the check passes
without new entries, the regex did not see your field; fix the extraction
before trusting the green.

**A new collection door, or a new predicate on an existing one?** Hand-built
emulator cases first — accept and deny both sides — and then one case through
the service that owns the write, with the payload the service really builds.
If the service's payload cannot satisfy the rule you wrote, the rule is wrong
in a way only that case will ever show.

**A new predicate on a storage path?** Decide which branch production takes
before writing the rule, because the emulator will tell you `create` whatever
the answer is. If the predicate should differ between a new object and an
overwrite, the `create` branch needs the `resource != null` exemption to stay
honest locally, the `update` branch needs a metadata case standing in for it,
and the real behaviour needs a written post-deploy check.

**A new correctness-bearing query anywhere else?** The emulator will serve it
unindexed. If it composes more than one equality filter with an order-by, it
either goes through `buildTransactionWhere`'s contract or it needs its own
hand-listed entry — and the entry is reviewed, not tested, so say so in a
comment next to the query.

**A new list under a household?** Declare it in `LEDGER_QUERY_SHAPES`, led
by `gen ==`, build the query from that shape, and add its composite; `npm run
ledger:check` then fails until the two agree. A query built beside the shapes
rather than from one is invisible to the check. **A new write path for
transactions?** The check fails until its file is on the script's `WRITERS`
list with the reason it writes, which is where its review asks whether a
shared row's copies follow it.

**A fixture for a door someone else's code feeds?** Find the producer on that
door's own path and copy the shape it returns, field by field, rather than
the shape the type permits. A fixture assembled from the type agrees with
code that agrees with it and says nothing about the code that does not.

**A guard against a stored value?** Work out what can actually be written
there before deciding where its proof lives. A shape no client write can
produce belongs in a unit fixture, with the nearest storable shape carrying
the emulator case. And if the bad value is the absence of a field the reads
order by, the guard has nothing to run against at all: write the gap down
rather than a test that cannot exist.

**A smoke case that must end Firestore?** Give it a client of its own: an
app under a name of its own with the emulators connected, never the
file's shared client, which the cases after it still need. Delete the app
in `afterEach`, since a terminated client takes no further call, and
delete what the case wrote over REST as the emulator's owner. A client
left online holds Chrome's connections to the emulator, six per origin, and
a case that waits on one says nothing for 30 s
([testing.md](testing.md#six-connections-to-the-emulator)).
