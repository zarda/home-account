# The receipt image quota

Each account may keep a bounded number of receipt images in Cloud Storage. The
bound is enforced by `storage.rules`, which reads a count that two Cloud
Storage triggers maintain — so the limit holds against a raw Firebase SDK
client, not only against this app's UI.

The short version: **the count is recounted from the bucket on every object
event, and the rules read it.** `ReceiptQuotaService` in the client still
exists and still stops the UI early; it is the fast, friendly answer, no longer
the only one.

Why it is a recount rather than a counter, and what was rejected on the way, is
in [ADR 0094](ADR/0094-the-receipt-quota-is-recounted-from-the-bucket-it-limits.md).
Why the count leans on nothing an account can write or withhold, its tier
and its profile, is in
[ADR 0291](ADR/0291-the-receipt-quota-trusts-nothing-an-account-can-write-or-withhold.md).
This document is the part you need when reading a live quota, deploying the
triggers, or changing the limits.

## The document

`users/{uid}/quota/receiptImages`, written **only** by the storage triggers
through the Admin SDK.

| Field | Meaning |
|---|---|
| `count` | objects currently under `users/{uid}/receipts/`, as of the last recount |
| `limit` | the limit in force for this account's tier; **`0` means unlimited** |
| `updatedAt` | server timestamp of the last recount |

`firestore.rules` lets the owner **read** it — you are entitled to see the
figure being enforced against you — and lets nothing client-side write it. The
Admin SDK bypasses rules, so no `allow` admits the triggers.

Two constraints hold this shape together, and both break quietly if changed:

- **The document is written whole, with `set()` and never a merge.** The rule
  reads both fields; reading an absent field errors, and an erroring rule
  denies. A partial write would not leave a stale figure — it would lock the
  account out of uploading entirely.
- **`quota` is in the catch-all carve-out list in `firestore.rules`.** Rules
  are additive, so without that entry the `write: if false` on this path is
  decorative and the catch-all grants the owner writes anyway.

## The triggers

`onReceiptImageFinalized` and `onReceiptImageDeleted` in
`functions/src/index.ts`, both calling one recount.

**They recount rather than increment.** The trigger lists the user's bucket
prefix and writes the length. A missed or duplicated event corrects itself on
the next one, and the figure counts objects that actually exist — which is what
the client's old Firestore-based count could not do, since an object no
transaction referenced was invisible to it and still occupied storage.

**A deleted transaction's images are counted out only once its delete is
real.** A delete from the transactions list waits out its Undo window before
`deleteTransaction` sweeps the row's receipt objects: ten seconds unless the
account chose 30 seconds, 2 minutes or until the page is left, longer while
its notice is hovered or holds focus or a dialog covers it
([ADR 0197](ADR/0197-a-deleted-transaction-can-be-brought-back-for-ten-seconds-because-the-delete-waits.md),
[ADR 0203](ADR/0203-a-confirmed-delete-outlives-its-page-the-reader-sets-how-long-undo-waits-and-the-count-knows-what-it-counted.md)).
Until then the objects stand and the recount holds them, and
`ReceiptQuotaService` still finds the row with its `receiptUrl` and notes
nothing removed. So an account at its limit that deletes a transaction to
make room is refused a new image until the window ends; leaving or hiding
the page, signing out or deleting another row makes the delete real at once.
A flush takes the waiting delete once however many triggers arrive
together, so a row's receipts are never counted out twice. Removing an image
from its transaction does not wait.

**A delete its page did not live to finish is finished at the next start.**
The device keeps each confirmed delete, with the receipt slots that still
held an image, until it settles, and that account's next signed-in start on
the device finishes it. Where the row is already gone, its commit queued
before the page went, the start does what the commit's chain did not live to
do: `StorageService.deleteReceiptSlots` for the kept slots and
`ReceiptQuotaService.invalidateCount()`, which drops the client's cached
count so it is read again when next asked. Between the two the record is
marked `landed`, so if the budget step after them fails, a later start sweeps
nothing and leaves a row restored under that id alone
([ADR 0278](ADR/0278-a-delete-whose-commit-landed-stays-deleted-and-its-budget-stays-owed.md)).
That sweep is best-effort, as `deleteTransaction`'s own is: an
object storage refuses to delete is left behind and keeps no record, and the
server's sweep below takes it (ADR 0203).

## The sweep triggers

Two Firestore triggers, `onTransactionUpdated` and `onTransactionDeleted` in
`functions/src/index.ts` (the body in `receipt-reconcile-handler.ts`, the
Admin calls in `receipt-reconcile-admin-deps.ts`), delete the receipt objects
no row names any more. The app's own sweeps stay, so the count moves at once;
the triggers are the backstop. Each object they delete sets off the recount
above once
([ADR 0204](ADR/0204-a-read-that-stops-ends-quietly-at-its-source-and-keeps-what-the-page-showed-and-the-server-sweeps-the-receipts-nothing-names.md#two-triggers-sweep-the-receipts-nothing-names)).

- **An update that empties a slot** (a tombstone, a shortened array, or the
  fields deleted with the last image; a legacy `receiptUrl` counts as slot 0)
  reads that slot's object, and deletes it only if storage created it before
  the event's time and the row, read once and only when such an object is
  still there, does not name that slot again. An update that empties no slot
  asks storage nothing.
- **A delete** lists `users/{uid}/receipts/{txId}` and deletes each object
  written before the delete whose name is exactly `{txId}` or `{txId}_<n>`, so
  another id that starts with this one keeps its objects. It never reads the
  deleted row's slots, which another device may have refilled.
- **Each delete names the generation it read** (`ifGenerationMatch`), so an
  object written again meanwhile is refused with 412 and stays; a 404 is no
  error. A timeout, a rate limit, a server failure or a dropped socket is
  rethrown for another delivery (`retry: true`); any other failure is logged
  and the event let go.
- **They write nothing to Firestore** and run in `asia-east1` under the
  global options, unlike the two recount triggers, which follow the bucket to
  `us-west1`. Under the Functions emulator `reconcileBucketName` answers the
  demo project's own bucket.

Each is one invocation per transaction edit, receipt or not, and per
delete, one per row of a wipe or an account deletion. The functions tests
hold them (`receipt-reconcile-handler.test.ts`,
`receipt-reconcile-admin-deps.test.ts`, `index-wiring.test.ts` and
`receipt-client-mirrors.test.ts`, which holds the names the triggers delete
to the ones `storage.service.ts` writes). Journey 130 in [e2e.md](e2e.md)
drove both on the emulators.

## How the recount runs

**Both recount triggers pin `region: 'us-west1'`**, overriding the
workspace's global `asia-east1`. The bucket is
`home-accounter.firebasestorage.app` and lives in `us-west1`; Eventarc
requires a storage trigger to run in its bucket's region, so on the
inherited region these do not merely run far from the data — they fail to
deploy. Do not tidy either constant back into `setGlobalOptions`.

**Both set `concurrency: 1`, and it is load-bearing.** `maxInstances: 1` comes
from the global options and caps how many *instances* run; on its own each
instance still serves the Cloud Run v2 default of 80 requests at once, and the
recount `await`s three times before it writes. Two uploads would interleave at
those awaits and the older count could land last, persisting until the next
object event. `concurrency: 1` is what makes an instance handle one event at a
time. The two together give each trigger a single serialized worker; drop
either and that is gone.

That is one worker for each trigger, two in all. Uploads are serialized
among themselves and deletes among themselves, but a recount set off by an
upload and one set off by a delete can still cross, and the older figure
then stands until the account's next object event
([Known gaps](#known-gaps)). The recount resolves its limits before it
lists, so that only the profile's read stands between a listing and its
write.

`index-recount.test.ts` runs each trigger through an object event, with
stand-ins in place of the bucket, the database and the template, and holds
every call the recount makes: the limits first, the receipt bucket listed
under the owner's prefix alone, the profile read at its own path, and the
whole document written or removed.

`index-wiring.test.ts` holds both endpoints: the event each fires on, the
bucket, the region, `concurrency: 1`, the inherited `maxInstances: 1` and no
retry. To read what actually deployed yourself, read the built endpoint
metadata:

```bash
cd functions && npm run build
node -e "console.log(require('./lib/index.js').onReceiptImageFinalized.__endpoint)"
```

`concurrency` must read `1`, not `ResetValue`, and `region` must read
`us-west1`.

**A v2 storage trigger has no server-side path filter**, so every object event
anywhere in the bucket invokes both functions. `receiptOwnerOf` is what returns
early for anything that is not a receipt; it is mandatory, not defensive.

**The count follows the objects, not the account.** `quotaAfterRecount` in
`functions/src/receipt-quota.ts` decides what a recount leaves:

| The profile | Objects under the prefix | The document after the recount |
|---|---|---|
| there | any number, none included | the count, and its tier's limit |
| missing | one or more | the count, and the **free** limit |
| missing | none | removed |

An account with no profile is counted like any other for as long as one of
its objects stands. Until [ADR 0291](ADR/0291-the-receipt-quota-trusts-nothing-an-account-can-write-or-withhold.md)
the recount removed the document whenever the profile was missing, and the
rules let every upload through while it is missing, so an account that never
created its profile, or deleted it, was never counted. Nothing is read off a
missing profile. Nor does the recount ask whether the sign-in still exists: a
deleted sign-in's token is honoured for the rest of its hour, so an account
that looks gone can still upload.

The document is removed in one case: the profile is gone and so is every
object. That is an erased account whose receipts have been swept. Account
deletion sweeps every receipt object and deletes the user document late, so
the deletes' recounts keep arriving after the profile is gone. Each lists
the prefix as it then stands: normally empty, the sweep having finished
before the profile went, and the document is removed. Where objects still
stand, each writes their count under a user document that is no longer
there, and the one that lists nothing removes it. Where the sweep left
objects behind for good, the count stays with them
([account-deletion.md](account-deletion.md#known-gaps)).

## How the limit is resolved

Two halves, and they answer different questions:

- **Which tier the account is on** comes from `subscription.tier` on the user
  document. Never from Remote Config — see
  [remote-config.md](remote-config.md#what-not-to-put-here). An account with
  no user document is on the free limit.
- **What that tier gets** comes from the Remote Config parameters
  `free_tier_receipt_image_limit` and `premium_receipt_image_limit`, with
  fallbacks of **200** and **0** (unlimited) baked into the function.

The keys must stay identical to the client's in
`RemoteConfigService`, or the two halves of the quota would read different
numbers and disagree about who is over the limit.

**The tier is the operator's field.** It is written in the Firebase console
or through the Admin SDK, and by nothing else: `firestore.rules` refuses a
profile created with `subscription`, and refuses any update that sets,
changes, removes or drops it, whoever signs the write
([ADR 0291](ADR/0291-the-receipt-quota-trusts-nothing-an-account-can-write-or-withhold.md)).
A tier an account could write would be a limit it set for itself. The app
never wrote the field, so no client lost a write. `receipt-client-mirrors.test.ts`
holds the field the recount reads (`TIER_FIELD_PATH`) to the one the rules
refuse, and the rules suite's *the account tier* cases hold the refusals on
the emulators.

To mark an account premium: Firestore → `users/{uid}` → add the map
`subscription` holding the string `tier`, value `premium`. Mark an account
that has signed in to the app, on the profile that is already there: a
`subscription` written where no profile stands makes a profile of that one
field, and the app's sign-in then finds a profile and fills in none of the
rest. The rules do not
check the field's shape, so a slip there locks nothing: anything that is not
exactly `premium` reads as the free tier, in the app and in the recount. The
new limit reaches the quota document at the account's next upload or delete
([Known gaps](#known-gaps)). An account sheds a tier by deleting its profile:
the one it creates next carries none.

Parsing is deliberately strict. Remote Config stores every value as a string,
number-typed parameters included, and `Number('')` is `0` — which is the
unlimited sentinel, so a parameter someone cleared in the console would hand
every free account an unlimited quota. Only a non-empty string parsing to a
non-negative integer is accepted, per key, and `0` is additionally refused for
the free tier, where reading it literally would lock every free account out of
the feature instead.

**Only `defaultValue` is read.** Conditional values resolve against a client's
context — app, platform, audience — which a trigger does not have and cannot
fabricate. A limit set only as a conditional value will not reach the
server-side half.

The resolved limits are cached per instance for five minutes. There is no
published template on this project today, so `getTemplate()` always fails and
falls back; the fallbacks are cached alongside a success precisely so that
failing call does not run on every upload and every delete.

## What the rules allow

In `storage.rules`, on `users/{userId}/receipts/{fileName}`:

| Operation | Quota checked? |
|---|---|
| `create` (a new object) | **yes** |
| `update` (overwriting an existing object) | no — an overwrite does not grow the count, so an account at its limit can still re-shoot a blurred photo |
| `delete` | no — deleting is how an account gets back under the limit |
| `read` | no |

Size (2 MB) and content type (`image/*`) apply to both write branches
regardless.

`underReceiptQuota()` passes when **any** of three things is true: the document
does not exist, `limit == 0`, or `count < limit`. The `limit == 0` case is the
premium tier's unlimited sentinel, stored verbatim because neither JSON nor a
rules expression carries an infinity — compared as a number it would deny every
upload a paying account makes.

The repeated `firestore.get()` of one path costs **one** billed read; rules
serve the rest from a per-evaluation cache.

### What the dialog says

The app asks before it uploads: images that would pass the limit open
`ReceiptLimitDialogComponent` instead. Its title and its first sentence
follow what is left:

| Images left | Title | First sentence |
|---|---|---|
| none, or the count is not known | *Receipt image limit reached* (`receiptImages.limitTitle`) | every one is used (`limitMessage`) |
| some, fewer than were offered | *Not enough room for these receipt images* (`receiptImages.limitTitleSomeLeft`) | how many more fit (`limitMessageSomeLeft`) |

### The emulator disagrees about overwrites

The create branch carries `(resource != null || underReceiptQuota(userId))`.
That first clause is provably inert in production — Cloud Storage splits
`create` from `update` on exactly the condition that no object is there, so
`create` implies `resource == null`. It exists because the **storage emulator
routes every upload through `create`** and hands the object being replaced in
as `resource`. Without it, the overwrite exemption would be unreachable by any
test this repo can run.

The other side of the same fact: the `allow update` branch cannot be reached by
an emulator upload at all, so the smoke suite pins it through `updateMetadata()`
instead. See [emulator-blind-spots.md](emulator-blind-spots.md).

## Deploying

This is a `functions/**` change, so a merge to `main` fires `deploy-functions`
([deploy.md](deploy.md)). `storage.rules` and `firestore.rules` ride
`deploy-web`. Both jobs run for a merge that touches both.

A change that closes a way around the quota does not wait for its merge. The
repository is public, so it goes live first and is pushed after:
[deploy.md](deploy.md#a-fix-that-goes-live-before-it-is-public).

Three things the pipeline will not do for you:

**1. The cross-service IAM grant, once.** `firestore.get()` from
`storage.rules` requires the Cloud Storage service agent to hold read access to
Firestore. An interactive `firebase deploy` **prompts** to grant it; CI's
non-interactive deploy will not, and the rules will deploy and then deny every
upload with a permission error that names Firestore rather than the quota.

Run **one interactive `firebase deploy --only storage` from a workstation and
accept the prompt** before relying on the CI path. The prompt names the exact
principal and role, which is the authoritative version of what to grant if you
would rather do it by hand in the Google Cloud console. It is needed once per
project, not once per deploy.

**2. The first `us-west1` deploy provisions Eventarc in a new region.** These
are the project's first functions outside `asia-east1`. Expect the first deploy
to take noticeably longer, and expect a possible prompt for a service-agent
permission. If it fails, re-running after the permission is granted is safe —
the deploy is idempotent.

**3. The overwrite path can only be verified live.** The emulator cannot take
the `update` branch on an upload, so this is a **named post-deploy check**, not
a test:

> Sign in to the live app as an account at its limit (or seed
> `users/{uid}/quota/receiptImages` to `count == limit` by hand), then replace
> an existing receipt image on a transaction. **The upload must succeed.** If
> it is refused, the create/update split is not behaving as production is
> assumed to, and the `resource != null` clause is doing more than standing in
> for the emulator.

Two checks worth running with it, both quick:

- Upload a new receipt on that same account. It must be **refused**.
- Delete a receipt, then upload one. It must **succeed** — the recount runs on
  the delete, so the second attempt sees a lower count. Remove the image
  from its transaction for this, or wait out the Undo window: a whole
  transaction deleted from the list keeps its images until that window has
  ended.

## Known gaps

- **The bootstrap window fails open, and a burst can exceed the limit.** There
  is no quota document until the first object event, and a missing document
  allows uploads. So a client uploading in parallel from a standing start can
  pass its limit; the first recount then records the true count and the door
  closes. **Nothing deletes the overage** — the account simply sits above its
  limit until it deletes something. This is the accepted cost of not denying
  every new user their first receipt. The window does not come back for an
  account with a profile that deletes all of its receipts: it keeps a
  document reading zero.
- **A burst can outrun the recount from any count under the limit.** The
  rules read a figure the recount writes a moment later, so uploads sent
  together are each judged against the figure from before any of them. Once
  the recount has written a figure at or over the limit, the rules refuse a
  new upload until the account has deleted its way back under it. Nothing
  deletes that overage either, and how large one burst can get has not been
  measured.
- **A tier change does not take effect until the next object event.** The
  `limit` field is only rewritten by a recount, so an account upgraded to
  premium keeps its free-tier limit in the document until it next uploads or
  deletes something. The remedy is known and deliberately deferred: a
  `users/{uid}` document trigger that rewrites the quota document when
  `subscription.tier` changes. It belongs with the billing work — premium is
  not purchasable yet, so today the only way to change a tier at all is to edit
  the document by hand, and whoever does that can touch a second document.
  Only the operator can: the rules refuse the field to every client
  ([ADR 0291](ADR/0291-the-receipt-quota-trusts-nothing-an-account-can-write-or-withhold.md)).
- **A tier an account gave itself before the rules refused it stays.** An
  account could always write its own `subscription.tier`, and the recount
  read it from 2026-09-02 until that record's rules went live. The rule now
  refuses the write and cannot tell a tier so written from one the operator
  set, and nothing here reads other accounts' profiles to look. The read is
  the operator's: Firestore → `users`, filtered on
  `subscription.tier == premium`; removing the field from an account that
  should not hold it corrects its quota document at that account's next
  upload or delete.
- **An account that uploaded with no profile left nothing to filter on.**
  Whether that way was used is read from the bucket's total size against
  what the known accounts could hold. That read is the operator's as well.
- **The branch for a missing profile has run against stand-ins and nowhere
  else.** The recount cannot fire on the emulators
  ([emulator-blind-spots.md](emulator-blind-spots.md#the-receipt-triggers-the-smoke-run-never-starts-557)),
  so that an account with no profile is counted rests on the decision's cases
  in `receipt-quota.test.ts`, the two endpoints' pins, and
  `index-recount.test.ts`, which runs both triggers with stand-ins in place
  of the Admin SDK's three clients. That branch has listed no real bucket and
  written no real document: a live check that an upload and a delete still
  move the figure runs the profile's branch alone.
- **A count stays under an erased account while its objects do.** Where an
  erasure's receipt sweep left objects behind, or an object no row names
  outlived it, a later recount writes their count under a user document that
  is gone, where it used to remove the document. Nothing in the app deletes
  such objects: they are the operator's to remove, and the document goes
  with the last of them.
- **The two triggers are two workers, and their recounts can cross.** Each
  trigger serializes its own events. An upload's recount and a delete's can
  still interleave, and the older figure then stands until the account's next
  object event, which for an erased account never comes: a count too high, a
  count too low, or, where an account with no profile deletes its last object
  as it uploads another and the removal lands last, no document at all, which
  hands that account the burst of the first gap once more. Only the profile's
  read stands between a listing and its write, the limits being resolved
  before the listing.
- **A prefix too large to list stays as it stood.** The recount lists a whole
  prefix in one call, in a function with the platform's default 256 MB and
  60 s and no retry. One it cannot list leaves the document untouched,
  missing included. A listing that is refused logs *receipt quota recount
  failed*, as any step of the recount that throws does; a recount that runs
  out of memory or time is ended by the platform and logs no line of its
  own, so the platform's entry in the function's log is where to look for
  one. An account that used either way around the quota before
  [ADR 0291](ADR/0291-the-receipt-quota-trusts-nothing-an-account-can-write-or-withhold.md)
  could hold such a prefix. A count read in pages would close it, and is not
  written: it is new code on a path only production runs.
- **A template read that stalls holds every recount behind it.**
  `resolveTierLimits` falls back when the read fails; the Admin SDK's call
  sets no timeout of its own, so one that hangs keeps each event waiting
  until the function's 60 s run out, and nothing is written meanwhile.
- **App Check is not enabled** (#378). The quota survives a raw SDK client,
  which is what it was built for. It does not distinguish this app from any
  other client holding a valid user token.
- **The recount lists the whole prefix on every object event.** For an account
  near the free-tier ceiling that is a listing of up to 200 objects per upload
  and per delete. Fine at this scale; the first thing to revisit if the limits
  rise by an order of magnitude.
- **The client's own count is a separate figure.** `ReceiptQuotaService` still
  aggregates over transactions carrying a `receiptUrl`, which can differ from
  the authoritative count when an orphan object exists. The UI may therefore
  offer an upload the rules refuse. The refusal is the correct answer; the
  mismatch is cosmetic and is not reconciled. The two ways an orphan used to
  come about are swept now. The three receipt sweeps ask storage only for
  the slots that still hold an image, so an object a failed earlier sweep
  left in a slot already emptied was never asked for again
  ([ADR 0196](ADR/0196-sibling-controls-say-what-they-act-on-a-name-holds-its-shown-words-a-focused-button-shows-an-indicator-inside-it-focus-stays-in-the-list-after-a-delete-and-a-failed-dashboard-read-is-quiet.md));
  the update trigger now deletes the object of the slot that write emptied.
  And a page suspended or killed inside the Undo window, after the flush made
  as it was hidden had queued the delete's commit, left the row's receipt
  objects with nothing naming them and its category budget's stored spent
  stale
  ([ADR 0197](ADR/0197-a-deleted-transaction-can-be-brought-back-for-ten-seconds-because-the-delete-waits.md));
  the next start now finishes the kept delete, and the delete trigger takes
  the objects whatever the client did
  ([the sweep triggers](#the-sweep-triggers)). A kept delete marked as
  landed sweeps nothing at that start: its slots were swept before it was
  marked, and a row restored under its id may hold a new
  image at a slot number the record kept ([ADR 0278](ADR/0278-a-delete-whose-commit-landed-stays-deleted-and-its-budget-stays-owed.md)).
- **Objects older than the sweep triggers stay.** Nothing passes over the
  bucket, so an orphan left before the deploy that first creates them keeps
  counting against the quota. A pass over each account's prefix, run once
  with a margin for appends in flight, would close it (ADR 0204).
- **An append's uploads stay while no commit names them.** An image an
  append uploaded and never committed sits in a slot no write empties, so
  the update trigger never asks for it, and it counts until the row is
  deleted; one written after its row's delete stays. An append that read the
  row before a removal emptied its slot, uploaded before that removal
  committed and commits after the update trigger read the row loses its
  object, and the row then names an image that is gone (ADR 0204).
- **The sweep triggers' delete right is unread against the deployed
  project.** The functions only list the receipt bucket for the recount
  today; the first deploy that creates the sweep triggers shows whether they
  may delete there, and whether a live event's time and the generation guard
  behave as the emulator and the tests assume (ADR 0204,
  [deploy.md](deploy.md)).
