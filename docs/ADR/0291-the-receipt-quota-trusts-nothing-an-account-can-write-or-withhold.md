# 291. The receipt quota trusts nothing an account can write or withhold

**Status:** Accepted, implemented · **Date:** 2026-12-27

Reference documentation lives in [../receipt-quota.md](../receipt-quota.md),
[../account-deletion.md](../account-deletion.md),
[../deploy.md](../deploy.md),
[../emulator-blind-spots.md](../emulator-blind-spots.md) and
[../e2e.md](../e2e.md).

The receipt quota was moved to the server so that it would hold against a
client other than this app
([0094](0094-the-receipt-quota-is-recounted-from-the-bucket-it-limits.md)).
It did not, in two ways. The recount took an account's limit from
`subscription.tier` on the account's own profile, a field the rules let
that account write: one write, and the next recount stored the premium
tier's `limit: 0`, which `storage.rules` reads as unlimited. And the
recount removed the quota document whenever the profile was missing, while
`storage.rules` lets every upload through for as long as that document is
missing: an account that never created its profile, or deleted it, was
never counted at all. Either let any signed-in account keep 2 MB images
without limit, at the operator's cost. Neither exposed anyone's data.

Both had stood since the recount reached `main` on 2026-09-02. The field
had been the account's to write for longer; until the recount, nothing on
the server read it. Both were found on 2026-12-25 and 26, the first while
the open issues were being sorted into milestones and the second while the
fix for the first was being planned.
Nothing was filed for either, because the repository is public. This
record closes both, and it was live before it was public: the rules and
the two recount functions were deployed by hand and read back before the
branch that carries them was pushed.

Amends
[0094](0094-the-receipt-quota-is-recounted-from-the-bucket-it-limits.md):
who writes the tier its recount reads, and what a missing profile means to
it. 0094 removed the quota document for a missing profile so that a
recount arriving after an erasure would leave nothing behind; that now
happens only once the account's objects are gone too. Its *Known gaps*
says the only way to change a tier is to edit the document by hand, which
the rules did not hold and now do. Its decision that the two options
together *give a single serialized worker* is true of each trigger and not
of the pair, and is corrected where it is quoted.

Amends [0004](0004-tier-gated-analytics.md): the tier it gates the
usage-statistics switch on is the operator's field. Until this record that
entitlement was held by the page alone.

Keeps 0094's recount from the bucket, its whole-document write, its two
triggers and their options, its fail-open window for a missing document,
and the split [../remote-config.md](../remote-config.md) states: who is
premium is on the profile, what a tier gets is in Remote Config. Keeps the
cascade of [0018](0018-account-deletion-is-a-client-side-cascade.md), which
deletes the profile late, and the rule of
[0158](0158-an-account-holds-up-to-ten-memberships-each-named-by-an-index-it-owns.md)
that a profile's delete is its owner's alone.

## Context

**The tier.** `userOptionalsValid` in `firestore.rules` asked one thing of
`subscription`: that it be a map. A profile could be created with the
field, and `updateDoc(profile, { 'subscription.tier': 'premium' })` from
any signed-in client passed. `recountReceiptQuota` reads that field off
the profile through the Admin SDK and writes the tier's limit beside the
count. The app's own pages read it as well: a premium account's
usage-statistics switch is enabled
([0004](0004-tier-gated-analytics.md)), and `/data` reads *N receipt
images stored (unlimited)*. No build of the app ever wrote the field. The
clause was written for a writer that does not exist yet, the billing work,
and it admitted every other one in the meantime.

**The missing profile.** 0094 found, while it was being built, that
deletes keep arriving after an account is gone: the erasure sweeps the
receipt objects and deletes the profile late, and a recount that wrote a
quota document then would leave it under a profile nothing sweeps. So the
recount deleted the document whenever the profile was missing. Separately,
and by 0094's own decision, `storage.rules` fails open on a missing
document, for the sake of a new account's first receipt. The two together
made a state neither had named: an account with objects, no profile and no
document, which every upload passes. The profile is the account's to
create and to delete. A client that signs in and never loads the app has
none, and the app's own delete of it is one call.

**Why the second needed a decision.** The first is two clauses in the
rules. The second has no such answer there, and the obvious repair at the
function, keep counting unless the account itself is gone, cannot be
decided from where the function stands (see *What was rejected*).

**The order.** A public repository shows a fix to every reader at the
moment its branch is pushed. The pipeline deploys after a merge, and a
merge waits for the pull request's checks. Pushed in the usual order, the
two ways around the quota would have been spelled out in public, in a
diff, a commit message and this record, some minutes or hours before
either was shut.

## Decision

### A client cannot write its own tier

`userCreateValid` gains `!('subscription' in d)`, and `userUpdateValid`
gains `!touched('subscription')`. A profile is created without the field.
On a standing profile a client can neither set it, change it, remove it,
nor drop it by writing the whole profile over, whether it names the field
whole or by a dotted path, alone or beside a field it may write. The
operator writes it, in the console today and through the Admin SDK when
billing exists; neither passes through the rules.

**The field is refused, not validated.** The `subscription is map` clause
leaves `userOptionalsValid`. With the field out of a client's hands, a
check of its shape on every client write would guard nothing, and would
let a slip made by hand in the console lock that account out of its own
preferences. A `subscription` stored as anything but a map, a string for
one, reads as the free tier: the app's `subscriptionTier` finds no `tier`
on it, and the recount's read of `subscription.tier` does not resolve
through it, so `limitForTier` is handed nothing. The profile stays
writable for everything else.

**The clause asks whether the write changes the field.** `touched` reads
the difference between the stored document and the written one, so a write
that repeats the stored tier changes nothing and passes. Every write the
app makes is therefore the same on a profile that carries a tier as on one
that does not: the `lastLoginAt` touch of every start, a preference by its
dotted path, the display name, and the removal of a pointer left from
before. So are two it does not send today: the photo, which its profile
service can carry, and the preferences map written whole.

**The delete stays the owner's.** Erasure needs it
([0018](0018-account-deletion-is-a-client-side-cascade.md)). So an account
can lose a tier, by deleting its profile: the one it creates next carries
none. It can never gain one.

**No other rule reaches the document.** The catch-all under
`users/{userId}` matches two segments below it, and the file's last block
denies. `receipt-client-mirrors.test.ts` reads every `match` block of the
file at its whole path from the service's root, however the path is
spelled and whatever blocks stand around it, and every `allow` in it, with
or without its semicolon. It holds that an `allow` which can reach a
profile and grants a `create` or an `update` needs the function that
carries the clause, as a term of its condition and not as a branch of one,
and that none grants a `write`. A `match`, a function or an `allow` it
cannot read fails the case rather than go unread. So the profile's
`create` and `update` pass through the two functions that carry the
clauses. The case reads the file as text: it holds what the file says, and
the emulator cases hold what the rules engine makes of it.

**A field named with the dot in it is not the tier.** The rules leave a
profile's other top-level fields open, so a client can store one whose
name is the whole string `subscription.tier`. Neither reader finds it: the
recount's read resolves the path, `subscription` and then `tier`, and the
app reads the nested property.

### The count follows the objects, not the account

The recount writes a count whenever any object stands under the account's
prefix, and removes the document only when there is neither a profile nor
an object:

| The profile | Objects under the prefix | The document after the recount |
|---|---|---|
| there | any number, none included | the count, and its tier's limit |
| missing | one or more | the count, and the free limit |
| missing | none | removed |

An account with no profile is held to the free limit. A tier is read off a
profile, and it has none: the decision does not ask for the field at all
where the profile is missing, and asks for that one field where it is
there.

The decision is `quotaAfterRecount` in `functions/src/receipt-quota.ts`, a
pure function beside the module's other helpers, which takes the profile's
snapshot, the listing's length and the limits. The trigger keeps what it
had: its listing, its profile read, and its write of the whole document
with `set()`. One step of it moved. The limits were resolved between the
profile's read and the write, and are resolved before the listing now:
whenever their cache has lapsed that is a call to another service, and
anything slow between a listing and its write is time in which the listing
goes stale. The profile's read stays between the two, and is the last
thing read: an erasure deletes the profile after it has swept the receipt
objects, and the later the recount reads the profile, the less often the
last of those recounts finds it still standing and writes a zero that no
later event removes.

**It does not ask whether the sign-in still exists.** That was the first
repair considered, and it would have kept 0094's erasure exactly as it was.
It reopens the door. A deleted sign-in's token is honoured by the rules for
the rest of its hour, so an account could delete its sign-in, be judged
gone, lose its count and upload for an hour, and sign-ins are free to make.
What can be counted on is the bucket.

### What a recount after an erasure does now

0094's *Deletes keep arriving after the account is gone* still describes
the events. What they do has changed. Each recount lists the prefix as it
stands when it runs. The cascade deletes the profile only after its
receipt sweep, so a recount that runs once the profile is gone normally
finds the prefix empty and removes the document, as before. Where objects
still stand then, a sweep having failed part-way or the server's own sweep
of a deleted row's objects still running, the recount writes their count
under a user document that is no longer there: the document 0094 would
not write. The delete trigger handles one event at a time, so its last
recount starts after the last delete, finds the prefix empty and removes
the document. The erased account normally ends with no quota document, as
before; the cases in which one stays are listed in
[../account-deletion.md](../account-deletion.md#known-gaps).

What is given up is the erasure of a count beside objects that outlived
their account: a sweep that failed part-way, or an object no row named.
0094 removed that count at the next recount and left the objects standing
uncounted, which is the state this record exists to end. Now the count
stays with them, and goes with the last of them
([../account-deletion.md](../account-deletion.md#known-gaps)).

### Live before it was public

Once every local check was green, in this order: the rules were deployed
alone (`firebase deploy --only firestore:rules`) and read back, the two
recount functions were deployed by name and read back, and only then was
the branch pushed and its pull request opened. The read-back is the CLI's
own lines: *released rules firestore.rules to cloud.firestore*, and on a
second run *latest version of firestore.rules already up to date*;
*Successful update operation* for each of the two functions. That was
2026-12-27, the rules at 01:38 and the functions at 01:40 (UTC+8), from
the tree at `da190010`; what was committed after it is one test of the
functions workspace and the docs, and no line a function runs. Nothing
else may be merged in between, since the pipeline would release `main`'s
older copy over the fix. The merge's own deploy then has nothing to upload
for `firestore.rules`, which it finds already live, and releases the rest
as it always does: the app, and `storage.rules`, which changes here in a
comment.

The procedure is
[../deploy.md](../deploy.md#a-fix-that-goes-live-before-it-is-public), for
the next fix of this kind.

### Where it is held

- **The rules**, on the emulators: sixteen cases under *the account tier*
  in `firestore-rules.smoke.spec.ts`. A profile created with a tier is
  refused, premium and free alike. On a standing profile a tier is refused
  whole, by its dotted path, in a merge beside a preference, and beside the
  `lastLoginAt` touch. The field is refused as null, on an update and on a
  create, and so is a tier written by a transform, and one commit that
  deletes the profile and creates it again with a tier, beside the same
  commit without one, which passes. Over a tier the operator set, a
  change, a removal and a whole-profile overwrite that drops it are
  refused. Open, as they must be: five writes on a profile that carries a
  tier, three the app sends and two it does not, the removal of a pointer
  left from before on such a profile, a whole profile written back with
  its tier unchanged, the app's writes on a profile whose `subscription`
  is stored as a string, and the delete of a profile that carries a tier,
  after which the profile created carries none.
- **The profile the app builds**: `auth.service.spec.ts` holds its keys, so
  a first sign-in sends nothing the create clause refuses.
- **The decision**: seven cases in `receipt-quota.test.ts`, one for each
  row of the table, one for a profile with nothing left, and one for each
  thing it must not do: read a missing profile, read a second field, take
  the free limit from anywhere but the template.
- **The two triggers as they deploy**: `index-wiring.test.ts` holds each
  endpoint's event, bucket, region, `concurrency: 1`, the inherited
  `maxInstances: 1` and no retry. They were unpinned, and they are what was
  deployed by hand.
- **The recount as it is wired**: fifteen cases in `index-recount.test.ts`
  run both triggers through an object event, with stand-ins in place of
  the bucket, the database, the template and the logger. For each trigger:
  the limits resolved first, the receipt bucket listed under the owner's
  prefix alone, the profile read at its own path, and the whole document
  written with no merge; an account with no profile counted at the
  template's free limit, and its document removed once nothing is left;
  the premium sentinel; a zero kept for a profile with nothing left; and
  nothing asked for an object that is no account's receipt. Once: one read
  of the template serving an instance five minutes of recounts; a template
  that cannot be read, warned of once with its error; and a listing that
  fails, logged with its error, the account and the object.
- **The field the recount reads against the field the rules refuse**:
  `receipt-client-mirrors.test.ts` reads `firestore.rules` as source, its
  comments taken out, line and block alike. It holds the first segment of
  `TIER_FIELD_PATH` to both clauses, each as a term of what its function
  returns with no `||` and no `?:` beside it; `touched` to the one
  comparison it makes, with nothing bound before it; each of the three
  functions to one declaration, and the two validators to the document the
  write would leave, with no binding named for the write or for the stored
  document; every wildcard to another name than those two; and every
  `allow` that can reach a profile and grants a `create` or an `update` to
  the validator for it.
- **The pages**: journey 226 in [../e2e.md](../e2e.md).

Each guard and each branch was taken out in turn and its case seen to
fail: twenty changes to the decision, the endpoints and the rules' clauses
against the functions tests; twenty-eight to the recount's wiring against
its cases; twenty-eight edits that reopen the rule against the mirror
case, beside thirteen harmless ones that must leave it passing; and four
changes to the rules' clauses against the emulator cases.

The mirror case was then run over a hundred and six more edits of the
rules file, each also given to the rules compiler and evaluator the
Firestore emulator carries, called directly, with seven writes of a
profile. The compiler takes eighty-seven. Fifty of those change an answer:
forty-nine fail the case, and the one that passes it refuses the app's own
create and lets no tier through. Of the thirty-seven that change no
answer, thirty-two pass. The five that fail are the clause spelled another
way, twice; a binding named for the write or for the stored document,
twice; and a grant on one profile's id, which the seven writes do not ask
about.

## What was rejected

**A tier kept where no client can write, in a document of its own.** It
is the tidier shape, and it would have closed the first door without a
clause on the profile. But four things rest on the field where it is: the
model, the profile's one read, 0004's switch and every account marked by
hand. Moving it would disturb all four, to guard what two clauses and
sixteen cases now hold. Worth doing with the billing work, which has to
decide where a subscription's record lives anyway.

**Checking the tier's shape as well as refusing it.** Nothing a client
sends reaches the clause once the field is refused, so it would run only
against what the operator typed.

**A profile required by `storage.rules`.** It closes the second door at
the rules, where it can be tested. Nineteen of the twenty-seven smoke
specs that connect to the Storage emulator do so as an account with no
profile. The app normally creates its profile before any upload, but
nothing on its upload path waits for one, and a start whose profile could
not be read or created runs on without it. And an account erased part-way
would be unable to finish. The function closes it without any of that.

**Keeping the count unless the sign-in is gone.** Above: a deleted
sign-in's token outlives it by up to an hour.

**Failing closed on a missing document.** It would end the standing
bypass and the bootstrap burst together, and cost every new account its
first receipt, which is the reason 0094 gave for failing open.

**Counting in pages.** The recount lists a whole prefix in one call, and a
prefix large enough fails to list. A paged count is new code on a path
that only production runs, and this fix was deployed by hand before anyone
else could read it. It is a follow-up, with the gap recorded.

**Running the recount on the emulators first.** The two triggers are
bound to the production bucket's name and never fire locally. Letting them
bind the emulator's bucket is a change to the deployed endpoints of the
very functions being fixed. The decision's cases, the endpoints' pins and
a run of both triggers against stand-ins for the Admin SDK were taken
instead, and what that leaves unwatched is recorded.

**Filing it first.** An issue would have named both ways on a public
tracker with neither shut.

## Consequences

- **An account that used either way keeps what it took.** The rules stop
  new marks and do not unmark: they cannot tell a tier the operator set
  from one an account gave itself. An account that uploaded past its limit
  keeps its objects and sits over the limit, as the bootstrap burst always
  left it. Both are the operator's to read and to reset (see *Known
  gaps*).
- **A stale read at sign-in is now refused where it used to overwrite.**
  `getOrCreateUser` writes a whole profile only after a read that found
  none. If that read was wrong and the stored profile carries a tier, the
  write is refused, since it would drop the tier, and the session runs on
  the fallback profile until its retry reads again. Before, the same write
  replaced the stored preferences with the defaults.
- **A quota document can stand under a profile that is gone**, for as
  long as an object does. 0094 called that a ghost and would not write it.
- **`resolveTierLimits` runs on every recount, and first**, where it used
  to follow the profile's read and be skipped for a missing profile. It is
  cached for five minutes an instance.
- **`analytics.service.smoke.spec.ts` seeded its premium account by the
  very write the rules now refuse.** It marks the account through the
  emulator's owner route and unmarks it in its `afterEach`, since the
  suite's own setup writes the whole profile over as the client.
- **`storage.rules` changes in a comment only**: it said an account that
  deletes all its receipts goes back to having no document. An account
  with a profile keeps one reading zero, and always did; only one with no
  profile and nothing left has none.

## What the browser run found

Journey 226, on the emulators, as the seeded account in English, read
twice on 2026-12-27: on the tree at `d7dc8bed`, and again at `4babe196`.
The commits after that one change no rule's expression and nothing in the
app's source: the functions workspace, one emulator case, a comment in
`storage.rules`, the docs and the version number. The session was not
open in any window, so the pane could not be brought into view: what is
read is the DOM, the model, the emulator's answers, the stored document
and, at the second reading, two screenshots, which do draw.

- **Refused, four ways.** With the account's own token a write of
  `lastLoginAt`, made first to show the token and the path good, answered
  200, and a write of the tier answered 403 each time: by its dotted path,
  as the whole field, beside `lastLoginAt` in one write, and as `free`.
  The profile, read past the rules, held no `subscription` and the time
  that first write had set, and both pages read as before:
  the switch on and disabled over *Included in the free plan and always
  on. Premium accounts can turn it off.*, and *198 of 200 receipt images
  used*.
- **The operator's mark reaches the pages over one reload.** The switch
  enabled and off, the sentence gone, *198 receipt images stored
  (unlimited)*, and the session on the stored profile, so the start's own
  `lastLoginAt` write had passed over a profile that carries a tier.
- **Saves land on a marked profile.** A real click on the usage switch and
  one on *Show the weekly recap* left each on with no notice, both stored,
  and the tier as the operator wrote it.
- **Put back.** The tier and both choices removed past the rules, all
  three null, and both pages as at the start.
- **Nothing to fix.** The console held only the refusals the journey asked
  for.

The other half of this record, the count kept for an account with no
profile, has no step: the recount does not run on the emulators.

## Things that only became apparent while building

- **A case said a missing profile's tier was never read, and could not
  have known.** The decision first took the tier as a value beside
  `exists`, so its caller had already read it. It takes the snapshot now,
  and the case counts the reads.
- **A fallback read slipped past the first version of the one-field
  case.** `profile.get(TIER_FIELD_PATH) ?? profile.get('plan')` asks for
  the second field only where the first is empty, and the case had a
  premium profile. It reads five profiles now, with and without a tier.
- **One worker was two.** 0094, the triggers' JSDoc and receipt-quota.md
  all said the two options give a single serialized worker. Each trigger
  is its own function with its own instance, so there are two, and a
  recount of an upload can cross one of a delete.
- **A crossing can leave no document at all.** An account with no profile
  that deletes its last object as it uploads another can have the delete's
  removal land after the upload's count. One object event later the count
  is back, so it is the bootstrap burst again and no standing way through,
  and it is why the limits moved ahead of the listing.
- **Seven wrong versions of the wiring passed every case.** A review
  changed the compiled recount seven ways, among them the branch turned
  round, the limit left out of the write and the listing no longer scoped
  to its owner, and all 196 cases stayed green: the decision had its
  cases, the endpoints their pins, and nothing ran the lines between.
  `index-recount.test.ts` runs them. The recount takes no deps, so the
  case file puts its stand-ins on the Admin SDK's own module objects,
  which reaches `index.ts` only because the workspace compiles to
  CommonJS, where an import is looked up on its module at each call.
- **The mirror case passed with its clause commented out, and then with
  the rule reopened beside it.** It looked for the clause as text, and for
  three `allow` lines in a row. A clause behind `//` still matched, an
  `allow write` added beside the four went unseen, and a comment between
  two of them failed it. Rewritten to read terms and lines, it still
  passed over a second block that reaches a profile through a recursive
  wildcard, an `allow` at another indent, a `?:` after the last term and
  `touched` itself rewritten. Read by their brackets and their paths, the
  blocks still hid an `allow` with no semicolon, a `match` spelled without
  its space, a block outside the documents root and a `let` inside
  `touched` that gave `resource` another meaning, while a read split in
  two or a delete tightened failed the case for nothing. It reads every
  `match`, function and `allow` of the file now and fails on one it cannot
  read, holds `touched` to its whole body, and asks of an `allow` only
  what bears on the field.
- **A sentence in three places was never true.** 0094 and `storage.rules`
  said an account that deletes all its receipts *goes back to having
  none*, and receipt-quota.md counted such an account among those the open
  window spares. The recount has always written a zero for a profile with
  nothing left.
- **`functions:list` is no read-back.** It prints each function's name,
  generation, trigger, region, memory and runtime, none of which a
  redeploy of the same function changes. The CLI's release lines are the
  evidence, and a function named by `--only` is never skipped as
  unchanged.
- **The comment gate reads a JSDoc block above a `describe` as a
  comment.** The reasons the new cases needed, why the tier goes in
  through the owner route and why every case removes the profile, went
  into the JSDoc of two named helpers.
- **A spec's seeding was the door itself.** Nothing but the rules change
  would have shown it: the analytics case, two days old, passed by writing
  its own tier.

## Known gaps

- **A tier marked before this record stays.** An account could always
  write its own tier, and the recount read it from 2026-09-02 until these
  rules went live. Which accounts carry one is the operator's read in the
  console, a filter on `subscription.tier` over `users`. It was not
  answered when this record was written, and no production data was read
  to write it.
- **An account with no profile leaves nothing to filter on.** Whether the
  second way was used is read from the bucket's total size against what
  the known accounts could hold.
- **The branch for a missing profile has run against stand-ins and
  nowhere else.** No local run fires the recount on an object event, so
  that branch has listed no real bucket and written no real document. A
  check on the live app that an upload and a delete move the figure runs
  the profile's branch alone, which the old code passed too.
- **A count stays under an erased account while its objects do**, where
  0094 removed it. Nothing in the app deletes such objects: they are the
  operator's to remove.
- **The two triggers' recounts can cross**, and the older figure then
  stands until the account's next object event: a count too high, a count
  too low, or, for an account with no profile that deletes its last object
  as it uploads another, no document at all. For an erased account there
  is no next event.
- **A prefix too large to list stays as it stood.** A recount that cannot
  list writes nothing. A listing that is refused logs *receipt quota
  recount failed*, as any step of the recount that throws does; one that
  runs the function out of its memory or its time, 256 MB and 60 seconds
  by the platform's defaults, is ended there, logs no line of its own and
  leaves the platform's entry in the log. An account that used either way
  before this record could hold such a prefix, and would stay uncounted.
- **A burst can still outrun the recount**, from no document, which is
  0094's bootstrap gap, or from any count under the limit. Once the
  recount has written a figure at or over the limit, the rules refuse a
  new upload until the account has deleted its way back under it. Nothing
  deletes the overage, and how large one burst can get has not been
  measured.
- **A template read that stalls holds every recount behind it.**
  `resolveTierLimits` falls back when the read fails, and the Admin SDK's
  call sets no timeout of its own, so one that hangs keeps each event
  waiting until the function's own time runs out, with nothing written.
  That was always so for an account with a profile; an account without
  one waits on it too now.
- **The profile's read still stands between a listing and its write**, and
  the database is in another region from the function. Read first
  instead, it would shorten the time in which a listing can go stale and
  lengthen the time in which a profile can. Which matters more on the
  live functions has not been measured.
- **A tier change still waits for the next object event**, as 0094
  records, and the trigger that would end the wait still belongs with the
  billing work.
- **The operator's write is by hand and unchecked.** A slip reads as the
  free tier and locks nothing, and nothing says it was a slip.
- **App Check is still not enabled** (#378). The quota is enforced on any
  client that holds a valid user token; it does not tell this app from
  another.
