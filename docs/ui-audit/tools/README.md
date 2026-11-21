# UI screenshot harness

Captures the app's real rendered output — every main page at desktop (1440×900) and mobile
(390×844), in light and dark themes, plus Japanese-locale spot checks — against **Firebase
emulators** with a seeded demo account ("Alex Chen", July 2026 data). No real Firebase project
or Google sign-in needed: the scripts create a Google-linked user via the Auth emulator REST API
and inject the session directly into IndexedDB, then seed Firestore over the emulator REST API.

Originally built to audit the app for the 2026-07 UI upgrade (landed via #96).
Re-run it on UI PRs for before/after screenshots; commit only curated evidence
into [`docs/ui-audit/`](../).

## Setup

1. **Install harness deps** (in this folder — kept out of the app's package.json):

   ```bash
   cd docs/ui-audit/tools
   npm init -y
   npm i playwright material-icons @fontsource/pt-sans
   npx playwright install chromium   # or set CHROMIUM_PATH to an existing binary
   ```

   `material-icons` / `@fontsource/pt-sans` are served to the page via Playwright route
   interception, so screenshots render correct icons/fonts even with no network access.

2. **Serve the app against the emulators.** Nothing is edited: the committed `emulators`
   build configuration (`angular.json`) swaps `src/environments/environment.ts` for
   `environment.emulators.ts` — this harness's demo project, `demo-home-account`, with the
   `demo-api-key` the scripts key their session records by — and `src/environments/emulators.ts`
   for `emulators.on.ts`, which names the four emulator hosts from `firebase.json`. Auth,
   Firestore, Storage and the invite callable connect to them before their first use.
   `src/app/build-configurations.spec.ts` fails if any other configuration, the production
   build above all, ever picks up either file
   ([ADR 0155](../../ADR/0155-journeys-that-need-two-accounts-run-against-the-emulators.md)).

3. **Run everything:**

   ```bash
   npx firebase emulators:start --only auth,firestore,storage --project demo-home-account &
   npx ng serve --configuration emulators &   # :4200, where the capture scripts look
   cd docs/ui-audit/tools
   node capture.mjs                   # full sweep -> ./shots/
   node capture-scroll.mjs            # below-the-fold shots for long pages
   ```

   `npm run start:emulators` serves the same configuration on :4300 instead. That is the port
   the household browser journeys use ([e2e.md](../../e2e.md)), so its origin never shares a
   session or a Firestore cache with a production serve on :4200. Never run the emulators here
   while `npm run smoke` is running: they take the same ports.

   The capture scripts do not follow it to :4300. Each `capture*.mjs` names its app in a
   constant, `http://127.0.0.1:4200` (`http://localhost:4200` in `capture-overflow.mjs`), and
   reads no port from its arguments or the environment, so a run against :4300 means editing
   that constant. :4200 is also where `npm start` serves the app against the production
   project, whose data is read-only and never a venue for these scripts: before a run, confirm
   that what answers on :4200 is the `emulators` serve started above, from this checkout
   (`lsof -a -p <pid> -d cwd` names the server's directory), and not `npm start`. The UX
   audit of 18 November 2026 and the browser run of 19 November were walked on :4300 in a
   browser pane ([e2e.md](../../e2e.md)).

## Files

| File | Purpose |
|---|---|
| `seed.mjs` | Seeds Firestore emulator: user profile, 40 transactions (3 months, multi-currency), 5 budgets (healthy/warning/exceeded), 4 recurring. Invoked by `capture.mjs`; can run standalone: `node seed.mjs <uid>`. |
| `seed-household.mjs` | Seeds three accounts and two households for the emulator browser journeys ([e2e.md](../../e2e.md) 68–77, 79 and 80). Alex Chen (USD), Sam Lee (JPY) and Kai Moreau (EUR): each a Google-linked, verified user in the Auth emulator, each given `seed.mjs`'s data (all of it private), then their own name, address and base currency and a few rows this month, all in built-in categories. **Chen home** (owner Alex, member Sam) and **Trip fund** (owner Sam, member Kai) are written past the rules as the app's own commits leave them — the household, each member document and each account's index entry, of one generation — so Sam holds two memberships and sees the switcher. **Shared**: Alex's *Electric bill* and *Cinema tickets* into Chen home; Sam's *Supermarket* into Chen home, *Train tickets* into Trip fund and *Airport taxi* into both; Kai's *Hostel deposit* and *Rail pass* into Trip fund. Each shared row names its households in `sharedWith`, and its copy is written into each household's ledger with exactly the fields the app's projection gives it. **Private**: Alex's *Farmers market*, *Hardware store* (with a note, tags and a place), *Bookshop* and *Parking garage*; Sam's *Convenience store*; Kai's *Lunch* — one food row per account, which Chen home's food budget must never count. **Plans**: Chen home has a monthly *Food* budget and a *Holiday* goal (both USD) with one contribution by Sam; Trip fund has a *Summer trip* goal (JPY) with one contribution by Kai. A copy that drifts from its row (the catalog or the projection changed since the script was written) is rewritten by the app's sweep when its author first opens the app. Writes the three session records to the path given, as `{ alex, sam, kai }`, in a file only its owner can read — each an IndexedDB record, `{ fbase_key, value }`: put into IndexedDB, the app carries it into local storage on its next load, and its value, stringified under its key, is what a swap writes into local storage ([ADR 0163](../../ADR/0163-a-page-reloads-on-an-account-change-it-did-not-start-and-the-web-keeps-the-session-in-local-storage.md)) — and refuses a path inside the repository: the records carry live emulator tokens. `node seed-household.mjs <sessions.json outside the repo>`. |
| `capture.mjs` | Creates the demo auth user, seeds data, then screenshots all pages: desktop/mobile × light/dark, ja spot-checks, dialogs, user menu, and the default sidebar-open state. |
| `capture-scroll.mjs` | The app scrolls inside a fixed `.main-container`, so full-page screenshots clip; this scrolls the container and captures stepped viewport shots for long pages. |
| `capture-edit-dialog.mjs` | Opens the Edit Transaction dialog on a phone viewport and reports whether the Save Changes button is inside the visible viewport, at 390×844 and at a deliberately short 390×500 (the toolbar-collapsed iOS case). Prints a VERDICT line; run before/after a dialog-height change. `node capture-edit-dialog.mjs <label>`. |
| `capture-dialogs.mjs` | The same check across every dialog in the app (transaction add/edit, confirm, budget, recurring, category, export, AI search, camera), at four viewport heights from an ordinary portrait phone down to landscape. Prints PASS/FAIL per dialog per height and shoots the tallest and shortest. Run before/after any change to dialog sizing: `node capture-dialogs.mjs <label>`. |
| `capture-overflow.mjs` | Hunts content that is clipped, collapsed, or pushed out of reach, on five pages across seven widths (320–1440) in three passes: `en`, `ja`, and one with the safe-area variables overridden to notch-sized values. Seeds four deliberately hostile transactions first — an unbreakable URL, a nine-figure foreign amount, a category and location longer than their columns — because realistic data does not provoke the bug. Distinguishes "outside a scroller" (fine) from "outside `overflow: hidden`" (gone). Prints PASS/FAIL per page per width and exits non-zero on any finding. Run before/after any layout change: `node capture-overflow.mjs <label>`. |
| `capture-receipt-flows.mjs` | The camera's multi-photo entry points and dialog states: desktop 1440×900, a 390×844 phone with an iPhone user agent (the header menu and the form's gates read the agent, not the viewport), and a ja FAB menu. Seeds through `seed.mjs`; never presses Process, since no provider exists in this environment. Shots land in `shots-receipt-flows/` (gitignored). `node capture-receipt-flows.mjs`. |

Environment knobs: `CHROMIUM_PATH` (use a pre-installed Chromium instead of Playwright's
download); shots land in `docs/ui-audit/tools/shots/` (gitignored — commit only curated
evidence into `docs/ui-audit/`).

`capture-overflow.mjs` is the rendered check for G3 and G4 of
[docs/ui-overflow.md](../../ui-overflow.md), through three geometries (content outside a
non-scrolling clip, a hidden `overflow-x`, text cut off below its box), in `en`, in `ja`,
and with faked `--safe-*` insets for G5. The other invariants of the seven are held by the
specs and gates that page lists under *Where each rule is enforced*.
