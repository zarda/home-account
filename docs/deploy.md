# Deploys

Every push to `main` that passes the full CI pipeline deploys itself; which
targets ship is decided by what the push changed. This doc is the runbook:
the classification, the secrets, the Hosting site, the service account, the
manual overrides, and the checks that stay human. The reasoning and the
rejected alternatives are in
[ADR 0077](ADR/0077-merges-deploy-what-they-changed.md); the version
scheme is in [ADR 0078](ADR/0078-the-version-is-the-year-the-month-and-a-count.md).

## What deploys when

The `changes` job in `.github/workflows/ci.yml` diffs the push and classifies
every path. Both deploy jobs require the `ci` job green on the same commit —
the gate that reads every lane's result
([What runs when](#what-runs-when)) — and neither ever runs from a branch other than `main` — on a pull request the
`changes` job still runs (and finds nothing to deploy) while both deploy jobs
show as skipped.

| The push touched | What deploys |
|---|---|
| `functions/**` | `deploy-functions` — `firebase deploy --only functions` |
| `firebase.json` | both jobs (it configures both) |
| `docs/**`, `ios/**`, `.github/**`, any `*.md`, `.gitignore`, `LICENSE` | nothing |
| anything else — `src/**`, the rules and index files, `package.json`, `angular.json`, `scripts/**`, … | `deploy-web` — `firebase deploy --only hosting,firestore,storage` |

The exclusions are matched first, so a markdown file under `functions/`
counts as markdown, not as a functions change.

`deploy-web` ships four things in one command: the hosting bundle,
`firestore.rules`, `firestore.indexes.json`, and `storage.rules`. The CLI's
target order is fixed — storage, then firestore, then hosting — so rules land
before the new app does. The hosting release is stamped with the commit sha
(`-m`), which is where to look when asking what is live.

The two jobs have no order between them. A push that sets both runs them side
by side, so for the minutes between the two releases one side is live
without the other: new hosting beside the previous functions, or the
reverse. A change whose app needs a function that does not exist yet meets
that window on its merge.

Runs can finish out of order, so right before deploying each job re-checks
`main`: if the branch has moved past the run's commit with changes relevant
to that job's target, the deploy stands down and leaves the release to the
newer commit's run; if the newer commits are irrelevant to it (docs, or the
other target), it proceeds, because its built output is identical.

The classification fails open: when the previous commit cannot be resolved
(first push, rewritten history), everything deploys. Over-deploying
re-releases identical content; under-deploying is the failure mode
[emulator-blind-spots.md](emulator-blind-spots.md) exists to warn about.

`deploy-web` rebuilds from scratch against the real production config (see
the `PROD_ENVIRONMENT_TS` secret below). The build the static lane makes is
stub-configured, to prove the build, and is never served.

## What runs when

The pipeline is five lanes that start together and one gate
([ADR 0235](ADR/0235-ci-runs-in-lanes-behind-one-gate-that-keeps-the-jobs-name.md)).
The static lane runs for every change. The four test lanes wait for the
`changes` job, which says whether the change can reach them
(`scripts/suites-needed.mjs`).

| The run is | `static` | `unit`, `dates`, `smoke`, `smoke-dates` |
|---|---|---|
| a pull request that changes only `docs/**`, `ios/**`, `functions/**`, a `*.md` outside `src/`, `public/` and `.github/`, `.gitignore` or `LICENSE` | runs | skipped |
| a pull request that changes anything else, `.github/**` included | runs | run |
| a pull request whose diff cannot be read | runs | run |
| a push to `main`, whatever it changed | runs | run |
| a dispatch | runs | run |

- **`static`** is the functions workspace's build and tests, lint, every check
  and self-test, and the production build. A functions-only pull request is
  tested here.
- **The gate** is the `ci` job, shown as `Lint, Test & Build`. It runs
  whatever the lanes did, and `scripts/check-lanes.mjs` gives its verdict:
  `changes` and `static` succeeded, and each test lane succeeded or was
  skipped by the first row above. Its log lists each lane's result.
- **A push runs everything** because a deploy job stands behind the gate:
  GitHub skips a job when any job above it was skipped, so a test lane
  skipped on `main` would skip the deploy too.
- **A newer push to a pull request cancels its older run.** A push to `main`
  and a dispatch are never cancelled.

This table and the deploy table above answer different questions and are
decided by different code: the deploy classifier's `case` statement is in
`ci.yml`, three times, and the skip is the script's.

## The manual override

Actions → **CI** → *Run workflow* on `main` offers two checkboxes:
**deploy_web** and **deploy_functions**. A plain dispatch with neither
checked is just a CI run. The checkboxes exist for the two deploys no diff
can see:

- **Redeploying unchanged code** — check `deploy_web`.
- **The functions re-pin after a secret rotation** — check
  `deploy_functions`. A full functions deploy re-pins every secret to its
  latest live version, which is the repair and the habit
  [feedback.md](feedback.md) records; the `secrets:set` convenience redeploy
  is still to be declined.

## When the ci job fails on main

Both deploy jobs need the `ci` job (`needs: [ci, changes]`), and the `ci` job
fails when any lane does, so a merge with one red lane deploys nothing: the hosting, the rules and the functions stay
as the last green merge left them, and nothing tells anyone. PR #491's merge
(`697c13ab`) waited a day this way (#492).

**First, read the failure.** A smoke refusal that lands about 2 s after the
commit before it, or an SDK assertion from a starved machine, says nothing
about the merge ([emulator-blind-spots.md](emulator-blind-spots.md)). Anything
else is a real failure, and its fix is a new merge.

**Then get the merge out, one of two ways.** Either is a production deploy,
and the owner's call.

- **Re-run failed jobs** on the failed run. This runs the lanes that failed
  again for the same commit, then `ci`, and, once it is green, the deploy
  jobs it skipped. Each deploy job
  re-checks `main` before it deploys: the stand-down step (`ci.yml`'s "Stand
  down if a newer commit changes what this job deploys", in both jobs).
  - **If `main` has not moved** since that commit, or has moved only by changes
    the job does not deploy, the job deploys that commit.
  - **If a newer commit changed what it deploys,** it stands down and leaves the
    release to the newer commit's own run, which deploys only if its own `ci`
    is green.
- **A dispatch** (Actions → **CI** → *Run workflow* on `main`) with
  **deploy_web** checked, and **deploy_functions** too when the merge touched
  `functions/**` or `firebase.json`. This runs the whole pipeline on `main`'s tip and deploys
  the tip, so it also ships whatever merged after the failed commit.

## Secrets: two inventories

**GitHub Actions secrets** (repo → Settings → Secrets → Actions) feed the
deploy jobs:

| Secret | Holds | Refresh with |
|---|---|---|
| `FIREBASE_SERVICE_ACCOUNT` | the deploy service account's JSON key | the rotation commands below |
| `PROD_ENVIRONMENT_TS` | the verbatim content of the gitignored `src/environments/environment.prod-local.ts` | the four-step ritual below |

Nothing can compare a GitHub secret to a gitignored file, so the repo keeps a
digest of one instead. Editing production config is four steps, all in the
same breath:

1. Edit `src/environments/environment.prod-local.ts`.
2. `gh secret set PROD_ENVIRONMENT_TS < src/environments/environment.prod-local.ts`
3. `node scripts/check-prod-env.mjs --write`
4. Commit the resulting `src/environments/environment.prod-local.sha256`.

`deploy-web` hashes the secret it just wrote and compares it against that
committed digest *before* the production build, so a half-finished ritual
fails in seconds instead of shipping old config silently
([ADR 0084](ADR/0084-the-production-config-secret-answers-to-a-committed-digest.md)).
Only sha256 digests are ever committed or printed — never a byte of the
configuration — and the hash ignores a trailing newline, so the stored
secret, the saved file and the deploy job's `printf` all agree.

A deploy that lands between the `gh secret set` and the digest's merge fails
that compare: finish the ritual and re-run the job. An unset or empty secret
still fails the deploy loudly, as it always did.

**GCP Secret Manager** holds the five `FEEDBACK_SMTP_*` / `FEEDBACK_EMAIL_TO`
values the Cloud Functions read: the feedback trigger binds all five, and the
household invite callable the four `FEEDBACK_SMTP_*` ones; the household
cleanup triggers bind none. They are not GitHub secrets, they never pass
through CI, and their lifecycle (set, verify, re-pin) is
[feedback.md](feedback.md)'s runbook, not this one. A rotation affects the
two functions that bind them, and one full `--only functions` deploy re-pins
both.

## The Hosting site

`deploy-web` publishes to the project's default Hosting site, `home-accounter`
(`https://home-accounter.web.app`), which Firebase created along with the
project. Projects created on or after October 15, 2026 no longer get that site
up front: a CLI deploy to a project that has none fails with
`404 Site Not Found`. `home-accounter` is unaffected —
`npx firebase hosting:sites:list --project home-accounter` lists its site —
but any new real project (a staging copy, a rebuild from scratch) needs its
site created once, before its first deploy:

```bash
npx firebase hosting:sites:create <site-id> --project <project-id>
```

The site id is normally the project id; if that `.web.app` subdomain is
already taken, choose another. The `demo-home-account` emulator project never
deploys and needs nothing.

## The service account

Deploys authenticate as
`github-deploy@home-accounter.iam.gserviceaccount.com` via
`google-github-actions/auth`, which exports `GOOGLE_APPLICATION_CREDENTIALS`
for firebase-tools. One-time creation, run by the repo owner:

```bash
gcloud iam service-accounts create github-deploy \
  --project home-accounter --display-name "GitHub Actions deploy"

# Web deploy (hosting + rules + indexes)
for role in roles/firebasehosting.admin roles/firebaserules.admin roles/datastore.indexAdmin roles/firebase.viewer; do
  gcloud projects add-iam-policy-binding home-accounter \
    --member serviceAccount:github-deploy@home-accounter.iam.gserviceaccount.com \
    --role "$role"
done

# Functions deploy
gcloud projects add-iam-policy-binding home-accounter \
  --member serviceAccount:github-deploy@home-accounter.iam.gserviceaccount.com \
  --role roles/cloudfunctions.admin
gcloud projects add-iam-policy-binding home-accounter \
  --member serviceAccount:github-deploy@home-accounter.iam.gserviceaccount.com \
  --role roles/secretmanager.viewer
PROJECT_NUMBER=$(gcloud projects describe home-accounter --format='value(projectNumber)')
gcloud iam service-accounts add-iam-policy-binding \
  "${PROJECT_NUMBER}-compute@developer.gserviceaccount.com" \
  --project home-accounter \
  --member serviceAccount:github-deploy@home-accounter.iam.gserviceaccount.com \
  --role roles/iam.serviceAccountUser

# The CLI also preflights ActAs on the App Engine default account, and its
# Blaze check reads the Cloud Billing API — which must be enabled once, an
# owner-level act that deliberately stays out of the deploy account's hands
gcloud iam service-accounts add-iam-policy-binding \
  home-accounter@appspot.gserviceaccount.com \
  --project home-accounter \
  --member serviceAccount:github-deploy@home-accounter.iam.gserviceaccount.com \
  --role roles/iam.serviceAccountUser
gcloud services enable cloudbilling.googleapis.com --project home-accounter

# Key → GitHub secret (delete the key file immediately after)
gcloud iam service-accounts keys create /tmp/github-deploy-key.json \
  --iam-account github-deploy@home-accounter.iam.gserviceaccount.com
gh secret set FIREBASE_SERVICE_ACCOUNT < /tmp/github-deploy-key.json
rm /tmp/github-deploy-key.json
```

**How sure is that role list?** The three web roles
(`firebasehosting.admin`, `firebaserules.admin`, `datastore.indexAdmin`)
match the permission check firebase-tools itself runs before deploying, so
they are certain. `firebase.viewer` covers the project-metadata and
API-enablement reads around them; if a first run 403s naming
`serviceusage.services.get` or `.use`, grant
`roles/serviceusage.serviceUsageViewer` / `Consumer` respectively. The
functions set (`cloudfunctions.admin`, `secretmanager.viewer`,
`iam.serviceAccountUser`) is verified — and it took two rounds beyond the
initial grants, exactly the iteration this section prescribes.
firebase-tools 15.28 preflights `iam.serviceAccounts.ActAs` on the App
Engine default account (`home-accounter@appspot.gserviceaccount.com`) even
though the runtime account is the compute default, and its Blaze check
needs the Cloud Billing API enabled once (15.20 checked neither, which is
why the first dispatched deploy sailed through and the next CLI version did
not). A future major may add another link; the procedure is unchanged: read
the error, grant or enable exactly what it names, re-run the failed job.
The first manual deploy went through the same iteration
([feedback.md](feedback.md), troubleshooting).

### Key rotation

Service-account keys never expire, so rotation is a habit, not an event:

```bash
gcloud iam service-accounts keys create /tmp/new-key.json \
  --iam-account github-deploy@home-accounter.iam.gserviceaccount.com
gh secret set FIREBASE_SERVICE_ACCOUNT < /tmp/new-key.json
rm /tmp/new-key.json
gcloud iam service-accounts keys list \
  --iam-account github-deploy@home-accounter.iam.gserviceaccount.com
gcloud iam service-accounts keys delete <OLD_KEY_ID> \
  --iam-account github-deploy@home-accounter.iam.gserviceaccount.com
```

A semi-annual reminder (Jan 1 / Jul 1) opens a GitHub issue for this via
`rotation-reminder.yml`, and it can also be dispatched manually at any time.

If key creation is ever refused (`iam.disableServiceAccountKeyCreation`),
the path forward is Workload Identity Federation — the revisit condition
ADR 0077 records.

### A callable's public invoker

`deploy-functions` also ships a **callable**, `inviteToHousehold`
([household.md](household.md),
[ADR 0153](ADR/0153-an-invite-is-an-owners-callable-lookup-by-email-capped-and-its-answers-are-plain.md)).
The app calls it through Cloud Run, which answers only when `allUsers` holds
`roles/run.invoker` on the service, and firebase-tools binds that when it
first **creates** the function (read at 15.28.2, in
`lib/deploy/functions/release/fabricator.js` and `checkIam.js`; re-read both
before the pinned major is raised). The binding needs
**`run.services.setIamPolicy`**. No `run.*` role is in the list above, and
whether `roles/cloudfunctions.admin` carries the permission is read, not
assumed. The CLI's preflight never checks it: it tests
`cloudfunctions.functions.setIamPolicy`, and only for a new HTTPS function,
which a callable is not.

**A failed first binding is not repaired by redeploying.** The function
exists but is **private**, and a re-run only updates it: on an update the
CLI sets no invoker for a callable. A green job is no proof either way.

The read-only checks before the merge that first creates a callable, the
grant, the log lines, the repair and the read-back after the deploy are
[household.md](household.md#operator-runbook)'s runbook, not this one.

The merge that first creates a callable is the first whose run deploys
`functions/` with it in, not necessarily the merge that added it.
`inviteToHousehold` arrived with #462, whose merge run failed in the ci job
and deployed nothing, and #463's merge touched no file under `functions/`, so
its run deployed the web target alone. It is first created by the first
`deploy-functions` run after #463, and the runbook's checks apply to the
merge that sets that run off. The merge that adds the cleanup triggers below
changes `functions/`, so it sets that run off unless an earlier merge already
has.

### Firestore event triggers

`deploy-functions` also ships five functions set off by Firestore writes:
`onFeedbackCreated` ([feedback.md](feedback.md)); the two household
cleanups, `onHouseholdMemberDeleted` and `onHouseholdDissolved`, which
delete what a deleted membership or household left in its generation
([household.md](household.md),
[ADR 0161](ADR/0161-a-deleted-membership-or-household-is-swept-by-server-triggers-as-a-backstop.md));
and the two receipt sweeps, `onTransactionUpdated` and
`onTransactionDeleted`, on `users/{uid}/transactions/{txId}`, which delete
the receipt objects a transaction's update emptied or its delete left
behind ([receipt-quota.md](receipt-quota.md),
[ADR 0204](ADR/0204-a-read-that-stops-ends-quietly-at-its-source-and-keeps-what-the-page-showed-and-the-server-sweeps-the-receipts-nothing-names.md)).
All five are 2nd gen, run in asia-east1 under the global options, and are
delivered through Eventarc. The four sweeps bind no secret and set
`retry: true`, so a transient failure is delivered again. The receipt
sweeps run once per event: every edit of a transaction and every delete,
one per row of a wipe or an account deletion.

**An event trigger needs no public invoker.** Eventarc calls it as the
Compute Engine default service account, not as the app, so nothing in
[A callable's public invoker](#a-callables-public-invoker) applies to it.
The project-level grants that delivery needs (`roles/run.invoker` and
`roles/eventarc.eventReceiver` for that account, and the token creator for
the Pub/Sub service agent) are added by firebase-tools only when a project
has no event-triggered function at all, and a Firestore trigger's service
adds none of its own (read at 15.28.2, in
`lib/deploy/functions/checkIam.js`). This project's first event-triggered
function was the feedback trigger, first deployed on 2026-08-16, and its
troubleshooting ([feedback.md](feedback.md)) records that deploy provisioning
the Eventarc service agent, whose grants took minutes to propagate. So a new
Firestore trigger needs no new grant. If its deploy still fails with
*Permission denied while using the Eventarc Service Agent*, wait five minutes
and re-run the failed job, as that first deploy did.

**A first deploy creates, and creating takes longer.** Each new trigger is a
new Cloud Run service and a new Eventarc trigger, which the CLI places in the
database's own location, read from the live database at deploy time
(`lib/deploy/functions/services/firestore.js`). The first `deploy-functions`
run that carries the two cleanups creates both, and the first that carries
the two receipt sweeps creates those, so each runs longer than a run that
only updates. A green job says they were created; that they exist and are
wired is read after it:

```bash
gcloud firestore databases describe --database='(default)' --project home-accounter --format='value(locationId)'
gcloud eventarc triggers list --location=asia-east1 --project home-accounter
```

The first reads where the database is: `firebase.json` names asia-east1, but
the CLI reads that value only to create a database that does not exist, so
it is not a check. The second, in that location, lists a trigger for each of
the five. A trigger missing there receives nothing, and nothing in the app
notices, because the clients delete the same documents and receipt objects
on their own paths: what is lost is the backstop.

## Index deletions never happen from CI

The CI deploy runs `--non-interactive` without `--force`. In that mode index
**additions** apply, while indexes that exist in the project but not in the
file are logged, declined, and left standing — the deployment continues. That
contract was last re-read at firebase-tools 15.28.2 (`lib/firestore/api.js`),
and the major is held there by `scripts/check-firebase-tools-major.mjs`, which
fails CI when the lockfile's resolved major is anything but 15 and prints
what to re-verify before the pin is raised
([ADR 0086](ADR/0086-the-firebase-tools-major-stays-pinned-by-a-gate-not-a-habit.md)).
Deleting an index is a local, deliberate act:

```bash
npx firebase deploy --only firestore:indexes --project home-accounter --force
```

and only after reading the deletion list the CLI prints.

## The index wait

A deploy returns before Firestore finishes building the indexes it just
accepted, so `deploy-web` runs `scripts/wait-for-indexes.mjs` straight after
the deploy: it polls the Firestore Admin API every 15 seconds for up to ten
minutes and fails the job if anything is still building when the bound is
hit. **Red there means shipped but unverified** — the release already
happened, nothing needs rolling back, and the recovery is to re-run the job
once the indexes are built, because re-deploying identical content is safe.
The Firebase console (Firestore → Indexes, every entry **Enabled**) is the
fallback for reading state when that step is the one that failed
([emulator-blind-spots.md](emulator-blind-spots.md),
[ADR 0087](ADR/0087-the-deploy-is-not-green-until-its-indexes-are-built.md)).

## Manual fallback

When CI is unavailable, the deploys it runs are reproducible locally — the
real `environment.prod-local.ts` is already in place on a working checkout:

```bash
npm run build:web
npx firebase deploy --only hosting,firestore,storage --project home-accounter
npx firebase deploy --only functions --project home-accounter
```

Always `--only`. A bare `firebase deploy` drags every target into one
release, which is exactly what the classification exists to prevent.

The functions upload is the `functions/` folder minus `firebase.json`'s
`functions.ignore`. A configured list replaces the CLI's defaults rather than
adding to them, which is why it names `node_modules`, `.git` and `*.log`
itself; its `*.local` entry keeps `functions/.secret.local` — the emulator-only
secret values — out of a manual deploy's upload.

No CI wait runs on this path: after a local deploy that adds indexes, watch
Firestore → Indexes in the console yourself until every entry reads
**Enabled**.

## A fix that goes live before it is public

The repository is public. A change that closes a way around a rule or a
limit can be read by anyone from the moment its branch is pushed, and the
pipeline deploys only after a merge, once every check has run on the pull
request. For such a change the order turns over: it is deployed by hand from
the branch, read back, and only then pushed.

It applies when the change closes something an account could do and should
not, the fix is in `firestore.rules`, `storage.rules` or `functions/**`, and
naming it before it is live would tell a reader how. Nothing is filed first:
no issue, no pull request, no commit on the remote.
[ADR 0291](ADR/0291-the-receipt-quota-trusts-nothing-an-account-can-write-or-withhold.md)
was the first, and is the record of why.

1. **Every lane of the pipeline is green on the branch, run locally**
   ([What runs when](#what-runs-when)), and the branch sits on the tip of
   `main`. What is deployed is the working tree's files, so
   `git diff origin/main -- firestore.rules storage.rules functions/src`
   shows the fix and nothing else.
2. **Nothing else is on its way to `main`.** No pipeline run in progress and
   no pull request about to merge. A merge that lands between this deploy
   and the branch's own has the pipeline release `main`'s copy of the same
   target, which puts the old rules or the old functions back. If one does
   land, deploy by hand again when its run ends.
3. **The rules, alone.**

   ```bash
   npx firebase deploy --only firestore:rules --project home-accounter --non-interactive
   ```

   The read-back is the CLI's own lines, not its exit status: *released
   rules firestore.rules to cloud.firestore*. Run it again and it reads
   *latest version of firestore.rules already up to date*, which says the
   file in the working tree is the one that is live. `--only storage` does
   the same for `storage.rules`. `firestore:rules` leaves the indexes alone.
4. **The functions the fix touches, by name.**

   ```bash
   npx firebase deploy --only functions:onReceiptImageFinalized,functions:onReceiptImageDeleted --project home-accounter --non-interactive
   ```

   **Pass:** *Successful update operation* for each function named, and no
   other function in the output. A function named by `--only` is always
   updated: only one not named can be skipped as unchanged. `functions:list`
   is no read-back, since nothing it prints changes with a redeploy. The
   configured predeploy runs first (`npm --prefix functions ci` and its
   build), so the upload is built from the working tree. Read each
   function's own line and not the exit status: where a region has no
   artifact cleanup policy, a deploy that cannot ask ends in an error
   after the release (*Functions successfully deployed but could not set
   up cleanup policy*), and the functions are live all the same.
5. **Then push, open the pull request and merge as usual.** The merge's own
   `deploy-web` finds a rules file that was deployed by hand already live,
   and its log reads *latest version of firestore.rules already up to
   date*: what was live all along is what was merged. A rules file the
   branch changed and nobody deployed by hand, a condition of `storage.rules`
   written another way with the same answers for one, is released there as usual. `deploy-functions` deploys the
   merged tree's functions; one already released by hand from the same
   files can read *Skipped (No changes detected)*, and either line is a
   pass.
6. **Look back, which only the operator can.** The deploy stops the way and
   corrects nothing that was done through it. What was done is a read of
   production data: the record of the fix says which reads
   ([receipt-quota.md](receipt-quota.md#known-gaps)), and their answers go
   into that record or its follow-up issue, with no account's id.

Rules go first: nothing a function relies on should be live after it. Always
`--only`, as in [Manual fallback](#manual-fallback).

To take a by-hand deploy back before its merge, run the same two commands
from a checkout of `main`. The console's Firestore → Rules page also lists
the versions released before.

## Versioning

Versions are **`YY.M.N`** — year tail, calendar month, running release
count. The count never resets: December is `26.12.x`, January is `27.1.x`,
and `N` climbs through both. The month is unpadded because npm enforces
semver and semver rejects leading zeros (`26.8.147`, not `26.08.147`). Bump
with `npm version <next> --no-git-tag-version` in its own
`chore: bump version to <next>` commit; it touches exactly `package.json`
and `package-lock.json`, and the iOS `MARKETING_VERSION` is deliberately
untouched.

## First-run checklist

Kept here because it is also the anything-looks-wrong checklist:

1. Actions run on the merge commit: `ci` and `changes` green, the expected
   deploy job(s) ran. A 403 names the missing IAM permission — grant it,
   re-run the failed job.
2. Firebase console: Hosting release history shows the merge sha as the
   release message; Firestore → Rules and Storage → Rules show fresh release
   timestamps. Index builds are CI's job now — the *Wait for Firestore
   composite indexes* step holds the run until every one is ready — so
   Firestore → Indexes is the fallback to read when that step is the one that
   went red.
3. https://home-accounter.web.app loads; hard-reload once (Hosting serves
   the shell with `cache-control: max-age=3600`, so a plain reload can show
   the previous build for up to an hour; no service worker caches it); About
   shows the new version; one signed-in read and write works.
4. The next pull request shows both deploy jobs as skipped (`changes` runs
   and reports nothing to deploy), and a docs-only merge deploys nothing.
5. After a functions deploy that created a callable, its Cloud Run service
   shows `allUsers` on `roles/run.invoker`
   ([A callable's public invoker](#a-callables-public-invoker); the read-back
   is in [household.md](household.md#operator-runbook)). A green job is not
   that proof.
6. After a functions deploy that created a Firestore event trigger, it is
   listed by `gcloud eventarc triggers list` in the database's location
   ([Firestore event triggers](#firestore-event-triggers)). A green job is
   not that proof either.
7. https://home-accounter.web.app/welcome/ and its two other languages
   answer the introduction, `/robots.txt` and `/sitemap.xml` answer their
   own text, and a private window at the bare address lands on the
   introduction ([landing.md](landing.md)). Once, by hand, since no deploy
   does it: verify the site in Google Search Console and submit
   `/sitemap.xml` there; in the Google Analytics console add the
   event-scoped custom dimensions `placement` and `lang` and mark
   `sign_up` as a key event ([analytics.md](analytics.md#the-introduction)).
