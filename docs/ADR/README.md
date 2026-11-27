# Architecture decision records

Dated records of decisions that were hard to make and would be expensive to
reverse — why a thing is the way it is, not how to use it.

| # | Decision | Status | Date |
|---|----------|--------|------|
| [0001](0001-tiered-rag-levels.md) | Tiered RAG levels for AI insights | Accepted | 2026-07-22 |
| [0002](0002-insights-and-monthly-snapshots.md) | Spending-pattern insights and monthly snapshots | Accepted; snapshot-deletion gap closed by 0018, #48 conversion gap by 0020 | 2026-07-26 |
| [0003](0003-analytics-consent-and-taxonomy.md) | Opt-in analytics: consent gate and event taxonomy | Accepted; consent model superseded by 0004 | 2026-07-27 |
| [0004](0004-tier-gated-analytics.md) | Usage statistics are part of the free tier | Accepted | 2026-07-27 |
| [0005](0005-prompt-registry-and-provider-parity.md) | One prompt registry, and a contract the providers must satisfy | Accepted | 2026-07-27 |
| [0006](0006-multi-image-receipt-storage.md) | Receipt images are addressed by slot; removal tombstones, never renames | Accepted; concurrent-edit gap closed by 0007; quota gap narrowed by 0094; id shape superseded by 0173 | 2026-07-29 |
| [0007](0007-transactional-receipt-edits.md) | Receipt slot edits commit through Firestore transactions; storage deletes stay first | Accepted; closes a gap of 0006 | 2026-07-30 |
| [0008](0008-universal-receipt-language-support.md) | The app never narrows what the model can read | Accepted; diagnostic-channel gap closed by 0065 | 2026-07-31 |
| [0009](0009-shared-state-publishing-and-lifecycle.md) | One publisher for shared account state; owners reset it, holders release it | Accepted; amended by 0163; monthly-totals gap closed by 0170 | 2026-08-02 |
| [0010](0010-nothing-truncates.md) | Nothing truncates: text reflows, values scale | Accepted; amended by 0012 | 2026-08-03 |
| [0011](0011-the-csv-file-is-a-contract.md) | The CSV file is a contract, and every cell in it is untrusted | Accepted; amended by 0059; period-and-recurrence gap closed by 0059, Category gap by 0150 | 2026-08-03 |
| [0012](0012-a-strip-scrolls-rather-than-growing-the-row.md) | A strip of chips scrolls rather than growing the row | Accepted; row anatomy revised by 0017 | 2026-08-03 |
| [0013](0013-the-printed-total-is-the-amount-not-the-item-sum.md) | The printed total is the amount, not the sum of the items | Accepted; parser date-grade gap closed by 0074; on-device grade gap narrowed by 0147; amended by 0186 and 0188 | 2026-08-05 |
| [0014](0014-recurrence-guards-and-anchors.md) | Recurrence validates at the edges, breaks in the loops, and anchors on the start date | Accepted; five gaps closed by 0141; id shape superseded by 0173; rewrite gap closed by 0174 | 2026-08-05 |
| [0015](0015-reclaimed-receipts-replay-idempotently.md) | A reclaimed receipt replays onto the ids it already used | Accepted; closed-queue status gap narrowed by 0142; id-coupling gap closed by 0171; id shape superseded by 0173 | 2026-08-05 |
| [0016](0016-aggregate-answers-persist-as-snapshots-that-refresh-locally.md) | Aggregate answers persist as snapshots that refresh locally | Accepted; amended by 0030, which closes three of its gaps | 2026-08-06 |
| [0017](0017-the-row-stacks-and-actions-ride-behind-a-swipe.md) | The row stacks its lines, and actions ride behind a swipe | Accepted | 2026-08-07 |
| [0018](0018-account-deletion-is-a-client-side-cascade.md) | Account deletion is a client-side cascade | Accepted; closes a gap of 0002; its no-Cloud-Functions premise recorded as history by 0152 | 2026-08-07 |
| [0019](0019-share-intake-lands-through-a-stash.md) | Share intake lands through a stash | Accepted | 2026-08-07 |
| [0020](0020-detected-groups-convert-through-the-prefilled-form.md) | Detected groups convert through the prefilled form | Accepted; closes a gap of 0002 | 2026-08-07 |
| [0021](0021-one-goal-model-carries-savings-and-projects.md) | One goal model carries savings and projects | Accepted | 2026-08-07 |
| [0022](0022-the-forecast-baselines-at-zero-today.md) | The forecast baselines at zero today | Accepted | 2026-08-07 |
| [0023](0023-the-initial-bundle-carries-only-the-entry-route.md) | The initial bundle carries only the entry route | Accepted; prefetch gap corrected by 0170 | 2026-08-08 |
| [0024](0024-every-component-checks-with-onpush.md) | Every component checks with OnPush | Accepted | 2026-08-08 |
| [0025](0025-provider-variation-lives-in-the-transport-seam.md) | Provider variation lives in the transport seam | Accepted; amended by 0043; request-options and prose-switch gaps closed by 0171 | 2026-08-08 |
| [0026](0026-every-period-window-comes-from-one-helper.md) | Every period window comes from one helper | Accepted | 2026-08-08 |
| [0027](0027-a-linked-transaction-carries-its-converted-amount.md) | A linked transaction carries its converted amount, and the goal keeps the sum | Accepted | 2026-08-08 |
| [0028](0028-a-search-scope-only-names-what-a-transaction-carries.md) | A search scope only names what a transaction carries | Accepted | 2026-08-08 |
| [0029](0029-every-stored-kind-has-one-door.md) | Every stored kind has one door, checked against the deletion cascade | Accepted | 2026-08-08 |
| [0030](0030-a-stored-search-holds-either-figures-or-a-scope.md) | A stored search holds either figures or a scope; a pinned one does not expire | Accepted; amends 0016 and closes three of its gaps; amended by 0035 | 2026-08-08 |
| [0031](0031-a-restore-merges-into-the-row-it-finds.md) | A restore merges into the row it finds; the backup's flags outrank the create defaults | Accepted; amends 0021; amended by 0143, which closes its order gap | 2026-08-09 |
| [0032](0032-a-sweep-is-only-as-wide-as-its-greps.md) | A sweep is only as wide as its greps | Accepted; extends 0026; zone gap closed by 0050, audit gap by 0145, dayKey-copies gap by 0171 | 2026-08-10 |
| [0033](0033-a-stored-figure-is-re-taken-only-when-its-input-moved.md) | A stored figure is re-taken only when its input moved, and its unit never moves under it | Accepted; amends 0027 | 2026-08-11 |
| [0034](0034-a-correctness-read-enumerates-the-collection.md) | A correctness-bearing read enumerates the collection, never a listener's first emission | Accepted | 2026-08-11 |
| [0035](0035-what-the-emulator-cannot-see-is-checked-from-the-files.md) | What the emulator cannot see is checked from the files | Accepted; the deploy gap closed by 0077 | 2026-08-12 |
| [0036](0036-a-user-facing-string-lives-in-the-catalog.md) | A user-facing string lives in the catalog, and only English declines | Accepted; unreferenced-key gap closed by 0170 | 2026-08-12 |
| [0037](0037-an-error-body-is-a-failed-fetch.md) | An error body is a failed fetch, and an expired cache beats the constants | Accepted; lastUpdated gap closed by 0127; rate-validation and retry gaps closed by 0148 | 2026-08-12 |
| [0038](0038-a-dead-guard-reads-exactly-like-a-live-one.md) | A dead guard reads exactly like a live one | Accepted | 2026-08-13 |
| [0039](0039-a-share-arrives-typed-and-the-stash-answers-to-its-owner.md) | A share arrives typed, and the stash answers only to its owner | Accepted; amends 0019 | 2026-08-14 |
| [0040](0040-the-native-seams-answer-to-xctest.md) | The native seams answer to XCTest, and the plugins stay shells | Accepted | 2026-08-14 |
| [0041](0041-a-retired-model-id-migrates-once.md) | A retired model id migrates once, and the catalog keeps the choice | Accepted; amended by 0177 | 2026-08-14 |
| [0042](0042-a-derived-figure-agrees-with-the-set-that-produced-it.md) | A derived figure agrees with the set that produced it, and a cached one keys on all of it | Accepted; catch-up-read gap closed by 0044, cache-key gap by 0148 | 2026-08-14 |
| [0043](0043-a-declared-setting-reaches-every-transport-that-accepts-it.md) | A declared generation setting reaches every transport that accepts it | Accepted; amends 0025; amended by 0177 | 2026-08-14 |
| [0044](0044-the-catch-up-work-list-comes-from-the-server.md) | The catch-up work list is answered by the server or not at all | Accepted; extends 0034; closes a gap of 0042 | 2026-08-15 |
| [0045](0045-a-confidence-grade-names-its-source.md) | A confidence grade names its source, and the CSV import asks the real categorizer | Accepted; unresolved-name gap closed by 0046, status-string gap by 0118, precedence gap by 0147, Settings-CSV gap by 0150, unread-warning gap by 0170 | 2026-08-15 |
| [0046](0046-an-unrecognized-category-name-is-not-a-category.md) | An unrecognized category name is not a category | Accepted; closes a gap of 0045; keyword-fallback gap closed by 0147 | 2026-08-15 |
| [0047](0047-feedback-is-a-stored-record-first-and-a-mail-second.md) | Feedback is a stored record first and a mail second | Accepted | 2026-08-15 |
| [0048](0048-a-dead-capability-is-removed-not-guarded.md) | A dead capability is removed, not guarded | Accepted | 2026-08-16 |
| [0049](0049-the-model-never-sees-an-i18n-key.md) | The model never sees an i18n key | Accepted; unresolved-category gap closed by 0051, income-category gap by 0147 | 2026-08-16 |
| [0050](0050-a-spec-that-claims-a-zone-runs-under-it.md) | A spec that claims a zone runs under it | Accepted; closes a gap of 0032 | 2026-08-16 |
| [0051](0051-an-uncategorized-row-is-graded-where-it-is-coerced.md) | An uncategorized row is graded where it is coerced | Accepted; closes a gap of 0049; two resolver gaps closed by 0053, unread-warning gap by 0170 | 2026-08-17 |
| [0052](0052-a-profile-read-may-only-write-to-the-session-that-started-it.md) | A profile read may only write to the session that started it | Accepted; amended by 0163; re-arm gap narrowed by 0142 | 2026-08-17 |
| [0053](0053-a-resolver-answers-with-a-category-that-still-exists.md) | A resolver answers with a category that still exists | Accepted; closes two gaps of 0051; keyword gap closed by 0147 | 2026-08-17 |
| [0054](0054-a-forecast-tick-spans-a-fixed-duration.md) | A forecast tick spans a fixed duration | Accepted; year-picker gap closed by 0165 | 2026-08-17 |
| [0055](0055-the-active-route-is-announced-not-only-coloured.md) | The active route is announced, not only coloured | Accepted; landmark gap closed by 0165 | 2026-08-17 |
| [0056](0056-a-permission-the-rules-grant-has-a-door-in-the-ui.md) | A permission the rules grant has a door in the UI | Accepted | 2026-08-17 |
| [0057](0057-a-replayed-answer-enumerates-and-reports.md) | A replayed answer enumerates, and reports | Accepted | 2026-08-19 |
| [0058](0058-a-formatted-date-follows-the-chosen-language.md) | A formatted date follows the chosen language | Accepted; pipe-ban gap closed by 0145, time-formatting gap by 0171; amended by 0182 | 2026-08-19 |
| [0059](0059-one-mapper-builds-every-imported-transaction.md) | One mapper builds every imported transaction | Accepted; amends 0011 and closes a gap of it; Category and tag-separator gaps closed by 0150, originalText gap by 0170 | 2026-08-20 |
| [0060](0060-a-confirmed-import-keeps-its-photos-and-names-its-source.md) | A confirmed import keeps its photos and names its source | Accepted; split parts excepted by 0106; provenance extended by 0065; offline-queue gap closed by 0142 | 2026-08-20 |
| [0061](0061-a-period-total-is-swept-exact-or-shown-absent.md) | A period total is swept exact, or shown absent | Accepted; inline-retry gap closed by 0165, dashboard-fold gap by 0171 | 2026-08-21 |
| [0062](0062-the-review-step-can-correct-every-field-the-import-writes.md) | The review step can correct every field the import writes | Accepted; amended by 0099; third-currency gap closed and bulk-apply gap narrowed by 0149 | 2026-08-22 |
| [0063](0063-an-import-suggests-only-what-the-account-already-knows.md) | An import suggests only what the account already knows | Accepted; ladder kept by 0102; backup rule-link gap narrowed by 0147 | 2026-08-22 |
| [0064](0064-the-country-comes-off-the-paper-before-the-phone.md) | The country comes off the paper before it comes off the phone | Accepted; amended by 0068 | 2026-08-23 |
| [0065](0065-an-attempt-is-recorded-where-it-runs.md) | An attempt is recorded where it runs | Accepted; closes a gap of 0008; extends 0060; processingSource removed by 0125; camera-mapper gap closed by 0171; amended by 0175 | 2026-08-23 |
| [0066](0066-an-answers-budget-follows-its-question.md) | An answer's budget follows its question, and a cut-off answer is read as far as it goes | Accepted | 2026-08-24 |
| [0067](0067-a-photo-is-made-to-fit-and-never-costs-its-transaction.md) | A receipt photo is made to fit, and never costs its transaction | Accepted; dropzone-ceiling gap closed by 0171 | 2026-08-25 |
| [0068](0068-a-country-is-stored-on-the-evidence-that-produced-it.md) | A country is stored on the evidence that produced it | Accepted; hand-editing gap closed by 0102, rollup-rate gap by 0148 | 2026-08-26 |
| [0069](0069-one-ladder-decides-what-is-the-same-merchant.md) | One ladder decides what is the same merchant, and it stays a string ladder | Accepted | 2026-08-26 |
| [0070](0070-accessibility-preferences-ride-the-account-and-land-on-the-root.md) | Accessibility preferences ride the account, and land on the root | Accepted | 2026-08-27 |
| [0071](0071-direction-comes-from-the-locale-and-physical-css-is-frozen.md) | Direction comes from the locale, and physical CSS is frozen | Accepted | 2026-08-27 |
| [0072](0072-onboarding-runs-once-and-never-against-a-fallback-profile.md) | Onboarding runs once, and never against a fallback profile | Accepted; re-run door added by 0076 | 2026-08-27 |
| [0073](0073-shortcuts-live-in-the-shell-and-the-palette-reads-the-sidebars-list.md) | Shortcuts live in the shell, and the palette reads the sidebar's list | Accepted; amended by 0149; discoverability and touch-entry gaps closed by 0168 | 2026-08-27 |
| [0074](0074-a-date-the-scan-cannot-vouch-for-lands-on-today.md) | A date the scan cannot vouch for lands on today | Accepted; closes a gap of 0013; amended by 0099; amended by 0100; amended for #374; item-lane gap closed by 0079, absurd-year gap by 0080, invented-date gap by 0100 | 2026-08-28 |
| [0075](0075-a-successful-import-remembers-the-transactions-it-created.md) | A successful import remembers the transactions it created | Accepted; extends 0065; date-filter gap closed by 0081 | 2026-08-28 |
| [0076](0076-the-welcome-replays-on-request-and-a-first-login-speaks-the-browsers-language.md) | The welcome replays on request, and a first login speaks the browser's language | Accepted; reverses a gap of 0072 | 2026-08-28 |
| [0077](0077-merges-deploy-what-they-changed.md) | Merges deploy what they changed | Accepted; closes a gap of 0035; secret-drift gap closed by 0084, index-wait gap closed by 0087 | 2026-08-29 |
| [0078](0078-the-version-is-the-year-the-month-and-a-count.md) | The version is the year, the month, and a count | Accepted | 2026-08-29 |
| [0079](0079-the-multi-photo-lanes-grade-the-dates-they-read.md) | The multi-photo lanes grade the dates they read | Accepted; closes a gap of 0074; invented-date gap closed by 0100, summary-lane gap by 0147 | 2026-08-30 |
| [0080](0080-an-impossible-date-lands-on-today-however-well-it-was-read.md) | An impossible date lands on today, however well it was read | Accepted; closes a gap of 0074; invented-date gap closed by 0100 | 2026-08-30 |
| [0081](0081-the-history-shortcut-clears-the-filters-its-target-must-be-seen-through.md) | The history shortcut clears the filters its target must be seen through | Accepted; closes a gap of 0075 | 2026-08-30 |
| [0082](0082-one-shot-query-params-leave-the-url-once-consumed.md) | One-shot query params leave the URL once consumed | Accepted; wizard source-param gap closed by 0165 | 2026-08-30 |
| [0083](0083-a-destroyed-injector-silences-the-analytics-transport.md) | A destroyed injector silences the analytics transport | Accepted | 2026-08-30 |
| [0084](0084-the-production-config-secret-answers-to-a-committed-digest.md) | The production config secret answers to a committed digest | Accepted; closes a gap of 0077 | 2026-08-31 |
| [0085](0085-the-deploy-keys-rotation-is-an-issue-the-repo-opens-for-itself.md) | The deploy key's rotation is an issue the repo opens for itself | Accepted | 2026-08-31 |
| [0086](0086-the-firebase-tools-major-stays-pinned-by-a-gate-not-a-habit.md) | The firebase-tools major stays pinned by a gate, not a habit | Accepted | 2026-08-31 |
| [0087](0087-the-deploy-is-not-green-until-its-indexes-are-built.md) | The deploy is not green until its indexes are built | Accepted; closes a gap of 0077 | 2026-08-31 |
| [0088](0088-the-smoke-harness-owns-the-noise-it-makes.md) | The smoke harness owns the noise it makes | Accepted; root-cause gap closed by 0089, NG0911 follow-up closed by 0090; unit-sweep claim corrected by 0123; amended by 0187 | 2026-08-31 |
| [0089](0089-the-auth-listener-dies-with-the-injector-that-registered-it.md) | The auth listener dies with the injector that registered it | Accepted; closes a gap of 0088 | 2026-08-31 |
| [0090](0090-a-render-callback-is-registered-only-while-the-view-can-run-it.md) | A render callback is registered only while the view can run it | Accepted; follow-up to 0088 | 2026-08-31 |
| [0091](0091-the-upcoming-card-reads-the-live-schedule-not-the-ledger.md) | The upcoming card reads the live schedule, not the ledger | Accepted; overdue-reach gap closed by 0141, today-rate gap by 0148 | 2026-09-01 |
| [0092](0092-a-reminder-fires-once-and-the-record-of-it-lives-on-the-device.md) | A reminder fires once, and the record of it lives on the device | Accepted; delivery gap closed by 0104 | 2026-09-01 |
| [0093](0093-the-summary-export-names-both-sides-of-the-ledger.md) | The summary export names both sides of the ledger | Accepted; live-conversion gap closed by 0148 | 2026-09-01 |
| [0094](0094-the-receipt-quota-is-recounted-from-the-bucket-it-limits.md) | The receipt quota is recounted from the bucket it limits | Accepted; narrows a gap of 0006 | 2026-09-01 |
| [0095](0095-a-translation-is-a-lens-never-a-write.md) | A translation is a lens, never a write | Accepted; photo-half gap closed by 0129, Translate tab-order gap by 0165 | 2026-09-02 |
| [0096](0096-the-weekly-recap-is-composed-on-open-and-nudged-ahead.md) | The weekly recap is composed on open, and nudged ahead | Accepted; bills-colour gap closed by 0165, nudge-figures gap by 0167 | 2026-09-02 |
| [0097](0097-the-model-update-signal-is-removed-not-wired.md) | The model-update signal is removed, not wired | Accepted; applies 0048 to a signal of 0019 | 2026-09-02 |
| [0098](0098-the-browser-journeys-are-a-driven-protocol-not-a-suite.md) | The browser journeys are a driven protocol, not a suite | Accepted; extended to a second venue by 0155, which takes up its rejected emulator configuration | 2026-09-02 |
| [0099](0099-the-review-step-edits-what-it-shows.md) | The review step edits what it shows | Accepted; amends 0062, 0074; Change-button gap closed by 0165; Latin-stop gap closed by 0187 | 2026-09-04 |
| [0100](0100-a-receipt-dated-before-today-is-a-question-the-reviewer-answers.md) | A receipt dated before today is a question the reviewer answers | Accepted; closes a gap of 0074 that 0079 and 0080 carried; amended by 0187 | 2026-09-04 |
| [0101](0101-a-corrected-row-is-checked-for-duplicates-again.md) | A corrected row is checked for duplicates again | Accepted; extends 0063; corrected for #387; unannounced-verdict gap closed by 0149 | 2026-09-04 |
| [0102](0102-the-review-card-adds-a-tag-and-edits-a-location.md) | The review card adds a tag and edits a location | Accepted; closes a gap of 0068; extends 0099; keeps 0063's ladder; hit-box gap closed by 0110, unannounced-commit gap by 0149 | 2026-09-06 |
| [0103](0103-the-review-step-adds-a-row-and-the-wizard-is-sealed-while-it-writes.md) | The review step adds a row, and the wizard is sealed while it writes | Accepted; extends 0100; amended for #371; removal gap closed by 0108, progress gap by 0114, JSON-door gap by 0113, held-gate and seal gaps by 0149 | 2026-09-06 |
| [0104](0104-a-web-reminder-is-raised-through-the-worker-the-app-already-registers.md) | A web reminder is raised through the worker the app already registers | Accepted; extends 0092; closes a gap of 0092; a second job for 0019's worker; three gaps closed by 0167 | 2026-09-08 |
| [0105](0105-the-cache-size-card-is-removed-and-the-dead-worker-with-it.md) | The cache-size card is removed, and the dead worker with it | Accepted; applies 0048 and 0097; install-surface gap closed by 0112, sync-message gap by 0170 | 2026-09-08 |
| [0106](0106-the-review-step-splits-a-row-and-merges-two.md) | The review step splits a row, and merges two | Accepted; extends 0099 and 0103; excepts 0060; widens 0101; Remove gap closed by 0108; decimal gap closed by 0109; the dead helper it deferred is recorded by 0111; merged-count gap closed by 0116; double-upload gap closed by 0142 | 2026-09-08 |
| [0107](0107-the-review-card-has-one-editing-machine.md) | The review card has one editing machine | Accepted; extends 0099 and 0102; unannounced-removal gap closed by 0149 | 2026-09-10 |
| [0108](0108-the-review-step-removes-a-row.md) | The review step removes a row | Accepted; extends 0103 and 0106; closes a gap of each; amended for #400 and #415; one-press removal narrowed and announcement gap closed by 0149 | 2026-09-10 |
| [0109](0109-a-hand-typed-amount-is-whole-in-its-currency.md) | A hand-typed amount is whole in its currency | Accepted; extends 0099; closes a gap of 0106; the two follow-up gaps closed by 0117 | 2026-09-10 |
| [0110](0110-the-probe-measures-the-card-at-phone-width-and-in-both-directions.md) | The probe measures the card at phone width, and in both directions | Accepted; extends 0010 and 0071; closes a gap of 0102; caret follow-up closed by 0122 | 2026-09-10 |
| [0111](0111-the-position-overlap-pass-is-removed.md) | The position-overlap pass is removed | Accepted; applies 0048; records a helper 0106 deferred; merged-count figure removed by 0116; wasMerged gap closed by 0147, positionInImage gap by 0170 | 2026-09-10 |
| [0112](0112-pwaservice-keeps-only-the-surface-something-calls.md) | PwaService keeps only the surface something calls | Accepted; applies 0048 and 0105; closes a gap of 0105; amended by 0168 and 0170; two gaps closed by 0168, unregistered-worker gap by 0170 | 2026-09-10 |
| [0113](0113-the-wizards-picker-takes-a-backup-and-grades-the-category-it-defaulted.md) | The wizard's picker takes a backup, and grades the category it defaulted | Accepted; applies 0045; extends 0062 and 0074; closes a gap of 0103; stale-id gap closed by 0147, lost-fields gap narrowed by it; unread-warning gap closed by 0170 | 2026-09-11 |
| [0114](0114-the-confirm-step-reads-the-writes-progress-from-the-service.md) | The confirm step reads the write's progress from the service | Accepted; extends 0103; closes a gap of 0103; three gaps closed by 0118; its rule applied to a run's end by 0125 | 2026-09-11 |
| [0115](0115-a-failed-row-is-named-by-its-id.md) | A failed row is named by its id | Accepted; extends 0103; restates a boundary of 0060; deselected-rows gap closed by 0120, row-number gap by 0170 | 2026-09-11 |
| [0116](0116-the-merged-count-has-one-producer.md) | The merged count has one producer | Accepted; applies 0048; closes a gap of 0106; narrows one of 0111; merged-count gaps closed by 0147, deduplication-fields gap by 0170 | 2026-09-11 |
| [0117](0117-every-doors-figure-is-whole-in-its-currency.md) | Every door's figure is whole in its currency | Accepted; extends 0109; closes two gaps of 0109; bulk-switch gap closed by 0121, offline-drain gap by 0142 | 2026-09-11 |
| [0118](0118-the-processing-step-names-its-step-and-the-write-owns-its-signals.md) | The processing step names its step, and the write owns its signals | Accepted; extends 0114; closes three gaps of 0114 and one of 0045; first gap closed by 0124, second by 0126, fourth by 0125, third still open | 2026-09-11 |
| [0119](0119-a-batchs-totals-are-per-currency.md) | A batch's totals are per currency | Accepted; extends 0117 and 0059 | 2026-09-11 |
| [0120](0120-a-partial-import-keeps-every-row-it-did-not-write.md) | A partial import keeps every row it did not write | Accepted; extends 0115; closes a gap of 0115; failed-row gaps closed by 0149 | 2026-09-11 |
| [0121](0121-a-bulk-currency-switch-says-how-many-rows-it-blanked.md) | A bulk currency switch says how many rows it blanked | Accepted; extends 0117; closes a gap of 0117; amends 0108; unannounced-edit gap closed by 0149 | 2026-09-11 |
| [0122](0122-the-chips-caret-trails-the-name-and-drops-at-phone-width.md) | The chip's caret trails the name, and drops at phone width | Accepted; extends 0010 and 0110; closes a note of 0110; unused-module gap closed by 0128 | 2026-09-11 |
| [0123](0123-the-unit-sweep-is-silent-on-a-normal-path.md) | The unit sweep is silent on a normal path | Accepted; corrects 0088; applies 0037; console-gate gap closed by 0145 | 2026-09-11 |
| [0124](0124-the-camera-door-names-its-step-and-a-status-nobody-could-see-is-deleted.md) | The camera door names its step, and a status nobody could see is deleted | Accepted; applies 0036 and 0048; closes a gap of 0118; unreferenced-key gap closed by 0170 | 2026-09-12 |
| [0125](0125-a-run-that-has-ended-owns-no-bar.md) | A run that has ended owns no bar | Accepted; applies 0114 and 0048; closes a gap of 0118; removes a field of 0065 | 2026-09-12 |
| [0126](0126-a-step-no-door-can-paint-comes-off-the-type.md) | A step no door can paint comes off the type | Accepted; closes a gap of 0118; rests on another | 2026-09-12 |
| [0127](0127-a-figure-the-app-cannot-vouch-for-says-so.md) | A figure the app cannot vouch for says so | Accepted; applies 0037; closes a gap of 0037; extends 0119; retry and line-time gaps closed by 0148 | 2026-09-12 |
| [0128](0128-a-material-module-a-template-never-uses-fails-the-build.md) | A Material module a template never uses fails the build | Accepted; closes a gap of 0122; amended by 0182 | 2026-09-12 |
| [0129](0129-a-receipt-photo-is-read-through-a-lens-and-the-image-is-the-original.md) | A receipt photo is read through a lens, and the image is the original | Accepted; applies 0095; closes the last gap of 0095 | 2026-09-13 |
| [0130](0130-biometry-unlocks-the-app-and-the-pin-is-still-the-credential.md) | Biometry unlocks the app, and the PIN is still the credential | Accepted; applies 0040; first record of the app lock | 2026-09-13 |
| [0131](0131-a-rung-a-boot-cannot-reach-is-reached-by-re-entering-the-ladder.md) | A rung a boot cannot reach is reached by re-entering the ladder | Accepted; extends 0127; a rejection of 0127 stands; Gemini-log gap corrected by 0134 | 2026-09-13 |
| [0132](0132-the-dashboard-is-arranged-by-the-account-and-a-hidden-card-composes-nothing.md) | The dashboard is arranged by the account, and a hidden card composes nothing | Accepted; amended by 0166, which closes three of its gaps; amended by 0183 | 2026-09-16 |
| [0133](0133-the-home-screen-widget-shows-the-dashboards-last-this-month-paint-and-nothing-a-lock-hides.md) | The home-screen widget shows the dashboard's last this-month paint, and nothing a lock hides | Accepted; Lock Screen, deep-link and gallery-name gaps closed by 0183; amended by 0183 and 0184 | 2026-09-16 |
| [0134](0134-an-emulator-run-carries-no-provider-key.md) | An emulator run carries no provider key | Accepted; corrects a gap of 0131 | 2026-09-16 |
| [0135](0135-a-purchase-split-across-categories-is-stored-as-sibling-rows-sharing-a-group.md) | A purchase split across categories is stored as sibling rows sharing a group | Accepted | 2026-09-17 |
| [0136](0136-the-shell-paints-the-status-bar-band-and-the-header-may-leave.md) | The shell paints the status-bar band, and the header may leave | Accepted | 2026-09-17 |
| [0137](0137-a-closed-month-is-generated-only-against-a-loaded-profile-and-the-servers-own-list.md) | A closed month is generated only against a loaded profile and the server's own list | Accepted | 2026-09-17 |
| [0138](0138-a-plugin-call-nothing-implements-is-the-developers-failure-not-the-users.md) | A plugin call nothing implements is the developer's failure, not the user's | Accepted | 2026-09-17 |
| [0139](0139-a-transaction-read-acted-on-once-names-its-source-and-a-listeners-first-value-is-banned.md) | A transaction read acted on once names its source, and a listener's first value is banned | Accepted; applies 0034; extends 0137 | 2026-09-18 |
| [0140](0140-the-tab-strips-scroll-natively-and-a-layout-holds-at-the-scale-and-the-width-that-broke-it.md) | The tab strips scroll natively, and a layout holds at the scale and the width that broke it | Accepted; extends 0010 and 0012; Tailwind-truncate and self-test gaps closed by 0182; page-scrolling reveal gap closed by 0187 | 2026-09-18 |
| [0141](0141-a-recurring-rule-in-a-bad-state-is-repaired-where-its-data-allows-and-refused-where-it-does-not.md) | A recurring rule in a bad state is repaired where its data allows and refused where it does not | Accepted; extends 0014 and closes five of its gaps; revisits 0091 and closes its last gap; copy gap closed by 0178 | 2026-09-20 |
| [0142](0142-a-queued-receipt-lands-whole-or-says-what-it-dropped.md) | A queued receipt lands whole or says what it dropped | Accepted; extends 0015 and 0059; closes gaps of 0060, 0106 and 0117; narrows gaps of 0015 and 0052; id shape superseded by 0173 | 2026-09-20 |
| [0143](0143-the-backup-carries-what-erasure-takes-except-what-it-must-not.md) | The backup carries what erasure takes, except what it must not | Accepted; extends 0018 and 0029; amends 0031 and closes a gap of it; applies 0034 | 2026-09-21 |
| [0144](0144-a-blanked-template-is-paired-with-a-describe-that-renders-it.md) | A blanked template is paired with a describe that renders it | Accepted; states a convention 0128 named as a limitation | 2026-09-21 |
| [0145](0145-a-class-found-by-reading-becomes-a-gate.md) | A class found by reading becomes a gate | Accepted; extends 0032 and closes a gap of it; closes gaps of 0058 and 0123; closes three gaps of accessibility.md; frozen-findings gap closed by 0151; amended by 0182 | 2026-09-21 |
| [0146](0146-an-icon-that-carries-a-label-is-not-hidden-and-a-category-id-is-never-empty.md) | An icon that carries a label is not hidden, and a stored category id is never empty | Accepted | 2026-09-21 |
| [0147](0147-a-row-is-graded-by-what-its-door-can-vouch-for.md) | A row is graded by what its door can vouch for | Accepted; closes gaps of 0045, 0046, 0049, 0053, 0079, 0111, 0113 and 0116; narrows gaps of 0013, 0063 and 0113; amended by 0162, 0185, 0186 and 0189; model-figure gap narrowed by 0186 | 2026-09-24 |
| [0148](0148-every-figure-names-its-rate.md) | Every figure names its rate | Accepted; extends 0093; closes gaps of 0037, 0042, 0068, 0091, 0093 and 0127 | 2026-09-24 |
| [0149](0149-the-review-step-says-what-it-changed.md) | The review step says what it changed | Accepted; amends 0073; narrows 0108's decision; closes gaps of 0062, 0101, 0102, 0103, 0107, 0108, 0120 and 0121; narrows a gap of 0062 | 2026-09-24 |
| [0150](0150-the-csv-reads-back-what-it-writes.md) | The CSV reads back what it writes | Accepted; closes the non-round-trip of 0011; closes gaps of 0045 and 0059 | 2026-09-24 |
| [0151](0151-the-frozen-accessibility-findings-are-fixed-and-the-freezes-stay-empty.md) | The frozen accessibility findings are fixed, and the freezes stay empty | Accepted; closes a gap of 0145; closes two gaps of accessibility.md; error-colour gap closed by 0164, three more by 0169 | 2026-09-24 |
| [0152](0152-a-household-is-a-membership-and-a-member-reads-the-others-records-without-owning-them.md) | A household is a membership, and a member reads the others' records without owning them | Accepted; extends 0018, 0029 and 0143; records 0018's "no Cloud Functions" as history; peer reads superseded by 0157; receipt-link gap closed by 0157; pointer and one-household rule superseded by 0158 | 2026-09-26 |
| [0153](0153-an-invite-is-an-owners-callable-lookup-by-email-capped-and-its-answers-are-plain.md) | An invite is an owner's callable lookup by email, capped, and its answers are plain | Accepted; extends 0047; amended by 0158 | 2026-09-26 |
| [0154](0154-the-household-view-is-a-read-only-aggregate-on-its-own-page-and-the-road-to-shared-writes-is-written-down.md) | The household view is a read-only aggregate on its own page, and the road to shared writes is written down | Accepted; applies 0009; read-only aggregate superseded by 0157; road amended by 0157; road step 3 and stale-spent display superseded by 0160; uncaptioned-rate gap closed by 0160; its rejection of merging on the server narrowly revisited by 0161 | 2026-09-26 |
| [0155](0155-journeys-that-need-two-accounts-run-against-the-emulators.md) | Journeys that need two accounts run against the emulators | Accepted; extends 0098; revisits its rejected emulator configuration; answers ui-audit/tools/README.md | 2026-09-26 |
| [0156](0156-a-dissolve-that-finds-its-household-already-gone-finishes-instead-of-failing.md) | A dissolve that finds its household already gone finishes instead of failing | Accepted; extends 0152; create and accept gaps closed by 0158; amended by 0181 | 2026-09-26 |
| [0157](0157-a-transaction-is-private-until-its-owner-shares-it-and-a-household-sees-a-faithful-copy.md) | A transaction is private until its owner shares it, and a household sees a faithful copy | Accepted; supersedes 0152's peer reads and 0154's read-only aggregate; amends 0154's road; closes 0152's receipt-link gap; amended by 0173; copy-id gap narrowed by 0173 | 2026-09-28 |
| [0158](0158-an-account-holds-up-to-ten-memberships-each-named-by-an-index-it-owns.md) | An account holds up to ten memberships, each named by an index it owns | Accepted; supersedes 0152's pointer and one-household rule; amends 0153; closes the create and accept gaps of 0156; extends 0018 | 2026-09-28 |
| [0159](0159-a-copy-follows-its-row-in-a-commit-of-its-own-and-a-sweep-repairs-what-the-follow-ups-miss.md) | A copy follows its row in a commit of its own, and a sweep repairs what the follow-ups miss | Accepted; extends 0157; keeps 0027's offline promise; applies 0009 and 0156 | 2026-09-28 |
| [0160](0160-a-households-budgets-and-goals-are-its-own-counted-from-shared-copies-and-members-contributions.md) | A household's budgets and goals are its own, counted from shared copies and members' contributions | Accepted; supersedes 0154's road step 3 and stale-spent display; closes 0154's uncaptioned-rate gap; applies 0009, 0026 and 0148; extends 0018 | 2026-09-28 |
| [0161](0161-a-deleted-membership-or-household-is-swept-by-server-triggers-as-a-backstop.md) | A deleted membership or household is swept by server triggers, as a backstop | Accepted; narrowly revisits 0154's rejection of merging on the server; keeps 0155's smoke decision | 2026-09-28 |
| [0162](0162-a-refund-read-on-the-device-is-filed-as-income-and-the-review-asks-about-it.md) | A refund read on the device is filed as income, and the review asks about it | Accepted; amends 0147; applies 0008, 0146 and 0149; amended by 0185 and 0186; cloud-prompt, purchase-over-another-total, second-flip, type-grade, toggle-shift and one-side-merge gaps closed by 0185; drain and misses gaps narrowed by 0185 | 2026-10-02 |
| [0163](0163-a-page-reloads-on-an-account-change-it-did-not-start-and-the-web-keeps-the-session-in-local-storage.md) | A page reloads on an account change it did not start, and the web keeps the session in local storage | Accepted; amends 0009 and 0052; leaves 0089 standing | 2026-10-02 |
| [0164](0164-colours-come-from-theme-tokens-and-a-gate-keeps-them-there.md) | Colours come from theme tokens, and a gate keeps them there | Accepted; applies 0145; closes a gap of 0151 and one of accessibility.md | 2026-10-08 |
| [0165](0165-the-period-pickers-are-bounded-unavailable-totals-offer-retry-and-three-smaller-papercuts-close.md) | The period pickers are bounded, unavailable totals offer Retry, and three smaller papercuts close | Accepted; closes gaps of 0054, 0055, 0061, 0082, 0095, 0096 and 0099, and a gap of accessibility.md; share-flag gap closed by 0186 | 2026-10-08 |
| [0166](0166-a-hidden-card-closes-what-nothing-else-reads-the-layout-stores-only-what-changed-and-each-card-has-a-menu.md) | A hidden card closes what nothing else reads, the layout stores only what changed, and each card has a menu | Accepted; closes gaps of 0132; amends 0132; listener gap closed by 0183; amended by 0183 | 2026-10-08 |
| [0167](0167-a-notification-carries-its-route-and-a-tap-lands-on-it-and-the-recap-nudge-needs-a-week-with-news.md) | A notification carries its route and a tap lands on it, and the recap nudge needs a week with news | Accepted; closes gaps of 0096 and 0104; amended by 0183; mounted-budgets-tab gap closed by 0191 | 2026-10-08 |
| [0168](0168-the-palette-lists-the-shortcuts-and-the-header-opens-it-and-about-offers-to-install-the-app.md) | The palette lists the shortcuts and the header opens it, and About offers to install the app | Accepted; closes gaps of 0073 and 0112; amends 0112 | 2026-10-08 |
| [0169](0169-a-categorys-colour-is-drawn-through-the-chip-or-a-pipe-that-knows-its-surface-and-the-axe-pass-sweeps-both-themes-below-the-fold.md) | A category's colour is drawn through the chip or a pipe that knows its surface, and the axe pass sweeps both themes below the fold | Accepted; closes three gaps of 0151 and two of accessibility.md | 2026-10-08 |
| [0170](0170-the-animations-runtime-the-unregistered-worker-and-nine-dead-items-come-out.md) | The animations runtime, the unregistered worker and nine dead items come out | Accepted; applies 0048; amends 0112; closes gaps of 0009, 0036, 0045, 0051, 0059, 0105, 0111, 0112, 0113, 0115, 0116 and 0124; corrects a gap of 0023; amended by 0175; whole-import gap closed by 0175 | 2026-10-10 |
| [0171](0171-second-copies-fold-into-one-copy-of-each-helper.md) | Second copies fold into one copy of each helper | Accepted; closes gaps of 0015, 0025, 0032, 0058, 0061, 0065 and 0067; remaining-folds gap closed by 0176 | 2026-10-10 |
| [0172](0172-a-closure-is-named-on-both-rows-and-the-adr-index-is-checked-against-the-records.md) | A closure is named on both rows, and the ADR index is checked against the records | Accepted; applies 0145 | 2026-10-10 |
| [0173](0173-a-new-rows-id-is-an-opaque-digest-and-names-neither-its-rule-nor-its-scan.md) | A new row's id is an opaque digest, and names neither its rule nor its scan | Accepted; amends 0157 and narrows a gap of 0157; supersedes the id shapes of 0006, 0014, 0015 and 0142; amended by 0174; cannot-advance gap closed by 0174; linkability gap narrowed by 0174 | 2026-10-10 |
| [0174](0174-a-postings-digest-carries-a-salt-only-its-rule-holds-and-the-drain-reads-once.md) | A posting's digest carries a salt only its rule holds, and the drain reads once | Accepted; amends 0173; closes a gap of 0014 and a gap of 0173; narrows a gap of 0173; out-of-range gap narrowed by 0178 | 2026-10-11 |
| [0175](0175-a-whole-import-failure-reads-in-the-readers-language-and-a-drain-with-no-provider-says-so.md) | A whole-import failure reads in the reader's language, and a drain with no provider says so | Accepted; applies 0036; amends 0065 and 0170; closes a gap of 0170; toast gap closed by 0178; amended by 0178; key-read gap narrowed by 0180 | 2026-10-11 |
| [0176](0176-every-category-list-breaks-a-tie-by-id-over-cent-rounded-totals.md) | Every category list breaks a tie by id over cent-rounded totals | Accepted; closes a gap of 0171; catalog gap narrowed by 0178 | 2026-10-11 |
| [0177](0177-the-catalog-dates-its-vendors-and-adds-only-what-is-no-worse-than-the-default.md) | The catalog dates its vendors, and adds only what is no worse than the default | Accepted; amends 0041 and 0043 | 2026-10-12 |
| [0178](0178-a-schedule-is-held-to-its-ranges-and-a-refusal-says-what-was-written.md) | A schedule is held to its ranges, and a refusal says what was written | Accepted; amends 0175; closes a gap of 0141 and a gap of 0175; narrows gaps of 0174 and 0176; key-save, undefined-option and English-fallback gaps closed by 0180; key-read gap narrowed by 0180; amended by 0180 | 2026-10-12 |
| [0179](0179-a-provider-arm-applies-only-if-nothing-superseded-it.md) | A provider arm applies only if nothing superseded it | Accepted; extends 0052 | 2026-10-19 |
| [0180](0180-a-saved-key-joins-the-wait-and-a-reader-sees-their-own-language.md) | A saved key joins the wait, and a reader sees their own language | Accepted; amends 0178; extends 0177; closes three gaps of 0178; narrows gaps of 0175 and 0178; datepicker and 'User' gaps closed by 0182 | 2026-10-19 |
| [0181](0181-a-refused-commit-on-the-emulator-wakes-nobody-and-the-smoke-runs-keep-its-waiters-awake.md) | A refused commit on the emulator wakes nobody, and the smoke runs keep its waiters awake | Accepted; amends 0156 | 2026-10-17 |
| [0182](0182-a-control-reads-in-the-accounts-language-and-date-format-and-nothing-re-provides-materials-adapter-or-words.md) | A control reads in the account's language and date format, and nothing re-provides Material's adapter or words | Accepted; amends 0058, 0128 and 0145; applies 0055; extends 0138; closes two gaps of 0180 and two gaps of 0140; amended by 0191; filter-date, sort-collation, reminder-language and sort-description gaps closed by 0191; open-calendar gap narrowed by 0191 | 2026-10-22 |
| [0183](0183-the-widget-reaches-the-lock-screen-opens-the-dashboard-names-itself-in-the-devices-language-and-follows-the-accounts-language-currency-and-hidden-cards.md) | The widget reaches the Lock Screen, opens the dashboard, names itself in the device's language, and follows the account's language, currency and hidden cards | Accepted; closes gaps of 0133 and 0166; amends 0132, 0133, 0166 and 0167 | 2026-10-22 |
| [0184](0184-the-lock-fails-closed-while-the-profile-is-unknown.md) | The lock fails closed while the profile is unknown | Accepted; amends 0133 | 2026-10-23 |
| [0185](0185-a-refund-is-asked-about-at-every-door-and-a-category-follows-its-rows-side-there-and-back.md) | A refund is asked about at every door, and a category follows its row's side there and back | Accepted; amends 0147 and 0162; closes six gaps of 0162 and narrows two; applies 0008, 0139, 0145, 0146, 0149 and 0171; parser-reading gap closed by 0186; amended by 0191 | 2026-10-27 |
| [0186](0186-a-date-stops-at-a-currency-sign-and-a-line-break-a-total-read-past-an-aside-or-under-a-count-is-flagged-and-a-shared-file-lands-in-the-upload-area.md) | A date stops at a currency sign and a line break, a total read past an aside or under a count is flagged, and a shared file lands in the upload area | Accepted; closes a gap of 0185 and one of 0165; narrows a gap of 0147; amends 0013, 0147 and 0162; applies 0008, 0019, 0036, 0045, 0113, 0123, 0144, 0145 and 0171; amended by 0187, 0188 and 0189; per-item-name, toggle, Sign-out, sentence-stop, unswept-step, mixed-pick and resting-fade gaps closed by 0187, and the fade half of the no-gate gap; no-pair cash and round-change gaps closed by 0188; negative-figure, bare-total and spaced-sign gaps narrowed by 0188; refund-aside, date-led-total, year-first-date, payment-line-direction, whole-price-date and glued-date gaps closed by 0189; unmarked-total, wrapped-date, price-run and code-only gaps narrowed by 0189; cloud-flag percentage and category-chip percentage gaps closed by 0190 | 2026-10-31 |
| [0187](0187-repeated-controls-name-their-item-the-upload-area-has-one-button-and-numbers-photos-among-photos-resting-text-is-a-token-sentences-end-in-the-readers-stop-and-a-spec-that-expects-nothing-fails.md) | Repeated controls name their item, the upload area has one button and numbers photos among photos, resting text is a token, sentences end in the reader's stop, and a spec that expects nothing fails | Accepted; closes seven gaps of 0186, one of 0099 and one of 0140; amends 0088, 0100 and 0186; applies 0008, 0036, 0123, 0144, 0145, 0151 and 0171; amended by 0193, 0195 and 0200; per-item visible-text, plain-button-name and unnamed-switch gaps closed by 0192; drag-slide and unscored-chip gaps closed by 0193; expectPainted-copies, whole-card, below-body-sweep and heading-order gaps closed by 0194; focus-helper gap narrowed by 0194; url-mask, test-init, lone-date-run and Tailwind-specs gaps closed by 0195; sibling-key, Split/Merge, filter-box, icon-focus and dashboard-read gaps closed by 0196; menu-focus gap narrowed by 0196; sixth-rule blind-spot gap closed by 0199; Browse-pick, tap-remove and file-input-gate gaps closed by 0200 | 2026-11-05 |
| [0188](0188-a-total-is-read-by-where-its-figures-are-printed-under-a-discount-past-round-cash-and-beside-an-unmarked-change-and-the-parser-is-measured-by-a-harness-that-is-kept.md) | A total is read by where its figures are printed: under a discount, past round cash and beside an unmarked change, and the parser is measured by a harness that is kept | Accepted; closes two gaps of 0186; narrows three gaps of 0186; amends 0013 and 0186; applies 0008 and 0145; amended by 0189 | 2026-11-14 |
| [0189](0189-a-price-is-no-part-of-a-date-a-total-with-no-currency-mark-is-read-on-a-sum-a-reading-past-an-aside-asks-its-type-and-a-receipt-that-prints-a-code-and-no-sign-disputes-the-model.md) | A price is no part of a date, a total with no currency mark is read on a sum, a reading past an aside asks its type, and a receipt that prints a code and no sign disputes the model | Accepted; closes six gaps of 0186; narrows four gaps of 0186; amends 0147, 0186 and 0188; applies 0008 and 0145 | 2026-11-15 |
| [0190](0190-a-review-sentence-names-where-its-grade-came-from-and-quotes-a-percentage-only-where-a-model-reported-one.md) | A review sentence names where its grade came from, and quotes a percentage only where a model reported one | Accepted; closes two gaps of 0186; applies 0045, 0171 and 0187 | 2026-11-17 |
| [0191](0191-sorts-reminders-the-filter-dates-and-an-open-calendar-follow-the-readers-language-the-taxonomy-declares-only-what-is-sent-and-the-budgets-page-follows-its-tab-while-open.md) | Sorts, reminders, the filter dates and an open calendar follow the reader's language, the taxonomy declares only what is sent, and the budgets page follows its tab while open | Accepted; closes four gaps of 0182 and a gap of 0167; narrows a gap of 0182; amends 0182 and 0185; applies 0082 and 0145 | 2026-11-17 |
| [0192](0192-a-control-repeated-per-item-names-its-item-in-its-own-text-too-a-button-is-named-in-every-branch-and-an-unlabelled-switch-fails-the-axe-pass.md) | A control repeated per item names its item in its own text too, a button is named in every branch, and an unlabelled switch fails the axe pass | Accepted; closes three gaps of 0187; describedby-exemption, constant-describedby, one-interpolation, label-in-name, sixth-rule blind-spot, grouped-case, null-label, switch-name and thumbnail-key gaps closed by 0199; cannot-read gap narrowed by 0199; slot and no-default gaps restated as rules by 0199; 320px review-card and location-chip-target gaps closed by 0200 | 2026-11-19 |
| [0193](0193-a-row-that-is-no-photo-is-no-drag-item-the-receipt-or-statement-chips-are-measured-and-the-upload-area-shows-where-a-photo-will-land.md) | A row that is no photo is no drag item, the receipt-or-statement chips are measured, and the upload area shows where a photo will land | Accepted; closes two gaps of 0187; amends 0187; applies 0171; amended by 0200; overlap, lifted-badge, device-drag, hover-fill, lift-read, chip-axe, focused-chip and 0187-remainder gaps closed by 0200; iOS 15 name-column gap's premise corrected by 0200 | 2026-11-19 |
| [0194](0194-one-painted-contrast-helper-and-one-focus-hand-off-a-card-is-scored-part-by-part-and-no-page-skips-a-heading-level.md) | One painted-contrast helper and one focus hand-off, a card is scored part by part, and no page skips a heading level | Accepted; closes four gaps of 0187; narrows a gap of 0187; applies 0145, 0151 and 0171 | 2026-11-19 |
| [0195](0195-a-gate-holds-the-test-main-to-the-builders-init-specs-stay-out-of-the-stylesheet-a-lone-date-run-is-silent-and-the-opacity-gate-reads-a-url-in-a-comment-as-a-comment.md) | A gate holds the test main to the builder's init, specs stay out of the stylesheet, a lone date run is silent, and the opacity gate reads a url in a comment as a comment | Accepted; closes four gaps of 0187; amends 0187; applies 0123 and 0145; keeps 0164's role aliases | 2026-11-19 |
| [0196](0196-sibling-controls-say-what-they-act-on-a-name-holds-its-shown-words-a-focused-button-shows-an-indicator-inside-it-focus-stays-in-the-list-after-a-delete-and-a-failed-dashboard-read-is-quiet.md) | Sibling controls say what they act on, a name holds its shown words, a focused button shows an indicator inside it, focus stays in the list after a delete, and a failed dashboard read is quiet | Accepted; closes five gaps of 0187; narrows a gap of 0187; applies 0007; text-sibling, one-template, label-in-name and smoke-calendar gaps closed by 0199; ninth- and tenth-rule blind-spot gaps narrowed by 0199 | 2026-11-19 |
| [0197](0197-a-deleted-transaction-can-be-brought-back-for-ten-seconds-because-the-delete-waits.md) | A deleted transaction can be brought back for ten seconds, because the delete waits | Accepted; keeps 0017's confirm | 2026-11-19 |
| [0198](0198-code-carries-no-comments-but-jsdoc-and-tool-directives-and-a-gate-holds-it.md) | Code carries no comments but JSDoc and tool directives, and a gate holds it | Accepted; applies 0145; keeps 0071's and 0164's markers | 2026-11-27 |
| [0199](0199-names-say-their-item-and-what-they-act-on-across-a-page-and-hold-the-words-their-controls-show-in-each-language-by-a-gate.md) | Names say their item and what they act on across a page, and hold the words their controls show in each language, by a gate | Accepted; closes nine gaps of 0192, four of 0196 and one of 0187; narrows a gap of 0192 and two of 0196; restates two of 0192's as rules | 2026-11-27 |
| [0200](0200-on-a-phone-the-review-card-gives-its-rows-the-cards-width-photos-stand-together-above-other-files-and-the-upload-area-hands-focus-on-only-when-it-held-focus.md) | On a phone the review card gives its rows the card's width, photos stand together above other files, and the upload area hands focus on only when it held focus | Accepted; closes three gaps of 0187, two of 0192 and eight of 0193; amends 0187 and 0193; corrects 0193's iOS 15 premise | 2026-11-27 |

## What belongs here

A decision with a real alternative and a real cost. If there was only one
sensible option, there is nothing to record.

Reference material — what a feature does, how to configure it, what the
parameters mean — belongs in a document beside this folder (`../insights.md`,
`../analytics.md`) and is written for someone using the feature. An ADR is
written for someone who is about to change it and needs to know what the last
person already considered.

The two often come in pairs: the doc says what the system does, the ADR says
why it does that and what was rejected.

## Format

One file per decision, `NNNN-kebab-case-title.md`, numbered in the order they
were accepted. Numbers are never reused and files are never deleted — a
decision that no longer holds gets its status changed and a pointer to the
record that replaced it, because the fact that it was once decided the other
way is itself the useful part.

Open with a heading, then a status line:

```markdown
# 7. Short statement of the decision

**Status:** Accepted, implemented · **Date:** 2026-07-27 · **Issues:** #123
```

Status is one of **Proposed**, **Accepted**, `Superseded by NNNN` (linked), or
**Deprecated**. Add `, implemented` to an accepted decision once the code
matches it — the gap between deciding and shipping is worth being able to see.

Then **Context** (the forces, the problem, what made this hard) and
**Decision** (what was chosen, and what was rejected and why). After that,
whatever the decision actually produced: *Consequences*, *Departures from the
issues*, *Things that only became apparent while building*, *Known gaps*. Those
last three are usually the most valuable part and should not be flattened into
a generic consequences list to satisfy a template.

Write what was true at the time. An ADR is not maintained as the code changes;
if the decision is revisited, that is a new record.

A record's status in the index also says what later records did to it. When
a record closes a Known gap of an earlier one, both rows say so. The closer's
status names the record whose gap it closed (`closes a gap of 0006`). The
closed record's status names its closer (`concurrent-edit gap closed by
0007`). The older row is the one that needs the pointer, because its record
still describes the gap as open. A gap made smaller but not closed is
written the same way, with *narrows* (`narrows a gap of 0006`,
`quota gap narrowed by 0094`).

`npm run adr-index:check`
([0172](0172-a-closure-is-named-on-both-rows-and-the-adr-index-is-checked-against-the-records.md)),
which runs in CI, holds the rows to the records. It reads every clause in a
record's header that closes a gap, and every `Closed by NNNN` note in its
body. It fails when either row leaves the other out. It reads only those two
phrasings, so a closure written any other way is kept on both rows by hand.
It skips code, so a record that quotes a closure as an example puts the
quote in a code span.
