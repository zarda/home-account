# 315. One helper reads each job, the provider stand-in reaches three pages, and the audit seed takes three flags

**Status:** Accepted · **Date:** 2026-12-29 · **Issues:** #621, #645, #671, #673, #678, #680, #690, #693, #710

Reference documentation lives in [../testing.md](../testing.md) and
[../ui-audit/tools/README.md](../ui-audit/tools/README.md).

The spec and seed debts nine follow-up lists kept, in a change that
touches no screen. Where a reading had been written out in two or three
specs it has one helper with a spec of its own; where a case read a rule
laid inline, or a class set by hand, or a host built for the spec, it now
reads the cascade, a real scroll, or the page the app mounts. Three
readings that waited on a provider the emulators lack are made behind a
stand-in. The audit seed writes a maps link, a split purchase and five
more months, each under a flag. One line of helper code changed what it
reports. This record also holds the four helpers an earlier change of the
same branch added with no record of their own.

Closes a gap of
[0198](0198-code-carries-no-comments-but-jsdoc-and-tool-directives-and-a-gate-holds-it.md):
the Firebase-warnings smoke case reads the advisory the first silencing
spent, so a changed wording fails it.

Closes a gap of
[0299](0299-every-pages-retry-keeps-focus-on-a-heading-while-its-read-is-out.md):
the goals tab, the recurring tab, the forecast and the category manager
hold focus through a retried read in the pages the app mounts them in.

Closes a gap of
[0303](0303-a-resting-pointer-gets-its-tooltip-a-wide-figure-keeps-its-button-and-the-scroll-padding-stays.md):
the scroll padding is read on a landing made with the phone header really
scrolled away.

Narrows a gap of
[0205](0205-a-page-guard-puts-the-page-back-between-specs-tailwinds-layer-is-held-to-a-record-the-date-run-fails-on-a-warning-the-stylesheet-gates-step-over-an-unquoted-url-and-an-axe-pass-that-skipped-a-rule-is-refused.md):
the thirteen hand reads are folded onto the two helpers; the reads made
before any settle are as they were.

Narrows a gap of
[0207](0207-the-whole-app-is-walked-in-tiers-what-the-size-rule-allows-is-fixed-and-read-again-the-rest-is-drafted-to-file-and-the-device-runs-read-webkit-against-the-emulators.md):
the audit seed writes a split and five more months under flags; the walk
was not made again.

Follows [0255](0255-an-arrival-waits-for-a-dialog-that-is-closing-and-a-late-landing-yields-to-the-reader.md)
and [0262](0262-a-result-handed-to-a-wizard-already-open-joins-its-review.md),
whose browser runs left *apply filters*, the held key read and the form's
own scan unread for want of a provider.

## Context

- **Readings written out more than once.** The budget form and the goal
  form each read their amount row's stacking in their own way (#645). The
  saved answers page and Smart Search's list each wrote out the pin's
  six cases (#673). Three specs each found, by hand, the spinner arc of a
  filled button that stays enabled while busy, and nothing listed which
  buttons those are (#693). Thirteen colour, token and ratio reads were
  taken by hand beside `expectPainted` and `expectToken` (#621, a Known
  gap of [0205](0205-a-page-guard-puts-the-page-back-between-specs-tailwinds-layer-is-held-to-a-record-the-date-run-fails-on-a-warning-the-stylesheet-gates-step-over-an-unquoted-url-and-an-axe-pass-that-skipped-a-rule-is-refused.md)).
- **Readings that could not go red.** `stackedLook` lays the phone rule's
  declarations inline, which wins whatever the rule's weight or place, so
  no case showed that the rule wins in the cascade (#673). The scroll
  padding's case set the header's class by hand and scrolled nothing (a
  Known gap of
  [0303](0303-a-resting-pointer-gets-its-tooltip-a-wide-figure-keeps-its-button-and-the-scroll-padding-stays.md)).
  The retry holds were read in hosts built for the spec, never in the
  page the app mounts them in (a Known gap of
  [0299](0299-every-pages-retry-keeps-focus-on-a-heading-while-its-read-is-out.md)).
  The Firebase-warnings smoke case could not see a changed advisory: every
  smoke file spends the one-time line at module scope, before the case's
  spy exists (a Known gap of
  [0198](0198-code-carries-no-comments-but-jsdoc-and-tool-directives-and-a-gate-holds-it.md)).
- **axe's `incomplete`.** `nestedInteractiveFindings` refused a control
  the rule never judged, and dropped a node axe had left undecided inside
  a control that passed (#693).
- **Row ends read left to right only.** The period selector's and the
  filter row's end cases subtracted one `right` from another (#693).
- **A provider the emulators lack.** Journey 187 could not press Smart
  Search's *apply filters*, journey 189 could not hold the key read open
  with focus placed, and journey 195 could not make the form's own scan
  (#678, #680). The stand-in below was written for them and reached no
  page yet.
- **The seed.** No seeded row carried coordinates, so no row had a maps
  link (#690); the audit seed wrote no split and nothing between
  `seed.mjs`'s fixed July and the current month (#621, a Known gap of
  [0207](0207-the-whole-app-is-walked-in-tiers-what-the-size-rule-allows-is-fixed-and-read-again-the-rest-is-drafted-to-file-and-the-device-runs-read-webkit-against-the-emulators.md)).

## Decision

### The helpers the branch already had

Four helpers came with the branch's first change and are recorded here.

- **`emulator-page.ts`.** `bringEmulatorPageOnline(name, providers?)`
  signs a client of the case's own in on the three emulators and lays the
  TestBed over it for a routed page; `leaveEmulatorPage` ends the case.
  The files it replaced each ended on a fixed 300 ms pause, and the pause
  hid what it was for: the dashboard's backfill of closed months goes on
  writing after the page is gone, and a deleted client fails those writes
  with *Firestore shutting down*. The leave waits for the backfill
  (`InsightSnapshotService`) and for the queued writes
  (`waitForPendingWrites`) under one deadline of fifteen seconds, inside
  the twenty an `afterEach` gives it, and names in its JSDoc the two
  things it does not wait for: the recurring catch-up and a
  `runTransaction` commit.
- **`pressAndReadTheHold(retry, render?)`** in `retry-hold.ts` presses a
  *Retry* with focus on it and answers where focus stands while the
  reopened read is out, read twice 200 ms apart, so a hold that moves on
  early is seen.
- **`provider-stand-in.ts`.** `provideProviderStandIn(answers?)` gives a
  subclass of `OpenAIService`, laid in by `useClass`, that overrides
  `loadSdk`, `sendText` and `sendVision` and nothing above them: the
  façade still arms it only on an `openai` key in the account's
  `secrets/providers` document (`storeStandInKey` writes one), the shared
  base still renders each prompt and parses each answer, and the strategy
  still picks it as the one provider up. The handle records every prompt
  sent, and in `unanswered` each one no answer was staged for, since four
  prompts answer a default over a rejection. `holdKeyRead()` spies
  `FirestoreService.getDocument` for that one path and holds each read
  until the case releases it.
- **`stampHostScheme()`** in `page-guard.ts` gives `<html>` the theme
  class `ThemeService` resolves to before the first spec, so no first
  render is laid out with neither class. The class follows the host: dark
  on a machine set dark, light on CI's runner.

### One helper for each reading

Each is in `src/app/core/services/testing/`, has a spec of its own that
proves it both ways, and a row in testing.md's table that says when to
use it.

| Helper | File | What it took over |
|---|---|---|
| `amountRow`, `fieldOfControl`, `expectFieldLabelWhole` | `amount-row.ts` | The budget form's and the goal form's readings of a row `_amount-row.scss` lays out (#645) |
| `describeSavedAnswerPin` | `saved-answer-pin.ts` | The pin's block in the saved answers page's spec and in Smart Search's (#673) |
| `specificityOf`, `outranks` | `style-rules.ts` | A selector's weight, for a case that must show a rule wins by weight and not by sheet order (#673) |
| `glyphToWordsGap` | `button-glyph.ts` | The room between a button's glyph and its words by the button's direction; the helper's spec now holds a right-to-left button (#673) |
| `actionButtonKind`; `readDialogActions` reads only an open dialog | `dialog-actions.ts` | A count of a dialog's buttons by kind, and a reading that cannot be made on a dialog already closing (#673) |
| `inPhoneWindow`, `cascadedStackLook` | `dialog-actions.ts` | The phone rule read through the whole cascade (#673) |
| `actionWordsUnheld`, `expectActionWordsHeld` | `dialog-actions.ts` | A dialog's actions in a catalog's own words at both shapes of the row (#673) |
| `BUSY_BUTTONS`, `busyArcRatios`, `expectBusyArcSeen` | `busy-control.ts` | The list of busy controls by the file their markup is in, held to the sources by `busy:check`, and the arc's contrast on a button that stays enabled (#693) |
| `endPast`, `gapAfter`, `insideEndPast`, `scrollToInlineEnd` | `inline-edges.ts` | A row's end edge by the row's own direction (#693) |
| `bringEmulatorPageOnline(name, providers?, preferences?)` | `emulator-page.ts` | The set-up of `app.smoke.spec.ts`'s second and third describes and of `chart-figures.smoke.spec.ts` (#693) |
| `firstSilencing()` | `silence-firebase-warnings.ts` | What the first silencing of the bundle saw (#621) |

`inPhoneWindow` copies the dialog, with the overlay round it, into an
inline frame 320px wide that holds every rule of the page's stylesheets in
the app's order, the global sheet first. There `(max-width: 480px)`
matches as it does on a phone, and the stacking rule takes the row only if
it out-ranks Material's row rule and every component's. Cases hold that
the stack wins, that a lone button, the welcome dialog and a 600px window
do not stack, and that a heavier rule made for the case beats it.

The thirteen hand reads of 0205's list are folded onto `expectPainted`
and `expectToken` in the specs that held them.

### `nested-interactive` reports what axe left undecided

`nestedInteractiveFindings` counts a control filed under `incomplete` as
judged, and adds a finding, `nested-interactive, left incomplete (<n>):
<targets>`, for each undecided node inside the control. A control axe
could not decide is no longer refused as never judged, and no longer
passes with an undecided node in it. This is the one change to what a
helper reports; two cases in `axe.spec.ts` failed before it.

### Cases that read the real thing

- **The retry holds in their pages.** `failed-reads.smoke.spec.ts` opens
  `/budgets?tab=goals`, the recurring tab, `/reports?tab=forecast` and
  `/settings?panel=categories`, fails the read, presses *Retry* and reads
  the hold with `pressAndReadTheHold` (#710).
- **A landing with the header really away.** `routes-arrival.smoke.spec.ts`
  scrolls `/data` on a phone until the header has left, focuses the
  landing, and holds it at the scroll padding or below, with none of it
  under the header once that returns. Setting the padding to 0 fails it
  (#710).
- **The frame behind a Back control.** `app.smoke.spec.ts` holds the page
  title 48px in behind a Back control, and the list of pages that have
  one to `/ai`, `/import/file` and `/import/history` (#645).
- **The bottom bar's narrowest width** is derived with no 320px floor,
  each label probed in its own face and weight, on each of the four routes
  (#645).
- Others, each in its component's spec: a delete notice in ja and tc at
  320px, Smart Search's description, the two picker origins unseen, a
  long name in nine confirm dialogs at 288px, the budget form's and the
  transaction form's waiting words at 320px, and five dialogs' actions in
  ja and tc (#671, #673).
- **The first silencing.** `silenceFirebaseWarnings()` keeps what its
  stand-in `console.warn` dropped and passed on its first call, and the
  smoke case holds that record to one line dropped and none of
  AngularFire's passed (#621).

### Three readings behind the stand-in

All three are cases of `routes-arrival.smoke.spec.ts`, on the real routes.

- **Apply filters (#678).** With an answer staged for `searchQuery`, the
  reader's words are typed into Smart Search with motion on, *apply
  filters* is pressed, and the case holds the dialog closing, the move to
  `/transactions`, the list down to the rows the filters keep, focus on
  the page's heading and its name said once.
- **A section link over a held key read (#678).** `/ai?section=api-keys`
  is opened with `holdKeyRead()` in front of the stored keys. While the
  read is out OpenRouter's connect button is disabled and nothing holds
  focus; the case waits for that button to be enabled, the sign the keys
  are in, where it paused 600 ms before. Untouched, focus reaches the
  section's heading only after the release, in view below the header. With focus placed on Back meanwhile, it stays there
  and the page does not scroll. Turning `onlyIfDropped` off fails the
  second.
- **The form's own scan (#680).** A photo is picked through the add
  form's own file input. The stand-in answers `receiptParse` with two
  receipts counted, the form fills from the first and offers the
  separate review; taken, `multiImageReceipts` and
  `categorizeTransactions` are answered and the review opens at its top,
  the page scrolled down 160px before the offer is taken so the top is a
  move, with a row for each receipt, the hand-off carrying the door
  `form`. The state the case lays in the window's history is taken back
  in a `finally`, pass or fail.

### The audit seed takes three more flags

`seed-audit.mjs` takes `--maps-link`, `--split` and `--more-months`
beside `--detected-recurring`, in any order. Each writes nothing without
its flag, so every figure a journey pins on the seed stands.

- `--maps-link` gives the hostile row `ovf-004` the coordinates of the
  airport its place names. No row is added.
- `--split` writes one purchase of this month over three rows as the
  app's split seam leaves them: the first holds the remainder and the
  note, and all three carry the first's id as `splitGroupId`.
- `--more-months` writes a salary, a grocery run and a power bill in each
  of the five whole months before this one.

A word that starts with `--` and is no flag stops the run before a write.
Run on the emulators after `seed-household.mjs`, Alex held 124 rows
without the flags and 142 with the three, and `ovf-004` carried no
coordinates without `--maps-link`.

### Lines read and left as they are

- **The household overview's phone-width case** already runs in Verdana,
  Arial and DejaVu Sans with FitText's last pixel allowed (#710).
- **The stand-in's own `[OpenAI]` lines** are already held back and
  counted by `quietConsole` in `provider-stand-in.smoke.spec.ts`.
- **A retyped amount on a row with its reason** already has an emulator
  case in `import-wizard.smoke.spec.ts` (#621).

## What was rejected

- **Laying the hand-off's state into the app for the harness.** The
  TestBed's location keeps a navigation's state to itself, so the wizard,
  which reads the window's `history.state` as it opens, finds none. The
  scan case lays the state into the window's history as the move starts,
  which is what a browser's own location does, and says so in its title.
  Changing the wizard to read the router's navigation at its first
  hand-off would change app code for a spec.
- **The seed's new rows without flags.** A split and fifteen rows would
  move the counts and sums the journeys of e2e.md pin on this seed.
- **Coordinates on a new row.** A row added for its link would move the
  same counts; `ovf-004` already names a place.
- **Pinning a face for the CJK width cases.** A catalog's words are drawn
  in the runner's own CJK face whatever is pinned, so
  `expectActionWordsHeld` pins none.
- **Folding every smoke file onto `bringEmulatorPageOnline`.** The files
  left on their own set-up need the real `AuthService`, catalogs over
  HTTP, a second client or a client shut down mid-case.

## Departures

- **The plan's *font pinning block* is the pin's block.** The line of
  #673 the plan glossed as a Verdana block is the saved answers' pinned
  icon, written out in two specs; `describeSavedAnswerPin` is what it
  asked for.
- **The transaction form's cascade case holds less than the budget
  form's.** With a translator that echoes keys the submit's label is one
  unbroken word 9px wider than a stacked button at 320px, so the case
  holds that the row stacks, its direction and its padding, and the
  English words are held by their own case.
- **Three ids of #621's triage were not found.** The plan names them by
  number and no list in the branch resolves the numbers. The advisory
  line was taken as one of them from the issue's own sentence; the other
  two are not claimed.

## Consequences

- A new busy control, a new row of the amount mixin, a third list of
  saved answers and a new dialog each have one call to make.
- A change in `@angular/fire`'s advisory wording fails a smoke case.
- A case can ask whether the phone stack wins the cascade.
- Pages that need a provider can be read on the emulators.
- The helper table in testing.md has forty rows behind the barrel.

## Known gaps

- **The first hand-off still does not go through `history.state` under
  the TestBed.** The scan case lays it there itself. The production
  router's own writing of that state is journey 195's.
- **The stand-in cases read no paint and no real provider.** The answers
  are staged in the shape the prompts ask for; whether a model answers in
  it is the receipt harness's question.
- **The seed's flags were run, not walked.** The rows were read back from
  the emulator. No page was opened on them, and journey 212's third
  reading and the edit form of a split at 1.15 are still owed.
  *2026-12-29:* e2e.md's set-up now names the three flags, and journey
  253 is where the rows are opened. It was driven that day, in a hidden
  pane that draws no frames: steps 6 to 8 opened the page on the three
  flags' rows, step 6 being journey 212's third reading and step 7 the
  edit form of a split's part at 1.15. Neither is owed now; what those
  steps met is in the journey's record.
- **Smoke files on their own set-up** keep their own pauses:
  `page-states`, the first describe of `app.smoke`, `routes-arrival`,
  `failed-reads`, `shortcuts`, `app-lock`, `import-wizard.smoke` and the
  service-level files.
- **`specificityOf` refuses a functional pseudo-class.** A rule written
  with `:not()` or `:is()` cannot be weighed by it.
  *Closed by
  [0336](0336-a-landed-save-the-lock-screens-refused-states-and-a-failed-token-refresh-are-driven-on-the-emulators-a-card-draws-one-edge-in-forced-colours-and-no-unit-spec-reaches-the-network.md):
  it weighs both by their list, `:has()` too, and `:where()` as nothing.*
- **DejaVu Sans is not installed on the Mac that ran the cases**, so its
  width cases were pending there and run on CI alone.
- **`failed-reads.smoke.spec.ts` prints two console errors** of the
  services whose reads it fails, `[TransactionWindow]` and
  `[InsightSnapshot]`, which no case holds back.
  *Closed by
  [0336](0336-a-landed-save-the-lock-screens-refused-states-and-a-failed-token-refresh-are-driven-on-the-emulators-a-card-draws-one-edge-in-forced-colours-and-no-unit-spec-reaches-the-network.md):
  the cases hold both lines and read them, and one left unread fails its
  case.*
- **Reads made before any settle**, the rest of 0205's bullet, are as
  they were.
  *Closed by
  [0336](0336-a-landed-save-the-lock-screens-refused-states-and-a-failed-token-refresh-are-driven-on-the-emulators-a-card-draws-one-edge-in-forced-colours-and-no-unit-spec-reaches-the-network.md):
  the six settle first.*

*2026-12-31:* the audit seed takes a fourth flag of this record's kind,
`--two-countries`, and the two seeders under it take `--rules-ahead`, which
dates the recurring rules after today. The provider stand-in now stands behind
Reports' narrative too
([0336](0336-a-landed-save-the-lock-screens-refused-states-and-a-failed-token-refresh-are-driven-on-the-emulators-a-card-draws-one-edge-in-forced-colours-and-no-unit-spec-reaches-the-network.md)).
