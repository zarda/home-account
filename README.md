# HomeAccount

[![CI](https://github.com/zarda/home-account/actions/workflows/ci.yml/badge.svg)](https://github.com/zarda/home-account/actions/workflows/ci.yml)

A personal finance management application built with Angular 22, supporting web (PWA), iOS native, and macOS (Apple Silicon) platforms.

## Why This Project?

This project demonstrates modern Angular development practices with a focus on:

- **Signal-Based Architecture** - Uses Angular 22 signals for reactive state management instead of NgRx/Redux, resulting in less boilerplate and fine-grained reactivity
- **Real-Time Sync** - Firebase Firestore with `onSnapshot` subscriptions for instant UI updates across devices
- **Standalone Components** - No NgModules - all 40+ components use the modern standalone pattern
- **Multi-Currency Engine** - Transaction-level exchange rate tracking with 12-hour cached rates
- **Multi-Platform** - Single codebase deploys to web (Firebase), iOS (App Store), and macOS (Apple Silicon) via Capacitor
- **AI Integration** - Apple's on-device foundation model (Apple Intelligence) on macOS 26 / iOS 26, cloud AI (Gemini 3.5 / Gemma 4) for web, native Vision OCR everywhere as fallback
- **Type-Safe Throughout** - Full TypeScript with strict mode, DTOs, and well-defined interfaces

## Features

- **Dashboard** - Financial overview with income/expense summary and spending charts, plus an opt-in weekly recap: last week's spending, where it went, and what is still due, once a week until you close it — with a Monday notification on the installed app and an optional AI write-up — see [docs/weekly-recap.md](docs/weekly-recap.md). Five of its cards can be moved, hidden and reset per account, from Settings — see [docs/dashboard.md](docs/dashboard.md)
- **Transactions** - Multi-currency support with filtering, tags, and location tracking; typo-tolerant search with saved and recent searches, plus insight quick-filter chips (unusual amounts, new and top categories) computed locally from your data. A purchase that covers more than one category can be split across them, taking amounts off the total rather than re-entering it — see [docs/splits.md](docs/splits.md). A note kept in a receipt's own script can be shown translated into your language on demand — the stored note is never touched and the translation is never saved — see [docs/translation-lens.md](docs/translation-lens.md)
- **Smart Search** - Ask questions in plain language from the app header ("how much did I spend on groceries last month"); the AI only translates the question into filters or an aggregate operation — every number shown is computed locally from your transactions, and it degrades to keyword search offline
- **Budgets** - Period-based budget limits with recurring transactions management
- **Reports** - Financial analytics with CSV and PDF export
- **Households** - Every transaction is private until you share it into a household of up to eight people, from the form, the row menu or a select mode in Transactions. The household sees a copy of the shared row with its type, amount and currency, date, description and category — never its note, receipts, tags or place — and each member sees the rows and totals in their own base currency at today's rate. A household keeps its own budgets and goals, counted only from shared rows and the contributions members record; personal budgets and goals stay private. One account can belong to up to ten households and switches between them on the household page; the owner invites by email, a member can leave, and everyone's records stay their own — see [docs/household.md](docs/household.md)
- **AI Import** - Import receipts, bank-statement screenshots and PDF statements. Statements become one transaction per line; receipts collapse to the purchase they add up to. Categories are validated against your catalog, corrections are remembered per merchant so the same shop is never re-asked, and amounts or dates the model was unsure it read are flagged for a second look, and so is a type the scan doubted: a receipt read as a refund, on the phone or by a cloud provider, is filed as income and asked about wherever it is reviewed. The review step is where you fix them — the date, amount, description, category and currency are all editable on the card, a receipt dated on any day but today has to be kept or re-dated before the import will move, and a row you correct is checked for duplicates again. PDFs work with any vision-capable provider — see [docs/prompts.md](docs/prompts.md)
- **AI Insights** - Spending summaries and advice with selectable detail-grounding levels (Off/Light/Standard/Deep) that trade token cost and speed for detail; transaction details are only shared with your configured AI provider when enabled — see [docs/rag-insights.md](docs/rag-insights.md)
- **Camera Capture** - Take photos directly from the app for receipt scanning
- **Dark Mode** - Light/dark/system theme support
- **Multi-language** - English, Traditional Chinese, Japanese
- **An introduction for visitors** - A signed-out browser at the site's bare address is shown a static page at `/welcome/`, in the three languages, that says what the app does before the sign-in card — see [docs/landing.md](docs/landing.md)
- **Usage statistics** - Included in the free plan; premium accounts can turn it off. Only which screens are opened and which features are used are recorded; never amounts, merchants, categories, notes or anything you typed — see [docs/analytics.md](docs/analytics.md)
- **PWA Support** - Install to the home screen on iOS/Android; a receipt photographed without a connection waits in an on-device queue and is processed when the connection returns

## Platform-Specific Features

| Feature | Web (PWA) | iOS (Native) | macOS (Apple Silicon) |
|---------|-----------|--------------|-----------------------|
| **Receipt OCR** | Cloud AI (Gemini) | Vision OCR + Apple Intelligence (iOS 26+) | Apple Intelligence (on-device) → Cloud AI → Vision OCR |
| **Camera** | Browser API | Native Camera | File picker |
| **Offline** | Offline queue in IndexedDB; no caching worker | Offline queue in IndexedDB | Offline queue in IndexedDB |
| **Donate Link** | Visible | Hidden (App Store guidelines) | Hidden (App Store guidelines) |
| **Widget** | Not available | Home Screen: this month's spend, net, top budget and next bill; Lock Screen: this month's net. From the dashboard's last paint, leaving out a card the account hid, named in the device's language; a tap opens the dashboard — see [docs/widget.md](docs/widget.md) | Not available |
| **Installation** | Add to Home Screen | App Store | App Store / runs the iOS app ("Designed for iPad") |

On macOS the iOS build runs natively on Apple Silicon. When Apple Intelligence is available (macOS 26+ / iOS 26+ with the Foundation Models framework), receipts are processed fully on device: Vision OCR recognizes the text and Apple's foundation model structures it into transactions — no API key or network needed. Browsers cannot access Apple's model, so the Mac app is the way to use it; without Apple Intelligence, Macs fall back to the configured cloud models (Gemini 3.5 / Gemma 4) and then to the basic Vision OCR parser. Building the Apple Intelligence plugin requires Xcode 26 (it compiles to an unavailable stub on older SDKs).

## Tech Stack

| Category | Technology |
|----------|------------|
| Frontend | Angular 22, TypeScript 6.0 |
| UI | Angular Material 22, Tailwind CSS 3.4 |
| State | Angular Signals |
| Backend | Firebase (Auth, Firestore) |
| AI (Web) | Google Generative AI (Gemini 3.5 / Gemma 4); OpenAI and Anthropic as alternative providers |
| AI (On-Device) | Apple Foundation Models (Apple Intelligence) + Vision Framework |
| Multi-Platform | Capacitor 8 |
| Charts | Chart.js + ng2-charts |
| Export | jspdf, date-fns |
| PWA | Share-target service worker (share intake and reminder notifications), IndexedDB |

## Project Structure

```
home-account/
├── src/
│   ├── app/
│   │   ├── core/                    # Business logic layer
│   │   │   ├── services/            # Core services
│   │   │   │   ├── auth.service.ts          # Firebase Auth, user profile
│   │   │   │   ├── firestore.service.ts     # Generic CRUD, real-time subscriptions
│   │   │   │   ├── transaction.service.ts   # Transactions, filtering, currency
│   │   │   │   ├── budget.service.ts        # Budget periods, spending, alerts
│   │   │   │   ├── gemini.service.ts        # Cloud AI receipt parsing
│   │   │   │   ├── ai-strategy.service.ts   # Platform-aware AI orchestration
│   │   │   │   ├── cloud-llm-provider.service.ts # Multi-provider cloud AI
│   │   │   │   └── ...
│   │   │   ├── plugins/             # Capacitor plugin TypeScript bridges
│   │   │   │   └── vision-ocr.plugin.ts     # iOS Vision OCR plugin bridge
│   │   │   └── guards/
│   │   ├── features/                # Feature modules
│   │   ├── shared/                  # Reusable components, pipes
│   │   └── models/                  # TypeScript interfaces
│   └── assets/i18n/                 # Translation files (en, tc, ja)
├── ios/                             # iOS native project (Xcode)
│   └── App/
│       └── Plugins/                 # Native plugins (Vision OCR Swift code)
├── capacitor.config.ts              # Capacitor configuration
└── package.json
```

## Multi-Platform Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                         Angular App                              │
├─────────────────────────────────────────────────────────────────┤
│                    AIStrategyService                             │
│                  (Platform Detection)                            │
│                         │                                        │
│          ┌──────────────┴──────────────┐                        │
│          ▼                             ▼                        │
│   ┌─────────────┐              ┌─────────────┐                  │
│   │     WEB     │              │     iOS     │                  │
│   │             │              │             │                  │
│   │  Cloud AI   │              │ Native OCR  │                  │
│   │  (Gemini)   │              │  (Vision)   │                  │
│   └─────────────┘              └─────────────┘                  │
│          │                             │                        │
│          ▼                             ▼                        │
│   Firebase Hosting              App Store                       │
└─────────────────────────────────────────────────────────────────┘
```

## Getting Started

```bash
# Prerequisites: Node.js 20+, Angular CLI

npm install

# Configure Firebase: copy the template and fill in your project values
mkdir -p .vscode
cp src/environments/environment.local.example.ts .vscode/environment.ts
# Edit .vscode/environment.ts with your Firebase config

# Configure Gemini API key in Profile Settings (after first run)

npm start
```

`src/environments/environment.ts` re-exports from the gitignored `.vscode/environment.ts`, so local Firebase keys never land in version control. Production builds use the gitignored `environment.prod-local.ts` — copy `src/environments/environment.prod-local.example.ts` to `environment.prod-local.ts` and fill in your Firebase values, so deploy config stays out of version control too. (If it's missing, the production build fails loudly rather than shipping placeholders.)

## Build Commands

```bash
# Web (PWA)
npm run build:web          # Build for production
# Merging to main deploys automatically (hosting, rules, indexes — see
# docs/deploy.md). Manual fallback:
npx firebase deploy --only hosting,firestore,storage

# iOS
npm run build:ios          # Build and sync to iOS
npm run cap:ios            # Open Xcode project
# Then build/archive in Xcode for App Store
```

### iOS: Firebase / Google Sign-In setup

The Xcode project expects `ios/App/App/GoogleService-Info.plist` (this file is not committed because it contains API keys). To build the iOS app:

1. **Option A:** In [Firebase Console](https://console.firebase.google.com/) → your project → Project settings → General, add an iOS app or download **GoogleService-Info.plist**, then copy it to `ios/App/App/GoogleService-Info.plist`.
2. **Option B:** Copy the template and fill in your values:
   ```bash
   cp ios/App/App/GoogleService-Info.plist.example ios/App/App/GoogleService-Info.plist
   ```
   Then replace the placeholders in `GoogleService-Info.plist` with your Firebase project values (same Firebase Console page).

Without this file, the Xcode build will fail with a missing resource error. The **Google Sign-In URL scheme** (CFBundleURLTypes) is injected into Info.plist at build time from your `GoogleService-Info.plist`’s `REVERSED_CLIENT_ID`, so it always matches your Firebase project—no need to add it manually in Xcode.

## AI Configuration

### Web (Cloud AI)
1. Get a Gemini API key from [Google AI Studio](https://aistudio.google.com/)
2. Go to **Settings > AI Processing**
3. Expand "Google Gemini" and enter your API key
4. Optionally configure OpenAI, Claude or OpenRouter as alternative providers

Each AI feature — receipt scanning, categorization, insights, and smart
search — can be pinned to a specific provider in the same settings page;
unavailable providers fall back in the order Gemini → OpenAI → Claude.

### iOS (Native OCR)
Native Vision OCR works automatically on iOS devices - no configuration needed.
Falls back to cloud AI if native OCR is unavailable.

## PWA Support

The web app installs as a Progressive Web App:

- **Installable** - The browser offers its own install prompt where it has one, and the app never suppresses it. Where a Chromium browser has handed the prompt over, the About page offers it too, with an **Install** button; on iOS, which has no prompt, About lists the Add to Home Screen steps (below). Firefox and desktop Safari get no card ([docs/pwa.md](docs/pwa.md))
- **Offline queue** - A receipt captured without a connection is stored in IndexedDB on the device and processed when the connection returns, or on **Sync Now** in Settings → AI Processing
- **Share target** - A receipt shared from another app lands in the import wizard ([docs/share-import.md](docs/share-import.md))

There is no caching worker: the app itself needs a connection to load.

### iOS Installation (PWA)
1. Open the app in Safari, on an iPhone or an iPad
2. Tap the Share button, in Safari's toolbar or under the ⋯ menu
3. Choose "Add to Home Screen"
4. Tap "Add"

The About page lists the same steps on iOS, and shows nothing once the app runs from the Home Screen.

## Scripts

Every step CI's five lanes run: the static lane's in the order it runs them,
then the four test lanes'. Four of them are not `npm` scripts and are written
the way CI writes them; the deploy-only commands are a separate table below,
because they belong to `deploy-web` and never run here.

| Command | Description |
|---------|-------------|
| `npm --prefix functions test` | The functions workspace's own tests, after `npm --prefix functions ci` builds it — not a root script |
| `npm run lint` | ESLint, templates included |
| `npm run comments:check` | Verify, after the script's `--self-test`, that no code file git tracks, nor an untracked one git would track, carries a comment but JSDoc on a declaration, a Swift `///` run above one, or a directive a tool reads, given with its reason: each file is read by its own language's parser, never by a pattern over raw text, so a `//` in a string or a URL is text, and a gitignored file is never read; and that no listed script, template, stylesheet, Swift, shell or security rules file stands where the scope does not reach, unless the gate leaves it out by name with a reason. Over the whole tree, old comments included. Nothing is frozen ([docs/code-comments.md](docs/code-comments.md)) |
| `npm run lint-guards:check` | Verify the ESLint import and syntax bans still resolve for the files they were written for, an import ban's named imports included, each exemption block restating the rest of the list, and `no-empty` still refusing an empty `catch` — the analytics ban died once by being silently replaced |
| `npm run i18n:check` | Verify every literal translation key resolves in all locales, no template hard-codes an aria-label, alt text or visible English sentence or joins a translated fragment to a value by a comma, no code joins two sentences with a literal stop or a list a reader sees with a literal comma, no code falls back to an English `Unknown`, `Other` or `User` a reader would see, and the iOS widget's string tables equal the catalogs and are wired into the build, with no display literal of its own in its Swift ([docs/i18n.md](docs/i18n.md)) |
| `npm run landing:check` | Render the introduction's three pages in memory and hold them to their rules: the same keys in every language, headings, each picture's alt text and true size, no request to another origin, the three sign-in links, weight, contrast and wording ([docs/landing.md](docs/landing.md)) |
| `npm run landing:served` | After a build, ask the Hosting emulator which addresses answer the introduction, the robots file and the sitemap, and which still answer the app |
| `npm run analytics:check` | Verify, after the script's `--self-test`, that docs/analytics.md matches the tracked events and routes; that every parameter the taxonomy — the typed object `src/app/core/config/analytics-events.ts` exports — declares has a row in the Parameter values table, listing exactly the values declared for it, and a place in the console's custom-dimension list; that every declared value is written as a quoted literal by one of its event's senders, a file one imports, or a file one of those imports; and that no template, an `.html` file or an inline `template:`, makes a tracking call. A testing helper is neither a call site nor a place a value is written ([docs/analytics.md](docs/analytics.md)) |
| `npm run prompts:check` | Verify every registered prompt reaches every provider and is documented |
| `npm run indexes:check` | Verify firestore.indexes.json covers every transaction filter combination |
| `npm run ledger:check` | Verify the household ledger's contract: a copy's fields match the rules' `copyShapeValid`, every household query shape has its composite, only the listed files write transactions, the rules' share-key cap is the membership cap, the rules bound a copy's category snapshot at the lengths the projection cuts it to, each household plan kind's fields match its `household*ShapeValid`, the rules bound a plan's name, category ids and category count as the plans model does and hold its currency to the pattern the app tests it with, and the rules' `copyFaithful` compares every copy field its row decides |
| `npm run firebase-tools:check` | Verify the pinned firebase-tools major has not drifted |
| `npm run test-main:check` | Verify, after the script's `--self-test`, that `src/test-main.ts` still says what the Karma builder's own test-bed init says, statement by statement and in order, for the arms this project takes (`zone.js` in the test polyfills, `@angular/localize` installed) — comments, trailing commas, layout, quote style and the order of named imports aside. Three differences are allowed: one `jasmine.getEnv().configure(...)`, standing before the test-bed init; the page guard's side-effect import, which the copy must hold, since every spec stays green without it; and `import '@angular/localize/init'` left out, only while the test polyfills load it ([docs/testing.md](docs/testing.md)) |
| `node scripts/check-prod-env.mjs --self-test` | The digest checker's own logic, against a stub. **CI runs this half only** — the "Create local environment stubs" step overwrites the file the real digest was taken from, so the compare would fail here by construction. The real compare belongs to `deploy-web`, below |
| `node scripts/wait-for-indexes.mjs --self-test` | The index wait's state classification, deadline math, signed assertion and token-and-poll loop, against a local stub server. The real wait reaches the Firestore Admin API and belongs to `deploy-web`, below |
| `node scripts/analyze-bundle.mjs --self-test` | The bundle analyzer's rule for which outputs are initial — the entries, their static-import closure, the CSS counted, a dynamic-import chunk left out — against an inline metafile, and that the installed builder still writes the stats file under the name the script reads. The real run needs a production build with the stats file and is local only, below |
| `node scripts/measure-receipt-parser.mjs --self-test` | The receipt-parser harness's own logic: the generator repeats itself, the loader reads the parser and the device lane's grade module from a ref and from the tree and refuses by name an import it does not load, the fixed mixed set is the one pinned by its digest, a planted regression is counted, and a run's last line and exit code say how many newly silent receipts read right before. The measurement itself compares the tree with another version of the parser, which CI's one-commit checkout cannot, so it is run by hand ([docs/testing.md](docs/testing.md)) |
| `npm run truncation:check` | Verify nothing under src/ declares text-overflow or applies Tailwind's `truncate`/`text-ellipsis` — G3, nothing truncates ([docs/ui-overflow.md](docs/ui-overflow.md)) |
| `npm run grid:check` | Verify no `grid-template-columns` nests a `minmax()` inside another or declares a bare `1fr` — G2 ([docs/ui-overflow.md](docs/ui-overflow.md)) |
| `npm run direction:check` | Verify the physical-direction CSS is still exactly where the per-file baseline says ([docs/rtl.md](docs/rtl.md)) |
| `npm run material:check` | Verify, after the script's `--self-test`, four rules: every `Mat*Module` a component imports is used by its template — ESLint counts the symbol as used the moment it appears in the array; every `mat-select` offering a `null` or `undefined` option can select it; a component whose template declares a `mat-datepicker` imports `RelabelOpenCalendarDirective`, a calendar created in code names it in the call's `directives`, and a range picker fails wherever it stands, since the directive relabels none of its parts; and no card part's `class` holds a Tailwind utility that Material's card styles override in the built app, which links the global sheet before them, while Karma links it last and a spec reads the utility's look ([docs/performance.md](docs/performance.md)) |
| `npm run dates:check` | Run the date audit greps over production code — a hand-built end-of-day or month end, a UTC day key, a day step in milliseconds, a re-parsed date field — and hold `toLocaleDateString` and `localeDate:'short'` to a per-file baseline that may only shrink ([docs/dates.md](docs/dates.md)) |
| `npm run motion:check` | Verify both reduced-motion kill-switches are intact and no component stylesheet declares an `!important` duration that outruns them ([docs/accessibility.md](docs/accessibility.md)) |
| `npm run hover:check` | Verify, after the script's `--self-test`, that every `:hover` rule in a stylesheet or an inline style stands under `@media (hover: hover)`, and that no Tailwind `hover:` utility is applied outside it or written in a template, so a tap leaves no hover look behind on a touch screen ([docs/accessibility.md](docs/accessibility.md)) |
| `npm run busy:check` | Verify, after the script's `--self-test`, that `BUSY_BUTTONS` (`src/app/core/services/testing/busy-control.ts`) names every control that binds `aria-busy` (as `[attr.aria-busy]`, `[aria-busy]`, `[ariaBusy]`, an interpolated `aria-busy`, `ariaBusy` or `attr.aria-busy`, or a `@HostBinding` of one of the three) in a template or an inline template, with no row left over, and that each button listed as keeping its fill while busy has a spec beside it that calls `expectBusyArcSeen`, and each listed as disabled while busy, in a file that draws a spinner, one that calls `expectBusyArcRecorded` ([docs/testing.md](docs/testing.md)) |
| `npm run opacity:check` | Verify no text rests at part strength: a stylesheet `opacity` between 0 and 1, or a Tailwind `opacity-NN` class in a template or an `@apply`, fails outside a keyframe, a disabled control or a CDK drag state, unless the per-file ratchet still lists it ([docs/accessibility.md](docs/accessibility.md)) |
| `npm run font-size:check` | Verify no font size is set in px, so that every size follows the reader's text size: a `font-size`, the size in a `font` shorthand, a size token's declaration or a Tailwind `text-[18px]`, in a stylesheet, a template or a component's inline styles, fails in px or any other absolute unit, unless the per-rule ratchet still lists it ([docs/accessibility.md](docs/accessibility.md)) |
| `npm run contrast:check` | Score every colour pair the app paints against WCAG AA, in all four rendered modes, and hold high contrast's borders at 3:1 on the surfaces they bound ([docs/accessibility.md](docs/accessibility.md)) |
| `npm run colors:check` | Verify every colour comes from the theme tokens: a palette utility, hex, named colour, `var()` fallback, tinted edge written outside the `tinted-edge` mixin (a `color-mix()` in a border, an outline or a `box-shadow` ring, or carried there by a Sass variable, the file's own or another module's, or by a custom property) or bound category colour fails unless the per-file, per-colour baseline still lists it, and every literal kept on purpose carries a reasoned `colors:allow` marker counted in the script. It reads `src/app`, `src/styles.scss` and the partials under `src/theme`, where the two that define colour are counted in the script with their reasons ([docs/accessibility.md](docs/accessibility.md)) |
| `npm run stylesheet:check` | Verify, after the script's `--self-test`, that the global stylesheet ships exactly the class selectors the script records, in two halves. Tailwind's layer — rebuilt in node from `tailwind.config.js` over `@tailwind base`, `components` and `utilities`, with no build: a selector the record does not hold fails, naming the files that spell its word (a word in a comment, JSDoc, a string or a variable's name ships a utility like a template's class does), and a recorded one the layer lost fails until the record follows. And `src/styles.scss`'s own rules, compiled with Sass as the build compiles them: a class it starts or stops styling fails until its record follows, and one the layer ships too fails. The self-test pins each of the config's four `content` exclusions with a fixture tree in the OS temp directory. Nothing is frozen beside the two records and the config's `container` blocklist ([docs/performance.md](docs/performance.md#tailwinds-utilities-in-the-stylesheet)) |
| `npm run icon-labels:check` | Verify, after the script's `--self-test`, sixteen rules over every template: a `mat-icon` carrying `role="img"` or an aria-label also carries a literal `aria-hidden` — a bound one does not reach Material's constructor; every `mat-spinner`, `mat-progress-bar` and `mat-progress-spinner` carries an aria-label, aria-labelledby or a literal `aria-hidden="true"`; inside a `mat-option`, a `mat-icon` has no element between it and the option; a menu trigger stamped once per item does not take its name from `common.moreActions`; a named, un-hidden `mat-icon` with a tooltip carries a literal `tabindex` so the keyboard can open it; a control stamped once per item, by its own template or another's, does not take its whole name from one key with no parameters, or a ternary of such keys, whether by its aria-label or by its own text; each id a literal `aria-labelledby`, `aria-describedby`, `aria-controls`, `aria-owns` or `for` names is declared in the same template; a button, link, control by role, checkbox, slide toggle and radio button is named in every state of its blocks, and a slider on each of its thumbs; two controls that can show together, in one template or in two components one page stamps once, do not share a bare key as their name, nor two fields their label; a single-choice group — a toggle group that is not `multiple`, a `mat-radio-group` or any `role="radiogroup"` — carries a name; a control named from catalog keys holds the words of each key it shows, whole and as words, in en, ja and tc, as a voice user says them (WCAG 2.5.3, Label in Name); a file input stands inside no element whose click opens it, which would ask for the picker twice; a spinner or a progress bar inside a button, a link or an element with a literal `role="button"` carries `[attr.tabindex]="null"`, so nothing in the control takes focus; the innermost control around a `mat-icon` with a tooltip and a literal `aria-hidden="true"` carries `appOpenFlagTooltip`, so the keyboard that reaches the control opens the icon's sentence; an `app-loading-spinner` inside such a control carries `[inControl]="true"` and a message that is no empty literal, unless the control names itself by `aria-label` or `aria-labelledby`, so a busy control says its words once; and a `routerLink` stands on a link or a button, never on an element with no role. Nothing is frozen ([docs/accessibility.md](docs/accessibility.md)) |
| `npm run adr-index:check` | Verify every gap closure an ADR states — a header clause that closes a gap of an earlier record, or a body note "Closed by NNNN" — is named on both rows of the index: the closer's names the record it closed, and the closed record's names its closer ([docs/ADR/README.md](docs/ADR/README.md)) |
| `npm run lanes:check` | The `--self-test` of `scripts/check-lanes.mjs`, the script that gives the `Lint, Test & Build` job its verdict: every lane succeeded, or a test lane was skipped while the `changes` job says the pull request cannot reach the suites. The real read needs a run's results, so it happens only in that job |
| `npm run suites:check` | The `--self-test` of `scripts/suites-needed.mjs`, the script that says whether a pull request's changed paths can reach the unit, date and smoke suites: only `docs/`, `ios/`, `functions/`, markdown, `.gitignore` and `LICENSE` cannot. The real read needs a pull request's diff, so it happens only in the `changes` job |
| `npm run dependency-key:check` | The `--self-test` of `scripts/dependency-key.mjs`, the script that names the installed tree for CI's caches: a hash of the lockfile and of `package.json`'s dependency maps and install scripts with the version left out, `.npmrc` and the postinstall patch, and the firebase-tools version the lockfile pins. The setup action runs the script itself in every lane |
| `npm run build` | Production build, the static lane's last step |
| `npm run test:ci` | Run unit tests once (headless, with coverage), the smoke and forced-colours specs left out. Like every `ng test`, it reports through Karma's progress reporter alone: `angular.json` leaves jasmine's HTML reporter off the test page, where it grew the page by a node a spec. The page guard `src/test-main.ts` imports puts the page back before each spec and fails a run in which a spec left one of `<html>`'s app classes or the font scale changed ([docs/testing.md](docs/testing.md)) |
| `npm run test:dates` | Run the zone-sensitive specs — CI runs them twice, under `TZ=America/New_York` and `TZ=Asia/Tokyo` — through `scripts/quiet-run.mjs`, after its `--self-test`. The run fails on a `WARN: ` or `ERROR: ` console line even when every spec passes, listing each line once after Karma's output: a spec expects the warnings it causes, through `quietConsole`. `LOG: `, `INFO: ` and `DEBUG: ` lines pass, and so do Karma's own `WARN [web-server]: 404` lines for the three fonts it does not serve ([docs/testing.md](docs/testing.md)) |
| `npm run smoke` | Run integration tests against Firebase emulators, including the axe-core accessibility pass over every route the walkthrough opens, which refuses a pass in which axe skipped a rule on an error (requires JDK 21+) |
| `npm run smoke:dates` | Run the zone-sensitive smoke specs under two shifted timezones, with one emulator boot |

Deploy only — these run in `deploy-web` on a push to `main`, never in a lane
([docs/deploy.md](docs/deploy.md)):

| Command | Description |
|---------|-------------|
| `npm run prod-env:check` | The real compare: the `PROD_ENVIRONMENT_TS` secret against its committed digest. Its `--self-test` half is what the static lane runs, above |
| `node scripts/wait-for-indexes.mjs` | Poll the Firestore Admin API until every composite index the deploy accepted is `READY` — the deploy returns as soon as the definitions are taken |

Local only:

| Command | Description |
|---------|-------------|
| `npm start` | Dev server at localhost:4200 |
| `npm run start:emulators` | Dev server at localhost:4300, built with the `emulators` configuration against the local Firebase emulators and the demo project — for the browser journeys that need several accounts ([docs/e2e.md](docs/e2e.md)); start the emulators first |
| `npm run build:analyze` | Production build with `--stats-json`, then, from the `browser-stats.json` it writes, print each initial output's ten largest inputs by bytes in the output and the initial total in exact bytes — the build's own table rounds it |
| `npm run build:ios` | Build and sync to iOS |
| `npm run cap:ios` | Open iOS project in Xcode |
| `npm test` | Run unit tests, watching. Results are in the terminal: the Karma window lists no specs unless the run adds `-- --reporters=progress,kjhtml`, which also fails the one case that holds the reporter off the page ([docs/testing.md](docs/testing.md)) |
| `npm run test:ios` | Run AppTests, the Swift logic tests (share seams, biometric outcome, the widget snapshot's decoder, faces and tap URL), in the iOS Simulator — CI never builds iOS; edit the destination if iPhone 17 is not installed |
| `npm run test:forced-colors` | Run the forced-colours specs (`*.forced-colors.spec.ts`) in ChromeHeadless started with `--force-high-contrast`, which on macOS turns forced colours on (`karma.forced-colors.conf.cjs`) — local only: `test:ci` excludes them and CI never runs them ([docs/testing.md](docs/testing.md)) |
| `npm run test:reduced-motion` | Run the whole unit suite in ChromeHeadless started with `--force-prefers-reduced-motion` (`karma.reduced-motion.conf.cjs`), the page a machine with Reduce Motion on gives `test:ci`; the test page ends a transition at once there, and a case that reads motion while it runs is pending — local only: CI never runs it ([docs/testing.md](docs/testing.md)) |
| `npx firebase deploy --only hosting,firestore,storage` | Manual web deploy — merges to `main` deploy automatically ([docs/deploy.md](docs/deploy.md)) |

## Continuous Integration

GitHub Actions (`.github/workflows/ci.yml`) runs five lanes side by side on every pull request and push to `main`. The static lane runs, in order, the functions workspace build and tests, lint, the comment check, the lint-guard check, the translation-key check, the analytics-registry check, the prompt-registry check, the composite-index check, the ledger contract check, the firebase-tools major check, the test-main check, the self-test of the production-config digest checker (the real compare belongs to `deploy-web`), the self-test of the Firestore index wait (which cannot reach the Admin API outside a deploy), the self-test of the bundle analyzer (its real run needs a production build and stays local), the self-test of the receipt-parser harness (its measurement is run by hand), the truncation check, the grid-track check, the direction check, the Material-imports check, the date-arithmetic check, the reduced-motion check, the hover check, the busy-control check, the resting-opacity check, the font-size check, the colour-contrast check, the theme-colour check, the stylesheet check, the icon-label check, the ADR-index check, the self-tests of the lane gate, of the skip decision and of the dependency key that names CI's caches, the check of the introduction's pages, a production build, and the check of the introduction as the Hosting emulator serves it from that build. Beside it, each in a lane of its own, run headless unit tests with coverage, the date specs under two non-UTC timezones, the emulator smoke tests, and the zone-sensitive smoke specs under the same two timezones. A pull request that changes only `docs/`, `ios/`, `functions/` or markdown skips those four test lanes; a push to `main` runs them all. One job, `Lint, Test & Build`, reads every lane's result and is the check to watch: it passes only when every lane passed, or a test lane was skipped for such a pull request. A newer push to a pull request cancels its older run ([docs/deploy.md](docs/deploy.md#what-runs-when)). The Scripts table above lists the same steps with what each one is for; the two change together. On a push to `main`, a `changes` job classifies what the merge touched and a green pipeline fans out into deploys: `deploy-web` rebuilds against the real production config held in the `PROD_ENVIRONMENT_TS` secret and ships hosting, the Firestore rules and indexes, and the Storage rules, while `deploy-functions` ships the Cloud Functions when `functions/` or `firebase.json` changed — docs-only merges deploy nothing, and [docs/deploy.md](docs/deploy.md) is the runbook. The coverage report is uploaded as a build artifact, and a smoke lane that fails also uploads the Firestore emulator's log, which keeps every operation it refused with its rules trace. Dependabot keeps npm packages and workflow actions current. Nothing in CI builds the iOS target, so native changes are verified only by a local `npm run build:ios` and an Xcode run.

**Note:** `npm install` runs a postinstall script that patches `@capacitor-firebase/authentication` to remove the Facebook SDK dependency (only Google Sign-In is used).

## Documentation

| Doc | Contents |
|-----|----------|
| [docs/analytics.md](docs/analytics.md) | GA4 event taxonomy, tagging registry, consent, privacy boundary, console setup |
| [docs/landing.md](docs/landing.md) | The introduction at `/welcome/`: its addresses, who is sent there, its files, how to change the words and retake the pictures, and its checks |
| [docs/prompts.md](docs/prompts.md) | The prompt registry, how prompts are written, and what the consistency check can and cannot see |
| [docs/ai-models.md](docs/ai-models.md) | The model catalog and its defaults, how a stored choice outranks them, and the procedure for retiring a model |
| [docs/insights.md](docs/insights.md) | Spending-pattern detectors, monthly snapshots, card contract, privacy boundary |
| [docs/rag-insights.md](docs/rag-insights.md) | Detail-grounded AI insights: levels, privacy trade-off, preference storage |
| [docs/translation-lens.md](docs/translation-lens.md) | Reading a stored note in your own language: where the controls are, what is sent, the session cache, the failure classes, and what is never written |
| [docs/receipt-import.md](docs/receipt-import.md) | What bounds receipt scanning, which engine runs, where the amount comes from, and the offline queue |
| [docs/receipt-quota.md](docs/receipt-quota.md) | The receipt-image quota: the trigger-owned count, what it leaves for an account with no profile, how the limit is resolved and who writes the tier, what the rules allow, and the fail-open windows |
| [docs/model-probe/](docs/model-probe/README.md) | Manual probe: the real receipt prompt against a real model, compared to a recorded baseline |
| [docs/merchant-match-probe/](docs/merchant-match-probe/README.md) | Manual probe: whether embedding merchant text beats the string threshold, and the recorded answer |
| [docs/remote-config.md](docs/remote-config.md) | Firebase Remote Config parameters and defaults |
| [docs/storage-cors-setup.md](docs/storage-cors-setup.md) | One-time Cloud Storage CORS setup for in-browser receipt reads |
| [docs/ui-overflow.md](docs/ui-overflow.md) | What the app does when content does not fit: the five layout invariants, and where each is enforced |
| [docs/recurring.md](docs/recurring.md) | Recurring rules: frequencies, the clamp and the anchor, the catch-up engine, pause/resume, the reminder lead, the Upcoming card, and the validity floor |
| [docs/reminders.md](docs/reminders.md) | Bill and budget reminders: the opt-in, when a sweep runs, the per-device dedup keys, where a tap lands, and the web/native delivery split |
| [docs/weekly-recap.md](docs/weekly-recap.md) | The weekly recap: the opt-in, which week and its key, where the figures come from, the card's lifetime, the Monday nudge and the week it needs, the narrative gate, and the device-local state |
| [docs/dashboard.md](docs/dashboard.md) | The dashboard: its fixed parts and its five arranged cards, what each card reads, the layout preference and its resolver, the desktop areas rule, the editor, the links a notification opens, and each card's menu |
| [docs/smart-search.md](docs/smart-search.md) | Natural-language search: one interpretation call, local aggregation, keyword fallback, and the persisted answer history |
| [docs/account-deletion.md](docs/account-deletion.md) | Account deletion: the client-side cascade, its ordering, partial-failure semantics, and the rules it needed |
| [docs/share-import.md](docs/share-import.md) | Share-sheet import: the web share target and its minimal service worker, and the iOS Share Extension handoff |
| [docs/pwa.md](docs/pwa.md) | The PWA layer: reachability, running installed, iOS and iPadOS detection, the install prompt and the About page's card, and why there is no background sync |
| [docs/widget.md](docs/widget.md) | The iOS widget on the Home Screen and the Lock Screen: the snapshot contract, when it is written and deduplicated, what it leaves out, the four states, what each size shows, the tap that opens the dashboard, its name in the device's language, the plugin and target, and verifying it on the simulator, with the run on record |
| [docs/goals.md](docs/goals.md) | Savings goals and projects: the model, transactional contributions, the checklist rule, and where goals surface |
| [docs/household.md](docs/household.md) | Households: what a shared row reveals and what stays private, sharing, the household's own budgets and goals, the flows, the invite callable's answers, the data model and rules, the cleanup triggers, and the operator runbook for the callable, its invoker grant and its mail |
| [docs/forecast.md](docs/forecast.md) | The cash-flow forecast: zero-at-today baseline, the catch-up seam, horizons, and what never projects |
| [docs/csv-format.md](docs/csv-format.md) | The CSV export and import contract: columns, escaping, and what round-trips |
| [docs/import-fields.md](docs/import-fields.md) | What an import writes: the row shapes, the one mapper every door builds through, photo attachment, the recorded source, and where a suggestion comes from |
| [docs/backup-restore.md](docs/backup-restore.md) | The JSON backup: what the file carries, what a restore merges rather than replaces, what it will not touch, and the wizard's reviewed way back in |
| [docs/performance.md](docs/performance.md) | What loads eagerly, where the heavy dependencies load instead, and the bundle budget |
| [docs/dates.md](docs/dates.md) | Date and period conventions: local parts, day and month keys, and the window contracts |
| [docs/money-snapshots.md](docs/money-snapshots.md) | Money that is stored already converted: what each figure is denominated in, when it is re-taken, and what repairs it |
| [docs/period-totals.md](docs/period-totals.md) | The transactions header totals: the whole-set sweep, exact-or-absent rendering, the cap, and what refolds versus what re-reads |
| [docs/one-shot-reads.md](docs/one-shot-reads.md) | Reads that must see the whole collection: which values may never come from a listener's first emission, and which must be answered by the server |
| [docs/splits.md](docs/splits.md) | Splitting a purchase across categories: the sibling-row model, what a part carries, the form's remainder and refusals, and what still counts a split as several rows |
| [docs/data.md](docs/data.md) | The stored-data hub: every kind of record, where each is managed, and what the counts do and do not mean |
| [docs/feedback.md](docs/feedback.md) | In-app feedback: the stored record, its About-page door, and the mail that leaves from a Cloud Function |
| [docs/emulator-blind-spots.md](docs/emulator-blind-spots.md) | What the emulator suite cannot check: composite indexes, deployed rules and indexes, the browser layer, a page that closes inside the Undo window, a device with no connection, a Firestore that shuts down under a page, the invite callable and the household cleanup and receipt triggers, which the smoke run never starts, what only a browser or a device shows, and the checks that stand in |
| [docs/e2e.md](docs/e2e.md) | The browser journey protocol: its two venues — production, and the emulators for journeys that need several accounts — the checks before every run, the writes a run may make and how they are put back, the journeys and their passes, and the device journeys driven on the iPhone simulator |
| [docs/i18n.md](docs/i18n.md) | The translation catalog: which language a session speaks and where a new account's comes from, plural entries that only English carries, the checker's six scans and its comma-join check, and what still escapes them |
| [docs/exchange-rates.md](docs/exchange-rates.md) | Where the exchange-rate table comes from: the fallback ladder from live fetch to device cache to constants, and what each rung stamps |
| [docs/auth.md](docs/auth.md) | The session lifecycle: the auth-state listener, the reload on an account change the page did not start, where the web keeps the session, the degraded fallback profile and its retry, and the identity check every write across an await makes |
| [docs/routes.md](docs/routes.md) | The route table: each route's title and guard, the redirects, where the guards send a signed-out or locked reader, the tab's title, what an arrival says and focuses, and every query parameter a page follows |
| [docs/accessibility.md](docs/accessibility.md) | What the app guarantees to assistive technology, where each guarantee is enforced, and the gaps that remain |
| [docs/onboarding.md](docs/onboarding.md) | The first-run welcome: what decides a launch is a first run, the three panes, what a skip records, and the About-page card that replays it |
| [docs/page-states.md](docs/page-states.md) | The six states a page can be in: loading, empty, failed, stale, offline and nothing to act on; the shared failed state with its *Retry*, or *Reload page* once the client has shut down, the shell's stale line and its *Refresh*, the shell's offline line, a save that waits, a disabled action with its reason, and what a new page has to add |
| [docs/shortcuts.md](docs/shortcuts.md) | The four global keyboard shortcuts — `n`, `?`, `Ctrl/Cmd+K`, and `Ctrl/Cmd+Z` for a delete still waiting for its Undo — the account's switch that turns the single-key `n` and `?` off, the guards each stands down for, the command palette and its Shortcuts section, and the header's palette button and one-time hint |
| [docs/rtl.md](docs/rtl.md) | Layout direction: where a locale's direction comes from, the ratchet that freezes the physical CSS left, and what still blocks an RTL locale |
| [docs/locale-formatting.md](docs/locale-formatting.md) | Dates and numbers in the chosen language: the one formatting chokepoint, named styles over patterns, and what deliberately stays raw |
| [docs/deploy.md](docs/deploy.md) | What deploys when: the change-gated CI deploys, the manual override, the service account and both secret inventories, a callable's invoker and the Firestore event triggers, the index-deletion policy, a fix that goes live before it is public, and the version scheme |
| [docs/testing.md](docs/testing.md) | The three test tiers, how each signs in more than one account at once and what the household's functions and ledger contract are proved by instead, when a spec may blank a template and what must then render it, the two house shapes, the shared stubs, and the named coverage exemption |
| [docs/code-comments.md](docs/code-comments.md) | Comments in code: the rule, what counts as JSDoc, the directives that stay, which files are read and how, what is out of scope and why, the gate's modes and proof, where a comment's reason goes before a sweep, blame across the sweep, and the sweep's measured numbers |
| [docs/ADR/](docs/ADR/) | Architecture decision records: why things are the way they are, and what was rejected |
| [docs/ui-audit/ledger-2026-11.md](docs/ui-audit/ledger-2026-11.md) | The whole-app audit of November 2026: its venue and matrix, the size rule that decided what was fixed, every reading as a row with its verdict and outcome, the defects the journeys met, and an issue drafted to file for each theme left |
| [docs/ui-audit/tools/](docs/ui-audit/tools/) | Screenshot harness for before/after evidence on UI PRs, the seeds the emulator journeys and the whole-app audit read, and the audit's in-page probes |

## Live Demo

https://home-accounter.web.app
