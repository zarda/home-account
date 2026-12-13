# 235. CI runs in lanes behind one gate that keeps the job's name

**Status:** Accepted, implemented · **Date:** 2026-12-13 · **Issues:** #661

Reference documentation lives in [../deploy.md](../deploy.md),
[../../README.md](../../README.md) and
[../emulator-blind-spots.md](../emulator-blind-spots.md).

The pipeline's one job becomes five lanes that start together: lint with the
checks and the build, the unit suite, the date specs, the smoke suite and
the smoke date specs. A sixth job keeps the id `ci` and the name
`Lint, Test & Build`, runs whatever the lanes did, and passes only when a
script says every lane may stand. A pull request that changes nothing a
suite can read, which is `docs/`, `ios/`, `functions/`, markdown and two
root files, skips the four test lanes. A push to `main` runs them all.

Closes a gap of
[0234](0234-the-test-page-holds-no-html-reporter-and-keeps-the-one-rule-its-stylesheet-gave.md),
the job that was still serial.

Follows
[0077](0077-merges-deploy-what-they-changed.md): both deploy jobs still
need the `ci` job and the `changes` job, and what deploys when is as it
was.

## Context

After 0234 the `Lint, Test & Build` job took 11 to 14 minutes, and every
step in it waited for the one before. The run of 0234's merge on `main`
(49059651925, 13 December 2026), 677 s:

| Step | Time |
|---|---|
| Smoke test | 235 s |
| Unit tests | 175 s |
| Smoke date specs | 87 s |
| Date specs | 61 s |
| Checkout, Node and `npm ci` | 60 s |
| Lint, the functions tests and some thirty checks | 38 s |
| Production build | 15 s |

None of the four suites reads what another wrote. Each builds its own
bundle and the two smoke suites each boot their own emulators. The job's
length was their sum, and nothing but the order of its steps made it so.

0234 measured the unit step once on the runner, at 169 s. Two more runs
followed before this record: 214 s on the pull request's second run and
175 s on `main`.

Every change ran everything. A pull request that changed a line of a
record under `docs/`, or bumped a dependency of the functions workspace,
waited for 13,345 unit specs, 1,679 date specs twice, 991 smoke specs and
61 smoke date specs twice. No spec imports from `docs/`, `ios/` or
`functions/`; the smoke suites boot the auth, storage and firestore
emulators and never the functions one.

Both deploy jobs carry `needs: [ci, changes]`, the docs name the `ci` job,
and the repository's ruleset lists the check `Lint, Test & Build`. The
ruleset targets no branch today, so nothing on `main` requires the check.

## Decision

### Five lanes and a gate

| Job id | Name | Runs |
|---|---|---|
| `static` | Lint, checks & build | the functions workspace's build and tests, lint, every check and self-test, the production build |
| `unit` | Unit tests | `npm run test:ci`, the coverage upload |
| `dates` | Date specs (non-UTC zones) | `test:dates` under both zones |
| `smoke` | Smoke test (Firebase emulators) | Java, `npm run smoke`, the emulator's log on failure |
| `smoke-dates` | Smoke date specs (non-UTC zones) | Java, `npm run smoke:dates`, the emulator's log on failure |
| `ci` | Lint, Test & Build | the gate: reads the six results before it |
| `changes` | What changed | as before, and says whether the suites run |
| `deploy-web`, `deploy-functions` | as before | as before |

No lane waits for another. Lint takes 17 s and the test lanes take minutes;
holding them behind it would save runner time on a lint failure and cost
every green run those seconds.

Every step of the old job is in a lane, under its old name and with its
old command. The checkout is in all five. The Java setup and the upload of
the emulator's log are in both smoke lanes, the upload under a name of each
lane's own. Every other step is in one lane. The three that every lane
needs, Node, `npm ci` and the two environment stubs, are in a composite
action, `.github/actions/setup`, which each lane runs after its own
checkout: a local action cannot check out the repository that holds it.
There `npm ci` runs only when the cache below has no tree.

### The gate keeps the job's id and name, and a script gives its verdict

The `ci` job needs `changes` and the five lanes and runs under
`if: always()`. Without that, a failed lane would leave it skipped, and a
skipped job reads as passed wherever its check is required.

Since it runs whatever happened, its verdict cannot be GitHub's own.
`scripts/check-lanes.mjs` reads `toJSON(needs)` and passes only when:

- every lane named in `--lanes` is in the results, and the results hold no
  other;
- `changes` and `static` are `success`;
- each test lane is `success`, or is `skipped` while `changes` says
  `suites` is `false`;
- `suites` reads `true` or `false`.

A `failure`, a `cancelled`, a lane skipped for any other reason and input
that does not parse all fail it. The script's `--self-test`, 36 cases,
runs in the gate before it reads the real results and in the static lane
as `npm run lanes:check`.

The deploy jobs are not edited but for two comments that named the ci job
as the one that builds and tests.

### A pull request that cannot reach the suites skips them

The `changes` job gains an output, `suites`, and the four test lanes carry
`needs: changes` and `if: needs.changes.outputs.suites != 'false'`.

`scripts/suites-needed.mjs` reads the changed paths and prints `false` only
when there is at least one and every one is under `docs/`, `ios/` or
`functions/`, is a markdown file outside `src/`, `public/` and `.github/`,
or is the root's `.gitignore` or `LICENSE`. Everything else prints `true`,
and so does every path under `.github/`: a change to the workflow is a
change to how the suites run. Its `--self-test` has 79 cases.

The static lane runs for every change. It holds the functions workspace's
tests, so a functions-only pull request is still tested, and the checks
that read the docs: the ADR index, the analytics registry and the prompt
registry.

The diff is the pull request's merge commit against its first parent. It
fails open at each step: a checkout that is no merge commit, a diff that
cannot be read, an empty list and an unknown path all run the suites. A
script that crashes fails the `changes` job, which fails the gate.

**A push and a dispatch always run the suites.** GitHub skips a job when
any job above it in the `needs` graph was skipped, even through a job that
ran under `always()` and succeeded
([actions/runner#2205](https://github.com/actions/runner/issues/2205)). A
functions-only merge that skipped its test lanes on `main` would pass the
gate and then find `deploy-functions` skipped. The skip is therefore a
pull request's alone, and the deploy jobs' conditions are left as they
were.

### What a run no longer waits for

- **A superseded run.** Workflow `concurrency` groups a pull request's runs
  by its number and cancels the older one. Every other run has a group of
  its own, so a push to `main` and a dispatch are never cancelled. The
  deploy jobs keep their own groups.
- **A hung suite.** The unit and smoke steps stop at 20 minutes and the two
  date steps at 10. The limit is on the step, so the step fails and the
  steps after it still run, the upload of the emulator's log among them. A
  job limit stands five minutes behind each.
- **`npm ci` in five places, when the tree has not changed.** The setup
  action restores `node_modules` whole from a cache and runs `npm ci` only
  on a miss. Only the static lane saves, right after its install: five
  lanes saving one key would each archive a gigabyte to find the key
  taken.
- **The emulators' jars.** Both smoke lanes cache
  `~/.cache/firebase/emulators`.

### The caches are keyed on what decides the tree, not on the lockfile's hash

The version is written in `package.json` and twice in `package-lock.json`,
and every deployment bumps it: 29 of the last 30 merges on `main` changed
the lockfile. A key that hashes the lockfile misses on each of them, and a
cache saved by a pull request's run is not readable from `main`, so the
merge misses again. The npm cache `setup-node` keeps is keyed that way and
shows it: the run of 0234's merge logged `npm cache is not found` and
installed 1,445 packages in 50 s.

`scripts/dependency-key.mjs` prints two names that do not move with the
version, and the setup action reads them:

- `modules`, a hash of the lockfile and of `package.json`'s dependency
  maps and install scripts, the version left out of both, with `.npmrc`
  and the postinstall patch, which rewrites a file inside `node_modules`.
  It keys `node_modules`. The key came out the same at `26.12.194`,
  `26.12.195` and `26.12.196`.
- `firebase-tools`, the version the lockfile pins. It keys the jars.

`package.json`'s maps are in the name beside the lockfile's copy of them.
A range edited in `package.json` alone leaves the lockfile as it was, and
`npm ci` refuses that pair; with the maps in the name such a change misses
the cache and meets `npm ci` in every lane, as it did in the old job.
Without them it would restore `main`'s tree, pass, merge, and fail in
`deploy-web`'s own install.

The script's `--self-test`, 18 cases, runs in the static lane as
`npm run dependency-key:check`.

The emulator's log uploads as `firestore-debug-log-smoke` and
`firestore-debug-log-smoke-dates`: two jobs of one run cannot share an
artifact's name.

## What was rejected

- **The test lanes wait for lint.** Above.
- **A required check for each lane.** Five names to keep in a ruleset, and
  a skipped lane would have to count as passed there. One gate, one name.
- **`if: !cancelled()` on the gate.** A cancelled run would leave the gate
  skipped, which reads as passed.
- **A timeout on the job alone.** A job that times out is cancelled, not
  failed, and the log upload waits on `failure()`: the emulator's log
  would be lost in the one run that needs it.
- **The skip as a new arm of the deploy classifier.** That `case` statement
  is mirrored in both deploy jobs' stand-down steps and in a table in
  `docs/deploy.md`, and it answers another question: what a push deploys.
  The skip decision is a script with a self-test of its own.
- **The skip on `main` too, with the deploy jobs' conditions rewritten to
  survive a skipped lane.** It would save the suites on a docs-only or
  functions-only merge, which nobody waits on, and it would change the
  condition a deploy runs under, on a path no pull request can exercise.
- **Running only the specs that import a changed file.** The suites lean on
  shared fixtures, global styles and the page a spec starts on; a wrong
  import graph skips a spec silently.
- **Shards of the unit or smoke suite.** The longest lane decides the
  run's length, and that is the smoke suite at about four minutes. Shards
  are the next lever if it grows.
- **Caching in the deploy jobs.** They keep a plain `npm ci`: a deploy
  installs from the lockfile every time.
- **`hashFiles('package-lock.json')` as the cache key.** Above: it names a
  new tree on every version bump.
- **Every lane saves the cache.** `actions/cache` archives the folder
  before it learns the key is taken.

## Consequences

- **A run is as long as its longest lane.** That is the smoke lane: about a
  minute of setup and four of the suite, behind the few seconds the
  `changes` job takes, and the gate after it. *On the runner*, below, has
  the figures.
- **A lint failure no longer stops the suites.** A run that fails lint
  still spends the runner time of all four test lanes, and reports their
  results too.
- **A red run names its lane.** The check to watch is still
  `Lint, Test & Build`; its log lists each lane's result, and the failed
  lane is a job of its own in the run.
- **Re-running failed jobs re-runs a lane, not the pipeline.** A flaky
  smoke case costs the smoke lane again, then the gate, then the deploys.
- **A docs-only, iOS-only or functions-only pull request finishes when the
  static lane does.** Its four test lanes show as skipped and the gate's
  log says they were let skip.
- **The same change on `main` runs everything.** A merge is tested in
  full even when its pull request was not.
- **Each run starts five machines instead of one.** The repository is
  public, so the cost is the runners' time and not a bill. Each lane pays
  its own checkout, Node setup and install or restore, which the old job
  paid once.

### On the runner

The pull request's first run, 49077705531, with every cache cold:

| Job | Whole job | Setup | Its suite or steps |
|---|---|---|---|
| `changes` | 8 s | | |
| `static` | 169 s | 83 s | lint 26 s, build 21 s, the rest 34 s |
| `unit` | 208 s | 50 s | 152 s |
| `dates` | 188 s | 79 s | 100 s |
| `smoke-dates` | 192 s | 63 s | 115 s |
| `smoke` | 293 s, failed | 77 s | 209 s, stopped at 751 of 991 |
| `ci`, the gate | 14 s | | |

- **The run took 5 min 23 s from its creation to the gate's result,** and
  the result was red. The serial job took 11 to 14 minutes.
- **The red lane was not this change's.** The smoke lane met the Firestore
  SDK's `c050` assertion at case 745, the upstream fault that
  `docs/emulator-blind-spots.md` records: one client's queue is poisoned,
  every later case of that suite times out and Karma disconnects. The
  other four lanes passed, the gate listed `failure    smoke` and failed,
  and both deploy jobs were skipped.
- **Re-running the failed jobs re-ran one lane.** The second attempt ran
  the smoke lane (296 s, 991 of 991) and then the gate (12 s), which
  passed on the four results it kept and the new one.
- **A restore is 65 s faster than an install.** In the second attempt the
  smoke lane's *Restore node_modules* took 8.9 s for 211 MB, where
  `npm ci` in the first run's static lane took 74 s with the npm cache
  cold too; on `main`, with that cache warm, checkout, Node and `npm ci`
  together took 60 s. The whole *Setup* step fell from 50 to 83 s to 16 s.
  Saving the cache cost the static lane 6.7 s, once. The rule asked for
  20 s, so the cache steps and the key script stay.
- **The jars restore in 3 s,** 121 MB. What that saves is not separated
  from the suite's own spread: the smoke step took 268 s with the jars
  restored and 275 s in a run that downloaded them.

The next push's run, 49079338895, with every cache warm:

| Job | Whole job | Setup | Its suite or steps |
|---|---|---|---|
| `changes` | 14 s | | |
| `static` | 63 s | 10 s | lint 16 s, build 14 s |
| `unit` | 198 s | 15 s | 169 s |
| `dates` | 100 s | 10 s | 83 s |
| `smoke-dates` | 119 s | 9 s | 103 s |
| `smoke` | 307 s | 14 s | 280 s |
| `ci`, the gate | 6 s | | |

- **The run took 6 min 9 s from its creation to a green gate.** 36 s of
  that was the wait for the run it superseded, the third drill below.
- **A suite is slower in a lane of its own.** The smoke step took 268 s,
  275 s and 280 s in three lanes against 235 s and 240 s in the serial
  job; the date specs 100 s, 64 s and 83 s against 61 s and 68 s; the
  smoke date specs 115 s, 102 s and 103 s against 87 s and 99 s. The serial job built the
  test bundle once cold and five times over the builder's warm cache; a
  lane builds it cold, 31 to 37 s for the smoke lane against 26 s and
  28 s. The smoke suite's own spec time was 207 s and 210 s against 192 s
  and 198 s.
  Several runs were going at once for most of these readings.
- **The smoke lane sets the run's length at about five minutes,** where
  the estimate before any run said four and a half to five.

The four drills. The first, second and fourth ran on throwaway branches,
deleted since:

| Drill | Run | What happened |
|---|---|---|
| A red lane: a `prefer-const` error in a file nothing imports, dispatched on `drill/ci-gate` | 49078293314 | `static` failed at *Lint* after 106 s. The four test lanes ran on and passed. The gate printed `failure    static` and failed; both deploy jobs were skipped. 6 min 24 s, with every cache cold. |
| A cancelled run: the same branch, dispatched again and cancelled a minute in | 49078937193 | The four test lanes ended `cancelled` within eight seconds. The gate ran after them, listed each as `cancelled` and failed. It was neither skipped nor green. The run concluded `cancelled`, and so did both deploy jobs. |
| A superseded run: the first run re-run whole, and a commit pushed to the pull request 80 s in | 49077705531, third attempt | Every lane ended `cancelled` within 22 s of the push. The gate then ran, read them and failed, so the commit that was left behind shows a red `Lint, Test & Build` and its run concluded `cancelled`. The new run was created 6 s after the push and started its first job 36 s after that, once the old gate had finished. The new run decided the pull request's check, green. |
| A deliberate skip: one line of `docs/deploy.md`, as draft pull request #666 against this branch, closed unmerged | 49078340301 | `changes` said "none of the 1 changed path(s) can reach the suites". `static` ran in 118 s. The four test lanes were skipped. The gate printed `skipped    unit  (the change cannot reach it)` for each of them and passed. 2 min 18 s. |

Neither the dispatched runs nor the draft pull request found the cache
the first run saved: a cache saved by a pull request's run is readable by
that pull request's runs alone. Each paid `npm ci` in every lane.

## Departures from the issue and the plan

- The plan numbered this record 0227 and the version 26.12.195. Both were
  taken by the time 0234 merged, so the record is 0235 and the version
  26.12.196.
- The plan skipped the test lanes on a push as well as on a pull request.
  Reading how GitHub treats a job below a skipped one showed that a lane
  skipped on `main` would take a deploy with it, so a push runs
  everything.
- The plan gave the test lanes `suites == 'true'`. They carry
  `suites != 'false'`, so an output that came out empty runs them, and the
  gate fails the run for the output.
- The plan's skippable list had `*.md` anywhere. A markdown file under
  `src/` or `public/` is a file the app ships, one under `.github/` is the
  pipeline's, and each runs the suites.
- The plan keyed `node_modules` on a hash of the lockfile and the patch,
  and the jars on a hash of the lockfile. The review counted how often the
  lockfile changes; the keys are a script's, and one lane saves.

## Known gaps

- **The runs are few.** Every figure under *On the runner* is one or two
  readings, taken while other runs of this pull request were going.
- **The cancelled run's drill does not stand alone.** Its branch carried
  the red-lane drill's lint error, and `static` had failed before the
  cancellation reached it. The gate would have failed on that lane alone;
  what the run shows is that it ran, and read the other four as
  `cancelled`.
- **Whether a lane of its own meets `c050` more often is not known.** It
  came once in three completed smoke lanes here. It came on the serial
  job too, and is tied to a starved processor; three readings cannot tell
  one rate from another.
- **A hit on `node_modules` still restores the npm cache it never reads,**
  281 MB in 6 s, since `setup-node` restores it before the tree has a
  name.
- **A pull request that changes a dependency misses the cache in every
  lane,** on each of its runs and again on its merge, since only a run on
  `main` saves a cache `main` can read. Dependabot's pull requests are
  these.
- **The npm cache is still keyed on the lockfile's hash,** by `setup-node`,
  and still misses on every bump. It is what a miss of the `node_modules`
  cache and the functions workspace's own install fall back on.
- **A superseded run shows a red gate, and the run that replaced it waits
  for that gate.** A job under `always()` runs when its run is cancelled,
  so the gate of a cancelled run reads cancelled lanes and fails, on a
  commit nobody is waiting on. The drill measured the wait at 36 s. A gate
  under `!cancelled()` would spare both and was rejected above for what a
  skipped gate reads as.
- **Each lane builds the test bundle cold.** The builder's cache under
  `.angular/cache` is not kept between runs or shared between lanes. A
  cache for it is the next lever on the smoke lane and is not tried here.
- **Nothing holds the premise the skip rests on.** No spec reads a path
  under `docs/`, `ios/` or `functions/` today. A spec that came to import
  from `functions/src/` would be skipped on a functions-only pull request
  under a green gate, and run only after the merge.
- **A lane that times out is not drilled.** The step limit is the design
  for it.
- **A functions-only or iOS-only skip has no run of its own.** The drill is
  a docs-only pull request; the other two rest on the self-test until the
  first such pull request.
- **A red gate stopping a deploy on `main` is GitHub's `needs`, unchanged,
  and no drill can show it without failing a real merge.**
- **The gate's two lists are held together by the script, not by a
  parser.** A lane added to the workflow and to neither `needs` nor
  `--lanes` is a lane the gate never reads.
- **Nothing requires the check.** The ruleset that lists
  `Lint, Test & Build` targets no branch, so a red gate stops a deploy and
  does not stop a merge.
- **The two zone runs still build one bundle twice,** in the date lane and
  again in the smoke date lane. Neither is the longest lane.
