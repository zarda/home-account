# Testing: what each tier proves, and what a stubbed template does not

The suite has three tiers, and each one exists because the tier below it cannot
see something. This document is the part you need when adding a spec — mostly
when you are about to reach for `.overrideComponent`.

The rule this document was written for is recorded in
[ADR 0144](ADR/0144-a-blanked-template-is-paired-with-a-describe-that-renders-it.md).
Until that record, the stub-template convention existed only as three in-file comments,
which is why twenty-four components had been compiled with their template
replaced by a placeholder and rendered by nothing else.

## The three tiers

| Tier | Command | What it proves | What it cannot see |
|---|---|---|---|
| Unit | `npm run test:ci` | Class behaviour, signals, computeds, guards | Anything a template decides, and anything Firestore rules decide |
| Smoke | `npm run smoke` | The same services against the real emulators, including rules | Anything CI measures — `test:ci` **excludes** `*.smoke.spec.ts`, so smoke coverage never counts |
| Driven browser | `docs/e2e.md` | The app as shipped, signed in, at a real viewport — against production, or against the emulators where a journey needs several accounts | Nothing automatic; it is a written protocol, not a suite |

A file is in exactly one tier. A `*.smoke.spec.ts` needs the emulators and is
excluded from `test:ci`, so **a line covered only by a smoke spec reads as
uncovered in the coverage report**. That is a reporting fact, not a gap — but
it means a coverage target can never be met by writing smoke specs. A
`*.forced-colors.spec.ts` is a unit spec that needs a browser rendering
forced colours, so `test:ci`'s second `--exclude` leaves it out and
`npm run test:forced-colors` runs it, locally (*Forced colours, in a lane of
their own*, below). `npm run test:reduced-motion` is no tier of its own: it
runs the unit tier again, whole, on a page that asks for reduced motion,
locally too (*Reduced motion, in a lane of its own*, below).

A smoke spec imports the Firebase SDK through `@angular/fire`
(`@angular/fire/app`, `/auth`, `/firestore`, `/firestore/lite`, `/storage`),
never through the root `firebase/*` packages. `@angular/fire` carries its own
pinned Firebase major under its `node_modules`, and that copy is the one the
app runs (*Which SDK to read*, in
[emulator-blind-spots.md](emulator-blind-spots.md#a-loaded-smoke-run-can-stop-one-firestore-client)):
an app, Auth, Firestore or Storage instance built from the other copy does not
interoperate with the ones the services are handed, and cannot take the writes
they issue.

A smoke spec that seeds rows once, in `beforeAll`, writes them with the raw
SDK rather than through the app's services: the harness resets the TestBed
after every case, not once per suite, so `beforeAll` is no place to configure
one.

`firestore-rules.smoke.spec.ts` asserts, for every collection, both a refused
malformed write and an accepted well-formed one, the partial updates the
services send included: a validator too strict breaks the app, and one too
loose protects nothing. Rules are additive, so the catch-all under
`/users/{userId}` has cases of its own (*catch-all carve-out*), one per
validated collection, which fail if it ever grants a write that collection's
own block refuses.

## A spec that expects nothing fails

`src/test-main.ts` calls
`jasmine.getEnv().configure({ failSpecWithNoExpectations: true })`, and
`angular.json` names it as the test target's `main`. The builder loads a
test main as its `test_main` entry, after jasmine-core and before any spec
file, and karma-jasmine's start
merges its own configuration over it without naming the flag, so the flag
holds for every Karma run: `test:ci`, `test:dates`, the smoke runs and a run
narrowed with `--include`. A case that waits for something and expects
nothing fails with *Spec has no expectations*: a wait proves only that
something happened, not that it was the right thing, so a smoke case that
waits for an error expects its `code`, and one that waits for a navigation
expects where it went
([ADR 0187](ADR/0187-repeated-controls-name-their-item-the-upload-area-has-one-button-and-numbers-photos-among-photos-resting-text-is-a-token-sentences-end-in-the-readers-stop-and-a-spec-that-expects-nothing-fails.md)).

**The test main is a copy of the builder's test-bed init.** A named `main`
replaces the `angular:test-bed-init` module the builder otherwise generates,
in `node_modules/@angular/build/src/builders/karma/application_builder.js`,
and the file's overview names that file. So `test-main.ts` provides
`provideZoneChangeDetection()` through a `TestModule`, the arm the builder
takes while `zone.js` is in the test polyfills, and calls
`getTestBed().initTestEnvironment([BrowserTestingModule, TestModule],
platformBrowserTesting(), …)` with `errorOnUnknownElements` and
`errorOnUnknownProperties` as `true` and no `teardown`. The builder's
`import '@angular/localize/init'` is left out, since the test polyfills load
it. Beside the init it holds two statements of its own: the jasmine
configuration, standing before the init, and
`import './app/core/services/testing/page-guard'`, which registers the page
guard's hooks (*The page guard*, below). The copy is the only first-party
code that runs after jasmine in every run, so the guard can be registered
nowhere else. `src/app/core/services/testing/harness.spec.ts` pins what the copy
passes: the flag reads back as `true`, a template that uses an element
nothing imports throws as the component is created, a binding to a property
its element does not have throws at the first change detection, and change
detection runs in a real `NgZone`.

**A gate holds the copy to the builder's init.** `npm run test-main:check`
(`scripts/check-test-main.mjs`) reads the builder's `contents` array out of
`application_builder.js` with TypeScript's parser, evaluates it for this
project's two arms (`zone.js` in the test polyfills, `@angular/localize`
installed), and compares every top-level statement with the copy's, in
order. Comments, trailing commas, layout, quote style and the order of an
import's named imports do not count. A statement is compared as the leaves
of its parse tree, so each part of a template literal and each regular
expression is one token: a `//` after a substitution or inside a pattern
hides nothing. Three differences are allowed: one
`jasmine.getEnv().configure(...)` statement, the copy's reason to exist,
standing before the test-bed init (one after it is an order failure); one
side-effect import of the page guard, which the copy must hold, since every
spec stays green without it (a copy that leaves it out fails with the kind
`guard`); and the missing `import '@angular/localize/init'`, only while the
test polyfills load it. A second guard import, or a side-effect import of
any other module, is a difference like any other. Anything else an upgrade
adds to or takes from the builder's init is a drift failure that lists both
sides; carry it over into the copy. A builder whose init the script can no
longer find or read, or whose arms it works out another way, is a shape
failure: fix the extraction in the script before trusting the check. Its
`--self-test`, 43 cases, runs first (*fails a copy without the page guard
import*, *fails a copy whose jasmine configuration stands after the
test-bed init* among them), and CI runs both after the firebase-tools check
([ADR 0195](ADR/0195-a-gate-holds-the-test-main-to-the-builders-init-specs-stay-out-of-the-stylesheet-a-lone-date-run-is-silent-and-the-opacity-gate-reads-a-url-in-a-comment-as-a-comment.md),
[ADR 0205](ADR/0205-a-page-guard-puts-the-page-back-between-specs-tailwinds-layer-is-held-to-a-record-the-date-run-fails-on-a-warning-the-stylesheet-gates-step-over-an-unquoted-url-and-an-axe-pass-that-skipped-a-rule-is-refused.md)).
`tsconfig.app.json` excludes the file, which uses jasmine's global, and the
test options' `codeCoverageExclude` leaves it out of coverage, so the report
keeps its root and its denominator (*Coverage, and the one named
exemption*).

## More than one account at once

Anything shared between accounts — the household is the first — needs two or
three signed in at the same time, and each tier has its own shape for that.

- **Rules: three named apps.** A rules smoke case that needs an owner, a
  member and an outsider signs each into its own `initializeApp(…, name)`
  against the Auth emulator, the shape `feedback.service.smoke.spec.ts` uses.
  The single app the older rules cases share signs its anonymous stranger out,
  and an anonymous user cannot sign back in, so it cannot hold three at once.
  The three clients in `firestore-rules.smoke.spec.ts`'s household matrix use
  **Firestore Lite** (`@angular/fire/firestore/lite`): a full client keeps a
  listen and a write stream open, Chrome allows six connections per host, and
  three full clients leave the admin REST calls waiting tens of seconds for a
  free one. The rules judge a Lite request exactly as they judge a full
  client's. Every case starts from fresh household ids, because specs run in
  random order, so nothing an earlier case left, index entries included, is
  in the way.
- **Services: two full stacks.** A service smoke spec builds the second
  account's services in a child `EnvironmentInjector`, as
  `transaction-receipts.smoke.spec.ts` does. Two full clients is the most one
  file holds, for the same connection reason. The household plans and ledger
  smokes (`household-plans.service.smoke.spec.ts`,
  `household-ledger.service.smoke.spec.ts`) run two stacks, one member
  viewing in dollars and the other in euros, and each shares rows through
  `TransactionService`'s own write path before reading the household's
  figures; both run in the zoned `smoke:dates` pass too.
  `ledger-share.smoke.spec.ts` needs a third client, a stale second device
  of the owner's, so it keeps one full client (the owner's real service) and
  makes the peer and that device Lite clients.
- **A session that changes hands: one client of the case's own.**
  `offline-queue-processor.service.smoke.spec.ts`, under *a second account
  signing in while a receipt is being read*, signs a second account in on
  the Auth emulator while a stand-in provider is answering, so the rules
  would take that account's writes. The case runs on a client of its own,
  put in place of the suite's for the services it builds, and `afterEach`
  hands the suite's back and deletes the case's. It holds that no row and
  no photo is written under the account that signed in, that no notice is
  raised and that the receipt stays pending for its owner
  ([ADR 0301](ADR/0301-a-held-queue-button-is-described-by-its-card-and-the-drain-asks-whose-receipt-it-was-before-it-writes.md)).
- **A refusal from a client that has shut down, beside one that runs.**
  `profile-settings.component.smoke.spec.ts` stands on
  `AuthService.writeUserFields`, the seam every profile write goes
  through: while the case says so, a write is sent to a second client of
  the case's own that it has terminated, and the SDK's own refusal comes
  back; otherwise the write is the service's own, on the client that runs.
  Two more cases there need no second client. One has the emulator's rules
  refuse the save: the profile is patched past the rules with a `photoURL`
  that is no string, which `userOptionalsValid` holds every later update
  to, so the pick's write comes back `permission-denied` from the server,
  and the case reads the code off the seam. The other fails the Japanese
  catalog's request through `HttpTestingController` and reads that the
  seam was never called.
  Its one case sends three picks that way, lands a save, and reads *Theme*,
  *Language* and *Reduce motion* against their services. Both clients are
  deleted in `afterEach`, and each catalog the page asks for is answered
  with one of a single entry, since Karma serves none
  ([ADR 0300](ADR/0300-a-settings-control-shows-the-look-the-page-has.md)).
- **No household smoke case goes offline with a write queued.** A full client
  that disables its network with a write queued stalls every other client's
  emulator traffic for tens of seconds, and the whole run with it. One case
  goes offline with nothing queued:
  `household-plans.service.smoke.spec.ts`'s cached-household case takes both
  clients offline while the pages open, and writes only once they are back.
  It needs offline because only then can a page answer from nothing but its
  cache (below). That a copy's commit is
  issued behind its row's is pinned from the mock's call-order log in
  `ledger-share.service.spec.ts` and `transaction.service.spec.ts` ('issue,
  then follow, then await'); that the commits then land in that order after
  an offline stretch rests on the SDK's persistent mutation queue, which no
  suite or journey proves. The driven journey 71 checks only which path the
  app takes offline and what it says: the pane cannot take Firestore itself
  offline, so nothing queues there.
- **The browser: the emulator serve.** `npm run start:emulators` serves the
  app's committed `emulators` configuration on port 4300 against the local
  emulators, and `node docs/ui-audit/tools/seed-household.mjs <file outside the
  repo>` seeds three accounts in two households and writes their three
  session records. The seeders take opt-in flags, each writing nothing
  without it, so the figures the journeys pin on the plain seed stand:
  `--rules-ahead`, on `seed.mjs` and `seed-household.mjs`, dates the four
  recurring rules after today, where the plain seed's first `/dashboard`
  posts every month since August 2026; and `seed-audit.mjs`'s five, the
  newest `--two-countries`, four purchases in two countries for Reports' By
  Country ([the tools' README](ui-audit/tools/README.md)). The driven journeys that need them are [e2e.md](e2e.md)'s
  68 to 77, 79 and 80; 58 to 66 drove the design of ADRs 0152 to 0156 (PRs
  #462 and #463) and are superseded
  ([ADR 0155](ADR/0155-journeys-that-need-two-accounts-run-against-the-emulators.md)).

Two household proofs sit outside all three tiers. **The functions**: `npm run
smoke` starts only the auth, storage and firestore emulators, so the invite
callable and the two cleanup triggers, `onHouseholdMemberDeleted` and
`onHouseholdDissolved`, never run in it. Their pure planners, their handlers,
their Admin SDK dependencies and the mapping from a delete event to the
cleanup's input are pinned over fakes by `npm --prefix functions test`
(`tsc`, then `node --test` over `functions/lib/*.test.js`), the first step
in CI. The workspace has a `package.json` and a lockfile of its own, and
the root's `npm ci` installs nothing there: in a fresh checkout or
worktree run `npm --prefix functions ci` first, as CI does in the same
step, or `tsc` stops on every module it cannot find and the tests never
start (#710). `index-wiring.test.ts` there loads `index.ts` itself, which reaches
no network at load, and reads each trigger's endpoint as the Firebase CLI
deploys it: the delete event type, the exact document path and
`retry: true`, on which the handler's "rethrown, so delivered again"
depends. Its type assertions make `tsc` refuse either trigger handing its
event to the other's mapper. `household-client-mirrors.test.ts` reads the
app's source and fails when a constant or query shape the two sides share
drifts. The receipt triggers' Admin SDK dependencies run over a
`FakeBucket` in `receipt-reconcile-admin-deps.test.ts`: an in-memory bucket
that answers as the storage client does, a missing object with 404 and a
delete whose `ifGenerationMatch` names another generation with 412, and
records each request with its options, which the handler's own fakes never
see. The receipt quota's recount takes no deps: it calls the Admin SDK from
its own body. `index-recount.test.ts` runs it anyway, by putting stand-ins
in place of `getStorage`, `getFirestore` and `getRemoteConfig` on their
module objects for the length of a case and handing each trigger an object
event ([emulator-blind-spots.md](emulator-blind-spots.md#the-receipt-triggers-the-smoke-run-never-starts-557)).
The real functions run only in the driven journeys: 74 to 76 on the
emulators, and 78 on production after the merge. **The ledger contract**:
the facts the copy and the household's plans state twice — their fields in
the models and in the rules, each household query shape and its composite,
the files that write transactions, the share-key cap, the snapshot's and
the plans' bounds, the plans' currency pattern against the one the app
tests with, and the copy fields `copyFaithful` holds equal to the row's —
are compared by `npm run ledger:check`, a script with a `--self-test`
rather than a spec, because the emulator enforces no composite and nothing
at run time compares the pairs
([emulator-blind-spots.md](emulator-blind-spots.md)).

## The emulator's lock wait, and the ticker

The Firestore emulator closes a commit its rules refuse without waking the
commits queued on that commit's locks. They wait for the next lock request
from anyone, or for the emulator's 2 s lock wait to run out, after which a
rules lookup fails and the commit is refused. Chrome makes such refused
commits by itself, re-sending a commit whose connection closed while the
emulator still runs the first copy, so a smoke case could fail on a commit
the rules admit ([emulator-blind-spots.md](emulator-blind-spots.md#a-commit-refused-after-the-emulators-2-s-lock-wait-492), #492).

- **What the ticker does.** `npm run smoke` and `npm run smoke:dates` run their
  tests through `scripts/emulator-ticker.mjs`. While the tests run, it writes
  `_emulatorTicker/tick` as the emulator's owner every `EMULATOR_TICK_MS`
  (200 by default). That is the other lock request, so a stranded commit
  waits one interval at most.
- **Turning it off.** `EMULATOR_TICK_MS=0` runs the tests without the ticker.
  `household-plans.service.smoke.spec.ts`'s refused-commit case then fails
  every time, which is how the ticker is known to work.
- **The self-test.** Both scripts run `node scripts/emulator-ticker.mjs
  --self-test` first.
- **What a case may rely on.** Only the waking. The ticker's document is the
  only one in its collection and nothing reads it, so a case must not list
  root collections or count every document in the project.
- **Making commits overlap on purpose.** A case that wants two commits on the
  emulator at once must send them from two clients. One client's SDK sends
  its transactions' commits one after another (they share its async queue),
  so two `commitOnline` calls from one stack never meet on the server.

## Six connections to the emulator

Chrome pools at most six HTTP/1.1 connections per origin (host and port).
An online Firestore client in the Karma page holds a hanging request to
`127.0.0.1:8080` for each open stream: a listen stream while it has
listeners, and a write stream after a write, which the SDK closes after 60 s
idle. Clients a spec file keeps online add up, and a write from another
client then waits for a connection to free. A probe measured one client's
profile write against N other online clients, each with one listener and
one completed write: 180, 23 and 26 ms for N = 0, 1 and 2, and still pending
after 8 s for N = 3. Auth (9099), storage (9199) and Karma (9876) are other
origins, with pools of their own.

- **What it looks like.** No failure line. Karma reports
  *Disconnected, because no message in 30000 ms*, because the case that waits
  says nothing for 30 s. The three runs seen stopping this way all stopped
  at the same case, and two of six full runs before the fix did.
- **Finding the case.** A reporter added for one run (`jasmine.getEnv()
  .addReporter` with `specStarted`) logs each case as it starts; the last one
  logged before the disconnect is the case that waited.
- **What was measured, and what was not.** In
  `degraded-profile-lock.smoke.spec.ts` the stall came in the full run only,
  never with the file alone, with two recovered dashboard sessions and the
  seeder online: fewer clients than stalled the probe, but busier ones, and
  whatever else the full run held open was not measured. Deleting each
  case's client as the case ends stopped it: three full runs since, all
  green.
- **The rule.** A case that brings its own client online deletes it in
  `afterEach`. Deleting every app in `afterAll` keeps each case's client
  online through every later case
  ([ADR 0184](ADR/0184-the-lock-fails-closed-while-the-profile-is-unknown.md)).
- **A second network toggle on a file's shared client.**
  `firestore.service.smoke.spec.ts` keeps one client for the file and
  switches its network off and on in one case. A second case that did the
  same on that client stalled `household-ledger.service.smoke.spec.ts`, two
  files on, every time: its owner's second write waited 45 s, with the
  file's app long deleted, and the full run was green again with that one
  case skipped. Which requests stayed open was not established. The case,
  the cache-then-server one for `subscribeToCollectionAnswers`, now signs
  in a client of its own and deletes it as it ends
  ([ADR 0309](ADR/0309-the-stale-mark-clears-on-the-servers-answer-the-alerts-sentences-are-joined-and-the-cards-wait-for-a-first-read.md)).

## A page opens first on the household its cache remembers

Each account's client is made once per spec file, so its cache outlives a
case. `forgetMemberships` deletes the previous case's index entries on the
server, over REST and behind the client, and leaves those memberships live.
- **What a connecting page sees first.** When a page connects in the next
  case, `HouseholdService`'s index listener first answers from that cache. It
  lists only the earlier household, and the service falls back to it
  (`selectedHouseholdId`, earliest joined live) with that household's cached
  members and plans, until the server lists the new one.
- **Why a wait must name the household.** A wait on status, members and
  `plans.loading()` alone passes inside that window. A case that then writes
  through the plans writes into the earlier household: one soak round wrote
  a goal and thirteen contributions there, and the case's REST read of the
  household it formed found none (#492).
- **The fix.** The household specs' `openOn` waits for
  `household()?.id === householdId` on both stacks.
- **Its pin.** A case holds the window open offline and checks where the next
  goal lands.
- **Not in production.** There an index entry is deleted only once its
  membership has ended, so the rules refuse a stale household's writes.

## The route table, on the emulators

`routes-arrival.smoke.spec.ts` drives the real route table, `provideRouter(routes)`
with `provideAppRouting()`, through `RouterTestingHarness`, each case on an
anonymous account and a client of its own that `afterEach` deletes, as
`page-states.smoke.spec.ts` does. It holds what [routes.md](routes.md)
describes ([ADR 0218](ADR/0218-the-sign-in-guard-runs-on-every-page-change-inside-the-shell.md)
to [ADR 0220](ADR/0220-a-link-to-a-section-names-it-with-section-and-the-page-brings-it-into-view-and-hands-it-focus.md)):

- **The guard**, on the real `AuthService`: signed in with a stored profile,
  the case opens `/dashboard`, waits for the month's snapshots to finish
  writing, signs out (the router stays on `/dashboard`, since `signOut()`
  moves nobody), moves to `/budgets`, and finds `/login` with no Budgets
  drawn.
- **Titles and arrival**, on the real `TranslationService` and the real
  `AuthService`, the catalogs served through `HttpTestingController` and
  `AnnouncerService.announce` spied through, in three cases, one a language,
  made from one table (`WALK_LOCALES`), so none runs long enough without
  reporting to near Karma's no-activity limit. Each walk starts signed out on `/login`, which is titled *Sign in · Home Account* and, as the app's first
  page, announced by nothing. It signs in through the sign-in page's own
  button, with only Google's popup, which cannot open under Karma, stood in
  for by a custom-token sign-in of the same account (`emulatorCustomToken`),
  so the dashboard it lands on is an arrival too. Each arrival finds one
  `h1.page-title`, focused, whose first span is the route key's words,
  `document.title` reading *<that span> · <app's name>*, and the name
  announced politely and queued, counted once the announcer has been quiet
  for longer than its own delay and gap, so a second saying a turn later is
  caught, with focus still on the heading then. The English case walks the
  twelve shell pages in English. The Japanese case and the Traditional
  Chinese case each switch to their language on the dashboard they signed
  in to, which moves the dashboard's title and heading with no navigation,
  and walk the twelve in that language, the dashboard last
  ([ADR 0255](ADR/0255-an-arrival-waits-for-a-dialog-that-is-closing-and-a-late-landing-yields-to-the-reader.md)).
- **A move a closing dialog started**, the one case that runs with
  Material's motion on (`configure(client, { motion: true })`, which leaves
  `provideNoMotion()` out): with motion off the dialog is gone before the
  page arrives, and the case would pass without the fix. It stores one
  saved answer, opens Smart Search from the header's button once the
  dialog's entrance has ended, and presses *See all*; the dialog is then
  `CLOSING` and still drawn. It ends on `/search-history` with the dialog
  gone, focus on the page's `h1` and not on the dialog's opener, and the
  page's name announced once, counted once the announcer is quiet
  (ADR 0255).
- **A typed AI key**, on `/ai` with the English catalog served: a key typed
  into the Gemini card's field is written to the account's
  `users/<uid>/secrets/providers` and one notice, *Gemini API key saved*,
  stands in the page; the card's remove button, read by its name, deletes
  the field from that document and one notice, *Gemini API key removed*,
  stands in its place, with no failure notice raised
  ([ADR 0257](ADR/0257-a-typed-ai-key-says-when-it-is-saved-or-removed-and-a-notices-clock-starts-when-it-opens.md)).
- **A sign-out on `/household`**, on the real `AuthService`: the page is
  opened for a signed-in account in no household, the account signs out,
  and the case reads that no ending of the memberships listener read as a
  failed read, that `stillSignedInAs` never answered yes once the account
  had gone, and, by a `MutationObserver` over the page, that *Your
  households couldn't be loaded.* was not drawn at any moment. In the runs
  made the listener heard no ending at all, the service's account effect
  having closed it first, so the case holds that a real sign-out draws no
  notice and not the session's question; the unit cases of
  `household.service.spec.ts` hold that. `failed-reads.smoke.spec.ts`
  holds the other half on the emulators, the rules' own
  `permission-denied` reaching the page as the notice
  ([ADR 0269](ADR/0269-a-memberships-read-refused-while-signed-in-is-unavailable.md)).
- **A followed `?panel=`**, on `/settings`: *opens the panel each address
  names as /settings moves from ?panel=categories to ?panel=dashboard under
  the open page, and Back opens a Categories the reader had closed*. The
  router makes the move, and Back is the test bed's location. A followed
  change leaves the other panel as the reader has it, so the case closes
  *Categories* by hand first: still open, it would pass with nothing
  followed. The page is the same element throughout, so no new arrival set
  the panels. That *Preferences* closes, and where focus goes, are
  `settings.component.spec.ts`'s
  ([ADR 0298](ADR/0298-three-small-holds.md)).
- **Section links**, one case for each data hub row that names a section:
  the row's link is focused and clicked on `/data`, the address carries its
  `?section=`, the target ends up focused, and its top lies below the
  header's bottom and above the scroll container's; Back returns to `/data`.
- **A first transaction and a first budget** on a new account: focus ends on
  the menu button of the row that holds the description typed, and on the
  new budget card's.
- **A doubted type in the add form**, with the English catalog served: the
  form is opened from the dashboard's empty state, as the first transaction's
  is, and filled by a scan that spies answer, income with its type doubted.
  The scan is started on the dialog's instance, with no scan engine
  configured. Keyboard focus on the checked segment, given by the CDK's
  `FocusMonitor`, opens the hidden flag's sentence in the catalog's words,
  with no description added to the segment, and Escape closes the sentence,
  is spent on it, and leaves the form open with focus where it was and the
  flag still standing. The case does not read where the sentence stands:
  *stands inside the form's scroll area with room above it left unused*, in
  `transaction-form.component.spec.ts`, holds that
  ([ADR 0288](ADR/0288-a-control-opens-its-hidden-flags-sentence-when-the-keyboard-reaches-it.md)).
- **The phone header**, at a phone's breakpoint, on `/data`: a scroll takes
  the header off screen, laid out under a class of its own; keyboard focus
  on each of its three tooltipped buttons brings it back with the page
  still scrolled; and that button's tooltip opens below it only once the
  header rests, the button answering a hit test at its centre
  ([ADR 0243](ADR/0243-the-phone-headers-off-screen-class-is-its-own-and-its-tooltips-wait-for-it-to-come-to-rest.md)).
- **A new page's top**, from a dashboard scrolled to its end to
  `/import/file`: the content's scroller and the document both at 0 once
  the page has rendered. In Chrome the arrival's focus on the heading
  scrolls the heading into view by itself, so the scroller would end at 0
  with no reset at all; the case spies `HTMLElement.prototype.focus` to
  pass `preventScroll: true`, and so sees the header's reset. It does not
  tell the reset at `NavigationEnd` from the one after the render, the
  document's half was not seen to fail, and the two skips, a claimed
  landing and a reader's own scroll, by wheel, touch or a scrolling key,
  are held by `header.component.spec.ts` alone.
- **The phone drawer**, at a phone's breakpoint: opened on `/import/file`
  it marks no item as the current page and rests focus on the `nav`; on
  `/transactions` focus is on that page's link
  ([ADR 0263](ADR/0263-in-the-ios-web-view-a-dialog-follows-the-visual-viewport-a-new-page-opens-at-its-top-and-the-drawers-first-focus-is-the-current-page.md)).

*View*'s move on the transactions page is proved beside that page's other
emulator cases, in `transaction-overflow.smoke.spec.ts`. Two make the move
as View makes it, the id merged into the address in place of the entry.
*Shows a row the type filter hides when View moves to it on the page: the
filters cleared, the row listed, one notice that says so and one edit
form* seeds its row a day down the list and reads that it stands inside
the scroller afterwards. Two save the row's own form (`saveAndPressView`)
and press View on the notice that raises: *leaves the transactions page
for the dashboard before it on one Back after the form's own View, pressed
on the notice of its save, opened its one form*, which reads the options
the router was given, and *shows a row its own save renamed out of the
search in force when View is pressed on that save's notice*, whose row is
seeded under a category the search does not answer to, since the search
reads a row's category too
([ADR 0310](ADR/0310-view-waits-for-the-window-jumps-with-no-filter-looks-again-after-its-jump-and-a-parked-landing-outlives-the-panels-timers.md)).
The other makes the move with no
filter set, onto a row outside the month the page opens on: *shows a row
dated two months back when View moves to it under the month the page opens
on: the row listed, one notice that says all dates are shown, not that
filters were cleared, and one edit form*
([ADR 0271](ADR/0271-view-says-the-dates-were-widened-when-only-dates-were-set.md)).
TestBed's location is a mock, so
the browser's own history length is not read here
([ADR 0258](ADR/0258-view-reaches-its-row-through-the-filters-in-one-history-entry-and-one-form.md)).

A second hand-off to the import wizard is proved beside the wizard's other
emulator cases, in `import-wizard.smoke.spec.ts`: *a second camera hand-off
to the wizard already open ends with both receipts' rows on the review and
one notice*. The harness's location never writes the real history, so the
first hand-off is seeded with `history.replaceState` before
`navigateByUrl`; the second is a real `router.navigate` with
`onSameUrlNavigation: 'reload'` and state, as the camera makes it. On the
wizard as it was the case failed with *the review never held 2 rows: it
holds 1*
([ADR 0262](ADR/0262-a-result-handed-to-a-wizard-already-open-joins-its-review.md)).

The end of a hand-off at the wizard's own run, and the trigger a hand-off
must carry, are held by `import-wizard.component.spec.ts`: under *a scan
handed to the wizard already open*, the five
cases of *once the wizard reads files of its own after a hand-off*, and
for `popstate` and `hashchange` each *takes no result from a navigation
the browser began (…) into the review it holds, then or after a confirm*
and *queues no result from a navigation the browser began (…) while a run
reads, and joins none once it ends*; and under *the processing step as
the user sees it*, with the real template, *moves to the processing step
on Process after a hand-off, and is a linear stepper again from that
render*. Two readings there are guards that held before the change: that
the selected step is 1 after the press, and *takes the result of a
navigation the app began (imperative), once*. The router is a double
whose navigation names its trigger, so a true Back between two entries of
the page is read only in a browser, by journey 207 of [e2e.md](e2e.md).
On the emulators `import-wizard.smoke.spec.ts` holds the run alone: *a CSV
the wizard reads itself after a camera hand-off confirms under the CSV's
name and size, with the hand-off's row left out of the ledger and the
record*.
The trigger has no emulator case
([ADR 0272](ADR/0272-the-wizards-own-run-ends-a-hand-off-and-only-an-imperative-navigation-hands-one-over.md)).

What the history entry is given back, and scans kept together, are held
in the same describe of `import-wizard.component.spec.ts`. *an import
that never started, over rows the wizard read itself and a scan that
joined them* has three cases: *gives the history entry back the scan
alone, under the door that handed it over*, *keeps the whole review on
the step, and a second Import writes every row with the scan's photo*
and *a reload of that entry opens on the scan's rows only*. *scans that
arrive where the history entry may not hold the whole review* has seven,
*keeps two scans joined in turn over a CSV together, under the first
one's door, and a third with them*, *keeps two scans joined in turn
after a partial import together, and no row of the round that reached
the record* and *flags and unticks, in what it keeps, a receipt scanned
twice over a CSV* among them. Beside the two stands *puts a first
hand-off back on the second Import that never starts, when the browser
refused the first putting back*. The spec's `handOver` now writes the
in-memory entry as the router does for a navigation to the address
already shown, replacing its state: without that no case can tell a
value the wizard holds in memory from one it reads back from the entry.
On the emulators `import-wizard.smoke.spec.ts` adds *an import a shut
client never starts, after a scan joined the rows of a CSV, gives the
entry back the scan alone, and a wizard built on that entry offers no CSV
row*. It has a Firebase app of its own whose Firestore it terminates, so
the real service answers `IMPORT_NOT_STARTED`; it does not show the
router replacing the entry
([ADR 0274](ADR/0274-an-import-that-never-started-gives-the-entry-back-what-it-held-and-scans-over-the-wizards-own-rows-are-kept-together.md)).

Four more cases there read what a scan or a share brings to the review.
*an on-device scan of a refund slip whose total stands in accounting
parentheses, a space after its sign, reaches the review card as income, with
its type flagged and its amount not* and *an on-device scan whose date is
printed before a time of hours and minutes reaches the review card on the
day printed, 15 January 2026* carry two readings of the text parser through
to the card
([ADR 0286](ADR/0286-accounting-parentheses-take-a-sign-one-space-from-the-figure-and-a-colon-parts-no-date.md)).
*a doubted date, a currency not read and a doubted type each open their
sentence when the keyboard reaches their control on the review, and Escape
and leaving close it* walks the card's three hidden flags, and reads that
Escape leaves focus on the control and opens nothing (ADR 0288). *takes the
reason off a doubted amount the reviewer retypes, writes the typed figure
with no mark of the doubt, and records two photos by a name and a count*
reads the amount's flag from its button's name, retypes the amount, and
reads the stored import record's `fileName` and `imageCount` through the
rules
([ADR 0311](ADR/0311-two-alike-are-told-apart-by-name-a-flag-and-a-dot-speak-through-their-button-a-photo-moves-by-one-menu-at-both-doors-and-a-record-counts-its-images.md)).
*says once
that shared files were lost when the sign-in navigation replaces the arrival
that says so, held at its guard until the stash's count has answered, and
still lists the earlier share* runs on a route of its own, whose guard holds
the arrival until the sign-in navigation has been issued, and lets the
stash's count answer only once the arrival stands at that guard. On the
guardless route the other share cases use the arrival lands first, and the
case would pass without the flag being carried. It makes the order of a cold
load certain, so it shows that order and never the race itself
([ADR 0289](ADR/0289-a-lost-shares-flag-outlives-the-sign-in-navigation.md)).

**Chrome drops a `history.replaceState` past the 200th in ten seconds,
without a word.** No error is thrown and `history.state` keeps the last
write that landed. A count made while the cases were written read 209
writes in about three seconds in the wizard's spec, five of them dropped,
and whichever cases read the history last failed on another case's entry.
The describe *a scan handed to the
wizard already open* therefore holds the entry in memory: its
`beforeEach` spies `history.replaceState`, keeping a `structuredClone` of
each write as the browser clones one, and answers `history.state` from
it. The browser's own entry is still read and written under *a review
handed over in history*. A new case in that file that writes the history
outside the stood-in describe counts against the 200, and a failure that
moves with the run's order is the sign of it.
Two touch-span cases stand on the emulators too, the goal checklist's in
`app.smoke.spec.ts` and each saved answer's pin and delete in
`search-answer-history.component.smoke.spec.ts`
([ADR 0260](ADR/0260-the-target-probes-read-an-after-by-its-margins-and-five-surfaces-touch-spans-no-longer-overlap.md)).
A transaction row's scrolling strip at 24px and a quick range's button at
40px stand on the emulators too, in `app.smoke.spec.ts`: *stands every quick
range's button 40px wide or more and a recent row's scrolling strip 24px
tall or more on the dashboard held to a 375px window's 343px column, its
phone rules laid on and its words English*, beside the
unit cases of `transaction-row.component.spec.ts` and
`period-selector.overflow.spec.ts`
([ADR 0273](ADR/0273-a-rows-scrolling-strip-stands-24px-and-every-date-range-toggle-40px-wide-the-colour-gate-reads-a-ring-and-a-files-own-variable.md)).
A row's tap square stands there as well: *opens a recent row from a tap
at each corner of the 40px square round its 24px button, on the dashboard
held to a 375px window's 343px column*, beside the five unit cases of
*TransactionRowComponent's tap square* in
`transaction-row.component.spec.ts` and the four of *on a transaction
row, whose host takes the press its button's 24px line does not* in
`audit-probes.spec.ts`, which hold P3 and P4 to reading a row's button by
its row. The same file holds P3 and P4 to the part of a control its
scroller shows, to a control a clip that does not scroll cuts off as a
failure, to a fixed or absolute control cut only by what contains it and
to a fixed bar as a layer of its own (*over what a press can reach*, 28
cases), and P1 and P2 to leaving a row's drawer of swipe actions out
(*over a row with its swipe actions put away*, six)
([ADR 0317](ADR/0317-the-audit-probes-read-a-control-by-the-part-its-scroller-shows-a-fixed-bar-as-a-layer-and-a-row-without-its-swipe-drawer.md),
[ADR 0276](ADR/0276-a-transaction-row-is-the-pointers-target-and-p3-reads-its-button-by-the-row.md)).

The other cases use `MockAuthService` with onboarding complete, and the
ones on the real service store a profile with onboarding complete, so the
welcome never opens; every case provides a `PAGE_RELOAD` spy. Its
`waitFor` calls `harness.detectChanges()` and `TestBed.tick()` on each poll,
so the render hooks behind `focusWhenRendered` run. `afterEach` puts back
`<html lang>` and `document.title`, which the title strategy writes.

Three things the harness does that a page in a browser does not need:

- **Back needs the router to listen.** `Location.back()` moves nothing under
  TestBed until `router.setUpLocationChangeListener()` has run, which the
  app's bootstrap does and TestBed, booting no app, does not. The section
  cases call it before Back.
- **A synthetic click moves no focus.** A case that presses a button whose
  dialog will give focus back must focus the button first, or the dialog
  hands focus to whatever held it, the arrival's heading, and nothing
  counts as dropped. The first-add case focuses each empty state's button
  before its `click()`.
- **Geometry is real under Karma** (*Karma's frame is 413 px tall*, below):
  the container shows 64 to 413px, and with `scrollIntoView` removed four of
  the six targets sat 880 to 2026px down. The providers heading and the
  search field stand near the top of their pages, so for those two the
  check holds only that they are in view, not that anything scrolled.

Each case was seen to fail with the code it holds taken out: the guard's
`canActivateChild`, the arrival, `landOnSection`, the new row's hand-off,
the first budget's and `openSearch`. On the base commit the file does not
build, since `provideAppRouting` does not exist there.

`app.smoke.spec.ts`'s `expectScreenName` reads `page_title` too: for every
URL its walk visits, `pageFields` on the router's path must give the English
catalog words of the title key on the route the router stands on, the
leaf's or its nearest titled ancestor's, so `/household/<id>` reads
`household.title`. A route added or renamed without its row in
`PAGE_TITLES` reports `HomeAccount` and fails there.

## The receipt parser is measured as well as pinned

`receipt-text-parser.spec.ts` pins the readings someone wrote down, and
`receipt-text-parser.battery.spec.ts` records every reading of the receipt
battery and the lists of rows read silently. Neither says what a change does
to a receipt nobody wrote down. `scripts/measure-receipt-parser.mjs` does
([ADR 0188](ADR/0188-a-total-is-read-by-where-its-figures-are-printed-under-a-discount-past-round-cash-and-beside-an-unmarked-change-and-the-parser-is-measured-by-a-harness-that-is-kept.md),
[ADR 0189](ADR/0189-a-price-is-no-part-of-a-date-a-total-with-no-currency-mark-is-read-on-a-sum-a-reading-past-an-aside-asks-its-type-and-a-receipt-that-prints-a-code-and-no-sign-disputes-the-model.md),
[ADR 0285](ADR/0285-the-parsers-harness-grades-with-the-device-lanes-own-module-and-one-mixed-set-is-pinned.md)):
it generates seeded receipts, a hundred and one classes built for the rules that
have gone wrong before, six mixed sets of 40,000 and one fixed set of
40,000, and reads each on two versions of the parser, joined and split.
Nineteen of the classes print a date the class knows, or none, and are judged on
the date as well.

```bash
TZ=America/New_York node scripts/measure-receipt-parser.mjs --base origin/main
TZ=America/New_York node scripts/measure-receipt-parser.mjs --base origin/main --day-first
TZ=Asia/Tokyo node scripts/measure-receipt-parser.mjs --base origin/main
TZ=Asia/Tokyo node scripts/measure-receipt-parser.mjs --base origin/main --day-first
```

`--base` is the version to compare against, `HEAD` by default; the other side
is the working tree. The first line names both by commit, and says
`, modified` after the tree's where `git status --porcelain` prints anything,
an untracked file included: a run made for a record is made on a clean tree,
with its output written outside the repository. The run prints, per class and
layout, the receipts read silently before and after, those newly silent and
how many of them read right before (the rest were wrong already and only lost
a flag), the right readings newly flagged, right readings gone wrong and
wrong ones gone right, the model lane's wrong answers kept and right answers
flagged, the purchases whose type is newly asked about, and, where the class
knows its date, the dates read right, lost, and newly read wrong at or over
the bar.

A receipt reads silently where a wrong amount is graded at or over the review
bar, a refund is read as a purchase graded 0, or a purchase is read as a
credit graded 0.5 or more. The last line sums the newly silent over every
row, the fixed set's among them, and carries the exit code. It goes to stdout
whatever the code:

| Last line | Exit code |
|---|---|
| `No receipt newly reads silently.` | 0 |
| `N receipt(s) newly read silently, none of them right before.` | 1 |
| `N receipt(s) newly read silently, M of them right before.` | 1 |

A receipt that read right before and newly reads silently is what no parser
change is kept with. One that was wrong and flagged before has lost its flag,
and a record may accept it by class, layout and count. The other columns are
costs for the record that changes the parser to state.

**A rule passes only against what the classes print.** Three marks read as a
refund's passed four runs each while no class printed a purchase with the same
mark. With those purchases added, the same rules turned 88,180 right readings
silent in one run. Narrowed until a run found none, they were tried on receipts
the classes still did not print, a balance, a regular price, a card line or a
discount beside such a mark, and with fifteen classes of those the run found
39,060. Narrowed again until a run found none, they were tried a third time, on
sums the classes did not print, a total and its saving, an old balance and a new
one, cash printed twice, and with eleven classes of those the run found 43,425.
Two of the rules were then cut to what no sum decides, one was taken out, and it
finds none
([ADR 0324](ADR/0324-a-refund-mark-that-purchases-print-too-asks-about-the-type-and-digits-grouped-inside-accounting-parentheses-read-whole.md)).
So a rule that reads a new print starts with its victims: a class for the receipt
it is for, one for each receipt that prints the same and means something else,
and one for each figure that can stand beside the total in that print. A receipt
found by hand or by a sweep outside the harness becomes a class before the rule
is changed for it. The last line at zero is no proof: three times it stood there,
or one receipt off, over rules that were wrong, and sweeps outside the classes
still found three receipts in a million and a half. Write such a sweep for a
parser change as well, on receipts drawn with none of the rules in mind. Four
runs that print the same rows are one measurement repeated: they say that the
zone and the day order move nothing, and add no receipt. A run that refuses to
measure (below) prints no row and no last line, and exits 1.

**The model lane is graded by the lane's own module.**
`src/app/core/utils/receipt-amount-grade.utils.ts` holds the device lane's
amount grades, and `NativeReceiptService` and the script both call its
`modelAmountGrade`; `receipt-amount-grade.utils.spec.ts` pins its branches.
The script answers with every figure a receipt prints, as a model that names
no currency. The tree's side is graded by the tree's copy of the module, and
the base side by the base ref's, each bound to its own parser and model
files; where the ref holds no such file, both sides are graded by the
tree's, and a change to the lane does not show. The second line of a run
says which. No grade of the lane is written in the script, and the review
bar is read from the tree's `import-history.model.ts`. There is no option to
leave a rule of the lane off for the base side: `--grades-before-0189`, which
[ADR 0189](ADR/0189-a-price-is-no-part-of-a-date-a-total-with-no-currency-mark-is-read-on-a-sum-a-reading-past-an-aside-asks-its-type-and-a-receipt-that-prints-a-code-and-no-sign-disputes-the-model.md)
names, is gone, and a run given it ignores it without a word.

**The files the script reads must stay loadable alone.** It loads each from
source text, where a relative import resolves to nothing. So the parser keeps
its one import, which the script replaces; the grade module imports the parser,
`import-history.model.ts` and `currency.model.ts`, each by its own path and
never through a barrel; and those two model files take nothing but types from
what they import. An import the script does not load is refused by name,
`<path> imports <specifier>, which this loader does not load`, in the grade
module or in either model file, and a second import in the parser fails the
loader too. The self-test loads all of them from the tree, so CI's static
lane fails until the script follows the import or the import goes.

**One mixed set is fixed, so two records can be set beside each other.** The
six sets draw from every class the script holds, so a class added changes
their receipts, and their counts compare only with counts taken on the same
classes. The fixed set is seed 552, 40,000 receipts, drawn from the
thirty-one class names written out in `FIXED`; a class added joins the six
and never this one. It takes none of `--seed`, `--per-class`, `--sets` and
`--size`, so `--per-class 0 --sets 0` measures it alone. A sha256 over every
receipt's text, split text, amount, kind and figures pins it. The third line
of a run prints the digest's first twelve characters, `546a059ed91b`, and its
two rows, named `fixed`, come after the last set. The digest is the same in
every zone and day order.

An edit that moves one receipt of the fixed set, in a class it holds, the
writer, a table a class draws from, the noise, the split or the generator,
fails the self-test, and a run refuses to measure, each naming the digest it
got. Undo the edit, or re-pin `FIXED.digest` in a commit that says so: rows
printed before that commit no longer compare with rows printed after. A new
shape is a new class, and no class is added to the list.

**The ruler is pinned by a table.** The digest pins the receipts and not what
judges them. `RULER` in the script writes out what `sameAmount` answers for
eight pairs of amounts, what `judge` says of eighteen readings, and which columns
`count` adds to for fifteen pairs of readings, and the self-test holds the three
functions to it. The values are written and not worked out, so moving the review
bar fails the table too. Edit a row only in a commit that means to change the
ruler and says so. Two records' fixed rows compare where both print the same
digest and that table has not changed between them; the model columns move with
the lane besides. The table has no row for a date
([ADR 0326](ADR/0326-a-price-column-whose-signs-come-back-as-middle-dots-gives-its-total-where-the-cash-less-the-change-is-it.md)).

The measurement is run by hand, in both zones and both day orders, before a
parser change is recorded. CI runs only `--self-test`, in a step of its own:
the job's checkout is one commit deep and holds no version to compare
against. The self-test proves the generator repeats itself, the parser and
the lane load from `HEAD` and from the tree, a ref's lane grades by its own
text and model files, an import the script does not load is refused by name,
a planted regression is counted, the fixed set is the one pinned, the ruler
answers as its table says, and the first and last lines and the exit code say
what a run found. A set's noise prints no date later than the held clock and
puts no line between the two halves of a wrapped date.

A reading the harness cannot generate is still pinned by a spec: its classes
never print a count that is twice a repeated price, and a pin was what caught
a rule flagging `Item 12 $6.00` over `Total $6.00`. Nor do they print a refund
with a subtotal in doubtful parentheses over cash printed twice, which a sweep
found and a case pins
([ADR 0325](ADR/0325-a-discount-under-several-items-and-cash-between-two-unmarked-figures-leave-the-total-and-a-price-beside-a-count-or-a-code-is-no-sure-date.md)).

## The stub-template rule

A spec may replace a component's template:

```ts
.overrideComponent(FooComponent, { set: { template: '<div></div>' } })
```

and that is legitimate **only while something else renders that template**.
Blanking isolates the class from its children, which is what makes a shell with
seven feature children testable at all. What it costs is everything the
template decides: a mistyped `(click)`, a broken `@if` gate, a control that
lost its label, a child that stopped being passed an input. None of those fail
a spec that never rendered the markup.

So the rule is: **every component whose every TestBed blanks its template gets
one more `describe` that renders it.**

### How to tell whether a component is covered

Not by grepping for the placeholder. **Blanking uses two literals, not one** —
`template: '<div></div>'` and `template: ''` — and at the time ADR 0144 was
written the repo had 37 of the first and 21 of the second. A check that sees
only the first is wrong about a third of the population, which is exactly how
`TransactionFormComponent`, the app's central form, went 1879 spec lines
without a single DOM assertion.

The test is:

```
blanking overrides >= TestBeds  &&  DOM references <= 2
```

counting `template: '<div></div>'` and `template: ''` as blanking, and
`nativeElement` / `querySelector` / `By.css` / `By.directive` as DOM
references. Two qualifiers, or the count comes out wrong:

1. **The blanked symbol must be an app component.** A spec that declares its
   own inline `@Component({ template: '' })` stub is blanking nothing real.
2. **The unit is the component, not the file.** A component whose unit spec
   renders is covered even if its `*.smoke.spec.ts` or `*.overflow.spec.ts`
   sibling blanks.

This is **not** a check script, deliberately. It is a rule with two judgement
calls in it, and a script that got either wrong would be worse than the grep it
replaced.

## The two house shapes

There are two, and a task picks by **what it is proving**. Writing "drop
`NO_ERRORS_SCHEMA`" as a blanket rule is wrong; it is right for a fully
rendered component and wrong for a partial one.

### Full render

Reference: the describe *TransactionPreviewTableComponent, the offer chip
through its own template* in `transaction-preview-table.component.spec.ts`.

A **top-level sibling `describe`** — no `resetTestingModule()`, Jasmine's
per-spec teardown handles it. No `.overrideComponent` at all. **`NO_ERRORS_SCHEMA`
dropped**: with it, a mistyped child selector is swallowed, which is exactly
the bug the describe exists to catch. `imports: [Component]` and
`providers: [provideNoMotion(), …]`, with `provideNoMotion` taken from the
`core/services/testing` barrel, and every service the *template* reaches stubbed.

Use it when the component's children are cheap — Material, directives, small
shared components.

### Partial render

Reference: `createWithRealTemplate` in `settings.component.spec.ts`, which
`describe('sections', …)` renders with.

Keep the real template, narrow the component's **own** `imports`, and **keep**
`NO_ERRORS_SCHEMA` in the component's own `set`, since a standalone
component's template is governed by its own schemas, not the TestBed's, so
the child feature elements are excused there:

```ts
.overrideComponent(ReportsComponent, {
  set: {
    imports: [CommonModule, MatTabsModule],
    schemas: [NO_ERRORS_SCHEMA],
  },
})
```

This is what makes a shell with seven feature children tractable. It is honest
proof **when the assertions are about this component's own template and the
excused children are irrelevant to them**. It only "moves the stub" if a child
is excused and then asserted about — asserting a child element is *present* or
*absent* is fine, because an unresolved custom element answers that exactly as
a real one would.

**Every partial describe names what it deliberately does not render**, in
its title or in the JSDoc of the helper that builds it, as
`createWithRealTemplate`'s does: code carries no comment
([code-comments.md](code-comments.md)).

### In both shapes

- `detectChanges()` inside each `it`, not in `beforeEach` — the arrangement
  usually differs per case.
- Assert what a user reaches: a control clicked, a label read, an `@if` gate
  proven. Never a method call the stub describe already covers.
- Anything rendering into the CDK overlay — `MatMenu`, `MatSelect`,
  `MatDatepicker`, a dialog — carries a cleanup `afterEach`, or the next case
  finds a stray panel in the document:

  ```ts
  afterEach(() => {
    document.querySelectorAll('.cdk-overlay-container').forEach(n => n.remove());
  });
  ```

  An open `MatSelect` is the exception to where a case looks: Material 22
  opens its panel as a popover inserted beside the trigger, not under
  `.cdk-overlay-container`, so a case finds the options under
  `.mat-mdc-select-panel`.

## Shared stubs

`src/app/core/services/testing/` is the barrel. Two helpers exist because every
rendered template needs them, and a third because every date picker does:

- **`createTranslationStub(overrides?)`** — `TranslatePipe` is imported by
  every component template in the app, and it injects `TranslationService`,
  which injects `HttpClient`. A describe that renders a real template and
  provides neither throws `NullInjectorError` before the first binding
  resolves. A `jasmine.createSpyObj('TranslationService', ['t'])` is **not**
  enough: `TranslatePipe.transform` in `translate.pipe.ts` folds
  `currentLocale` and `translationsVersion` into its memo key, and a spy
  object memoizes both as `undefined`. The stub hands the pipe real
  signals, and `requestedLocale`, the language last asked for, as a
  read-only view of `currentLocale`, the stub's own or the one passed as an
  override. Its `t` is `echoTranslation`: it
  echoes the key, and the params beside it as `key:JSON(params)` when there
  are any, so an assertion can name the whole rendered label. `echoKey`
  gives the key alone. Both answer `common.sentenceSeparator` with
  en.json's own `". "`: a separator is punctuation, not words, and echoed it
  would glue two joined sentences into one token
  ([i18n.md](i18n.md#two-sentences-joined)). Both answer
  `common.listSeparator` with en.json's own `", "` for the same reason, so a
  list `joinList` joins reads as en. `echoTranslation` answers
  `common.quotedName` with en.json's own too when it is handed a
  name, so the name reads bare: echoed, it would bury the name inside a key
  of its own. Handed no name, and through `echoKey`, the key echoes
  ([i18n.md](i18n.md#a-transaction-with-no-description)). A new spec whose
  stand-in echoes keys calls one of these rather than writing its own; older
  specs that still write their own echo fold onto them spec by spec. The
  saved answers' smoke, `search-answer-history.component.smoke.spec.ts`,
  stands `TranslationService` in with `{ t: echoTranslation }` and reads
  Refresh's whole echoed name, its question and date slotted in.

  **An echo for one read.** A spec that runs on the real
  `TranslationService`, with no catalog served, reads every slotted key
  bare, so two names built from one key read alike. The walkthrough in
  `app.smoke.spec.ts` reads the filters' From and To calendar buttons apart
  by spying `t` with `callFake(echoTranslation)`, bumping
  `translationsVersion` and detecting changes, reading the two names, then
  `echo.and.callThrough()` with another bump, so every later read sees the
  bare key again. Jasmine refuses a second `spyOn` of the same method, so a
  later echo in the same case reuses that spy (`callFake`, then
  `callThrough`, each followed by a bump) rather than spying again.
- **`createLocaleFormatStub(overrides?)`** — for templates carrying
  `localeDate`, `localeNumber` or `localeShare`, and for components that call
  `formatTime` (it renders the UTC `HH:mm`) or `formatShare` (a share's
  rounded whole number and `%`, or en's *<1%* above zero). Deliberately not `Intl`: the output is stable
  text a spec can assert whole, and it does not move when a Node or ICU upgrade
  changes a separator.

- **`provideAppDatepickerForTests({ dateFormat, locale, t })`** — the app's
  date adapter, its formats and the calendar's labels, over signals the spec
  owns and writes. It hands `AuthService` a stub whose user is a premium
  account, so a real `AnalyticsService` that a rendered component brings in
  stays quiet, and `TranslationService` a stub whose `getIntlLocale` is the
  real method run against the spec's `locale`. A spec never writes that
  wiring by hand
  ([ADR 0171](ADR/0171-second-copies-fold-into-one-copy-of-each-helper.md)).

No component provides a date adapter
([ADR 0182](ADR/0182-a-control-reads-in-the-accounts-language-and-date-format-and-nothing-re-provides-materials-adapter-or-words.md)), so
every spec that renders a picker provides one, and which one depends on what
it asserts:

| The spec | Provides |
|---|---|
| renders a picker and asserts no date text | `provideNativeDateAdapter()` |
| asserts date text, or that a picker follows the reader | `provideAppDatepickerForTests(...)` |
| asserts real catalog words through the adapter or the labels | the production `provideAppDatepicker()`, an `AuthService` stub, and the real `TranslationService` over `provideHttpClient()` and `provideHttpClientTesting()` |

What a missing piece looks like, since none of it names the cause:

- *MatDatepicker: No provider found for DateAdapter* — no adapter at all.
- An Escape that closes nothing. `MatDatepicker.close()` returns at once
  while the picker's content is still arriving, about 150 ms, and the
  picker has already prevented the key. A case that presses Escape as soon
  as the picker holds focus passes or fails by the run's speed; wait for
  the content to lose `mat-datepicker-content-animating` and for its
  animations to end first, as `pickerAtRest()` does in
  `transaction-preview-table.component.spec.ts`
  ([ADR 0311](ADR/0311-two-alike-are-told-apart-by-name-a-flag-and-a-dot-speak-through-their-button-a-photo-moves-by-one-menu-at-both-doors-and-a-record-counts-its-images.md)).
- `NG0201` *No provider found for `Auth`*, through `DateFormatService` and
  `AuthService` — the app's adapter without the helper's `AuthService` stub.
  The picker's own optional `inject(DateAdapter)` is a directive inject, and
  Angular rethrows a nested not-found from there.
- `NG0200`, a circular dependency on `AuthService` — the same, when something
  with an optional `inject(AuthService)` was built first: `AnalyticsService`,
  which the transaction form, the filters and the budget form bring in.

A spec that writes `locale` or `dateFormat` **after** a picker rendered
flushes with `fixture.detectChanges()`. The picker built the adapter inside
the Angular zone, so its effect is flushed there; `TestBed.tick()` from the
spec body enters the zone mid-tick and reports `NG0101`. `TestBed.tick()` is
right for an adapter the spec injected itself.

A service whose template reads it as a **signal** must be stubbed as a signal,
not as a method returning a fixed value — see *Angular 22: an undeclared
change-detection strategy is OnPush* below.

### One helper per job

Each job below had a copy in some spec, and each has one helper now
([ADR 0171](ADR/0171-second-copies-fold-into-one-copy-of-each-helper.md),
[ADR 0187](ADR/0187-repeated-controls-name-their-item-the-upload-area-has-one-button-and-numbers-photos-among-photos-resting-text-is-a-token-sentences-end-in-the-readers-stop-and-a-spec-that-expects-nothing-fails.md),
[ADR 0194](ADR/0194-one-painted-contrast-helper-and-one-focus-hand-off-a-card-is-scored-part-by-part-and-no-page-skips-a-heading-level.md),
[ADR 0205](ADR/0205-a-page-guard-puts-the-page-back-between-specs-tailwinds-layer-is-held-to-a-record-the-date-run-fails-on-a-warning-the-stylesheet-gates-step-over-an-unquoted-url-and-an-axe-pass-that-skipped-a-rule-is-refused.md),
[ADR 0315](ADR/0315-one-helper-reads-each-job-the-provider-stand-in-reaches-three-pages-and-the-audit-seed-takes-three-flags.md)).
The first forty-three rows reach a spec through the barrel's `index.ts`,
all but `keepTheTitleWhereFound`, which is imported from `page-title.ts`;
`silenceFirebaseWarnings` and `firstSilencing` are imported from their own file, the page guard by
the test main alone, `withEveryCardShown` lives beside the card it serves,
and the last three are app code. A new case uses them; a local copy is a
second copy. None of the test-only files ships a class: Tailwind's `content`
in `tailwind.config.js` leaves out every spec, every `*.testing.ts` helper,
the whole `core/services/testing/` folder and the test main, so a class a
fixture uses, or a word in a test file's JSDoc, puts no utility in the app's
stylesheet, and `stylesheet:check` pins each exclusion (*pins every content
exclusion the config holds*).

| Helper | File | What it is for |
|---|---|---|
| `catalogTranslator(locale, { strict })`, `catalogTranslationStub(locale)`, `CATALOGS` | `catalog-translator.ts` | The words a reader sees. `CATALOGS` holds en, ja and tc, imported, since Karma serves no `/assets/i18n`. The translator reads a catalog through the app's own `translateFrom`, plurals and params included, and gives a missing key back as the key, or throws with `strict: true`. The stub is the translation stub with those words and `currentLocale` set to match, for a spec that reads or measures text. A spec that checks a key's raw leaf still reads the JSON, since the translator picks one plural member and gives an empty leaf back as `''`; `catalog-words.spec.ts` reads every tc and ja value that way to hold the house words ([i18n.md](i18n.md#house-words-in-tc-and-ja)). |
| `accessibleName(el)`, `accessibleDescription(el)` | `axe.ts` | A control's name and description as axe computes them for its own rules: a `display:none` label gives none, a clipped one keeps its words, `aria-labelledby` and `aria-label` win over the content, and a description is the text of the nodes `aria-describedby` names, in order, hidden or not. Each read builds axe's tree for itself, and refuses while a pass is still running. A spec that checks a name reads it this way, never off `textContent`. |
| `holdsShownWords(name, shown, locale)`, `shownRuns(control)` | `axe.ts` | Whether a name holds the words its control shows whole, so a voice user can say what they see (WCAG 2.5.3, Label in Name): both read without regard to case in the reader's locale, by `INTL_LOCALES`, with a run of white space read as one space. The words must stand as words in the name, with no letter or digit beside them: *Edit* inside *Credit card* is not held. Beside a Han or kana character the edge is not read, since Japanese and Chinese put no space between words. It throws for a control that shows no words, which every name would hold. `shownRuns` gives each run of words a control shows, as a voice user sees them: its text nodes in order, each with its white space read as one space, past a `mat-icon`'s ligature and whatever an `aria-hidden` element holds. A name built in TypeScript, which no gate reads, is held run by run: each run `shownRuns` gives, through `holdsShownWords`, in each language. Twenty-six component specs read `holdsShownWords` (`git grep -l 'holdsShownWords(' -- 'src/**/*.spec.ts'` lists them beside `axe.spec.ts`); the review card's, the spending chart's, the transaction form's, the AI page's and the sign-in page's specs read `shownRuns`, and `axe.spec.ts` holds both. |
| `headingsOutOfOrder(root)`, `expectHeadingsInOrder(root, where?)`, `pageHeadingsOutOfOrder(root)`, `expectPageHeadingsInOrder(root, where?)`, `headingOutline(root)` | `axe.ts` | `heading-order` alone over `root`, with a line that says so when it found no heading to order (*What the shared axe pass runs*, below); the import wizard's upload step reads it over its own markup. The page pair reads a root that stands for a whole page: the same lines, and one more, `heading-order: the page opens at h2, not h1`, when the first heading a reader reaches (drawn, not `visibility: hidden`, under no `inert` or `aria-hidden="true"` element, the first one `heading-order` itself orders) is not an `h1`. The walkthrough runs it on every page and Reports tab it opens, and the sign-in page's spec over its page. `headingOutline` lists every h1 to h6 under `root`, in order, reached or not, each as its tag and its trimmed text, `h2 Budget Progress`, so a spec holds the outline whole; it reads a heading's text, an icon's ligature included, not the name a reader moving by heading hears. The outline cases read it, the empty state's (`h3 No data`) among them, but for three specs that keep a reader of their own: the welcome's, which reads each heading by its accessible name, since its title's text carries its icon's ligature (ADR 0202), the household plans', which reads a heading's text without its icon or a member's initial, and the household members', which reads the last two headings as `H3:` and their text. |
| `runRefusingSkips(context, options)`, `skippedOnError(results)`, `settleAnimations(doc)` | `axe.ts` | A pass that skipped no rule. axe files a rule that throws under `incomplete` with its error and runs on, so a pass read from its violations reads clean where the rule never ran. Every run in `axe.ts`, the shared pass, the contrast sweep and the heading runs, goes through `runRefusingSkips`, which throws `axe skipped <id> (<message>) on an error` instead, each rule `skippedOnError` finds named in turn; a case that runs axe with options of its own calls it too, as `monthly-comparison.component.spec.ts` does. `settleAnimations` jumps every running transition and finite animation to its end before a pass reads colours, and leaves an endless one running. `axe.spec.ts` holds the refusal (*refuses a pass in which axe skipped a rule on an error*; *refuses color-contrast thrown on a page pinned above the viewport*). |
| `nestedInteractiveFindings(control)`, `expectNoNestedInteractive(control, label)`, `expectBusyControl(control, name, label)` | `axe.ts`; the last in `busy-control.ts` | A control read while it is busy. The first two run `nested-interactive` alone over one control, and refuse a control the rule never judged. `expectBusyControl` expects the accessible name, `aria-busy="true"` and a spinner with no `tabindex`, then runs that rule ([ADR 0281](ADR/0281-a-busy-buttons-spinner-takes-no-focus.md)). A node axe leaves `incomplete` inside the control is a finding too, written `nested-interactive, left incomplete (<n>): <targets>`: the rule ran and could not decide, which a pass read from its violations alone took for clean (#693). |
| `describeSpinnerWhileOut({ waitsFor, words, host, draw })` | `spinner-while-out.ts` | A dashboard card's spinner while its read is out, called inside the card's own `describe`. It registers a describe of eight cases, *its spinner, while the read is out*: in en, ja and tc, the spinner named in the words drawn under it, and those words whole inside a 280px card at the largest text size; and nothing for axe to report over the loading card in either theme. `waitsFor` is what the titles say it waits for, `words` the caption in each catalog, `host` the card's element, read before each case, and `draw` renders the card with its read out through the translator it is handed. Budget Progress's, Upcoming Bills' and Recent Transactions' specs call it ([ADR 0294](ADR/0294-focus-stands-on-a-cards-heading-while-its-retried-read-is-out-and-recent-transactions-waits-for-its-first-answer.md)). |
| `standOnThePage(host)`, `expectEachContrastScored(parts)`, `expectContrastScored(el, label)`, `contrastUnscored(parts)` | `axe.ts` | Contrast that was really scored (*Karma's frame is 413 px tall*, below). |
| `tokenValue`, `computedAs`, `paintedVerdict`, `expectPainted`, `expectToken`, `PALETTES`, `inPalette`, `selectorsOf(list)` | `painted-contrast.ts` | A node held to a token as painted, in each palette (*Colour, as painted*, below). `expectToken` holds a value with no ratio to hold, an edge's colour say, to a token; `computedAs` reads what a raw value computes to. `selectorsOf` splits a selector list at its top-level commas and leaves `:is(a, b)` whole, for a case that looks a rule up in the CSSOM; the focus indicator's and the upload area's specs read it. |
| `keepTheThemeWhereFound()` | `painted-contrast.ts` | Called first in a describe's body: its `beforeEach` records `<html>`'s app classes (the two theme classes, high contrast and reduced motion) and its font scale before any other hook of the describe runs, and its `afterEach` puts them back after every other one. For a describe whose module outlives its cases (`teardown: { destroyAfterEach: false }`) and builds `ThemeService` or `AccessibilityService`: each stamps on `<html>` what it resolves to, and a module kept alive never lets its injector go, so neither puts back what it found. Twenty-four smoke specs call it, and `painted-contrast.spec.ts` holds it (*The page guard*, below). |
| `readIndicator(control, parts?)`, `buttonIndicatorParts`, `chipIndicatorParts`, `chipRemoveIndicatorParts`, `expectIndicatorInEveryPalette(control, label, { colourToken, parts })` | `focus-indicator.ts` | A Material control's focus indicator, read off the CSSOM without focusing the control, and held in each palette to the design (*A focus indicator, from the CSSOM*, below). A button's parts are the default; a chip, a chip's remove, or another control's own parts are handed in. |
| `outlineClippedBy(el)` | `focus-indicator.ts` | The ancestors that cut off the focus outline an element draws round itself, each by its tag and classes, for an element that is no Material control and shows the app's own `:focus-visible` outline: a scroll region, say. An outline is drawn outside the border box, `outline-offset` away and `outline-width` thick, so the element's own overflow cuts none of it and the first box that can is its parent; an ancestor cuts it as it cuts a Material indicator, by an overflow that is not visible, paint containment or a clip-path (*A focus indicator, from the CSSOM*, below). The case focuses the element as a key press does first, through the CDK's `FocusMonitor.focusVia(el, 'keyboard')`, and holds that it then matches `:focus-visible`, since the width and the offset are computed from the rule that applies then. An outline takes no room in the layout, so no scroller scrolls to show a part of it an ancestor cuts. The scroll region directive's spec holds that the helper can fail: with 8px between the region and a frame that hides overflow it names nothing, and with the frame at the region's own edge it names `div.frame.tight`. That spec, the confirm dialog's and Monthly Comparison's read it ([ADR 0244](ADR/0244-a-region-that-scrolls-takes-focus-a-name-and-its-keys.md)). |
| `indicatorCornersCutBy(indicator)`, `cornersCut(outer, inner)` | `focus-indicator.ts` | The corners of a focus indicator's line that a rounded ancestor cuts, each as the ancestor's tag and classes and the corner's name. The clip check reads boxes, and a box a clipping ancestor holds can still lose a corner to its rounding: this reads the same ancestors at their padding edge with their radius less the border, scaled as CSS scales radii that outrun a side, and walks the line's own corner arcs against them. `focus-indicator.spec.ts` reads a toggle group's first and last segment and a panel's header with it; `cornersCut` is the geometry over two rounded boxes (#621). |
| `rulesUnder(media, selector)`, `expectOneRule`, `withInlineStyle`, `underRule`, `specificityOf(selector)`, `outranks(a, b)` | `style-rules.ts` | A phone rule Karma's 756px window never applies. `rulesUnder` finds the rules under a media query whose selector matches, by a pattern or a test of the caller's own; `expectOneRule` fails unless there is one, however many copies the CSSOM holds; `withInlineStyle` lays a style on nodes while a callback runs and puts each node's own back after, passed, failed or thrown; `underRule` lays a found rule through it, and fails the case when the rule or its nodes are missing. `specificityOf` weighs one selector as ids, classes and types: `:not()`, `:is()` and `:has()` by the heaviest selector of their list, `:where()` as nothing, `:nth-child(2n)` and its like as one class. It throws for a list and for any other functional one, `:host()` and `:nth-child(… of …)` among them; `outranks` says whether one weight beats another outright, equal weights not, since order decides those. Use the pair where a case must show that one of the app's rules beats one of Material's by its selector and not by the order two sheets load in, which Karma and the built app do not share (#673). |
| `placeholderWidthPx(input)`, `contentWidthPx(input, clip?)` | `placeholder-width.ts` | A placeholder's width, and the room it is drawn in. It sits on its input's one line and the input's `scrollWidth` does not count it, so `placeholderWidthPx` lays it out in a hidden probe beside the input, in the input's font. `contentWidthPx` is the input's content box, inside its borders and padding, ending at `clip`'s right edge where that comes sooner: a chip list's input runs past its field's infix, and the infix is what cuts the hint. The review card's split hint, the Tags hint in the filter panel and in the transaction form, and the budget dialog's start date hint read both. |
| `hostWide(fixture)`, `expectStandsAtShellEdge(fixture, selector, maxWidth)`, `WIDE_HOST_WIDTH` | `page-frame.ts` | A page held to the shell's frame ([layout.md](layout.md#the-shells-frame)). `hostWide` hosts the page in a block 1400px wide, wider than any cap a page used to carry, since Karma's window is narrower than the shell's own 1280px and a centred wrapper would compute no margin there. `expectStandsAtShellEdge` fails unless the page's outer wrapper stands at the host's left edge, pads nothing inline and caps its width at `800px`, on a reading page, or `none`. The specs of Settings, About, search history, import history and `/ai` call it with `800px`, and those of budgets, the data hub, the household and Smart Import with `none`; Reports' spec reads its tab card with `hostWide`. A stubbed template has no wrapper to read, so in a spec whose first describe stubs the template the case stands in the describe that renders it ([ADR 0212](ADR/0212-a-page-stands-in-the-shells-frame-at-one-left-edge-with-one-reading-column-and-one-title-and-the-totals-follow-their-own-width.md)). |
| `expectGroupHeldToRow({ fixture, row, width, scale, group })`, `expectLabelWhole(group, segment, name)`, `brokenWords(label)`, `pinToggleFace(host)`, `atTextSize(fixture, scale)`, `atExtraLarge(fixture)` | `toggle-row.ts` | A toggle group held to its row ([layout.md](layout.md#a-toggle-group-in-a-narrow-row)). `expectGroupHeldToRow` pins the face, sizes the row that names the container to `width`, sets the text size, then checks each segment in turn and fails unless, with it checked, the group is no wider than its row, every segment's words are whole and the checked label is at weight 600. `atTextSize` sets *Large* (1.15) or *Extra large* (1.3) through the service and checks the root's size; `atExtraLarge` is its 1.3. `brokenWords` lists the words of a label laid across two lines, a one-word CJK label counting as one word; `expectLabelWhole` fails on a group that clips its content or a label past its segment's edge. `pinToggleFace` pins `Verdana, 'DejaVu Sans', sans-serif` on the host and on the font tokens the toggles read (*Karma serves no fonts*, below). `atExtraLarge` sets the Extra large scale through the `AccessibilityService` the page builds, since a scale stamped on `<html>` before the page is built is taken off by the service's first pass, and expects a 20.8px root. The specs of the four groups that take the narrow rule, the theme toggle's overflow spec, the period strip's and the bottom bar's read them ([ADR 0213](ADR/0213-a-toggle-group-in-a-narrow-row-tightens-drops-its-icon-and-wraps-last-and-a-narrow-bars-links-share-by-their-words.md)). |
| `iconBox(icon)`, `iconSquare(token)`, `glyphBox(icon)`, `expectGlyphSquare(icon, size, name)`, `overflowOf(holder)`, `expectIconHeld(holder, icon, name, allowed?)`, `expectIconCentred(holder, icon, name)` | `icon-box.ts` | A glyph's size, and its place in what holds it, at any text size ([accessibility.md](accessibility.md#font-size-is-a-variable-not-a-class)). `iconBox` reads a `mat-icon`'s font size, its line box and its laid-out width and height, each rounded to a hundredth of a pixel, and `iconSquare` gives the four alike for an icon sized by a font-size token. `glyphBox` is `iconBox` with the icon's own padding taken off: Material pads a form field's suffix icon 12px a side, outside the `1em` its rule gives it, so `iconBox` reads 40px wide for a 16px glyph. `expectGlyphSquare` holds the four readings of `glyphBox` to `size`, each to a tenth of a pixel, and `name` says which glyph at which text size in the failure. `expectIconHeld` holds the glyph's box inside its holder's on every side, to half a pixel, and the holder's content to running no further past it than `allowed`, which is nothing unless the case read one: Material's icon button and its chip carry a touch target larger than themselves, and a field's wrapper holds such a button, so each overflows by a few px with its glyph well inside, and a case on one reads `overflowOf` at the default text size and passes it for the reading at Extra large. `expectIconCentred` holds the room before the glyph and after it alike, and above it and below it, to half a pixel. Two pitfalls. A rect snaps to a sixty-fourth of a pixel, so an 18px glyph at Extra large reads 23.39 and not 23.4: `expect(iconBox(icon)).toEqual(iconSquare('--text-lg'))` is exact to a hundredth and fails there, and a case compares with the figure, to a tenth, through `expectGlyphSquare`. And a table of sizes that multiplies prints a float in its case's title, `18 * 1.3` being `23.400000000000002`, so a row carries both figures written out (`size: 18, large: 23.4`). Twelve specs read a glyph this way, the bottom bar's two, the import review's and `phone-rows.smoke.spec.ts` among them ([ADR 0241](ADR/0241-a-glyph-beside-words-is-sized-by-the-type-scale-and-a-gate-holds-every-font-size-in-px.md)). |
| `afterTwoFrames()` | `frames.ts` | A wait for work that lands in a frame's rendering steps, after that frame's animation callbacks have run: a `ResizeObserver`'s report, and a render hook's focus fix-up. One `requestAnimationFrame` callback runs ahead of both and finds neither; the second frame's runs after the first frame has finished. The tab strip's spec, `budgets.overflow.spec.ts`, and the household plans section's spec and its budget dialog's read it, and the scroll region directive's spec waits with it for the size reports its host's attributes follow. |
| `keepTheTitleWhereFound()` | `page-title.ts` | Called in a describe's body: a `beforeEach` records the document's title and an `afterEach` puts it back. For a describe that navigates through the real route table, whose title strategy writes the title and never takes it back; the page guard names a spec that leaves one (*The page guard*, below) |
| `keepTheStorageWhereFound()` | `page-storage.ts` | Called first in a describe's body: a `beforeEach` records localStorage and sessionStorage and an `afterEach` puts both back, one turn after the case, so a write that lands as the case's work ends is taken out too. For a describe whose app stores something; the page guard names a spec that leaves a key (*The page guard*, below). `page-storage.spec.ts` holds it |
| `needsMotion()` | `no-motion.ts` | Called first in a case that reads a transition or an animation while it runs: marks the case pending, with the reason, on a page that answers `(prefers-reduced-motion: reduce)`, where the test page ends every transition at once, and does nothing on any other (*Reduced motion, in a lane of its own*, below) |
| `keepThePageWhereFound()` | `page-scroll.ts` | Called in a describe's body: a `beforeEach` records the page's scroll and an `afterEach` puts it back, both ways, so a case that scrolls the page leaves it where it found it rather than at its top (*The page a spec starts on*, below). `page-scroll.spec.ts` holds it. |
| `pressKey(target, key, { repeat, legacyKeyCode })` | `key-press.ts` | A key as the browser delivers it to a focused control: a keydown that bubbles and can be cancelled, then the button's own click for the press its keypress or keyup makes, unless the keydown was cancelled, since a synthetic keydown presses nothing. `key` is Enter, Space, End, Home, Escape or ArrowRight; End and Home only move, a key manager to its last item and its first, a scroll region to its end and its start, and press nothing. Escape and ArrowRight press nothing either: Escape is taken by whatever stands open over the control, and an arrow moves within a group. A synthetic keydown scrolls nothing either: what the browser would have scrolled is read from whether the keydown came back cancelled (*A spec's key reaches a handler, and scrolls nothing*, below). `repeat` is a held key's auto-repeat: a repeated Enter presses as the first one did, and a repeated Space presses nothing by itself, but arms the button it reaches for the keyup that ends the hold. It stops at the keydown, so it presses nothing for a repeated Space; a case that lets the key go sends its own keyup. `legacyKeyCode` puts on the keydown the `keyCode` Chrome sends with it (Enter 13, Escape 27, Space 32, End 35, Home 36, ArrowRight 39), which Material and the CDK still read in places: a key manager moves on it, a menu trigger notes from it that the keyboard opened its menu, an open tooltip closes on Escape's, and a button toggle group moves on an arrow's. It is off unless asked for, so a case written without it reads the keydown it always did, and an Escape or an arrow sent without it reaches neither the tooltip nor the group. `key-press.spec.ts` pins the codes of all six keys both ways, that End, Home, Escape and ArrowRight press nothing, and that whatever takes Home on the way can cancel it. The upload area's, the filter panel's, the review card's, the dashboard layout settings', the household members' and the focus hand-off's specs read it, the scroll region directive's and Monthly Comparison's read it for Home and End, the hidden flags' cases (`open-flag-tooltip.directive.spec.ts`, the review card's and the transaction form's specs, `import-wizard.smoke.spec.ts` and `routes-arrival.smoke.spec.ts`) close a flag's sentence with its Escape, `legacyKeyCode` on, and `delete-undo.smoke.spec.ts` deletes a row through its menu and the real confirm with it, `legacyKeyCode` on. |
| `dragByHandle(fixture, dragged, over, during)`, `fileRowOf(root, name)`, `mouse(target, type, x, y)` | `drag-by-handle.ts` | A real drag of a photo by its handle onto the row that shows another file, the way a mouse makes one, on the upload area a fixture drew, alone or inside the wizard. The handle is scrolled into view, and the press lands on what a pointer at its middle hits, which must be the handle or inside it: a handle covered, cut off or deaf to the pointer throws, naming what the pointer would press. The press carries a button held and a click count, or CDK takes it for a screen reader's; the first move goes past CDK's 5px start threshold and the second holds the pointer in the middle of the row it is dragged over, where one render runs. A drag that did not start, with no preview lifted, throws before `during` runs. `during` runs once the pointer has been held past the 200ms glide of the rows CDK slides aside, so a row's drawn place is the one a user sees. The release always follows, and no render runs until the preview has gone, since the drop lands only once the dragged row has glided into its slot, a transition `provideNoMotion` does not reach. `fileRowOf` finds a listed row by its file name, never the slot or the preview a drag leaves; `mouse` is one mouse event with the left button held from its press until its release. The upload area's spec and `import-wizard.smoke.spec.ts` read it. `dragByTouch(fixture, dragged, over, during)` makes the same drag with a finger: the same handle, places, waits and refusals, its touch events built as CDK's own test fakes build theirs, the finger numbered 0, not the -1 CDK takes for a screen reader's. CDK tells a touch from a mouse by the event's type alone, so Karma's Chrome, with no touch screen, runs CDK's touch path, which takes the lifted finger for the release. It sets nothing on the page but the scroll that brings the handle into view, which the calling spec puts back. For 800ms after a touch drag starts, CDK ignores a mouse press on that row, so a `dragByHandle` on it waits that long. The upload area's spec reads it (*reorders photos by a touch drag on the handle, the CSV held still*), with a window `touchmove` listener that reads each move cancelled by CDK, so the page does not pan under the finger; a WebKit finger on a device is the iPhone simulator's run D1 in [e2e.md](e2e.md#d1-a-touch-drag-in-the-upload-list), where neither the page nor the list scrolled. |
| `expectTapsWithin(button, px)` | `hit-target.ts` | A tap round a button smaller than the 40px floor landing on it all the same, through Material's 48px touch span or an `::after` the app lays round the box: `elementFromPoint` at the button's centre, `px / 2` either side of it on each axis and at the square's four corners must land on the button or inside it, so a neighbour laid over the span, an ancestor that clips it or a span taken away reads as a miss. It scrolls the button to the window's middle, and the calling describe calls `keepThePageWhereFound`. Each point must lie on the page, inside the window and off its scrollbars, which answer a point with nothing: Karma's 756 × 413 frame carries an 8px scrollbar, so a fixture that stands its button at the page's edge fails there, and takes the gutter its page gives it. The camera dialog's, the transaction form's, the transaction list's and the period selector's specs read it. |
| `FakeMediaMatcher` | `fake-media-matcher.ts` | A viewport width standing in for the device, provided as the CDK's `MediaMatcher`, never in place of `BreakpointObserver`, whose own logic a smoke spec checks: width features answer from the width the spec sets, and a query with none (reduced motion, forced colours) goes to the real matcher. Five smoke specs that render a page at a width of their own read it, where four copies stood before. |
| `pressMenuEntry(fixture, trigger, entry)`, `closeEveryDialog()` | `menu-dialog.ts` | A dialog opened from a menu's entry, as a press opens it, given back once the menu has left the page, and every dialog closed after a case. A synthetic click moves no focus, so the trigger and the entry are focused before each is clicked, as a press focuses them, and the entry is what the dialog records as where focus goes back. What keeps a case about that return honest is the `TestBed.tick()` after the entry's click, which runs the dialog's focus trap (zone-mode `detectChanges` runs no render hook), and the check that focus is then inside the dialog: without them, focus stays on the trigger the menu's close focused, the dialog skips its restore, and the case passes whatever the app does. `dialog.config.spec.ts` and `transaction-list.component.spec.ts` read them. |
| `FakeNotice`, `provideNoPendingDelete()` | `fake-notice.ts`, `no-pending-delete.ts` | A notice with an action as its caller sees one, driven by the spec: `press()` presses its action, `left()` is the dismissal Material reports once the notice has gone, which may come after the next notice has opened, and `hold()` is the pointer or focus holding it. `pending-delete.service.spec.ts` and `transactions.component.spec.ts` read it. And a `PendingDeleteService` with no delete waiting or running, for a component with a sign-out door whose spec is not about that door: the real one would bring the transaction write path, and Firestore, with it. The header's specs and the settings page's read it ([ADR 0197](ADR/0197-a-deleted-transaction-can-be-brought-back-for-ten-seconds-because-the-delete-waits.md)). |
| `quietConsole(method, prefixes)`, `consoleLines(spy, prefix)`, `unreadLines(spy)`, `expectEveryHeldLineRead(spy)` | `console-quiet.ts` | A spy on `console.warn` or `console.error` for a spec whose cases make the code under test warn on purpose. It holds back every line whose first argument starts with one of `prefixes`, expected or not, and hands any other line to the method the console had before the spy, so a line nobody expected still prints: a bare spy would hide it, and `callThrough` would print the expected lines into the run. `consoleLines` gives the held lines that start with one prefix, each as its arguments, and marks them read. A held line prints nothing, so a spec that holds lines calls `expectEveryHeldLineRead` in its `afterEach`, and a held line no case read fails the case that caused it. `console-quiet.spec.ts` holds both methods, and shows `expectEveryHeldLineRead` fail on a line left unread and pass once every line was read, with the global `expect` stood in for while it runs so that its expectation is read rather than made. The household ledger's and plans' specs and the export spec read it (*The noise floor*, below). |
| `withAppCascade(fn)`, `firstRuleApart(own, copy)` | `app-cascade.ts` | The app's sheet order: the global sheet copied rule for rule to the head of `<head>`, its link disabled while `fn` runs and put back after, a throw included. `firstRuleApart` compares two rule lists by each rule's `cssText` and answers the first place they differ, or null; the helper throws on it, naming the rule. A case about a global rule that meets a Material rule reads under it, since Karma links the global sheet last (*A global rule that ties a Material rule*, below). Synchronous: `inPalette` nests inside it, `underRule` does not. |
| `componentCss(component)`, `componentRules(component)`, `mountUnderSheet(component, html)` | `component-sheet.ts` | A component's compiled stylesheets, read off its definition without rendering it: the text, with the renderer's two placeholders filled in; its style rules in order, media blocks walked into; and markup laid on the page under that sheet, scoped as the renderer scopes it, with a `remove()` that takes both off again. For reading what one rule declares or paints where rendering the component would need its whole set-up (*A component's stylesheet is read without rendering it*, below). Throws for a component that carries no stylesheet. |
| `actionRowLook(root)`, `stackedLook(root)`, `expectSharedRow`, `expectStacked`, `expectNotStacked`, `readDialogActions(component, config, read, prepare?)`, `phoneStackRule()`, `actionButtonKind(button)`, `inPhoneWindow(root, visit, width?)`, `cascadedStackLook(root, width?)`, `actionWordsUnheld(container, name)`, `expectActionWordsHeld(container, name)` | `dialog-actions.ts` | A dialog's action row ([layout.md](layout.md#the-action-row)). `actionRowLook` reads the one `mat-dialog-actions` under `root`: its padding, gap, top line, placement, and each button's kind (from Material's host classes), height, margin and start edge. `stackedLook` reads it under the 480px phone rule, laid inline when the rule's selector takes the row, so it can run inside `withAppCascade`. `expectSharedRow` holds 16px by 24px padding, an 8px gap, a 1px solid line in `--border-primary` and no margin on any button; `expectStacked` a column with 12px by 16px padding, each button on the start edge and the content's width, in DOM order; `expectNotStacked` a lone button left its own width. `readDialogActions` opens the dialog through a `MatDialog` of its own, so Material's dialog sheet is in the page, and reads it inside `withAppCascade`. `readDialogActions` reads only a dialog whose state is open, so a case cannot read one already on its way out, and `actionButtonKind` names a button's Material kind by its host class and throws for an element that is none. `stackedLook` lays the phone rule inline, which wins whatever its weight or its place; `inPhoneWindow` reads the row through the whole cascade instead: a copy of the dialog and the overlay round it in an inline frame 320px wide that holds every rule of the page's sheets in the app's order, the global sheet first, so `(max-width: 480px)` really matches and the rule takes the row only if it out-ranks Material's and every component's. `cascadedStackLook` is that reading for a case that wants the look alone. Use `expectStacked(cascadedStackLook(root))` where the claim is that the phone rule wins, and `stackedLook` where it is what the rule sets. A box read off the copy is in the frame's coordinates, comparable only with another read there. `expectActionWordsHeld` is the width case for a dialog drawn in a catalog's own words: above 480px every button on one line of the row with its words whole on one line, and in the 320px window the row stacked and each button's words whole there too (`actionWordsUnheld` lists what fails). No face is pinned for it, since a CJK catalog is read in the runner's own CJK face (#673). |
| `expectGlyphInIconSlot(host, button, name)`, `glyphToWordsGap(button)` | `button-glyph.ts` | A primary button's glyph in Material's icon slot: Verdana pinned on `host`, the `mat-icon` a direct child of the button before its label, the margins Material sets on a filled button's glyph (8px after, -8px before), and its middle within 1px of the words', refusing an empty glyph box or words box. `glyphToWordsGap` is how far the button's words start after its glyph ends, px, by the button's own direction, negative where the glyph stands after the words and null where there is no glyph or no words; the helper's own spec holds the margins in a right-to-left button as well (#673). |
| `paintedPixels(fill, size?)`, `colourChannels`, `pixelsOf`, `isNear`, `countNear` | `pattern-pixels.ts` | What a chart dataset's fill paints. A `CanvasPattern` keeps its tile to itself, so the fill is painted on a canvas and its pixels counted against a colour, to a tolerance that absorbs a part-clear colour's rounding (`chart-pattern.utils.spec.ts`, the Monthly Comparison hatch). |
| `expectEdgeFirmInHighContrast(el, property, label, was?)`, `edgeWidth(el, property)` | `divider-edge.ts` | A divider in the four palettes: in light and dark the colour of the token it was drawn in before (`--surface-muted` by default), in both high-contrast palettes at least 3:1 against what is painted under it, or under the box's parent for a line drawn as a 1px box's fill; and in each palette at least 1px thick. `edgeWidth` is that thickness: a border's computed width on its side, or the box's own shorter side for a line drawn as a fill, so a divider that kept its colour and lost its width fails. `divider-edge.spec.ts` holds both. |
| `bringEmulatorPageOnline(name, providers?, preferences?)`, `leaveEmulatorPage(page, harness)`, `waitOnPage(label, predicate, render?, timeoutMs?)`, `keepRatesCached()`, `tabLabelled(root, label)` | `emulator-page.ts` | A routed page over a client of the case's own on the three emulators, for a smoke file that opens real routes (#645). `bringEmulatorPageOnline` signs a fresh client in anonymously and sets the TestBed up over it: the real routes, no motion, the app's datepicker, charts and dialog options, the client's Firestore, Auth and Storage, and a `MockAuthService` whose user has the emulator's uid and has finished onboarding; a case's own providers are laid last. The module is kept between cases, so the describe calls `keepTheThemeWhereFound()`. `leaveEmulatorPage`, called from `afterEach`, closes every dialog, lets the rates load finish, destroys the routed page and then waits, in place of the fixed 300 ms the files used to pause for, on two of the things a page leaves out on its client, under one deadline of fifteen seconds from the first wait (a third argument sets another), which is inside the twenty an `afterEach` gives the leave, so a wait that runs out fails by its own name: the closed months' backfill the dashboard and Reports' Insights tab start (`InsightSnapshotService.isGenerating()`), a run of reads and writes one after another, and the writes the client had queued, until each is acknowledged, accepted or refused (`waitForPendingWrites`). Two things are not waited for: the recurring catch-up the dashboard starts and does not await (`RecurringService.catchUpRecurringTransactions`), and a `runTransaction` commit, which `waitForPendingWrites` does not count among the queued writes; a case that leaves either out waits for it itself. The pause was hiding the first: with the writes' wait alone, a full smoke run printed seven `[InsightSnapshot] Generation failed: … Firestore shutting down` lines from the two files, each a backfill read that met a deleted client between two of its writes. The client is deleted in a `finally` (*Six connections to the emulator*). `waitOnPage` asks every 100 ms, renders before each ask, and throws *Timed out waiting for:* with the label. `keepRatesCached` stores the three rates the pages convert with for the describe's length. `tabLabelled` finds a Material tab by any wording its label carries, icon left out, and throws with the wordings it read when none or two carry it, so no case picks a tab by its place in the row. `dialog-sizes.smoke.spec.ts` and `phone-rows.smoke.spec.ts` were the first to stand on it. `emulator-page.spec.ts` holds the wait and the tab lookup, and `emulator-page.smoke.spec.ts` the client, the providers, a real route, a leave that waited for a write still out, a leave that waited for a backfill whose first read the case held half a second, and a leave given one second whose backfill ended at 400 ms and whose write was never acknowledged, which failed by the writes' wait inside that second with the client deleted. `preferences` are laid over the mock user's, for a case whose account has a switch on or has not finished its welcome (`onboardingCompleted: undefined`); `app.smoke.spec.ts`'s second and third describes, `chart-figures.smoke.spec.ts` and `provider-stand-in.smoke.spec.ts` open their pages through it too (#693). The files that still set a page up themselves, and keep their own 300 ms, each need something it does not give: the real `AuthService`, catalogs over HTTP, a second client, or a client shut down mid-case. |
| `pressAndReadTheHold(retry, render?)` | `retry-hold.ts` | Where focus stands while a read a Retry reopened is still out: focuses the button and presses it, as a reader at the keyboard does, ticks the application until focus has left both the body and the button or two seconds have passed, pauses 200 ms and reads again, so a hold that moves on is seen, and answers the element that holds focus, the body when nothing did. `render` is the routed page's `detectChanges`. `failed-reads.smoke.spec.ts`'s three hold cases call it, where it was a closure before; `retry-hold.spec.ts` holds a hand-off's heading, a hold that moves on, a press nothing holds and focus on the button at the press. |
| `saveFailed(setting)`, `saveFailedKeyed(labelKey)` | `save-failed.ts` | The notice of a setting the account did not save, as a spec expects it: in the catalog's English words, the control's label in the slot, for a spec whose translator reads the catalog, and as a translator that echoes its key and parameters writes it. The seven settings specs and two smoke files read them where each carried a copy of the sentence; `core/utils/save-failed.utils.spec.ts` holds both to the catalogs and to `saveFailedNotice`, the one function the app builds the notice with ([ADR 0307](ADR/0307-only-the-newest-pick-puts-a-control-back-a-provider-is-saved-by-itself-a-failed-catalog-saves-no-language-and-a-new-undo-length-applies-from-the-pick.md)). |
| `provideProviderStandIn(answers?)`, `ProviderStandIn`, `storeStandInKey(firestore, uid)`, `STAND_IN_KEY`, `holdKeyRead()` | `provider-stand-in.ts` | A provider that answers, where the emulators have none (#678, #680). `provideProviderStandIn` hands back the providers to lay into the TestBed and a handle: the providers put a subclass of `OpenAIService` in its place whose two sends, text and vision, answer from what the case staged by prompt id (`answer(promptId, …)`: text, an object written as JSON, an `Error` to reject with, or a function of the prompt, which may answer later), and whose SDK load hands back a client that throws if called, so no vendor's code is loaded and nothing leaves the page. Everything above the transport is the app's own: the stored keys' read, the façade's bring-up and tear-down, the prompt registry, the answer's parser and the strategy's choice of provider. The handle lists each prompt sent, with its rendered words and its images (`sent`, `sentFor(promptId)`); a prompt no answer was staged for is listed in `unanswered` and rejects naming it. The rejection reaches a case only where the app lets it through: the category suggestion, the batch categorization, the tag suggestion and the CSV mapping answer a default over it (`runOrDefault` in `cloud-llm-provider.base.ts`), so a case about one of those expects `unanswered` empty. The vision send reads its signal before it asks and again once the answer is in, so an answer held back past an abort is not handed to the app; the text send is given no signal. The stand-in comes up only for an account that stores an OpenAI key, as the real one does, and `storeStandInKey` writes one where `ProviderKeyService` reads it. `holdKeyRead()` stands in front of that read through the TestBed's `FirestoreService` and holds it open until `release()`, when the real read runs; `asked()` counts the reads made. `provider-stand-in.smoke.spec.ts` holds it on the emulators: Smart Search answered with staged filters through `NlSearchService`, a receipt scan answered through `AIStrategyService.processReceipt` with the photo among the sent images, an account with no key and an unstaged prompt, a category suggestion with no answer staged that answers the default and is listed in `unanswered`, a scan aborted while its answer was held, and a bring-up that waits on a held key read. Three cases of `routes-arrival.smoke.spec.ts` use it on the real routes: Smart Search's *apply filters*, `/ai?section=api-keys` over a held key read, and the add form's own scan of a photo of two receipts, which stages `receiptParse`, `multiImageReceipts` and `categorizeTransactions`. The TestBed's location keeps a navigation's state to itself, so a case that needs a freshly opened wizard to take a hand-off lays the state into the window's `history` as the move starts, as that case does ([ADR 0315](ADR/0315-one-helper-reads-each-job-the-provider-stand-in-reaches-three-pages-and-the-audit-seed-takes-three-flags.md)). |
| `BUSY_BUTTONS`, `busyArcRatios(button)`, `expectBusyArcSeen(theme, button, render, label)`, `expectBusyArcRecorded(theme, button, render, label, measured)` | `busy-control.ts` | The controls that say `aria-busy` while they wait, and whether the arc of the spinner most of them draw can be seen. `BUSY_BUTTONS` lists the nineteen by the file their markup is in, a template or the component's source where the template is inline, with how each stands while busy: *filled, stays enabled* (three: the feedback dialog's Send and the budget and transaction forms' submits), *filled, disabled* or *not filled*. `npm run busy:check` (`scripts/check-busy-list.mjs`, in CI's static job after its `--self-test`) holds the list to the sources: it counts the `aria-busy` bindings of every template and every source that is not a spec (`[attr.aria-busy]`, `[aria-busy]`, `[ariaBusy]` and the interpolated `attr.aria-busy="{{ … }}"`), comments stepped over with strings and regex literals kept, and fails a file with more bindings than rows, a row with no binding left, a control listed twice, a *filled, stays enabled* row whose spec beside it never calls `expectBusyArcSeen`, and a *filled, disabled* row whose file draws a spinner and whose spec never calls `expectBusyArcRecorded`. It compares counts by file, so which row stands for which binding, and whether a standing is true, stay the author's. `busyArcRatios` gives each arc's contrast against the fill painted under the button, a translucent arc composited over that fill (`paintedStroke`) and the still arc a spinner holds faded out left aside, and `expectBusyArcSeen` holds a button that stays enabled to 3:1 in light and in dark, where the arc would otherwise be the primary colour on a primary fill. A new control of that standing takes a row in the list and one `expectBusyArcSeen` call in its own spec. `expectBusyArcRecorded` holds the arc of one that is disabled while busy to the contrast `measured` records for light and dark, less 0.1, and asks for no 3:1; the readings are in [accessibility.md](accessibility.md#accessible-names-come-from-the-catalog) (#693). |
| `amountRow(first, second)`, `fieldOfControl(root, control)`, `readAmountRow`, `readLabel`, `expectFieldLabelWhole` | `amount-row.ts` | A row of two fields that `_amount-row.scss` lays side by side where there is room and one under the other where there is not. Each form's spec draws its own dialog and hands the two fields over; `expectStacked`, `expectSideBySide` and `expectLabelsWhole` then read the row one way in every form, each label in its catalog's words and no wider than its box. Use it for any row that takes the `amount-row` mixin; a third member of the row, a remove button say, is read in the form's own spec (#645). |
| `describeSavedAnswerPin(stage)`, `firstFace(element)` | `saved-answer-pin.ts` | The pin on a saved answer's row, called inside the describe of each list that draws the rows (the saved answers page, Smart Search's own list): the pressed pin drawn in the filled face and the other in the outlined, in every palette, a press swapping the face and `aria-pressed` together, and the name, the ligature, the hidden glyph and both boxes kept either way. `stage` runs before each case and stores one pinned and one unpinned answer. A third list of the rows calls it too (#673). |
| `endPast(outer, inner)`, `gapAfter(row, before, after)`, `insideEndPast(scroller, inner)`, `scrollToInlineEnd(scroller)` | `inline-edges.ts` | A row's end edge, read by the row's own direction, so one case runs left-to-right and right-to-left: how far a box's end runs past another's, the room between two neighbours, the same against a scroller's inside as scrolled now, and a scroll to the end of the line, whose `scrollLeft` falls below 0 in a right-to-left scroller. Use them wherever a case would subtract one box's right edge from another's (#693). |
| `silenceFirebaseWarnings()`, `firstSilencing()` | `silence-firebase-warnings.ts` | AngularFire's injection-context lines, called at module scope by each file that prints them (*The noise floor*, below). `firstSilencing` answers what the stand-in `console.warn` saw on the bundle's first call, the one that spends the one-time advisory before any spec can spy on the console: the lines it dropped and the lines it passed on. `silence-firebase-warnings.smoke.spec.ts` holds it to one line dropped and none of AngularFire's passed on, so an advisory whose wording changed fails there (#621). |
| The page guard; `pageSnapshot`, `pageChanges`, `putPageBack`, `settlePage`, `leftBehindFailure`, `seedReporter`, `stampHostScheme` | `page-guard.ts`, imported by `src/test-main.ts` alone; `page-state.ts` | Gives `<html>` its theme class before the first spec, puts the page back before every spec of every run and fails the run a spec left changed, and prints a failing run's seed (*The page guard*, below). No spec imports the guard; `page-state.ts` registers nothing, so `page-state.spec.ts` calls each of its functions on the page as it stands. |
| `withEveryCardShown(root, pass)` | `features/ai/import/transaction-preview-table/transaction-preview-table.testing.ts`, beside the review card | A pass over the whole review list. The list clips at its `70dvh` cap, about two cards in Karma's frame, and axe takes a clipped card as off screen; this lets the list out to its full height for the pass, checks that every card then sits inside the container, and puts the cap back. It throws when there is no review list under `root`. |
| `focusWhenRendered(context, target, { onlyIfDropped, from })` | `shared/utils/focus-when-rendered.ts`, app code | Focus on the first of `target`'s selectors, one selector or a list of fallbacks, found under the host once the next render has settled; or on an element given as itself or by a function read at that render, wherever it stands, for a surface whose heading is outside its host (`pageHeadingOf(host)` beside it answers the `h1.page-title` of the page a host is drawn in; [ADR 0299](ADR/0299-every-pages-retry-keeps-focus-on-a-heading-while-its-read-is-out.md)). Without options it moves focus wherever focus is by then: the review card, the filter panel's Clear all, keyboard-applied suggestion and save-search box, the dashboard layout settings and the split parts call it so. With `onlyIfDropped` it moves focus only when focus has fallen to the page (`focusDropped`) or was left inside `from`, and leaves it wherever else the reader has put it: the household page, with the switcher as `from` after a switch, and its sections, the plans section with the control an action was taken from as `from`; the receipt viewer and the note translation lens, each with its own host as `from`; the upload area's pick, its file remove when focus was in the area as it was pressed, and its photo move, whose menu returns focus by itself and which fills in only where the render dropped it; and the transaction list after a delete, and after Undo with the notice as `from` when focus is in it. Thirty-nine app files call it, and lint refuses a `.focus()` inside an `afterNextRender` hook anywhere else (`RENDER_HOOK_FOCUS_SELECTOR` in `eslint.config.js`); a focus a hook reaches through a method is not read, as Upcoming Bills' row focus is not. Every caller drops the repeats of Enter and Space held down across the hand-off until a keyup or a fresh keydown of either, so a held Enter presses once. Its guard listens on the window in the capture phase: zone.js runs every capture listener of one event on one target from a single native listener, registered with the first one's options, and the CDK's `InputModalityDetector` registers the document's keydown as passive before any control renders, so a `preventDefault` in a capture listener on the document does nothing. A press whose focus something else carries, as a menu's return does, stands the same guard through `dropRepeatsOfHeldKey(context)`, exported beside it, which the upload area's move calls ([ADR 0261](ADR/0261-a-photos-moves-sit-in-a-row-menu-and-the-upload-areas-hover-looks-are-a-mouses.md)). `focus-when-rendered.spec.ts` holds where focus lands, `onlyIfDropped`, the held key, with and without a hand-off, and the hand-off a destroyed component takes with it. It is the only copy: `household-focus.ts` and the four components that kept their own no longer do ([ADR 0194](ADR/0194-one-painted-contrast-helper-and-one-focus-hand-off-a-card-is-scored-part-by-part-and-no-page-skips-a-heading-level.md), [ADR 0201](ADR/0201-focus-goes-through-one-helper-one-indicator-marks-every-material-control-a-picker-gives-focus-back-to-its-menus-button-focus-after-a-delete-follows-the-row-that-followed-and-nothing-focused-stays-under-the-undo-notice.md)). |
| `holdFocusWhenRendered(context, target, previous?, { scrollTo })`, `inView(element)`, `holdsFocus(region)` | `shared/utils/focus-when-rendered.ts`, app code | The hold every *Retry* makes while its read is out, and the two questions asked around it. The hold stands focus on `target` only where the press held it, without a scroll unless `scrollTo` is set, releases `previous`, and answers a `FocusHold`: `standing()` is the heading while the focus on it is the hold's own, null where the hold never landed, once focus has left the heading or a pointer was pressed on it, and once released; `pressInView()` is whether the control the press was made from, or, once it has gone, the spot it stood on moved by the scroll since the press's render, is in view; `release()` ends it. A landing passes the hold as `held:` to `focusWhenRendered`, which then moves on only focus the hold put on the heading, and focuses a landing that is out of view with `preventScroll` while the press is in view. `inView` reads an element's box against the window and every ancestor that clips it, each less its `scroll-padding-top`. `holdsFocus` is whether focus is on or inside a region, null answering false; it replaces the copies four components kept. `focus-when-rendered.spec.ts` holds each, under *holdFocusWhenRendered*, *inView* and *holdsFocus*, in a host of the spec's own that scrolls ([ADR 0308](ADR/0308-a-landing-moves-only-the-focus-its-hold-put-there-and-leaves-the-page-with-the-reader.md)). |
| `focusDropped()` | `core/utils/focus.utils.ts`, app code | Whether focus has fallen to the page: `document.activeElement` is `null` or `<body>`, as it is once the element holding it is removed. The dialogs' return to a menu's button, `focusWhenRendered`'s `onlyIfDropped`, the household page, the transactions page and the transaction list read it. |

### A delete that waits, in a spec

A confirmed delete waits out its Undo window in `PendingDeleteService`, kept
on the device and held by a Web Lock until it settles
([ADR 0203](ADR/0203-a-confirmed-delete-outlives-its-page-the-reader-sets-how-long-undo-waits-and-the-count-knows-what-it-counted.md)).
Most specs get the service from a stand-in: `provideNoPendingDelete()`
(*One helper per job*), or a spy object with the members the spec reads, as
`keyboard-shortcut.service.spec.ts` stands it in with `undoWaiting` alone.
A spec that builds the real one gives its doubles what the service reads:

- **`MatDialog`**: `openDialogs`, `afterOpened` and `afterAllClosed`. The
  service subscribes to both streams as it is built, so the window stands
  still while a dialog is open, and reads `openDialogs.length` as
  each window starts. `transactions.component.spec.ts` and
  `add-affordance.spec.ts` build it through `TransactionsComponent`, so their
  doubles carry all three; without them every case of `add-affordance.spec.ts`
  fails in the service's constructor. `pending-delete.service.spec.ts` opens
  real dialogs through the app's one `MatDialog` instead.
- **`AuthService`**: `currentUser`, which `defer` reads for the account's
  window (`effectiveUndoWindowMs(currentUser()?.preferences)`), and `userId`
  and `stillSignedInAs`, which the finish asks before it sends a delete.
  `MockAuthService`'s `stillSignedInAs` answers from its `userId()`; a case
  spies on it to move the session apart from the signal.
- **`LOCK_MANAGER`**, the token the service and the resume read the
  browser's Web Locks through. Each delete spec keeps a `FakeLocks` of its
  own, a lock manager by shape: `pending-delete.service.spec.ts`'s grants a
  request a turn after it is made, or leaves it waiting, or refuses it, as
  the case says, and drops a waiting request whose signal aborts, as the
  browser does (`heedsSignal`, off for the one case that plays a late
  grant); `pending-delete-resume.spec.ts`'s grants as one origin's tabs
  share a name and answers an `ifAvailable` request null at once while the
  name is held, as the browser's does. A case about the browser's own locks
  hands in `navigator.locks` and reads what it holds through
  `navigator.locks.query()`, a real task at a time (*leaves a record another
  tab holds in the browser's own Web Locks, without waiting for it*); `null`
  stands for a browser with none. A describe that provides no lock manager
  runs on the token's default, the browser's own, as *PendingDeleteService,
  in each catalog* does.
- **The kept delete**: each case removes the account's key
  (`keptDeletesKey(uid)`) from local storage, in a describe's outermost
  `afterEach` and not one nested describe's: a case that leaves its page
  with a delete still running keeps the record, and
  `transactions.component.spec.ts` once left one for whichever case next
  counted the account's records, and the resume spec keeps
  accounts of its own, `resume-spec-account` and `resume-spec-other`, so a
  key another spec left is never one it reads.

The Undo notice is held the same way, over its real service:
`notification.service.spec.ts` spies `document.addEventListener` and
`removeEventListener` with `callThrough` and reads the `focusin`,
`mousedown` and `click` listeners a notice with an action adds as it opens
and takes off as it goes, with the body's `action-notice-shown` mark; a
case builds the service in a child `EnvironmentInjector` and destroys it
with the notice still up (*drops its mark and stops listening when its
injector is destroyed with the notice still up*); and a message run to three
lines or more gets room as tall as the notice. For a notice given a
length and opened under a resting pointer, the same spies read the three
document listeners that can let it go, `pointermove`, `pointerdown` and
`keydown`: added outside Angular, and all three taken off once one of
them has let the notice go, once it is taken down and once another has
opened in its place. That the press and the key are heard in the capture
phase is read by dispatching each on a control that stops it from
travelling on. The capture-phase `pointermove` listener that waits for
the pointer's first move since the notice was raised is read apart from
those three, by its capture phase: added outside Angular as the notice is
raised on a device whose pointer hovers, taken off at the first move or
as the notice goes, and never added with no hovering pointer or no
length. A case that means the browser's own `pointerenter` sends it with
no `pointermove` before it, and one that means the pointer coming over
the notice sends the move first
([ADR 0270](ADR/0270-a-press-elsewhere-or-a-key-lets-go-a-notice-held-where-it-opened.md)). `main-layout.component.spec.ts`'s
*MainLayoutComponent, its real bottom nav under a notice on a phone* renders
the shell's own bar under a real notice, with `AnnouncerService` a spy and
`--safe-bottom` set to 34px by hand for a home indicator. Its
`BreakpointObserver` stand-in answers Material's
`Breakpoints.HandsetPortrait` from a switch, `handsetPortrait`: a match
unless a case turns it off, so the notice's pane carries Material's handset
mark, as on a portrait phone, or is left unmarked, as in a window under
600px that is wider than it is tall. The bar's pass-through keys on
neither: it follows the shell's own `bottom-nav-shown`, and
`expectTapsToReachTheBar` holds it under both answers. The notice's two
rules in `vw` are read as
[A rule in `vw` is read in a window of its own](#a-rule-in-vw-is-read-in-a-window-of-its-own)
says.

`KeyboardShortcutService` looks `PendingDeleteService` up through its
injector when Ctrl/Cmd+Z is pressed, never as it is built, so a spec that
builds the real shortcut service needs no delete double unless it presses
the key; `main-layout.component.spec.ts` spies `handleUndoHotkey` with the
other hotkeys. On the emulators, `delete-undo.smoke.spec.ts` presses a key
where focus stands (`pressWhereFocused`), its keydown bubbling to the
document's listeners, with the legacy `keyCode` a dialog reads to close on
Escape. Its palette case waits out the account's window in real time, and
first expects that window to be the shortest one offered, ten seconds:
`effectiveUndoWindowMs` takes only an offered length, and
`jasmine.clock()` would fake the service's own timer and the Firestore
SDK's timers with it. Its top-level `afterEach` flushes what still waits,
deletes the case's client and removes the account's kept key.
`app.config.spec.ts`'s *armPendingDeleteResume* describe holds
what the start arms. The `provideAppInitializer` lines in `appConfig` that
call it, `armLedgerSweep` and the notification taps' are held by one case,
which runs every initializer of `appConfig` in an injector that gives out
only `Injector`: the three armings run, and each of the others is refused
at its first `inject`
([ADR 0312](ADR/0312-undo-over-a-row-the-resume-took-says-it-came-too-late-a-settled-delete-takes-its-lock-request-back-the-lock-screen-keeps-clear-of-the-insets-and-a-stored-scopes-category-id-is-bounded.md)). On the emulators,
`delete-undo.smoke.spec.ts` plays a page closed inside the window and a
device with no connection
([emulator-blind-spots.md](emulator-blind-spots.md#a-page-that-closes-inside-the-undo-window-557)).

## Five traps that cost a day each

### Angular 22: an undeclared change-detection strategy is OnPush

A spec that flips a plain spy's return value and calls `detectChanges()` will
not see the change: the view has no signal dependency to mark it dirty.
`markForCheck()` does not reliably help either. Drive the binding through a
`signal()` the template actually reads — either the component's own signal, or
a signal-shaped stub property. The real service exposes `isAtLimit` as a
signal, so the stub does too, and the view re-renders on the
`detectChanges()` after the set:

```ts
const atLimit = signal(false);
quota = jasmine.createSpyObj('ReceiptQuotaService', ['refreshCount'], {
  isAtLimit: atLimit,
});
atLimit.set(true);
fixture.detectChanges();
```

Use `TestBed.tick()`, never `flushEffects()`.

### A `computed()` over plain service methods memoizes forever

`computed(() => this.service.someMethod())` has an **empty** dependency set. It
evaluates once and never again, so changing the spy afterwards can never reach
it. If the suite's `beforeEach` already rendered the component, the value is
already frozen. Create a fresh component after arranging the spies:

```ts
function statusWith(): string {
  return TestBed.createComponent(AiSettingsPageComponent).componentInstance.aiStatusText();
}
```

### Templates are type-checked only by `ng build`

`ng test` is JIT. A template reading a private member passes every spec and
breaks `ng serve` with TS2341. **Run `npm run build` after any change that
un-blanks a template or adds a binding.**

Un-blanking also has a second gate: dropping `NO_ERRORS_SCHEMA` can surface a
`Mat*Module` in an `imports:` array whose selector the template never uses,
which `npm run material:check` fails (ADR 0128). Run it too. The same script
holds a second rule (ADR 0178, widened by ADR 0180): a `<mat-select>` whose
body offers an option bound `[value]="null"` or `[value]="undefined"` must
carry `canSelectNullableOptions`, or Material reads that option as a reset and
the field shows empty, its label unfloated, while the model holds `null` or
`undefined`. A spec that renders such a field reads the trigger's text
(`.mat-mdc-select-value`) and whether the label floats, since a model
assertion passes either way. A third rule ([ADR 0191](ADR/0191-sorts-reminders-the-filter-dates-and-an-open-calendar-follow-the-readers-language-the-taxonomy-declares-only-what-is-sent-and-the-budgets-page-follows-its-tab-while-open.md)) fails a component whose
template declares a `<mat-datepicker>` without `RelabelOpenCalendarDirective`
in its `imports`: the directive gives a calendar open across a change of
language its close button in the new one, and a host that leaves the import
out fails in silence. A calendar created in code, through `createComponent(`
or `new ComponentPortal(` with `MatDatepicker`, fails unless the call names
the directive in its `directives`, and a range picker fails wherever it
stands, since the directive relabels none of its labels
([ADR 0206](ADR/0206-a-categorizers-answer-names-the-ai-an-edit-takes-its-doubt-with-it-a-reminder-pending-this-morning-follows-the-language-the-taxonomy-is-typed-and-the-single-key-shortcuts-can-be-turned-off.md)).
A fourth rule fails a card part (`mat-card-title`, `mat-card-subtitle`,
`mat-card-header` or `mat-card-content`) whose `class` holds a Tailwind
utility Material's card sheet overrides in the built app: the build links
the global sheet before the sheets components add, so Material wins a tie
there, while Karma links the global sheet last and the utility wins in every
spec, so a look a spec pins is not the look the app shows. The sign-in
title read 22px at weight 400 in the app while its spec read 24px and 700
([ADR 0202](ADR/0202-a-models-headings-sit-under-the-cards-title-every-card-title-and-settings-section-is-a-heading-a-page-opens-at-h1-and-a-title-or-a-link-looks-like-the-others-of-its-kind.md)).
For that rule the script reads Material's card rules from the installed
`card.mjs`, and what each utility sets, and how heavy its selector is, from
the installed `tailwindcss` run over `tailwind.config.js`, with `postcss`.
The script's `--self-test` runs 104 cases across the four rules.

### A real reload aborts the whole run

Karma ends the run the moment a spec reloads the page — "Some of your tests
did a full page reload!" — and every result after it is lost. The app reloads
on an account change it did not start ([auth.md](auth.md#an-account-change-this-page-did-not-start),
ADR 0163), from inside the auth-state listener, which fires whenever the SDK
calls back, not when a spec chooses. So the reload sits behind a root token,
`PAGE_RELOAD` (`core/services/page-reload.ts`), and **every TestBed that
builds the real `AuthService` provides a double for it**. Nine suites do
today:

- `auth.service.spec.ts`: a `reload` spy in the outer providers, and `null`
  in the one child injector that stands for a device;
- `auth.service.smoke.spec.ts`: a spy in `stubProviders()`, which every block
  spreads. A block that lists its providers inline falls back to the real
  factory, and its first account change reloads the run away;
- `analytics.service.smoke.spec.ts`: an inert function, since it signs in
  once and never switches;
- `security-settings.component.smoke.spec.ts`: an inert function, its one
  case signing in once on a client of its own;
- `degraded-profile-lock.smoke.spec.ts`: a spy in `configure()`. Each case
  signs its own client in before the TestBed builds anything, so the
  listener's first delivery is never an account change;
- `dashboard-layout.service.spec.ts`: a spy in its *over the real
  AuthService* block;
- `delete-undo.smoke.spec.ts`: a spy in *keeps a waiting delete through a
  sign-out the page did not start, sends nothing, and makes it at the next
  sign-in*, the one case that builds the real service, in an injector over
  the case's own client.
- `routes-arrival.smoke.spec.ts`: a spy in `configure()`, for every case,
  though only the guard's, the household sign-out's and the walk's build
  the real service.
- `profile-settings.component.smoke.spec.ts`: an inert function, each of
  its three cases signing in once on a client of its own.

Every other suite provides an `AuthService` double and never builds the
listener. A tenth that builds the real one must provide the token too.
`page-reload.spec.ts` hands the factory a fake location, and never calls the
function the root injector resolves.

**A second door to the same reload: *Reload page*.** Once the Firestore
client has shut down, every failed state and the shell's stale line offer
a button that calls `ClientGoneService.reload()`, which is `PAGE_RELOAD`
([page-states.md](page-states.md#a-client-that-shut-down),
[ADR 0251](ADR/0251-a-failed-read-on-a-client-that-shut-down-offers-a-reload-everywhere.md)).
**Any spec that marks the client gone and can press that button provides
a double**, a spy where the press is the point and `null` to stand for a
device: `client-gone.service.spec.ts`, `load-failed.component.spec.ts`,
`stale-line.component.spec.ts`, the transaction list's, the transactions
page's, the Patterns tab's and Monthly's specs, `failed-reads.spec.ts`
and `failed-reads.smoke.spec.ts`. `household.component.spec.ts` stands a
double of `ClientGoneService` itself in its place. A spec that only mounts
a failed state on a running client needs neither: reading
`ClientGoneService` builds no Firestore client, and nothing there reloads.

### Under zone.js, `window` never hears a ZoneAwarePromise rejection

Karma runs in **zone mode** here: `src/test-main.ts`, the copy of the karma
builder's test-bed init that `test-main:check` holds to it, provides
`provideZoneChangeDetection()`, so Angular-compiled code runs on zone.js's
`ZoneAwarePromise`. A rejection nobody catches is reported by zone.js, not by
the browser. zone.js does re-dispatch it to `window`, as a
`PromiseRejectionEvent` built without its `promise`; the constructor throws,
and an empty `catch` swallows the throw. So a spec listening for
`unhandledrejection` on `window` hears nothing, and passes whether the code
caught the rejection or not.

The rejection goes one of two ways, by the zone the rejecting code ran in:

- **Inside the Angular zone**, to `NgZone.onError`. TestBed's error handler
  rethrows it as a global error when nothing awaits `whenStable`, so it lands
  on whichever spec is running, or as Karma's *An error was thrown in
  afterAll*, and it can end the run on a disconnect. No spec fails where the
  defect is.
- **Outside it**, in the zone a spec body runs in, to `console.error`, as the
  bare value with no prefix.

An effect runs in the zone that was current when `effect()` was called,
whichever flush runs it: Angular stores `Zone.current` on the effect node and
flushes it under `zone.run`. So:

| Code | Reports on |
|---|---|
| a component's effect, created by `TestBed.createComponent` inside NgZone | `NgZone.onError`, even when `TestBed.tick()` flushes it |
| a root service's effect, created by `TestBed.inject` in the spec body | `console.error`, even under `fixture.detectChanges()` |
| a template binding or a lifecycle hook | the flush's zone: `fixture.detectChanges()` and the scheduler's tick run inside NgZone, `TestBed.tick()` in its caller's |
| a template event | the zone its listener was registered in |
| the spec body and its awaited continuations | `console.error` |

A case that proves nothing went unhandled listens where its code reports: a
console spy, or a subscription to `TestBed.inject(NgZone).onError`. An
`onError` detector records `NgZone.isInAngularZone()` at the call as its
positive control, since a call that ran anywhere else would pass on an
`onError` that had no chance to fire, and a case that cannot say which zone
its code ran in subscribes both. `household.component.spec.ts`'s *lets a
failed tidy pass without a word* is the model. Its set-up, then, once it has
rendered, let the task run and unsubscribed in a `finally`, its
expectations:

```ts
const zoneErrors: unknown[] = [];
const subscription = TestBed.inject(NgZone).onError.subscribe(error => zoneErrors.push(error));
const consoleError = spyOn(console, 'error');
const inAngularZone: boolean[] = [];
service.tidyEndedMemberships.and.callFake(() => {
  inAngularZone.push(NgZone.isInAngularZone());
  return Promise.reject(new Error('permission-denied'));
});
```

```ts
expect(inAngularZone).withContext('the tidy ran in the zone onError reports for').toEqual([true]);
expect(zoneErrors).toEqual([]);
expect(consoleError).not.toHaveBeenCalled();
```

An Observable's error takes the same road. RxJS reports an error that no
subscriber handles from a `setTimeout` in the zone the error arrived in, and
AngularFire's `ɵzoneWrap` runs every listener callback inside the Angular
zone, so a live read that fails with no error callback lands on
`NgZone.onError`. In the app the bootstrap hands that to the
`GlobalErrorHandler`; under TestBed the fixture subscribes to `onError`
itself and rethrows, so an `ErrorHandler` double never hears a zone error
there, and a read left unhandled ends the run on Karma's *An error was
thrown in afterAll* and a disconnect. `dashboard.component.spec.ts`'s *a
live read that fails* is the second model: its fake listener delivers the
failure inside `NgZone.run`, as AngularFire does, and records
`NgZone.isInAngularZone()` there as the positive control; each case then
lets a macrotask pass and expects nothing on `NgZone.onError`, the
`ErrorHandler` double or `console.error`. The double stays for any other
path. A case that is red this way takes the whole run down with it, so its
red is read in a focused run
([ADR 0196](ADR/0196-sibling-controls-say-what-they-act-on-a-name-holds-its-shown-words-a-focused-button-shows-an-indicator-inside-it-focus-stays-in-the-list-after-a-delete-and-a-failed-dashboard-read-is-quiet.md)).

The *a listener that stops* describes of six services' specs (the
categories', the goals', the insight snapshot's, the recurring rules', the
saved answers' and the search history's) follow the same model for a read
that ends quietly: a stand-in listener (`failingListener`, in
`core/services/testing/failing-listener.ts`) delivers each stop inside
`NgZone.run`, as AngularFire does, the service's own line is held through
`quietConsole`, and nothing reaches `NgZone.onError`. That a listener was
let go is read off its stand-in's subject, whose `observed` turns false
(`household-ledger.service.spec.ts`). Those describes hold the stops that
still end a read: one before its first answer, a refusal and an abort. A
failure after the answer ends nothing now, and each of those services has
a second describe for it, *a read held through a late stop*
([below](#a-read-that-fails-at-its-listener)). On
the emulators the stop is real: a case `terminate()`s a client of its own,
deleted in `afterEach`
([emulator-blind-spots.md](emulator-blind-spots.md#a-firestore-that-shuts-down-under-a-page-557),
[ADR 0204](ADR/0204-a-read-that-stops-ends-quietly-at-its-source-and-keeps-what-the-page-showed-and-the-server-sweeps-the-receipts-nothing-names.md)).

**A native promise is the exception.** `share-target-sw.spec.ts` evaluates
the service worker's source natively, outside anything zone.js patched, and
there `window` does hear a rejection. It listens for none today; a spec of
that shape that must would take a scoped exemption, not a looser rule.

A spec-only `no-restricted-syntax` block in `eslint.config.js` bans the
listener: the event names as a string literal (`'unhandledrejection'`,
`'rejectionhandled'`, in `addEventListener`, `fromEvent` or a constant) and
as an `on…` handler property. `lint-guards:check` holds it for the specs
([ADR 0182](ADR/0182-a-control-reads-in-the-accounts-language-and-date-format-and-nothing-re-provides-materials-adapter-or-words.md),
after [ADR 0138](ADR/0138-a-plugin-call-nothing-implements-is-the-developers-failure-not-the-users.md),
which met the same silence at boot).

## A read that fails at its listener

A page that says its read failed ([page-states.md](page-states.md#failed),
[ADR 0214](ADR/0214-a-read-that-fails-before-it-answers-says-so-with-a-retry-and-a-client-that-shut-down-sends-the-reader-to-a-reload.md))
is held at three tiers, and each has one file to add a new surface to.

**The stand-in.** `failingListener()`, in
`core/services/testing/failing-listener.ts`, answers what
`FirestoreService.subscribeToCollection` would, or, for a read a service
holds, `subscribeToCollectionAnswers`:

| Member | What it is |
|---|---|
| `stream` | the observable the spec hands to the service for `subscribeToCollection`: the rows alone |
| `answers` | the same listener for `subscribeToCollectionAnswers`: each snapshot as a `HeldAnswer`, saying whether the server gave it |
| `emit(rows)` | delivers a later snapshot, as the server's |
| `tell(answer)` | delivers one as it is: from the cache (`fromCache(rows)`), or a repeat of the rows before it |
| `fail(error)` | delivers an error inside `NgZone.run`, where AngularFire runs every callback |
| `inAngularZone` | one entry per `fail`, whether it ran inside the zone: the positive control |

Called with rows it emits them as it opens, as the server's; called with
none it opens silent, which is a read that has not answered. `emit`, `tell`
and `fail` throw until something has subscribed. Beside it,
`answeredByServer(stream)` turns a plain stand-in, `of(rows)` for one,
into what `subscribeToCollectionAnswers` answers, and `fromServer(rows)`
and `fromCache(rows)` make one answer.

**A read held through a late stop.** `expectHeldUntilTheServerAnswers()`,
in `core/services/testing/held-read.ts`, drives one read a service holds
in `StaleReadsService.hold` over two failing listeners
([page-states.md](page-states.md#stale),
[ADR 0252](ADR/0252-a-live-read-that-stops-after-it-answered-keeps-its-rows-and-the-shell-says-they-may-be-old.md),
[ADR 0309](ADR/0309-the-stale-mark-clears-on-the-servers-answer-the-alerts-sentences-are-joined-and-the-cards-wait-for-a-first-read.md)).
It is handed the `subscribeToCollectionAnswers` spy, the service's read,
the first rows and newer ones, the owner and the read's words as the
warning names them, and optionally the service's signal. It answers, fails
the listener with `unavailable`, and expects that the subscriber heard
neither an error nor a completion, the signal kept the very value it held,
the stop was warned of once under the owner's name and marked, and nothing
reached `NgZone.onError`; then calls `refresh()` and expects a second
listener. That listener gives the first rows again from the cache, which
reach the page and leave the mark and the refresh standing; a repeat of
them, which tells the page nothing; the newer rows from the server, which
clear the mark; and a repeat of those. Each of the nine services that hold
a read has a describe *a read held through a late stop* built on it. **A
service that wraps a new live read adds one case there.** The hold itself,
its refresh and the 15-second bound are `stale-reads.service.spec.ts`'s,
and the household's four held reads are driven in
`household.service.spec.ts`, over its own subjects.

**The pages, over real services.** `src/app/failed-reads.spec.ts` mounts
each page over its real service and `MockFirestoreService`, with
`subscribeToCollection` and `subscribeToCollectionAnswers` both spied and
answered by path from one queue: a listener lined up
for a collection is the next one that collection is asked for, and a
collection with none lined up answers an empty list. Two describes hold
the two kinds of surface:

- *A read that fails at its listener* runs one set of cases over a table
  of six surfaces: the Budgets, Recurring and Goals tabs, the category
  manager, the import history and the saved answers. Each reads the
  failed state with no empty state and no spinner on `unavailable` before
  an answer, nothing of a failure on `aborted` and `permission-denied`,
  the rows kept on a failure after an answer, a second listener opened by
  *Retry* with focus on the first control of what loaded, and focus back
  on *Retry* when the second read fails. Under *on its Retry* each runs
  `holdsFocusOnItsHeading`, the file's one helper for a held *Retry*, which
  takes the mount, the held read, the hold and the landing and declares
  four cases: focus on the heading while the retried read is out and on
  the landing after, back on *Retry* when it fails again, left where the
  reader moved it, and unmoved by a press made with focus elsewhere; and
  a fifth, the heading focused without a scroll, where the call passes
  `withoutScroll: true`, as every surface but the dashboard's four cards
  does. More run for every surface
  ([ADR 0308](ADR/0308-a-landing-moves-only-the-focus-its-hold-put-there-and-leaves-the-page-with-the-reader.md)):
  focus the reader held elsewhere at the press and then took to the heading
  stays, focus that left the heading and came back stays, a second failure
  leaves that reader too, the heading draws the app's one outline, solid,
  2px, offset 2px and clipped by nothing (`outlineClippedBy`), and, where
  the call names a `farLanding`, a landing staged out of view is focused
  with `preventScroll` and the page is not scrolled.
  Goals, Recurring and the category
  manager are mounted for it in a host of the spec's own, under a page
  header or inside an expansion panel; Reports, its comparison, Forecast
  and the dashboard's five *Retry* buttons call the same helper
  ([ADR 0299](ADR/0299-every-pages-retry-keeps-focus-on-a-heading-while-its-read-is-out.md)). Two more hold a client that goes
  under a retry: *offers Reload page, with focus on it, when the retried
  read finds the client gone, and the reload opens no listener*, and, with
  `PAGE_RELOAD` null, *hands focus to the sentence, which says to open the
  app again, when the retried read finds the client gone on a device*. The
  surfaces that name another door
  onto the same rows (`otherDoor`) add two cases: the rows that door
  already read shown in place of the failed state, and nothing said when
  that door's listener fails after the surface's own answered.
- *A period's read that fails at its listener* holds Reports, its
  Forecast tab and the dashboard, the dashboard's Recent Transactions
  card among them: the failed state in place of a figure of zero, the
  next period's failure not drawn over the period left, the tab strip
  kept when the period is changed over a client that shut down, and what
  each *Retry* opens again and where it leaves focus. On Reports' Analysis
  tab focus lands on the trend table's *Show as table* button, the first
  control of the body it loaded. On the Monthly tab it is read at two
  widths of the page, 320px, where the table's scroll region takes focus,
  and 1100px, where the table fits and the tab's label does
  ([page-states.md](page-states.md#retry-and-focus)). Under Reports,
  *in its comparison with last year (#640)* fails the prior-year read
  alone: the sentence and its own *Retry* under *Monthly Details*, an
  account with no rows a year ago read as before, silence over a refusal
  and an abort, the comparison kept on a failure after an answer, and
  focus at both widths. Under the dashboard, seven describes hold what
  [ADR 0253](ADR/0253-a-card-a-tab-and-a-comparison-say-what-they-could-not-read.md)
  decided: the Upcoming Bills and Budget Progress cards, the period's
  *Retry*, the weekly recap, what is published to the widget (a spy on
  `WidgetSnapshotService.publish`, from a cold open through a failure, a
  held *Retry*, a refusal and a mend), the AI Insights note, and the goals
  read ([dashboard.md](dashboard.md#failed-and-not-read)).

A new surface is one row of the first table: its component, its
collection, its sentence's key and a row to look for.

**The client itself.** `firestore.service.spec.ts`, *clientGone*, is a
unit spec over a real SDK client of its own whose host is a closed local
port: it reads the signal false before anything stops, true once a
terminated client ends an open listener or refuses a new one, and a
listener opened after that failing at once with `failed-precondition`.
It also holds the two one-shot reads that refuse there, `getPage` and
`countDocuments`: each rejects on a client known gone and asks the SDK for
nothing (a query the SDK would refuse as malformed rejects with the
shutdown's refusal instead), is still handed to the SDK on a running
client, and leaves the flag down over a `failed-precondition` of its own.
`client-gone.service.spec.ts` holds the flag and the reload, and
`period-totals.service.spec.ts`, *PeriodTotalsService over the real
FirestoreService, on a client that shut down*, the totals reaching
*unavailable* at once.

**On the emulators.** `failed-reads.smoke.spec.ts` has twenty-eight cases, each
on a client of its own that `afterEach` deletes, and each with a
`PAGE_RELOAD` spy, these among them:

- **Four on a terminated client:** the budgets page on a client terminated
  after its first load, the goals page on a client whose shutdown ended an
  open listener, the dashboard with no summary of zeros, chart or
  insights, and `/transactions`. Each shows its failed state with *Reload
  page* and no *Retry*, and a press reaches the spy once. A terminated
  client takes no further call and cannot be brought back, so nothing is
  retried there.
- **Three on a client that runs, with a failure the case makes.** The
  emulator has no way to end one listener of a healthy client with
  `unavailable`, so the case stands between the service and the SDK for
  the reads it names (`tapReads`) and fails those alone; every other read,
  and every later open of the named ones, is the SDK's own. *keeps the
  budgets shown when their listener stops after it answered, says so in
  the shell, and a Refresh brings a budget added since* reads the budgets
  from the emulator, fails that listener, adds a budget on the server and
  presses *Refresh*, which opens a real listener. *says the forecast is
  loading, then that it could not be loaded when its first read fails,
  and draws it after a Retry* and *says the comparison with last year
  could not be loaded when its first read fails, beside the months it
  has, and compares after a Retry* each press *Retry* to a success over
  seeded rows.
- **Three on `/household`'s memberships read**
  ([ADR 0267](ADR/0267-a-failed-memberships-read-is-unavailable-not-none.md)):
  a failed read with *Retry*, a client that shut down with *Reload
  page*, and *keeps the line under the title naming no household's
  members when the client shuts down under a page that had drawn the
  household*, the one road on which the memberships are kept while their
  read has failed. The helper the memberships cases share,
  `expectMembershipsUnavailable`, holds the line under the title to
  `household.subtitle` in each. `household.component.spec.ts` holds the
  same in *the line under the title while the page is unavailable*, four
  cases, two of them pins
  ([ADR 0275](ADR/0275-the-household-page-has-one-subtitle-when-its-memberships-failed-to-load.md)).
- **Three on focus, when the control that held it leaves by itself**
  ([ADR 0296](ADR/0296-a-control-that-leaves-by-itself-hands-its-focus-on.md)).
  Each reads `document.activeElement` once the hand-off has rested. *hands
  focus from the member view's email field to the notice's Reload page when
  the client shuts down under the open household* terminates the client.
  *hands focus from the member view's email field to the notice's Retry when
  a stand-in stops the memberships listener of a running client* fails,
  through `tapReads`, a listener that had answered. *hands focus from the
  transaction list's Retry, its first page failed by a stand-in on getPage,
  to the Reload page that takes its place when the client shuts down* fails
  the page by a spy and terminates the client, which a listener the page
  holds hears. The edge rows, the totals, Insights and a device's landings
  are the unit specs'.
- **Two refusals:** the budgets page left on its empty state, with no
  failed state, when the rules refuse its read; and *carries the rules' own
  permission-denied on a memberships index to the household page as the
  notice and a Retry, never the set-up form, for an account the auth double
  says is signed in*, which reads
  another account's index, the rules never refusing an owner their own
  ([ADR 0269](ADR/0269-a-memberships-read-refused-while-signed-in-is-unavailable.md)).
- **Three on a *Retry*'s hold**
  ([ADR 0299](ADR/0299-every-pages-retry-keeps-focus-on-a-heading-while-its-read-is-out.md)):
  the budgets page, the household's memberships and the transaction list
  each keep focus on the page's heading while the read their *Retry*
  reopened is out, and hand it to the usual landing once the emulator
  answers. `tapReads` has a `wait` mode for this, in which a named read
  opens no listener and stays silent, and its tap gained
  `answerWaiting()`, which opens the SDK's own listener under every read
  left waiting and says how many; the budgets' and the memberships' cases
  hold and answer their read with it. The transaction list's first page is
  no listener, so nothing `tapReads` wraps: a stand-in on `getPage` fails
  it, then holds the page *Retry* asks for again, then hands it to the
  emulator. Two more read the landings
  ([ADR 0308](ADR/0308-a-landing-moves-only-the-focus-its-hold-put-there-and-leaves-the-page-with-the-reader.md)):
  a reader who leaves the budgets page's heading and comes back to it is
  still on it once the emulator answers, and Reports' *Show as table*,
  below the shell's scroll container, takes focus where it stands and the
  page is not taken down to it.

### The other page states

- **Empty.** `shared/components/empty-state/empty-state-titles.spec.ts`
  holds every key a shell template passes to `app-empty-state`: each
  title in sentence case in en and present in ja and tc, each sentence
  ending with a terminal mark in three languages, or with a colon where
  it opens a list. Its two lists are written by hand; a new empty state
  adds its keys
  ([ADR 0216](ADR/0216-an-empty-state-is-a-sentence-case-title-one-sentence-and-a-button-and-a-new-account-is-not-told-to-adjust-filters-or-welcomed-back.md)).
- **Offline.** `app.smoke.spec.ts` reads the shell's offline line on
  every route it walks: `app-offline-line` the first element of the
  scroller, one `p.offline-line[role="status"]` in it, and not shown
  while online
  ([ADR 0215](ADR/0215-the-shell-says-offline-once-and-a-save-that-waits-says-so-and-may-be-closed.md)).
  `page-states.smoke.spec.ts`'s offline case reads the line's words
  exactly: `shell.offline` on `/budgets`, `shell.offlineNoSave` after a
  move to `/household` made while offline, and `shell.offline` again back
  on `/budgets`. The smoke lane serves keys, so the sentences themselves
  are counted by `offline-line.component.spec.ts` and
  `household.component.spec.ts`
  ([ADR 0254](ADR/0254-the-shell-promises-a-saved-change-only-where-one-can-be-saved.md)).
- **Stale.** The same walk reads the stale line on every route
  (`expectStaleLineSilent`): `app-stale-line` straight after the offline
  line and before the routed page, one `p.stale-line[role="status"]` in
  it, empty, with no button, no shown class and no height while nothing
  is marked. The line speaking is `stale-line.component.spec.ts`'s and
  the stale case of `failed-reads.smoke.spec.ts`'s.
- **A new account, at zero and waiting.** `page-states.smoke.spec.ts`
  has four cases on an anonymous account that holds nothing: the
  none-yet words on `/transactions`, a row once one is written and
  none-yet again once its delete is past its Undo window; `/data`'s held
  actions with a reason each, offered once a transaction is stored;
  Reports' *Export* held on a month with no row and offered once a row
  arrives; and a budget saved with the SDK's network disabled and the
  `offline` event dispatched, which reads as waiting, closes on *Close*
  with its notice, and is stored once the network is enabled. Its
  `afterEach` enables the network and dispatches `online` again if a
  case left either off
  ([ADR 0217](ADR/0217-an-action-with-nothing-to-act-on-is-disabled-with-its-reason-and-delete-all-stays-for-a-household-member.md)).

Both smoke files delete their per-case client in `afterEach`, as
[Six connections to the emulator](#six-connections-to-the-emulator) asks.

## Karma's window is 756 px

A real-template describe **cannot** prove a rule that starts at 768 px or
above — a desktop-only layout assertion will either fail or pass vacuously —
nor a phone query, which never fires in Karma's window, as
[ui-overflow.md](ui-overflow.md#g2--1fr-is-never-written-bare-and-minmax0-1fr-is-not-always-the-fix)
says of the goals grid (*since Karma's window is 756px*). Breakpoint behaviour is driven by stubbing
`BreakpointObserver`, not by resizing. A phone rule is read from the
stylesheet and laid on the nodes it styles instead, through `rulesUnder` and
`underRule` (*One helper per job*). A layout that reads its own room needs
neither: the budget dialog's period row wraps on its own width, not the
window's, so its spec sizes the host as the dialog is sized, sets the
account's text size on the root, and reads the live layout
([ui-overflow.md](ui-overflow.md)). Two kinds of rule need more than a
rule laid on its nodes, and each has a technique of its own, below.

### A rule in `vw` is read in a window of its own

`vw` reads Karma's 756px window, whatever width a host is held to. So a
rule sized by `vw` cannot act on a node a spec narrows, and a rule pinned
by its text does not show which of two rules wins. The notice's cap and
its floor are such rules, `max-width: calc(100vw - 16px)` and
`min-width: min(344px, calc(100vw - 16px))`
([layout.md](layout.md#the-notice-above-the-bar)), and
`main-layout.component.spec.ts` reads them through `inOwnWindow`, a helper
local to its describe *MainLayoutComponent, its real bottom nav under a
notice on a phone*:

- **An inline frame in standards mode.** The helper writes a document
  with a doctype into an `iframe` and fails unless its `compatMode` is
  `CSS1Compat`.
- **Every rule of the page's stylesheets, in their order**, copied into
  one sheet in the frame, Material's own for the notice among them: those
  are in the page only while a notice is up, so the copy is made from a
  live one. `@font-face` rules are left out, so the frame asks the server
  for no font ([Karma serves no fonts](#karma-serves-no-fonts)), and the
  copy's words take the pinned face.
- **A copy of the notice's overlay container**, imported into the frame's
  body.
- **A case sizes the frame** (`sizeTo(width, height)`), and `vw`, a
  computed style and a box then read that width through the whole cascade:
  320 by 568 for the cap, and 340, 360 and 568px wide for the floor.
- **The test page's `body { overflow-y: scroll; }` is taken off the
  frame's body.** Its 8px scrollbar took a 320px frame to 312px shown, and
  the container read 8 to 304 there.
- **The frame leaves the page afterwards**, whatever the case did.

The frame holds a copy of the notice and no shell, so it reads widths and
no taps; the taps are read on the live notice, with its overlay wrapper
held to 320px and cutting what leaves it, as a window's edge does
(`holdTo320`). The CSSOM writes a sum back sorted, `calc(100vw - 16px)` as
`calc(-16px + 100vw)`, so the case that pins the two rules' text compares
through `asWritten`, which sets a value on a detached element and reads it
back
([ADR 0236](ADR/0236-a-notice-stays-inside-the-window-and-lets-a-tap-through-to-the-bar-wherever-the-bar-shows.md)).

### A rule held through the cascade is written again last

`underRule` lays a found rule on its nodes as an inline style, and an
inline declaration stands above every selector. That is right for a rule
nothing else should beat, and wrong for one whose point is that another
rule beats it. The category breakdown's header from 768px is
`min-height: 56px`, and an open header's floor, 64px, outweighs it: laid
inline, the 56px would outrank the 64px and an open one-line row would read
56px, which no window of 768px shows.

`writtenLast(rules, fn)`, local to the header block of
`category-breakdown.component.spec.ts`, reads the rules from the sheet
(`rulesUnder`, `expectOneRule`) and writes them again, selectors kept, in a
sheet of its own at the end of `<head>`, outside any media query. Each
rule keeps its weight and gains the last place, so a rule from 768px is in
force in Karma's 756px window through the cascade, and one that still
loses to an earlier rule loses by weight. The helper fails unless its copy
stands after the sheet each rule came from, and takes the copy away when
the case ends. Two cases use it: *keeps an open one-line row at 64px over
the closed row's 56px and grows a wrapped name's open header to its lines
and 12px above and below them under the rules from 768px, written after
the breakdown's own, in a 326px tab in en at text size 1.3*, and, for
Material's own expanded rule written after the breakdown's, *takes an open
header's height from the breakdown's own rule by its weight, not its
place: with Material's expanded height written again after it, a wrapped
name's open header is still the height the name needs, in a 232px tab in
en at text size 1.3*. That case reads the header's computed `height`
through `computedStyleMap()`, since `getComputedStyle` answers the used
pixels and never `auto`. The block's closed case for the rules from 768px
still lays them with `underRule`, where nothing has to beat them
([ADR 0239](ADR/0239-an-expansion-header-grows-with-its-words-open-or-closed.md)).

## A 320px window is 280px of content

`.main-container` scrolls, and the app styles its scrollbar 8px wide, so in a
320px window whose page scrolls the shell's content is 280px: 320 less the
scrollbar less the shell's two 16px gutters. A phone with overlay scrollbars
gets 288px. **A spec that claims "a 320px window" holds at 280px**, the
narrower, and states its row's arithmetic in its describe's title: *its
horizon group in a 216px row, the 248px tab content at a 320px window less
16px padding a side*. The row is 216px in the spec, in the smoke and in the
app; it was 214px in a spec's page while a shared card class drew a 1px
border there that the app never drew (*A global rule that ties a Material
rule*, below; [ADR 0245](ADR/0245-a-cards-look-is-materials-and-no-global-rule-ties-a-material-rule.md)).
The rows the toggle
groups, the category manager and the period strip are measured in are
tabled in [layout.md](layout.md#a-320px-window-in-a-spec). A dialog is the
exception: on a phone it is the window's width with no page scrollbar beside
it, so the goal form's kind row is 272px, 320 less the dialog's 24px a side
([ADR 0211](ADR/0211-a-dialog-is-the-phones-width-and-above-it-takes-a-named-size-from-one-config.md)).

A case that passes at 288px can fail in a browser at 280: the category
manager's words-whole cases ran at 264px and passed on the old spacing, and
moved to 256px with a pin on the name's column that the old spacing fails
([ADR 0212](ADR/0212-a-page-stands-in-the-shells-frame-at-one-left-edge-with-one-reading-column-and-one-title-and-the-totals-follow-their-own-width.md#known-gaps)).

## A global rule that ties a Material rule

The build links the global sheet, `src/styles.scss`, in `<head>` before the
sheets Material's components add as they render; Karma links it at the end
of `<body>`, after them. So a global rule that weighs what a Material rule
weighs wins the tie in every spec and loses it in the app, and a look a spec
holds is not the look the app draws. `.elevation-card` was such a rule: on a
`mat-card` its 1px border and small shadow tied Material's `border-width: 0`
and shadow, so every spec's page drew them and the app drew neither, and the
Forecast header's row was 214px in a spec and 216px in the app. The class is
gone ([ADR 0245](ADR/0245-a-cards-look-is-materials-and-no-global-rule-ties-a-material-rule.md); *Templates are type-checked only by `ng build`* and *The
page a spec starts on* describe two older ties, with utilities).

**The rule.** A rule added to `src/styles.scss` over a Material selector
counts at least one class or element more than the Material rule it meets,
so it wins wherever the sheets stand: the dialogs' action row is
`mat-dialog-actions.mat-mdc-dialog-actions`, (0,1,1), against Material's
`.mat-mdc-dialog-actions`, (0,1,0); high contrast's card edge is
`.high-contrast .mat-mdc-card:not(.mat-mdc-card-outlined)::after`, (0,3,1),
against `.mat-mdc-card::after`, (0,1,1). The case that holds such a rule
reads it under the app's sheet order.

**`withAppCascade(fn)`** (`core/services/testing/app-cascade.ts`, from the
barrel) gives a spec that order. It finds the `<link rel="stylesheet">`
whose path ends in `/styles.css` and throws if there is none; copies its
parsed rules, as `cssText`, into a `<style>` prepended to `<head>`, ahead of
every component `<style>`, and throws unless the copy holds the sheet's
rules one for one, each with the same `cssText` (`firstRuleApart`, which
names the first rule that copied differently or went missing); disables
the link; runs `fn`; and in a `finally` enables the link and removes the
copy. `app-cascade.spec.ts` holds the copy rule for rule by that
comparison, a changed, a missing and an extra rule each told, and the link
back on after a return and after a throw.

**The sheet's one-class rules are swept by a table.**
`global-material-ties.spec.ts` lists the eighteen selectors of
`src/styles.scss` that name a Material class with one class's weight and
declare a property Material might declare too, renders each control, and
reads each declared property in Karma's order and in the app's. A value
that differs between the two orders is a tie the sheet order decides. A
first case finds the one-class rules in the sheet and fails on one the
table does not list, so a new rule joins the sweep or the case says why
not; another proves the method on a tie made for the purpose. The sweep
found none. A case reads under both
orders by running its reads twice:

```ts
read("in Karma's order");
withAppCascade(() => read("in the app's order"));
```

or by looping over the two, as `stat-card.component.spec.ts` does for the
card's fill, border, shadow and radius in each palette, and
`forecast.component.spec.ts`, *draws its card with no border and the shadow
a bare mat-card draws, in Karma's sheet order and in the app's*. The helper
is synchronous, so `fn` cannot `await`: a case nests `inPalette` inside it,
never `underRule`, which restores after an `await`. A rule under a phone
query is laid inline instead (as `stackedLook` lays the dialog row's stack),
which no sheet order moves, and its selector's weight is held by counting
it. `high-contrast.spec.ts`, the tab strip's spec, the dialog rows' cases
(through `readDialogActions`), the confirm dialog's, the period selector's,
the AI summary's, the insight narrative's, `/ai`'s, the transaction
form's and the sign-in card's read through it, and so do
`card-shape.spec.ts` and `glyph-size.spec.ts`. The sign-in card's spec kept
a helper of its own, `inTheAppSheetOrder`, until
[ADR 0265](ADR/0265-a-tinted-border-firms-in-high-contrast-through-one-mixin-the-sign-in-card-shows-one-edge-and-a-stroked-buttons-outline-is-one-colour-enabled-or-disabled.md).

A value a global rule only hands to Material, through a token, ties
nothing. The card's corner is carried that way: `mat.card-overrides` sets
Material's three container-shape tokens to `--radius-card`, and no rule on
`.mat-mdc-card` is written
([ADR 0264](ADR/0264-every-card-draws-one-corner-carried-by-one-token.md)).

## A component's stylesheet is read without rendering it

Some cases hold one rule in each of many components: that a card's class
declares no radius, that a box's tinted border firms under high contrast.
Rendering each component to reach the state that draws the box would need
its whole set-up, once a component. `core/services/testing/component-sheet.ts`
reads the stylesheet the compiler left on the component's definition
instead:

- **`componentCss(component)`** gives the compiled stylesheets as one text.
  The compiler leaves two placeholders for the renderer: the component's id
  in each scoping attribute, which takes a fixed scope here, and a
  namespace before each custom property's name, which is empty here as it
  is in the app.
- **`componentRules(component)`** parses that text into a constructed
  sheet and gives its style rules in order, media and container blocks
  walked into. A case reads a rule's selector and its declared value, a
  `var()` still a `var()`.
- **`mountUnderSheet(component, html)`** lays markup on the page under the
  sheet: a stand-in host carries the host attribute and every node of the
  markup the content attribute, so each rule styles what it styles in the
  app. The global sheet and the palette on `<html>` apply as they do to any
  fixture. Nothing of the component runs, so a state it adds in code is
  written into the markup as a class, and the case calls `remove()` in its
  `afterEach`.

Two specs stand on it:

- **`src/app/card-shape.spec.ts`**, *one corner for every card*. A host
  renders a `mat-card` of each appearance, a stat card on a page and one
  inside a card, and reads their corners under `withAppCascade`. Then, by
  `componentRules`, twenty-nine cases hold that a component's `mat-card`
  class declares no radius, so the token is what it draws, and sixteen
  that a `div` card's class declares `var(--radius-card)` and nothing
  else. A `mat-card` case also requires that the component's compiled
  template writes the class, so an entry for a class that does not exist
  fails where it would have passed for declaring no radius; a `div` card's
  case requires that the stylesheet names it. Each case is titled by the
  component's element name, `app-settings`, which a bundler leaves alone
  where it may rename the class. A new card's class goes into one of the
  two lists, `MATERIAL_CARDS` or `DRAWN_CARDS`.
- **`src/app/tinted-edge.spec.ts`**, *a tinted border*. Each box that takes
  the `tinted-edge` mixin is laid by `mountUnderSheet` and read in the four
  palettes once its own transition has settled: in the plain two the mix it
  always was, and in the high-contrast two `--border-primary`, opaque, at
  3:1 against the box's own painted fill, each stop of its gradient, a
  card's fill and the page. The three hover borders are read from the
  CSSOM (`hoverValue`) with the hovered fill. One case a stylesheet holds
  that no border or outline mixes a colour outside the mixin and no rule
  firms one by hand, and two count the twelve stylesheets and the
  twenty-four declarations
  ([ADR 0265](ADR/0265-a-tinted-border-firms-in-high-contrast-through-one-mixin-the-sign-in-card-shows-one-edge-and-a-stroked-buttons-outline-is-one-colour-enabled-or-disabled.md)).
  No unit case holds the two other ways to a tinted edge, a ring drawn by
  `box-shadow` and a mix carried by a Sass variable of the file's own.
  Neither stands in the tree, so there is no box to lay: `npm run
  colors:check` fails them, and its self-test, 238 rows, is their proof,
  with a mix that comes by an `@use`, by a custom property or inside a
  `--shadow-*` token. Twenty-one of the rows are the first two's, eleven that must hit, *a ring among the
  layers of a box-shadow is the one layer that fails* and *a border given
  a variable the file declares as a color-mix()* among them, and ten
  that must pass, *a blurred box-shadow over a color-mix()*, *a shadow
  whose spread is not written, with or without its blur, which paints
  nothing* and *a box-shadow whose blur or offset is a var() or a calc(),
  which nothing here can read* among them
  ([ADR 0273](ADR/0273-a-rows-scrolling-strip-stands-24px-and-every-date-range-toggle-40px-wide-the-colour-gate-reads-a-ring-and-a-files-own-variable.md),
  [accessibility.md](accessibility.md)).

What it does not read: a class the component sets in code that the markup
leaves out, and anything the template itself would draw.

## The call-site guard for dialog widths

A dialog takes a named size, `...dialogSize(name)`
([layout.md](layout.md#dialogs)), and no call to `.open(…)` passes a
`width`, `maxWidth` or `minWidth`. `eslint.config.js` refuses one with a
`no-restricted-syntax` selector over the object literal a `.open(…)` call is
given, the key bare or quoted. It is in the one list every block over the app's `.ts` files takes, whole
or less what that block exempts (the analytics transport, FitTextDirective
and the testing helpers each have one, because a later block replaces the
array); specs resolve none of them, so a spec may open a dialog at any
width.
The selector reads only the literal: a config held in a constant, or spread
in from one, is not seen, so none is kept in one.

`npm run lint-guards:check` (`scripts/check-lint-guards.mjs`) carries its own
copy of the selector as a plain string, so a drift from `eslint.config.js`
shows as a resolved-selector mismatch, and lists it under all four populations
of app code.
Its `--self-test`, which the check runs first, holds ten cases: a `width`, a
`maxWidth`, a `minWidth` and a quoted `'width'` refused once each in app
code, and a `width` refused once in the analytics transport; a spread named
size, a width in a spec, `window.open` with a features string, a snack bar's
`open` with options and a width in an object that is no `.open` argument,
each passing
([ADR 0211](ADR/0211-a-dialog-is-the-phones-width-and-above-it-takes-a-named-size-from-one-config.md)).

## What the shared axe pass runs

`axeOptions()` in `core/services/testing/axe.ts` is the one set of options
every pass shares, the walkthrough's page passes, `auditInView` and every
component spec's sweep through `runAxe`, so the smoke run and a fixture
agree. It runs axe's `wcag2a` and `wcag2aa` tags; turns off the eight
whole-page rules of `DISABLED_RULES`, since a pass audits a fragment of
Karma's page; runs `button-name` without its `explicit-label` check; and
asks for violations only, which keeps one node of each other result per
rule.

**A pass that skipped a rule is refused.** axe does not fail a rule that
throws: it files the rule under `incomplete` with its error and runs on, so
a pass read from its violations reads clean where the rule never ran. Every
run in `axe.ts`, the shared pass, the contrast sweep, the heading runs and
the `nested-interactive` run,
goes through `runRefusingSkips`, which throws
`axe skipped <id> (<message>) on an error` instead and fails the case it runs
in; a whole `npm run smoke` that passes is one in which no pass skipped a
rule
([emulator-blind-spots.md](emulator-blind-spots.md#what-the-axe-pass-can-and-cannot-see)).
`axe.spec.ts`'s *a rule axe skipped on an error* holds it: *refuses a pass
in which axe skipped a rule on an error*, with the rule filed under
`incomplete` as axe files one that threw, for each pass in turn, and
*refuses color-contrast thrown on a page pinned above the viewport*, axe's
own throw on the page *A dialog audited on a scrolled page* describes
(below). Each pass also runs once its motion has settled: `settleAnimations`
jumps every running transition and finite animation to its end first, so
`color-contrast` scores the colours the page rests on
([ADR 0205](ADR/0205-a-page-guard-puts-the-page-back-between-specs-tailwinds-layer-is-held-to-a-record-the-date-run-fails-on-a-warning-the-stylesheet-gates-step-over-an-unquoted-url-and-an-axe-pass-that-skipped-a-rule-is-refused.md)).

**A state no sweep opens is run by a case of its own.** The shared pass
audits what a page shows when it is swept, and the walkthrough opens no
form with a tag in it and sets no tag filter, so axe's
`aria-required-children` on the two tag grids, each a `grid` that held its
text input beside its rows, was met first in a browser. Each grid now has
its cases in its component's spec, under *the Tags input, which stands
after its chip grid (real template)* in
`transaction-form.component.spec.ts` and
`transaction-filters.component.spec.ts`: `runAxe` over the Tags field
alone, `summarizeViolations`' lines kept where they start with the rule's
id, and none expected, once with tags in the grid (*holds nothing in the
grid but its rows, so axe's children rule passes with two tags*) and once
with text typed and no tag, where the grid has its role and no row
(*passes axe's children rule with text typed and no tag yet, the grid
empty*; axe files that under `incomplete`, which is not an error and so is
not refused). The first also reads the DOM for what the rule stands on: no
`input` inside `mat-chip-grid`, and the input still inside the field. The
cases beside them hold what the move must not cost, Enter, a comma, the
remove, Backspace, the label and the field's measurements. The filters'
height cases read a chip line off the chip, its height and its margins,
where they had 40px written down: Material 22.2 sets 8px over and under a
chip
([ADR 0224](ADR/0224-the-chip-input-stands-after-its-grid.md)).

**A name repeated per row is held twice, by a gate and by a spec.** The
sixth rule of `npm run icon-labels:check` fails a control stamped once per
item whose name is a key with no parameters. It reads a name three ways: an
`aria-label`, the control's own text, and, since the goal form's and the
split parts' fields, the `<mat-label>` of a form field whose control has no
`aria-label`. The script's `--self-test` holds the third in both
directions: *the per-item rule fails a field stamped once per item under a
bare mat-label, at the label, by its own repeat or another template's, and
passes one rendered once and one its own slotted aria-label names, an input
by the attribute and a select by Material's input*. The gate reads keys,
not words, so each such name is also read in its component's spec through
the real template and the real catalogs
(`catalogTranslator(locale, { strict: true })`): `accessibleName` of each
row's control, every name different, each holding its shown label whole
(`holdsShownWords`) and its row's place, in en, ja and tc.
`goal-form.component.spec.ts` and `split-parts.component.spec.ts` are the
model; a `mat-select` named through `[aria-label]` is read on its combobox
([accessibility.md](accessibility.md#accessible-names-come-from-the-catalog),
[ADR 0223](ADR/0223-a-control-repeated-per-row-names-what-tells-its-row-apart-and-the-gate-reads-a-field-named-by-its-label.md)).

**`button-name` runs without `explicit-label`.** That check names a button
by any `<label for>` that points at it, and passes outright when the label
is out of sight, whatever it says. Material's slide toggle renders such a
label beside its `role="switch"` button and hides it while it projects
nothing, so a switch nobody named passed every sweep. A named switch still
passes: Material points the button's `aria-labelledby` at that label, and
so at the words it projects. The entry is scoped to the one rule, because
the check is shared with the rules that name fields, and a field named by
its `<label for>` alone keeps that name. It is a plain const rather than an
object literal in the rules map: axe's `RuleObject` type declares `enabled`
alone, though axe reads a rule's `checks` too, and the object-literal check
would refuse the extra key. `axe.spec.ts`'s *an unnamed switch* cases hold
it both ways: a slide toggle nothing names reports `button-name`, the same
switch passes without the entry, a switch named by the words beside it or
by the words it projects passes, and a field keeps its label. The
hand-copied recipe in [e2e.md](e2e.md)'s journey 77 carries the same entry
([ADR 0192](ADR/0192-a-control-repeated-per-item-names-its-item-in-its-own-text-too-a-button-is-named-in-every-branch-and-an-unlabelled-switch-fails-the-axe-pass.md)).

**The heading run.** `heading-order` is best practice, outside the two
tags, so no pass asks it. `headingsOutOfOrder(root)` runs it alone, by a
rule-type `runOnly` with no rules map: a tag run spread over `axeOptions()`
would carry `button-name` along, since axe honours a rule's own `enabled`
ahead of its tags. It gives the rule's one line in `summarizeViolations`'
form, `heading-order (n):` and the first three of the headings that sit more
than one level under the heading before them, with `+n more` past three, and
the line `heading-order: no heading found` when the rule neither passed nor
failed a heading: an inapplicable rule reports nothing, and a root whose headings
had all gone would read as ordered. `expectHeadingsInOrder(root, where)`
expects no line, and names the root by `where` when there is one. axe
orders every heading of the document and judges those inside `root`, so
the first heading in `root` is judged against the last one before it
anywhere in the document. Karma's page has none, so a fixture's first
heading passes at any level, an `h2` with no `h1` above it included, and
`page-has-heading-one` stays off with the other page rules. So a root that
stands for a whole page is read by `pageHeadingsOutOfOrder(root)`, which
adds `heading-order: the page opens at h2, not h1` when the first heading a
reader reaches is not an `h1`, and `expectPageHeadingsInOrder(root, where)`
expects none of its lines. The walkthrough runs the page form once per page
and once per Reports tab
([emulator-blind-spots.md](emulator-blind-spots.md#what-the-axe-pass-can-and-cannot-see)),
and the sign-in page's spec over its page; the import wizard's two
upload-step cases run the fragment form over their own markup. `axe.spec.ts`'s
*the heading run* holds the answers: an `h1` then an `h3` gives
`['heading-order (1): #axe-skipped-heading']`, a root with no heading gives
`['heading-order: no heading found']`, an `h1` then an `h2` gives none, and
for a page, *fails a page that opens at h2 with no h1*, *fails a page whose
only h1 is hidden, under aria-hidden or inert* and *passes a page opened by
role="heading" at aria-level 1*. Its case *stays out of the contrast sweep
and of the heading run* holds that the run is one run of `heading-order`
alone, with no `button-name` line
([ADR 0194](ADR/0194-one-painted-contrast-helper-and-one-focus-hand-off-a-card-is-scored-part-by-part-and-no-page-skips-a-heading-level.md),
[ADR 0202](ADR/0202-a-models-headings-sit-under-the-cards-title-every-card-title-and-settings-section-is-a-heading-a-page-opens-at-h1-and-a-title-or-a-link-looks-like-the-others-of-its-kind.md)).

## Karma's frame is 413 px tall

**413px is the Mac's frame; the Linux runner's reads as 436px.** So a case
that needs a dialog, whose cap is a part of the window's height, to stand
within a few pixels of something placed from the window's foot works the
height out from measured boxes, or sets the frame's height itself, as
`openReaching` and `inWindow` do in `notification.service.spec.ts`.

An axe pass reads clean wherever it does not look, and a short frame hides
three places it does not:

- **Body's box.** `styles.scss` holds html and body at the frame's height,
  and the test page's stylesheet makes body a scroll region
  (`test-page.scss`; *The page a spec starts on*, below), so a long fixture
  runs on below body's box. Text down there with no fill
  of its own gets none: axe finds body's fill behind it, sees that the fill
  does not reach that far, and leaves its contrast `incomplete`
  (`elmPartiallyObscured`), neither passed nor failed. `standOnThePage(host)`
  paints the fixture's host in `--surface-background`, as body is painted,
  and a sweep of a fixture taller than the frame calls it first. The upload
  step's sweep with photos picked found the refusal banner's glyph at 3.04:1
  only once it stood on the fill. The household plans section, which runs
  on far below body's box, stands on the page for its sweep, and the command
  palette, rendered bare, stands on the surface its dialog paints.
- **The fold.** Under the shell's fixed scroller axe skips whatever starts
  below the viewport's bottom; `auditInView` scrolls a node into the band
  first ([emulator-blind-spots.md](emulator-blind-spots.md)).
- **A dialog's own scroller.** The app caps a dialog's panel to the
  viewport and its content scrolls inside it, and axe skips text a scroller
  clips without even leaving it `incomplete`. `auditPlanDialog`
  (`household-plan-dialog.testing.ts`) runs the pass at every half-screenful
  of the dialog's content, so the budget dialog's dates and alert threshold
  are scored, and refuses a dialog with no content area and one whose last
  stop does not show the content's end. A whole pass at each stop is slow:
  over the 900px content of its own spec's tall dialog it runs eight, and
  the three cases that walk every stop take `FULL_SWEEP_TIMEOUT_MS`, 15
  seconds, where one outlasted jasmine's five once on a loaded run.

**A dialog audited on a scrolled page loses `color-contrast`.** While a
dialog is open, the CDK's block scroll strategy pins `<html>` where the page
was: `position: fixed`, with `top` at minus the scroll. A focus on a fixture
below the frame scrolls the page (*The page a spec starts on*, below), and
scrolled past body's 413px, body sits wholly above the viewport. The test
page's stylesheet makes body a scroll region, as jasmine's did before it
(`test-page.scss`), so axe files everything under it, the dialog's
overlay included, in body's grid, yet leaves body itself out of every grid
as off screen, and `color-contrast` throws on the first node it stacks. axe
files a rule that throws under `incomplete` with its error, never under
`violations`, so a pass that expects `[]` reads clean with nothing in the
dialog scored. `auditPlanDialog` therefore opens its dialog with the page
scrolled to its top and puts the page back after. A stop at which axe
skipped a rule on an error is refused by `runAxe` itself, as every pass is
(*A pass that skipped a rule is refused*, above), and the sweep throws the
message again with the stop and the content's scroll it was met at
([ADR 0194](ADR/0194-one-painted-contrast-helper-and-one-focus-hand-off-a-card-is-scored-part-by-part-and-no-page-skips-a-heading-level.md),
[ADR 0205](ADR/0205-a-page-guard-puts-the-page-back-between-specs-tailwinds-layer-is-held-to-a-record-the-date-run-fails-on-a-warning-the-stylesheet-gates-step-over-an-unquoted-url-and-an-axe-pass-that-skipped-a-rule-is-refused.md)).
Its audit forces the scheme through the real `ThemeService`, with
`withScheme`, so a dialog that reads `effectiveTheme()` paints the scheme the
audit names, and `<html>` carries the classes it found once the audit
settles.

A pass over a whole step also proves little about one part of it:
`axeOptions()` keeps one pass node per rule, so over the upload step the
hidden file input's pass holds `color-contrast` whether the words were
measured or not. `expectEachContrastScored(parts)` runs `color-contrast`
once over every part, an element and a label, and expects a node of the
rule's passes inside each part's element, naming why axe left it
`incomplete` there when it did; `expectContrastScored(el, label)` is the
one-part case. Point each part at what holds the words, apart from any
glyph beside them: with no icon font a ligature is text, and a glyph's pass
holds the part by itself. It runs the one rule, with the shared pass's other
options and its rules map, once per sweep: every wcag2a and wcag2aa rule
run per part outlasted Jasmine's five seconds on a loaded full run, and so
did the one rule run per part over a sweep of twenty under coverage.
`axe.spec.ts` pins the cut, the one run, a part read back to its own nodes,
and the fill on words placed below body's box
([ADR 0187](ADR/0187-repeated-controls-name-their-item-the-upload-area-has-one-button-and-numbers-photos-among-photos-resting-text-is-a-token-sentences-end-in-the-readers-stop-and-a-spec-that-expects-nothing-fails.md)).
A part is held by any pass inside it, so a part named by a parent is
scored by one child's words while another child's go unread: point it at
the element that holds the words it is about.

Some text axe never scores, whatever the part: it never applies
`color-contrast` to an element whose own text is punctuation, the palette's
`?`, the `/` between two chords and the `+` in a chord among them; it leaves
`⌘` undecided as `nonBmp`; and it leaves a picked phone row's date, beside
the row's `::before` bar, undecided as `pseudoContent`, while an unpicked
row's date is scored. Painted reads hold the palette's keys and marks and
the phone row's date (*Colour, as painted*); a mark elsewhere is held by
nothing, and an `incomplete` result is never read as a pass
([ADR 0205](ADR/0205-a-page-guard-puts-the-page-back-between-specs-tailwinds-layer-is-held-to-a-record-the-date-run-fails-on-a-warning-the-stylesheet-gates-step-over-an-unquoted-url-and-an-axe-pass-that-skipped-a-rule-is-refused.md)).

## The page a spec starts on

A fixture lands wherever the page puts it. Karma's window is 756 × 413, and
the page in it holds what `src/styles.scss` and one stylesheet of its own
put there, and nothing else drawn: `<body>` holds the bundles' script
elements, TestBed appends each fixture after them, and a fixture starts at
the page's top. A full run, probed at
the start of each of its specs, found the page unscrolled and 413px tall
every time.

**The page links the global stylesheet whole.** The test target's styles
are `src/styles.scss` and the test page's own sheet, so every utility
Tailwind builds into the app's stylesheet is in a spec's page: a `div` given
the class `hidden` computes `display: none` there. Karma links that sheet in
the body, after the `<style>` a component adds to the head, where the build
links it in the head first, so a utility that ties with a component's own
rule wins in a spec and loses in the app (*Templates are type-checked only
by `ng build`* and *A global rule that ties a Material rule* each describe
one such tie). A class a component gives its host for a state of its own is read
against that sheet too. The phone header's off-screen class was `hidden`:
its `:host`, an attribute selector that weighs what one class does, set
`display: block`, the utility came later and won, and in Karma the
off-screen header computed `display: none`, did not slide and took no
focus, while the app laid it out. Its spec set the host's display inline to
agree with the app, which hid the clash. The class is `scrolled-away` now, a
name no utility has, and the spec lays nothing out inline:
`header.component.spec.ts` holds it by *stays laid out off screen with no
inline style, its display block on a page whose global stylesheet answers
the name hidden with display: none*, which reads the utility in the page
first, so the case cannot pass on a page that does not hold it
([ADR 0243](ADR/0243-the-phone-headers-off-screen-class-is-its-own-and-its-tooltips-wait-for-it-to-come-to-rest.md)).

**The page holds no HTML reporter.** The karma builder's built-in
configuration reports through `['progress', 'kjhtml']`, and `kjhtml` stands
jasmine's HTML reporter, `div.jasmine_html-reporter`, in the document as
the first box in `<body>`. It adds a node for each spec that ends, so
every style and layout pass over the page costs more as a run goes on: the
unit suite spent 457 s on 13,109 specs with it and 98 s without. It also
pushed a fixture down by a 15px row of dots about every 51 specs, more
than 3,000px by a run's end. `angular.json`'s test options therefore hold
`"reporters": ["progress"]`, for every `ng test`
([ADR 0234](ADR/0234-the-test-page-holds-no-html-reporter-and-keeps-the-one-rule-its-stylesheet-gave.md)):

- **Results are in the terminal.** The Karma window of a watched `npm test`
  lists no specs. A run that wants the report asks for it,
  `npx ng test --reporters=progress,kjhtml`, and fails one case by name for
  it (below).
- **The one rule the reporter's stylesheet gave the page stays.**
  `jasmine.css` held `body { overflow-y: scroll; }` outside the reporter's
  own box. It makes body a scroll region to axe, which three cases lean
  on, the two on a page pinned above the viewport and the one on words
  below body's box (*Karma's frame is 413 px tall*, above), and it keeps
  the viewport's scrollbar drawn, so a fixture is
  748px wide whether or not the page overflows. The rule lives in
  `core/services/testing/test-page.scss`, which only the test target's
  `styles` lists. The sheet holds one more rule since, for a page that
  asks for reduced motion (*Reduced motion, in a lane of its own*, below).
- **A spec holds both.** `test-page.spec.ts`, *the page a spec starts on*:
  *holds no HTML reporter, which would grow the page by a node a spec* and
  *scrolls its body, as the page did under jasmine's stylesheet*. With the
  reporter asked for, the first fails with
  `Expected <div class="jasmine_html-reporter">...</div> to be null.`

Specs still move the page within their own run: a `focus()` on a control
below the window scrolls the page to it, and a describe may stand page
above its fixture on purpose.

- **A spec that hit-tests brings its node inside the window first.** The
  describe *the phone's totals line, wrapped* in
  `transactions.component.spec.ts` asks `elementFromPoint` what a pointer
  reaches at points on its line. It scrolls its host to the window's top
  (`intoTheWindow()`) once the line is laid out and before it reads a box,
  keeps a guard that fails any point outside the window, and runs its dot
  case and both focus-outline cases with 3000px of page above the fixture
  as well (`withPageAbove`), since nothing else on the test page stands a
  fixture below the window. Without the scroll, the dot case with the
  spacer fails with
  `the point (8, 3131), inside the window: Expected false to be true.` A
  spec that reads only a size, or the distance between two boxes, needs
  none of it. `expectTapsWithin` (*One helper per job*) does the same for a
  small button: it scrolls the button to the window's middle and fails a
  point that lies off the page or on a scrollbar.
- **A spec puts back what it moved, where it found it.** A reset is no
  cleanup for a case that did not find the page at its top: it moves the
  next case's fixture by as far as the page had been scrolled. `keepThePageWhereFound()` in a
  describe's body records the page's scroll before each case and puts it
  back after; `axe.spec.ts`'s *below the fold* and *below body's box*, the
  plan dialogs' audit cases, the totals line, the upload area's touch drag,
  `focus-indicator.spec.ts` and the four specs that call `expectTapsWithin`
  call it, and `page-scroll.spec.ts` turns red with the helper's body taken
  out (`Expected $[0] = 2000 to equal 700`). The page guard also puts a
  scroll a spec left back before the next spec, quietly (*The page guard*,
  below). The same holds for the overlay
  container (*In both shapes*), the theme classes (*The theme*), a node a
  case puts on `<body>`, and a stylesheet a case moves: the sign-in title's
  case that reads the app's sheet order puts each sheet back and checks
  that the page's sheets stand in their order again.
- **What services put back.** `ThemeService` puts back the classes `<html>`
  had once its injector goes, and `AccessibilityService` the classes and the
  font scale, and stops listening for the system preference
  (`theme.service.spec.ts`, *puts back the classes `<html>` had once its
  injector goes*; `accessibility.service.spec.ts`, *puts back the classes and
  the font scale `<html>` had once its injector goes*). TestBed tears each
  spec's module down, so a spec that builds either leaves nothing on
  `<html>`. A describe whose module outlives its cases
  (`teardown: { destroyAfterEach: false }`) never lets those injectors go,
  and calls `keepTheThemeWhereFound()` first in its body instead. The axe
  harness's *either scheme* cases put back the classes each case found,
  after a reset of their own, and `auditPlanDialog` forces its scheme through
  `withScheme`, which puts the preference and both classes back. Colour
  readers pin their scheme with `withTheme` or `withScheme` for that reason.

**The page guard.** `core/services/testing/page-guard.ts`, imported by the
test main alone, puts the page back before every spec of every run, Karma
and smoke alike, fails the run a spec left a class or the font scale
changed in, and names the spec that left one of eight other things
([ADR 0205](ADR/0205-a-page-guard-puts-the-page-back-between-specs-tailwinds-layer-is-held-to-a-record-the-date-run-fails-on-a-warning-the-stylesheet-gates-step-over-an-unquoted-url-and-an-axe-pass-that-skipped-a-rule-is-refused.md),
[ADR 0318](ADR/0318-the-page-guard-puts-back-and-names-six-more-things-a-spec-leaves-and-fails-no-run-for-them.md)):

- **What it reads.** Before each spec, a top-level `beforeEach` compares
  `<html>`'s app classes (`light-theme`, `dark-theme`, `high-contrast` and
  `reduced-motion`, `APP_CLASSES` in `page-state.ts`), the font scale
  (`--app-font-scale` on `<html>`'s own style), `<html lang>` and the
  page's scroll with what the spec before started from, puts them back, and
  remembers which spec left them. It reads eight more things the same way:
  `<body>`'s own child nodes and what stands in each `.cdk-overlay-container`,
  both by identity; the element that holds focus; `<html dir>`; the
  document's title; each `theme-color` meta with its content; `<body>`'s own
  classes; and the keys of localStorage and sessionStorage, never what they
  hold. The two storages are read by a reporter (`StorageWatch`), as the spec
  ends and once more at the next thing jasmine reports, which comes before
  any `beforeAll`: the rates a smoke file stores there for its cases stay,
  and are laid to no spec.
- **What is named and fails nothing.** A node left on `<body>` is taken
  off, an overlay left open is taken out of its container, focus left on a
  node is blurred, the direction, the title and the theme-color metas are
  put back as they were, and a class left on `<body>` and a key left in a
  storage are taken away. Each spec that left one is named in one line
  the run prints at its end, through the console Karma captures:
  *[page guard] N specs left the page changed beside what fails a run. Each
  was put back before the next spec; fix each at its cause:*, then a line a
  spec. A run that names none prints nothing. None of the eight fails a
  run, and no lane fails on the line, so it is read at the end of a run by
  whoever made it. A node or a class taken off `<body>`, focus gone back to
  `<body>`, a key taken out of a storage and a key that was there and holds
  something else are no change.
- **A module kept between cases is exempt from the eight.** A spec that sets
  `teardown: { destroyAfterEach: false }` never lets its injector go, so its
  overlay container, what is open in it, its router's title and what holds
  focus stand for its later cases. 24 of the emulator lane's 72 specs keep
  theirs, each that brings a page online through `bringEmulatorPageOnline`
  among them; the others tear theirs down and are read as any spec is,
  `dashboard-shutdown.smoke.spec.ts` for one. The
  guard's top-level `afterEach` runs before TestBed's own, while the module
  still stands, and asks TestBed whether it is kept (`keepsItsModule`).
  After such a spec the eight are neither put back nor named, and the page as
  it stands is what the next spec starts from; its classes, scale, language
  and scroll are read as any spec's are.
- **A spec that navigates puts the title back.** The real route table hands
  each page's name to `AppTitleStrategy`, which writes the document's
  title, and nothing takes it back when the module goes.
  `keepTheTitleWhereFound()` (`page-title.ts`), called in a describe's
  body, records the title before each case and puts it back after;
  `page-arrival.service.spec.ts`, `app.routes.spec.ts` and
  `dashboard-shutdown.smoke.spec.ts` call it, the three the guard named.
  It named 41 cases of theirs, each one that left a title; the describes
  that call the helper hold 51 between them.
- **A spec whose app stores something puts the storage back.**
  `keepTheStorageWhereFound()` (`page-storage.ts`), called first in a
  describe's body, records both storages before each case and, one turn
  after it, takes out what the case wrote and puts back what it changed.
  The turn is the point: the first full run that read the storages named 44
  cases, and 36 of them were in describes that already cleared up as each
  case ended. Their write came later, from a summary stored once its answer
  resolved or a household marked in the ledger's journal, after the clear.
  The second template describes of `ai-summary` and `insight-narrative` and the
  period describe of `failed-reads.spec.ts` call the helper, and so do the
  eight emulator files whose 57 cases the first smoke run named;
  `category.service.spec.ts` waits for the work its writes left running
  before it clears. No case of the unit lane left a class on `<body>`.
- **A unit spec asks no other host for anything.** As the guard's module
  loads it puts `refusingFetch` over the page's `fetch`: a request to any
  host but this machine rejects, naming the address, and is never sent. One
  spec did reach the network before it: `budget.service.spec.ts`, whose real
  `CurrencyService` asked for the exchange rates in 80 of its cases, and an
  answer that came after its case stored `home-account.exchangeRates`, a key
  the guard then laid to whichever spec was running. That spec stubs `fetch`
  itself now, as `transaction.service.spec.ts` does, and a case that wants
  an answer spies on `fetch` and gives it one. A run that holds a smoke file
  is left the network (`runsOnEmulators`, read from the files Karma serves).
  What it does not refuse is a picture: an `<img>` whose address is on
  another host still asks for it, and stores nothing.
- **What the page starts with.** As the guard's module loads, before
  jasmine runs a spec, `stampHostScheme` gives `<html>` the theme class
  `ThemeService` resolves to with no saved preference: `dark-theme` on a
  host whose scheme is dark, `light-theme` on any other, and nothing when
  the page already carries one. `ThemeService` is built lazily in a spec's
  page and stamps from an effect, so a component's first render used to be
  laid out with neither class. Material's `light-dark()` pairs already
  followed the host then, since `html` declares `color-scheme: light dark`
  (`src/styles.scss`); what did not was the app's own tokens, the
  `--surface-*`, `--text-*` and `--border-*` families, which `:root` sets
  to their light values and `.dark-theme` alone overrides. A style read
  forced during that render therefore painted the app's light tokens, and
  on a dark host the class landing afterwards moved each of them and
  started a colour transition on every node that paints one (#693). The guard's first snapshot is taken after the
  stamp, so the stamped class is the page every spec starts from and is put
  back to, and the service, which puts back the two classes it found as its
  injector goes, finds that one. CI's runner renders light and this
  machine's dark, so the class differs by host, as the service's own does.
  `test-page.spec.ts` holds the page (*carries the one theme class
  ThemeService resolves to on this host, before any component renders*) and
  `page-state.spec.ts` the stamp (*stamps the host scheme's theme class on a
  page that carries neither*, *leaves a page the theme class it already
  carries, whatever the host scheme*).
- **What fails.** A scroll is put back quietly, since a focus below the fold
  scrolls the page by nature, and a language too, since a spec of the real
  `setLocale` sets it by nature; left behind, it would carry a `:lang(ja)`
  rule into the specs after it by the order they ran in. A layout case in
  ja sets `<html lang>` to `ja` itself and leaves putting it back to the
  guard ([ADR 0232](ADR/0232-a-japanese-heading-or-label-leaves-no-character-alone-on-a-line.md)). A class or a scale left behind fails the run
  once, at its end, naming each spec and what it left, through `fail()` in a
  top-level `afterAll`, never through `expect`: an expectation set from a
  hook every spec runs would count as each spec's own, and a spec that sets
  none would no longer fail (*A spec that expects nothing fails*). The host
  scheme's own theme class left behind is no longer seen: it is the page's
  resting state since the stamp, so a spec that adds the class the page
  already carries, or whose `ThemeService` stamps it and never takes it
  off, changes nothing the guard compares.
- **Why between specs.** The guard's module imports
  `@angular/core/testing`, whose top-level hooks therefore register first;
  jasmine runs `beforeEach` hooks in the order they were registered and
  `afterEach` hooks in reverse, so the guard's `beforeEach` runs after the
  spec before has been torn down, and reads what its services put back. An
  `afterEach` of the guard's would run before TestBed's teardown, which is
  why the leaking spec itself cannot be failed. The last spec has no next
  one, so the end-of-run check calls `getTestBed().resetTestingModule()`,
  which destroys that spec's fixtures, and then reads the page.
- **Whom it names.** The spec a change lands in, not the one that set it
  going: a class or a scale that lands after a spec's teardown, from a
  timer, a late promise or a live effect in a module kept between cases, is
  named as left by the spec that started last before it landed. A change a
  describe's `beforeAll` makes is put back before the describe's first spec
  and named as left by the spec before them, so a change a describe's specs
  need goes in a `beforeEach` and is put back in an `afterEach`; a change
  its `afterAll` leaves is named as left by its last spec. A class put on
  `<body>` in a `beforeAll` goes the same way, and so does everything else the
  guard reads but one: the storages alone are safe to set there, since they
  are read as each spec ends.
- **What it does not watch.** `cdk-global-scrollblock`, which comes and goes
  with a dialog's overlay (*reads cdk-global-scrollblock as no change*) and
  stays when the guard takes out the overlay that set it; timers; what a
  key that was already stored holds; a node moved or changed inside; and an overlay the CDK lays beside its
  trigger, outside any container. `page-state.spec.ts` holds the eight
  readings under *what a spec leaves beside `<html>`'s classes*, one case
  for each reading and its put-back, with *leaves what a module kept
  between cases left, unnamed and where it is, and still puts a class
  back*, *asks TestBed whether the running spec keeps its module* and
  *prints the specs once, through the log it is given, and fails nothing*.
  A step of the guard on a page that did not change takes about 3 µs,
  some 45 ms over a run of 16,330 cases. `page-state.spec.ts` also holds
  what it reads, puts back and names (*names a theme class left on
  `<html>`*, *names a font scale left on `<html>`*, *names a language left
  on `<html>`, and puts it back as found, unset included*, *names a scroll the case
  left*, *fails through fail(), never expect*), and the whole `npm run
  smoke` runs under it.

**Printing the order.** Jasmine runs the specs in random order, jasmine-core
5.9.0's default, since the builder's built-in configuration sets no
`client.jasmine`, and the stock reporters print no seed. The page guard
registers `seedReporter`, which prints the seed once, at a failing run's
first failure (a spec or a suite that failed, or a run that ended failed,
as the guard's own end-of-run check fails one):
`[jasmine] seed <n>: to run this order again, add seed: '<n>' to jasmine.getEnv().configure(...) in src/test-main.ts and run the same command`.
A run that passes, or ends incomplete on a focused spec, prints nothing, so
a green run adds no `LOG: ` line (*The noise floor*). The seed goes in the
test main's one jasmine configuration, which `test-main:check` allows;
jasmine orders by a hash of the seed and each spec's id, and ids are handed
out in the order the specs register, so a run that loads another set of
files, a focused `--include` or another `--exclude`, gets another order from
the same seed. `page-state.spec.ts` holds it (*prints the seed once, at the
first failure*, *prints the seed when only an afterAll at the top fails the
run*, *prints nothing on a run that passes*). Before the totals line stood
on its own, eleven spec files under seed 22222 failed it every time,
`TOTAL: 8 FAILED, 1766 SUCCESS`
([ADR 0194](ADR/0194-one-painted-contrast-helper-and-one-focus-hand-off-a-card-is-scored-part-by-part-and-no-page-skips-a-heading-level.md)).

## Karma serves no fonts

Karma's test target publishes `public/` and the app's icons,
`src/assets/icons` at `/assets/icons`, so a rendered launcher icon decodes
(the About page's *shows the real launcher icon in the app info card*
expects it to have a width). It does not publish `src/assets/fonts`, where
the app's faces live (`src/theme/_fonts.scss`), and that is a decision:
serving them would change what every width spec and every axe glyph score
measures, so they stay unserved until one change serves them and
re-measures those specs together
([ADR 0187](ADR/0187-repeated-controls-name-their-item-the-upload-area-has-one-button-and-numbers-photos-among-photos-resting-text-is-a-token-sentences-end-in-the-readers-stop-and-a-spec-that-expects-nothing-fails.md)).
So no spec renders PT Sans or the icon fonts, and a run logs a 404 for each
font file it asks for (*The noise floor*). Each machine measures in its own
fallback: the Mac's system face, and DejaVu Sans on the Linux runner, which
is wider. The translation stub renders every string as its raw key, one long
unbroken word, so a spec that compares widths can pass on the Mac and fail in
CI by a few pixels. With no icon font, axe reads a `mat-icon`'s ligature as
16 to 18px text and holds it to text's 4.5:1
([accessibility.md](accessibility.md#colours-come-from-tokens)).

A width spec pins a face with the runner's metrics instead:
`Verdana, 'DejaVu Sans', sans-serif` on the host (Verdana measures within a
few pixels of DejaVu Sans), and the same value on `--mat-sys-body-large-font`,
`--mat-sys-body-small-font` and `--mat-sys-label-large-font`, because
Material's fields and buttons take their face from those tokens and never
inherit the host's. A `mat-table`'s header cells read a fourth,
`--mat-sys-title-small-font`, and its body cells `--mat-sys-body-medium-font`:
a table case pins both and checks each cell's computed face, as
`monthly-comparison.component.spec.ts`'s rounded-change case does
([ADR 0313](ADR/0313-a-charts-table-is-built-when-it-is-opened-its-region-has-a-name-of-its-own-its-heads-stay-in-view-and-monthly-comparisons-tooltip-prints-the-tables-figure.md)). A floated outline label is laid out at up to 133% of its
field and drawn at 75%, so a long label makes the field's `scrollWidth`
exceed its `clientWidth` while nothing visible overflows; measure the label's
drawn box instead. The phone-width describe in
`household-members.component.spec.ts` does all three (#71).

**A case whose result turns on a face's widths runs under three.** No lane
pins a face: the runner's unit lane draws DejaVu Sans, a Mac draws what a
case pins or its own, and a run with Arial in Verdana's place is made by
hand. So where a narrower face changes the layout, and not only a width by
a few pixels, the case loops over `['Verdana', 'Arial', "'DejaVu Sans'"]`,
a wide face, a narrow one and the runner's, pins each in turn and puts the
face in its title. On a machine without one of them that face's case
reports itself pending, where it would otherwise measure the generic face
under the missing one's name: DejaVu Sans is not installed on the Mac
that ran the cases, and the runner draws the face itself. `faceInstalled`
in `core/services/testing/toggle-row.ts` decides it by measuring a line on
a canvas, set in the face ahead of a generic family and in that generic
family alone, for `monospace` and for `serif`; `document.fonts.check`
cannot say, since it answers true for any family no `@font-face` declares.
Two cases do it
([ADR 0268](ADR/0268-four-small-holds-and-what-two-width-cases-assumed.md)):

- `transaction-filters.component.spec.ts`, *with a tag, keeps the input on
  the chip line where the field has the room for both and under the chip
  where it has not, on a 375 px phone and in the widest one-column grid, in
  Verdana*. The filters' grid sets its tracks by the face's zero
  (`56px + 10ch`), so the 312px grid of a 375px phone is one column in
  Verdana and two of 152px in Arial, where the input rightly wraps under
  the chip. The case measures the room, the infix less the chip grid and
  the 8px gap, against the input's flex basis and expects the line the
  room allows; it had assumed Verdana's one column.
- `household-overview.component.spec.ts`, *keeps the heading, the period,
  every member line, every caption and every row inside the section, a
  fitted figure inside its cell, in Verdana*, and *a fitted figure within
  a pixel of its cell* in Arial and in 'DejaVu Sans'. `FitTextDirective`
  acts only when `scrollWidth > clientWidth + 1`, so Arial's `-USD 1200.00`
  overhangs its 87.66px cell by 1.06px and is left alone; outside Verdana
  the case allows a part that holds a fitted figure that pixel. Under
  Verdana nothing reaches past its cell, and the case allows no margin
  there.

A dialog's title takes its face from `--mat-sys-headline-small-font`, so
`dialog-header.component.spec.ts` pins the runner's face there as well, for
its two row pins. They hold the shared header's row in a real dialog under
the app's options: *sets a short title midway between its start and the
close button, on a 40px line*, which turns red when the row's 40px
`::before` strut is deleted, and *wraps a title too long for one line and
keeps the close button in the row*, which turns red when the title's
`flex-shrink: 1` is deleted. The title's `min-width: 0`, kept for parity
with the row the title used to be, is held by neither: no case turns red
without it.

## Chrome's `toBlob` waits for an idle moment

Chrome's `canvas.toBlob` encodes in an idle moment of the main thread and,
when none comes, starts anyway after about a second. A full run can leave
the main thread no idle moment for a while, and then every `toBlob` costs
about a second, whatever the size of the image; `toDataURL` encodes on the
spot. `receipt-image.utils.spec.ts` makes its photos with `toDataURL`
(`jpegNow`), since the photo is not what it tests, and its give-up case,
*gives up by name when nothing fits the ceiling, after the whole ladder*,
stands `toBlob` in with an encode through `toDataURL` on a 1200 by 8 strip
and reads all eight encodes: four qualities at the capped edge, then four at
half of it. Through `toBlob` those encodes, nine with the photo, outlasted
the case's five seconds on a starved run. A spec that encodes a canvas does
the same, or leaves room for a second a call.

## A slide is held half-way, not raced

A case that reads the page while a CSS transition runs does not wait a part
of its duration on a timer: on a loaded runner the reading lands before the
slide has started or after it has ended. It takes the transition from the
element and holds it. The phone header's tooltips stay shut for the 0.3s of
its slide back, and `header.component.spec.ts` reads them in the middle of
it, through the Web Animations API, in the describe *and the tooltip of the
control focus lands on*:

```ts
const slides = () =>
  host().getAnimations().filter((animation): animation is CSSTransition => animation instanceof CSSTransition && animation.transitionProperty === 'transform');

async function holdSlideHalfWay(): Promise<void> {
  const running = slides();
  expect(running.length).withContext('the slide back, running').toBe(1);
  for (const slide of running) {
    slide.pause();
    slide.currentTime = Number(slide.effect?.getComputedTiming().duration) / 2;
  }
  await afterTwoFrames();
  const { top, bottom } = host().getBoundingClientRect();
  expect(top).withContext("the header's top, its slide held half-way").toBeLessThan(0);
  expect(bottom).withContext("the header's foot, its slide held half-way").toBeGreaterThan(0);
}
```

- **The case holds what it paused.** It expects exactly one transition on
  the host's `transform`, so a slide that never started fails there, and
  after two frames it holds the header's top above the window's top and its
  foot below it, so the reading is of a header part-way.
- **A paused transition has not ended.** `getAnimations()` still lists it
  and no `transitionend` has come, which is what the header itself reads to
  know that it is still sliding.
- **The end is the browser's own.** `settleAnimations(document)` (*One
  helper per job*) finishes every transition in the page, and Chrome then
  sends the real `transitionend`; the spec's `endSlide` gives four frames
  after it, two calls of `afterTwoFrames`, for the event, the render that
  answers it and the tooltip's own timer. An event a case has to place
  between two steps, the end of the slide away arriving after focus has
  asked for the header and before the render that brings it back, is
  dispatched, and the case's title says *dispatched*.
- **A spec that reads a header tooltip after a return turns
  `fixture.autoDetectChanges()` on.** The header comes to rest by its slide's
  `transitionend`, or, where nothing slides, by a check after the render
  that takes the off-screen class off its host. A fixture that runs change
  detection by hand can run that check before the render, and a header
  whose transition is off then stays held in that fixture. With
  `autoDetectChanges()` the fixture renders as the app does, the binding
  that lets the tooltips go is carried by the fixture's own change
  detection, and a missing return to the zone would show.
- **A cancelled slide is cancelled for real.** The case holds the slide
  back half-way, sets `transition: none` on the host, and expects the host
  to have heard `transitioncancel` for `transform` and nothing else, the
  header at rest and the tooltip open. For a return that interrupts the
  slide away, the case counts the host's slides as the cancel of that
  slide is heard: one, the slide back, already running, which is why the
  header rests on a cancel only when it holds no slide
  ([ADR 0268](ADR/0268-four-small-holds-and-what-two-width-cases-assumed.md)).
- **Reduced motion still slides.** Under the app's `reduced-motion` class
  the host's transition is 0.01ms, read as `1e-05s`, and Chrome starts it
  and ends it with a `transitionend`: a case there waits for the end the
  same way and does not assume the header rests at once.
- **A resting pointer is answered for, not moved.** Karma moves no real
  pointer, so nothing in a spec ever matches `:hover`. The header reads the
  button a pointer rests on through one protected method,
  `hoveredButton()`, apart from `restingPointer()`, which asks
  `(hover: hover)` first. The cases under *and of the control a pointer
  rests on, the header brought back by an upward scroll* spy
  `hoveredButton` to name a button, or none, and stand in for
  `window.matchMedia` on that one query; *reads the hovered button from the
  page, which holds none under a test runner that moves no pointer* calls
  the real method. `main-layout.component.spec.ts` pins the padding beside
  them: *keeps the page's scroll padding at the header's height while the
  phone header is away, since any upward scroll brings it back over a
  landing* reads `.main-container`'s computed `scroll-padding-top` with
  the header on screen and again with its `scrolled-away` class set
  ([ADR 0303](ADR/0303-a-resting-pointer-gets-its-tooltip-a-wide-figure-keeps-its-button-and-the-scroll-padding-stays.md)).

A pane that draws no frames holds every transition at its first frame, so
none of this reads in a browser pane that is out of view
([e2e.md](e2e.md#panes-and-viewports);
[ADR 0243](ADR/0243-the-phone-headers-off-screen-class-is-its-own-and-its-tooltips-wait-for-it-to-come-to-rest.md)).

## A spec's key reaches a handler, and scrolls nothing

A key a spec sends is synthetic. `pressKey` (*One helper per job*)
dispatches a `keydown` that bubbles and can be cancelled, and presses a
native button by its click. The browser acts on none of it: a dispatched
key reaches whatever listens for it, and scrolls nothing and moves no
focus. So a case about a key reads two things, whether the keydown came
back cancelled (`defaultPrevented`) and what the handler itself did. What
the browser scrolls or focuses under a real key is read in a browser, not
in a spec.

The scroll region's Home and End are the worked case
([accessibility.md](accessibility.md#a-region-that-scrolls-takes-focus-a-name-and-its-keys),
[ADR 0244](ADR/0244-a-region-that-scrolls-takes-focus-a-name-and-its-keys.md#what-a-specs-key-shows)).
On a host that overflows sideways only, the browser finds nothing in the
host for either key to scroll and spends it on the page behind; the
directive scrolls the host to that end itself and cancels the press.
`scroll-region.directive.spec.ts`, under *Home and End*, and
`monthly-comparison.component.spec.ts` show three things of it:

- **The listener heard the key**, on the host itself: a key sent to a
  control inside the host comes back not cancelled.
- **It moved the host by its own scroll**, read from `scrollLeft` in the
  task of the keydown, with no frame waited for. The directive asks for
  `behavior: 'instant'`; a smooth scroll would still read 0 there.
- **It cancelled the press.** That is what stands for the page behind
  staying put: *scrolls Monthly Details to Balance on End and back to Month
  on Home, in a 287px host with a phone's columns, each key cancelled so
  the page behind the table stays put* reads each keydown's
  `defaultPrevented`, and not the shell's scroll, which no synthetic key
  would have moved.

A key the directive leaves alone is read the same way: its keydown comes
back not cancelled, and `scrollLeft` stands where it stood. The keys those
cases do not send through `pressKey`, the arrows, the page keys and any key
with a modifier held, are sent by the directive spec's own `keydown` helper,
which dispatches the same kind of event with what the case puts on it. What the cases cannot show is that the
page stays where it is under a real key, that an arrow scrolls a focused
region, or where a real Tab goes.

Three things the same cases met, each of which holds for any spec of a
scroller or a dialog:

- **A size set, not laid out, reads no face.** The directive's probe is a
  scroller in a 200px frame, and each case sets the scroller's height and
  the height of each block in it, so geometry alone decides whether it
  overflows, on any machine
  ([Karma serves no fonts](#karma-serves-no-fonts)).
- **Karma's Chrome draws a classic scrollbar, which takes room from its
  scroller.** Content that begins to overflow narrows the scroller's own
  content box, so the scroller's own size changes whenever its content
  outgrows it. A probe meant to show that a child's growth is followed
  passed with the children not observed at all: the host's own size report
  covered for the missing one. A probe that must not be resized by its own
  overflow draws no scrollbar, `scrollbar-width: none`, as a phone lays its
  own over the content, and says so in a case: *follows a block that grows
  and shrinks inside a host whose own box stays as it was, with no node
  added or removed* holds `clientWidth` to `offsetWidth`.
- **Material marks a dialog that has actions a pass late.** A dialog with
  an actions row gets a class, `mat-mdc-dialog-container-with-actions`, a
  pass after its first render, and the class takes the 20px of bottom
  padding off the content. A message within 20px of its room therefore
  overflows at the first render and fits a frame later. A dialog case waits
  two frames, `afterTwoFrames()`, before it reads a size or what follows
  from one, as the `open` of *ConfirmDialogComponent, opened through
  MatDialog under the app's options* does once the dialog reports itself
  opened.

That describe also sizes its pane as the app's panes are sized, with no
width in the open config. The width is set through the two variables a pane
reads its width from, `--dialog-width-standard` and `--dialog-max-width`,
laid on the overlay container as the phone rule lays them on the root. The
height is the pane's own cap, a `maxHeight` of 576px in the open config,
which is what a 640px window leaves a dialog: Karma's window is 413px tall,
and the stylesheet's cap would give 371.69px there.

## Colour, as painted

A spec that holds a colour pair to WCAG renders the real template and
measures what Chrome paints, through `core/services/testing/painted-contrast.ts`,
never a computed value read off one element
([ADR 0164](ADR/0164-colours-come-from-theme-tokens-and-a-gate-keeps-them-there.md),
[ADR 0169](ADR/0169-a-categorys-colour-is-drawn-through-the-chip-or-a-pipe-that-knows-its-surface-and-the-axe-pass-sweeps-both-themes-below-the-fold.md)).
Each helper there answers a way the computed value lies:

- **A computed colour is not always `rgb()`.** Chrome keeps a `color-mix()`
  in its own space: `color-mix(in srgb, #3f51b5 6%, transparent)` computes
  to `color(srgb 0.247059 0.317647 0.709804 / 0.06)`, which a `[\d.]+`
  scrape reads as three channels near zero and an alpha it then drops.
  `channels()` reads `rgb()`, `rgba()` and `color(srgb … / a)`, the three
  shapes Chrome computes an sRGB colour to, scales the last to 0–255, and
  throws on anything else (a keyword, hex, `none`, a wide-gamut space)
  rather than guess.
- **A translucent fill takes on what is under it, and an ancestor's
  `opacity` fades everything inside it.** `paintedBackground(el)` composites
  the element's background over every ancestor's, with each `opacity`
  applied to its whole group, and rounds to whole channels at the end, as
  the page is painted. `paintedColor(el)` composites the text colour over
  the same chain. Both finish running transitions first, so they read the
  colour the page rests on, and both throw when nothing under the element
  is opaque or the element is not in the document. `ratio(a, b)` scores the
  pair. It is written out in the helper rather than imported, so a spec of
  `color-contrast.utils.ts` is not measured by the code it tests.
- **The walk follows the DOM parent chain.** That is the painting order for
  in-flow content and for an overlay pane under `.cdk-overlay-container`,
  but not for a pseudo-element, a sibling, or an element positioned over an
  unrelated one. Nor do the helpers see a background image or gradient, a
  `filter` or a blend mode. A stroked button's hover and focus layers are its
  `::before`, so the review card's spec measures the card's fills, and the
  glyph pipe's spec renders the button and composites its layers itself.
- **Read the element that is painted.** A colour set on a host and read
  back from the host proves nothing. Material paints a chip's label on
  `.mdc-evolution-chip__text-label`, from `--mat-chip-label-text-color`; a
  menu item's icon from `--mat-menu-item-icon-color`; and a progress bar's
  indicator as the top border of `.mdc-linear-progress__bar-inner`, read as
  `borderTopColor`. A `mat-dialog-title` is coloured by Material whatever
  class its host carries.

### A node held to its token

A case that says a line rests in a token asks two things: is it painted in
that token, and does it read on what is painted behind it.

- `tokenValue(token, property = 'color')` is what `property: var(token)`
  computes to under the palette on `<html>`, read once motion has settled.
- `paintedVerdict(node, token)` reads both without asserting, once the
  node's motion has settled, since a colour read mid-transition is one the
  text only passes through: whether the node is painted in the token, and
  its ratio on its painted background. It throws for a node the page does
  not draw, under `display: none`, hidden, or of no size: such a node still
  computes a colour and a background, and would read as painted in its
  token at AA. A case that reads a part of a stepper or a tab shows that
  part first; the import wizard's colour cases show the processing, review
  or confirm step they read, since Material lays another step's content out
  without drawing it.
- `expectPainted(node, token, label, floor = 4.5)` asserts on that verdict,
  naming the node by `label`. The verdict's own case checks it both ways: a
  node in its token on white reads as painted in it at 4.5:1 or better, a
  node in another token as not painted in it, and a pair on gray-800 as
  below 4.5:1. `expectPainted` itself runs in its spec on a passing node
  only, so nothing holds its own assertions to a node that should fail.
- `PALETTES` lists the four rendered modes, each theme with and without
  high contrast, and `inPalette(classes, fn)` runs `fn` under one of them
  and puts the three palette classes back as they were. It is async-safe:
  when `fn` returns a promise, the classes go back once it settles, through
  the restore `withTheme` uses, so a read after an `await` still sees the
  palette it asked for.

The muted lines on the goal card, the forecast and the Goals tab are held
this way, over `PALETTES`, with a computed opacity of `'1'` beside the token
and the ratio
([accessibility.md](accessibility.md#resting-text-is-a-token-and-a-resting-fade-fails)).
So are the upload step's receipt-or-statement chips:
`import-wizard.component.spec.ts`'s *reads each receipt-or-statement chip's
label at AA and the checkmark at 3:1 in the four palettes, in both states*
reads the picked chip's label and checkmark on its fill and the other chip's
label on the page, with each chip picked in turn, at rest. It expects each
label and the selected chip's focus overlay before it reads the palettes,
and a part a Material rename stops matching fails it rather than skipping
every palette
([ADR 0193](ADR/0193-a-row-that-is-no-photo-is-no-drag-item-the-receipt-or-statement-chips-are-measured-and-the-upload-area-shows-where-a-photo-will-land.md)).
axe left the chips `incomplete` while their focus-indicator spans stood
over the labels, and again once Material 22.2 put each chip's 48px
touch-target span inside the label; with both spans hidden it scores them,
in each scheme
(*scores the receipt-or-statement chips' labels for contrast with their
focus-indicator spans hidden in the light scheme*, and the dark), and a
focused chip's label is read under its state layer, picked or not
([ADR 0200](ADR/0200-on-a-phone-the-review-card-gives-its-rows-the-cards-width-photos-stand-together-above-other-files-and-the-upload-area-hands-focus-on-only-when-it-held-focus.md)).

No spec keeps a copy of its own. This grep names `painted-contrast.ts`
alone, since 37 spec files folded onto it
([ADR 0194](ADR/0194-one-painted-contrast-helper-and-one-focus-hand-off-a-card-is-scored-part-by-part-and-no-page-skips-a-heading-level.md)):

```bash
grep -rnE 'function (expectPainted|tokenValue|tokenColour)\b|const (expectPainted|tokenValue|tokenColour) = \(' src
```

What the fold settles is the token: `tokenValue` reads its probe once
motion has settled, through `computedAs`, which reads what any raw value
computes to (a colour as the browser keeps it, a gradient, a size) on a
probe on the body. A node is read settled only where its case goes through
`expectPainted`, `expectToken`, `paintedVerdict`, `paintedColor` or
`paintedBackground`:

- **A value with no ratio to hold**, an edge's colour or a size, goes
  through `expectToken(node, token, label, property)`, which compares the
  node's settled `property` with what the token computes to as that
  property. `property` is a hyphenated longhand (`'border-top-color'`); a
  camel-cased or misspelt name, which would read `''` on both sides, and a
  shorthand, which could never pass, throw, and so does a token no palette
  on `<html>` defines and a node the page does not draw. Eight spec files
  call it, beside `painted-contrast.spec.ts`, which holds it.
- **A ratio with no token of its own**, a field's suffix that inherits its
  colour, goes through `paintedVerdict(node, token).ratio`, so a node of no
  size is refused before it is scored; never `ratio(paintedColor(node),
  paintedBackground(node))`, which scores whatever it is handed.
- **A colour, a token and a ratio by hand.** Thirteen pairs still read the
  node with `getComputedStyle`, the token with `tokenValue` and the ratio
  apart, outside the fold's map: the duplicate warning's row icons, the
  saved answers' card, the goal form, the goal card, Budget Progress's
  three, the dashboard, Recent Transactions, the spending chart's two,
  Upcoming Bills and the weekly recap's lines. They read the node before
  the settle, as they always did, and fold onto `expectPainted` when next
  touched.
- **Three reads stay inline on purpose**, each a colour no shared helper
  paints: `theme-aliases.spec.ts`'s probe inside an open menu's panel, and
  the two hovered reads laid under an icon button's state layer, each
  through a local `underHoverLayer`: the transaction form's scan button and
  the recurring rules' glyph.

A new case uses the shared helpers
([ADR 0205](ADR/0205-a-page-guard-puts-the-page-back-between-specs-tailwinds-layer-is-held-to-a-record-the-date-run-fails-on-a-warning-the-stylesheet-gates-step-over-an-unquoted-url-and-an-axe-pass-that-skipped-a-rule-is-refused.md)).
Which palettes a read loops over follows the token: a token high contrast
overrides (`--text-secondary`, `--text-muted`) is read in the four of
`PALETTES`, as the household switcher's choices, the phone row's date and
the palette's keys are; a `--mat-sys-*` token high contrast leaves alone, in
plain light and dark, as the budget and plan dialogs' values and suffixes
are. High contrast moves `--mat-sys-outline-variant`, the buttons' disabled
label colours, a field's focus width and two of Material's transparent
lines, so a read of any of those runs in the four palettes:
`src/app/high-contrast.spec.ts` holds them over one host, an elevated card
with a progress bar on it, an outlined card, a card with a border of its own,
a bar on the page, a disabled button of five kinds and an outlined field, in
a 360px column, every read inside `withAppCascade` with the palette's classes
on `<html>` as the app sets them: the card's `::after` edge and the outlined
card's border at 3:1 on the card and the page, the own-border card's
`::after` transparent, the bars' outline, the disabled words in
`--text-disabled`, the field's focus 3px under high contrast and 2px outside
it, no box moved between a palette and its high-contrast twin, and each new
rule found once
([ADR 0246](ADR/0246-high-contrast-moves-materials-roles-and-its-own-borders-reach-3-1.md)). The budget form's slider case focuses its thumb with
`preventScroll` and keeps the page's scroll, since a plain `focus()` there
scrolled Karma's page 258px (*The page a spec starts on*).

### The theme

- `withTheme('light' | 'dark', fn)` stamps exactly one of `.light-theme` and
  `.dark-theme` on `<html>` and restores both afterwards, once the promise
  settles when `fn` is async. It is for probing tokens and stylesheet rules.
  It stamps exactly one because Material's `--mat-sys-*` are `light-dark()`
  pairs that follow `color-scheme`: a probe with neither class reads the
  host's OS scheme. A spec's page starts with the host scheme's class, which
  the page guard stamps (*The page guard*), so a probe that wants a named
  scheme still asks for it.
- Anything that reads `ThemeService.effectiveTheme()` (the category chip,
  the `categoryGlyph` pipe, the chart palette) ignores the classes. Drive it
  through the service: `withScheme(themeService, scheme, fn)` from `axe.ts`,
  looped over `AUDIT_SCHEMES`, or `setTheme(...)` and `TestBed.tick()`.
  `withScheme` ticks inside the Angular zone, because a tick from outside
  it makes the service's effect start a second tick, which Angular refuses
  as NG0101 and only logs. It throws when the class it asked for is not
  alone on `<html>`, so a stubbed service cannot pass the host's scheme off
  as the forced one, and it restores the preference, flushes it, and only
  then the classes.
- Restore both classes in a `finally`. A leaked `dark-theme` reads every
  later spec in the wrong scheme (ADR 0151), and the page guard fails the run
  that leaks one, naming the spec (*The page guard*).

### A `:hover` colour, from the CSSOM

Karma cannot put the pointer over an element.
`hoverValue(el, selectorPart, prop, pseudoElement?)` finds the `:hover`
rule that styles `el` and returns the value as declared, `var(--token)`
included:

- `selectorPart` is matched with `includes`, because emulated encapsulation
  rewrites `.chip:hover` to `.chip[_ngcontent-…]:hover`;
- a selector counts only if `el` matches it with each `:hover` taken to
  hold, so a rule for another element, or for the other theme's html class,
  is not returned;
- a rule that ends in a pseudo-element is read only when `pseudoElement`
  names it, as `'::before'`: Material paints a button's hover layer as
  `.mat-mdc-outlined-button:hover > .mat-mdc-button-persistent-ripple::before`;
- it throws when no rule declares the property for that target, naming any
  rule that declares it for another part of `el`, and when several rules
  disagree, since it does not compute the cascade between them. Enclosing
  `@media` and `@supports` conditions are not evaluated, and a shorthand
  declared with `var()` has no longhand to read, so ask for the shorthand.

Assert that the rule exists, then set its value on the element inline and
measure the result with `paintedBackground` or `paintedColor`.

### A focus indicator, from the CSSOM

A focus a spec gives a button by script is no reliable `:focus-visible`, so
a spec cannot focus a button and read what a keyboard user sees. It need
not: Material's indicator is the `::before` of the `.mat-focus-indicator`
element each control holds (a span inside a button, the menu item or the
tab itself, the round span of a checkbox, radio or switch), and the cascade
resolves its border, margin and display whether the control has focus or
not; only its `content` waits for the control's own show rule.
`core/services/testing/focus-indicator.ts` reads it there, and focuses
nothing. A control other than a button is read through its parts
(`chipIndicatorParts`, `chipRemoveIndicatorParts`, or the element whose
`::before` is the indicator and the element Material lays the focus tint
on), and a tint keyed on real focus or on a key manager's active option is
counted once the case has put the control in that state:

- `readIndicator(button)` gives the indicator's display, style, width,
  colour, margin and corner, the button's own text colour, and the opacity
  of the state layer Material lays under a keyboard-focused button, read
  with Material's `cdk-keyboard-focused` class put on the button for the
  read and taken off after, unless the button carried it already: the
  reading leaves the button as it found it. Its ratio is the line on what it
  is drawn over: inside, the button's own fill with that layer laid on it;
  past a negative margin, what the button stands on; the worse of the two
  where it straddles the button's edge. It names, by class, each ancestor
  that cuts the line off (`clippedBy`): one whose overflow is not visible,
  or that contains its paint, when its padding box does not hold the line,
  and one with a clip-path when its border box does not; a clip-path's own
  shape is not read. `focus-indicator.spec.ts`'s *what readIndicator reads*
  puts a 100px stroked button in a 96px box that cuts it each of the three
  ways, and in a roomy box, and holds what it names and the focus class it
  leaves.
- `expectIndicatorInEveryPalette(control, label, { colourToken, parts })`
  holds it, in each of `PALETTES`, to the design: shown, a solid line 2px
  wide (3px under high contrast), in its element's own colour, which is the
  control's text colour, or in `colourToken` where it is not drawn in that,
  as a held button's is, 3:1 or better on what it is drawn over (by its
  line, or by a band laid inside it where the line cannot, as on a switch
  that is on), and cut off by nothing. A button's is drawn inside it, and an
  icon button lays no focus state layer under it; another control's is drawn
  where Material places it, and, given `parts`, it is held to showing by its
  `content` too, the case having focused the control or made it the active
  option. Where focus is on the control or inside it, the focused element
  draws no outline of its own beside the indicator.

An element that is no Material control has no such `::before`. A scroll
region shows the app's own `:focus-visible` outline, and that is there to
read only while the element matches. So its case does focus it, as a key
press does, through the CDK's `FocusMonitor.focusVia(el, 'keyboard')`,
holds first that the element then matches `:focus-visible`, so that a focus
that did not take as a keyboard's fails there and not in a figure, and
reads the outline by computed style: solid, 2px wide and 2px outside the
element, in `--color-primary`. `outlineClippedBy(el)` names the ancestors
that cut it (*One helper per job*). The scroll region directive's probe,
Monthly Details' container and a confirm dialog's scrolling message are
read so, the last in every palette, 3px wide under high contrast and 3:1
or better on the dialog it is drawn over
([ADR 0244](ADR/0244-a-region-that-scrolls-takes-focus-a-name-and-its-keys.md)).

`src/app/focus-indicator.spec.ts` holds the rules themselves in the CSSOM,
each against the Material rule it must outrank: every kind of button on a
host of its own, and, under *the focus indicator of other Material
controls*, a chip, a menu item, a tab, a switch off and on, a discrete
slider's thumb, a checkbox, a radio button, a button toggle, a step header, a sidebar link, an expansion
panel header, a datepicker's day, month and year cells, and a select's
option, each focused by the keyboard in every palette. It finds the rule
that clears the app's own outline under `(forced-colors: none)` and nowhere
else, so forced colours keep Material's outline. The real templates hold
theirs where they stand: the search pills' Save, Cancel and suggestion
removes, an open history row's pinned pin, the goal card's Edit and Delete,
and the shortcuts hint's dismiss, with the import wizard's chips and Review
step header and the period selector's toggles, six component specs that call
`expectIndicatorInEveryPalette` in all
([ADR 0196](ADR/0196-sibling-controls-say-what-they-act-on-a-name-holds-its-shown-words-a-focused-button-shows-an-indicator-inside-it-focus-stays-in-the-list-after-a-delete-and-a-failed-dashboard-read-is-quiet.md),
[ADR 0201](ADR/0201-focus-goes-through-one-helper-one-indicator-marks-every-material-control-a-picker-gives-focus-back-to-its-menus-button-focus-after-a-delete-follows-the-row-that-followed-and-nothing-focused-stays-under-the-undo-notice.md)).

**Forced colours, in a lane of their own.** Karma's Chrome renders in its
own colours, so what forced colours keep is read only by
`npm run test:forced-colors`, over `*.forced-colors.spec.ts`, through
`karma.forced-colors.conf.cjs`: a copy of the builder's built-in Karma
configuration (`getBuiltInKarmaConfig` in
`@angular/build/src/builders/karma/karma-config.js`), since a
`--karma-config` makes the builder start from nothing, with one browser in
place of its launchers, ChromeHeadless started with `--force-high-contrast`,
and with `kjhtml` left out of its `reporters`, as `angular.json` leaves it
out of every run (the builder hands its own list to Karma over the file's).
That flag turns `(forced-colors: active)` on in ChromeHeadless on macOS, and
so does `--blink-settings=inForcedColors=true`; `--force-prefers-contrast`
and `--enable-features=ForcedColors` turn nothing on. `test:ci` leaves these
specs out with its second `--exclude`, and CI never runs them: the lane is
local, like `test:ios`. Four files, thirty-one cases.
`focus-indicator.forced-colors.spec.ts` first reads that it *runs in forced
colours*, so a run in a browser that renders none fails rather than passes,
then that *a focused Material button keeps an outline*, every kind the app
holds; that a sidebar link's indicator stands inside the outline that marks
the page's own link; that a resting filled button, flat, warn or raised,
keeps the 1px solid outline Material's own sheet draws round it there, off
its face, and a warn button the boundary and words of its primary twin
([ADR 0247](ADR/0247-a-filled-buttons-boundary-in-forced-colours.md)); that a resting stroked button draws one line, its 1px border
on every side in one colour off the surface, with no outline round it;
that a resting FAB, a mini FAB and the transactions page's own Add are
bounded by the transparent 1px border Material lays over the face on
`::before`, which forced colours paint, off the surface around it, the
glyph off the face; that the line over a dialog's row of buttons is solid,
a pixel or more, off the dialog's surface
([ADR 0319](ADR/0319-the-unit-suite-runs-under-forced-reduced-motion-in-a-local-lane-and-forced-colours-read-a-stroked-button-the-fabs-and-a-dialogs-row-line.md)); and that a narrow toggle row keeps Material's band on its checked
segment. `state-cues.forced-colors.spec.ts` reads its own *runs in forced
colours*, then the four state cues through the real components, each mark
against the surface painted under it (`paintedBackground`, every colour
asserted opaque first): a pinned and an unpinned pin by face and font-set
class, the chosen month chip's tick, the chosen period's tick, and the
saved row's ring and glyph in the phone list and in the table ([ADR 0248](ADR/0248-chosen-pinned-and-saved-carry-a-tick-or-a-filled-glyph.md)).
`shell-lines.forced-colors.spec.ts` reads its own *runs in forced colours*,
then the shell's stale line and offline line: each box stands on the very
colour painted under its host, the warning fill unpainted, and draws a
solid edge of a pixel or more on all four sides in one opaque colour that
is not that surface, with its words off it too; the stale line's *Refresh*
keeps an outline on four sides. At rest each box reads an edge `0px` wide.
`card-shape.forced-colors.spec.ts` reads its own *runs in forced colours*,
then five cards under `withAppCascade`: an elevated, a filled and a stat card
paint no fill and no shadow of their own, and are marked off by the
transparent 1px border Material lays on `::after`, which forced colours
paint on four sides, over the card's whole box and round its own 16px
corner; an outlined card, and the 12px one inside another card, draw their
own border and nothing on `::after`. The six cards that set
`--high-contrast-card-edge: transparent` are laid as Material's card under
their component's compiled stylesheet (`mountUnderSheet`), a case each, and
held to one edge: their own border round their own corner, 24px on the
sign-in card and 16px on the others, with the `::after` line transparent. A
last case reads an elevated card's line in the system's text colour. The six
cases and that one are read with the app's own high contrast off and on,
since its rule sets the same `::after`.

**Reduced motion, in a lane of its own.** `npm run test:reduced-motion`
runs the whole unit suite, `test:ci`'s two excludes kept and no coverage
taken, through `karma.reduced-motion.conf.cjs`: the forced-colours
configuration with one launcher changed, ChromeHeadless started with
`--force-prefers-reduced-motion`, which turns
`(prefers-reduced-motion: reduce)` on for `matchMedia` and for every
`@media` rule. It is the page a machine with Reduce Motion on gives
`test:ci`. The lane is local, like `test:forced-colors`, and CI never runs
it ([ADR 0319](ADR/0319-the-unit-suite-runs-under-forced-reduced-motion-in-a-local-lane-and-forced-colours-read-a-stroked-button-the-fabs-and-a-dialogs-row-line.md)).

- **The test page ends a transition at once there.** Under the query, and
  under its own `reduced-motion` class, `styles.scss` gives every element
  `transition-duration: 0.01ms !important`, so a property with no
  transition of its own has one, and a width, a padding or a font size is
  read in the task that set it at the value it had before. The first run
  under the launcher failed 378 cases for that. `test-page.scss` therefore
  holds a second rule, under the same query, that gives every element, and
  every element under the class, `transition-duration: 0s !important`; it
  comes after the app's sheet and wins the tie. The class is named because
  the real `AccessibilityService` stamps it where the page answers the
  query. On a page that answers `no-preference` the rule applies to
  nothing. `test-page.spec.ts` holds it: *ends a transition at once on a
  machine that asks for reduced motion, after the 0.01ms the app gives
  every element there*.
- **A case that reads motion while it runs calls `needsMotion()` first.**
  The helper (`no-motion.ts`) marks the case pending, with the reason, on a
  page that answers the query and does nothing on any other. Twenty
  cases call it: eleven of the returning header's tooltip and its slide,
  the one that reads the app's 0.01ms among them, four of
  `painted-contrast.spec.ts`, the list's two-second flash twice, two of the
  axe harness's and the period selector's tick. A case whose code asks
  `matchMedia` for the feature stands in for the answer instead, as the
  review card's two scroll cases do.
- **The run.** 16,328 passed and 23 were skipped, the twenty and the three
  the suite already skips, in about three minutes.
- **The emulator and date lanes, read there once.** On 31 December 2026
  the emulator lane, the date lane and the emulator date lane were run with
  the same configuration and launcher in place of their own, by hand: no
  script does it. The emulator lane passed 1,161 of 1,161; the date lane
  1,912 of 1,912 and the emulator date lane 61 of 61, each under
  `America/New_York` and again under `Asia/Tokyo`. None was skipped, since
  no case of theirs calls `needsMotion()`. The first emulator run passed
  every case and still failed: the page guard named the lock screen's
  smoke spec for leaving the `reduced-motion` class on `<html>`, which its
  outliving module stamps only where the page answers the query. It calls
  `keepTheThemeWhereFound()` now.

### An option or a menu item in a state

A select's options and a menu's items are painted differently at rest,
active and selected, so one glyph sits on several tones.
`core/services/testing/option-states.ts` puts a select's options through
them:

- `chooseOption(select, value, flush)` opens the panel and clicks the
  option, so whatever the host binds (a form control, `ngModel`, a selection
  handler) takes the value as it would from a pointer.
- `eachOptionState(select, flush, check)` opens the panel and calls `check`
  once per option per state. **Selected** is each chosen option with the
  active mark taken off it: the panel opens with the chosen option active,
  and Material paints the active layer in place of the selected fill.
  **At rest** is every other option. **Active** is each option not chosen,
  made active in turn, as the arrow keys make it. A multiple select paints
  no selected fill, so there a chosen option, still passed as `'selected'`,
  is painted as one at rest. Hover is left out: Karma cannot hover, and
  Material's hover layer (0.08) is fainter than its active one (0.12), so
  what reads on the active layer reads on the hovered one.
- `GLYPH_PROBE_COLOURS` names the two colours to choose: the lightest seeded
  category colour, which a light surface reads worst, and the darkest a
  category can take, which a dark surface reads worst.

A menu has no helper. Open it through its `MatMenuTrigger`, give each
`MatMenuItem` `focus('keyboard')` in turn, and assert `cdk-keyboard-focused`
on its host before measuring, since the keyboard's focus layer is a state a
pointer-free spec cannot otherwise reach. The menu focuses its first item
as it opens, and that layer covers the item's own fill, so a case that
measures a marked item's fill, such as the current category, makes a later
item the marked one (`category-suggestion.component.spec.ts`).

Both render in the CDK overlay, so the describe removes
`.cdk-overlay-container` after each case (see *In both shapes*).

## The noise floor

`test:ci` prints console output from paths that deliberately report a failure.
The floor is a recorded number, not a gate: it exists so a new line is noticed.

| | Base (`7b693953`) | `26.10.175` | `26.10.177` | `26.10.178` | `26.10.179` | `26.10.180` | `26.11.181` | `26.11.182` | `26.11.183` | `26.11.184` | `26.11.185` | `26.11.186` | `26.11.187` | `26.12.195` |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| ERROR | 40 | 53 | 53 | 44 | 44 | 44 | 44 | 43 | 43 | 43 | 43 | 42 | 42 | 47 |
| WARN | 38 | 60 | 60 | 60 | 60 | 62 | 63 | 63 | 60 | 60 | 60 | 35 | 35 | 35 |
| LOG | 26 | **0** | **0** | **0** | **0** | **0** | **0** | **0** | **0** | **0** | **0** | **0** | **0** | **0** |
| 404 | — | — | — | — | — | — | 26 | 7 | 7 | 7 | 7 | 7 | 7 | 7 |

**Counting it.** From `26.12.195` a console line prints once, behind the
progress reporter's ANSI rewrite, and `grep -c 'ERROR: '` is the count. Up
to `26.12.194` it printed twice, once behind the rewrite and once plain,
because the HTML reporter printed every browser log as well
([ADR 0234](ADR/0234-the-test-page-holds-no-html-reporter-and-keeps-the-one-rule-its-stylesheet-gave.md)):
the columns before `26.12.195` are the raw count halved. A comparison
across that line must halve the older side or it reads as a halving that
did not happen. A run that asks for `kjhtml` prints twice again.

**The 404s are counted apart, and by their text.** Karma's own web server
prints a `WARN [web-server]: 404: <path>` line, once, for each file a spec
asks for that the test target does not serve. `WARN: ` does not match it, so
the WARN row does not count it, and it printed once even while every console
line printed twice. `26.11.181` printed 26:
nineteen for `/assets/icons/icon-128x128.png`, which the About page's icon
case asked for before the test target served the icons, and seven for the
fonts, which it serves by decision not at all (*Karma serves no fonts*).
`26.11.182` printed those seven and no other. They are the floor's 404s, in
any order:

```
WARN [web-server]: 404: /assets/fonts/material-icons.woff2            ×2
WARN [web-server]: 404: /assets/fonts/pt-sans-latin-400-normal.woff2  ×2
WARN [web-server]: 404: /assets/fonts/pt-sans-latin-700-normal.woff2  ×2
WARN [web-server]: 404: /assets/fonts/pt-sans-latin-400-italic.woff2  ×1
```

Any other 404 is a finding. A broken image source added to a rendered
template, tried once and removed, printed a 404 the floor does not list on a
run that stayed green: the floor, not a spec, is what catches a missing
asset
([ADR 0187](ADR/0187-repeated-controls-name-their-item-the-upload-area-has-one-button-and-numbers-photos-among-photos-resting-text-is-a-token-sentences-end-in-the-readers-stop-and-a-spec-that-expects-nothing-fails.md)).

**AngularFire's advisory is silenced where it is caused.** AngularFire
prints a one-time advisory, *Calling Firebase APIs outside of an Injection
context may destabilize…*, the first time a zone-wrapped call runs outside
any injector. Each file that reaches such a call calls
`silenceFirebaseWarnings()` at module scope for itself, as
[ADR 0088](ADR/0088-the-smoke-harness-owns-the-noise-it-makes.md) has every
smoke file do, so a file run alone is as quiet as the suite. The unit
callers are ten: `firestore.service.spec.ts`; the eight that reach
`deleteField()`, in the spec, the service under test or both
(`auth.service.spec.ts`, `goal.service.spec.ts`,
`household.service.spec.ts`, `household-plans.service.spec.ts`,
`provider-key.service.spec.ts`, `recurring.service.spec.ts`,
`search-answer-history.service.spec.ts` and `transaction.service.spec.ts`);
and `data-management.component.spec.ts`, whose component calls
`terminate()`. A new spec that prints the advisory alone joins the list, and
the helper's header with it. Module scope runs when the bundle loads, so
under `test:ci` the whole suite runs silenced through any one of them, and
the floor above does not move; `test:dates` runs two of them without
`firestore.service.spec.ts`. A lone `test:dates` run prints no `WARN: ` or
`ERROR: ` line in either zone, only Karma's three font 404 lines (*Karma
serves no fonts*). Each case among its specs that makes the code under test
warn on purpose spies the console and expects the line it causes. The
household ledger's and plans' specs, for their `[HouseholdLedger]` and
`[HouseholdPlans]` warnings, and the export spec, for its PDF cases' *Error
loading font from* warnings, hold their prefixes through `quietConsole`
(*One helper per job*) and check after every case that each held line was
read; the cloud provider base's and the native receipt's cases spy in the
case and expect that one call. So a run of those specs alone keeps
[ADR 0123](ADR/0123-the-unit-sweep-is-silent-on-a-normal-path.md)'s silence
too
([ADR 0195](ADR/0195-a-gate-holds-the-test-main-to-the-builders-init-specs-stay-out-of-the-stylesheet-a-lone-date-run-is-silent-and-the-opacity-gate-reads-a-url-in-a-comment-as-a-comment.md)).

**The date run fails on a warning.** `npm run test:dates` runs its 26
specs, 1,912 cases in each zone, through `scripts/quiet-run.mjs`, after
that script's own `--self-test` of 28 cases. Karma prints each console line
a spec lets through as `WARN: '…'` or `ERROR: '…'` and still exits 0 when
every case passed, so the wrapper reads the run's output line by line, ANSI
sequences taken out and a carriage return ending a line, and fails the run
when a line's own level is `WARN: ` or `ERROR: `, listing each such line
once after Karma's output, even when every spec passed. A `LOG: `, `INFO: `
or `DEBUG: ` line passes, and so does Karma's own `WARN [web-server]: 404`
line for the three fonts, whose bracket stands between the level and its
colon. A failing command keeps its own exit code. CI runs it under New York
and under Tokyo. `test:ci` is not wrapped and stays a recorded floor, not a
gate: the lines the table above counts come from specs off the date list
([ADR 0205](ADR/0205-a-page-guard-puts-the-page-back-between-specs-tailwinds-layer-is-held-to-a-record-the-date-run-fails-on-a-warning-the-stylesheet-gates-step-over-an-unquoted-url-and-an-axe-pass-that-skipped-a-rule-is-refused.md)).
A failing run of either prints one more line, the seed the page guard's
reporter logs at the first failure, as a `LOG: ` line (*Printing the
order*); a run that passes prints none, so the floor's `LOG` row stays at
zero.

**Three WARN lines come and go.** On some runs `firestore.service.spec.ts`'s
`afterAll` deletes its app while the SDK still has work queued on it, and the
SDK then warns three times that *Firebase App named 'firestore-unit-…' already
deleted*. Up to `26.11.185` WARN read 63 on those runs and 60 on the rest: the
base of the `26.10.178` wave read 63, and that wave's measures read 60 and 63.
`26.11.186`'s 35 is a run without them. Judge a new line by its text, not by
that difference of three. One more comes and goes:
`offline-queue`'s *Reclaimed 1 item(s) interrupted mid-sync* printed one time
fewer on one `26.10.179` run, which read 59 against two that read 60. And
*[OfflineQueue] Reclaimed 2 item(s) interrupted mid-sync*, from
`offline-queue.service.spec.ts`, the one spec that opens the real queue,
printed on each of three runs of `6933ef86`, the source of `26.11.186`, and
on two of three of `26.11.187`, whose third read WARN 34 with every other
line the same; `26.11.187`'s 35 is a run with it.

LOG fell to zero because `no-console` now bans `console.log` outright; the five
lines over the base when it was first recorded (43 ERROR and 40 WARN) are
expected-failure paths in new specs, and so are the ten ERROR and twenty WARN
lines above that earlier figure, which came from specs added since; the wave
that recorded `26.10.173` added none, and neither did the ones that
recorded `26.10.175` and `26.10.177` (the latter's lines, deduplicated, match
`26.10.176`'s one for one). The wave that recorded `26.10.178` added none
and took nine away. They were not expected failures: the dashboard spec's
three failed-save cases flushed with `TestBed.tick()` from the spec body,
which entered the zone mid-tick and reported `NG0101`, nine ERROR lines
before that wave and twelve once the widget's publishing effect tracked more
reads. Those cases flush with `fixture.detectChanges()` now, and the spec
prints none. The wave that recorded `26.10.179` added none either, and neither
did the one that recorded `26.10.180`: its 62 is the three *already deleted*
lines on top of a run whose *Reclaimed 1 item(s)* line printed once fewer, and
every line, deduplicated, matches `26.10.179`'s base. The one that recorded
`26.11.181` added none either: its 63 is the three *already deleted* lines on
top of 60, on both of its runs; it adds and removes no `console` call under
`src/`; and every line printed by the fourteen unit spec files it edits comes
from a case that predates it. The one that recorded `26.11.182` added none
and took one away: the budget form's failed save, *[BudgetForm] Save
failed:*, is spied on and expected in the case that causes it, and every
other line, deduplicated, matches `26.11.181`'s base; its 63 is the three
*already deleted* lines on top of 60. The one that recorded `26.11.186` added
none and took twenty-five WARN lines and one ERROR line away: the lines a lone
`test:dates` run printed, which the cases that cause them now hold back or
expect (above), and every other line, deduplicated, matches `26.11.185`'s
base. The one that recorded `26.11.187` added one and took it away again:
the sign-in card's alert, keyed by the failure count and tracked by
identity, made Angular warn NG0956 in development when a second failure set
the same words before the card was drawn again (`f76f9430`); its entry is
tracked by a field now (`5d554a5b`), and a case holds that nothing warns
(`1857369a`). Every other line, deduplicated, matches `26.11.186`'s base,
read from a run of `6933ef86`. The one that recorded `26.12.195` added
none: it adds no `console` call, and read at `6f0f4551`, the source of
`26.12.193`, the tree printed 86 ERROR and 70 WARN lines raw through both
reporters, 43 and 35 halved, and 43 and 35 through one. The five ERROR
lines over `26.11.187` came with waves that recorded no column: one before
`26.12.193`, and four with `26.12.194`, whose restore specs print *Backup
restore skipped rows* four more times. **Rendering
twenty-four real templates added none of them** — a template that renders
quietly is the normal case, and a new line here means a real code path started
reporting something.

## Coverage, and the one named exemption

There are **no coverage thresholds configured anywhere** — not in
`angular.json`, not in `package.json`, not in `ci.yml`, and there is no
`karma.conf.js`. CI uploads `coverage/` as an artifact and nothing reads it. A
target is therefore a number someone committed to in a record, not a gate.

The fresh report is written under `coverage/home-account/**app**/…`. A stale
pre-`app/` tree may still be sitting beside it from an older run; reading that
one gives figures like 1.33 % for a file the suite covers well. **Check the
path.** A run narrowed with `--include` roots its report at the files it
loaded instead — `coverage/home-account/core/services/…` for
`auth.service.spec.ts` alone — and leaves the last full run's `app/` tree
beside it, older and still readable. The test main is left out of the report
(`"codeCoverageExclude": ["src/test-main.ts"]` in the test options): under
`--code-coverage` the builder instruments a test main as it does any source
file, and this one, the first instrumented file directly under `src/`, moved
the report's root to `coverage/home-account/src/app/…` and added four
statements to the denominator.

### `auth.service.ts` — exempt, at 81.30 % statements

`FirebaseAuthentication` is a `registerPlugin` **Proxy over an empty target**
(`@capacitor/core` `dist/index.cjs.js:161`). `spyOn` reads an `undefined`
property descriptor and throws, so three call sites are **unreachable in
Karma**: `signInWithGoogleNative`'s `FirebaseAuthentication.signInWithGoogle()`,
the same call in `reauthenticate`'s native arm, and `deleteFirebaseUser`'s
plugin sign-out, `FirebaseAuthentication.signOut()` — about 20 statements.
The `signInWithPopup` / `reauthenticateWithPopup` ESM call sites (in
`signInWithGoogleWeb` and `reauthenticate`'s web arm) are unspyable for the
same reason.

What covers them instead is `auth.service.smoke.spec.ts`, 667 lines against the
real emulator — and `test:ci` excludes smoke, so none of it counts toward the
figure. This is the same situation the suite already excuses for
`firestore.service.ts`.

Retrofitting an injectable seam onto the sign-in path — the cure
`NativeAnalyticsTransport` already uses for its dynamic import — is production
surgery, and was deliberately not done for a coverage number.

The reachable half **is** covered, by one tier or the other. Karma runs the
auth-state listener's branches with ADR 0052's guards, the reload on an
account change the page did not start and its own-change marker (ADR 0163),
`signOut` with its catch, and account deletion's web arm. It also runs the
five profile writers past their guards: `updateUserPreferences`,
`clearUserPreferences`, `updatePreferenceFields`,
`clearStoredProviderApiKeys` and `updateUserProfile`. Each sends its write
through the private `writeUserFields` seam, which the unit spec holds open,
so the field maps they build (the `deleteField()` sentinels included), the
re-read of the signal once the write lands and the merge into it all run
under Karma ("a write that lands after the signal moved", ADR 0166). What
no Karma spec executes in them is the seam's own body, the real
`updateDoc`, and `updateUserPreferences`' return on an empty map. The
emulator suite runs `getOrCreateUser` on both arms including its
`stillSignedInAs` guard, and each writer's real round trip: the dotted
paths, the `deleteField()` deletes, the parent map the SDK creates for a
nested path, and a nested write over a stored value that is not a map.

### The other four

| File | Statements |
|---|---|
| `core/services/analytics-transport.ts` | 85.29 % |
| `features/settings/ai-settings-page/…component.ts` | 96.73 % |
| `features/ai/import/file-dropzone/…component.ts` | 85.60 % |
| `core/services/category.service.ts` | 97.01 % |

`file-dropzone.component.ts` reached its figure from 65.64 % **purely by being
rendered** — its uncovered block was the drop handler, the remove button and
the preview tile, all of which only exist in the template. That is the whole
argument for this rule in one file.

## Charts

`provideAppCharts()` from `src/app/core/config/chart.config.ts` is **mandatory**
for any describe rendering a component with a `baseChart` canvas
([performance.md](performance.md#chartjs-pieces)) — the registry is
hand-listed so unused Chart.js pieces tree-shake, and a missing controller
throws. Chart.js does draw a real
`<canvas>` headless, so a chart component renders in full; it needs no partial
template.

**A series' second cue is read from its dataset, and a hatch from its
pixels.** A chart's dash, point style and edge are plain dataset fields, so
`spending-analysis.component.spec.ts` and
`monthly-comparison.component.spec.ts` read `borderDash`, `pointStyle`,
`pointRadius`, `borderWidth` and `backgroundColor` off `chartData()` at each
granularity, and that the three lines' dashes differ. A hatched fill is a
`CanvasPattern`, which shows nothing of its tile, so
`chart-pattern.utils.spec.ts` and the Monthly Comparison cases paint it on a
canvas through `paintedPixels` (`pattern-pixels.ts`) and count the pixels in
the series' colour, the tint's and clear ones: a dense tile paints more of
the line's colour than a sparse one, and a theme change redraws the pattern
in the new colours
([accessibility.md](accessibility.md#a-chart-reads-as-text)).

**A tooltip's line is asked of the chart, not read off the canvas.**
`forecast.component.spec.ts` and `spending-analysis.component.spec.ts` call
each chart's label callback with a point and read the string beside the
table's cell. On the emulators `chart-figures.smoke.spec.ts` goes one step
nearer the page: on `/reports` through the real routes, for an account
whose base currency is the yen, it takes the chart the page drew
(`Chart.getChart`), makes a point active as a pointer over it does, and
reads the tooltip's body lines beside the table's cell, on Spending
Analysis and on Forecast. Nothing is read off the canvas's pixels
([ADR 0302](ADR/0302-a-charts-tooltip-prints-its-tables-figure.md)).
