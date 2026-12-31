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
   browser pane ([e2e.md](../../e2e.md)), as were the whole-app audit of 21 November and
   the second readings of its fixes on 25 and 26 November
   ([ledger-2026-11.md](../ledger-2026-11.md)).

## Files

| File | Purpose |
|---|---|
| `seed.mjs` | Seeds Firestore emulator: user profile, 40 transactions (3 months, multi-currency), 5 budgets (healthy/warning/exceeded), 4 recurring. Invoked by `capture.mjs`; can run standalone: `node seed.mjs <uid> [--rules-ahead]`. The four rules are due from 1 August 2026, so the first page that opens on the seed posts every month since, twenty rows an account by December 2026. With `--rules-ahead` each rule is next due on its own day after today, at noon UTC, and opening the app posts nothing until that day comes (#716). The default is unchanged, since [e2e.md](../../e2e.md) pins figures on those rows. |
| `seed-household.mjs` | Seeds three accounts and two households for the emulator browser journeys ([e2e.md](../../e2e.md) 68–77, 79 and 80). Alex Chen (USD), Sam Lee (JPY) and Kai Moreau (EUR): each a Google-linked, verified user in the Auth emulator, each given `seed.mjs`'s data (all of it private), then their own name, address and base currency and a few rows this month, all in built-in categories. **Chen home** (owner Alex, member Sam) and **Trip fund** (owner Sam, member Kai) are written past the rules as the app's own commits leave them — the household, each member document and each account's index entry, of one generation — so Sam holds two memberships and sees the switcher. **Shared**: Alex's *Electric bill* and *Cinema tickets* into Chen home; Sam's *Supermarket* into Chen home, *Train tickets* into Trip fund and *Airport taxi* into both; Kai's *Hostel deposit* and *Rail pass* into Trip fund. Each shared row names its households in `sharedWith`, and its copy is written into each household's ledger with exactly the fields the app's projection gives it. **Private**: Alex's *Farmers market*, *Hardware store* (with a note, tags and a place), *Bookshop* and *Parking garage*; Sam's *Convenience store*; Kai's *Lunch* — one food row per account, which Chen home's food budget must never count. **Plans**: Chen home has a monthly *Food* budget and a *Holiday* goal (both USD) with one contribution by Sam; Trip fund has a *Summer trip* goal (JPY) with one contribution by Kai. A copy that drifts from its row (the catalog or the projection changed since the script was written) is rewritten by the app's sweep when its author first opens the app. Writes the three session records to the path given, as `{ alex, sam, kai }`, in a file only its owner can read — each an IndexedDB record, `{ fbase_key, value }`: put into IndexedDB, the app carries it into local storage on its next load, and its value, stringified under its key, is what a swap writes into local storage ([ADR 0163](../../ADR/0163-a-page-reloads-on-an-account-change-it-did-not-start-and-the-web-keeps-the-session-in-local-storage.md)) — and refuses a path inside the repository: the records carry live emulator tokens. `node seed-household.mjs <sessions.json outside the repo> [--rules-ahead]`, the flag handed on to `seed.mjs` for each of the three. |
| `seed-audit.mjs` | Seeds what the whole-app audit ([ledger-2026-11.md](../ledger-2026-11.md)) reads and no other seed writes, after `seed-household.mjs` and from the sessions file it wrote: `node seed-audit.mjs <sessions.json outside the repo> [--detected-recurring] [--maps-link] [--split] [--more-months] [--two-countries]`. It refuses a path inside the repository as `seed-household.mjs` does, and refuses to run when the file or the emulators hold no seeded accounts. Every date is computed from the moment it runs, and every document is written past the rules in the shape the app's own service or function writes it, each function naming its source. For Alex: three goals (one under way, a project with a part-done checklist, one reached); a custom category, *Board games & tabletop*, with two rows this month, a $50 budget on it that they exceed and a rule on it, paused before its first posting; twelve months a year back, so Reports' year-ago figures have rows, the salary and rent of each through a completed bank CSV import and four purchases a month carrying 198 receipt photos in the Storage emulator, which with the quota document beside them leaves Alex two short of the free limit of 200; a failed receipt import; three saved answers (a sum, pinned, a count and a filter) and two saved searches (one pinned); two feedback entries; three sign-ins; `capture-overflow.mjs`'s four hostile rows, moved into this month so they head every list, which makes Alex's month the hostile state while Sam and Kai keep the realistic one; and two household invites as the invite callable writes them, Chen home's to Kai with its mail `failed` and Trip fund's to Alex with its mail `held`. For Sam and Kai, the sign-in their session began with. Then **Robin Park**, an empty fourth account with only its first sign-in in Firestore, as the app leaves every new account, whose session record joins the others in the same file as `robin`. With `--detected-recurring`, before or after the path, Alex also gets five *Streaming subscription* payments of $12.99 in Subscriptions (`audit-streaming-0` to `audit-streaming-4`), thirty days apart, the newest two days before the run and none under a rule, which Reports' Patterns tab lists as a detected monthly payment. Without the flag none of them is written, so the figures other journeys read on this seed do not move, and a run without it removes none an earlier run wrote. Four more flags work the same way, alone or together: `--maps-link` gives the hostile row *Airport transfer* (`ovf-004`) the coordinates of the airport it names, so that row carries a maps link, which needs a place's name and its coordinates and which no other seeded row has (#690); `--split` gives Alex one purchase of this month, *Hardware store run* of $96.40, split over three categories as the app's split writes it (`audit-split-0` holding the remainder and the note, `audit-split-1` and `audit-split-2` the parts, all three carrying `splitGroupId: audit-split-0`), the rows an existing split's edit form opens on; `--more-months` gives him a salary, a grocery run and a power bill in each of the five whole months before this one (`audit-earlier-1-salary` to `audit-earlier-5-power`), fifteen rows (#621); and `--two-countries` gives him four purchases of this month that name a country, two in the United States and two in Japan, one of each with a place's name and one with the country alone (`audit-country-us-1` to `audit-country-jp-2`), since no other seeded row names one and Reports' By Country has nothing to rank without them (#664). A word that starts with `--` and is none of the five stops the run before anything is written. Every document id and Storage object name is fixed, whatever the month, so a second run rewrites what the first wrote, and the quota document counts what the Storage emulator holds. The functions emulator is not needed. |
| `hostile-rows.mjs` | The four hostile transactions `capture-overflow.mjs` and `seed-audit.mjs` both seed. |
| `capture.mjs` | Creates the demo auth user, seeds data, then screenshots all pages: desktop/mobile × light/dark, ja spot-checks, dialogs, user menu, and the default sidebar-open state. Its `PAGES` list holds `/dashboard`, `/transactions`, `/budgets`, `/reports`, `/settings`, `/ai`, `/import/file`, `/import/history`, `/about`, `/data`, `/household` and `/search-history`, each shot at desktop and mobile in light. On emulators that hold nothing else, `seed.mjs` writes no household and no saved answer, so `/household` shows its no-household state and `/search-history` its empty one; `capture.mjs` signs in the Google identity `demo-alex` that `seed-household.mjs` also uses, so after that seed and `seed-audit.mjs` the two pages show their seeded state. `/login`, outside the shell, is shot from a clean context with no session, `login-desktop-light` and `login-mobile-light`: with the session injected, the route sends a signed-in user on. `/lock` is not shot: it opens only for an account whose `enableAppLock` preference is `true` and with a PIN record in this device's local storage, and the script writes string preferences alone and injects only the session. |
| `capture-scroll.mjs` | The app scrolls inside a fixed `.main-container`, so full-page screenshots clip; this scrolls the container and captures stepped viewport shots for long pages. |
| `capture-edit-dialog.mjs` | Opens the Edit Transaction dialog on a phone viewport and reports whether the Save Changes button is inside the visible viewport, at 390×844 and at a deliberately short 390×500 (the toolbar-collapsed iOS case). Prints a VERDICT line; run before/after a dialog-height change. `node capture-edit-dialog.mjs <label>`. |
| `capture-dialogs.mjs` | The same check across every dialog in the app (transaction add/edit, confirm, budget, recurring, category, export, AI search, camera), at four viewport heights from an ordinary portrait phone down to landscape. Prints PASS/FAIL per dialog per height and shoots the tallest and shortest. Run before/after any change to dialog sizing: `node capture-dialogs.mjs <label>`. |
| `capture-overflow.mjs` | Hunts content that is clipped, collapsed, or pushed out of reach, on five pages across seven widths (320–1440) in three passes: `en`, `ja`, and one with the safe-area variables overridden to notch-sized values. Seeds four deliberately hostile transactions first (`hostile-rows.mjs`) — an unbreakable URL, a nine-figure foreign amount, a category and location longer than their columns — because realistic data does not provoke the bug. Measures by evaluating probe P1 (`probes/p1-overflow.js`) in each page as it stands, so its watch list, its geometry and its leaving out of a row's drawer of swipe actions are P1's, and P1's sideways-scroll reading of the page and the shell comes with them. Distinguishes "outside a scroller" (fine) from "outside `overflow: hidden`" (gone). Prints PASS/FAIL per page per width and exits non-zero on any finding. Run before/after any layout change: `node capture-overflow.mjs <label>`. |
| `capture-receipt-flows.mjs` | The camera's multi-photo entry points and dialog states: desktop 1440×900, a 390×844 phone with an iPhone user agent (the header menu and the form's gates read the agent, not the viewport), and a ja FAB menu. Seeds through `seed.mjs`; never presses Process, since no provider exists in this environment. Shots land in `shots-receipt-flows/` (gitignored). `node capture-receipt-flows.mjs`. |

Environment knobs: `CHROMIUM_PATH` (use a pre-installed Chromium instead of Playwright's
download); shots land in `docs/ui-audit/tools/shots/` (gitignored — commit only curated
evidence into `docs/ui-audit/`).

`capture-overflow.mjs` is the rendered check for G3 and G4 of
[docs/ui-overflow.md](../../ui-overflow.md), through three geometries (content outside a
non-scrolling clip, a hidden `overflow-x`, text cut off below its box), in `en`, in `ja`,
and with faked `--safe-*` insets for G5. The other invariants of the seven are held by the
specs and gates that page lists under *Where each rule is enforced*.

## Probes

`probes/p1-overflow.js` to `probes/p9-contrast.js` read a page of the app as a browser shows
it, on the `emulators` serve at :4300 after [e2e.md](../../e2e.md)'s pre-flight and both
seeds, for the audit's [ledger](../ledger-2026-11.md). Each file is one expression, pasted
whole into the page console as one evaluation. None imports anything, sets a timer or asks
for an animation frame, so a pane the host is not showing runs it as it runs anything else.
Each returns rows `{ probe, route, selector, reading, verdict }`, the verdict `pass`, `fail`,
`info` (for the walk to judge) or `error` (the probe could not read), and every probe but
P7 and P8 ends with a `(summary)` row. A probe's verdict is a reading; the ledger's verdict
is the walk's.

| Probe | Reads |
|---|---|
| P1 `p1-overflow.js` | The measure `capture-overflow.mjs` runs too, over a watch list of its own (content outside a clip that does not scroll, a hidden `overflow-x` that holds more than it shows, a box that cut off its own wrapped text, a box past the window's edge), then whether the page or the shell's `.main-container` scrolls sideways, and the innermost elements past its edge; a row's drawer of swipe actions (`.row-swipe-actions`, directly inside the row that clips it) is left out of what the row holds, the row's width read with the drawer taken out of the layout and the drawer then put back as it was, and the summary counts the drawers left out (`drawersLeftOut`); every other box that scrolls sideways round more than it shows, as information, with its `tabindex`, role and label. |
| P2 `p2-clipped.js` | Every box that clips text on an axis it holds more on: a hard clip fails only where its own text lies outside its padding edge, not where a touch-target span or a picture overflows it, and never for the words of a row's drawer of swipe actions, which stands past the row's clip until a swipe brings it in (`drawersLeftOut` in the summary); an ellipsis, a line clamp and a paging tab strip are information. |
| P3 `p3-targets.js` | Every control's pressable area, its box joined with Material's touch-target span and an `::after` that reaches past it, placed by its insets and its margins (a negative margin grows it, a positive one shrinks it; Material's chip remove draws its 48px square that way), each cut to the ancestors whose overflow clips it, and with a form field's wrapper for its text field, text area or select, and a transaction row for its `.row-activate` button, whose host opens the row for a press anywhere on it (the row's other controls are counted apart, as `inRow`), and a sort header's cell for the button Material puts inside it, since a press anywhere on the cell sorts (`cell` in the reading); under 40px and under 24px, and a box under 40px that its span holds, or that its row (`heldByRow`) or its header cell (`heldByCell`) takes the press for, as information; the area then cut to every ancestor whose overflow clips the control, a strip that scrolls or a dialog's body, the part left printed as `shown`; five points of that part asked `elementFromPoint`, a point on an overlay over the page (or the page under a pane) counted apart from a press another control takes (`underOverlay`), and so is a point on a fixed bar the control is no part of (`underBar`): a bar is a `position: fixed` box that spans the window one way and takes under half of it the other, the header and the bottom bar. `elementFromPoint` answers what is painted on top, so a bar's control with a control of the page painted over it is covered and fails as any other. The floor is still read from the whole area. A control with no part shown inside a box that scrolls is asked no point and counted (`scrolledOut`). A control cut by more than 1px by a clip that does not scroll on that axis (`overflow: hidden` or `clip`, or a scroller holding no more than it shows) is cut off: always listed, with `cutOff` in its row, failed whatever its size and whether half of it or none shows, counted in the summary (`cutOff`), which fails for one. An ancestor cuts a control only where it contains it: a `position: fixed` control is cut by no ancestor but one whose transform, perspective, filter, `contain` or `will-change` makes it the containing block, an absolute one by none inside its containing block. |
| P4 `p4-overlap.js` | Every pair of P3's shown parts that meet in one layer, an overlay pane or a fixed bar being a layer of its own as in P3, and the pair a control of the page makes with a bar's control where the page's control takes the press at the overlap's centre, so is painted over the bar; a control with no part shown left out and counted (`scrolledOut`, or `cutOff` where a clip that does not scroll holds it, which also counts a control cut in part; P3 is the probe that lists and fails those), and not inside one form field nor a row's button with a control of its own row, and the control a press at the overlap's centre reaches; for each control of a pair its edges figure (`firstEdges`, `secondEdges`) as `n/4`, how many of the four points 1px inside its shown part's edges reach it by `elementFromPoint` (P3's four edge points, of those inside the window), and in the summary `shortEdges`, every control with an edge that does not. An area read larger than the browser gives the control shows as a short edge. |
| P5 `p5-names.js` | Every control's accessible name as axe computes it (`axe.setup`, `axe.commons.text.accessibleText`, `axe.teardown`): empty names, and names shared by controls of one role in one repeated structure; a focusable element with no role and a tag that is no control, as information; each canvas's role, name and fallback, passing on a name or fallback alone. Needs axe-core. |
| P6 `p6-headings.js` | The heading outline as journey 124 reads it, outside `aria-hidden` and `inert` subtrees and what `visibility` hides: each level, the h1 count, every jump. |
| P7 `p7-focus-step.js` | One read of the focused element: its selector, name, `:focus-visible`, every indicator it paints (its own outline, unless it is painted at opacity 0; Material's focus indicator, on or inside the element or, for Material's native checkbox and radio inputs, beside it in the `.mdc-checkbox` or `.mdc-radio` box they share; a form field's edge; the frame outline `a11y.frame-ring` draws on an ancestor; Material's focus state layer) and whether anything covers it. A state layer alone reads as information. |
| P8 `p8-focus-contrast.js` | The same indicators against what each is painted on, by [Reading a painted colour](../../e2e.md#reading-a-painted-colour)'s helper, at 3:1, Material's focus indicator against its own chain; a state layer as the pixel it changes, focused against unfocused, as information. |
| P9 `p9-contrast.js` | axe with journey 77's options over each surface alone (each open overlay pane, and the page unless a dialog is open), color-contrast's incomplete nodes listed; then the painted helper over every element holding text. Its axe half needs axe-core. |

- **P3 and P4 share `afterBox`, `clipped` and `bar`** as two copies each, since each file
  stands alone; `src/app/shared/audit-probes.spec.ts` evaluates both files over fixtures and
  holds the copies equal. The same spec evaluates P1 and P2 over a stand-in phone row with
  its drawer put away
  ([ADR 0317](../../ADR/0317-the-audit-probes-read-a-control-by-the-part-its-scroller-shows-a-fixed-bar-as-a-layer-and-a-row-without-its-swipe-drawer.md)).
- **P1 changes the page for one reading and puts it back.** To read a row's width without
  its drawer it sets the drawer's inline `display` to `none`, reads, and restores the value
  that was there, removing the `style` attribute where there was none. Every other probe
  only reads, and finishes running animations.
- **axe-core** loads as journey 77 loads it, once per page load, from
  `/@fs/<absolute checkout path>/node_modules/axe-core/axe.min.js`, which only a dev server
  started from that checkout serves. P5 reads nothing without it; P7 then names the element
  from its markup; P9 runs its painted half alone.
- **P9 resolves to its rows.** Where the console does not wait for a returned promise, put
  `await` before the pasted text.
- **P7 and P8 follow one real key press.** The walk is a loop: one real **Tab** (or
  **Shift+Tab**), then one read; focus moved from the console or by a click does not match
  `:focus-visible` as a key's does. P7 numbers its reads on `window`, so a reload starts the
  count again.
- **A dialog that is still opening is refused.** Every probe first looks for a
  `mat-dialog-container` without `mdc-dialog--open` and, finding one, returns a single
  `error` row and reads nothing: until the class is there, a pane the host is not showing
  holds the dialog at its opening `scale(0.8)` with its content at opacity 0, and a closing
  one lingers the same way ([e2e.md](../../e2e.md#in-a-hidden-pane)). Read again in a
  later evaluation until the class is there. P7 does not count a refused read as a step.
- **Finish what runs first.** P1 to P4, P8 and P9 finish the page's running animations
  before they read, as the helper does: a hidden pane holds a transition at its first
  frame, so a box that eases its size or place is measured where it started. What an
  observer or a frame would have changed has still not happened in a pane the host is not
  showing ([e2e.md](../../e2e.md#panes-and-viewports)), and finishing an animation does
  not make it happen.
