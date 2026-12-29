# Analytics (GA4)

The app reports anonymous usage statistics to a Google Analytics 4 property so
there is some evidence behind decisions about what to build next: which screens
people actually open, which of the three ways to add a transaction they use,
whether the reports get looked at, and whether the AI features are worth their
maintenance and token cost.

It is not used for per-user reporting, advertising, remarketing or audience
building, and there is no way to identify an individual account from what is
sent.

The reasoning behind how this is built — and what was rejected — is in
[ADR/0003](ADR/0003-analytics-consent-and-taxonomy.md); the taxonomy's format,
a typed object the compiler holds each value to rather than JSON, is
[ADR 0206](ADR/0206-a-categorizers-answer-names-the-ai-an-edit-takes-its-doubt-with-it-a-reminder-pending-this-morning-follows-the-language-the-taxonomy-is-typed-and-the-single-key-shortcuts-can-be-turned-off.md)'s.

## Consent

Usage statistics are **part of the free plan and always on there**. Turning them
off is a premium entitlement.

| Tier | Collection | The setting |
|---|---|---|
| Free (no subscription record) | Always on | Shown on, disabled, with the reason |
| Premium | The stored preference, absent meaning off | Interactive |
| Signed out, in the app | Never | Not reachable |
| The introduction at `/welcome/`, which has no account | On, in the background, unless the browser sends an opt-out signal | None, and no notice on the page ([The introduction](#the-introduction)) |

`enableUsageAnalytics` on the Firestore user document holds the premium choice.
On the free tier it is **not read at all**, so a `false` left behind by a lapsed
premium account does not disable collection. Signed out is off regardless: no
account means nothing to attribute to a tier, which is what keeps the app silent
between start-up and the user document arriving.

Changing the preference takes effect immediately; there is no reload. The
setting and `AnalyticsService` read the same signal, so the control cannot
disagree with what is actually happening.

The tier is the operator's field. It is written in the Firebase console or
through the Admin SDK, and `firestore.rules` refuses an account's own write
of `subscription` on a create and on an update, so the opt-out cannot be
self-granted
([ADR 0291](ADR/0291-the-receipt-quota-trusts-nothing-an-account-can-write-or-withhold.md),
[receipt-quota.md](receipt-quota.md#how-the-limit-is-resolved)). Until that
record the entitlement was held by the page alone. A page reads its profile
once, at sign-in, so a tier the operator writes reaches an open page at its
next load ([e2e.md](e2e.md) journeys 215 and 226).

**Regional caveat, unresolved.** Analytics storage needs freely-given consent
under GDPR and ePrivacy. Collection that is a condition of the free plan is the
"consent or pay" model, which the EDPB accepts only where the paid alternative
genuinely exists and is reasonably priced. Premium is not implemented yet, so
today there is no alternative to point an EU or UK user at. Making the free tier
opt-in for those regions — or shipping premium — is what closes this, and until
one of them happens the exposure is real. See
[ADR/0004](ADR/0004-tier-gated-analytics.md).

## The introduction

The page a signed-out visitor is shown ([landing.md](landing.md)) is
measured by its own small script, `landing/analytics.js`, not by
`AnalyticsService`: it is a static page with no account and no Angular.
The decision, and the regional exposure it accepts, is
[ADR 0305](ADR/0305-the-introduction-is-measured-in-the-background-and-a-browser-that-opts-out-is-counted-apart.md).

- **What is sent.** Google's tag is appended after the page has loaded,
  with `ad_storage`, `ad_user_data` and `ad_personalization` denied and
  Google signals and ad personalisation off, as in the app. The page view
  carries the page's origin and path and the `utm_` parameters of its
  query, nothing else of it. A press of a sign-in link sends the event
  `landing_cta`, with `placement` (one of `header`, `hero`, `closing`) and
  `lang` (one of `en`, `ja`, `tc`).
- **What is not in the taxonomy.** `landing_cta` is the page's event and
  is not declared in `analytics-events.ts`, which is the app's; the lists
  it sends from are in the script and held by `landing-analytics.spec.ts`.
- **A browser that opts out.** With Global Privacy Control on, or Do Not
  Track set, no tag is loaded and nothing goes to Google. One request
  raises the day's count for the page's language in the Firestore
  collection `landingTally`, once per tab, with no cookie, identifier or
  referrer. The document is named for the UTC day, as `2026-12-28`
  without leading zeros, and holds `en`, `ja` and `tc`. No client can read
  it; read it in the Firebase console. It is a rough count: a script can
  inflate it.
- **Following a visitor into the app.** The page and the app share an
  origin and a property, so the session that read the introduction is the
  session that signs in. A new account is the app's `sign_up` event
  ([Event registry](#event-registry)). A funnel from the page's view
  through `landing_cta` to `sign_up` is built in the console.
- **Console entries.** `placement` and `lang` are event-scoped custom
  dimensions to add by hand, and `sign_up` is to be marked a key event.
  Neither is checked by `analytics:check`, which reads the app's taxonomy.

## Privacy: what leaves the device

Nothing is sent while collection is off — a signed-out session, or a premium
account that has not opted in. In that state the SDK is never initialised: no
gtag script, no cookie, no request to `google-analytics.com`. Not a suppressed
request — no request. That is why the SDK is created lazily rather than created
and then disabled; disabling afterwards would already have loaded the tag and
sent a page view.

On the free tier collection begins as soon as the user document resolves.

What is sent: the event name, the parameter names in the registry below, and
for each of those parameters one value from the fixed list declared beside it
in [`analytics-events.ts`](../src/app/core/config/analytics-events.ts).
`AnalyticsService` drops any event carrying a parameter it does not recognise
or a value outside the list, rather than trimming and sending the rest, so a
call site cannot widen the payload by accident. Screen views additionally carry
the route path (`transactions`, `import/file`), and on the web the route's
English page title (`Budgets`, `Smart Import`); the iOS app's native transport
sends no page fields.

**Never sent**: amounts, currencies, merchant or payee names, category names,
budget names, descriptions, notes, tag names, place names, coordinates, dates,
transaction or budget ids,
filenames, receipt images, search text, AI prompts or AI output, email
addresses, display names, or the Firebase user id. There is no `setUserId`
call and no `UserTrackingService`. Google signals and ads personalisation are
off on the property and denied again in the tag's consent defaults.

`page_location` is overwritten with the origin and path only, and a route
parameter naming a record (`/household/{hid}`) is written as its template
(`pageFields` in `analytics.config.ts`). gtag attaches the full URL to every
hit on its own, and that is a channel no parameter allowlist covers. The
events the app logs carry `pageFields()` merged in. The hits gtag logs by
itself (`session_start`, `user_engagement`) never pass through the app, so
the web transport also hands the same fields to gtag's `set` command
(`setDefaultEventParameters`): once just before the Analytics instance is
first read, which is after consent, and again before every screen view.
Those hits therefore carry the template too, never `document.location`.
Because the override is only as good as the pattern that writes it, the
matching invariant is: **no route or query parameter may ever carry
user-entered text**.

Counts are the point; contents are not. `transaction_add` says an expense was
added by receipt scan. It cannot say what was bought, for how much, or where.

## Event registry

Every place the app reports an event. `Since` is the release the row shipped
in. `scripts/check-analytics-registry.mjs` fails the build when this table and
the code disagree. `Since` covers the event, not its parameters —
`transaction_add`'s `has_tags`, `has_location` and `receipt_image_count`
arrived in 1.18.95. `receipt_import`'s `path`, `engine`, `provider`, `failure`
and `duration` arrived in 1.27.140. `household_action`'s `share`, `unshare`,
`switch`, `plan_create`, `plan_delete`, `goal_link` and `contribute` arrived in
26.10.169. `settings_change`'s `undo_window`, sent when the account chooses
how long Undo waits after a delete, and `character_shortcuts`, sent when the
single-key shortcuts are switched on or off, arrive in 26.11.187
([ADR 0203](ADR/0203-a-confirmed-delete-outlives-its-page-the-reader-sets-how-long-undo-waits-and-the-count-knows-what-it-counted.md),
[ADR 0206](ADR/0206-a-categorizers-answer-names-the-ai-an-edit-takes-its-doubt-with-it-a-reminder-pending-this-morning-follows-the-language-the-taxonomy-is-typed-and-the-single-key-shortcuts-can-be-turned-off.md)).

<!-- analytics-registry:start -->
| Event | Trigger | Params | Source | Since |
|---|---|---|---|---|
| `transaction_add` | The add-transaction form saved a new transaction. Not restore or offline replay. | `method`, `type`, `has_tags`, `has_location`, `receipt_image_count` | `src/app/features/transactions/transaction-form/transaction-form.component.ts` | 1.16.91 |
| `transaction_search` | A search was committed on the transaction list and recorded as new. | `has_filters` | `src/app/features/transactions/transaction-filters/transaction-filters.component.ts` | 1.16.91 |
| `receipt_import` | A receipt attempt reached a terminal outcome: camera, wizard (receipt kind only) and the in-form scan. Statement screenshots and the offline queue drain are excluded. | `outcome`, `path`, `engine`, `provider`, `failure`, `duration` | `src/app/core/services/receipt-attempt.service.ts` | 1.16.91 |
| `receipt_confirm` | A receipt's review was confirmed; it reports how many of its reader's type flags landed and how many were flipped, even when none were. Either the import wizard confirmed a batch holding a receipt and read its record back (the camera's hand-off, the transaction form's multi-receipt review, or the wizard's own receipt photos), once per confirm round, a partial one included, and one whose every row failed, which reports `none` and `none`, with the type counts the record kept for the rows that landed; or the transaction form saved a new transaction its scan filled, counted off that one row. A batch with no receipt, a refused confirm, a failed read-back, a manual or edited form save and a discarded or failed scan send nothing. | `path`, `engine`, `type_flagged`, `type_flipped` | `src/app/features/ai/import/import-wizard/import-wizard.component.ts`, `src/app/features/transactions/transaction-form/transaction-form.component.ts` | 26.10.180 |
| `sign_up` | A sign-in from the sign-in page wrote the account its profile, so the account is new. Sent once collection is on for it. A sign-in to an account that already has a profile, a session restored at launch and a failed sign-in send nothing. | — | `src/app/features/auth/login/login.component.ts` | 26.12.210 |
| `budget_create` | A budget was created from the budgets page. | — | `src/app/features/budgets/budget-form/budget-form.component.ts` | 1.16.91 |
| `budget_exceeded_viewed` | The dashboard budget-alert banner became visible, once per appearance. | `severity` | `src/app/features/dashboard/budget-alert-banner/budget-alert-banner.component.ts` | 1.16.91 |
| `report_view` | A report tab was shown, including the one the page opens on. | `report_type` | `src/app/features/reports/reports.component.ts` | 1.16.91 |
| `ai_assist_used` | An AI feature issued a real provider request (cache hits and local fallbacks excluded). | `feature` | `src/app/core/services/ai-import.service.ts`, `src/app/core/services/nl-search.service.ts`, `src/app/core/services/note-translation.service.ts`, `src/app/core/services/receipt-translation.service.ts`, `src/app/core/services/weekly-recap.service.ts`, `src/app/features/transactions/transaction-form/transaction-form.component.ts`, `src/app/features/dashboard/ai-summary/ai-summary.component.ts`, `src/app/features/reports/insights/insight-narrative/insight-narrative.component.ts` | 1.16.91 |
| `settings_change` | A tracked preference was saved from profile settings. | `setting` | `src/app/features/settings/profile-settings/profile-settings.component.ts`, `src/app/features/settings/accessibility-settings/accessibility-settings.component.ts` | 1.16.91 |
| `search_history_used` | A stored search record was reopened, refreshed or applied. Never fires for collapsing one. | `action` | `src/app/features/ai/search-history/search-answer-history.component.ts`, `src/app/shared/components/ai-search-dialog/ai-search-dialog.component.ts` | 1.23.116 |
| `household_action` | A household action succeeded: starting one, or accepting or declining an invite, from the setup; inviting, revoking, renaming, removing, leaving or dissolving from the member view; picking another household in the page's switcher; sharing transactions into a household or stopping, from the transaction form, a row's menu or the transactions list's select bar, once per kind a save, a menu choice or a run of the bar went through for, however many rows and households it covered; making or deleting one of the household's budgets or goals, or recording a contribution to a goal, from the plans section; setting which goal one of the viewer's own shared rows counts toward, or none, from the overview's row menu. Editing a plan and deleting a contribution send nothing. A refusal, failure or cancel sends nothing, and neither does the page's own tidying of an ended membership or its move off a household it lost. | `action` | `src/app/features/household/household-members/household-members.component.ts`, `src/app/features/household/household-overview/household-overview.component.ts`, `src/app/features/household/household-plans/household-plans.component.ts`, `src/app/features/household/household-setup/household-setup.component.ts`, `src/app/features/household/household.component.ts`, `src/app/features/transactions/transaction-form/transaction-form.component.ts`, `src/app/features/transactions/transaction-list/transaction-list.component.ts` | 26.9.167 |
<!-- analytics-registry:end -->

### Parameter values

Each row's value cell lists exactly the values the taxonomy declares for its
parameter, across every event that declares it, and `npm run analytics:check`
holds the cell to them both ways. The values are the cell's backticked words.
A word naming an event (`receipt_confirm`) only says which event an aside is
about, unless it is also one of the parameter's values; `0`–`5` stands for
each whole number from 0 to 5, and the rest of the cell is prose.

<!-- analytics-params:start -->
| Parameter | Values |
|---|---|
| `method` | `manual`, `receipt_scan` — the form was filled by hand, or by a scan the form ran; an import the wizard confirms sends `receipt_confirm`, not this |
| `type` | `income`, `expense` |
| `has_tags` | `true`, `false` — whether any tag was attached; the tag names themselves are never sent |
| `has_location` | `true`, `false` — whether a location was attached; the place name and coordinates are never sent |
| `receipt_image_count` | `0`–`5` — images attached at creation; later appends and removals are not re-reported |
| `has_filters` | `true`, `false` — any of type, category, currency, amount range, or a date range other than the default month |
| `outcome` | `ok`, `failed`, `queued_offline` |
| `path` | `camera`, `wizard`, `form` — which surface ran the receipt, or, on `receipt_confirm`, whose review was confirmed (the camera's hand-off, the wizard's own photos, the form's multi-receipt review) or, as `form`, the transaction form's save of a transaction its scan filled. The queue drain never reports. |
| `engine` | `cloud`, `native`, `cloud_after_native` (native ran first and lost), `native_after_cloud`, `none` (nothing ran — no provider, queued, queue save failed; on `receipt_confirm`, nothing was timed) |
| `provider` | `gemini`, `openai`, `claude`, `openrouter`, `none` — the cloud provider the attempt routed to; the key itself is never sent |
| `failure` | `none` on success; otherwise `rate_limit`, `auth`, `network`, `quota`, `server`, `timeout`, `incomplete` (parseAIError's classes — `incomplete` is an answer that was cut short or was never the list the prompt asked for), `no_provider`, `nothing_extracted`, `queue_write`, `unknown`. Never the provider's wording. |
| `duration` | `under_5s`, `5s_to_15s`, `15s_to_60s`, `over_60s`, `none` (nothing was timed) |
| `type_flagged` | `none`, `one`, `several` — how many of the rows a confirm landed had their type flagged by the reader, whichever side each stands on now; on the form's save, whether its scan flagged the type (`none` or `one`); the count itself is never sent |
| `type_flipped` | `none`, `one`, `several` — how many of those flagged rows the reviewer moved to the other side and left there; on the form's save, whether the type saved is the other side from the one the scan flagged (`none` or `one`); a row flipped and flipped back is flagged and not flipped |
| `severity` | `warning`, `critical`, `exceeded` |
| `report_type` | `spending_analysis`, `category_breakdown`, `monthly_comparison`, `insights`, `forecast` |
| `feature` | `receipt_scan`, `categorization`, `pdf_import`, `search`, `summary`, `narrative`, `translation` (a note or receipt photo read back in the UI language — neither the note nor the image is ever sent here), `recap` (the weekly recap's sentence — figures and category names only) |
| `setting` | `theme`, `language`, `currency`, `font_scale`, `high_contrast`, `reduced_motion`, `undo_window`, `character_shortcuts` |
| `action` | Per event. `search_history_used`: `reopen` (a stored answer's card was shown again), `refresh` (its figures were recomputed locally), `apply` (a stored filter's scope was re-applied to the transactions list) — the question itself is never sent. `household_action`: `create`, `accept`, `decline` (the setup), `invite`, `revoke`, `rename`, `remove`, `leave`, `dissolve` (the member view), `switch` (the viewer picked another household), `share`, `unshare` (transactions shared into a household or taken out of it), `plan_create`, `plan_delete` (a household budget or goal made or deleted), `goal_link` (one of the viewer's own shared transactions set to count toward a household goal, or toward none), `contribute` (a contribution recorded on a household goal) — never the household's name or id, an invitee's address, which member an action concerned, or how many transactions or households it covered |
<!-- analytics-params:end -->

### What is deliberately not tagged

- **Backup restore and offline replay.** Both create transactions through the
  same service the form uses. Tagging there would emit one event per row of a
  restored file and re-count queued rows that were already counted when they
  were queued.
- **The deferred outcome of a queued import.** `queued_offline` is terminal for
  the attempt. The queue drain goes through the same `ReceiptAttemptService`
  handle as every other door, and that service is where the policy is
  enforced: door `queue` writes the Import History record and sends nothing.
- **Statement screenshots, and CSV, PDF and JSON imports**, as
  `receipt_import`. A bank statement is not a receipt. The wizard's handle is
  opened only for the receipt image kind, so the screenshot kind — which used
  to be counted — no longer is.
- **A confirm that held no receipt, was refused, or whose record could not be
  read back**, as `receipt_confirm`.
  CSV, PDF and JSON imports and statement screenshots carry no receipt
  reader's type flags; the wizard reads the batch's kind, not whether it was
  an image. A refused confirm wrote nothing, and a failed read-back leaves the
  record's counts unread, so neither reports. The queue drain confirms
  nothing a reviewer saw, which is why the event's door excludes `queue`. The
  transaction form reports only a new transaction whose scan it still holds:
  a manual entry, an edit, and a save after the scanned photo was discarded
  or the scan failed send nothing, since no reader's flag stands behind them.
- **Date format, display name, and the AI settings page.** The taxonomy
  enumerates the settings worth steering by; widening it to every control is
  how a taxonomy stops meaning anything.
- **The consent toggle itself.**

## Automatic screen views

`screen_view` is reported from the router on every navigation, on both
platforms, using the same derivation so the two data streams describe a visit
the same way. `screen_name` is the route path chain — paths rather than
component names, because paths survive minification and are a closed set this
table can enumerate.

<!-- analytics-screens:start -->
| Route | `screen_name` | `page_title` | Reached by |
|---|---|---|---|
| `login` | `login` | Sign in | signed out |
| `lock` | `lock` | App Locked | app lock |
| `dashboard` | `dashboard` | Dashboard | default landing, a bill or recap notification's tap |
| `transactions` | `transactions` | Transactions | nav |
| `budgets` | `budgets` | Budgets | nav, a budget notification's tap, a bill link the dashboard cannot show |
| `reports` | `reports` | Reports | nav |
| `settings` | `settings` | Settings | nav |
| `ai` | `ai` | AI Processing | settings |
| `data` | `data` | Your Data | sidebar |
| `household` | `household` | Household | sidebar, settings |
| `:hid` | `household/:hid` | Household | household switcher |
| `about` | `about` | About | sidebar |
| `search-history` | `search-history` | Smart Search history | smart-search dialog |
| `import/file` | `import/file` | Smart Import | import wizard |
| `import/history` | `import/history` | Import History | import history |
<!-- analytics-screens:end -->

Notes:

- **Redirects never report.** The four `redirectTo` routes and the wildcard
  never activate; their destination reports instead. The layout route's empty
  path drops out of the name.
- **A route parameter reports as its template.** `:hid`, the household
  page's child naming the household shown, reports `household/:hid`, and
  `page_location` writes the path the same way, on the app's events and on
  gtag's own hits: no household id reaches analytics, and every household
  is one screen. The child renders nothing of its own, so its
  `screen_class` is the page's, `app-household`.
- **Query parameters do not make a distinct screen.** `/transactions?showAll=`,
  `?date=`, `?action=add` and `?tx=` (a transaction id, stripped from the URL
  once consumed) all report `transactions`, and the query string is stripped
  from `page_location` regardless. The same holds for the links a
  notification's tap opens: `/dashboard?bill=` (a recurring rule's id) and
  `?recap=` (a week's Monday) report `dashboard` and leave the URL once the
  page has read them, and `/budgets?tab=budgets` reports `budgets`. A data
  hub row's link names the panel or section it opens, and stays in the URL
  once read: `/settings?panel=categories` and `?section=security-activity`
  report `settings`, `/ai?section=category-memory`, `?section=tag-memory` and
  `?section=api-keys` report `ai`, `/about?section=feedback` reports `about`
  and `/transactions?section=saved-searches` reports `transactions`
  ([ADR 0220](ADR/0220-a-link-to-a-section-names-it-with-section-and-the-page-brings-it-into-view-and-hands-it-focus.md)). Each value comes from a fixed list the
  page declares. None of them carries text a user typed.
- **`screen_class`** is the element selector of the deepest activated route
  that has a component.
  Note this differs from what `@angular/fire`'s own `ScreenTrackingService`
  would produce: it reads the *top-level* activated route, which in this app is
  always `MainLayoutComponent`, so it would report `app-main-layout` for eight
  different pages.
- **`page_title`** is the route's English name from the fixed table in
  `analytics.config.ts` (the column above), in one language whatever the
  reader chose, and `HomeAccount` for a path the table does not list. It is
  sent by the web transport only: the native transport sends no page fields.
  The app's `TitleStrategy` writes `document.title` in the reader's language
  ([ADR 0219](ADR/0219-every-route-has-a-title-in-the-readers-language-and-arrival-says-the-pages-name-and-focuses-its-heading.md)); analytics never reads it, so a
  Japanese reader's *予算 · 家計簿* still reports `Budgets`.
- Parity between the web and iOS derivations is not guaranteed by the compiler
  — both call `currentScreenView()`, and `app.smoke.spec.ts` asserts the name
  for every page its walkthrough visits against a real activated router
  state.

## How it works

- `AnalyticsService` (`src/app/core/services/analytics.service.ts`) is the only
  place events are sent from. Feature code never touches the SDK; an ESLint
  rule enforces that, and `npm run lint-guards:check` fails the build if that
  rule ever stops resolving for the files it governs — it did once, silently
  (ADR 0038).
- The SDK is created on first use, and first use only happens after consent —
  see the privacy section above.
- Web uses `@angular/fire/analytics`. Capacitor uses
  `@capacitor-firebase/analytics`, loaded by dynamic import so it never enters
  the web bundle. `provideAppAnalytics()` withholds the `Analytics` token
  entirely on native, because a gtag hit from inside the WKWebView would be
  attributed to the *web* data stream rather than the iOS one.
- **The loaded native plugin is cached in a box, `{ plugin }`, never as the
  plugin object itself.** `registerPlugin()`'s proxy answers any
  unrecognised property — `then` included — with a callable wrapper for a
  same-named native method, so a promise that resolves *with* the plugin
  gets its `then` read as a plugin call instead of a normal promise
  callback, and never settles: every native analytics call hung silently
  from the day this transport was written until that was found and fixed
  ([ADR 0138](ADR/0138-a-plugin-call-nothing-implements-is-the-developers-failure-not-the-users.md)).
  Native analytics on iOS has only been reaching the bridge since that
  change — an install built before it never sent a native event, whatever
  the consent state said.
- Analytics is skipped unless `environment.firebase.measurementId` looks like a
  real id (`G-` followed by the property code). The committed templates ship
  `YOUR_MEASUREMENT_ID` and CI writes `ci-stub`; both are non-empty, so the
  check is on shape, not presence — and that shape gate is what keeps CI's
  unit suite from reaching Google, not anything structural in the suite
  itself. A developer running the same specs against a keyed local config
  clears that gate; what still stops the SDK from loading there is that
  TestBed's injector never provides a real `Analytics` token, and
  `WebAnalyticsTransport` now disposes itself when that injector is torn
  down rather than resuming into it
  ([ADR 0083](ADR/0083-a-destroyed-injector-silences-the-analytics-transport.md)).
- `ScreenTrackingService` from `@angular/fire` is **not** used: it injects
  `ComponentFactoryResolver`, removed in Angular 22, so resolving it throws.
  `@angular/fire` 20 is the newest release and still declares it.
- Nothing in analytics ever throws. Usage statistics are never a precondition
  for anything the user asked for.
- The opt-in's trip through Firestore is held by
  `analytics.service.smoke.spec.ts`, against the emulators. The unit specs
  drive `AnalyticsService` over a fake `AuthService`, so they show the service
  follows the signal, not that the profile write keeps the preferences
  already stored or that `firestore.rules` accepts the field: a field dropped
  or refused there would leave the toggle looking as if it had worked while
  collection, after a reload, stayed off or came on.
- A save that fails puts the toggle back to the stored choice and says so
  once, with `settings.saveFailed` filled with the switch's own label
  (`analytics.enable`): *Couldn't save “Share anonymous usage statistics” to
  your account.* So it never shows a choice the account does not hold
  ([ADR 0293](ADR/0293-a-failed-save-names-its-setting-and-a-control-only-the-account-holds-goes-back.md)).
  `analytics-settings.component.spec.ts` holds it (*puts the switch
  back on when the opt-out cannot be saved*), and the smoke spec over a
  client that has shut down (*goes back to the stored choice when its save
  fails, and says so once*)
  ([ADR 0279](ADR/0279-auto-sync-is-read-where-the-queue-drains-and-a-failed-save-puts-the-usage-switch-back.md)).

### iOS specifics

`FIREBASE_ANALYTICS_COLLECTION_ENABLED` is `NO` in `Info.plist`. The
authentication plugin calls `FirebaseApp.configure()` at launch, so without
that key the measurement SDK would start collecting — `first_open`,
`session_start` — before Angular boots and before the stored preference can be
read. The runtime turns collection on only after consent resolves. Use
`_ENABLED` and never `_DEACTIVATED`: deactivation is permanent for the install
and cannot be undone by the API.

`FirebaseAutomaticScreenReportingEnabled` is `NO`, because a Capacitor app is
one view controller and automatic reporting would emit a single screen for the
whole app.

The native enabled flag persists in `NSUserDefaults` across launches and across
accounts on the same device, which is why the resolved preference is pushed
once after the auth state settles rather than speculatively at boot. Two
accounts on one device also share a GA4 app-instance id; the same is true of
the `_ga` cookie on web. That is one more reason `setUserId` stays off.

CI has no iOS job. Every native change here is verified only by a local
`npm run build:ios` and an Xcode run.

### Known gaps

- **The `NG0205` class of bug ADR 0083 fixed is only observable on a keyed
  local machine.** CI's `ci-stub` measurement id fails `analyticsIsConfigured()`
  and short-circuits before the code path that could ever race a destroyed
  injector, so a green CI after a change near `WebAnalyticsTransport.resolve()`
  proves nothing about it — only a spec seamed around the config check
  (`analytics-transport.spec.ts`) or a run against a real `G-…` id can.
- Web events fired while offline are dropped — gtag has no queue — while the
  iOS SDK persists and uploads them later. Offline sessions are therefore
  undercounted on web, and the two streams are not directly comparable for
  that.
- Turning consent off mid-session stops further hits, but the already-loaded
  gtag script and the `_ga` cookie remain until the page is reloaded.
- **gtag's own hits can name the previous page for a while.** The SDK holds
  the first `set` until its initialisation finishes (the dynamic-config
  fetch and the installation id), then replays it behind `config`, while a
  `set` made later reaches gtag at once. A navigation between the first
  read of the Analytics instance and the end of that initialisation is
  therefore overridden by the replayed older page on `session_start` and
  `user_engagement` until the next screen view. The `screen_view` itself
  always names the current page, and either value is a template, so the lag
  misreports a page and never leaks an id.

## Adding a new event

1. Add it to the `ANALYTICS_EVENTS` object in
   [`analytics-events.ts`](../src/app/core/config/analytics-events.ts) with
   every parameter and the complete list of values each may take. If a value
   cannot be enumerated in advance, it does not belong in analytics. The file
   imports nothing, and must not: the check loads it alone.
2. Add a typed `track…()` wrapper to `AnalyticsService`, its parameters typed
   from `AnalyticsEventParams<'your_event'>`, so the compiler holds each value.
3. Call it from the feature's class, never from its template, past whatever
   guard could have avoided the underlying work, so the event counts what
   happened rather than what was intended.
4. Add a row to the registry table above, its values, each backticked, to the
   parameter table, and each new parameter to the custom-dimension list under
   *Console setup*, step 4, between its markers.
5. Run `npm run analytics:check`.
6. Register the new parameters as event-scoped custom dimensions in the GA4
   console, or they will not appear in any report.

## The consistency check

`npm run analytics:check` (`scripts/check-analytics-registry.mjs`, in CI after
the translation check) verifies that the taxonomy, the call sites and the table
above all agree — in both directions, so a deleted call site fails as loudly as
an undocumented one. It also re-derives the screen table from `app.routes.ts`.
It reads the taxonomy by transpiling `analytics-events.ts` alone and loading
the `ANALYTICS_EVENTS` it exports, so that file imports nothing, a type
included; one that imports anything fails the check, naming what it imports. A
taxonomy that does not parse fails at its first syntax error. Where the
error is something left out, a comma after an event's closing brace, the
line named is the one it was left out of, not the line of the token after
it, which may stand past blank lines and a JSDoc block.

The call sites are read from the app's own code: every non-spec `.ts` file
under `src/app` but the service's own files, the taxonomy, and a testing
helper, a file in a `testing/` directory or named `*.testing.ts`, which only
specs import. A helper is neither a call site nor a place a value is written.
A tracking call belongs in a class. One made from a template, an `.html` file
or a component's inline `template:`, fails, naming the file, the line and the
wrapper, with *call it from the class*; and a template is read neither for
call sites nor for written values: an attribute value such as `mode="none"`
would pass a common word. A template kept in a constant or under a decorator
not written as `Component` (`Component as C`, `core.Component`), and a
component's `host` bindings, are not read, so a call made there reads as a call
from the class. A template call is fixed in the class, so a run that fails on
template calls alone ends without the line asking for the doc and the taxonomy
to change.

It holds the parameter names the same way. Every parameter the taxonomy
declares needs a row in the Parameter values table and a place in the list of
custom dimensions under Console setup, step 4; a name in either that no event
declares fails too. A parameter missing from the list is collected but appears
in no report, and GA4 does not backfill. The two are read between the
`analytics-params` and `analytics-dimensions` markers, as the registry and the
screen table are between theirs. Each row's value cell is held to the
taxonomy as well, as *Parameter values* says. A word no event declares for the
parameter fails, as
`` `setting` lists `date_format`, which no event declares ``
would, and so does a declared value the cell leaves out, as
`` `type` omits declared `expense` `` would, each at its row's line. A digit range in a cell stands for each of
its numbers, written with an en dash or a hyphen, between two backticked
numbers (`` `0`–`5` ``, `` `0`-`5` ``) or inside one pair of backticks
(`` `0-5` ``). Only digits on both sides make a range: `` `a-b` `` is one
value, and so is a pair of numbers the parameter declares as written. The cell
is compared with every value any event declares for its parameter, not event
by event, so a word the `action` cell files under the wrong event passes. The
script's `--self-test`, which `npm run analytics:check` runs first, feeds
synthetic files and documents to those comparisons, the senders' graph, the
testing helpers, the template rule and the loader: each way they can drift,
and the cases that must stay quiet. It also runs the whole check, `run()`,
over a small synthetic tree handed in through the reader `run()` takes: once
agreeing, then once for each early stop (a taxonomy that does not parse or
declares nothing, a skipped path that is gone, a table without its markers
or its rows) and once for each comparison with the one thing changed that it
exists to catch, so a loop deleted from `run()` fails the self-test. And it
holds each file, directory and skipped path `run()` reads by name to one
that exists ([ADR 0316](ADR/0316-the-gates-read-a-list-joined-in-code-a-date-printed-past-its-writers-the-stylesheets-own-rules-a-sass-variable-by-its-scope-a-progress-bar-in-a-control-and-an-empty-catch.md)).

It deliberately does **not** verify which parameters a call site passes. The
payload is an object literal spanning lines with values computed from signals;
a regex over it would produce false failures more often than true ones. The
compiler covers the names (an unknown event, or a parameter the event does not
declare, does not compile) and the values: the taxonomy is a typed object,
read `as const`, so each parameter of `AnalyticsEventParams` is the union of
the values declared for it, and a wrapper typed from it does not compile with
any other; `analytics-events.spec.ts` holds that no parameter is typed as any
string. Until #554 the taxonomy was JSON, whose arrays TypeScript reads as
`string[]`, so a wrapper's `method` or `type` accepted any string. A cast, and
a wrapper that takes a boolean or a number in place of the listed strings
(`has_tags`, `receipt_image_count`), still get past the type, so
`AnalyticsService` drops anything outside the allowlist at runtime.

It does verify that every value the taxonomy declares is written by one of
its event's senders, a file one imports, or a file one of those imports. An
event's senders are the files that call its
wrapper, and its graph is those files, the files they name in a relative
import, re-export or `import()`, and the files those name in turn, and no
further: `./x` lands on `x.ts`, else on `x/index.ts`, and the app names its
own files only relatively (tsconfig declares no `paths`). Two imports is the
least that holds today's tree: the doors `receipt_import` is handed and the
severities `budget_exceeded_viewed` reads are spelled out two imports from
their senders, and no declared value is first written further off. A value
written only three imports from every sender fails, and is then written, or
typed, nearer. The graph never enters a testing helper, the service's
own files or the taxonomy, which quotes every value. Each value must appear as
a quoted literal in a file of that graph (comments blanked), or the check
fails naming the event, the parameter and the value, sited at the taxonomy and
at each sender, as
``receipt_import.path declares `camera`, which nothing its senders import writes; write it in a sender below or a file one imports, or drop it from the taxonomy``
would. `transaction_add` declared `ai_import` and `mixed` for a sender that was
never written, and GA4 advertised both as values that could arrive (#517). A
parameter the wrapper fills from a boolean or a number (`has_tags`,
`receipt_image_count`) is exempt, since no code writes `true` or `3` as text.
An event no file sends is left to the check that every listed event is sent.

The graph is still a floor, not a proof that the sender can produce the value.
A quoted literal counts wherever it stands in the graph, a type included.
`receipt_confirm` and `budget_exceeded_viewed` are handed values a helper or a
model file wrote, so the graph follows imports two steps out, type-only ones
included, and a common word still has more than one writer inside one graph:
`none` has three writers within `receipt_import`'s 39 files, where the
unbounded graph had four in 51. The eleven events' graphs hold 39 to 171 of
the 368 source files, where they held 51 to 232. The graph runs down from the
file that calls the wrapper, never up to its callers, so a value a sender's
callers hand in passes only because a type in the graph spells it out.
`receipt_import`'s `path` (`camera`, `wizard` and `form`, which the camera, the
wizard and the form write) and its `failure` values `nothing_extracted` and
`queue_write` pass on `ReceiptDoor`, `ReceiptFailureReason` and
`ReceiptFailureClass`; typing those from `AnalyticsEventParams` would fail all
five while the callers still write them. Nor does the check see the console
itself: the list is what the setup tells whoever does it to register.

## The lint-guard check

`npm run lint-guards:check` (`scripts/check-lint-guards.mjs`, in CI right after
the comment gate, which follows lint) resolves the real ESLint config for
representative files of each
population — ordinary app code, the analytics owners, the model providers —
and verifies the import bans that should apply there actually do, in both
directions: a ban missing where it belongs fails as loudly as a ban present
where it must not be. It exists because flat config resolves a rule key to the
last matching block's options, replaced wholesale, and two overlapping blocks
once switched the analytics ban off without changing a visible line — lint
stayed green while a direct `logEvent()` in a component would have shipped
(ADR 0038).

Its `--self-test`, which `lint-guards:check` runs first, proves the bans fire
as well as resolve. It lints a static import of a banned module in every
population — an analytics path and the `firebase/analytics` pattern, a model
SDK and the date modules, in a feature file, a spec, `app.config.ts` and each
owner's own files, where the owner's own SDK must pass — and a dynamic
`import()` of each analytics specifier. The `no-restricted-syntax`
`ImportExpression` selector fails that dynamic import in app code (every
non-spec file under `src/app`) everywhere but `analytics-transport.ts`; the
self-test proves it on one app-code file and on the transport, where it must
pass. Specs resolve to the two uncaught-rejection selectors only, so a spec's
dynamic analytics import is not banned.

What it still cannot see, among what the script's header lists: a population
nobody listed (it probes representative files only, so a new exemption block
needs a row in the script's population table); an analytics SDK reached some
other way than a literal specifier — a `require()`, an `import()` of a
computed specifier, or a global the SDK attaches to `window`; and a date
module loaded by `import()`, which `no-restricted-imports` does not read.

## Console setup (one-time, by hand)

None of this can be done from the repository, and the app works without it —
it simply reports nothing.

1. **Enable the integration.** Firebase console → Project settings →
   Integrations → Google Analytics. This is what makes `measurementId` appear
   in the web SDK config.
2. **Extend data retention.** GA4 admin → Data settings → Data retention →
   change event data retention from the 2-month default to **14 months**. Not
   retroactive, so do it before shipping.
3. **Turn advertising off.** GA4 admin → Data settings → Data collection →
   Google signals **off**, ads personalisation off.
4. **Register custom dimensions.** GA4 admin → Data display → Custom
   definitions → one event-scoped dimension per parameter:
   <!-- analytics-dimensions:start -->
   `method`, `type`, `has_tags`, `has_location`, `receipt_image_count`,
   `has_filters`, `outcome`, `path`, `engine`, `provider`, `failure`,
   `duration`, `type_flagged`, `type_flipped`, `severity`, `report_type`,
   `feature`, `setting`, `action`.
   <!-- analytics-dimensions:end -->
   Unregistered parameters are still collected but appear in no report, and GA4
   does not backfill.
5. **Add an internal traffic filter** for developer IPs. `ng serve` uses the
   real measurement id.
6. **Link the iOS app to a data stream** in Firebase console → Project settings
   → General → the iOS app, then download `GoogleService-Info.plist` again into
   `ios/App/App/` (gitignored). A plist generated before the app is linked has
   `IS_ANALYTICS_ENABLED = false` and no `MEASUREMENT_ID`; that flag is a tell
   that the download happened after linking, not the switch that gates
   collection.
7. **App Store privacy labels** — tracked in #127, drafted below.

## App Store privacy declarations (planned)

Not filed. There is no Apple developer account yet, so nothing here can be
entered; it becomes a release blocker the first time the iOS build is
submitted. What follows is the answer set worked out from the current GA4
configuration — Google signals and ads personalisation off, no `setUserId`
call, no advertising features — so that submission day is transcription
rather than research. Re-derive it if any of those three change.

| App Privacy category | What it covers | Linked to the user | Used for tracking |
|---|---|---|---|
| Usage Data → Product Interaction | Screen views and the feature events in the registry above | No | No |
| Identifiers → Device ID | The Firebase app-instance id and the IDFV, which the measurement SDK collects whatever our event taxonomy says | No | No |
| Location → Coarse Location | Google derives approximate geography from the request IP | No | No |

Collection is opt-in and off by default (Settings → Preferences → Share
anonymous usage statistics). Worth stating in the submission, but it does not
remove the declaration: the question is what the app collects when the user
says yes.

Check Google's current Firebase privacy-label guidance at submission time
rather than treating this table as settled. The coarse-location row is the one
that moves, and it depends on the signals-off configuration.

**Privacy manifest.** `GoogleAppMeasurement` ships its own
`PrivacyInfo.xcprivacy`, so the app target needs one only for its own
required-reason API use. Run Product → Archive → Generate Privacy Report in
Xcode and add a manifest to cover what the aggregated report is missing —
not before, since guessing at required-reason codes is how a submission gets
rejected for declaring an API it does not call.

**App Tracking Transparency.** No `NSUserTrackingUsageDescription` and no ATT
prompt: the IDFA is never read. Re-evaluate only if the
`AnalyticsWithoutAdIdSupport` SwiftPM trait is adopted (see the note above) or
if advertising features are ever added.

### Verifying

Web: turn the toggle on, then watch DebugView. Non-production builds set
`debug_mode`, so no browser extension is needed. With the toggle off, the
network panel filtered on `google-analytics|googletagmanager` must show
**nothing** on a cold load.

iOS simulator: add `-FIRDebugEnabled` to the run scheme's launch arguments;
`-FIRAnalyticsVerboseLoggingEnabled` prints each event in the Xcode console.
Run `git restore ios/App/App/Info.plist` after any Xcode build — the build
phase that injects the reversed client id rewrites the whole file.
